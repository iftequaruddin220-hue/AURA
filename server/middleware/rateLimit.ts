import type { Request, Response, NextFunction } from 'express';
import type { AuthRequest } from './auth.ts';

const MAX_AI_CONCURRENCY = 12;
const AI_REQUESTS_PER_MINUTE = 30;
let activeAiRequests = 0;
const requestWindows = new Map<string, { count: number; resetAt: number }>();

/**
 * Per-identity (authenticated UID or client IP) rate and concurrency guard for AI routes.
 * Note: single-process memory store; for multi-instance deployments configure Redis-backed limiting.
 */
export function limitAiTraffic(req: Request, res: Response, next: NextFunction): void {
  const now = Date.now();
  const authUid = (req as AuthRequest).authUser?.uid;
  const key = authUid ? `uid:${authUid}` : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
  const entry = requestWindows.get(key);

  if (!entry || entry.resetAt <= now) {
    requestWindows.set(key, { count: 1, resetAt: now + 60_000 });
  } else if (entry.count >= AI_REQUESTS_PER_MINUTE) {
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
    res.status(429).json({ error: 'AI request limit reached. Try again shortly.' });
    return;
  } else {
    entry.count++;
  }

  if (requestWindows.size > 5_000) {
    for (const [address, item] of requestWindows) {
      if (item.resetAt <= now) requestWindows.delete(address);
      if (requestWindows.size <= 2_500) break;
    }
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
}

