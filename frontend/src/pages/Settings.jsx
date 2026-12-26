import { useCallback, useEffect, useState } from 'react';
import { Save, ShieldCheck, Bell, Building2, Loader2, Lock } from 'lucide-react';
import { useToast } from '../context/ToastContext.jsx';
import { notificationsApi, settingsApi } from '../api/endpoints.js';
import { extractApiError } from '../api/client.js';
import { PageHeader } from '../components/ui/Card.jsx';
import { Badge, StatusBadge } from '../components/ui/Badge.jsx';
import { CardSkeleton } from '../components/ui/Skeleton.jsx';
import { ErrorState } from '../components/ui/EmptyState.jsx';

const TIMEZONES = ['Asia/Kolkata', 'UTC', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London'];

function ToggleRow({ label, description, checked, onChange, disabled = false }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3.5">
      <div>
        <p className="text-sm font-semibold text-slate-900">{label}</p>
        {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          checked ? 'bg-indigo-600' : 'bg-slate-200'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function Settings() {
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [providerStatus, setProviderStatus] = useState(null);

  const [form, setForm] = useState({
    centreName: '',
    timezone: 'Asia/Kolkata',
    absentAlertEnabled: true,
    lateAlertEnabled: true,
    presentAlertEnabled: false,
    emailEnabled: true,
    whatsappEnabled: false,
    emailFallbackEnabled: true,
    notificationMode: 'mock',
    whatsappProvider: 'mock',
  });

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [settingsRes, statusRes] = await Promise.all([
        settingsApi.get(),
        notificationsApi.getProviderStatus(),
      ]);
      const s = settingsRes.data?.data?.settings;
      if (s) {
        setForm({
          centreName: s.centreName || '',
          timezone: s.timezone || 'Asia/Kolkata',
          absentAlertEnabled: s.absentAlertEnabled !== false,
          lateAlertEnabled: s.lateAlertEnabled !== false,
          presentAlertEnabled: s.presentAlertEnabled === true,
          emailEnabled: s.emailEnabled !== false,
          whatsappEnabled: s.whatsappEnabled !== false,
          emailFallbackEnabled: s.emailFallbackEnabled !== false,
          notificationMode: s.notificationMode || 'mock',
          whatsappProvider: s.whatsappProvider || 'mock',
        });
      }
      setProviderStatus(statusRes.data?.data || null);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      // Save centre preferences & alert toggles only (keep server notificationMode/providers safe)
      await settingsApi.updateCentre({
        centreName: form.centreName.trim(),
        timezone: form.timezone,
        absentAlertEnabled: form.absentAlertEnabled,
        lateAlertEnabled: form.lateAlertEnabled,
        presentAlertEnabled: form.presentAlertEnabled,
        emailEnabled: form.emailEnabled,
        whatsappEnabled: form.whatsappEnabled,
        emailFallbackEnabled: form.emailFallbackEnabled,
      });
      toast.success('Settings saved successfully');
      loadSettings();
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Settings"
        subtitle="Configure tuition centre information, timezone, and parent notification preferences."
      />

      {error ? (
        <ErrorState message={error} onRetry={loadSettings} />
      ) : loading ? (
        <CardSkeleton count={3} />
      ) : (
        <form onSubmit={handleSave} className="mx-auto max-w-4xl space-y-6">
          {/* Centre Information */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center gap-2.5">
              <Building2 className="h-5 w-5 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">Centre Information</h2>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Centre Name
                </label>
                <input
                  required
                  minLength={2}
                  value={form.centreName}
                  onChange={(e) => setForm({ ...form, centreName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Timezone</label>
                <select
                  value={form.timezone}
                  onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                >
                  {TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Alert Settings */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
            <div className="mb-2 flex items-center gap-2.5">
              <Bell className="h-5 w-5 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">Attendance &amp; Late Alerts</h2>
            </div>
            <div className="divide-y divide-slate-100">
              <ToggleRow
                label="Absence alerts"
                description="Automatically notify parents when a student is marked Absent."
                checked={form.absentAlertEnabled}
                onChange={(v) => setForm({ ...form, absentAlertEnabled: v })}
              />
              <ToggleRow
                label="Late arrival alerts"
                description="Notify parents with exact arrival time and late minutes when a student arrives late."
                checked={form.lateAlertEnabled}
                onChange={(v) => setForm({ ...form, lateAlertEnabled: v })}
              />
              <ToggleRow
                label="Present confirmations"
                description="Off by default to avoid unnecessary notification emails."
                checked={form.presentAlertEnabled}
                onChange={(v) => setForm({ ...form, presentAlertEnabled: v })}
              />
            </div>
          </div>

          {/* Channels */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
            <div className="mb-2 flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">Notification Channels</h2>
            </div>
            <div className="divide-y divide-slate-100">
              <ToggleRow
                label="Email notifications"
                description="Deliver parent alerts via the configured Gmail SMTP server."
                checked={form.emailEnabled}
                onChange={(v) => setForm({ ...form, emailEnabled: v })}
              />
              <ToggleRow
                label="WhatsApp notifications (optional)"
                description="Used only when WhatsApp Cloud API credentials are configured on the server."
                checked={form.whatsappEnabled}
                onChange={(v) => setForm({ ...form, whatsappEnabled: v })}
              />
              <ToggleRow
                label="Automatic email fallback"
                description="If a WhatsApp alert fails, automatically fall back to email."
                checked={form.emailFallbackEnabled}
                onChange={(v) => setForm({ ...form, emailFallbackEnabled: v })}
              />
            </div>
          </div>

          {/* Read-only server runtime status */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-6">
            <div className="mb-3 flex items-center gap-2">
              <Lock className="h-4.5 w-4.5 text-slate-500" />
              <h2 className="text-sm font-bold text-slate-800">
                Server Provider Status (Read-Only)
              </h2>
            </div>
            <p className="mb-4 text-xs text-slate-500">
              SMTP credentials, email sender configuration, and live/mock mode switching are
              controlled strictly in server environment configuration for security.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-sm">
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <p className="text-xs text-slate-500">Mode</p>
                <div className="mt-1">
                  <StatusBadge status={form.notificationMode} />
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <p className="text-xs text-slate-500">Email Provider</p>
                <div className="mt-1 flex items-center gap-2">
                  <Badge variant="indigo">SMTP</Badge>
                  {providerStatus?.email?.configured && (
                    <span className="text-xs text-emerald-700 font-medium">Ready</span>
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <p className="text-xs text-slate-500">WhatsApp (Optional)</p>
                <div className="mt-1">
                  <Badge variant={providerStatus?.whatsapp?.configured ? 'emerald' : 'slate'}>
                    {providerStatus?.whatsapp?.configured ? 'Configured' : 'Disabled'}
                  </Badge>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Settings
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
