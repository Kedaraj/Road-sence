import { Mail, Phone, User } from 'lucide-react';

export interface ReportedByUser {
  _id?: string;
  name?: string;
  email?: string;
  phone?: string;
  role?: string;
}

interface ReportedByCardProps {
  reportedBy?: ReportedByUser | null;
  fallbackPhone?: string | null;
  compact?: boolean;
}

/** Shared reporter details card/summary used across Police, Ambulance, Construction, and Admin authority views. */
export function ReportedByCard({ reportedBy, fallbackPhone, compact = false }: ReportedByCardProps) {
  const name = reportedBy?.name?.trim() || '';
  const email = reportedBy?.email?.trim() || '';
  const phone = (fallbackPhone || reportedBy?.phone || '').trim();
  const roleLabel =
    !reportedBy?.role || reportedBy.role === 'user'
      ? 'Citizen'
      : reportedBy.role.charAt(0).toUpperCase() + reportedBy.role.slice(1);

  if (!name && !email && !phone) return null;

  if (compact) {
    return (
      <div
        className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-gray-600 bg-slate-50 border border-slate-200/80 rounded-xl px-2.5 py-1.5 mt-1.5"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="inline-flex items-center gap-1 font-semibold text-black truncate">
          <User className="w-3 h-3 text-blue-600 shrink-0" />
          {name || 'Citizen'}
        </span>
        {phone && (
          <a
            href={`tel:${phone}`}
            className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline"
          >
            <Phone className="w-3 h-3 shrink-0" />
            {phone}
          </a>
        )}
        {email && (
          <a
            href={`mailto:${email}`}
            className="inline-flex items-center gap-1 text-blue-700 font-medium hover:underline truncate max-w-full"
          >
            <Mail className="w-3 h-3 shrink-0" />
            <span className="truncate">{email}</span>
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="bg-blue-50/60 border border-blue-200/80 rounded-xl p-3 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-black uppercase tracking-wider text-blue-700">
          Reported By ({roleLabel})
        </span>
        {phone && (
          <a
            href={`tel:${phone}`}
            className="text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-0.5 rounded-lg inline-flex items-center gap-1"
          >
            <Phone className="w-3 h-3" /> Call Citizen
          </a>
        )}
      </div>

      <div className="space-y-1 text-xs text-gray-700">
        <div className="flex items-center gap-2 font-semibold text-black">
          <User className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span>{name || 'Citizen User'}</span>
        </div>

        <div className="flex items-center gap-2">
          <Mail className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          {email ? (
            <a href={`mailto:${email}`} className="text-blue-700 font-medium hover:underline break-all">
              {email}
            </a>
          ) : (
            <span className="text-gray-400">Email not provided</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          {phone ? (
            <a href={`tel:${phone}`} className="text-emerald-700 font-semibold hover:underline">
              {phone}
            </a>
          ) : (
            <span className="text-gray-400">Phone number not provided</span>
          )}
        </div>
      </div>
    </div>
  );
}
