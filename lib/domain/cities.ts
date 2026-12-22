export const CITY_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.968013, lng: 77.587095 },
  Mumbai: { lat: 19.058968, lng: 72.878222 },
  Delhi: { lat: 28.622484, lng: 77.214566 },
  Hyderabad: { lat: 17.389228, lng: 78.48036 },
  Pune: { lat: 18.51159, lng: 73.874473 },
  Chennai: { lat: 13.06893, lng: 80.274672 },
};

export const VALID_CITIES = Object.keys(CITY_CENTROIDS) as [string, ...string[]];

export function resolveCity(city: string): string | null {
  const lower = city.trim().toLowerCase();
  for (const valid of VALID_CITIES) {
    if (valid.toLowerCase() === lower) {
      return valid;
    }
  }
  return null;
}

export function getCityCentroid(city: string): { lat: number; lng: number } | null {
  const canonical = resolveCity(city);
  return canonical ? CITY_CENTROIDS[canonical] : null;
}
