const EARTH_RADIUS_KM = 6371;

export function getDeliverySpeedKmh(): number {
  const raw = process.env.DELIVERY_SPEED_KMH;
  if (raw) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return 25;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function computeEtaMinutes(
  prepMinutesList: number[],
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number,
): number {
  const maxPrep = prepMinutesList.length > 0 ? Math.max(...prepMinutesList) : 0;
  const distanceKm = haversineKm(userLat, userLng, restLat, restLng);
  const speedKmh = getDeliverySpeedKmh();
  const travelMinutes = (distanceKm / speedKmh) * 60;
  return Math.round(maxPrep + travelMinutes);
}
