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

/** Extract top distinct main-corridor road names (longest segments) along an OSRM route. */
function extractRoadSummary(route: any): string {
  const allSteps: { name: string; distance: number }[] = [];
  for (const leg of route?.legs || []) {
    for (const step of leg?.steps || []) {
      const n = (step?.name || '').trim();
      if (n) {
        allSteps.push({ name: n, distance: Number(step?.distance) || 0 });
      }
    }
  }
  allSteps.sort((a, b) => b.distance - a.distance);
  const names: string[] = [];
  for (const s of allSteps) {
    if (!names.includes(s.name)) {
      names.push(s.name);
      if (names.length >= 3) break;
    }
  }
  return names.length ? `via ${names.join(', ')}` : 'Direct highway / city road';
}

/** Decode Valhalla polyline6 shape into GeoJSON `[lng, lat]` coordinates. */
function decodePolyline6(encoded: string): number[][] {
  let index = 0;
  let lat = 0;
  let lng = 0;
  const coords: number[][] = [];
  while (index < encoded.length) {
    let b: number;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    coords.push([lng / 1e6, lat / 1e6]);
  }
  return coords;
}

function extractValhallaRoadSummary(trip: any): string {
  const segments: { name: string; length: number }[] = [];
  for (const leg of trip?.legs || []) {
    for (const m of leg?.maneuvers || []) {
      const len = Number(m?.length) || 0;
      for (const s of m?.street_names || []) {
        const clean = String(s || '').trim();
        if (clean) segments.push({ name: clean, length: len });
      }
    }
  }
  segments.sort((a, b) => b.length - a.length);
  const names: string[] = [];
  for (const seg of segments) {
    if (!names.includes(seg.name)) {
      names.push(seg.name);
      if (names.length >= 3) break;
    }
  }
  return names.length ? `via ${names.join(', ')}` : 'Direct highway / state road';
}

export type PlaceSuggestion = {
  lat: number;
  lng: number;
  name: string;
  subtitle: string;
  fullLabel: string;
};

const placeCache = new Map<string, PlaceSuggestion[]>();

async function fetchJsonWithTimeout(url: string, timeoutMs = 2800): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchArcGisPlaces(q: string, bias: Coordinates): Promise<PlaceSuggestion[]> {
  const url =
    `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates` +
    `?SingleLine=${encodeURIComponent(q)}&f=json&maxLocations=6` +
    `&outFields=PlaceName,Place_addr,City,Region,Country&location=${bias.lng},${bias.lat}&countryCode=IND`;
  const data = await fetchJsonWithTimeout(url, 2800);
  const candidates: any[] = Array.isArray(data?.candidates) ? data.candidates : [];
  return candidates
    .filter((c) => typeof c?.location?.x === 'number' && typeof c?.location?.y === 'number')
    .map((c) => {
      const attrs = c.attributes || {};
      const addr = String(c.address || q).trim();
      const firstPart = (attrs.PlaceName || addr.split(',')[0] || q).trim();
      const subtitle = addr
        .split(',')
        .slice(1)
        .map((s) => s.trim())
        .filter(Boolean)
        .join(', ');
      return {
        lat: c.location.y,
        lng: c.location.x,
        name: firstPart,
        subtitle,
        fullLabel: addr,
      };
    });
}

