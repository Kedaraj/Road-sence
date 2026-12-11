export type Coordinates = { lat: number; lng: number };

export type RouteReport = {
  id: string;
  title: string;
  type: string;
  status?: string;
  tags?: string[];
  location?: Coordinates | null;
};

// Haversine formula in kilometers
export function haversineDistance(a: Coordinates, b: Coordinates): number {
  const R = 6371; // Earth radius in km
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const chord =
    sinLat * sinLat +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      sinLng *
      sinLng;
  return R * 2 * Math.atan2(Math.sqrt(chord), Math.sqrt(1 - chord));
}

// Check which reports fall within 0.8 km of the driving route geometry
export function routeReports(reports: RouteReport[], coordinates: number[][]): RouteReport[] {
  return reports.filter((report) => {
    if (['resolved', 'closed'].includes(report.status ?? '') || !report.location) return false;
    const { lat, lng } = report.location;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;

    // Check distance against sampled route coordinates (every 5th point for performance)
    const step = Math.max(1, Math.floor(coordinates.length / 100));
    for (let i = 0; i < coordinates.length; i += step) {
      const pt = coordinates[i];
      if (pt && typeof pt[0] === 'number' && typeof pt[1] === 'number') {
        const d = haversineDistance({ lat, lng }, { lat: pt[1], lng: pt[0] });
        if (d <= 0.8) {
          return true;
        }
      }
    }
    return false;
  });
}

export function isRoadClosure(report: RouteReport): boolean {
  const t = (report.type || '').toLowerCase();
  const title = (report.title || '').toLowerCase();
  const tags = (report.tags || []).map((s) => s.toLowerCase());
  return (
    t === 'construction' ||
    tags.includes('road_block') ||
    title.includes('road block') ||
    title.includes('closure') ||
    title.includes('barricade')
  );
}

// Departure comparisons based on typical rush hour multipliers
export function departureEstimates(baseMinutes: number, rainChance: number | null) {
  const weatherFactor = rainChance !== null && rainChance >= 60 ? 1.1 : 1;
  return [
    { label: 'Early morning', time: '06:00', factor: 1.05, traffic: 'Lower assumed traffic' },
    { label: 'Morning peak', time: '09:00', factor: 1.25, traffic: 'Higher assumed traffic' },
    { label: 'Afternoon', time: '14:00', factor: 1.15, traffic: 'Moderate assumed traffic' },
    { label: 'Evening peak', time: '18:00', factor: 1.4, traffic: 'Higher assumed traffic' },
  ].map((slot) => ({
    ...slot,
    minutes: Math.ceil(baseMinutes * slot.factor * weatherFactor),
  }));
}

export function weatherLabel(code: number): string {
  if (code === 0) return 'Clear Skies';
  if (code <= 3) return 'Partly cloudy / overcast';
  if (code <= 48) return 'Foggy / Hazy';
  if (code <= 67) return 'Drizzle / rain';
  if (code <= 77) return 'Snow';
  if (code <= 86) return 'Showers';
  return 'Thunderstorms';
}

export type RealDrivingRoute = {
  geometry: number[][];
  distanceKm: number;
  durationMins: number;
  roadSummary: string;
};

/** Extract top distinct road names along an OSRM route's legs/steps. */
function extractRoadSummary(route: any): string {
  const names: string[] = [];
  for (const leg of route?.legs || []) {
    for (const step of leg?.steps || []) {
      const n = (step?.name || '').trim();
      if (n && n !== '' && !names.includes(n)) {
        names.push(n);
      }
      if (names.length >= 3) break;
    }
    if (names.length >= 3) break;
  }
  return names.length ? `via ${names.join(', ')}` : 'Direct highway / city road';
}

