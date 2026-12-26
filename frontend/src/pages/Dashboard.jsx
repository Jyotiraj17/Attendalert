import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  GraduationCap,
  Users,
  Layers,
  ClipboardCheck,
  UserCheck,
  UserX,
  Clock,
  TrendingUp,
  RefreshCw,
  ArrowRight,
  MessageSquareText,
  Calendar,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { useAuth } from '../context/AuthContext.jsx';
import {
  attendanceApi,
  batchesApi,
  parentApi,
  reportsApi,
  studentsApi,
  usersApi,
} from '../api/endpoints.js';
import { extractApiError } from '../api/client.js';
import { formatDate, formatDateTime, getTodayDateString } from '../utils/formatters.js';
import { PageHeader, StatCard } from '../components/ui/Card.jsx';
import { StatusBadge } from '../components/ui/Badge.jsx';
import { CardSkeleton, Skeleton } from '../components/ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../components/ui/EmptyState.jsx';

const PIE_COLORS = ['#10b981', '#f43f5e', '#f59e0b'];

export function Dashboard() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  const today = getTodayDateString();

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const requests = [
        studentsApi.list({ isActive: 'true', page: 1, limit: 1 }),
        batchesApi.list({ isActive: 'true' }),
        reportsApi.daily({ date: today, page: 1, limit: 10 }),
        reportsApi.weekly({ date: today, page: 1, limit: 50 }),
        attendanceApi.list({ page: 1, limit: 8 }),
        parentApi.listResponses({ page: 1, limit: 5 }),
        isAdmin ? usersApi.list({ role: 'TEACHER', isActive: 'true', page: 1, limit: 1 }) : Promise.resolve(null),
      ];

      const [studentsRes, batchesRes, dailyRes, weeklyRes, recentRes, repliesRes, teachersRes] =
        await Promise.all(requests);

      setData({
        totalStudents: studentsRes.data?.data?.pagination?.total ?? 0,
        totalTeachers: teachersRes?.data?.data?.pagination?.total ?? null,
        batches: batchesRes.data?.data?.batches || [],
        daily: dailyRes.data?.data || { summary: {}, records: [] },
        weekly: weeklyRes.data?.data || { summary: {}, batchWise: [] },
        recentAttendance: recentRes.data?.data?.records || [],
        recentReplies: repliesRes.data?.data?.responses || [],
      });
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, today]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const dailySummary = data?.daily?.summary || {};
  const totalMarked = dailySummary.totalMarked ?? 0;
  const present = dailySummary.present ?? 0;
  const absent = dailySummary.absent ?? 0;
  const late = dailySummary.late ?? 0;
  const attendancePct = dailySummary.attendancePercentage ?? 0;

  const pieData = [
    { name: 'Present', value: present },
    { name: 'Absent', value: absent },
    { name: 'Late', value: late },
  ].filter((d) => d.value > 0);

  const batchChartData = (data?.weekly?.batchWise || []).map((b) => ({
    name: b.batchName?.length > 16 ? `${b.batchName.slice(0, 16)}…` : b.batchName || 'Batch',
    Present: b.present || 0,
    Absent: b.absent || 0,
    Late: b.late || 0,
  }));

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={`Welcome back, ${user?.name?.split(' ')[0] || 'User'}`}
        subtitle={`${isAdmin ? 'Centre overview' : 'Assigned batches overview'} · ${formatDate(today)}`}
        actions={
          <>
            <button
              type="button"
              onClick={fetchDashboard}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => navigate('/attendance')}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700"
            >
              <ClipboardCheck className="h-4 w-4" />
              Mark Attendance
            </button>
          </>
        }
      />

      {error ? (
        <ErrorState message={error} onRetry={fetchDashboard} />
      ) : loading ? (
        <div className="space-y-6">
          <CardSkeleton count={4} />
          <CardSkeleton count={4} />
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <Skeleton className="h-80 rounded-2xl xl:col-span-2" />
            <Skeleton className="h-80 rounded-2xl" />
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Primary entity KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total Students"
              value={data.totalStudents}
              hint="Active enrolled students"
              icon={GraduationCap}
              tone="indigo"
              onClick={() => navigate('/students')}
            />
            {isAdmin ? (
              <StatCard
                label="Total Teachers"
                value={data.totalTeachers ?? 0}
                hint="Active faculty accounts"
                icon={Users}
                tone="sky"
                onClick={() => navigate('/teachers')}
              />
            ) : (
              <StatCard
                label="Pending Replies"
                value={dailySummary.pendingParentResponses ?? 0}
                hint="Parent responses needing action"
                icon={MessageSquareText}
                tone="violet"
                onClick={() => navigate('/parent-responses')}
              />
            )}
            <StatCard
              label="Total Batches"
              value={data.batches.length}
              hint="Active scheduled classes"
              icon={Layers}
              tone="violet"
              onClick={() => navigate('/batches')}
            />
            <StatCard
              label="Today's Attendance"
              value={`${totalMarked}`}
              hint={`${dailySummary.totalStudentsEnrolled ?? 0} enrolled across active batches`}
              icon={Calendar}
              tone="slate"
              onClick={() => navigate('/attendance')}
            />
          </div>

          {/* Today's attendance breakdown KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Present Today"
              value={present}
              hint="On-time arrivals"
              icon={UserCheck}
              tone="emerald"
            />
            <StatCard
              label="Absent Today"
              value={absent}
              hint="Absence alerts eligible"
              icon={UserX}
              tone="rose"
            />
            <StatCard
              label="Late Today"
              value={late}
              hint={`${dailySummary.totalLateMinutes ?? 0} total late minutes`}
              icon={Clock}
              tone="amber"
            />
            <StatCard
              label="Attendance Rate"
              value={`${attendancePct}%`}
              hint="Today's present + late ratio"
              icon={TrendingUp}
              tone="indigo"
              onClick={() => navigate('/reports')}
            />
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs xl:col-span-2">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    This Week&apos;s Attendance by Batch
                  </h2>
                  <p className="text-xs text-slate-500">
                    {data.weekly.startDate && data.weekly.endDate
                      ? `${formatDate(data.weekly.startDate)} – ${formatDate(data.weekly.endDate)}`
                      : 'Current week summary'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/reports')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Full report
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              {batchChartData.length === 0 ? (
                <EmptyState
                  title="No batch attendance recorded this week"
                  description="Once attendance is marked for a batch, the breakdown chart will appear here."
                />
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={batchChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '12px',
                          border: '1px solid #e2e8f0',
                          boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="Present" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={36} />
                      <Bar dataKey="Absent" fill="#f43f5e" radius={[6, 6, 0, 0]} maxBarSize={36} />
                      <Bar dataKey="Late" fill="#f59e0b" radius={[6, 6, 0, 0]} maxBarSize={36} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
              <h2 className="text-base font-bold text-slate-900">Today&apos;s Distribution</h2>
              <p className="mb-4 text-xs text-slate-500">Present vs Absent vs Late</p>
              {pieData.length === 0 ? (
                <EmptyState
                  title="No marks for today yet"
                  description="Mark today's attendance to view live distribution."
                />
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        cx="50%"
                        cy="46%"
                        innerRadius={58}
                        outerRadius={88}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {pieData.map((entry) => {
                          const idx =
                            entry.name === 'Present' ? 0 : entry.name === 'Absent' ? 1 : 2;
                          return <Cell key={entry.name} fill={PIE_COLORS[idx]} />;
                        })}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          borderRadius: '12px',
                          border: '1px solid #e2e8f0',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Activity tables */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs xl:col-span-2">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Recent Attendance Activity</h2>
                  <p className="text-xs text-slate-500">Latest attendance marks across batches</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/attendance')}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  View all
                </button>
              </div>
              {data.recentAttendance.length === 0 ? (
                <EmptyState
                  title="No attendance activity yet"
                  description="Start by creating batches and students, then mark attendance."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Student</th>
                        <th className="px-5 py-3">Batch</th>
                        <th className="px-5 py-3">Date</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Late</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.recentAttendance.map((rec) => (
                        <tr key={rec._id} className="transition hover:bg-slate-50/60">
                          <td className="px-5 py-3.5 font-medium text-slate-900">
                            {rec.studentId?.studentName || 'Unknown'}
                          </td>
                          <td className="px-5 py-3.5 text-slate-600">
                            {rec.batchId?.batchName || '—'}
                          </td>
                          <td className="px-5 py-3.5 text-slate-600 tabular-nums">
                            {formatDate(rec.date)}
                          </td>
                          <td className="px-5 py-3.5">
                            <StatusBadge status={rec.currentStatus} />
                          </td>
                          <td className="px-5 py-3.5 text-right text-slate-600 tabular-nums">
                            {rec.lateMinutes > 0 ? `${rec.lateMinutes}m` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Parent Responses</h2>
                  <p className="text-xs text-slate-500">Latest replies &amp; callbacks</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/parent-responses')}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  View all
                </button>
              </div>
              {data.recentReplies.length === 0 ? (
                <EmptyState
                  title="No parent replies yet"
                  description="Parent acknowledgements and callback requests will show up here."
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.recentReplies.map((reply) => (
                    <div key={reply._id} className="px-5 py-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          {reply.studentId?.studentName || 'Student'}
                        </p>
                        <StatusBadge status={reply.status} dot={false} />
                      </div>
                      <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                        {reply.responseMessage || reply.responseType?.replaceAll('_', ' ')}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {formatDateTime(reply.responseTime)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
