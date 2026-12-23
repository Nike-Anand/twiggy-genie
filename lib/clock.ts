/**
 * Eval-only fixed clock.
 *
 * EVAL_FIXED_CLOCK is read from the server environment only and ignored in
 * production and for any request header (headers are intentionally never read).
 * Local development / eval runs can pin opening hours reproducibly.
 */
export function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
}

export function now(_req?: Request): Date {
  if (isProductionRuntime()) {
    return new Date();
  }
  const fixed = process.env.EVAL_FIXED_CLOCK;
  if (fixed) {
    const parsed = new Date(fixed);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date();
}
