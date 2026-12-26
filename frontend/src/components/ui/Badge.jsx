import { formatEnumLabel } from '../../utils/formatters.js';

const VARIANT_CLASSES = {
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200/80',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200/80',
  sky: 'bg-sky-50 text-sky-700 ring-sky-200/80',
  indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-200/80',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200/80',
  slate: 'bg-slate-100 text-slate-700 ring-slate-200/80',
};

const STATUS_MAP = {
  // Attendance
  PRESENT: 'emerald',
  ABSENT: 'rose',
  LATE: 'amber',
  // Delivery status
  PENDING: 'amber',
  QUEUED: 'amber',
  SENT: 'sky',
  DELIVERED: 'emerald',
  READ: 'indigo',
  FAILED: 'rose',
  // Parent responses
  RECEIVED: 'sky',
  ACKNOWLEDGED: 'indigo',
  REASON_PROVIDED: 'violet',
  CALLBACK_REQUESTED: 'amber',
  RESOLVED: 'emerald',
  // Roles
  ADMIN: 'indigo',
  TEACHER: 'sky',
  // Modes
  mock: 'amber',
  live: 'emerald',
};

export function Badge({ children, variant = 'slate', dot = false, className = '' }) {
  const cls = VARIANT_CLASSES[variant] || VARIANT_CLASSES.slate;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap ${cls} ${className}`}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function StatusBadge({ status, dot = true, className = '' }) {
  const variant = STATUS_MAP[status] || 'slate';
  return (
    <Badge variant={variant} dot={dot} className={className}>
      {formatEnumLabel(status)}
    </Badge>
  );
}
