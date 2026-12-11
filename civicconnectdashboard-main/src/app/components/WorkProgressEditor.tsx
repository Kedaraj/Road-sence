import { useState } from 'react';
import { CheckCircle2, ClipboardCheck, Clock } from 'lucide-react';
import { getWorkProgress } from '../../api';

export type AuthorityRole = 'police' | 'ambulance' | 'construction' | 'admin';

const ROLE_WORK_CONFIG: Record<
  AuthorityRole,
  {
    icon: string;
    editorTitle: string;
    reportHeading: string;
    fieldLabel: string;
    placeholder: string;
    buttonLabel: string;
    badgeBg: string;
  }
> = {
  police: {
    icon: '🚓',
    editorTitle: 'Police Officer Work Done & Work Report',
    reportHeading: 'Police Officer Work Report',
    fieldLabel: 'Police Officer Work Report (Visible to Citizen & Admin)',
    placeholder: 'e.g., Officer reached spot, traffic diverted, FIR/challan logged, lane cleared...',
    buttonLabel: 'Save Police Officer Work Report',
    badgeBg: 'bg-blue-50 border-blue-200 text-blue-900',
  },
  ambulance: {
    icon: '🚑',
    editorTitle: 'Ambulance Work Done & Ambulance Report',
    reportHeading: 'Ambulance Report',
    fieldLabel: 'Ambulance Report (Visible to Citizen & Admin)',
    placeholder: 'e.g., Ambulance dispatched, patient stabilized on site, shifted to KLES Hospital...',
    buttonLabel: 'Save Ambulance Report',
    badgeBg: 'bg-red-50 border-red-200 text-red-900',
  },
  construction: {
    icon: '🚧',
    editorTitle: 'Construction Work Done & Work Report',
    reportHeading: 'Construction Work Report',
    fieldLabel: 'Construction / PWD Work Report (Visible to Citizen & Admin)',
    placeholder: 'e.g., Repair crew deployed, asphalt filling / drainage clearing completed, road opened...',
    buttonLabel: 'Save Construction Work Report',
    badgeBg: 'bg-orange-50 border-orange-200 text-orange-900',
  },
  admin: {
    icon: '🏛️',
    editorTitle: 'Admin Work Done & Official Report',
    reportHeading: 'Admin Work Report',
    fieldLabel: 'Admin Official Report (Visible to Citizen)',
    placeholder: 'e.g., Reviewed department actions, verified resolution, case closed...',
    buttonLabel: 'Save Admin Work Report',
    badgeBg: 'bg-slate-50 border-slate-200 text-slate-900',
  },
};

interface WorkProgressEditorProps {
  incident: any;
  role?: AuthorityRole;
  onSave: (data: { status?: string; progress: number; workReport: string; notes?: string }) => Promise<void> | void;
  showStatusControl?: boolean;
  showNotesField?: boolean;
  accentColor?: 'black' | 'orange' | 'blue' | 'red';
}

