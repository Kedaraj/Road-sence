import { useEffect, useRef, useState } from 'react';
import { Clock, LocateFixed, MapPin, Navigation, Route, X, ExternalLink } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface NavigateTarget {
  lat?: number | string | null;
  lng?: number | string | null;
  address?: string | null;
  title?: string | null;
}

interface RouteStep {
  instruction: string;
  distanceM: number;
  durationSec: number;
}

const DEFAULT_ORIGIN = { lat: 15.8497, lng: 74.4977, label: 'Belagavi City Center (Fallback)' };

function formatStepDistance(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.max(10, Math.round(m))} m`;
}

function buildStepInstruction(step: any): string {
  const m = step?.maneuver || {};
  const type = m.type || 'continue';
  const mod = m.modifier ? ` ${m.modifier}` : '';
  const road = step?.name ? ` onto ${step.name}` : '';
  if (type === 'depart') return `Start driving${mod}${road}`;
  if (type === 'arrive') return `Arrive at destination${road}`;
  if (type === 'roundabout' || type === 'rotary') return `Enter roundabout${road}`;
  return `${type.replace(/_/g, ' ')}${mod}${road}`.replace(/^\w/, c => c.toUpperCase());
}

/** Global in-app OSRM + Live Traffic turn-by-turn navigation modal triggered by `cc:navigate` events. */
export function NavigationModal() {
  const [target, setTarget] = useState<NavigateTarget | null>(null);
  const [origin, setOrigin] = useState<{ lat: number; lng: number; label: string }>(DEFAULT_ORIGIN);
  const [dest, setDest] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [geometry, setGeometry] = useState<[number, number][]>([]);
  const [distanceKm, setDistanceKm] = useState<number>(0);
  const [durationMins, setDurationMins] = useState<number>(0);
  const [steps, setSteps] = useState<RouteStep[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [mapMode, setMapMode] = useState<'traffic' | 'satellite'>('traffic');

  const mapRef = useRef<HTMLDivElement>(null);
  const mapObj = useRef<L.Map | null>(null);
  const watchIdRef = useRef<number | null>(null);

  // Listen globally for cc:navigate events from any Navigate button
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<NavigateTarget>).detail;
      if (detail) {
        setTarget(detail);
        setError('');
        setGeometry([]);
        setSteps([]);
        setCustomStart('');
      }
    };
    window.addEventListener('cc:navigate', handler);
    return () => window.removeEventListener('cc:navigate', handler);
  }, []);

  // Resolve destination + live GPS whenever modal opens
  useEffect(() => {
    if (!target) {
      if (watchIdRef.current !== null) {
        navigator.geolocation?.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');

    const resolveAll = async () => {
      // 1. Resolve destination coordinates
      let destLat = target.lat !== undefined && target.lat !== null && target.lat !== '' ? Number(target.lat) : NaN;
      let destLng = target.lng !== undefined && target.lng !== null && target.lng !== '' ? Number(target.lng) : NaN;
      const destLabel = target.address || target.title || 'Incident Location';

      if (!Number.isFinite(destLat) || !Number.isFinite(destLng)) {
        if (target.address) {
          try {
            const gRes = await fetch(
              `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(target.address)}&format=json&limit=1`
            );
            const gData = await gRes.json();
            if (gData?.[0]) {
              destLat = Number(gData[0].lat);
              destLng = Number(gData[0].lon);
            }
          } catch {}
        }
      }

      if (!Number.isFinite(destLat) || !Number.isFinite(destLng)) {
        destLat = 15.8497;
        destLng = 74.4977;
      }
      if (!cancelled) {
        setDest({ lat: destLat, lng: destLng, label: destLabel });
      }

      // 2. Get current GPS origin (with quick fallback if blocked)
      const currentOrigin = await new Promise<{ lat: number; lng: number; label: string }>((resolve) => {
        if (!navigator.geolocation) {
          resolve(DEFAULT_ORIGIN);
          return;
        }
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve(DEFAULT_ORIGIN);
          }
        }, 3500);
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'My Live GPS Location' });
            }
          },
          () => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              resolve(DEFAULT_ORIGIN);
            }
          },
          { enableHighAccuracy: true, timeout: 3000 }
        );
      });

      if (!cancelled) {
        setOrigin(currentOrigin);
      }

      if (navigator.geolocation && !cancelled) {
        watchIdRef.current = navigator.geolocation.watchPosition(
          (pos) => {
            setOrigin({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'My Live GPS Location' });
          },
          () => {},
          { enableHighAccuracy: true, maximumAge: 5000 }
        );
      }
    };

    resolveAll();

    return () => {
      cancelled = true;
      if (watchIdRef.current !== null) {
        navigator.geolocation?.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [target]);

  // Compute OSRM route whenever origin & dest are set
  useEffect(() => {
    if (!target || !dest) return;
    let cancelled = false;

    const computeRoute = async () => {
      setLoading(true);
      setError('');
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson&steps=true`;
        const res = await fetch(url);
        const data = await res.json();
        if (cancelled) return;
        const route = data?.routes?.[0];
        if (!route) {
          setGeometry([[origin.lat, origin.lng], [dest.lat, dest.lng]]);
          setSteps([{ instruction: `Head directly toward ${dest.label}`, distanceM: 0, durationSec: 0 }]);
          setError('Exact road route unavailable; showing direct line to destination.');
        } else {
          const pts: [number, number][] = (route.geometry?.coordinates || []).map(
            ([lng, lat]: [number, number]) => [lat, lng]
          );
          setGeometry(pts.length ? pts : [[origin.lat, origin.lng], [dest.lat, dest.lng]]);
          setDistanceKm(Number((route.distance / 1000).toFixed(1)));
          setDurationMins(Math.max(1, Math.ceil(route.duration / 60)));
          const parsedSteps: RouteStep[] = (route.legs?.[0]?.steps || []).map((s: any) => ({
            instruction: buildStepInstruction(s),
            distanceM: s.distance || 0,
            durationSec: s.duration || 0,
          }));
          setSteps(parsedSteps);
        }
      } catch {
        if (!cancelled) {
          setGeometry([[origin.lat, origin.lng], [dest.lat, dest.lng]]);
          setError('Routing service unreachable; showing direct GPS line.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    computeRoute();
    return () => { cancelled = true; };
  }, [target, origin.lat, origin.lng, dest?.lat, dest?.lng]);

  // Render interactive Leaflet route + live Google Traffic tile layer
  useEffect(() => {
    if (!target || !dest || !mapRef.current) return;
    if (mapObj.current) {
      mapObj.current.remove();
      mapObj.current = null;
    }

    const map = L.map(mapRef.current, { zoomControl: true, attributionControl: false });
    mapObj.current = map;

    const lyrs = mapMode === 'satellite' ? 'y,traffic' : 'm,traffic';
    L.tileLayer(`https://mt{s}.google.com/vt/lyrs=${lyrs}&x={x}&y={y}&z={z}`, {
      subdomains: ['0', '1', '2', '3'],
      maxZoom: 20,
      zIndex: 1,
    }).addTo(map);

    const pts = geometry.length ? geometry : [[origin.lat, origin.lng], [dest.lat, dest.lng]] as [number, number][];
    L.polyline(pts, { color: '#ffffff', weight: 9, opacity: 0.9 }).addTo(map);
    L.polyline(pts, { color: '#2563EB', weight: 5, opacity: 0.95 }).addTo(map);

    const startIcon = L.divIcon({
      className: '',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      html: `<div style="width:28px;height:28px;border-radius:50%;background:#2563EB;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font-size:13px">🧭</div>`,
    });
    L.marker([origin.lat, origin.lng], { icon: startIcon }).bindPopup(`<b>Start:</b> ${origin.label}`).addTo(map);

    const endIcon = L.divIcon({
      className: '',
      iconSize: [32, 32],
      iconAnchor: [16, 16],
      html: `<div style="width:32px;height:32px;border-radius:50%;background:#EF4444;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font-size:15px">📍</div>`,
    });
    L.marker([dest.lat, dest.lng], { icon: endIcon }).bindPopup(`<b>Destination:</b> ${dest.label}`).addTo(map);

    map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 16 });
    setTimeout(() => map.invalidateSize(), 120);

    return () => {
      mapObj.current?.remove();
      mapObj.current = null;
    };
  }, [target, dest, origin.lat, origin.lng, geometry, mapMode]);

  const handleSetCustomOrigin = async () => {
    if (!customStart.trim()) return;
    try {
      const r = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(customStart.trim())}&count=1&language=en&format=json`
      );
      const d = await r.json();
      const p = d.results?.[0];
      if (p) {
        setOrigin({ lat: p.latitude, lng: p.longitude, label: [p.name, p.admin1].filter(Boolean).join(', ') });
      }
    } catch {}
  };

  if (!target) return null;

  const googleMapsUrl = dest
    ? `https://maps.google.com/maps?saddr=${origin.lat},${origin.lng}&daddr=${dest.lat},${dest.lng}&dirflg=d`
    : 'https://maps.google.com/';
  const osmUrl = dest
    ? `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${origin.lat}%2C${origin.lng}%3B${dest.lat}%2C${dest.lng}`
    : 'https://www.openstreetmap.org/';

  return (
    <div className="fixed inset-0 z-[100000] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-gray-200 flex items-center justify-between gap-2 bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Navigation className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-wider text-blue-600">Google Map Live Navigation</p>
              <h2 className="text-sm font-bold text-black truncate">{dest?.label || target.address || 'Destination'}</h2>
            </div>
          </div>
          <button
            onClick={() => setTarget(null)}
            className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center shrink-0"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4 text-black" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto p-4 space-y-3">
          {/* ETA & Distance Bar */}
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-2.5 text-center">
              <div className="text-sm font-black text-blue-900 flex items-center justify-center gap-1">
                <Clock className="w-3.5 h-3.5 text-blue-600" />
                {loading ? '...' : `${durationMins} min`}
              </div>
              <div className="text-[10px] font-semibold text-blue-700">Est. Time</div>
            </div>
            <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-2.5 text-center">
              <div className="text-sm font-black text-emerald-900 flex items-center justify-center gap-1">
                <Route className="w-3.5 h-3.5 text-emerald-600" />
                {loading ? '...' : `${distanceKm} km`}
              </div>
              <div className="text-[10px] font-semibold text-emerald-700">Distance</div>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-center">
              <div className="text-[11px] font-bold text-black truncate flex items-center justify-center gap-1">
                <LocateFixed className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                GPS Ready
              </div>
              <div className="text-[10px] text-gray-500 truncate">{origin.label}</div>
            </div>
          </div>

          {/* Google Map Layer Toggle */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-gray-500">🗺️ Google Maps + Live Traffic</span>
            <div className="flex gap-1 bg-gray-100 p-0.5 rounded-xl">
              <button
                type="button"
                onClick={() => setMapMode('traffic')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                  mapMode === 'traffic' ? 'bg-black text-white' : 'text-gray-600'
                }`}
              >
                Road + Traffic
              </button>
              <button
                type="button"
                onClick={() => setMapMode('satellite')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                  mapMode === 'satellite' ? 'bg-black text-white' : 'text-gray-600'
                }`}
              >
                Satellite
              </button>
            </div>
          </div>

          {/* Interactive Google Map */}
          <div ref={mapRef} className="w-full rounded-2xl overflow-hidden border border-gray-200 relative isolate z-0" style={{ height: 250 }} />

          {error && (
            <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          {/* Optional Custom Origin Switcher */}
          <div className="flex gap-2">
            <input
              type="text"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSetCustomOrigin()}
              placeholder="Optional: type starting landmark/area..."
              className="flex-1 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs text-black outline-none focus:border-black"
            />
            <button
              type="button"
              onClick={handleSetCustomOrigin}
              className="px-3 py-2 bg-black text-white rounded-xl text-xs font-bold shrink-0"
            >
              Update Start
            </button>
          </div>

          {/* Turn-by-Turn Instructions */}
          <div className="bg-gray-50 border border-gray-200 rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-gray-500">
                🧭 Turn-by-Turn Directions ({steps.length} steps)
              </span>
              {dest && (
                <span className="text-[10px] font-mono text-gray-400">
                  {dest.lat.toFixed(4)}, {dest.lng.toFixed(4)}
                </span>
              )}
            </div>
            {steps.length === 0 && !loading ? (
              <p className="text-xs text-gray-500">Follow highlighted blue route to destination.</p>
            ) : (
              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                {steps.map((s, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 bg-white border border-gray-100 rounded-xl px-2.5 py-2 text-xs">
                    <span className="font-medium text-black">
                      <span className="text-blue-600 font-black mr-1.5">{idx + 1}.</span>
                      {s.instruction}
                    </span>
                    <span className="text-[10px] font-bold text-gray-500 shrink-0">
                      {formatStepDistance(s.distanceM)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* External Map Launchers + Copy GPS */}
          <div className="grid grid-cols-3 gap-2">
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 text-center px-2"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              Google Maps
            </a>
            <a
              href={osmUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 text-center px-2"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              OpenStreetMap
            </a>
            <button
              type="button"
              onClick={() => {
                if (!dest) return;
                navigator.clipboard?.writeText(`${dest.lat},${dest.lng}`).catch(() => {});
              }}
              className="py-2.5 bg-gray-100 hover:bg-gray-200 text-black rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 px-2"
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              Copy GPS
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
