import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Download,
  UserCheck,
  UserX,
  Clock,
  TrendingUp,
  Loader2,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { useToast } from '../context/ToastContext.jsx';
import { batchesApi, reportsApi, studentsApi } from '../api/endpoints.js';
import { extractApiError } from '../api/client.js';
import { MONTHS, formatDate, getTodayDateString } from '../utils/formatters.js';
import { PageHeader, StatCard } from '../components/ui/Card.jsx';
import { StatusBadge } from '../components/ui/Badge.jsx';
import { CardSkeleton, TableSkeleton } from '../components/ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../components/ui/EmptyState.jsx';

export function Reports() {
  const toast = useToast();
  const now = new Date();

  const [reportTab, setReportTab] = useState('daily'); // daily | weekly | monthly | student
  const [batches, setBatches] = useState([]);
  const [students, setStudents] = useState([]);

  const [batchId, setBatchId] = useState('');
  const [date, setDate] = useState(getTodayDateString());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [studentId, setStudentId] = useState('');

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([batchesApi.list(), studentsApi.list({ limit: 200 })])
      .then(([bRes, sRes]) => {
        setBatches(bRes.data?.data?.batches || []);
        const list = sRes.data?.data?.students || [];
        setStudents(list);
        if (list.length > 0) setStudentId(list[0]._id);
      })
      .catch(() => {});
  }, []);

  const loadReport = useCallback(async () => {
    if (reportTab === 'student' && !studentId) {
      setReport(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const common = batchId ? { batchId, limit: 200 } : { limit: 200 };
      let res;
      if (reportTab === 'daily') {
        res = await reportsApi.daily({ ...common, date });
      } else if (reportTab === 'weekly') {
        res = await reportsApi.weekly({ ...common, date });
      } else if (reportTab === 'monthly') {
        res = await reportsApi.monthly({ ...common, month, year });
      } else {
        res = await reportsApi.student(studentId, { limit: 100 });
      }
      setReport(res.data?.data || null);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [reportTab, batchId, date, month, year, studentId]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExportCsv = async () => {
    if (reportTab === 'student') {
      toast.info('CSV export is supported for Daily, Weekly, and Monthly reports.');
      return;
    }
    setExporting(true);
    try {
      const common = batchId ? { batchId, limit: 500 } : { limit: 500 };
      let filename;
      if (reportTab === 'daily') {
        filename = await reportsApi.exportDailyCsv({ ...common, date });
      } else if (reportTab === 'weekly') {
        filename = await reportsApi.exportWeeklyCsv({ ...common, date });
      } else {
        filename = await reportsApi.exportMonthlyCsv({ ...common, month, year });
      }
      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setExporting(false);
    }
  };

  const summary = report?.summary || {};
  const batchWise = report?.batchWise || [];
  const studentWise = report?.studentWise || [];
  const batchChart = batchWise.map((b) => ({
    name: b.batchName?.length > 16 ? `${b.batchName.slice(0, 16)}…` : b.batchName || 'Batch',
    Present: b.present || 0,
    Absent: b.absent || 0,
    Late: b.late || 0,
  }));

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Reports & Analytics"
        subtitle="Generate daily, weekly, monthly, batch-wise, and student-wise attendance reports."
        actions={
          reportTab !== 'student' && (
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exporting || loading}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700 disabled:opacity-50"
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Export CSV
            </button>
          )
        }
      />

      {/* Report tabs */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {[
          { key: 'daily', label: 'Daily Report' },
          { key: 'weekly', label: 'Weekly Report' },
          { key: 'monthly', label: 'Monthly Report' },
          { key: 'student', label: 'Student-Wise' },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setReportTab(t.key)}
            className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${
              reportTab === t.key
                ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="mb-6 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:grid-cols-3">
        {(reportTab === 'daily' || reportTab === 'weekly') && (
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
          />
        )}
        {reportTab === 'monthly' && (
          <>
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
            >
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={2020}
              max={2035}
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </>
        )}
        {reportTab !== 'student' && (
          <select
            value={batchId}
            onChange={(e) => setBatchId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
          >
            <option value="">All batches</option>
            {batches.map((b) => (
              <option key={b._id} value={b._id}>
                {b.batchName}
              </option>
            ))}
          </select>
        )}
        {reportTab === 'student' && (
          <select
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500 sm:col-span-2"
          >
            {students.length === 0 && <option value="">No students available</option>}
            {students.map((s) => (
              <option key={s._id} value={s._id}>
                {s.studentName} ({s.className})
              </option>
            ))}
          </select>
        )}
      </div>

      {error ? (
        <ErrorState message={error} onRetry={loadReport} />
      ) : loading ? (
        <div className="space-y-6">
          <CardSkeleton count={4} />
          <div className="rounded-2xl border border-slate-200 bg-white">
            <TableSkeleton rows={5} cols={5} />
          </div>
        </div>
      ) : !report ? (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <EmptyState
            icon={BarChart3}
            title="Select a student to view report"
            description="Add students and mark attendance to generate detailed analytics."
          />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Summary cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Present" value={summary.present ?? 0} icon={UserCheck} tone="emerald" />
            <StatCard label="Absent" value={summary.absent ?? 0} icon={UserX} tone="rose" />
            <StatCard
              label="Late"
              value={summary.late ?? 0}
              hint={`${summary.totalLateMinutes ?? 0} total late minutes`}
              icon={Clock}
              tone="amber"
            />
            <StatCard
              label="Attendance %"
              value={`${summary.attendancePercentage ?? 0}%`}
              hint={`Total records: ${summary.totalMarked ?? summary.totalClasses ?? 0}`}
              icon={TrendingUp}
              tone="indigo"
            />
          </div>

          {/* Daily table */}
          {reportTab === 'daily' && (
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
              <div className="border-b border-slate-100 px-5 py-4">
                <h2 className="text-base font-bold text-slate-900">
                  Daily Records · {formatDate(report.date)}
                </h2>
              </div>
              {!(report.records || []).length ? (
                <EmptyState
                  title="No records for this date"
                  description="Mark attendance for this date to populate the daily report."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50/80 text-xs font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Student</th>
                        <th className="px-5 py-3">Class</th>
                        <th className="px-5 py-3">Batch</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Late Min</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.records.map((r) => (
                        <tr key={r._id}>
                          <td className="px-5 py-3.5 font-semibold text-slate-900">
                            {r.studentId?.studentName || '—'}
                          </td>
                          <td className="px-5 py-3.5 text-slate-600">{r.studentId?.className || '—'}</td>
                          <td className="px-5 py-3.5 text-slate-600">{r.batchId?.batchName || '—'}</td>
                          <td className="px-5 py-3.5">
                            <StatusBadge status={r.currentStatus} />
                          </td>
                          <td className="px-5 py-3.5 text-right tabular-nums">
                            {r.lateMinutes > 0 ? `${r.lateMinutes}m` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Weekly / Monthly chart & tables */}
          {(reportTab === 'weekly' || reportTab === 'monthly') && (
            <>
              {batchChart.length > 0 && (
                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
                  <h2 className="mb-1 text-base font-bold text-slate-900">
                    Batch-Wise Comparison
                  </h2>
                  <p className="mb-4 text-xs text-slate-500">
                    {formatDate(report.startDate)} – {formatDate(report.endDate)}
                  </p>
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={batchChart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar dataKey="Present" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={36} />
                        <Bar dataKey="Absent" fill="#f43f5e" radius={[6, 6, 0, 0]} maxBarSize={36} />
                        <Bar dataKey="Late" fill="#f59e0b" radius={[6, 6, 0, 0]} maxBarSize={36} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Batch-wise table */}
              <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
                <div className="border-b border-slate-100 px-5 py-4">
                  <h2 className="text-base font-bold text-slate-900">Batch-Wise Breakdown</h2>
                </div>
                {batchWise.length === 0 ? (
                  <EmptyState title="No batch data for this period" />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50/80 text-xs font-semibold uppercase text-slate-500">
                        <tr>
                          <th className="px-5 py-3">Batch</th>
                          <th className="px-5 py-3 text-right">Total</th>
                          <th className="px-5 py-3 text-right">Present</th>
                          <th className="px-5 py-3 text-right">Absent</th>
                          <th className="px-5 py-3 text-right">Late</th>
                          <th className="px-5 py-3 text-right">Attendance %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {batchWise.map((b) => (
                          <tr key={b.batchId}>
                            <td className="px-5 py-3.5 font-semibold text-slate-900">
                              {b.batchName}
                              <span className="ml-2 text-xs font-normal text-slate-500">
                                {b.className}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 text-right tabular-nums">{b.totalClasses}</td>
                            <td className="px-5 py-3.5 text-right font-medium text-emerald-700 tabular-nums">{b.present}</td>
                            <td className="px-5 py-3.5 text-right font-medium text-rose-600 tabular-nums">{b.absent}</td>
                            <td className="px-5 py-3.5 text-right font-medium text-amber-600 tabular-nums">{b.late}</td>
                            <td className="px-5 py-3.5 text-right font-bold text-slate-900 tabular-nums">
                              {b.attendancePercentage}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Student-wise table */}
              <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
                <div className="border-b border-slate-100 px-5 py-4">
                  <h2 className="text-base font-bold text-slate-900">Student-Wise Breakdown</h2>
                </div>
                {studentWise.length === 0 ? (
                  <EmptyState title="No student data for this period" />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50/80 text-xs font-semibold uppercase text-slate-500">
                        <tr>
                          <th className="px-5 py-3">Student</th>
                          <th className="px-5 py-3">Class</th>
                          <th className="px-5 py-3 text-right">Classes</th>
                          <th className="px-5 py-3 text-right">Present</th>
                          <th className="px-5 py-3 text-right">Absent</th>
                          <th className="px-5 py-3 text-right">Late</th>
                          <th className="px-5 py-3 text-right">%</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {studentWise.map((s) => (
                          <tr key={s.studentId}>
                            <td className="px-5 py-3.5 font-semibold text-slate-900">{s.studentName}</td>
                            <td className="px-5 py-3.5 text-slate-600">{s.className}</td>
                            <td className="px-5 py-3.5 text-right tabular-nums">{s.totalClasses}</td>
                            <td className="px-5 py-3.5 text-right text-emerald-700 tabular-nums">{s.present}</td>
                            <td className="px-5 py-3.5 text-right text-rose-600 tabular-nums">{s.absent}</td>
                            <td className="px-5 py-3.5 text-right text-amber-600 tabular-nums">{s.late}</td>
                            <td className="px-5 py-3.5 text-right font-bold tabular-nums">
                              {s.attendancePercentage}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Individual student report */}
          {reportTab === 'student' && (
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
              <div className="border-b border-slate-100 px-5 py-4">
                <h2 className="text-base font-bold text-slate-900">
                  {report.student?.studentName} — Attendance History
                </h2>
                <p className="text-xs text-slate-500">
                  Note: CSV export is not exposed on the backend student report endpoint.
                </p>
              </div>
              {!(report.attendanceHistory || []).length ? (
                <EmptyState title="No attendance history for this student yet" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50/80 text-xs font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Date</th>
                        <th className="px-5 py-3">Batch</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Late Min</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.attendanceHistory.map((h) => (
                        <tr key={h._id}>
                          <td className="px-5 py-3.5 tabular-nums">{formatDate(h.date)}</td>
                          <td className="px-5 py-3.5 text-slate-600">{h.batchId?.batchName || '—'}</td>
                          <td className="px-5 py-3.5">
                            <StatusBadge status={h.currentStatus} />
                          </td>
                          <td className="px-5 py-3.5 text-right tabular-nums">
                            {h.lateMinutes > 0 ? `${h.lateMinutes}m` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
