import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { and, eq, lt, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../src/db/index.ts';
import { aiUsageLedger, rateLimitBuckets } from '../../src/db/schema.ts';
import type { AuthRequest } from './auth.ts';

const MAX_AI_CONCURRENCY = 12;
const AI_REQUESTS_PER_MINUTE = 30;
const API_V1_REQUESTS_PER_MINUTE = 240;
const CONNECTOR_PROBES_PER_MINUTE = 10;
const DEFAULT_PRE_AUTH_IP_PER_MINUTE = 180;
const DEFAULT_AI_MONTHLY_REQUEST_BUDGET = 1_000;
const DEFAULT_AI_MONTHLY_TOKEN_BUDGET = 2_000_000;

let activeAiRequests = 0;
const preAuthIpWindows = new Map<string, { count: number; resetAt: number }>();
const requestWindows = new Map<string, { count: number; resetAt: number }>();
const apiV1Windows = new Map<string, { count: number; resetAt: number }>();
const connectorProbeWindows = new Map<string, { count: number; resetAt: number }>();

function resolvePositiveLimit(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function resolveClientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function resolveRateLimitKey(req: Request): string {
  const authUid = (req as AuthRequest).authUser?.uid;
  return authUid ? `uid:${authUid}` : `ip:${resolveClientIp(req)}`;
}

function consumeWindow(
  store: Map<string, { count: number; resetAt: number }>,
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number; count: number } {
  const now = Date.now();
  const entry = store.get(key);

  if (!entry || entry.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    if (store.size > 5_000) {
      for (const [address, item] of store) {
        if (item.resetAt <= now) store.delete(address);
        if (store.size <= 2_500) break;
      }
    }
    return { allowed: true, retryAfterSeconds: 0, count: 1 };
  }

  if (entry.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
      count: entry.count,
    };
  }

  entry.count++;
  return { allowed: true, retryAfterSeconds: 0, count: entry.count };
}

/**
 * Shared PostgreSQL fixed-window bucket store so rate limits coordinate across multiple server instances.
 * Falls back cleanly to the provided in-memory store if PostgreSQL is unconfigured or transiently unavailable.
 */
export async function consumeSharedRateLimitBucket(params: {
  bucketKey: string;
  limit: number;
  windowMs: number;
  fallbackStore: Map<string, { count: number; resetAt: number }>;
}): Promise<{ allowed: boolean; retryAfterSeconds: number; count: number; source: 'POSTGRESQL' | 'MEMORY' }> {
  const nowMs = Date.now();
  const windowStartMs = Math.floor(nowMs / params.windowMs) * params.windowMs;
  const windowStart = new Date(windowStartMs);
  const expiresAt = new Date(windowStartMs + params.windowMs);
  const retryAfterSeconds = Math.max(1, Math.ceil((windowStartMs + params.windowMs - nowMs) / 1000));

  if (isDatabaseConfigured()) {
    try {
      const [row] = await db
        .insert(rateLimitBuckets)
        .values({
          bucketKey: params.bucketKey,
          windowStart,
          requestCount: 1,
          expiresAt,
        })
        .onConflictDoUpdate({
          target: [rateLimitBuckets.bucketKey, rateLimitBuckets.windowStart],
          set: {
            requestCount: sql`${rateLimitBuckets.requestCount} + 1`,
            expiresAt,
          },
        })
        .returning({ requestCount: rateLimitBuckets.requestCount });

      // Opportunistically prune expired rate-limit rows (~2% of requests)
      if (Math.random() < 0.02) {
        void db
          .delete(rateLimitBuckets)
          .where(lt(rateLimitBuckets.expiresAt, new Date(nowMs - 60_000)))
          .catch(() => {});
      }

      const count = row?.requestCount ?? 1;
      return {
        allowed: count <= params.limit,
        retryAfterSeconds,
        count,
        source: 'POSTGRESQL',
      };
    } catch {
      // Fallback safely to local window so transient DB errors never drop rate limiting.
    }
  }

  const local = consumeWindow(params.fallbackStore, params.bucketKey, params.limit, params.windowMs);
  return { ...local, source: 'MEMORY' };
}

/**
 * Pre-authentication IP rate limiter mounted BEFORE Firebase token verification (`requireAuth`)
 * to protect auth verification and API routes against unauthenticated/invalid-token floods.
 */
export async function limitPreAuthIpTraffic(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const limit = resolvePositiveLimit(
    process.env.RATE_LIMIT_IP_PER_MINUTE,
    DEFAULT_PRE_AUTH_IP_PER_MINUTE
  );
  const ip = resolveClientIp(req);
  const verdict = await consumeSharedRateLimitBucket({
    bucketKey: `preauth:ip:${ip}`,
    limit,
    windowMs: 60_000,
    fallbackStore: preAuthIpWindows,
  });

  if (!verdict.allowed) {
    res.setHeader('Retry-After', String(verdict.retryAfterSeconds));
    res.status(429).json({
      code: 'IP_RATE_LIMIT_EXCEEDED',
      error: 'Too many requests from this IP address. Please retry shortly.',
    });
    return;
  }
  next();
}

/**
 * Per-identity (authenticated UID or client IP) rate and concurrency guard for AI routes.
 */
export function limitAiTraffic(req: Request, res: Response, next: NextFunction): void {
  const key = resolveRateLimitKey(req);
  const verdict = consumeWindow(requestWindows, key, AI_REQUESTS_PER_MINUTE, 60_000);
  if (!verdict.allowed) {
    res.setHeader('Retry-After', String(verdict.retryAfterSeconds));
    res.status(429).json({ error: 'AI request limit reached. Try again shortly.' });
    return;
  }

  if (activeAiRequests >= MAX_AI_CONCURRENCY) {
    res.setHeader('Retry-After', '2');
    res.status(503).json({ error: 'AI service is busy. Retry shortly.' });
    return;
  }

  activeAiRequests++;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    activeAiRequests = Math.max(0, activeAiRequests - 1);
  };
  res.once('finish', release);
  res.once('close', release);
  next();
}

