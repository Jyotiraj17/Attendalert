import { useCallback, useEffect, useState } from 'react';
import {
  ClipboardCheck,
  Save,
  History,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Loader2,
  MessageSquare,
} from 'lucide-react';
import { useToast } from '../context/ToastContext.jsx';
import { attendanceApi, batchesApi } from '../api/endpoints.js';
import { extractApiError } from '../api/client.js';
import { formatDate, formatDateTime, formatTime12h, getTodayDateString } from '../utils/formatters.js';
import { PageHeader } from '../components/ui/Card.jsx';
import { Badge, StatusBadge } from '../components/ui/Badge.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import { EmptyState, ErrorState } from '../components/ui/EmptyState.jsx';
import { TableSkeleton } from '../components/ui/Skeleton.jsx';

export function Attendance() {
  const toast = useToast();

  const [tab, setTab] = useState('mark'); // 'mark' | 'history'
  const [batches, setBatches] = useState([]);
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [selectedDate, setSelectedDate] = useState(getTodayDateString());

  const [sheet, setSheet] = useState(null);
  const [drafts, setDrafts] = useState({}); // { [studentId]: { status, remarks, arrivalTime, existingId, originalStatus } }
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sheetError, setSheetError] = useState('');

  // History tab
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyBatch, setHistoryBatch] = useState('');
  const [historyStatus, setHistoryStatus] = useState('');
  const [historyDate, setHistoryDate] = useState('');

  // Timeline modal
  const [timelineData, setTimelineData] = useState(null);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [timelineLoading, setTimelineLoading] = useState(false);

  const loadBatches = useCallback(async () => {
    try {
      const { data } = await batchesApi.list({ isActive: 'true' });
      const list = data?.data?.batches || [];
      setBatches(list);
      if (list.length > 0 && !selectedBatchId) {
        setSelectedBatchId(list[0]._id);
      }
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  }, [selectedBatchId, toast]);

  useEffect(() => {
    loadBatches();
  }, [loadBatches]);

  const loadSheet = useCallback(async () => {
    if (!selectedBatchId) return;
    setLoadingSheet(true);
    setSheetError('');
    try {
      const { data } = await attendanceApi.getBatchSheet(selectedBatchId, selectedDate);
      const sheetData = data?.data;
      setSheet(sheetData);
      const nextDrafts = {};
      for (const row of sheetData?.roster || []) {
        const sid = row.student._id;
        nextDrafts[sid] = {
          status: row.attendance?.currentStatus || '',
          remarks: row.attendance?.remarks || '',
          arrivalTime: '',
          existingId: row.attendance?._id || null,
          originalStatus: row.attendance?.currentStatus || null,
          lateMinutes: row.attendance?.lateMinutes || 0,
        };
      }
      setDrafts(nextDrafts);
    } catch (err) {
      setSheetError(extractApiError(err).message);
    } finally {
      setLoadingSheet(false);
    }
  }, [selectedBatchId, selectedDate]);

  useEffect(() => {
    if (tab === 'mark' && selectedBatchId) {
      loadSheet();
    }
  }, [tab, selectedBatchId, selectedDate, loadSheet]);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const params = { limit: 50 };
      if (historyBatch) params.batchId = historyBatch;
      if (historyStatus) params.status = historyStatus;
      if (historyDate) params.date = historyDate;
      const { data } = await attendanceApi.list(params);
      setHistory(data?.data?.records || []);
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setLoadingHistory(false);
    }
  }, [historyBatch, historyStatus, historyDate, toast]);

  useEffect(() => {
    if (tab === 'history') {
      loadHistory();
    }
  }, [tab, loadHistory]);

  const updateDraft = (studentId, patch) => {
    setDrafts((prev) => ({
      ...prev,
      [studentId]: { ...prev[studentId], ...patch },
    }));
  };

  const markAllAs = (status) => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const sid of Object.keys(next)) {
        next[sid] = { ...next[sid], status };
      }
      return next;
    });
  };

  const handleSaveSheet = async () => {
    const records = Object.entries(drafts)
      .filter(([, d]) => Boolean(d.status))
      .map(([studentId, d]) => ({
        studentId,
        status: d.status,
        remarks: d.remarks?.trim() || null,
        arrivalTime: d.status === 'LATE' && d.arrivalTime ? d.arrivalTime : null,
      }));

    if (records.length === 0) {
      toast.warning('Mark at least one student as Present, Absent, or Late before saving.');
      return;
    }

    setSaving(true);
    try {
      const { data } = await attendanceApi.markBulk({
        batchId: selectedBatchId,
        date: selectedDate,
        records,
      });
      const summary = data?.data;
      toast.success(
        `Saved! Created: ${summary?.created ?? 0}, Updated: ${summary?.updated ?? 0}, Unchanged: ${summary?.unchanged ?? 0}`
      );
      loadSheet();
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickUpdate = async (row, newStatus) => {
    const draft = drafts[row.student._id] || {};
    if (!row.attendance?._id) {
      updateDraft(row.student._id, { status: newStatus });
      return;
    }
    try {
      await attendanceApi.update(row.attendance._id, {
        status: newStatus,
        remarks: draft.remarks?.trim() || null,
        arrivalTime: newStatus === 'LATE' && draft.arrivalTime ? draft.arrivalTime : null,
      });
      toast.success(`${row.student.studentName} updated to ${newStatus}`);
      loadSheet();
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const openTimeline = async (attendanceId) => {
    setTimelineOpen(true);
    setTimelineLoading(true);
    setTimelineData(null);
    try {
      const { data } = await attendanceApi.getTimeline(attendanceId);
      setTimelineData(data?.data || null);
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setTimelineLoading(false);
    }
  };

  const summary = sheet?.summary || {};
  const roster = sheet?.roster || [];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Attendance"
        subtitle="Mark daily attendance, track late arrivals with timestamps, and review full event timelines."
        actions={
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setTab('mark')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${
                tab === 'mark'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardCheck className="h-4 w-4" />
              Mark Sheet
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${
                tab === 'history'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="h-4 w-4" />
              History
            </button>
          </div>
        }
      />

      {tab === 'mark' ? (
        <div className="space-y-5">
          {/* Controls */}
          <div className="flex flex-col gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs lg:flex-row lg:items-end lg:justify-between">
            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Batch
                </label>
                <select
                  value={selectedBatchId}
                  onChange={(e) => setSelectedBatchId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                >
                  {batches.length === 0 && <option value="">No active batches</option>}
                  {batches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.batchName} ({formatTime12h(b.startTime)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Date
                </label>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => markAllAs('PRESENT')}
                disabled={roster.length === 0}
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-40"
              >
                Mark All Present
              </button>
              <button
                type="button"
                onClick={loadSheet}
                disabled={loadingSheet || !selectedBatchId}
                className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                title="Refresh sheet"
              >
                <RefreshCw className={`h-4 w-4 ${loadingSheet ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={handleSaveSheet}
                disabled={saving || roster.length === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save Attendance
              </button>
            </div>
          </div>

          {/* Summary pills */}
          {sheet && (
            <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold">
              <Badge variant="slate">Total: {summary.totalStudents ?? 0}</Badge>
              <Badge variant="indigo">Marked: {summary.markedCount ?? 0}</Badge>
              <Badge variant="emerald">Present: {summary.present ?? 0}</Badge>
              <Badge variant="rose">Absent: {summary.absent ?? 0}</Badge>
              <Badge variant="amber">Late: {summary.late ?? 0}</Badge>
              {summary.unmarkedCount > 0 && (
                <Badge variant="slate">Unmarked: {summary.unmarkedCount}</Badge>
              )}
            </div>
          )}

          {/* Roster Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
            {batches.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="No active batches available"
                description="Create a batch and enroll students before marking attendance."
              />
            ) : sheetError ? (
              <div className="p-6">
                <ErrorState message={sheetError} onRetry={loadSheet} />
              </div>
            ) : loadingSheet ? (
              <TableSkeleton rows={6} cols={5} />
            ) : roster.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="No students enrolled in this batch"
                description="Assign active students to this batch from the Batches page."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">Student</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5">Arrival (if Late)</th>
                      <th className="px-5 py-3.5">Remarks</th>
                      <th className="px-5 py-3.5 text-right">Timeline</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {roster.map((row) => {
                      const sid = row.student._id;
                      const d = drafts[sid] || { status: '', remarks: '', arrivalTime: '' };
                      return (
                        <tr key={sid} className="transition hover:bg-slate-50/50">
                          <td className="px-5 py-4">
                            <p className="font-semibold text-slate-900">{row.student.studentName}</p>
                            <p className="text-xs text-slate-500">
                              {row.student.className} · {row.student.parentName}
                            </p>
                          </td>
                          <td className="px-5 py-4">
                            <div className="inline-flex flex-wrap gap-1.5">
                              {[
                                {
                                  key: 'PRESENT',
                                  label: 'Present',
                                  icon: CheckCircle2,
                                  active: 'bg-emerald-600 text-white border-emerald-600',
                                  idle: 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50',
                                },
                                {
                                  key: 'ABSENT',
                                  label: 'Absent',
                                  icon: XCircle,
                                  active: 'bg-rose-600 text-white border-rose-600',
                                  idle: 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50',
                                },
                                {
                                  key: 'LATE',
                                  label: 'Late',
                                  icon: Clock,
                                  active: 'bg-amber-500 text-white border-amber-500',
                                  idle: 'bg-white text-amber-700 border-amber-200 hover:bg-amber-50',
                                },
                              ].map(({ key, label, icon: Icon, active, idle }) => {
                                const isSel = d.status === key;
                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    onClick={() => updateDraft(sid, { status: key })}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                                      isSel ? active : idle
                                    }`}
                                  >
                                    <Icon className="h-3.5 w-3.5" />
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                            {row.attendance?.currentStatus === 'ABSENT' && d.status === 'ABSENT' && (
                              <button
                                type="button"
                                onClick={() => handleQuickUpdate(row, 'LATE')}
                                className="mt-1.5 block text-[11px] font-semibold text-amber-700 underline underline-offset-2 hover:text-amber-800"
                              >
                                Arrived late? Update now
                              </button>
                            )}
                          </td>
                          <td className="px-5 py-4">
                            {d.status === 'LATE' ? (
                              <div className="space-y-1">
                                <input
                                  type="time"
                                  value={d.arrivalTime}
                                  onChange={(e) =>
                                    updateDraft(sid, { arrivalTime: e.target.value })
                                  }
                                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
                                />
                                {row.attendance?.lateMinutes > 0 && (
                                  <p className="text-[11px] font-medium text-amber-700 tabular-nums">
                                    Recorded: {row.attendance.lateMinutes}m late
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-5 py-4">
                            <input
                              type="text"
                              value={d.remarks}
                              onChange={(e) => updateDraft(sid, { remarks: e.target.value })}
                              placeholder="Optional remarks…"
                              className="w-full min-w-[160px] rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
                            />
                          </td>
                          <td className="px-5 py-4 text-right">
                            {row.attendance?._id ? (
                              <button
                                type="button"
                                onClick={() => openTimeline(row.attendance._id)}
                                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50"
                              >
                                <History className="h-3.5 w-3.5" />
                                View
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">Not saved</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* History Tab */
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:grid-cols-3">
            <select
              value={historyBatch}
              onChange={(e) => setHistoryBatch(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
            >
              <option value="">All batches</option>
              {batches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.batchName}
                </option>
              ))}
            </select>
            <select
              value={historyStatus}
              onChange={(e) => setHistoryStatus(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
            >
              <option value="">All statuses</option>
              <option value="PRESENT">Present</option>
              <option value="ABSENT">Absent</option>
              <option value="LATE">Late</option>
            </select>
            <input
              type="date"
              value={historyDate}
              onChange={(e) => setHistoryDate(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
            />
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
            {loadingHistory ? (
              <TableSkeleton rows={6} cols={6} />
            ) : history.length === 0 ? (
              <EmptyState
                icon={History}
                title="No attendance history found"
                description="Try adjusting your filters or mark attendance for a batch."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">Date</th>
                      <th className="px-5 py-3.5">Student</th>
                      <th className="px-5 py-3.5">Batch</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5">Remarks</th>
                      <th className="px-5 py-3.5 text-right">Timeline</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {history.map((rec) => (
                      <tr key={rec._id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3.5 tabular-nums">{formatDate(rec.date)}</td>
                        <td className="px-5 py-3.5 font-semibold text-slate-900">
                          {rec.studentId?.studentName || 'Unknown'}
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">
                          {rec.batchId?.batchName || '—'}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={rec.currentStatus} />
                          {rec.lateMinutes > 0 && (
                            <span className="ml-2 text-xs text-amber-700 tabular-nums">
                              +{rec.lateMinutes}m
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-slate-500">{rec.remarks || '—'}</td>
                        <td className="px-5 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => openTimeline(rec._id)}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            Timeline
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Timeline Modal */}
      <Modal
        open={timelineOpen}
        onClose={() => setTimelineOpen(false)}
        title="Attendance Event Timeline"
        subtitle={
          timelineData?.attendance
            ? `${timelineData.attendance.studentId?.studentName || ''} · ${formatDate(
                timelineData.attendance.date
              )}`
            : ''
        }
      >
        {timelineLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
          </div>
        ) : !timelineData?.timeline?.length ? (
          <p className="py-8 text-center text-sm text-slate-500">No timeline events found.</p>
        ) : (
          <div className="space-y-4">
            {timelineData.timeline.map((item, idx) => (
              <div key={idx} className="relative flex gap-3.5 pl-2">
                <div className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-indigo-500 ring-4 ring-indigo-50" />
                <div className="flex-1 rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {item.type?.replaceAll('_', ' ') || item.category}
                    </span>
                    <span className="text-xs text-slate-400 tabular-nums">
                      {formatDateTime(item.timestamp)}
                    </span>
                  </div>
                  {(item.summary || item.description) && (
                    <p className="mt-1 text-xs text-slate-600">
                      {item.summary || item.description}
                    </p>
                  )}
                  {item.details?.remarks && (
                    <p className="mt-1 text-[11px] italic text-slate-500">
                      Remark: {item.details.remarks}
                    </p>
                  )}
                  {item.details?.errorMessage && (
                    <p className="mt-1 text-[11px] text-rose-600">{item.details.errorMessage}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