/** Shared role-aware Work Progress (0-100%) and Work Report editor for authority modals. */
export function WorkProgressEditor({
  incident,
  role,
  onSave,
  showStatusControl = true,
  showNotesField = false,
  accentColor = 'black',
}: WorkProgressEditorProps) {
  const cfg = role ? ROLE_WORK_CONFIG[role] : null;
  const existingRoleEntry = role ? incident?.roleReports?.[role] : null;

  const [progress, setProgress] = useState<number>(() =>
    typeof existingRoleEntry?.progress === 'number'
      ? existingRoleEntry.progress
      : getWorkProgress(incident)
  );
  const [status, setStatus] = useState<string>(existingRoleEntry?.status || incident.status || 'pending');
  const [workReport, setWorkReport] = useState<string>(
    existingRoleEntry?.report || incident.workReport || ''
  );
  const [notes, setNotes] = useState<string>(incident.notes || '');
  const [saving, setSaving] = useState(false);

  const btnBg: Record<string, string> = {
    black: 'bg-black hover:bg-zinc-800',
    orange: 'bg-orange-500 hover:bg-orange-600',
    blue: 'bg-blue-600 hover:bg-blue-700',
    red: 'bg-red-600 hover:bg-red-700',
  };

  const handlePreset = (pct: number) => {
    setProgress(pct);
    if (pct === 100) setStatus('resolved');
    else if (pct > 0 && status === 'pending') setStatus('in_progress');
    else if (pct === 0 && (status === 'resolved' || status === 'closed')) setStatus('pending');
  };

  const handleStatusSelect = (next: string) => {
    setStatus(next);
    if (next === 'resolved' || next === 'closed') setProgress(100);
    else if (next === 'in_progress' && progress < 25) setProgress(50);
  };

  const submit = async () => {
    setSaving(true);
    try {
      await onSave({
        ...(showStatusControl ? { status } : {}),
        progress,
        workReport: workReport.trim(),
        ...(showNotesField ? { notes } : {}),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-gray-600 flex items-center gap-1.5">
          {cfg ? <span>{cfg.icon}</span> : <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" />}
          <span>{cfg ? cfg.editorTitle : 'Work Done & Work Report'}</span>
        </span>
        <span
          className={`text-xs font-black px-2 py-0.5 rounded-full shrink-0 ${
            progress >= 100
              ? 'bg-emerald-100 text-emerald-700'
              : progress > 0
              ? 'bg-blue-100 text-blue-700'
              : 'bg-gray-100 text-gray-600'
          }`}
        >
          {progress}% Done
        </span>
      </div>

      {/* Progress Bar + Slider */}
      <div>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={progress}
          onChange={(e) => handlePreset(Number(e.target.value))}
          className="w-full accent-black cursor-pointer"
          aria-label="Work progress percentage"
        />
        <div className="grid grid-cols-5 gap-1.5 mt-1.5">
          {[0, 25, 50, 75, 100].map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => handlePreset(pct)}
              className={`py-1 rounded-lg text-[10px] font-bold border transition-all ${
                progress === pct
                  ? 'bg-black text-white border-black'
                  : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
              }`}
            >
              {pct}%
            </button>
          ))}
        </div>
      </div>

      {showStatusControl && (
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">
            Case Status
          </label>
          <div className="grid grid-cols-4 gap-1.5">
            {(['pending', 'in_progress', 'resolved', 'closed'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => handleStatusSelect(s)}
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
        </div>
      )}

      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">
          {cfg ? cfg.fieldLabel : 'Official Work Report (Visible to Citizen)'}
        </label>
        <textarea
          value={workReport}
          onChange={(e) => setWorkReport(e.target.value)}
          rows={2}
          placeholder={
            cfg
              ? cfg.placeholder
              : 'Describe work done (e.g., Crew dispatched, asphalt filling in progress, road reopened...)'
          }
          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs text-black outline-none focus:border-black resize-none"
        />
      </div>

      {showNotesField && (
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">
            Internal Admin Notes
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Internal dispatch or case notes..."
            className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs text-black outline-none focus:border-black resize-none"
          />
        </div>
      )}

      <button
        type="button"
        onClick={submit}
        disabled={saving}
        className={`w-full py-2.5 text-white rounded-xl text-xs font-bold disabled:opacity-60 transition-colors ${btnBg[accentColor]}`}
      >
        {saving ? 'Saving...' : cfg ? cfg.buttonLabel : 'Save Progress & Work Report'}
      </button>
    </div>
  );
}

/** Shared read-only Work Progress bar, milestone tracker, role-specific reports, and work history timeline. */
export function WorkProgressSummary({
  incident,
  expanded = false,
}: {
  incident: any;
  expanded?: boolean;
}) {
  const pct = getWorkProgress(incident);
  const logs: any[] = Array.isArray(incident?.workLogs) ? [...incident.workLogs].reverse() : [];
  const barColor =
    pct >= 100 ? 'bg-emerald-500' : pct >= 50 ? 'bg-blue-600' : pct > 0 ? 'bg-amber-500' : 'bg-zinc-300';

  const stages = [
    { label: 'Reported', done: true },
    { label: 'Dispatched', done: pct >= 25 || incident?.status === 'in_progress' || Boolean(incident?.assignedTo) },
    { label: 'Working', done: pct >= 50 || incident?.status === 'in_progress' },
    { label: 'Completed', done: pct >= 100 || incident?.status === 'resolved' || incident?.status === 'closed' },
  ];

  const roleEntries = (['police', 'ambulance', 'construction', 'admin'] as AuthorityRole[])
    .map((r) => ({ role: r, cfg: ROLE_WORK_CONFIG[r], data: incident?.roleReports?.[r] }))
    .filter((entry) => entry.data && (entry.data.report || typeof entry.data.progress === 'number'));

  return (
    <div className="space-y-2.5">
      <div>
        <div className="flex items-center justify-between text-[11px] mb-1">
          <span className="font-bold text-zinc-600">Work Progress</span>
          <span
            className={`font-black ${
              pct >= 100 ? 'text-emerald-700' : pct > 0 ? 'text-blue-700' : 'text-zinc-500'
            }`}
          >
            {pct}% Done
          </span>
        </div>
        <div className="h-2.5 w-full bg-zinc-100 rounded-full overflow-hidden border border-zinc-200/70">
          <div
            className={`h-full rounded-full transition-all duration-500 ${barColor}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="grid grid-cols-4 gap-1 mt-2">
          {stages.map((st) => (
            <div key={st.label} className="flex items-center gap-1">
              <CheckCircle2
                size={11}
                className={st.done ? 'text-emerald-600 shrink-0' : 'text-zinc-300 shrink-0'}
              />
              <span
                className={`text-[9px] font-bold truncate ${
                  st.done ? 'text-zinc-800' : 'text-zinc-400'
                }`}
              >
                {st.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Role-specific Work Reports (Police Officer Work Report, Ambulance Report, Construction Work Report, Admin Report) */}
      {roleEntries.length > 0 ? (
        <div className="space-y-2">
          {roleEntries.map(({ role, cfg, data }) => (
            <div key={role} className={`border rounded-xl p-2.5 space-y-1 ${cfg.badgeBg}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider">
                  {cfg.icon} {cfg.reportHeading}
                </span>
                {typeof data.progress === 'number' && (
                  <span className="text-[10px] font-black bg-white/80 px-2 py-0.5 rounded-full">
                    {data.progress}% Done
                  </span>
                )}
              </div>
              {data.report && (
                <p className="text-xs font-medium leading-relaxed text-black">{data.report}</p>
              )}
              {(data.updatedByName || data.updatedAt) && (
                <p className="text-[10px] opacity-75">
                  {data.updatedByName ? `By ${data.updatedByName}` : ''}
                  {data.updatedByName && data.updatedAt ? ' • ' : ''}
                  {data.updatedAt ? new Date(data.updatedAt).toLocaleString() : ''}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        (incident?.workReport || incident?.notes || incident?.assignedTo) && (
          <div className="bg-zinc-50 border border-zinc-200/80 rounded-xl p-2.5 space-y-1">
            <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
              📋 Official Work Report
            </p>
            {incident.workReport ? (
              <p className="text-xs text-black font-medium leading-relaxed">{incident.workReport}</p>
            ) : incident.notes ? (
              <p className="text-xs text-zinc-700 leading-relaxed">{incident.notes}</p>
            ) : (
              <p className="text-[11px] text-zinc-500">
                {pct >= 100
                  ? 'Work has been marked completed by the assigned authority.'
                  : pct > 0
                  ? 'Authority team has started work on this report.'
                  : 'Awaiting authority dispatch and work report update.'}
              </p>
            )}
            {incident.assignedTo?.name && (
              <p className="text-[10px] text-zinc-500">
                Assigned Unit: <strong>{incident.assignedTo.name}</strong>
                {incident.assignedTo.department ? ` (${incident.assignedTo.department})` : ''}
              </p>
            )}
          </div>
        )
      )}

      {expanded && logs.length > 0 && (
        <div className="bg-white border border-zinc-200 rounded-xl p-2.5 space-y-2">
          <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
            🕒 Work Update History ({logs.length})
          </p>
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {logs.map((log, idx) => {
              const roleCfg =
                log.updatedByRole && ROLE_WORK_CONFIG[log.updatedByRole as AuthorityRole]
                  ? ROLE_WORK_CONFIG[log.updatedByRole as AuthorityRole]
                  : null;
              return (
                <div key={idx} className="text-[11px] border-l-2 border-blue-500 pl-2 py-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-black">
                      {roleCfg ? `${roleCfg.icon} ` : ''}
                      {log.updatedByName || 'Authority'}
                      {roleCfg ? ` • ${roleCfg.reportHeading}` : ''} ({log.progress ?? 0}%)
                    </span>
                    <span className="text-[9px] text-zinc-400 flex items-center gap-0.5 shrink-0">
                      <Clock size={9} />
                      {log.updatedAt ? new Date(log.updatedAt).toLocaleString() : ''}
                    </span>
                  </div>
                  <p className="text-zinc-600">{log.message}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
