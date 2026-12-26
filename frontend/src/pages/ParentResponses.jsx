import { useCallback, useEffect, useState } from 'react';
import { MessageSquareText, CheckCircle2, RefreshCw, Loader2 } from 'lucide-react';
import { useToast } from '../context/ToastContext.jsx';
import { parentApi } from '../api/endpoints.js';
import { extractApiError } from '../api/client.js';
import { formatDateTime, formatEnumLabel, formatPhone } from '../utils/formatters.js';
import { PageHeader } from '../components/ui/Card.jsx';
import { StatusBadge } from '../components/ui/Badge.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import { EmptyState, ErrorState } from '../components/ui/EmptyState.jsx';
import { TableSkeleton } from '../components/ui/Skeleton.jsx';
import { Pagination } from '../components/ui/Pagination.jsx';

export function ParentResponses() {
  const toast = useToast();

  const [responses, setResponses] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState(null);
  const [nextStatus, setNextStatus] = useState('RESOLVED');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadResponses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 20 };
      if (statusFilter) params.status = statusFilter;
      const { data } = await parentApi.listResponses(params);
      setResponses(data?.data?.responses || []);
      setPagination(data?.data?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    loadResponses();
  }, [loadResponses]);

  const openUpdate = (r) => {
    setSelected(r);
    setNextStatus(r.status === 'RESOLVED' ? 'RESOLVED' : 'RESOLVED');
    setNotes(r.resolutionNotes || '');
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      await parentApi.updateResponse(selected._id, {
        status: nextStatus,
        resolutionNotes: notes.trim() || null,
      });
      toast.success('Parent response updated');
      setSelected(null);
      loadResponses();
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Parent Responses"
        subtitle="Review parent acknowledgements, absence reasons, and callback requests."
        actions={
          <button
            type="button"
            onClick={loadResponses}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      <div className="mb-5 flex flex-wrap gap-2">
        {[
          { key: '', label: 'All' },
          { key: 'CALLBACK_REQUESTED', label: 'Callback Requested' },
          { key: 'REASON_PROVIDED', label: 'Reason Provided' },
          { key: 'ACKNOWLEDGED', label: 'Acknowledged' },
          { key: 'RESOLVED', label: 'Resolved' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => {
              setStatusFilter(item.key);
              setPage(1);
            }}
            className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition ${
              statusFilter === item.key
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        {error ? (
          <div className="p-6">
            <ErrorState message={error} onRetry={loadResponses} />
          </div>
        ) : loading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : responses.length === 0 ? (
          <EmptyState
            icon={MessageSquareText}
            title="No parent responses yet"
            description="When parents respond through SMS web links or WhatsApp, their replies will appear here."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Student / Parent</th>
                    <th className="px-5 py-3.5">Response</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5">Received</th>
                    <th className="px-5 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {responses.map((r) => (
                    <tr key={r._id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-900">
                          {r.studentId?.studentName || 'Student'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {r.studentId?.parentName} · {formatPhone(r.studentId?.parentPhone)}
                        </p>
                      </td>
                      <td className="px-5 py-4">
                        <p className="text-xs font-semibold text-slate-800">
                          {formatEnumLabel(r.responseType)}
                        </p>
                        {r.responseMessage && (
                          <p className="mt-0.5 max-w-xs text-xs text-slate-600">
                            {r.responseMessage}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-500 tabular-nums">
                        {formatDateTime(r.responseTime)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => openUpdate(r)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Update
                        </button>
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

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Update Parent Response"
        subtitle={selected?.studentId?.studentName}
        size="sm"
      >
        <form onSubmit={handleUpdate} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">Status</label>
            <select
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
            >
              <option value="ACKNOWLEDGED">Acknowledged</option>
              <option value="REASON_PROVIDED">Reason Provided</option>
              <option value="CALLBACK_REQUESTED">Callback Requested</option>
              <option value="RESOLVED">Resolved</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Resolution Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add notes from parent follow-up call…"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Status
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
