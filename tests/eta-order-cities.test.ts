import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CITY_CENTROIDS } from "@/lib/domain/cities";
import { computeEtaMinutes, getDeliverySpeedKmh, haversineKm } from "@/lib/domain/eta";
import { computeOrderStatus } from "@/lib/domain/order";

describe("ETA & Speed env var", () => {
  const originalSpeed = process.env.DELIVERY_SPEED_KMH;

  afterEach(() => {
    if (originalSpeed === undefined) {
      delete process.env.DELIVERY_SPEED_KMH;
    } else {
      process.env.DELIVERY_SPEED_KMH = originalSpeed;
    }
  });

  it("reads speed from DELIVERY_SPEED_KMH env var", () => {
    delete process.env.DELIVERY_SPEED_KMH;
    expect(getDeliverySpeedKmh()).toBe(25);

    process.env.DELIVERY_SPEED_KMH = "40";
    expect(getDeliverySpeedKmh()).toBe(40);
  });

  it("computes ETA for a known coordinate pair", () => {
    delete process.env.DELIVERY_SPEED_KMH; // 25 km/h
    // ~5 km apart in Bengaluru
    const dist = haversineKm(12.9716, 77.5946, 12.9352, 77.6245);
    expect(dist).toBeGreaterThan(4.5);
    expect(dist).toBeLessThan(6.0);

    const eta = computeEtaMinutes([15, 20], 12.9716, 77.5946, 12.9352, 77.6245);
    // maxPrep (20) + ~12.4 min travel = ~32 min
    expect(eta).toBeGreaterThanOrEqual(30);
    expect(eta).toBeLessThanOrEqual(35);
  });
});

describe("Order status progression over time", () => {
  const placedAt = new Date("2026-12-22T12:00:00.000Z");
  const durations = { placed: 60, accepted: 120, preparing: 600, outForDelivery: 600 };

  it("transitions through all 5 stages", () => {
    expect(computeOrderStatus(placedAt, new Date(placedAt.getTime() + 10_000), null, durations)).toBe("PLACED");
    expect(computeOrderStatus(placedAt, new Date(placedAt.getTime() + 70_000), null, durations)).toBe("ACCEPTED");
    expect(computeOrderStatus(placedAt, new Date(placedAt.getTime() + 200_000), null, durations)).toBe("PREPARING");
    expect(computeOrderStatus(placedAt, new Date(placedAt.getTime() + 800_000), null, durations)).toBe("OUT_FOR_DELIVERY");
    expect(computeOrderStatus(placedAt, new Date(placedAt.getTime() + 1500_000), null, durations)).toBe("DELIVERED");
  });
});

describe("City centroids", () => {
  it("has a centroid for every city in data/restaurants.json", () => {
    const raw = fs.readFileSync(path.resolve(__dirname, "../data/restaurants.json"), "utf8");
    const restaurants = JSON.parse(raw) as Array<{ city: string }>;
    const cities = new Set(restaurants.map((r) => r.city));
    for (const city of cities) {
      expect(CITY_CENTROIDS[city]).toBeDefined();
    }
  });
});