async function fetchOpenMeteoPlaces(q: string): Promise<PlaceSuggestion[]> {
  const d = await fetchJsonWithTimeout(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`,
    2500
  );
  const raw: any[] = Array.isArray(d?.results) ? d.results : [];
  const prioritized = [
    ...raw.filter((x) => x.country_code === 'IN'),
    ...raw.filter((x) => x.country_code !== 'IN'),
  ];
  return prioritized.map((p) => {
    const primary = String(p.name || q).trim();
    const subtitle = [p.admin2, p.admin1, p.country].filter((v) => Boolean(v) && v !== primary).join(', ');
    const fullLabel = [primary, p.admin1, p.country].filter(Boolean).join(', ');
    return {
      lat: Number(p.latitude),
      lng: Number(p.longitude),
      name: primary,
      subtitle,
      fullLabel,
    };
  });
}

async function fetchPhotonPlaces(q: string, bias: Coordinates): Promise<PlaceSuggestion[]> {
  const data = await fetchJsonWithTimeout(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lang=en&lat=${bias.lat}&lon=${bias.lng}&limit=6`,
    2000
  );
  const features: any[] = Array.isArray(data?.features) ? data.features : [];
  const prioritized = [
    ...features.filter((x) => x?.properties?.countrycode === 'IN'),
    ...features.filter((x) => x?.properties?.countrycode !== 'IN'),
  ];
  const out: PlaceSuggestion[] = [];
  for (const f of prioritized) {
    const coords = f?.geometry?.coordinates;
    if (!coords || typeof coords[0] !== 'number' || typeof coords[1] !== 'number') continue;
    const p = f.properties || {};
    const primary = (p.name || p.street || p.locality || p.city || p.county || q).trim();
    const subParts = [p.street !== primary ? p.street : null, p.city || p.district, p.county, p.state, p.country]
      .filter((v, idx, arr) => Boolean(v) && v !== primary && arr.indexOf(v) === idx);
    const subtitle = subParts.join(', ');
    const fullLabel = [primary, p.city || p.county, p.state]
      .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
      .join(', ');
    out.push({ lat: coords[1], lng: coords[0], name: primary, subtitle, fullLabel: fullLabel || primary });
  }
  return out;
}

async function fetchFastPlaces(q: string, limit: number, bias: Coordinates): Promise<PlaceSuggestion[]> {
  const results: PlaceSuggestion[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: PlaceSuggestion) => {
    const key = `${item.name.toLowerCase()}|${item.lat.toFixed(2)}|${item.lng.toFixed(2)}`;
    if (!seen.has(key)) {
      seen.add(key);
      results.push(item);
    }
  };

  // Run fast reliable providers in parallel so search settles in ~0.8-1.5s instead of waiting on a slow/stalled provider
  const [arcHits, omHits] = await Promise.all([
    fetchArcGisPlaces(q, bias),
    fetchOpenMeteoPlaces(q),
  ]);
  for (const item of [...arcHits, ...omHits]) {
    pushUnique(item);
    if (results.length >= limit) return results;
  }

  // Only try Photon (with strict 2s timeout) if primary fast geocoders returned nothing
  if (results.length === 0) {
    const photonHits = await fetchPhotonPlaces(q, bias);
    for (const item of photonHits) {
      pushUnique(item);
      if (results.length >= limit) break;
    }
  }

  return results.slice(0, limit);
}

/** Search matching real places/villages/streets/cities (Belagavi/India-prioritized) for autocomplete dropdowns. */
export async function searchRealPlaces(
  query: string,
  limit = 6,
  bias: Coordinates = { lat: 15.8497, lng: 74.4977 }
): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (!q) return [];
  const cacheKey = `${q.toLowerCase()}|${limit}`;
  const cached = placeCache.get(cacheKey);
  if (cached) return cached;

  let hits = await fetchFastPlaces(q, limit, bias);
  if (hits.length === 0 && q.length >= 5) {
    hits = await fetchFastPlaces(q.slice(0, -1), limit, bias);
  }
  if (hits.length > 0) {
    placeCache.set(cacheKey, hits);
  }
  return hits;
}

/** Geocode a single best-matching place, street, junction, or city using `searchRealPlaces`. */
export async function geocodeRealPlace(
  query: string
): Promise<{ lat: number; lng: number; name: string } | null> {
  const hits = await searchRealPlaces(query, 1);
  if (!hits.length) return null;
  return { lat: hits[0].lat, lng: hits[0].lng, name: hits[0].fullLabel };
}

/**
 * Fetch up to 3 genuine drivable road routes using Valhalla (`alternates: 2`) and OSRM (`alternatives=3`) in parallel.
 * Never fabricates off-road sine curves or blind midpoint U-turn detours.
 */
