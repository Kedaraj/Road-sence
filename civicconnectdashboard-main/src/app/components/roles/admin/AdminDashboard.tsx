import { useState, useEffect, useRef } from 'react';
import { Bell, User, BarChart3, AlertTriangle, Home, Map, MapPin, X, Shield, Trash2, LogOut, Search, RefreshCw, FileText } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api, isAmbulanceDispatched, formatIssueType } from '../../../../api';
import { ProfilePage } from './ProfilePage';
import { IncidentPopup } from './IncidentPopup';
import { ReportedByCard } from '../../ReportedByCard';

function playAlert() { try { const c=new(window.AudioContext||(window as any).webkitAudioContext)(); const t=(f:number,s:number,d:number)=>{const o=c.createOscillator(),g=c.createGain();o.connect(g);g.connect(c.destination);o.frequency.value=f;o.type='sine';g.gain.setValueAtTime(0.25,c.currentTime+s);g.gain.exponentialRampToValueAtTime(0.01,c.currentTime+s+d);o.start(c.currentTime+s);o.stop(c.currentTime+s+d);}; t(800,0,0.15);t(1000,0.15,0.15);t(800,0.3,0.15);t(1000,0.45,0.3); } catch{} }

function CityMap({incidents,onSelect}:{incidents:any[];onSelect:(i:any)=>void}){
  const ref=useRef<HTMLDivElement>(null); const m=useRef<L.Map|null>(null);
  useEffect(()=>{
    if(!ref.current)return; if(m.current){m.current.remove();m.current=null;}
    const map=L.map(ref.current,{zoomControl:false,attributionControl:false}).setView([15.85,74.50],13);
    m.current=map; L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,zIndex:1}).addTo(map);
    L.tileLayer('https://mt{s}.google.com/vt/lyrs=m,traffic&x={x}&y={y}&z={z}',{subdomains:['0','1','2','3'],maxZoom:20,zIndex:2}).addTo(map);
    const pc:Record<string,string>={critical:'#EF4444',high:'#EF4444',medium:'#F97316',low:'#22C55E'}; const pts:[number,number][]=[];
    const te:Record<string,string>={accident:'🚗',traffic_jam:'🚦',pothole:'🕳️',road_damage:'🛣️',waterlogging:'🌊',illegal_parking:'🅿️'};
    incidents.forEach(inc=>{if(!inc.location?.lat)return; const s=inc.status==='resolved'||inc.status==='closed'; const c=s?'#6B7280':(pc[inc.priority]||'#F97316'); const e=s?'✅':(te[inc.type]||'📋');
      const ic=L.divIcon({className:'',html:`<div style="width:28px;height:28px;border-radius:50%;background:${c};border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;font-size:12px;cursor:pointer">${e}</div>`,iconSize:[28,28],iconAnchor:[14,14]});
      L.marker([inc.location.lat,inc.location.lng],{icon:ic}).addTo(map).on('click',()=>onSelect(inc)).bindPopup(`<b>${inc.title||inc.type}</b><br/><small>${inc.location.address||''}</small>`);
      pts.push([inc.location.lat,inc.location.lng]);});
    if(pts.length>0)map.fitBounds(pts,{padding:[30,30],maxZoom:14});
    setTimeout(()=>map.invalidateSize(),100);
    return()=>{m.current?.remove();m.current=null;};
  },[incidents]);
  return <div ref={ref} className="relative isolate z-0 w-full rounded-2xl overflow-hidden border border-gray-200 shadow-xs" style={{height:280}}/>;
}

interface AdminDashboardProps {
  onLogout?: () => void;
}

