import { AlertTriangle, Clock, MapPin, CheckCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { useState, useEffect, useCallback } from 'react';
import { api, formatIssueType } from '../../../../api';

export function AlertsPage() {
  const [alerts, setAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAlerts = useCallback(() => {
    setLoading(true);
    api.getAlerts()
      .then((data: any[]) => {
        if (Array.isArray(data)) {
          const filtered = data.filter((a: any) => {
            if (Array.isArray(a?.targetRoles) && a.targetRoles.length > 0 && !a.targetRoles.includes('police') && !a.targetRoles.includes('all')) {
              return false;
            }
            const txt = `${a?.title || ''} ${a?.message || ''}`.toLowerCase();
            if (a?.type === 'traffic' && (txt.includes('pothole') || txt.includes('road damage') || txt.includes('waterlogging'))) {
              return false;
            }
            return true;
          });
          setAlerts(filtered);
        } else {
          setAlerts([]);
        }
      })
      .catch(() => setAlerts([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadAlerts();
    const socket = api.createSocket();
    socket.on('connect', () => socket.emit('join-role', 'police'));
    socket.on('new-alert', (alert: any) => {
      if (Array.isArray(alert?.targetRoles) && alert.targetRoles.length > 0 && !alert.targetRoles.includes('police') && !alert.targetRoles.includes('all')) {
        return;
      }
      loadAlerts();
    });
    return () => { socket.disconnect(); };
  }, [loadAlerts]);

  const handleResolve = async (id: string) => {
    try {
      await api.resolveAlert(id);
      toast.success('Alert marked as resolved');
      loadAlerts();
    } catch (err: any) {
      toast.error(err.message || 'Failed to resolve alert');
    }
  };

  const activeCount = alerts.filter(a => !a.isResolved).length;

  return (
    <div className="h-full bg-white pb-24 overflow-y-auto">
      {/* Header */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-gray-200 p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-black">Alerts</h2>
            <p className="text-sm text-gray-500">{activeCount} active alerts</p>
          </div>
          <button
            onClick={loadAlerts}
            className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-black rounded-xl font-medium text-sm"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Alerts List */}
      <div className="p-4 space-y-3">
        {loading ? (
          <div className="text-center py-12 text-sm text-gray-400">Loading alerts...</div>
        ) : alerts.length === 0 ? (
          <div className="text-center py-12 bg-gray-50 rounded-2xl border border-gray-100 p-6">
            <CheckCircle className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
            <p className="font-bold text-sm text-black">No Alerts</p>
            <p className="text-xs text-gray-400 mt-1">All city alerts are currently clear.</p>
          </div>
        ) : (
          alerts.map((alert, i) => (
            <motion.div
              key={alert._id || i}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.04 }}
              className={`rounded-xl p-4 border ${
                alert.isResolved ? 'bg-white border-gray-200 opacity-75' : 'bg-blue-50 border-blue-200'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                  alert.severity === 'critical' ? 'bg-red-100' :
                  alert.severity === 'high' ? 'bg-orange-100' :
                  alert.severity === 'medium' ? 'bg-yellow-100' : 'bg-gray-100'
                }`}>
                  <AlertTriangle className={`w-5 h-5 ${
                    alert.severity === 'critical' ? 'text-red-600' :
                    alert.severity === 'high' ? 'text-orange-600' :
                    alert.severity === 'medium' ? 'text-yellow-600' : 'text-gray-600'
                  }`} />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <div className="min-w-0 flex-1">
                      {(alert.issueType || (alert.type && alert.type !== 'traffic' && alert.type !== 'warning' && alert.type !== 'info')) && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900 text-white mb-1">
                          {formatIssueType(alert.issueType || alert.type).icon} {formatIssueType(alert.issueType || alert.type).label}
                        </span>
                      )}
                      <h4 className="font-semibold text-black truncate">{alert.title}</h4>
                    </div>
                    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0 ${
                      alert.isResolved ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
                    }`}>
                      {alert.isResolved ? 'RESOLVED' : (alert.severity || 'medium')}
                    </span>
                  </div>

                  {alert.message && (
                    <p className="text-xs text-gray-600 mb-2">{alert.message}</p>
                  )}

                  {alert.location?.address && (
                    <div className="flex items-center gap-1 text-xs text-gray-600 mb-1">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{alert.location.address}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-1 text-xs text-gray-500 mb-3">
                    <Clock className="w-3 h-3" />
                    <span>{alert.createdAt ? new Date(alert.createdAt).toLocaleString() : ''}</span>
                  </div>

                  {!alert.isResolved && (
                    <button
                      onClick={() => handleResolve(alert._id)}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1"
                    >
                      <CheckCircle className="w-4 h-4" />
                      Mark Resolved
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          ))
        )}
      </div>
    </div>
  );
}