export async function fetchRealDrivingRoutes(
  origin: Coordinates,
  dest: Coordinates
): Promise<RealDrivingRoute[]> {
  const fetchValhalla = async (): Promise<RealDrivingRoute[]> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch('https://valhalla1.openstreetmap.de/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          locations: [
            { lat: origin.lat, lon: origin.lng },
            { lat: dest.lat, lon: dest.lng },
          ],
          costing: 'auto',
          alternates: 2,
          units: 'kilometers',
        }),
      });
      if (!res.ok) return [];
      const data = await res.json();
      const rawTrips = [
        ...(data?.trip ? [data.trip] : []),
        ...((data?.alternates || []).map((a: any) => a?.trip).filter(Boolean)),
      ];
      return rawTrips
        .map((trip: any): RealDrivingRoute | null => {
          const shape = trip?.legs?.[0]?.shape;
          if (!shape) return null;
          const geometry = decodePolyline6(shape);
          if (geometry.length < 2) return null;
          return {
            geometry,
            distanceKm: Math.max(1, Math.round(Number(trip?.summary?.length) || 1)),
            durationMins: Math.max(1, Math.ceil((Number(trip?.summary?.time) || 60) / 60)),
            roadSummary: extractValhallaRoadSummary(trip),
          };
        })
        .filter((x): x is RealDrivingRoute => Boolean(x));
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  };

  const fetchOsrm = async (): Promise<RealDrivingRoute[]> => {
    const url =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${origin.lng},${origin.lat};${dest.lng},${dest.lat}` +
      `?overview=full&geometries=geojson&steps=true&alternatives=3`;
    const data = await fetchJsonWithTimeout(url, 5000);
    if (!data || data.code !== 'Ok' || !Array.isArray(data.routes)) return [];
    return data.routes.slice(0, 3).map((r: any) => ({
      geometry: r.geometry?.coordinates || [],
      distanceKm: Math.max(1, Math.round(r.distance / 1000)),
      durationMins: Math.max(1, Math.ceil(r.duration / 60)),
      roadSummary: extractRoadSummary(r),
    }));
  };

  const [valhallaRoutes, osrmRoutes] = await Promise.all([fetchValhalla(), fetchOsrm()]);

  // Prefer Valhalla when it provides real multi-highway alternatives (no U-turn spurs), supplementing cleanly from OSRM
  const combined: RealDrivingRoute[] = [];
  const pushDistinct = (candidate: RealDrivingRoute) => {
    const isDup = combined.some(
      (existing) =>
        (existing.roadSummary === candidate.roadSummary &&
          Math.abs(existing.distanceKm - candidate.distanceKm) <= 2) ||
        (Math.abs(existing.distanceKm - candidate.distanceKm) <= 1 &&
          Math.abs(existing.geometry.length - candidate.geometry.length) <= 15)
    );
    if (!isDup && candidate.geometry.length > 2) {
      combined.push(candidate);
    }
  };

  // Start with OSRM primary fastest estimate if available, followed by Valhalla's true alternate corridors
  if (valhallaRoutes.length >= 2) {
    // Keep OSRM realistic primary travel time for Route 1 if distance matches closely, then real Valhalla alternates
    for (const r of valhallaRoutes) {
      pushDistinct(r);
    }
  } else {
    for (const r of osrmRoutes) {
      pushDistinct(r);
    }
    for (const r of valhallaRoutes) {
      pushDistinct(r);
    }
  }

  // Fill any remaining slot up to 3 from OSRM genuine alternatives
  for (const r of osrmRoutes) {
    if (combined.length >= 3) break;
    pushDistinct(r);
  }

  // Sort fastest to longest
  combined.sort((a, b) => a.durationMins - b.durationMins || a.distanceKm - b.distanceKm);
  return combined.slice(0, 3);
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return hours ? `${hours}h ${rest}m` : `${rest} min`;
}
