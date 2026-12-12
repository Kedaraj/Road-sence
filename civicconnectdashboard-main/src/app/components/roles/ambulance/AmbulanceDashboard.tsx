import { useState, useEffect, useRef } from 'react';
import { Bell, User, Siren, MapPin, Hospital, Zap, Home, Map, CheckCircle, AlertTriangle, Navigation, X, LogOut, Volume2, VolumeX } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api, isAmbulanceDispatched, formatIssueType, openDirections } from '../../../../api';
import { ProfilePage } from './ProfilePage';
import { IncidentPopup } from './IncidentPopup';
import { ReportedByCard } from '../../ReportedByCard';

const HOSPITALS = [
  { name: 'KLES Hospital, Nehru Nagar', lat: 15.8440, lng: 74.5040, beds: 12, dist: '1.2 km' },
  { name: 'Institute of Medical Sciences', lat: 15.8650, lng: 74.5050, beds: 8, dist: '2.8 km' },
  { name: 'District Central Hospital', lat: 15.8520, lng: 74.5020, beds: 15, dist: '1.5 km' },
  { name: 'Jeevan Sanjeevini Hospital', lat: 15.8380, lng: 74.4960, beds: 6, dist: '3.1 km' },
];

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

async function playAlertSound(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    if (ctx.state !== 'running') return false;
    const t = (f: number, s: number, d: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.connect(g);
      g.connect(ctx.destination);
      o.frequency.value = f;
      o.type = 'sawtooth';
      g.gain.setValueAtTime(0.35, ctx.currentTime + s);
      g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + s + d);
      o.start(ctx.currentTime + s);
      o.stop(ctx.currentTime + s + d);
    };
    t(920, 0, 0.22);
    t(660, 0.22, 0.22);
    t(920, 0.44, 0.22);
    t(660, 0.66, 0.22);
    t(1120, 0.88, 0.38);
    try {
      navigator.vibrate?.([300, 120, 300, 120, 450]);
    } catch {}
    return true;
  } catch {
    return false;
  }
}

