import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  Layers,
  ClipboardCheck,
  Bell,
  MessageSquareText,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { authApi, settingsApi } from '../api/endpoints.js';
import { extractApiError } from '../api/client.js';
import { getInitials } from '../utils/formatters.js';
import { Badge } from './ui/Badge.jsx';
import { ConfirmDialog, Modal } from './ui/Modal.jsx';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['ADMIN', 'TEACHER'] },
  { to: '/attendance', label: 'Attendance', icon: ClipboardCheck, roles: ['ADMIN', 'TEACHER'] },
  { to: '/students', label: 'Students', icon: GraduationCap, roles: ['ADMIN', 'TEACHER'] },
  { to: '/batches', label: 'Batches', icon: Layers, roles: ['ADMIN', 'TEACHER'] },
  { to: '/teachers', label: 'Teachers', icon: Users, roles: ['ADMIN'] },
  { to: '/notifications', label: 'Notifications', icon: Bell, roles: ['ADMIN', 'TEACHER'] },
  { to: '/parent-responses', label: 'Parent Replies', icon: MessageSquareText, roles: ['ADMIN', 'TEACHER'] },
  { to: '/reports', label: 'Reports', icon: BarChart3, roles: ['ADMIN', 'TEACHER'] },
  { to: '/settings', label: 'Settings', icon: Settings, roles: ['ADMIN'] },
];

export function Layout() {
  const { user, isAdmin, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [modeInfo, setModeInfo] = useState({ notificationMode: 'mock', centreName: 'AttendAlert' });
  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwdSaving, setPwdSaving] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    settingsApi
      .get()
      .then(({ data }) => {
        if (!active) return;
        const s = data?.data?.settings;
        if (s) {
          setModeInfo({
            notificationMode: s.notificationMode || 'mock',
            centreName: s.centreName || 'AttendAlert',
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [location.pathname]);

  const filteredNav = NAV_ITEMS.filter((item) => item.roles.includes(user?.role));

  const handleLogoutClick = () => {
    setLogoutOpen(true);
  };

  const handleConfirmLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      setLogoutOpen(false);
      toast.success('Logged out successfully');
      navigate('/login');
    } finally {
      setLoggingOut(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      toast.error('New password and confirmation do not match');
      return;
    }
    setPwdSaving(true);
    try {
      await authApi.changePassword({
        currentPassword: pwdForm.currentPassword,
        newPassword: pwdForm.newPassword,
      });
      toast.success('Password updated successfully');
      setPwdOpen(false);
      setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setPwdSaving(false);
    }
  };

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex h-full flex-col bg-white border-r border-slate-200/90">
      {/* Brand */}
      <div
        className={`flex h-16 shrink-0 items-center border-b border-slate-100 ${
          collapsed && !isMobile ? 'justify-center px-3' : 'justify-between px-5'
        }`}
      >
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/30">
            <ShieldCheck className="h-5 w-5" />
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <p className="truncate font-display text-base font-extrabold tracking-tight text-slate-900">
                AttendAlert
              </p>
              <p className="truncate text-[11px] font-medium text-slate-500">
                {modeInfo.centreName}
              </p>
            </div>
          )}
        </div>
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {filteredNav.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            title={collapsed && !isMobile ? label : undefined}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                collapsed && !isMobile ? 'justify-center' : ''
              } ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 shadow-xs ring-1 ring-inset ring-indigo-100'
                  : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
              }`
            }
          >
            <Icon className="h-[18px] w-[18px] shrink-0" />
            {(!collapsed || isMobile) && <span className="truncate">{label}</span>}
          </NavLink>
        ))}
      </nav>

      {/* Footer actions */}
      <div className="border-t border-slate-100 p-3 space-y-1.5">
        {!isMobile && (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4" />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => setPwdOpen(true)}
          title={collapsed && !isMobile ? 'Change Password' : undefined}
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 ${
            collapsed && !isMobile ? 'justify-center' : ''
          }`}
        >
          <KeyRound className="h-4 w-4 shrink-0" />
          {(!collapsed || isMobile) && <span>Change Password</span>}
        </button>

        <button
          type="button"
          onClick={handleLogoutClick}
          title={collapsed && !isMobile ? 'Logout' : undefined}
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-rose-600 transition hover:bg-rose-50 ${
            collapsed && !isMobile ? 'justify-center' : ''
          }`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {(!collapsed || isMobile) && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 transition-[width] duration-200 lg:block ${
          collapsed ? 'w-[76px]' : 'w-[260px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-[272px] shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl p-2 text-slate-600 transition hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Badge
              variant={modeInfo.notificationMode === 'live' ? 'emerald' : 'amber'}
              dot
            >
              {modeInfo.notificationMode === 'live'
                ? 'Notifications: Live'
                : 'Notifications: Mock Mode'}
            </Badge>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold leading-tight text-slate-900">{user?.name}</p>
              <p className="text-xs font-medium text-slate-500">
                {isAdmin ? 'Administrator' : 'Teacher'}
              </p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700 ring-2 ring-white shadow-xs">
              {getInitials(user?.name)}
            </div>
          </div>
        </header>

        {/* Page outlet */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>

      {/* Logout confirmation modal (applies to all roles/dashboards) */}
      <ConfirmDialog
        open={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        onConfirm={handleConfirmLogout}
        title="Confirm Logout?"
        description="Are you sure you want to logout from AttendAlert?"
        cancelLabel="Cancel"
        confirmLabel="Yes, Logout"
        variant="danger"
        icon={LogOut}
        closeOnOverlayClick={false}
        loading={loggingOut}
      />

      {/* Change password modal */}
      <Modal
        open={pwdOpen}
        onClose={() => setPwdOpen(false)}
        title="Change Password"
        subtitle="Changing your password will invalidate older sessions."
        size="sm"
      >
        <form onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Current Password
            </label>
            <input
              type="password"
              required
              value={pwdForm.currentPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              New Password
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={pwdForm.newPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
              placeholder="Min 8 chars, letter + number"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Confirm New Password
            </label>
            <input
              type="password"
              required
              value={pwdForm.confirmPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setPwdOpen(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pwdSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {pwdSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              Update Password
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
