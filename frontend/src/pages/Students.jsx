import { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  Eye,
  GraduationCap,
  Phone,
  MessageCircle,
  Loader2,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { attendanceApi, batchesApi, studentsApi } from '../api/endpoints.js';
import { extractApiError } from '../api/client.js';
import { formatDate, formatPhone } from '../utils/formatters.js';
import { PageHeader } from '../components/ui/Card.jsx';
import { Badge, StatusBadge } from '../components/ui/Badge.jsx';
import { ConfirmDialog, Modal } from '../components/ui/Modal.jsx';
import { EmptyState, ErrorState } from '../components/ui/EmptyState.jsx';
import { TableSkeleton } from '../components/ui/Skeleton.jsx';
import { Pagination } from '../components/ui/Pagination.jsx';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const EMPTY_FORM = {
  studentName: '',
  className: '',
  parentName: '',
  parentPhone: '',
  whatsappNumber: '',
  email: '',
  batchIds: [],
  parentConsent: true,
  isActive: true,
};

export function Students() {
  const { isAdmin } = useAuth();
  const toast = useToast();

  const [students, setStudents] = useState([]);
  const [batches, setBatches] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('true');
  const [classFilter, setClassFilter] = useState('');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [emailError, setEmailError] = useState('');
  const [saving, setSaving] = useState(false);

  const [detailStudent, setDetailStudent] = useState(null);
  const [detailHistory, setDetailHistory] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [hardDelete, setHardDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadBatches = useCallback(async () => {
    try {
      const { data } = await batchesApi.list();
      setBatches(data?.data?.batches || []);
    } catch {
      // Handled by main fetch
    }
  }, []);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 15 };
      if (search.trim()) params.search = search.trim();
      if (batchFilter) params.batchId = batchFilter;
      if (statusFilter !== 'all') params.isActive = statusFilter;
      if (classFilter.trim()) params.className = classFilter.trim();

      const { data } = await studentsApi.list(params);
      setStudents(data?.data?.students || []);
      setPagination(data?.data?.pagination || { page: 1, limit: 15, total: 0, totalPages: 1 });
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, search, batchFilter, statusFilter, classFilter]);

  useEffect(() => {
    loadBatches();
  }, [loadBatches]);

  useEffect(() => {
    const t = setTimeout(loadStudents, 220);
    return () => clearTimeout(t);
  }, [loadStudents]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setEmailError('');
    setModalOpen(true);
  };

  const openEdit = (student) => {
    setEditing(student);
    setForm({
      studentName: student.studentName || '',
      className: student.className || '',
      parentName: student.parentName || '',
      parentPhone: student.parentPhone || '',
      whatsappNumber: student.whatsappNumber || '',
      email: student.email || '',
      batchIds: (student.batchIds || []).map((b) => (typeof b === 'object' ? b._id : b)),
      parentConsent: student.parentConsent !== false,
      isActive: student.isActive !== false,
    });
    setEmailError('');
    setModalOpen(true);
  };

  const toggleBatchSelection = (batchId) => {
    setForm((prev) => ({
      ...prev,
      batchIds: prev.batchIds.includes(batchId)
        ? prev.batchIds.filter((id) => id !== batchId)
        : [...prev.batchIds, batchId],
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const trimmedEmail = form.email.trim().toLowerCase();
    if (!trimmedEmail) {
      setEmailError('Student email address is required.');
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setEmailError('Please enter a valid email address.');
      return;
    }
    setEmailError('');
    setSaving(true);
    try {
      const payload = {
        studentName: form.studentName.trim(),
        className: form.className.trim(),
        parentName: form.parentName.trim(),
        parentPhone: form.parentPhone.trim(),
        email: trimmedEmail,
        batchIds: form.batchIds,
        parentConsent: form.parentConsent,
        isActive: form.isActive,
      };
      if (form.whatsappNumber.trim()) {
        payload.whatsappNumber = form.whatsappNumber.trim();
      }

      if (editing) {
        await studentsApi.update(editing._id, payload);
        toast.success('Student updated successfully');
      } else {
        await studentsApi.create(payload);
        toast.success('Student added successfully');
      }
      setModalOpen(false);
      loadStudents();
    } catch (err) {
      const parsed = extractApiError(err);
      const backendEmailErr = parsed.errors?.find((item) => item.field === 'email');
      if (backendEmailErr?.message) {
        setEmailError(backendEmailErr.message);
      }
      toast.error(parsed.message);
    } finally {
      setSaving(false);
    }
  };

  const openDetails = async (student) => {
    setDetailStudent(student);
    setDetailHistory([]);
    setDetailLoading(true);
    try {
      const { data } = await attendanceApi.getStudentHistory(student._id, { limit: 15 });
      setDetailHistory(data?.data?.records || []);
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await studentsApi.remove(deleteTarget._id, hardDelete);
      toast.success(hardDelete ? 'Student permanently deleted' : 'Student deactivated');
      setDeleteTarget(null);
      setHardDelete(false);
      loadStudents();
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Students"
        subtitle={
          isAdmin
            ? 'Manage enrolled students, parent contacts, consent status, and batch assignments.'
            : 'View students enrolled in your assigned batches.'
        }
        actions={
          isAdmin && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Add Student
            </button>
          )
        }
      />

      {/* Filters */}
      <div className="mb-5 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search student, parent, phone…"
            className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>
        <select
          value={batchFilter}
          onChange={(e) => {
            setBatchFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
        >
          <option value="">All batches</option>
          {batches.map((b) => (
            <option key={b._id} value={b._id}>
              {b.batchName}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={classFilter}
          onChange={(e) => {
            setClassFilter(e.target.value);
            setPage(1);
          }}
          placeholder="Filter exact class (e.g. Class 10)"
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
        />
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
        >
          <option value="true">Active only</option>
          <option value="false">Inactive only</option>
          <option value="all">All statuses</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        {error ? (
          <div className="p-6">
            <ErrorState message={error} onRetry={loadStudents} />
          </div>
        ) : loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : students.length === 0 ? (
          <EmptyState
            icon={GraduationCap}
            title="No students found"
            description="Adjust your filters or add your first student to begin tracking attendance."
            action={
              isAdmin && (
                <button
                  type="button"
                  onClick={openCreate}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-4 w-4" />
                  Add Student
                </button>
              )
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Student</th>
                    <th className="px-5 py-3.5">Parent Contact</th>
                    <th className="px-5 py-3.5">Assigned Batches</th>
                    <th className="px-5 py-3.5">Consent</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students.map((student) => (
                    <tr key={student._id} className="transition hover:bg-slate-50/60">
                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-900">{student.studentName}</p>
                        <p className="text-xs text-slate-500">{student.className}</p>
                      </td>
                      <td className="px-5 py-4">
                        <p className="font-medium text-slate-800">{student.parentName}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {formatPhone(student.parentPhone)}
                          </span>
                          {student.whatsappNumber &&
                            student.whatsappNumber !== student.parentPhone && (
                              <span className="inline-flex items-center gap-1 text-emerald-600">
                                <MessageCircle className="h-3 w-3" />
                                {formatPhone(student.whatsappNumber)}
                              </span>
                            )}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap gap-1.5">
                          {(student.batchIds || []).length === 0 ? (
                            <span className="text-xs text-slate-400">Unassigned</span>
                          ) : (
                            student.batchIds.map((b) => (
                              <Badge key={b._id || b} variant="indigo">
                                {b.batchName || 'Batch'}
                              </Badge>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        {student.parentConsent !== false ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Granted
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-600">
                            <XCircle className="h-3.5 w-3.5" />
                            Declined
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <Badge variant={student.isActive ? 'emerald' : 'slate'} dot>
                          {student.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetails(student)}
                            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600"
                            title="View details"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(student)}
                                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600"
                                title="Edit student"
                              >
                                <Edit2 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setHardDelete(false);
                                  setDeleteTarget(student);
                                }}
                                className="rounded-lg p-2 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                                title="Delete / deactivate student"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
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

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Student' : 'Add New Student'}
        subtitle="Indian mobile numbers are normalized to +91 format automatically."
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Student Name *
              </label>
              <input
                required
                value={form.studentName}
                onChange={(e) => setForm({ ...form, studentName: e.target.value })}
                placeholder="e.g. Aarav Sharma"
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
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Parent Name *
              </label>
              <input
                required
                value={form.parentName}
                onChange={(e) => setForm({ ...form, parentName: e.target.value })}
                placeholder="e.g. Rajesh Sharma"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Parent Mobile Number *
              </label>
              <input
                required
                value={form.parentPhone}
                onChange={(e) => setForm({ ...form, parentPhone: e.target.value })}
                placeholder="9876543210"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                WhatsApp Number
              </label>
              <input
                value={form.whatsappNumber}
                onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                placeholder="Defaults to parent mobile"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label
                htmlFor="student-email"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Email Address <span className="text-rose-600">*</span>
              </label>
              <input
                id="student-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm({ ...form, email: val });
                  if (emailError) {
                    const trimmed = val.trim();
                    if (!trimmed) setEmailError('Student email address is required.');
                    else if (!EMAIL_REGEX.test(trimmed))
                      setEmailError('Please enter a valid email address.');
                    else setEmailError('');
                  }
                }}
                onInvalid={(e) => {
                  e.preventDefault();
                  const trimmed = e.target.value.trim();
                  setEmailError(
                    trimmed
                      ? 'Please enter a valid email address.'
                      : 'Student email address is required.'
                  );
                }}
                aria-invalid={Boolean(emailError)}
                aria-describedby={emailError ? 'student-email-error' : undefined}
                placeholder="Enter student's email address"
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:ring-2 ${
                  emailError
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20'
                }`}
              />
              {emailError && (
                <p id="student-email-error" role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {emailError}
                </p>
              )}
            </div>
          </div>

          {/* Batch assignment */}
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">
              Assign to Batches
            </label>
            {batches.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-500">
                No batches created yet. You can create batches first or assign later.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {batches
                  .filter((b) => b.isActive)
                  .map((b) => {
                    const selected = form.batchIds.includes(b._id);
                    return (
                      <button
                        key={b._id}
                        type="button"
                        onClick={() => toggleBatchSelection(b._id)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          selected
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {b.batchName}
                      </button>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Toggles */}
          <div className="flex flex-wrap gap-6 rounded-xl bg-slate-50 px-4 py-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={form.parentConsent}
                onChange={(e) => setForm({ ...form, parentConsent: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Parent consented to notifications
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Active student
            </label>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? 'Save Changes' : 'Create Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Details Modal */}
      <Modal
        open={Boolean(detailStudent)}
        onClose={() => setDetailStudent(null)}
        title={detailStudent?.studentName || 'Student Details'}
        subtitle={detailStudent?.className}
        size="lg"
      >
        {detailStudent && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Parent Name</p>
                <p className="mt-0.5 font-medium text-slate-900">{detailStudent.parentName}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Parent Phone</p>
                <p className="mt-0.5 font-medium text-slate-900 tabular-nums">
                  {formatPhone(detailStudent.parentPhone)}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">WhatsApp Number</p>
                <p className="mt-0.5 font-medium text-slate-900 tabular-nums">
                  {formatPhone(detailStudent.whatsappNumber)}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Notification Consent</p>
                <p className="mt-0.5 font-medium text-slate-900">
                  {detailStudent.parentConsent !== false ? 'Granted' : 'Declined'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Email</p>
                <p className="mt-0.5 font-medium text-slate-900">{detailStudent.email || '—'}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Batches</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {(detailStudent.batchIds || []).length === 0 ? (
                    <span className="text-slate-400">None</span>
                  ) : (
                    detailStudent.batchIds.map((b) => (
                      <Badge key={b._id || b} variant="indigo">
                        {b.batchName || 'Batch'}
                      </Badge>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div>
              <h4 className="mb-3 text-sm font-bold text-slate-900">Recent Attendance History</h4>
              {detailLoading ? (
                <TableSkeleton rows={4} cols={4} />
              ) : detailHistory.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
                  No attendance records found for this student yet.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Date</th>
                        <th className="px-4 py-2.5">Batch</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detailHistory.map((h) => (
                        <tr key={h._id}>
                          <td className="px-4 py-2.5 tabular-nums">{formatDate(h.date)}</td>
                          <td className="px-4 py-2.5 text-slate-600">{h.batchId?.batchName || '—'}</td>
                          <td className="px-4 py-2.5">
                            <StatusBadge status={h.currentStatus} />
                          </td>
                          <td className="px-4 py-2.5 text-slate-500">{h.remarks || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Delete confirmation */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Remove Student"
        size="sm"
      >
        <p className="text-sm text-slate-600">
          Are you sure you want to remove <strong>{deleteTarget?.studentName}</strong>?
        </p>
        <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-rose-100 bg-rose-50/70 p-3 text-xs text-rose-800">
          <input
            type="checkbox"
            checked={hardDelete}
            onChange={(e) => setHardDelete(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-rose-300 text-rose-600"
          />
          <span>
            <strong>Permanently delete</strong> from database (also removes from batches). Leave
            unchecked to safely deactivate instead.
          </span>
        </label>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
          >
            {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
            {hardDelete ? 'Delete Permanently' : 'Deactivate'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