export function AdminDashboard({ onLogout }: AdminDashboardProps) {
  const [page, setPage] = useState('dashboard');
  const [incidents, setIncidents] = useState<any[]>([]);
  const [complaints, setComplaints] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [activeLocs, setActiveLocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any>(null);
  const [alertData, setAlertData] = useState<any>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [filter, setFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [casesView, setCasesView] = useState<'incidents' | 'complaints'>('incidents');

  const fetchAll = async (quiet = false) => {
    if (!quiet) setLoading(true);
    try { const d = await api.getIncidents({ limit: '500' }); setIncidents(Array.isArray(d)?d:d.incidents||d.data||[]); } catch { if (!quiet) setIncidents([]); }
    try { const c = await api.getComplaints(); setComplaints(Array.isArray(c)?c:[]); } catch { if (!quiet) setComplaints([]); }
    try { const a = await api.getAlerts(); setAlerts(Array.isArray(a)?a:a.alerts||a.data||[]); } catch { if (!quiet) setAlerts([]); }
    try { const u = await api.getUsers(); setUsersList(Array.isArray(u)?u:[]); } catch { if (!quiet) setUsersList([]); }
    try { const l = await api.getActiveLocations(); setActiveLocs(Array.isArray(l)?l:[]); } catch { if (!quiet) setActiveLocs([]); }
    if (!quiet) setLoading(false);
  };
  useEffect(() => {
    fetchAll();
    const timer = setInterval(() => fetchAll(true), 12000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const s = api.createSocket();
    s.on('connect', () => {
      s.emit('join-role','admin');
      fetchAll(true);
    });
    s.on('incident-update', (d:any) => {
      if (d?.type === 'new' && d?.incident) {
        fetchAll(true);
        const issue = formatIssueType(d.incident.type);
        if (d.silent) {
          toast.info(`ℹ️ Silent Incident Log [${issue.icon} ${issue.label}]: ${d.incident.title || issue.label}`, { duration: 4000 });
        } else {
          playAlert();
          setAlertData(d.incident);
          setShowBanner(true);
          toast.error(`🚨 [${issue.icon} ${issue.label}] ${d.incident.title || issue.label}\n📍 ${d.incident.location?.address || ''}`, { duration: 6000 });
          setTimeout(() => setShowBanner(false), 15000);
        }
      } else {
        fetchAll(true);
      }
    });
    s.on('new-alert', () => fetchAll(true));
    return () => { s.disconnect(); };
  }, []);

  const resolve = async (id:string) => { try { await api.updateIncident(id,{status:'resolved'}); toast.success('✅ Resolved!'); fetchAll(); } catch{toast.error('Failed');} };
  const updateCase = async (id: string, data: { status?: string; priority?: string; notes?: string; progress?: number; workReport?: string }) => {
    try {
      await api.updateIncident(id, data);
      toast.success('✅ Case updated!');
      fetchAll();
    } catch {
      toast.error('Failed to update case');
    }
  };
  const updateComplaintStatus = async (id: string, status: string) => {
    try {
      await api.updateComplaint(id, { status });
      toast.success(`✅ Complaint marked ${status}`);
      fetchAll();
    } catch {
      toast.error('Failed to update complaint');
    }
  };
  const deleteInc = async (id:string) => { try { await api.deleteIncident(id); toast.success('🗑️ Deleted'); fetchAll(); } catch{toast.error('Failed');} };

  const open=incidents.filter(i=>i.status==='pending'||i.status==='open'||i.status==='active').length;
  const prog=incidents.filter(i=>i.status==='in_progress').length;
  const solved=incidents.filter(i=>i.status==='resolved'||i.status==='closed').length;
  const filtered = incidents
    .filter(i =>
      filter === 'all'
        ? true
        : filter === 'open'
        ? (i.status === 'pending' || i.status === 'open' || i.status === 'active')
        : filter === 'resolved'
        ? (i.status === 'resolved' || i.status === 'closed')
        : i.status === filter
    )
    .filter(i => (typeFilter === 'all' ? true : i.type === typeFilter))
    .filter(i => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        (i.title || '').toLowerCase().includes(q) ||
        (i.type || '').toLowerCase().includes(q) ||
        (i.description || '').toLowerCase().includes(q) ||
        (i.location?.address || '').toLowerCase().includes(q) ||
        (i.reportedBy?.name || '').toLowerCase().includes(q)
      );
    });

  const policeCount = usersList.filter(u => u.role === 'police').length;
  const ambulanceCount = usersList.filter(u => u.role === 'ambulance').length;
  const constructionCount = usersList.filter(u => u.role === 'construction').length;
  const citizenCount = usersList.filter(u => u.role === 'user').length;
  const activeAlertsCount = alerts.filter(a => !a.isResolved).length;
  const criticalOpenCount = incidents.filter(i => (i.priority === 'critical' || i.priority === 'high') && i.status !== 'resolved' && i.status !== 'closed').length;

  const tabs=[{id:'dashboard',icon:Home,label:'Home'},{id:'incidents',icon:FileText,label:'Cases'},{id:'map',icon:Map,label:'Map'},{id:'analytics',icon:BarChart3,label:'Analytics'},{id:'profile',icon:User,label:'Profile'}];

  const renderPage = () => {
    if(page==='profile') return <ProfilePage onLogout={onLogout}/>;
    if(page==='map') return (
      <div className="p-4 pt-14"><h2 className="text-2xl font-bold text-black mb-3">City Overview Map</h2>
        <CityMap incidents={incidents} onSelect={setSelected}/>
        <div className="flex gap-3 mt-2"><div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-full bg-red-500"/><span className="text-[10px] text-gray-500">High</span></div><div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-full bg-orange-500"/><span className="text-[10px] text-gray-500">Medium</span></div><div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-full bg-green-500"/><span className="text-[10px] text-gray-500">Low</span></div><div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-full bg-gray-400"/><span className="text-[10px] text-gray-500">Resolved</span></div></div>
      </div>
    );
    if(page==='incidents') return (
      <div className="p-4 pt-12 pb-28">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-2xl font-black text-black tracking-tight">All Reports &amp; Cases</h2>
            <p className="text-xs text-gray-500 mt-0.5">Full administrative access to all incident cases &amp; citizen complaints</p>
          </div>
          <button
            onClick={fetchAll}
            className="p-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-black"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* View Toggle: Incident Cases vs Citizen Complaints */}
        <div className="flex gap-2 mb-3 bg-gray-100 p-1 rounded-2xl">
          <button
            onClick={() => setCasesView('incidents')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all ${casesView === 'incidents' ? 'bg-black text-white shadow-xs' : 'text-gray-600'}`}
          >
            Incidents &amp; Cases ({incidents.length})
          </button>
          <button
            onClick={() => setCasesView('complaints')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all ${casesView === 'complaints' ? 'bg-black text-white shadow-xs' : 'text-gray-600'}`}
          >
            Complaints ({complaints.length})
          </button>
        </div>

        {casesView === 'incidents' ? (
          <>
            {/* Search Bar */}
            <div className="relative mb-3">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search cases by title, type, address, or reporter..."
                className="w-full bg-gray-50 border border-gray-200 rounded-2xl pl-10 pr-4 py-2.5 text-xs font-medium text-black placeholder-gray-400 outline-none focus:border-black"
              />
            </div>

            {/* Status Filter Pills */}
            <div className="flex gap-2 mb-2.5 overflow-x-auto no-scrollbar pb-1">
              {['all','open','in_progress','resolved'].map(f=>(
                <button key={f} onClick={()=>setFilter(f)} className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${filter===f?'bg-black text-white shadow-xs':'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                  {f==='all'?`All (${incidents.length})`:f==='open'?`Open (${open})`:f==='in_progress'?`Progress (${prog})`:`Resolved (${solved})`}
                </button>
              ))}
            </div>

            {/* Type Filter Pills */}
            <div className="flex gap-1.5 mb-4 overflow-x-auto no-scrollbar pb-1">
              {['all','accident','traffic_jam','pothole','road_damage','waterlogging','illegal_parking','construction','medical'].map(t=>(
                <button key={t} onClick={()=>setTypeFilter(t)} className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap capitalize transition-all border ${typeFilter===t?'bg-blue-600 text-white border-blue-600':'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
                  {t === 'all' ? 'All Types' : t.replace(/_/g, ' ')}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              {filtered.length === 0 && (
                <div className="text-center py-10 bg-gray-50 rounded-2xl border border-gray-100 text-xs text-gray-400">
                  No matching cases found.
                </div>
              )}
              {filtered.map((inc,i)=>{const s=inc.status==='resolved'||inc.status==='closed'; return(
                <motion.div key={inc._id||i} initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{delay:i*0.02}} onClick={()=>setSelected(inc)}
                  className={`rounded-2xl border p-3.5 cursor-pointer hover:shadow-md transition-all ${s?'bg-emerald-50/50 border-emerald-200/80':'bg-white border-gray-200'}`}>
                  <div className="flex items-start gap-3">
                    {inc.images?.[0] ? (
                      <img src={inc.images[0]} alt="Evidence" className="w-11 h-11 rounded-xl object-cover shrink-0 border border-gray-100" />
                    ) : (
                      <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-base shrink-0 ${s?'bg-emerald-100 text-emerald-700':'bg-red-50 text-red-600'}`}>
                        {s?'✅':inc.type==='accident'?'🚗':inc.type==='pothole'?'🕳️':inc.type==='construction'?'🚧':'📋'}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className={`font-bold text-sm truncate ${s?'text-gray-700':'text-black'}`}>{inc.title||inc.type}</h4>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${s?'bg-emerald-100 text-emerald-700':inc.priority==='critical'||inc.priority==='high'?'bg-red-100 text-red-600':'bg-orange-100 text-orange-600'}`}>
                          {s ? inc.status.toUpperCase() : (inc.priority||'medium').toUpperCase()}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-1 flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 text-gray-400 shrink-0"/>
                        {inc.location?.address?.split(',')[0]||'Unknown'} • {inc.createdAt?new Date(inc.createdAt).toLocaleString():'Recently'}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <span className="text-[10px] font-semibold bg-gray-100 text-gray-600 px-2 py-0.5 rounded capitalize">
                          {(inc.type || 'other').replace(/_/g, ' ')}
                        </span>
                        {inc.reportedBy?.name && (
                          <span className="text-[10px] font-medium bg-blue-50 text-blue-700 px-2 py-0.5 rounded">
                            By: {inc.reportedBy.name}
                          </span>
                        )}
                        {inc.type === 'accident' && (
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${isAmbulanceDispatched(inc) ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600'}`}>
                            {isAmbulanceDispatched(inc) ? '🚑 Ambulance Req' : '🚔 Police Only'}
                          </span>
                        )}
                      </div>
                      <ReportedByCard reportedBy={inc.reportedBy} fallbackPhone={inc.reporterPhone} compact />
                    </div>
                  </div>
                  <div className="flex gap-2 mt-3 pt-2 border-t border-gray-100" onClick={e=>e.stopPropagation()}>
                    <button onClick={()=>setSelected(inc)} className="flex-1 py-2 bg-gray-100 hover:bg-gray-200 text-black rounded-xl text-xs font-bold transition-all">Manage Case</button>
                    {!s && <button onClick={()=>resolve(inc._id)} className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white rounded-xl text-xs font-bold transition-all">✅ Resolve</button>}
                    <button onClick={()=>deleteInc(inc._id)} className="py-2 px-3.5 bg-red-50 hover:bg-red-100 text-red-500 rounded-xl text-xs font-medium transition-colors" title="Delete"><Trash2 className="w-3.5 h-3.5"/></button>
                  </div>
                </motion.div>
              );})}
            </div>
          </>
        ) : (
          <div className="space-y-3">
            {complaints.length === 0 ? (
              <div className="text-center py-10 bg-gray-50 rounded-2xl border border-gray-100 text-xs text-gray-400">
                No citizen complaints recorded yet.
              </div>
            ) : (
              complaints.map((c, i) => (
                <div key={c._id || i} className="rounded-2xl border border-gray-200 bg-white p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-bold text-sm text-black truncate">{c.title}</h4>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${c.status === 'resolved' ? 'bg-emerald-100 text-emerald-700' : 'bg-orange-100 text-orange-700'}`}>
                      {c.status || 'pending'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600">{c.description}</p>
                  <p className="text-[11px] text-gray-400">
                    Category: {c.category} • {c.location?.address || 'No address'}
                  </p>
                  <ReportedByCard reportedBy={c.reportedBy} compact />
                  {c.status !== 'resolved' && (
                    <div className="flex gap-2 pt-1">
                      <button onClick={() => updateComplaintStatus(c._id, 'in_progress')} className="flex-1 py-1.5 bg-blue-50 text-blue-700 rounded-lg text-xs font-bold">In Progress</button>
                      <button onClick={() => updateComplaintStatus(c._id, 'resolved')} className="flex-1 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold">Resolve</button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    );
    if(page==='analytics') {
      const openPct = Math.round(open / (incidents.length || 1) * 100);
      const solvedPct = Math.round(solved / (incidents.length || 1) * 100);
      const inProgressPct = Math.round(prog / (incidents.length || 1) * 100);
      const criticalPct = Math.round(criticalOpenCount / (incidents.length || 1) * 100);
      const metrics = [
        { m: 'Open Incidents Share', c: openPct, textClass: 'text-red-600', barClass: 'bg-red-500' },
        { m: 'In Progress Share', c: inProgressPct, textClass: 'text-blue-600', barClass: 'bg-blue-500' },
        { m: 'Resolution Rate', c: solvedPct, textClass: 'text-green-600', barClass: 'bg-green-500' },
        { m: 'High/Critical Open Share', c: criticalPct, textClass: 'text-orange-600', barClass: 'bg-orange-500' },
      ];
      return (
        <div className="p-4 pt-14">
          <h2 className="text-2xl font-bold text-black mb-1">City Analytics</h2>
          <p className="text-sm text-gray-500 mb-4">Live database metrics ({incidents.length} total incidents)</p>
          <div className="space-y-3">
            {metrics.map(item=>(
              <div key={item.m} className="bg-white rounded-xl p-4 border border-gray-200">
                <div className="flex justify-between mb-2"><span className="text-black text-sm font-semibold">{item.m}</span><span className={`text-sm ${item.textClass} font-bold`}>{item.c}%</span></div>
                <div className="h-2 bg-gray-200 rounded-full overflow-hidden"><motion.div initial={{width:0}} animate={{width:`${item.c}%`}} className={`h-full ${item.barClass} rounded-full`}/></div>
              </div>
            ))}
          </div>
          <h3 className="font-bold text-black mt-5 mb-2">Incident Breakdown</h3>
          <div className="grid grid-cols-2 gap-2">
            {['accident','pothole','traffic_jam','road_damage','waterlogging','illegal_parking','construction','medical'].map(t=>{const c=incidents.filter(i=>i.type===t).length; return(
              <div key={t} className="bg-gray-50 rounded-xl p-3 border border-gray-100 flex items-center justify-between"><span className="text-sm text-gray-600 capitalize">{t.replace(/_/g,' ')}</span><span className="text-sm font-bold text-black">{c}</span></div>
            );})}
          </div>
        </div>
      );
    }
    // Home
    return (<>
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-gray-100 p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-sm shrink-0">
              <Shield className="w-5 h-5 text-white"/>
            </div>
            <div>
              <h1 className="text-xl font-black text-black tracking-tight">Admin Authority</h1>
              <p className="text-xs text-gray-400 mt-0.5 font-medium">Central System Administration</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={()=>setPage('incidents')} className="relative p-2 rounded-xl bg-gray-50 hover:bg-gray-100"><Bell className="w-5 h-5 text-black"/>{open>0&&<span className="absolute top-0 right-0 w-4 h-4 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">{open}</span>}</button>
            <button onClick={()=>setPage('profile')} className="w-9 h-9 rounded-xl bg-gray-100 hover:bg-gray-200 flex items-center justify-center"><User className="w-5 h-5 text-gray-700"/></button>
            <button onClick={()=>onLogout?.()} className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 flex items-center gap-1 text-xs font-bold" title="Logout">
              <LogOut className="w-4 h-4"/>
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div></div>
      </div>
      <div className="p-4 space-y-4">
        <div className="grid grid-cols-4 gap-2">
          {[{l:'Open',v:open,c:'bg-red-50 text-red-600'},{l:'Progress',v:prog,c:'bg-blue-50 text-blue-600'},{l:'Solved',v:solved,c:'bg-green-50 text-green-600'},{l:'Total',v:incidents.length,c:'bg-gray-50 text-black'}].map(s=>(
            <div key={s.l} className={`${s.c} rounded-xl p-2.5 text-center`}><div className="text-lg font-bold">{s.v}</div><div className="text-[10px] font-medium opacity-70">{s.l}</div></div>
          ))}
        </div>
        {/* City Map */}
        <div><div className="flex justify-between items-center mb-2"><h3 className="font-bold text-black flex items-center gap-2"><MapPin className="w-4 h-4 text-blue-500"/>City Map</h3><button onClick={()=>setPage('map')} className="text-xs font-bold text-black">Full Map →</button></div>
          <CityMap incidents={incidents} onSelect={setSelected}/></div>
        {/* Registered Units & System Status */}
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white border border-gray-200 rounded-xl p-3"><h4 className="text-black font-semibold text-sm mb-2">Registered Accounts</h4>
            {[{l:'Police Officers',v:String(policeCount),c:'text-blue-600'},{l:'Ambulance Units',v:String(ambulanceCount),c:'text-red-600'},{l:'PWD / Construction',v:String(constructionCount),c:'text-orange-600'},{l:'Citizens',v:String(citizenCount),c:'text-emerald-600'}].map(r=>(
              <div key={r.l} className="flex justify-between text-sm py-1"><span className="text-gray-500">{r.l}</span><span className={`${r.c} font-bold`}>{r.v}</span></div>
            ))}</div>
          <div className="bg-white border border-gray-200 rounded-xl p-3"><h4 className="text-black font-semibold text-sm mb-2">Live Operations</h4>
            {[{l:'Active Alerts',v:String(activeAlertsCount),c:'text-orange-600'},{l:'Critical / High',v:String(criticalOpenCount),c:'text-red-600'},{l:'Live GPS Units',v:String(activeLocs.length),c:'text-blue-600'},{l:'Resolution Rate',v:`${Math.round(solved/(incidents.length||1)*100)}%`,c:'text-green-600'}].map(r=>(
              <div key={r.l} className="flex justify-between text-sm py-1"><span className="text-gray-500">{r.l}</span><span className={`${r.c} font-bold`}>{r.v}</span></div>
            ))}</div>
        </div>
        {/* Recent Incidents */}
        <div><div className="flex justify-between items-center mb-2"><h3 className="font-bold text-black flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-red-500"/>Recent Incidents</h3><button onClick={()=>setPage('incidents')} className="text-xs font-bold text-red-500">View All →</button></div>
          {loading&&<div className="flex justify-center py-6"><div className="w-5 h-5 border-2 border-black border-t-transparent rounded-full animate-spin"/></div>}
          {!loading&&incidents.length===0&&<div className="bg-gray-50 border border-gray-100 rounded-xl p-4 text-center text-xs text-gray-400">No incidents reported yet.</div>}
          {incidents.slice(0,5).map((inc,i)=>{const s=inc.status==='resolved'||inc.status==='closed'; return(
            <motion.div key={inc._id||i} initial={{opacity:0}} animate={{opacity:1}} transition={{delay:i*0.04}} onClick={()=>setSelected(inc)}
              className="bg-white rounded-xl border border-gray-200 p-3 mb-2 cursor-pointer hover:shadow-md">
              <div className="flex items-center gap-3"><div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm ${s?'bg-green-50':'bg-red-50'}`}>{s?'✅':inc.type==='accident'?'🚗':'📋'}</div>
                <div className="flex-1 min-w-0"><h4 className="font-semibold text-sm text-black truncate">{inc.title||inc.type}</h4><p className="text-xs text-gray-500">{inc.location?.address?.split(',')[0]||'Unknown'}</p></div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${s?'bg-green-100 text-green-600':'bg-red-100 text-red-600'}`}>{s?'SOLVED':(inc.status||'PENDING').toUpperCase()}</span></div>
            </motion.div>
          );})}
        </div>
        {/* Live Operations Summary */}
        <div className="bg-gradient-to-br from-blue-50 to-purple-50 rounded-2xl p-4 border border-blue-100">
          <h3 className="font-bold text-black flex items-center gap-2 mb-3"><BarChart3 className="w-4 h-4 text-blue-600"/>Live Operations Summary</h3>
          {[
            { t: `${open} open incident(s) awaiting dispatch, ${prog} in progress`, c: open > 0 ? '🔴' : '🟢' },
            { t: `${activeAlertsCount} active broadcast alert(s) across city portals`, c: activeAlertsCount > 0 ? '🟡' : '🟢' },
            { t: `${solved} of ${incidents.length} total incidents resolved (${Math.round(solved / (incidents.length || 1) * 100)}% rate)`, c: '🟢' },
          ].map((p,i)=>(
            <div key={i} className="flex items-center gap-2 py-1.5"><span>{p.c}</span><span className="text-sm text-gray-700">{p.t}</span></div>
          ))}
        </div>
      </div>
    </>);
  };

  return (
    <div className="relative h-full overflow-hidden bg-white">
      <div className="relative z-10 h-full overflow-y-auto pb-24">{renderPage()}</div>
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200 shadow-lg"><div className="grid grid-cols-5 max-w-md mx-auto">
        {tabs.map(t=>{const a=page===t.id; return(<button key={t.id} onClick={()=>setPage(t.id)} className="relative p-4 flex flex-col items-center gap-1"><t.icon className={`w-6 h-6 ${a?'text-black':'text-gray-400'}`} fill={a?'black':'none'}/><span className={`text-xs ${a?'text-black font-medium':'text-gray-400'}`}>{t.label}</span>{a&&<motion.div layoutId="adm-nav" className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-1 bg-black rounded-full" transition={{type:'spring',duration:0.6}}/>}</button>)})}
      </div></div>
      <AnimatePresence>{showBanner&&alertData&&(
        <motion.div initial={{y:-120}} animate={{y:0}} exit={{y:-120}} className="fixed top-0 left-0 right-0 z-[60] p-3 pt-12">
          <div className="bg-white rounded-2xl border-2 border-blue-400 p-4 shadow-2xl mx-2" style={{animation:'ap 1s ease-in-out infinite'}}>
            <style>{`@keyframes ap{0%,100%{border-color:#60a5fa;box-shadow:0 0 0 0 rgba(59,130,246,0.4)}50%{border-color:#3b82f6;box-shadow:0 0 20px 4px rgba(59,130,246,0.3)}}`}</style>
            <div className="flex items-start gap-3"><motion.div className="w-12 h-12 rounded-xl bg-blue-600 flex items-center justify-center shrink-0" animate={{scale:[1,1.1,1]}} transition={{duration:0.5,repeat:Infinity}}><Shield className="w-6 h-6 text-white"/></motion.div>
              <div className="flex-1 min-w-0"><div className="flex items-center gap-1.5 flex-wrap mb-0.5"><p className="text-xs font-black text-blue-600 uppercase">🚨 New City Incident</p><span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">{formatIssueType(alertData.type).icon} {formatIssueType(alertData.type).label}</span></div><p className="text-sm font-bold text-black truncate">{alertData.title||alertData.type}</p><p className="text-xs text-gray-500 truncate">{alertData.location?.address||'Unknown'}</p></div>
              <button onClick={()=>setShowBanner(false)} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center"><X className="w-4 h-4"/></button></div>
            <div className="flex gap-2 mt-3"><button onClick={()=>{setSelected(alertData);setShowBanner(false)}} className="flex-1 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold">View & Manage</button><button onClick={()=>setShowBanner(false)} className="flex-1 py-2 bg-gray-100 text-gray-600 rounded-xl text-xs font-medium">Dismiss</button></div>
          </div>
        </motion.div>
      )}</AnimatePresence>
      <AnimatePresence>{selected&&<IncidentPopup incident={selected} onClose={()=>setSelected(null)} onResolve={resolve} onUpdate={updateCase} onDelete={deleteInc}/>}</AnimatePresence>
    </div>
  );
}
