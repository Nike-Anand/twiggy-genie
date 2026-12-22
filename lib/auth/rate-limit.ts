// Best-effort in-memory sliding-window rate limiter.
// Note: In serverless environments, each instance maintains its own memory map.

const WINDOW_MS = 60_000;
const DEFAULT_MAX_REQUESTS = 120;

const hits = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  maxRequests: number = DEFAULT_MAX_REQUESTS,
  nowMs: number = Date.now(),
): { allowed: boolean; remaining: number; resetMs: number } {
  const cutoff = nowMs - WINDOW_MS;
  const timestamps = (hits.get(key) ?? []).filter((t) => t > cutoff);

  if (timestamps.length >= maxRequests) {
    hits.set(key, timestamps);
    return {
      allowed: false,
      remaining: 0,
      resetMs: timestamps[0] + WINDOW_MS - nowMs,
    };
  }

  timestamps.push(nowMs);
  hits.set(key, timestamps);
  return {
    allowed: true,
    remaining: maxRequests - timestamps.length,
    resetMs: WINDOW_MS,
  };
}