/**
 * Shared PostgreSQL-backed rate limiter for authenticated AI traffic across instances.
 */
export async function enforceSharedAiRateLimit(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!isDatabaseConfigured()) {
    next();
    return;
  }
  const key = `ai:${resolveRateLimitKey(req)}`;
  const verdict = await consumeSharedRateLimitBucket({
    bucketKey: key,
    limit: AI_REQUESTS_PER_MINUTE,
    windowMs: 60_000,
    fallbackStore: requestWindows,
  });
  if (!verdict.allowed) {
    res.setHeader('Retry-After', String(verdict.retryAfterSeconds));
    res.status(429).json({ error: 'AI request limit reached. Try again shortly.' });
    return;
  }
  next();
}

/**
 * General per-identity rate limiter for /api/v1/* endpoints.
 */
export function limitWorkspaceApiTraffic(req: Request, res: Response, next: NextFunction): void {
  const key = resolveRateLimitKey(req);
  const verdict = consumeWindow(apiV1Windows, key, API_V1_REQUESTS_PER_MINUTE, 60_000);
  if (!verdict.allowed) {
    res.setHeader('Retry-After', String(verdict.retryAfterSeconds));
    res.status(429).json({ error: 'Workspace API rate limit reached. Try again shortly.' });
    return;
  }
  next();
}

/**
 * Shared PostgreSQL-backed rate limiter for authenticated /api/v1/* traffic across instances.
 */
export async function enforceSharedWorkspaceRateLimit(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!isDatabaseConfigured()) {
    next();
    return;
  }
  const key = `v1:${resolveRateLimitKey(req)}`;
  const verdict = await consumeSharedRateLimitBucket({
    bucketKey: key,
    limit: API_V1_REQUESTS_PER_MINUTE,
    windowMs: 60_000,
    fallbackStore: apiV1Windows,
  });
  if (!verdict.allowed) {
    res.setHeader('Retry-After', String(verdict.retryAfterSeconds));
    res.status(429).json({ error: 'Workspace API rate limit reached. Try again shortly.' });
    return;
  }
  next();
}

/**
 * Strict rate limiter for outbound connector network probes to prevent TCP/HTTP port scanning abuse.
 */
export function limitConnectorProbeTraffic(req: Request, res: Response, next: NextFunction): void {
  const key = resolveRateLimitKey(req);
  const verdict = consumeWindow(connectorProbeWindows, key, CONNECTOR_PROBES_PER_MINUTE, 60_000);
  if (!verdict.allowed) {
    res.setHeader('Retry-After', String(verdict.retryAfterSeconds));
    res.status(429).json({ error: 'Connector connectivity probe rate limit reached. Wait before retrying.' });
    return;
  }
  next();
}

export function getAiMonthlyQuotas(): { maxRequests: number; maxTokens: number } {
  return {
    maxRequests: resolvePositiveLimit(
      process.env.MAX_AI_MONTHLY_REQUESTS_PER_WORKSPACE,
      DEFAULT_AI_MONTHLY_REQUEST_BUDGET
    ),
    maxTokens: resolvePositiveLimit(
      process.env.MAX_AI_MONTHLY_TOKENS_PER_WORKSPACE,
      DEFAULT_AI_MONTHLY_TOKEN_BUDGET
    ),
  };
}

