import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Clock,
  CheckCircle2,
  XCircle,
  Send,
  RefreshCw,
  ShieldAlert,
  Loader2,
  Radio,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { notificationsApi } from '../api/endpoints.js';
import { extractApiError } from '../api/client.js';
import { formatDateTime, formatEnumLabel, formatPhone } from '../utils/formatters.js';
import { PageHeader, StatCard } from '../components/ui/Card.jsx';
import { Badge, StatusBadge } from '../components/ui/Badge.jsx';
import { CardSkeleton, TableSkeleton } from '../components/ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../components/ui/EmptyState.jsx';
import { Pagination } from '../components/ui/Pagination.jsx';

export function Notifications() {
  const { isAdmin } = useAuth();
  const toast = useToast();

  const [notifications, setNotifications] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [counts, setCounts] = useState({ pending: 0, sent: 0, delivered: 0, failed: 0 });
  const [providerStatus, setProviderStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(1);
  const [retryingId, setRetryingId] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 20 };
      if (statusFilter) params.deliveryStatus = statusFilter;
      if (channelFilter) params.channel = channelFilter;
      if (typeFilter) params.notificationType = typeFilter;

      const reqs = [
        notificationsApi.list(params),
        notificationsApi.list({ deliveryStatus: 'QUEUED', limit: 1 }),
        notificationsApi.list({ deliveryStatus: 'PENDING', limit: 1 }),
        notificationsApi.list({ deliveryStatus: 'SENT', limit: 1 }),
        notificationsApi.list({ deliveryStatus: 'DELIVERED', limit: 1 }),
        notificationsApi.list({ deliveryStatus: 'FAILED', limit: 1 }),
        isAdmin ? notificationsApi.getProviderStatus() : Promise.resolve(null),
      ];

      const [listRes, qRes, pRes, sRes, dRes, fRes, statusRes] = await Promise.all(reqs);

      setNotifications(listRes.data?.data?.notifications || []);
      setPagination(listRes.data?.data?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
      setCounts({
        pending:
          (qRes.data?.data?.pagination?.total || 0) + (pRes.data?.data?.pagination?.total || 0),
        sent: sRes.data?.data?.pagination?.total || 0,
        delivered: dRes.data?.data?.pagination?.total || 0,
        failed: fRes.data?.data?.pagination?.total || 0,
      });
      if (statusRes?.data?.data) {
        setProviderStatus(statusRes.data.data);
      }
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, channelFilter, typeFilter, isAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRetry = async (id) => {
    setRetryingId(id);
    try {
      await notificationsApi.retry(id);
      toast.success('Notification retry processed');
      loadData();
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Notifications"
        subtitle="Track automated parent alerts, delivery statuses, and email/WhatsApp provider readiness."
        actions={
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      {/* Provider readiness banner (Admin only, non-secret flags) */}
      {isAdmin && providerStatus && (
        <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                providerStatus.notificationMode === 'live'
                  ? 'bg-emerald-50 text-emerald-600'
                  : 'bg-amber-50 text-amber-600'
              }`}
            >
              <Radio className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Notification Mode
              </p>
              <div className="mt-1 flex items-center gap-2">
                <StatusBadge status={providerStatus.notificationMode} />
                <span className="text-xs text-slate-500">
                  {providerStatus.notificationMode === 'live'
                    ? 'Live dispatch active'
                    : 'Safe mock mode'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Email Provider (SMTP)
              </p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {providerStatus.email?.configured ? 'SMTP Configured' : 'Incomplete Config'}
              </p>
              <p className="text-xs text-slate-500">
                Host: {providerStatus.email?.host || 'Not set'} · Credentials hidden
              </p>
            </div>
            <Badge variant={providerStatus.email?.configured ? 'emerald' : 'amber'} dot>
              {providerStatus.email?.configured ? 'Ready' : 'Check Env'}
            </Badge>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                WhatsApp Cloud API (Optional)
              </p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {providerStatus.whatsapp?.configured ? 'Configured' : 'Disabled'}
              </p>
              <p className="text-xs text-slate-500">
                {providerStatus.whatsapp?.configured
                  ? `Provider: ${providerStatus.whatsapp?.selectedProvider}`
                  : 'Optional — Email remains unaffected'}
              </p>
            </div>
            <Badge variant={providerStatus.whatsapp?.configured ? 'emerald' : 'slate'} dot>
              {providerStatus.whatsapp?.configured ? 'Ready' : 'Optional'}
            </Badge>
          </div>
        </div>
      )}

      {/* Status KPIs */}
      {loading && !notifications.length ? (
        <div className="mb-6">
          <CardSkeleton count={4} />
        </div>
      ) : (
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Pending / Queued"
            value={counts.pending}
            hint="Waiting for worker dispatch"
            icon={Clock}
            tone="amber"
            onClick={() => {
              setStatusFilter('QUEUED');
              setPage(1);
            }}
          />
          <StatCard
            label="Sent (Accepted)"
            value={counts.sent}
            hint="Accepted by provider"
            icon={Send}
            tone="sky"
            onClick={() => {
              setStatusFilter('SENT');
              setPage(1);
            }}
          />
          <StatCard
            label="Delivered"
            value={counts.delivered}
            hint="Confirmed by provider webhook"
            icon={CheckCircle2}
            tone="emerald"
            onClick={() => {
              setStatusFilter('DELIVERED');
              setPage(1);
            }}
          />
          <StatCard
            label="Failed"
            value={counts.failed}
            hint="Click Retry on failed alerts"
            icon={XCircle}
            tone="rose"
            onClick={() => {
              setStatusFilter('FAILED');
              setPage(1);
            }}
          />
        </div>
      )}

      {/* Filters */}
      <div className="mb-5 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:grid-cols-3">
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="">All delivery statuses</option>
          <option value="QUEUED">Queued</option>
          <option value="PENDING">Pending</option>
          <option value="SENT">Sent</option>
          <option value="DELIVERED">Delivered</option>
          <option value="READ">Read</option>
          <option value="FAILED">Failed</option>
        </select>
        <select
          value={channelFilter}
          onChange={(e) => {
            setChannelFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="">All channels</option>
          <option value="EMAIL">Email</option>
          <option value="WHATSAPP">WhatsApp</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="">All alert types</option>
          <option value="ABSENCE_ALERT">Absence Alert</option>
          <option value="LATE_ARRIVAL_ALERT">Late Arrival Alert</option>
          <option value="PRESENT_CONFIRMATION">Present Confirmation</option>
        </select>
      </div>

      {/* Security note */}
      <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
        <ShieldAlert className="h-4 w-4 shrink-0 text-slate-500" />
        <span>
          Provider API keys and secrets are managed strictly on the backend server and never exposed to the browser.
        </span>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        {error ? (
          <div className="p-6">
            <ErrorState message={error} onRetry={loadData} />
          </div>
        ) : loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : notifications.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="No notifications logged yet"
            description="When students are marked absent or late, automated parent alerts will appear here."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Student / Contact</th>
                    <th className="px-5 py-3.5">Alert Type</th>
                    <th className="px-5 py-3.5">Channel / Provider</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5">Time</th>
                    <th className="px-5 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {notifications.map((n) => (
                    <tr key={n._id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-900">
                          {n.studentId?.studentName || n.metadata?.studentName || 'Student'}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {n.recipientEmail || n.metadata?.recipientEmail || formatPhone(n.parentPhone)}
                        </p>
                      </td>
                      <td className="px-5 py-4">
                        <p className="text-xs font-semibold text-slate-800">
                          {formatEnumLabel(n.notificationType)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {n.batchId?.batchName || n.metadata?.batchName || '—'}
                        </p>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="slate">{n.channel}</Badge>
                          <Badge variant={n.provider === 'mock' ? 'amber' : 'indigo'}>
                            {n.provider}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge status={n.deliveryStatus} />
                        {n.errorMessage && (
                          <p className="mt-1 max-w-[220px] truncate text-[11px] text-rose-600" title={n.errorMessage}>
                            {n.errorMessage}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-500 tabular-nums">
                        {formatDateTime(n.sentAt || n.createdAt)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {n.deliveryStatus === 'FAILED' ? (
                          <button
                            type="button"
                            disabled={retryingId === n._id}
                            onClick={() => handleRetry(n._id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                          >
                            {retryingId === n._id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5" />
                            )}
                            Retry
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {n.retryCount > 0 ? `${n.retryCount} retries` : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination pagination={pagination} onPageChange={setPage} />
          </>
        )}
      </div>
    </div>
  );
}