/** Geocode a place, street, junction, or city using Photon OSM (India-prioritized) with Open-Meteo fallback. */
export async function geocodeRealPlace(
  query: string
): Promise<{ lat: number; lng: number; name: string } | null> {
  const q = query.trim();
  if (!q) return null;

  try {
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5`
    );
    if (res.ok) {
      const data = await res.json();
      const features: any[] = Array.isArray(data?.features) ? data.features : [];
      const f =
        features.find((x) => x?.properties?.countrycode === 'IN') ||
        features[0];
      const coords = f?.geometry?.coordinates;
      if (coords && typeof coords[0] === 'number' && typeof coords[1] === 'number') {
        const p = f.properties || {};
        const name = [p.name, p.city || p.county || p.state, p.country]
          .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
          .join(', ');
        return { lat: coords[1], lng: coords[0], name: name || q };
      }
    }
  } catch {}

  try {
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=3&language=en&format=json`
    );
    if (res.ok) {
      const d = await res.json();
      const results: any[] = Array.isArray(d?.results) ? d.results : [];
      const p = results.find((x) => x.country_code === 'IN') || results[0];
      if (p) {
        return {
          lat: Number(p.latitude),
          lng: Number(p.longitude),
          name: [p.name, p.admin1, p.country].filter(Boolean).join(', '),
        };
      }
    }
  } catch {}

  return null;
}

/**
 * Fetch 1-3 genuine drivable road routes from OSRM.
 * Never fabricates off-road sine curves; if OSRM returns fewer than 3 alternatives,
 * probes real perpendicular via-waypoints so every route follows actual mapped roads.
 */
export async function fetchRealDrivingRoutes(
  origin: Coordinates,
  dest: Coordinates
): Promise<RealDrivingRoute[]> {
  const parseOsrmRoute = (r: any): RealDrivingRoute => ({
    geometry: r.geometry?.coordinates || [],
    distanceKm: Math.max(1, Math.round(r.distance / 1000)),
    durationMins: Math.max(1, Math.ceil(r.duration / 60)),
    roadSummary: extractRoadSummary(r),
  });

  const baseUrl =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${origin.lng},${origin.lat};${dest.lng},${dest.lat}` +
    `?overview=full&geometries=geojson&steps=true&alternatives=3`;

  const res = await fetch(baseUrl);
  if (!res.ok) throw new Error('Routing service unavailable. Please try again.');
  const data = await res.json();
  if (data.code !== 'Ok' || !data.routes?.length) return [];

  const routes: RealDrivingRoute[] = data.routes.slice(0, 3).map(parseOsrmRoute);

  const directKm = haversineDistance(origin, dest);
  if (routes.length < 3 && directKm >= 2) {
    const midLat = (origin.lat + dest.lat) / 2;
    const midLng = (origin.lng + dest.lng) / 2;
    const dLat = dest.lat - origin.lat;
    const dLng = dest.lng - origin.lng;
    const norm = Math.hypot(dLat, dLng) || 1;
    const perpLat = dLng / norm;
    const perpLng = -dLat / norm;
    const span = Math.min(0.18, Math.max(0.015, norm * 0.14));

    const waypointOffsets = [span, -span];
    for (const off of waypointOffsets) {
      if (routes.length >= 3) break;
      const wpLat = +(midLat + perpLat * off).toFixed(5);
      const wpLng = +(midLng + perpLng * off).toFixed(5);
      try {
        const wpUrl =
          `https://router.project-osrm.org/route/v1/driving/` +
          `${origin.lng},${origin.lat};${wpLng},${wpLat};${dest.lng},${dest.lat}` +
          `?overview=full&geometries=geojson&steps=true`;
        const wpRes = await fetch(wpUrl);
        if (!wpRes.ok) continue;
        const wpData = await wpRes.json();
        const candidateRaw = wpData?.routes?.[0];
        if (!candidateRaw) continue;
        const candidate = parseOsrmRoute(candidateRaw);
        const isDuplicate = routes.some(
          (existing) =>
            existing.roadSummary === candidate.roadSummary &&
            Math.abs(existing.distanceKm - candidate.distanceKm) <= 1
        );
        if (!isDuplicate && candidate.geometry.length > 2) {
          routes.push(candidate);
        }
      } catch {}
    }
  }

  return routes.slice(0, 3);
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return hours ? `${hours}h ${rest}m` : `${rest} min`;
}
