import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, LocateFixed, MapPin, Navigation, RefreshCw, Route, X, ExternalLink } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { geocodeRealPlace, haversineDistance, type PlaceSuggestion } from '../../lib/travel';
import { PlaceAutocompleteInput } from './PlaceAutocompleteInput';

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

interface OriginState {
  lat: number;
  lng: number;
  label: string;
  accuracy?: number;
}

type OriginMode = 'locating' | 'live' | 'custom' | 'fallback';

const DEFAULT_ORIGIN: OriginState = {
  lat: 15.8497,
  lng: 74.4977,
  label: 'Belagavi City Center (Fallback)',
};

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

/** Global in-app OSRM + Google Live Traffic turn-by-turn navigation modal triggered by `cc:navigate` events. */
export function NavigationModal() {
  const [target, setTarget] = useState<NavigateTarget | null>(null);
  const [origin, setOrigin] = useState<OriginState | null>(null);
  const [originMode, setOriginMode] = useState<OriginMode>('locating');
  const [gpsNotice, setGpsNotice] = useState('');
  const [dest, setDest] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [geometry, setGeometry] = useState<[number, number][]>([]);
  const [distanceKm, setDistanceKm] = useState<number>(0);
  const [durationMins, setDurationMins] = useState<number>(0);
  const [steps, setSteps] = useState<RouteStep[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [mapMode, setMapMode] = useState<'traffic' | 'satellite'>('traffic');
  const [followLive, setFollowLive] = useState(false);

  const mapRef = useRef<HTMLDivElement>(null);
  const mapObj = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const originModeRef = useRef<OriginMode>('locating');
  const lastRoutedOriginRef = useRef<{ lat: number; lng: number } | null>(null);
  const hasInitialFitRef = useRef(false);

  originModeRef.current = originMode;

  const stopGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation?.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (fallbackTimerRef.current !== null) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  }, []);

  /** Immediately lock onto live GPS location (fast network/WiFi fix first, then high-accuracy watchPosition). */
  const startLiveGps = useCallback((resetRouteBaseline = false) => {
    stopGpsWatch();
    setOriginMode('locating');
    setGpsNotice('');
    if (resetRouteBaseline) {
      setOrigin(null);
      setGeometry([]);
      setSteps([]);
      lastRoutedOriginRef.current = null;
      hasInitialFitRef.current = false;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setOriginMode('fallback');
      setOrigin(DEFAULT_ORIGIN);
      setGpsNotice('Device GPS is not supported in this browser.');
      return;
    }

    let gotFix = false;

    const applyLiveFix = (pos: GeolocationPosition) => {
      // Do not overwrite if user manually typed a custom origin after GPS started
      if (originModeRef.current === 'custom') return;
      gotFix = true;
      if (fallbackTimerRef.current !== null) {
        clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      setOriginMode('live');
      setGpsNotice('');
      setOrigin({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        label: 'My Live GPS Location',
        accuracy: Math.round(pos.coords.accuracy || 0),
      });
    };

    const handleGpsError = (err: GeolocationPositionError) => {
      if (gotFix || originModeRef.current === 'custom') return;
      if (err.code === err.PERMISSION_DENIED) {
        if (fallbackTimerRef.current !== null) {
          clearTimeout(fallbackTimerRef.current);
          fallbackTimerRef.current = null;
        }
        setOriginMode('fallback');
        setOrigin(DEFAULT_ORIGIN);
        setGpsNotice(
          window.isSecureContext
            ? 'Location permission denied. Allow browser location and tap "Live GPS".'
            : 'Browser blocked live GPS on non-HTTPS address. Open the HTTPS site or allow location.'
        );
      }
    };

    // Safety timer only fires if neither quick fix nor high-accuracy watch delivers coordinates
    fallbackTimerRef.current = setTimeout(() => {
      if (!gotFix && originModeRef.current === 'locating') {
        setOriginMode('fallback');
        setOrigin(DEFAULT_ORIGIN);
        setGpsNotice('Live GPS signal timed out — showing fallback start. Tap "Live GPS" to retry.');
      }
    }, 6500);

    // 1. Fast initial lock (WiFi / cell / recent GPS cache) so routing starts promptly at user location
    navigator.geolocation.getCurrentPosition(applyLiveFix, handleGpsError, {
      enableHighAccuracy: false,
      maximumAge: 60000,
      timeout: 5000,
    });

    // 2. Continuous high-accuracy live GPS tracking as the user moves
    watchIdRef.current = navigator.geolocation.watchPosition(applyLiveFix, handleGpsError, {
      enableHighAccuracy: true,
      maximumAge: 3000,
      timeout: 15000,
    });
  }, [stopGpsWatch]);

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
        setDest(null);
        setOrigin(null);
        setOriginMode('locating');
        setFollowLive(false);
        lastRoutedOriginRef.current = null;
        hasInitialFitRef.current = false;
      }
    };
    window.addEventListener('cc:navigate', handler);
    return () => window.removeEventListener('cc:navigate', handler);
  }, []);

  // Resolve destination + live GPS whenever modal opens
  useEffect(() => {
    if (!target) {
      stopGpsWatch();
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');

    const resolveDestination = async () => {
      let destLat = target.lat !== undefined && target.lat !== null && target.lat !== '' ? Number(target.lat) : NaN;
      let destLng = target.lng !== undefined && target.lng !== null && target.lng !== '' ? Number(target.lng) : NaN;
      const destLabel = target.address || target.title || 'Incident Location';

      if (!Number.isFinite(destLat) || !Number.isFinite(destLng)) {
        if (target.address) {
          const hit = await geocodeRealPlace(target.address);
          if (hit) {
            destLat = hit.lat;
            destLng = hit.lng;
          }
        }
      }

      if (!Number.isFinite(destLat) || !Number.isFinite(destLng)) {
        destLat = 15.8497;
        destLng = 74.4977;
      }
      if (!cancelled) {
        setDest({ lat: destLat, lng: destLng, label: destLabel });
      }
    };

    resolveDestination();
    startLiveGps(true);

    return () => {
      cancelled = true;
      stopGpsWatch();
    };
  }, [target, startLiveGps, stopGpsWatch]);

  // Compute real OSRM driving route once both origin & dest are resolved (re-route when moved >= 35m)
  useEffect(() => {
    if (!target || !dest || !origin) return;

    const prev = lastRoutedOriginRef.current;
    if (prev && haversineDistance(prev, origin) * 1000 < 35) {
      return;
    }

    let cancelled = false;
    lastRoutedOriginRef.current = { lat: origin.lat, lng: origin.lng };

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
  }, [target, origin?.lat, origin?.lng, dest?.lat, dest?.lng, dest?.label]);

  // Initialize Leaflet map once when modal opens with destination
  useEffect(() => {
    if (!target || !dest || !mapRef.current) return;
    if (mapObj.current) {
      mapObj.current.remove();
      mapObj.current = null;
    }

    const map = L.map(mapRef.current, { zoomControl: true, attributionControl: false });
    map.setView([dest.lat, dest.lng], 13);
    mapObj.current = map;

    const group = L.layerGroup().addTo(map);
    routeLayerRef.current = group;

    setTimeout(() => map.invalidateSize(), 120);

    return () => {
      tileLayerRef.current = null;
      routeLayerRef.current = null;
      mapObj.current?.remove();
      mapObj.current = null;
    };
  }, [target, dest?.lat, dest?.lng]);

  // Switch Google Maps Traffic / Satellite tiles without destroying map
  useEffect(() => {
    const map = mapObj.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    const lyrs = mapMode === 'satellite' ? 'y,traffic' : 'm,traffic';
    const tl = L.tileLayer(`https://mt{s}.google.com/vt/lyrs=${lyrs}&x={x}&y={y}&z={z}`, {
      subdomains: ['0', '1', '2', '3'],
      maxZoom: 20,
      zIndex: 1,
    }).addTo(map);
    tileLayerRef.current = tl;
  }, [target, dest?.lat, dest?.lng, mapMode]);

  // Update route polyline and live GPS / destination markers smoothly
  useEffect(() => {
    const map = mapObj.current;
    const group = routeLayerRef.current;
    if (!map || !group || !dest) return;

    group.clearLayers();

    if (origin) {
      const pts = geometry.length ? geometry : ([[origin.lat, origin.lng], [dest.lat, dest.lng]] as [number, number][]);
      L.polyline(pts, { color: '#ffffff', weight: 9, opacity: 0.9 }).addTo(group);
      L.polyline(pts, { color: '#2563EB', weight: 5, opacity: 0.95 }).addTo(group);

      if (originMode === 'live' && origin.accuracy && origin.accuracy > 5 && origin.accuracy < 500) {
        L.circle([origin.lat, origin.lng], {
          radius: origin.accuracy,
          color: '#2563EB',
          weight: 1,
          fillColor: '#3B82F6',
          fillOpacity: 0.12,
        }).addTo(group);
      }

      const startHtml =
        originMode === 'live'
          ? `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
               <div style="position:absolute;inset:0;border-radius:50%;background:rgba(37,99,235,0.28);"></div>
               <div style="width:16px;height:16px;border-radius:50%;background:#2563EB;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4);"></div>
             </div>`
          : `<div style="width:28px;height:28px;border-radius:50%;background:#2563EB;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font-size:13px">🧭</div>`;

      const startIcon = L.divIcon({
        className: '',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: startHtml,
      });
      L.marker([origin.lat, origin.lng], { icon: startIcon }).bindPopup(`<b>Start:</b> ${origin.label}`).addTo(group);

      if (followLive) {
        map.panTo([origin.lat, origin.lng], { animate: true });
      } else if (!hasInitialFitRef.current && geometry.length > 0) {
        hasInitialFitRef.current = true;
        map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 16 });
      }
    }

    const endIcon = L.divIcon({
      className: '',
      iconSize: [32, 32],
      iconAnchor: [16, 16],
      html: `<div style="width:32px;height:32px;border-radius:50%;background:#EF4444;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font-size:15px">📍</div>`,
    });
    L.marker([dest.lat, dest.lng], { icon: endIcon }).bindPopup(`<b>Destination:</b> ${dest.label}`).addTo(group);
  }, [dest, origin, originMode, geometry, followLive]);

  const handleSetCustomOrigin = async () => {
    if (!customStart.trim()) return;
    stopGpsWatch();
    setOriginMode('custom');
    setGpsNotice('');
    setFollowLive(false);
    lastRoutedOriginRef.current = null;
    hasInitialFitRef.current = false;
    const hit = await geocodeRealPlace(customStart.trim());
    if (hit) {
      setOrigin({ lat: hit.lat, lng: hit.lng, label: hit.name });
    } else {
      setError(`Could not find starting place "${customStart.trim()}".`);
    }
  };

  const handleUseLiveGps = () => {
    setCustomStart('');
    setFollowLive(false);
    startLiveGps(true);
  };

  const handleRecenterOnGps = () => {
    if (!mapObj.current || !origin) return;
    setFollowLive(true);
    mapObj.current.setView([origin.lat, origin.lng], 16, { animate: true });
  };

  if (!target) return null;

  // Omit saddr when GPS fell back so external Google Maps uses device Live GPS automatically
  const googleMapsUrl = dest
    ? origin && originMode !== 'fallback'
      ? `https://maps.google.com/maps?saddr=${origin.lat},${origin.lng}&daddr=${dest.lat},${dest.lng}&dirflg=d`
      : `https://maps.google.com/maps?daddr=${dest.lat},${dest.lng}&dirflg=d`
    : 'https://maps.google.com/';
  const osmUrl =
    dest && origin
      ? `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${origin.lat}%2C${origin.lng}%3B${dest.lat}%2C${dest.lng}`
      : 'https://www.openstreetmap.org/';

  const gpsStatusTitle =
    originMode === 'locating'
      ? 'Locating GPS...'
      : originMode === 'live'
        ? 'Live GPS'
        : originMode === 'custom'
          ? 'Custom Start'
          : 'GPS Fallback';

  const gpsStatusSub =
    originMode === 'locating'
      ? 'Acquiring live location'
      : originMode === 'live' && origin?.accuracy
        ? `My Location (±${origin.accuracy}m)`
        : origin?.label || 'Waiting...';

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
                {originMode === 'locating' || loading ? '...' : `${durationMins} min`}
              </div>
              <div className="text-[10px] font-semibold text-blue-700">Est. Time</div>
            </div>
            <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-2.5 text-center">
              <div className="text-sm font-black text-emerald-900 flex items-center justify-center gap-1">
                <Route className="w-3.5 h-3.5 text-emerald-600" />
                {originMode === 'locating' || loading ? '...' : `${distanceKm} km`}
              </div>
              <div className="text-[10px] font-semibold text-emerald-700">Distance</div>
            </div>
            <div
              className={`rounded-xl p-2.5 text-center border ${
                originMode === 'live'
                  ? 'bg-emerald-50 border-emerald-200'
                  : originMode === 'fallback'
                    ? 'bg-amber-50 border-amber-200'
                    : 'bg-gray-50 border-gray-200'
              }`}
            >
              <div className="text-[11px] font-bold text-black truncate flex items-center justify-center gap-1">
                <LocateFixed
                  className={`w-3.5 h-3.5 shrink-0 ${
                    originMode === 'live'
                      ? 'text-emerald-600'
                      : originMode === 'locating'
                        ? 'text-blue-600 animate-pulse'
                        : 'text-amber-600'
                  }`}
                />
                {gpsStatusTitle}
              </div>
              <div className="text-[10px] text-gray-500 truncate">{gpsStatusSub}</div>
            </div>
          </div>

          {gpsNotice && (
            <div className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-900">
              <span>{gpsNotice}</span>
              <button
                type="button"
                onClick={handleUseLiveGps}
                className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold shrink-0 flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" /> Live GPS
              </button>
            </div>
          )}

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
          <div className="relative rounded-2xl overflow-hidden border border-gray-200">
            <div ref={mapRef} className="w-full relative isolate z-0" style={{ height: 250 }} />
            {origin && (
              <button
                type="button"
                onClick={handleRecenterOnGps}
                className={`absolute bottom-3 right-3 z-[400] px-2.5 py-1.5 rounded-xl text-[11px] font-bold shadow-md flex items-center gap-1 border ${
                  followLive
                    ? 'bg-blue-600 text-white border-blue-700'
                    : 'bg-white/95 text-black border-gray-200 hover:bg-white'
                }`}
                title="Center map on current start location"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                {followLive ? 'Following GPS' : 'Center GPS'}
              </button>
            )}
            {originMode === 'locating' && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[400] bg-black/80 text-white text-[11px] font-bold px-3 py-1.5 rounded-full flex items-center gap-1.5 shadow">
                <LocateFixed className="w-3.5 h-3.5 animate-pulse text-blue-400" />
                Getting live GPS location...
              </div>
            )}
          </div>

          {error && (
            <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          {/* Live GPS Reset + Optional Custom Origin Switcher */}
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={handleUseLiveGps}
              className={`px-2.5 py-2 rounded-xl text-xs font-bold shrink-0 flex items-center gap-1 border ${
                originMode === 'live'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
              }`}
              title="Start from live GPS location"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              Live GPS
            </button>
            <div className="flex-1 min-w-0">
              <PlaceAutocompleteInput
                value={customStart}
                onChange={setCustomStart}
                onSelectPlace={(place: PlaceSuggestion) => {
                  stopGpsWatch();
                  setOriginMode('custom');
                  setGpsNotice('');
                  setFollowLive(false);
                  lastRoutedOriginRef.current = null;
                  hasInitialFitRef.current = false;
                  setOrigin({ lat: place.lat, lng: place.lng, label: place.fullLabel });
                }}
                onEnter={handleSetCustomOrigin}
                placeholder="Or type custom starting road/area..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs text-black outline-none focus:border-black"
              />
            </div>
            <button
              type="button"
              onClick={handleSetCustomOrigin}
              className="px-3 py-2 bg-black text-white rounded-xl text-xs font-bold shrink-0"
            >
              Set Start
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
            {originMode === 'locating' ? (
              <p className="text-xs text-blue-600 font-medium">Locking onto your live GPS location before plotting route...</p>
            ) : steps.length === 0 && !loading ? (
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
