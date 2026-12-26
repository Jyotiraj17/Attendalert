import { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Edit2,
  UserX,
  Eye,
  Users,
  Phone,
  Mail,
  Loader2,
  Layers,
} from 'lucide-react';
import { useToast } from '../context/ToastContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { batchesApi, usersApi } from '../api/endpoints.js';
import { extractApiError } from '../api/client.js';
import { formatPhone, formatTime12h, getInitials } from '../utils/formatters.js';
import { PageHeader } from '../components/ui/Card.jsx';
import { Badge, StatusBadge } from '../components/ui/Badge.jsx';
import { ConfirmDialog, Modal } from '../components/ui/Modal.jsx';
import { EmptyState, ErrorState } from '../components/ui/EmptyState.jsx';
import { TableSkeleton } from '../components/ui/Skeleton.jsx';
import { Pagination } from '../components/ui/Pagination.jsx';

const EMPTY_FORM = {
  name: '',
  email: '',
  phone: '',
  password: '',
  role: 'TEACHER',
  isActive: true,
};

export function Teachers() {
  const { user: currentUser } = useAuth();
  const toast = useToast();

  const [users, setUsers] = useState([]);
  const [batches, setBatches] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('TEACHER');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [profileUser, setProfileUser] = useState(null);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deactivating, setDeactivating] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 15 };
      if (roleFilter !== 'all') params.role = roleFilter;
      if (statusFilter !== 'all') params.isActive = statusFilter;
      if (search.trim()) params.search = search.trim();

      const [usersRes, batchesRes] = await Promise.all([
        usersApi.list(params),
        batchesApi.list(),
      ]);
      setUsers(usersRes.data?.data?.users || []);
      setPagination(usersRes.data?.data?.pagination || { page: 1, limit: 15, total: 0, totalPages: 1 });
      setBatches(batchesRes.data?.data?.batches || []);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, roleFilter, statusFilter, search]);

  useEffect(() => {
    const t = setTimeout(loadData, 200);
    return () => clearTimeout(t);
  }, [loadData]);

  const getBatchesForTeacher = (teacherId) =>
    batches.filter((b) => (b.teacherId?._id || b.teacherId) === teacherId);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (u) => {
    setEditing(u);
    setForm({
      name: u.name || '',
      email: u.email || '',
      phone: u.phone || '',
      password: '',
      role: u.role || 'TEACHER',
      isActive: u.isActive !== false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        const payload = {
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || null,
          role: form.role,
          isActive: form.isActive,
        };
        if (form.password.trim()) payload.password = form.password.trim();
        await usersApi.update(editing._id, payload);
        toast.success('Account updated successfully');
      } else {
        await usersApi.create({
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || null,
          role: form.role,
          password: form.password,
        });
        toast.success('Teacher account created successfully');
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async () => {
    if (!deactivateTarget) return;
    setDeactivating(true);
    try {
      await usersApi.deactivate(deactivateTarget._id);
      toast.success('Account deactivated');
      setDeactivateTarget(null);
      loadData();
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setDeactivating(false);
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Teachers & Staff"
        subtitle="Manage teacher accounts, roles, assigned batches, and access status."
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Add Teacher
          </button>
        }
      />

      <div className="mb-5 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, email, phone…"
            className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
        >
          <option value="TEACHER">Teachers only</option>
          <option value="ADMIN">Administrators only</option>
          <option value="all">All roles</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
        >
          <option value="all">All statuses</option>
          <option value="true">Active only</option>
          <option value="false">Inactive only</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        {error ? (
          <div className="p-6">
            <ErrorState message={error} onRetry={loadData} />
          </div>
        ) : loading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : users.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No staff accounts found"
            description="Create a teacher account so they can manage assigned batches and mark attendance."
            action={
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                Add Teacher
              </button>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Teacher</th>
                    <th className="px-5 py-3.5">Role</th>
                    <th className="px-5 py-3.5">Assigned Batches</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => {
                    const assigned = getBatchesForTeacher(u._id);
                    const isSelf = u._id === currentUser?._id;
                    return (
                      <tr key={u._id} className="transition hover:bg-slate-50/60">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
                              {getInitials(u.name)}
                            </div>
                            <div>
                              <p className="font-semibold text-slate-900">
                                {u.name}{' '}
                                {isSelf && (
                                  <span className="ml-1 text-[11px] font-medium text-indigo-600">
                                    (You)
                                  </span>
                                )}
                              </p>
                              <div className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                                <span className="inline-flex items-center gap-1">
                                  <Mail className="h-3 w-3" />
                                  {u.email}
                                </span>
                                {u.phone && (
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <Phone className="h-3 w-3" />
                                    {formatPhone(u.phone)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <StatusBadge status={u.role} dot={false} />
                        </td>
                        <td className="px-5 py-4">
                          {assigned.length === 0 ? (
                            <span className="text-xs text-slate-400">None assigned</span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {assigned.map((b) => (
                                <Badge key={b._id} variant="sky">
                                  {b.batchName}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <Badge variant={u.isActive ? 'emerald' : 'slate'} dot>
                            {u.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>
                        <td className="px-5 py-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setProfileUser(u)}
                              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                              title="View profile"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(u)}
                              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                              title="Edit account"
                            >
                              <Edit2 className="h-4 w-4" />
                            </button>
                            {!isSelf && u.isActive && (
                              <button
                                type="button"
                                onClick={() => setDeactivateTarget(u)}
                                className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                                title="Deactivate account"
                              >
                                <UserX className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination pagination={pagination} onPageChange={setPage} />
          </>
        )}
      </div>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Account' : 'Add Teacher Account'}
        subtitle={editing ? 'Leave password blank to keep the existing password.' : 'Creates an active account immediately.'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Full Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Email *</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Phone (optional)
              </label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="9876543210"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Role</label>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="TEACHER">Teacher</option>
                <option value="ADMIN">Administrator</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              {editing ? 'Reset Password (optional)' : 'Password *'}
            </label>
            <input
              type="password"
              required={!editing}
              minLength={8}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Min 8 characters with letter & number"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          {editing && editing._id !== currentUser?._id && (
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Account is active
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
              {editing ? 'Save Changes' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Profile Modal */}
      <Modal
        open={Boolean(profileUser)}
        onClose={() => setProfileUser(null)}
        title={profileUser?.name || 'Teacher Profile'}
        subtitle={profileUser?.email}
      >
        {profileUser && (
          <div className="space-y-5">
            <div className="flex items-center gap-4 rounded-xl bg-slate-50 p-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-lg font-bold text-white">
                {getInitials(profileUser.name)}
              </div>
              <div>
                <p className="text-base font-bold text-slate-900">{profileUser.name}</p>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge status={profileUser.role} dot={false} />
                  <Badge variant={profileUser.isActive ? 'emerald' : 'slate'} dot>
                    {profileUser.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </div>
                {profileUser.phone && (
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {formatPhone(profileUser.phone)}
                  </p>
                )}
              </div>
            </div>

            <div>
              <h4 className="mb-2.5 flex items-center gap-2 text-sm font-bold text-slate-900">
                <Layers className="h-4 w-4 text-indigo-600" />
                Assigned Batches
              </h4>
              {getBatchesForTeacher(profileUser._id).length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-sm text-slate-500">
                  No batches assigned to this teacher yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {getBatchesForTeacher(profileUser._id).map((b) => (
                    <div
                      key={b._id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{b.batchName}</p>
                        <p className="text-xs text-slate-500">
                          {b.subject} · {b.className}
                        </p>
                      </div>
                      <span className="text-xs font-medium text-slate-600 tabular-nums">
                        {formatTime12h(b.startTime)} – {formatTime12h(b.endTime)}
                      </span>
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
        title="Deactivate account?"
        confirmLabel="Deactivate"
        description={`${deactivateTarget?.name} will be signed out immediately and prevented from logging in until reactivated.`}
      />
    </div>
  );
}
