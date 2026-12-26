import { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  Layers,
  Clock,
  Users,
  UserPlus,
  X,
  Loader2,
  CalendarDays,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { batchesApi, studentsApi, usersApi } from '../api/endpoints.js';
import { extractApiError } from '../api/client.js';
import { DAY_LABELS, WORKING_DAYS, formatTime12h } from '../utils/formatters.js';
import { PageHeader } from '../components/ui/Card.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { ConfirmDialog, Modal } from '../components/ui/Modal.jsx';
import { EmptyState, ErrorState } from '../components/ui/EmptyState.jsx';
import { CardSkeleton } from '../components/ui/Skeleton.jsx';

const EMPTY_FORM = {
  batchName: '',
  subject: '',
  className: '',
  teacherId: '',
  startTime: '16:00',
  endTime: '17:00',
  workingDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
  isActive: true,
};

export function Batches() {
  const { isAdmin } = useAuth();
  const toast = useToast();

  const [batches, setBatches] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [allStudents, setAllStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('true');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [rosterBatch, setRosterBatch] = useState(null);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [assigning, setAssigning] = useState(false);

  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deactivating, setDeactivating] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = statusFilter !== 'all' ? { isActive: statusFilter } : undefined;
      const reqs = [batchesApi.list(params)];
      if (isAdmin) {
        reqs.push(usersApi.list({ isActive: 'true', limit: 100 }));
        reqs.push(studentsApi.list({ isActive: 'true', limit: 200 }));
      }
      const [batchRes, userRes, studentRes] = await Promise.all(reqs);
      setBatches(batchRes.data?.data?.batches || []);
      if (isAdmin) {
        setTeachers(userRes?.data?.data?.users || []);
        setAllStudents(studentRes?.data?.data?.students || []);
      }
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      teacherId: teachers.find((t) => t.role === 'TEACHER')?._id || teachers[0]?._id || '',
    });
    setModalOpen(true);
  };

  const openEdit = (batch) => {
    setEditing(batch);
    setForm({
      batchName: batch.batchName || '',
      subject: batch.subject || '',
      className: batch.className || '',
      teacherId: batch.teacherId?._id || batch.teacherId || '',
      startTime: batch.startTime || '16:00',
      endTime: batch.endTime || '17:00',
      workingDays: batch.workingDays || ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
      isActive: batch.isActive !== false,
    });
    setModalOpen(true);
  };

  const toggleDay = (day) => {
    setForm((prev) => ({
      ...prev,
      workingDays: prev.workingDays.includes(day)
        ? prev.workingDays.filter((d) => d !== day)
        : [...prev.workingDays, day],
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (form.workingDays.length === 0) {
      toast.error('Select at least one working day');
      return;
    }
    if (form.endTime <= form.startTime) {
      toast.error('End time must be later than start time');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        batchName: form.batchName.trim(),
        subject: form.subject.trim(),
        className: form.className.trim(),
        teacherId: form.teacherId,
        startTime: form.startTime,
        endTime: form.endTime,
        workingDays: form.workingDays,
        isActive: form.isActive,
      };
      if (editing) {
        await batchesApi.update(editing._id, payload);
        toast.success('Batch updated successfully');
      } else {
        await batchesApi.create(payload);
        toast.success('Batch created successfully');
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const openRoster = async (batch) => {
    setRosterLoading(true);
    setRosterBatch(batch);
    setSelectedStudentIds([]);
    try {
      const { data } = await batchesApi.getById(batch._id);
      setRosterBatch(data?.data?.batch || batch);
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setRosterLoading(false);
    }
  };

  const handleAssignStudents = async () => {
    if (!rosterBatch || selectedStudentIds.length === 0) return;
    setAssigning(true);
    try {
      const { data } = await batchesApi.assignStudents(rosterBatch._id, selectedStudentIds);
      setRosterBatch(data?.data?.batch || rosterBatch);
      setSelectedStudentIds([]);
      toast.success('Students assigned to batch');
      loadData();
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setAssigning(false);
    }
  };

  const handleRemoveStudent = async (studentId) => {
    if (!rosterBatch) return;
    try {
      await batchesApi.removeStudent(rosterBatch._id, studentId);
      setRosterBatch((prev) => ({
        ...prev,
        studentIds: (prev.studentIds || []).filter((s) => (s._id || s) !== studentId),
      }));
      toast.success('Student removed from batch');
      loadData();
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const handleDeactivate = async () => {
    if (!deactivateTarget) return;
    setDeactivating(true);
    try {
      await batchesApi.deactivate(deactivateTarget._id);
      toast.success('Batch deactivated');
      setDeactivateTarget(null);
      loadData();
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setDeactivating(false);
    }
  };

  const enrolledIds = new Set((rosterBatch?.studentIds || []).map((s) => s._id || s));
  const unassignedStudents = allStudents.filter((s) => !enrolledIds.has(s._id));

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Batches"
        subtitle={
          isAdmin
            ? 'Organize tuition classes, assign teachers, schedules, and enrolled students.'
            : 'View batches assigned to you and their enrolled student lists.'
        }
        actions={
          <>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
            >
              <option value="true">Active batches</option>
              <option value="false">Inactive batches</option>
              <option value="all">All batches</option>
            </select>
            {isAdmin && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                Create Batch
              </button>
            )}
          </>
        }
      />

      {error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : loading ? (
        <CardSkeleton count={6} />
      ) : batches.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <EmptyState
            icon={Layers}
            title="No batches found"
            description="Create a batch with schedule timings and assign a teacher to get started."
            action={
              isAdmin && (
                <button
                  type="button"
                  onClick={openCreate}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-4 w-4" />
                  Create Batch
                </button>
              )
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {batches.map((batch) => (
            <div
              key={batch._id}
              className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition hover:border-indigo-200 hover:shadow-md hover:shadow-indigo-950/5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{batch.batchName}</h3>
                  <p className="mt-0.5 text-xs font-medium text-slate-500">
                    {batch.subject} · {batch.className}
                  </p>
                </div>
                <Badge variant={batch.isActive ? 'emerald' : 'slate'} dot>
                  {batch.isActive ? 'Active' : 'Inactive'}
                </Badge>
              </div>

              <div className="mt-4 space-y-2.5 text-sm text-slate-600">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-slate-400" />
                  <span className="font-medium tabular-nums">
                    {formatTime12h(batch.startTime)} – {formatTime12h(batch.endTime)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-slate-400" />
                  <span>
                    {batch.teacherId?.name || 'Unassigned'} ·{' '}
                    <strong className="text-slate-900 tabular-nums">
                      {batch.studentIds?.length || 0}
                    </strong>{' '}
                    students
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <div className="flex flex-wrap gap-1">
                    {(batch.workingDays || []).map((d) => (
                      <span
                        key={d}
                        className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600"
                      >
                        {DAY_LABELS[d] || d}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3.5">
                <button
                  type="button"
                  onClick={() => openRoster(batch)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {isAdmin ? 'Manage Students' : 'View Students'}
                </button>
                {isAdmin && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(batch)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                      title="Edit batch"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    {batch.isActive && (
                      <button
                        type="button"
                        onClick={() => setDeactivateTarget(batch)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                        title="Deactivate batch"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Batch Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Batch' : 'Create New Batch'}
        subtitle="Use 24-hour format for start and end times (IST)."
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Batch Name *
              </label>
              <input
                required
                value={form.batchName}
                onChange={(e) => setForm({ ...form, batchName: e.target.value })}
                placeholder="e.g. Class 10 Mathematics – 4 PM"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Subject *</label>
              <input
                required
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="e.g. Mathematics"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Class / Grade *
              </label>
              <input
                required
                value={form.className}
                onChange={(e) => setForm({ ...form, className: e.target.value })}
                placeholder="e.g. Class 10"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Assigned Teacher *
              </label>
              <select
                required
                value={form.teacherId}
                onChange={(e) => setForm({ ...form, teacherId: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="">Select a teacher or admin…</option>
                {teachers.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name} ({t.role})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Start Time *
              </label>
              <input
                type="time"
                required
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">End Time *</label>
              <input
                type="time"
                required
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Working Days *</label>
            <div className="flex flex-wrap gap-2">
              {WORKING_DAYS.map((day) => {
                const active = form.workingDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {DAY_LABELS[day]}
                  </button>
                );
              })}
            </div>
          </div>

          {editing && (
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Batch is active
            </label>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? 'Save Changes' : 'Create Batch'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Roster / Assign Students Modal */}
      <Modal
        open={Boolean(rosterBatch)}
        onClose={() => setRosterBatch(null)}
        title={rosterBatch?.batchName || 'Batch Students'}
        subtitle={`${rosterBatch?.studentIds?.length || 0} students enrolled`}
        size="lg"
      >
        {rosterLoading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
          </div>
        ) : (
          <div className="space-y-6">
            {isAdmin && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="mb-2.5 text-sm font-semibold text-slate-900">Assign More Students</p>
                {unassignedStudents.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    All active students are already enrolled in this batch.
                  </p>
                ) : (
                  <>
                    <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                      {unassignedStudents.map((s) => {
                        const checked = selectedStudentIds.includes(s._id);
                        return (
                          <button
                            key={s._id}
                            type="button"
                            onClick={() =>
                              setSelectedStudentIds((prev) =>
                                prev.includes(s._id)
                                  ? prev.filter((id) => id !== s._id)
                                  : [...prev, s._id]
                              )
                            }
                            className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                              checked
                                ? 'border-indigo-500 bg-indigo-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {s.studentName} ({s.className})
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      disabled={selectedStudentIds.length === 0 || assigning}
                      onClick={handleAssignStudents}
                      className="mt-3 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {assigning && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Assign Selected ({selectedStudentIds.length})
                    </button>
                  </>
                )}
              </div>
            )}

            <div>
              <h4 className="mb-2.5 text-sm font-bold text-slate-900">Enrolled Students</h4>
              {(rosterBatch?.studentIds || []).length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
                  No students enrolled in this batch yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {rosterBatch.studentIds.map((s) => (
                    <div
                      key={s._id || s}
                      className="flex items-center justify-between px-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{s.studentName || 'Student'}</p>
                        <p className="text-xs text-slate-500">
                          {s.className} {s.parentName ? `· Parent: ${s.parentName}` : ''}
                        </p>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleRemoveStudent(s._id || s)}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                          title="Remove from batch"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={handleDeactivate}
        loading={deactivating}
        title="Deactivate batch?"
        confirmLabel="Deactivate"
        description={`"${deactivateTarget?.batchName}" will be marked inactive and hidden from active attendance sheets. Existing attendance history is preserved.`}
      />
    </div>
  );
}
