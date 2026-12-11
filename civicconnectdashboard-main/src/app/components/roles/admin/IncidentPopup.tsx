import { useState } from 'react';
import { MapPin, Clock, Navigation, X, CheckCircle, Trash2, Shield, User } from 'lucide-react';
import { motion } from 'motion/react';
import { isAmbulanceDispatched } from '../../../../api';

interface IncidentPopupProps {
  incident: any;
  onClose: () => void;
  onResolve: (id: string) => void;
  onUpdate?: (id: string, data: { status?: string; priority?: string; notes?: string }) => Promise<void> | void;
  onDelete?: (id: string) => void;
}

export function IncidentPopup({ incident, onClose, onResolve, onUpdate, onDelete }: IncidentPopupProps) {
  const [status, setStatus] = useState<string>(incident.status || 'pending');
  const [notes, setNotes] = useState<string>(incident.notes || '');
  const [saving, setSaving] = useState(false);

  const solved = status === 'resolved' || status === 'closed';
  const openNav = () => {
    const { lat, lng } = incident.location || {};
    if (lat && lng) {
      navigator.geolocation?.getCurrentPosition(
        p => window.open(`https://www.google.com/maps/dir/?api=1&origin=${p.coords.latitude},${p.coords.longitude}&destination=${lat},${lng}&travelmode=driving`, '_blank'),
        () => window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`, '_blank')
      );
    }
  };

  const c = solved
    ? '#6B7280'
    : incident.priority === 'critical' || incident.priority === 'high'
    ? '#EF4444'
    : '#F97316';

  const handleSaveChanges = async () => {
    if (!onUpdate) return;
    setSaving(true);
    try {
      await onUpdate(incident._id, { status, notes });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-4">
      <motion.div
        initial={{ y: 200 }}
        animate={{ y: 0 }}
        exit={{ y: 200 }}
        className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[88vh] overflow-auto"
      >
        <div className="sticky top-0 bg-white border-b p-4 flex justify-between items-center rounded-t-3xl">
          <div>
            <h2 className="text-lg font-bold text-black">Full Case & Report Details</h2>
            <p className="text-[11px] text-gray-400 font-mono">ID: {incident._id}</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {incident.images?.[0] && (
            <div className="rounded-2xl overflow-hidden border border-gray-200 shadow-sm">
              <img src={incident.images[0]} alt="Incident photo" className="w-full h-52 object-cover" />
            </div>
          )}

          {solved ? (
            <div className="rounded-xl p-3 bg-green-50 border border-green-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle className="w-5 h-5 text-green-600" />
                <span className="text-green-700 font-bold text-sm">✅ {status.toUpperCase()}</span>
              </div>
              <span className="text-[11px] text-green-700">
                {incident.resolvedAt ? new Date(incident.resolvedAt).toLocaleString() : ''}
              </span>
            </div>
          ) : (
            <div className="rounded-xl p-3 flex justify-between items-center" style={{ backgroundColor: c + '20' }}>
              <span className="text-sm font-bold" style={{ color: c }}>
                {(incident.priority || 'medium').toUpperCase()} PRIORITY
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-white/70 font-bold" style={{ color: c }}>
                {(status || 'pending').toUpperCase()}
              </span>
            </div>
          )}

          <div className="bg-gray-50 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-black">{incident.title || incident.type}</h3>
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-gray-200 text-gray-700 shrink-0">
                {(incident.type || 'other').replace(/_/g, ' ')}
              </span>
            </div>
            {incident.description && <p className="text-sm text-gray-600">{incident.description}</p>}

            {incident.type === 'accident' && (
              <div className={`text-xs font-bold px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 ${
                isAmbulanceDispatched(incident) ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
              }`}>
                {isAmbulanceDispatched(incident) ? '🚑 Ambulance Requested (Police + Ambulance)' : '🚔 Police Dispatch Only (No Ambulance)'}
              </div>
            )}

            <div className="flex items-center gap-2 text-sm text-gray-600">
              <MapPin className="w-4 h-4 text-red-500 shrink-0" />
              <span>{incident.location?.address || 'Unknown'}</span>
            </div>
            {incident.location?.lat !== undefined && (
              <p className="text-[11px] text-gray-400 font-mono">
                GPS: {Number(incident.location.lat).toFixed(5)}, {Number(incident.location.lng).toFixed(5)}
              </p>
            )}
            <div className="flex items-center gap-2 text-sm text-gray-500">
              <Clock className="w-4 h-4 text-blue-500 shrink-0" />
              <span>{incident.createdAt ? new Date(incident.createdAt).toLocaleString() : 'Just now'}</span>
            </div>
            {incident.reportedBy && (
              <div className="pt-1.5 border-t border-gray-200/70 flex items-center gap-2 text-xs text-gray-600">
                <User className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                <span>
                  Reported by <strong>{incident.reportedBy.name || 'User'}</strong> ({incident.reportedBy.role || 'user'})
                  {incident.reportedBy.email ? ` • ${incident.reportedBy.email}` : ''}
                </span>
              </div>
            )}
            {incident.assignedTo && (
              <div className="flex items-center gap-2 text-xs text-gray-600">
                <Shield className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                <span>
                  Assigned to <strong>{incident.assignedTo.name}</strong> ({incident.assignedTo.role})
                </span>
              </div>
            )}
          </div>

          {/* Admin Case Status & Notes Controls */}
          {onUpdate && (
            <div className="bg-white border border-gray-200 rounded-xl p-3 space-y-2.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500">
                Update Case Status
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['pending', 'in_progress', 'resolved', 'closed'] as const).map(s => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatus(s)}
                    className={`py-1.5 rounded-lg text-[10px] font-bold uppercase border transition-all ${
                      status === s
                        ? 'bg-black text-white border-black'
                        : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    {s.replace('_', ' ')}
                  </button>
                ))}
              </div>

              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 pt-1">
                Admin Case Notes
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Add dispatch or resolution notes..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs text-black outline-none focus:border-black resize-none"
              />
              <button
                type="button"
                onClick={handleSaveChanges}
                disabled={saving}
                className="w-full py-2.5 bg-black hover:bg-zinc-800 text-white rounded-xl text-xs font-bold disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Case Update'}
              </button>
            </div>
          )}

          {incident.location?.lat !== undefined && (
            <button
              onClick={openNav}
              className="w-full py-3 bg-blue-600 text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2"
            >
              <Navigation className="w-5 h-5" />
              Navigate to Location
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            {!solved && (
              <button
                onClick={() => {
                  onResolve(incident._id);
                  onClose();
                }}
                className="py-2.5 bg-green-500 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1"
              >
                <CheckCircle className="w-4 h-4" />
                Quick Resolve
              </button>
            )}
            {onDelete && (
              <button
                onClick={() => {
                  onDelete(incident._id);
                  onClose();
                }}
                className={`py-2.5 bg-red-50 text-red-600 rounded-xl text-sm font-medium flex items-center justify-center gap-1 ${solved ? 'col-span-2' : ''}`}
              >
                <Trash2 className="w-4 h-4" />
                Delete Case
              </button>
            )}
          </div>
          <button onClick={onClose} className="w-full py-2.5 bg-gray-100 text-black rounded-xl font-medium text-sm">
            Close
          </button>
        </div>
      </motion.div>
    </div>
  );
}