export function currentUsageMonthKey(now = new Date()): string {
  return now.toISOString().slice(0, 7);
}

/**
 * Checks whether a workspace has remaining monthly AI request & token budget in PostgreSQL.
 */
export async function checkWorkspaceAiBudget(
  workspaceId: string
): Promise<{ allowed: boolean; requestsCount: number; estimatedTokens: number; maxRequests: number; maxTokens: number }> {
  const quotas = getAiMonthlyQuotas();
  if (!isDatabaseConfigured()) {
    return {
      allowed: true,
      requestsCount: 0,
      estimatedTokens: 0,
      ...quotas,
    };
  }
  const monthKey = currentUsageMonthKey();
  const [row] = await db
    .select({
      requestsCount: aiUsageLedger.requestsCount,
      estimatedTokens: aiUsageLedger.estimatedTokens,
    })
    .from(aiUsageLedger)
    .where(and(eq(aiUsageLedger.workspaceId, workspaceId), eq(aiUsageLedger.monthKey, monthKey)))
    .limit(1);

  const requestsCount = row?.requestsCount ?? 0;
  const estimatedTokens = row?.estimatedTokens ?? 0;
  return {
    allowed: requestsCount < quotas.maxRequests && estimatedTokens < quotas.maxTokens,
    requestsCount,
    estimatedTokens,
    ...quotas,
  };
}

/**
 * Atomically records AI request and token usage against the workspace's monthly budget ledger.
 */
export async function recordWorkspaceAiUsage(
  workspaceId: string,
  tokensUsed: number
): Promise<{ requestsCount: number; estimatedTokens: number }> {
  if (!isDatabaseConfigured()) {
    return { requestsCount: 1, estimatedTokens: Math.max(0, Math.round(tokensUsed)) };
  }
  const monthKey = currentUsageMonthKey();
  const safeTokens = Math.max(0, Math.round(tokensUsed));
  const id = `aiu-${crypto.randomBytes(6).toString('hex')}`;
  const [row] = await db
    .insert(aiUsageLedger)
    .values({
      id,
      workspaceId,
      monthKey,
      requestsCount: 1,
      estimatedTokens: safeTokens,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [aiUsageLedger.workspaceId, aiUsageLedger.monthKey],
      set: {
        requestsCount: sql`${aiUsageLedger.requestsCount} + 1`,
        estimatedTokens: sql`${aiUsageLedger.estimatedTokens} + ${safeTokens}`,
        updatedAt: new Date(),
      },
    })
    .returning({
      requestsCount: aiUsageLedger.requestsCount,
      estimatedTokens: aiUsageLedger.estimatedTokens,
    });
  return {
    requestsCount: row?.requestsCount ?? 1,
    estimatedTokens: row?.estimatedTokens ?? safeTokens,
  };
}

/**
 * Express middleware enforcing persistent monthly workspace AI usage & token quotas before invoking AI routes.
 */
export async function enforceAiUsageBudget(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const workspaceId = req.workspaceId;
  if (!workspaceId || !isDatabaseConfigured()) {
    next();
    return;
  }
  try {
    const budget = await checkWorkspaceAiBudget(workspaceId);
    if (!budget.allowed) {
      res.status(429).json({
        code: 'AI_USAGE_BUDGET_EXCEEDED',
        error: `Workspace monthly AI usage quota reached (${budget.requestsCount}/${budget.maxRequests} requests, ${budget.estimatedTokens}/${budget.maxTokens} tokens).`,
      });
      return;
    }
    next();
  } catch (error) {
    console.error('Failed to verify workspace AI budget:', error instanceof Error ? error.message : 'Unknown error');
    res.status(503).json({ error: 'Unable to verify workspace AI usage quota. Retry shortly.' });
  }
}

export function getAiTrafficStats(): {
  activeAiRequests: number;
  windowCount: number;
  maxConcurrency: number;
  requestsPerMinute: number;
} {
  return {
    activeAiRequests,
    windowCount: requestWindows.size,
    maxConcurrency: MAX_AI_CONCURRENCY,
    requestsPerMinute: AI_REQUESTS_PER_MINUTE,
  };
}

export function getAiWindowCountForKey(key: string): number {
  return requestWindows.get(key)?.count ?? 0;
}

export function resetAiTrafficForTests(): void {
  activeAiRequests = 0;
  preAuthIpWindows.clear();
  requestWindows.clear();
  apiV1Windows.clear();
  connectorProbeWindows.clear();
}
