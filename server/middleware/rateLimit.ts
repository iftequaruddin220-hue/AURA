import type { Request, Response, NextFunction } from 'express';
import type { AuthRequest } from './auth.ts';

const MAX_AI_CONCURRENCY = 12;
const AI_REQUESTS_PER_MINUTE = 30;
const API_V1_REQUESTS_PER_MINUTE = 240;
const CONNECTOR_PROBES_PER_MINUTE = 10;

let activeAiRequests = 0;
const requestWindows = new Map<string, { count: number; resetAt: number }>();
const apiV1Windows = new Map<string, { count: number; resetAt: number }>();
const connectorProbeWindows = new Map<string, { count: number; resetAt: number }>();

function resolveRateLimitKey(req: Request): string {
  const authUid = (req as AuthRequest).authUser?.uid;
  return authUid ? `uid:${authUid}` : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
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
 * Per-identity (authenticated UID or client IP) rate and concurrency guard for AI routes.
 * Note: single-process memory store; for multi-instance deployments configure Redis-backed limiting.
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
 * IP-only rate limiter for unauthenticated requests to workspace APIs.
 * This runs before requireAuth so invalid-token traffic is bounded too.
 */
const unauthenticatedApiWindows = new Map<string, { count: number; resetAt: number }>();
const UNAUTHENTICATED_API_REQUESTS_PER_MINUTE = 60;

export function limitUnauthenticatedTraffic(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const verdict = consumeWindow(
    unauthenticatedApiWindows,
    `ip:${ip}`,
    UNAUTHENTICATED_API_REQUESTS_PER_MINUTE,
    60_000
  );
  if (!verdict.allowed) {
    res.setHeader('Retry-After', String(verdict.retryAfterSeconds));
    res.status(429).json({ error: 'Request limit reached. Try again shortly.' });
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
  requestWindows.clear();
  apiV1Windows.clear();
  connectorProbeWindows.clear();
}
