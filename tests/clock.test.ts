import { afterEach, describe, expect, it, vi } from "vitest";
import { now } from "@/lib/clock";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("eval-only fixed clock", () => {
  it("uses EVAL_FIXED_CLOCK outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("EVAL_FIXED_CLOCK", "2026-12-24T12:30:00+05:30");
    expect(now().toISOString()).toBe("2026-12-24T07:00:00.000Z");
  });

  it("ignores EVAL_FIXED_CLOCK in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("EVAL_FIXED_CLOCK", "2026-12-24T12:30:00+05:30");
    const before = Date.now();
    const current = now().getTime();
    const after = Date.now();
    expect(current).toBeGreaterThanOrEqual(before);
    expect(current).toBeLessThanOrEqual(after);
    expect(new Date(current).toISOString()).not.toBe("2026-12-24T07:00:00.000Z");
  });

  it("ignores clock-related headers in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("EVAL_FIXED_CLOCK", "2026-12-24T12:30:00+05:30");
    const req = new Request("http://localhost/api/search", {
      headers: {
        "x-eval-clock": "2026-12-24T12:30:00+05:30",
        "x-eval-now": "2026-12-24T12:30:00+05:30",
        "x-fixed-clock": "2026-12-24T12:30:00+05:30",
      },
    });
    const current = now(req).getTime();
    expect(Math.abs(current - Date.now())).toBeLessThan(5000);
    expect(new Date(current).toISOString()).not.toBe("2026-12-24T07:00:00.000Z");
  });

  it("ignores headers outside production too", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("EVAL_FIXED_CLOCK", "");
    const req = new Request("http://localhost/api/search", {
      headers: { "x-eval-now": "2026-12-24T12:30:00+05:30" },
    });
    expect(Math.abs(now(req).getTime() - Date.now())).toBeLessThan(5000);
  });
});