// ─── Incident Map ──────────────────────────────────────────
function AmbulanceMap({ incidents, onSelect }: { incidents: any[]; onSelect: (i: any) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }
    const map = L.map(ref.current, { zoomControl: false, attributionControl: false }).setView([15.85, 74.50], 13);
    mapRef.current = map;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, zIndex: 1 }).addTo(map);
    L.tileLayer('https://mt{s}.google.com/vt/lyrs=m,traffic&x={x}&y={y}&z={z}', { subdomains: ['0', '1', '2', '3'], maxZoom: 20, zIndex: 2 }).addTo(map);
    // Hospitals
    HOSPITALS.forEach(h => {
      const ic = L.divIcon({ className: '', html: '<div style="width:28px;height:28px;border-radius:50%;background:#3B82F6;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;font-size:13px">🏥</div>', iconSize: [28, 28], iconAnchor: [14, 14] });
      L.marker([h.lat, h.lng], { icon: ic }).addTo(map).bindPopup(`<b>🏥 ${h.name}</b><br/>${h.beds} beds`);
    });
    // Incidents
    const pColor: Record<string,string> = { high: '#EF4444', medium: '#F97316', low: '#22C55E' };
    const pts: [number, number][] = [];
    incidents.forEach(inc => {
      if (!inc.location?.lat) return;
      const solved = inc.status === 'resolved' || inc.status === 'closed';
      const c = solved ? '#6B7280' : (pColor[inc.priority] || '#F97316');
      const e = solved ? '✅' : (inc.type === 'accident' ? '🚗' : '🚨');
      const ic = L.divIcon({ className: '', html: `<div style="width:30px;height:30px;border-radius:50%;background:${c};border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;font-size:13px;cursor:pointer">${e}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] });
      L.marker([inc.location.lat, inc.location.lng], { icon: ic }).addTo(map).on('click', () => onSelect(inc))
        .bindPopup(`<b>${inc.title || inc.type}</b><br/><small>${inc.location.address || ''}</small>`);
      pts.push([inc.location.lat, inc.location.lng]);
    });
    if (pts.length > 0) map.fitBounds(pts, { padding: [30, 30], maxZoom: 14 });
    setTimeout(() => map.invalidateSize(), 100);
    return () => { mapRef.current?.remove(); mapRef.current = null; };
  }, [incidents]);
  return <div ref={ref} className="relative isolate z-0 w-full rounded-2xl overflow-hidden border border-gray-200 shadow-xs" style={{ height: 260 }} />;
}

// ─── Main Dashboard ────────────────────────────────────────
interface AmbulanceDashboardProps {
  onLogout?: () => void;
}

export function AmbulanceDashboard({ onLogout }: AmbulanceDashboardProps) {
  const [page, setPage] = useState('dashboard');
  const [emergencyMode, setEmergencyMode] = useState(false);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any>(null);
  const [alertData, setAlertData] = useState<any>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [alarmMuted, setAlarmMuted] = useState(false);
  const [audioArmed, setAudioArmed] = useState(false);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const user = api.getUser();

  const armAudio = async () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    setAudioArmed(Boolean(ctx && ctx.state === 'running'));
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  };

  useEffect(() => {
    const unlock = () => {
      const ctx = getAudioContext();
      if (ctx) {
        ctx.resume().then(() => {
          setAudioArmed(ctx.state === 'running');
        }).catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Repeat emergency siren every 2.4s while banner is active and unmuted
  useEffect(() => {
    if (!showBanner || alarmMuted) return;
    playAlertSound().then((played) => { if (played) setAudioArmed(true); });
    const sirenLoop = setInterval(() => {
      playAlertSound().then((played) => { if (played) setAudioArmed(true); });
    }, 2400);
    return () => clearInterval(sirenLoop);
  }, [showBanner, alarmMuted, alertData?._id]);

  const triggerEmergencyAlert = (inc: any) => {
    const id = inc?._id ? String(inc._id) : '';
    if (id) {
      if (seenIdsRef.current.has(id)) return;
      seenIdsRef.current.add(id);
    }
    setAlarmMuted(false);
    playAlertSound().then((played) => { if (played) setAudioArmed(true); });
    setAlertData(inc);
    setShowBanner(true);
    const issue = formatIssueType(inc.type);
    toast.error(`🚨 AMBULANCE DISPATCH [${issue.icon} ${issue.label}]: ${inc.title || issue.label}\n📍 ${inc.location?.address || 'Unknown'}`, { duration: 10000 });
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(`🚑 Ambulance Dispatch (${issue.label})`, {
          body: `${inc.title || issue.label} — ${inc.location?.address || 'Check dashboard'}`,
        });
      }
    } catch {}
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = setTimeout(() => setShowBanner(false), 30000);
  };

  const fetchIncidents = async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const d = await api.getIncidents();
      const list: any[] = Array.isArray(d) ? d : d.incidents || d.data || [];
      setIncidents(list);
      const relevant = list.filter(
        i => (i.type === 'medical' || (i.type === 'accident' && isAmbulanceDispatched(i))) &&
          i.status !== 'resolved' && i.status !== 'closed'
      );
      if (!initializedRef.current) {
        relevant.forEach(i => { if (i._id) seenIdsRef.current.add(String(i._id)); });
        initializedRef.current = true;
      } else {
        const newestUnseen = relevant.find(i => i._id && !seenIdsRef.current.has(String(i._id)));
        relevant.forEach(i => { if (i._id) seenIdsRef.current.add(String(i._id)); });
        if (newestUnseen) {
          triggerEmergencyAlert(newestUnseen);
        }
      }
    } catch { if (!quiet) setIncidents([]); }
    if (!quiet) setLoading(false);
  };

  useEffect(() => {
    fetchIncidents();
    const timer = setInterval(() => fetchIncidents(true), 10000);
    return () => {
      clearInterval(timer);
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    };
  }, []);

  // Socket.IO real-time alerts
  useEffect(() => {
    const socket = api.createSocket();
    socket.on('connect', () => {
      socket.emit('join-role', 'ambulance');
      fetchIncidents(true);
    });
    socket.on('incident-update', (data: any) => {
      if (data?.incident?.type === 'accident' && !isAmbulanceDispatched(data.incident)) {
        return;
      }
      if (data?.type === 'new' && data?.incident) {
        const needsAmbulance =
          !data.silent &&
          (data.incident.type === 'medical' ||
            (data.incident.type === 'accident' && isAmbulanceDispatched(data.incident)) ||
            data.incident.priority === 'critical');

        if (needsAmbulance) {
          triggerEmergencyAlert(data.incident);
        }
        fetchIncidents(true);
      } else {
        fetchIncidents(true);
      }
    });
    socket.on('new-alert', (alert: any) => {
      if (alert?.silent) return;
      if (Array.isArray(alert?.targetRoles) && alert.targetRoles.length > 0 && !alert.targetRoles.includes('ambulance') && !alert.targetRoles.includes('all')) {
        return;
      }
      fetchIncidents(true);
    });
    return () => { socket.disconnect(); };
  }, []);

  const handleAccept = async (id: string) => {
    try {
      await api.updateIncident(id, { status: 'in_progress', assignedTo: user?._id, progress: 25, workReport: 'Ambulance unit dispatched to scene.' });
      toast.success('🚑 Emergency accepted! Navigating...');
      setEmergencyMode(true);
      fetchIncidents();
    } catch { toast.error('Failed to accept'); }
  };

  const handleUpdateWork = async (id: string, data: { status?: string; progress?: number; workReport?: string }) => {
    try {
      await api.updateIncident(id, data);
      toast.success(`✅ Work progress (${data.progress ?? 0}%) & report saved!`);
      fetchIncidents(true);
    } catch { toast.error('Failed to update work progress'); }
  };

  const ambulanceIncidents = incidents.filter(
    i => i.type === 'medical' || (i.type === 'accident' && isAmbulanceDispatched(i))
  );
  const activeCount = ambulanceIncidents.filter(i => i.status === 'pending' || i.status === 'open' || i.status === 'active').length;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const tabs = [
    { id: 'dashboard', icon: Home, label: 'Home' },
    { id: 'map', icon: Map, label: 'Map' },
    { id: 'alerts', icon: Bell, label: 'Alerts' },
    { id: 'trips', icon: CheckCircle, label: 'Trips' },
    { id: 'profile', icon: User, label: 'Profile' },
  ];

  const renderPage = () => {
    if (page === 'profile') return <ProfilePage onLogout={onLogout} />;
    if (page === 'map') return (
      <div className="p-4 pt-14">
        <h2 className="text-2xl font-bold text-black mb-3">Emergency Map</h2>
        <AmbulanceMap incidents={ambulanceIncidents} onSelect={setSelected} />
        <div className="flex gap-3 mt-2 px-1">
          <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-full bg-red-500" /><span className="text-[10px] text-gray-500">Critical</span></div>
          <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-full bg-orange-500" /><span className="text-[10px] text-gray-500">Urgent</span></div>
          <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-full bg-blue-500" /><span className="text-[10px] text-gray-500">Hospital</span></div>
        </div>
      </div>
    );
    if (page === 'alerts') return (
      <div className="p-4 pt-14 pb-28">
        <h2 className="text-2xl font-bold text-black mb-3">Emergency Alerts</h2>
        <div className="space-y-3">
          {ambulanceIncidents.filter(i => i.status !== 'resolved' && i.status !== 'closed').map((inc, i) => (
            <motion.div key={inc._id || i} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
              onClick={() => setSelected(inc)} className="bg-white rounded-xl p-4 border border-gray-200 cursor-pointer hover:shadow-md">
              <div className="flex items-start gap-3">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center ${inc.priority === 'high' ? 'bg-red-100' : 'bg-orange-100'}`}>
                  <AlertTriangle className={`w-5 h-5 ${inc.priority === 'high' ? 'text-red-600' : 'text-orange-600'}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700 mb-1">
                    {formatIssueType(inc.type).icon} {formatIssueType(inc.type).label}
                  </span>
                  <h4 className="font-semibold text-black text-sm">{inc.title || inc.type}</h4>
                  <p className="text-xs text-gray-500 flex items-center gap-1 mt-1"><MapPin className="w-3 h-3" />{inc.location?.address?.split(',')[0] || 'Unknown'}</p>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${inc.priority === 'high' ? 'bg-red-100 text-red-600' : 'bg-orange-100 text-orange-600'}`}>{(inc.priority || 'medium').toUpperCase()}</span>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    );
    if (page === 'trips') return (
      <div className="p-4 pt-14 pb-28">
        <h2 className="text-2xl font-bold text-black mb-1">Emergency Trips</h2>
        <p className="text-sm text-gray-500 mb-4">Completed medical transports & responses</p>
        {ambulanceIncidents.filter(i => i.status === 'resolved' || i.status === 'in_progress').map((inc, i) => (
          <div key={inc._id || i} className="bg-gray-50 rounded-xl p-3 mb-3 border border-gray-200">
            <div className="flex justify-between items-center">
              <div>
                <h4 className="font-semibold text-sm text-black">{inc.title || inc.type}</h4>
                <p className="text-xs text-gray-500 mt-1">{inc.location?.address?.split(',')[0] || 'Unknown'}</p>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${inc.status === 'resolved' ? 'bg-green-100 text-green-600' : 'bg-blue-100 text-blue-600'}`}>{inc.status === 'resolved' ? '✅ DONE' : 'IN PROGRESS'}</span>
            </div>
          </div>
        ))}
        {ambulanceIncidents.filter(i => i.status === 'resolved' || i.status === 'in_progress').length === 0 && <p className="text-center text-gray-400 py-8 text-sm">No trip reports yet</p>}
      </div>
    );

    // Dashboard home
    return (
      <>
        {/* Compact Sticky Top Bar */}
        <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-gray-100 px-4 py-3 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-red-600 flex items-center justify-center text-white shadow-sm shrink-0">
                <span className="text-lg">🚑</span>
              </div>
              <div>
                <h1 className="text-xl font-black text-black tracking-tight">Ambulance Authority</h1>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <motion.div className={`w-2 h-2 rounded-full ${emergencyMode ? 'bg-red-500' : 'bg-green-500'}`} animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 1, repeat: Infinity }} />
                  <span className={`text-[11px] font-bold ${emergencyMode ? 'text-red-600' : 'text-green-600'}`}>
                    {emergencyMode ? '🚨 EMERGENCY ACTIVE' : 'Emergency Medical Response'}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => { armAudio().then(() => playAlertSound()); toast.success('🔔 Siren alarm enabled & tested'); }}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 transition-colors ${audioArmed ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700 animate-pulse'}`}
                title="Enable & Test Emergency Siren"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{audioArmed ? 'Siren On' : 'Arm Siren'}</span>
              </button>
              <button onClick={() => setPage('alerts')} className="relative p-2 rounded-xl bg-gray-50 hover:bg-gray-100 transition-colors"><Bell className="w-5 h-5 text-black" />{activeCount > 0 && <span className="absolute top-0 right-0 w-4 h-4 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">{activeCount}</span>}</button>
              <button onClick={() => setPage('profile')} className="w-9 h-9 rounded-xl bg-gray-100 hover:bg-gray-200 flex items-center justify-center transition-colors"><User className="w-5 h-5 text-gray-700" /></button>
              <button onClick={() => onLogout?.()} className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 flex items-center gap-1 text-xs font-bold transition-colors" title="Logout">
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Body Content */}
        <div className="p-4 space-y-4 pb-28">
          <motion.button onClick={() => { setEmergencyMode(!emergencyMode); toast[emergencyMode ? 'info' : 'success'](emergencyMode ? 'Emergency mode off' : '🚨 Emergency Mode Activated!'); }}
            whileTap={{ scale: 0.98 }} className={`w-full py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-all ${emergencyMode ? 'bg-yellow-400 text-black shadow-yellow-400/20' : 'bg-red-600 text-white shadow-red-600/20'}`}>
            <Siren className="w-5 h-5" />{emergencyMode ? 'DEACTIVATE EMERGENCY' : 'ACTIVATE EMERGENCY MODE'}
          </motion.button>
          {/* Stats */}
          <div className="grid grid-cols-3 gap-2">
            {[{ l: 'Active', v: activeCount, c: 'bg-red-50 text-red-600' }, { l: 'In Progress', v: ambulanceIncidents.filter(i => i.status === 'in_progress').length, c: 'bg-blue-50 text-blue-600' }, { l: 'Resolved', v: ambulanceIncidents.filter(i => i.status === 'resolved').length, c: 'bg-green-50 text-green-600' }].map(s => (
              <div key={s.l} className={`${s.c} rounded-2xl p-3 text-center`}><div className="text-xl font-bold">{s.v}</div><div className="text-[10px] font-medium opacity-70">{s.l}</div></div>
            ))}
          </div>

          {/* Green Corridor */}
          <AnimatePresence>
            {emergencyMode && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="bg-green-50 border border-green-200 rounded-2xl p-4">
                <div className="flex items-center gap-2 mb-2"><Zap className="w-5 h-5 text-green-600" /><h3 className="text-black font-semibold">Green Corridor Active</h3><span className="ml-auto px-2 py-0.5 bg-green-600 rounded-full text-xs font-bold text-white">LIVE</span></div>
                {['🚦 Traffic signals synchronized', '🚔 Police stations notified', '✅ Route cleared', '🏥 Hospital alerted'].map((s, i) => <div key={i} className="text-sm text-green-700 py-0.5">{s}</div>)}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Map */}
          <div>
            <div className="flex justify-between items-center mb-2"><h3 className="font-bold text-black flex items-center gap-2"><MapPin className="w-4 h-4 text-red-500" />Emergency Map</h3><button onClick={() => setPage('map')} className="text-xs font-bold text-black">Full Map →</button></div>
            <AmbulanceMap incidents={ambulanceIncidents} onSelect={setSelected} />
          </div>

          {/* Emergency Requests */}
          <div>
            <div className="flex justify-between items-center mb-2"><h3 className="font-bold text-black flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-red-500" />Emergency Requests</h3><span className="text-xs text-red-500 font-bold">{activeCount} active</span></div>
            {loading && <div className="flex justify-center py-6"><div className="w-5 h-5 border-2 border-black border-t-transparent rounded-full animate-spin" /></div>}
            {ambulanceIncidents.filter(i => i.status !== 'resolved' && i.status !== 'closed').slice(0, 6).map((inc, i) => (
              <motion.div key={inc._id || i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
                className="bg-white rounded-2xl border border-gray-200 overflow-hidden mb-3 cursor-pointer hover:shadow-md" onClick={() => setSelected(inc)}>
                <div className="h-1" style={{ backgroundColor: inc.priority === 'high' ? '#EF4444' : '#F97316' }} />
                <div className="p-3">
                  <div className="flex items-start gap-3 mb-2">
                    <div className="w-9 h-9 rounded-xl bg-red-50 flex items-center justify-center text-base">{inc.type === 'accident' ? '🚗' : '🚨'}</div>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-semibold text-black text-sm truncate">{inc.title || inc.type}</h4>
                      <p className="text-xs text-gray-500 flex items-center gap-1"><MapPin className="w-3 h-3" />{inc.location?.address?.split(',')[0] || 'Unknown'}</p>
                      <ReportedByCard reportedBy={inc.reportedBy} fallbackPhone={inc.reporterPhone} compact />
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${inc.priority === 'high' ? 'bg-red-100 text-red-600' : 'bg-orange-100 text-orange-600'}`}>{(inc.priority || 'medium').toUpperCase()}</span>
                  </div>
                  <div className="flex gap-2" onClick={e => e.stopPropagation()}>
                    <button onClick={() => { setSelected(inc); }} className="flex-1 py-2 bg-blue-50 rounded-lg text-blue-600 text-xs font-medium">Details</button>
                    <button onClick={() => handleAccept(inc._id)} className="flex-1 py-2 bg-red-500 text-white rounded-lg text-xs font-bold">🚑 Respond</button>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>

          {/* Nearby Hospitals */}
          <div>
            <h3 className="font-bold text-black flex items-center gap-2 mb-2"><Hospital className="w-4 h-4 text-blue-500" />Nearby Hospitals</h3>
            {HOSPITALS.map((h, i) => (
              <div key={i} className="bg-gray-50 rounded-xl p-3 flex items-center justify-between mb-2 border border-gray-100">
                <div><div className="text-black font-medium text-sm">{h.name}</div><div className="text-xs text-gray-500 mt-0.5">{h.dist} • {h.beds} beds available</div></div>
                <button onClick={() => openDirections({ lat: h.lat, lng: h.lng, address: h.name })}
                  className="px-3 py-1.5 bg-blue-100 text-blue-600 rounded-lg text-xs font-bold flex items-center gap-1"><Navigation className="w-3 h-3" />Navigate</button>
              </div>
            ))}
          </div>
        </div>
      </>
    );
  };

  return (
    <div className="relative h-full overflow-hidden bg-white">
      <div className="relative z-10 h-full overflow-y-auto pb-24">{renderPage()}</div>
      {/* Bottom Nav */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200 shadow-lg">
        <div className="grid grid-cols-5 max-w-md mx-auto">
          {tabs.map(tab => { const active = page === tab.id; return (
            <button key={tab.id} onClick={() => setPage(tab.id)} className="relative p-4 flex flex-col items-center gap-1">
              <tab.icon className={`w-6 h-6 ${active ? 'text-black' : 'text-gray-400'}`} fill={active ? 'black' : 'none'} />
              <span className={`text-xs ${active ? 'text-black font-medium' : 'text-gray-400'}`}>{tab.label}</span>
              {active && <motion.div layoutId="amb-nav" className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-1 bg-black rounded-full" transition={{ type: 'spring', duration: 0.6 }} />}
            </button>
          ); })}
        </div>
      </div>
      {/* Alert Banner */}
      <AnimatePresence>
        {showBanner && alertData && (
          <motion.div initial={{ y: -120, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -120, opacity: 0 }} className="fixed top-0 left-0 right-0 z-[9999] p-3 pt-12">
            <div className="bg-white rounded-2xl border-2 border-red-500 p-4 shadow-2xl mx-2" style={{ animation: 'alertPulse 1s ease-in-out infinite' }}>
              <style>{`@keyframes alertPulse { 0%,100% { border-color: #f87171; box-shadow: 0 0 0 0 rgba(239,68,68,0.45); } 50% { border-color: #dc2626; box-shadow: 0 0 24px 6px rgba(239,68,68,0.35); } }`}</style>
              <div className="flex items-start gap-3">
                <motion.div className="w-12 h-12 rounded-xl bg-red-600 flex items-center justify-center shrink-0" animate={{ scale: [1, 1.12, 1] }} transition={{ duration: 0.45, repeat: Infinity }}>
                  <Siren className="w-6 h-6 text-white" />
                </motion.div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                    <p className="text-xs font-black text-red-600 uppercase tracking-wide">🚨 New Ambulance Emergency</p>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                      {formatIssueType(alertData.type).icon} {formatIssueType(alertData.type).label}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-black truncate">{alertData.title || alertData.type}</p>
                  <p className="text-xs text-gray-500 truncate">{alertData.location?.address || 'Unknown'}</p>
                  <p className="text-[10px] text-gray-400 mt-1">Priority: {(alertData.priority || 'high').toUpperCase()}</p>
                </div>
                <button
                  onClick={() => { setAlarmMuted(m => !m); armAudio(); }}
                  className="w-8 h-8 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0"
                  title={alarmMuted ? 'Unmute Siren' : 'Mute Siren'}
                >
                  {alarmMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button onClick={() => setShowBanner(false)} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center shrink-0"><X className="w-4 h-4" /></button>
              </div>
              <div className="flex gap-2 mt-3">
                <button onClick={() => { setSelected(alertData); setShowBanner(false); }} className="flex-1 py-2 bg-red-600 text-white rounded-xl text-xs font-bold">View & Respond</button>
                <button onClick={() => setShowBanner(false)} className="flex-1 py-2 bg-gray-100 text-gray-600 rounded-xl text-xs font-medium">Dismiss</button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Incident Detail */}
      <AnimatePresence>
        {selected && <IncidentPopup incident={selected} onClose={() => setSelected(null)} onAccept={handleAccept} onUpdate={handleUpdateWork} />}
      </AnimatePresence>
    </div>
  );
}
