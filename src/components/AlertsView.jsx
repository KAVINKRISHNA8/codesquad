import React, { useState, useEffect } from 'react';
import {
  Bell,
  BellRing,
  Volume2,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Save,
  Send,
  Webhook,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { formatRelativeTime } from '../lib/notifications.js';
import { hasRole } from '../lib/roles.js';

const TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Asia/Singapore',
  'Asia/Dubai',
];

export default function AlertsView({
  state,
  currentUser,
  notificationPermission,
  onEnableNotifications,
  onTestAlert,
  onSaveSettings,
  onToggleMemberAlert,
  onTriggerAlert,
  onClearAlerts,
  onOpenAuth,
}) {
  const { settings, members, alerts, deadline } = state;
  const isAdmin = hasRole(currentUser?.role, 'admin');
  const isOfficer = hasRole(currentUser?.role, 'officer');

  const [form, setForm] = useState({
    squadName: settings.squadName || 'CodeSquad',
    dailyGoal: settings.dailyGoal || 2,
    deadlineTime: settings.deadlineTime || '22:00',
    warningMinutesBefore: settings.warningMinutesBefore || 180,
    timezone: settings.timezone || 'Asia/Kolkata',
    autoSyncMinutes: settings.autoSyncMinutes || 30,
    browserAlertsEnabled: settings.browserAlertsEnabled !== false,
    soundAlertsEnabled: settings.soundAlertsEnabled !== false,
    webhookUrl: settings.webhookUrl || '',
    webhookEnabled: Boolean(settings.webhookEnabled),
  });
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [customMessage, setCustomMessage] = useState('');
  const [targetMemberId, setTargetMemberId] = useState('');

  useEffect(() => {
    setForm({
      squadName: settings.squadName || 'CodeSquad',
      dailyGoal: settings.dailyGoal || 2,
      deadlineTime: settings.deadlineTime || '22:00',
      warningMinutesBefore: settings.warningMinutesBefore || 180,
      timezone: settings.timezone || 'Asia/Kolkata',
      autoSyncMinutes: settings.autoSyncMinutes || 30,
      browserAlertsEnabled: settings.browserAlertsEnabled !== false,
      soundAlertsEnabled: settings.soundAlertsEnabled !== false,
      webhookUrl: settings.webhookUrl || '',
      webhookEnabled: Boolean(settings.webhookEnabled),
    });
  }, [settings]);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings(form);
      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 2000);
    } finally {
      setSaving(false);
    }
  }

  async function handleSendNudge(e) {
    e.preventDefault();
    await onTriggerAlert({
      memberId: targetMemberId || null,
      message: customMessage.trim(),
    });
    setCustomMessage('');
  }

  return (
    <div className="space-y-6">
      {/* Browser Notifications Status Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                notificationPermission === 'granted'
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-amber-500/15 text-amber-400'
              }`}
            >
              {notificationPermission === 'granted' ? (
                <ShieldCheck className="h-5 w-5" />
              ) : (
                <Bell className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Website Browser Alerts</h2>
              <p className="text-xs text-slate-400">
                {notificationPermission === 'granted'
                  ? 'Browser notifications are enabled! You will get pop-up alerts and an optional chime whenever someone is behind before the deadline.'
                  : notificationPermission === 'denied'
                  ? 'Notifications are blocked in your browser settings. You can still see live alert banners and hear the chime on this site.'
                  : 'Enable browser notifications so this website alerts your squad automatically when someone hasn’t coded today.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && (
              <button
                onClick={onEnableNotifications}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
              >
                <BellRing className="h-3.5 w-3.5" />
                Enable Alerts
              </button>
            )}
            <button
              onClick={onTestAlert}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition"
            >
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
              Test Sound & Popup
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Schedule & Goal Settings */}
        <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-emerald-400" />
            <h3 className="text-base font-semibold text-white">Alert Schedule & Daily Goal</h3>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Squad Name</label>
              <input
                type="text"
                value={form.squadName}
                onChange={(e) => setForm({ ...form, squadName: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Daily Goal (problems/day)</label>
              <input
                type="number"
                min="1"
                max="20"
                value={form.dailyGoal}
                onChange={(e) => setForm({ ...form, dailyGoal: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Daily Deadline Time</label>
              <input
                type="time"
                value={form.deadlineTime}
                onChange={(e) => setForm({ ...form, deadlineTime: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white focus:border-emerald-500 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">Current time there: {deadline.localTimeText}</p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Alert Lead Time</label>
              <select
                value={form.warningMinutesBefore}
                onChange={(e) => setForm({ ...form, warningMinutesBefore: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value={30}>30 minutes before</option>
                <option value={60}>1 hour before</option>
                <option value={120}>2 hours before</option>
                <option value={180}>3 hours before</option>
                <option value={360}>6 hours before</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Timezone</label>
              <select
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                {TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Auto-Sync Interval (min)</label>
              <input
                type="number"
                min="5"
                max="240"
                value={form.autoSyncMinutes}
                onChange={(e) => setForm({ ...form, autoSyncMinutes: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
              <span className="text-xs font-medium text-slate-200">Popup browser alerts on this site</span>
              <input
                type="checkbox"
                checked={form.browserAlertsEnabled}
                onChange={(e) => setForm({ ...form, browserAlertsEnabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
              <span className="text-xs font-medium text-slate-200">Play gentle sound chime on alert</span>
              <input
                type="checkbox"
                checked={form.soundAlertsEnabled}
                onChange={(e) => setForm({ ...form, soundAlertsEnabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>
          </div>

          {/* Optional Webhook (Collapsed-feeling subtle box) */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3 space-y-2">
            <label className="flex cursor-pointer items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Webhook className="h-3.5 w-3.5 text-indigo-400" />
                Optional Webhook (Discord / Slack)
              </span>
              <input
                type="checkbox"
                checked={form.webhookEnabled}
                onChange={(e) => setForm({ ...form, webhookEnabled: e.target.checked })}
                className="h-4 w-4 accent-indigo-500"
              />
            </label>
            {form.webhookEnabled && (
              <input
                type="url"
                value={form.webhookUrl}
                onChange={(e) => setForm({ ...form, webhookUrl: e.target.value })}
                placeholder="https://discord.com/api/webhooks/..."
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-mono text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            )}
          </div>

          <button
            type="submit"
            disabled={saving || !isOfficer}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : savedFlag ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            {!isOfficer ? 'Officer or Admin Role Required to Save' : savedFlag ? 'Settings Saved!' : 'Save Alert Rules'}
          </button>
          {!isOfficer && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="w-full text-center text-[11px] font-medium text-purple-300 hover:text-purple-200 underline underline-offset-2"
            >
              Sign in as Officer or Admin to edit settings
            </button>
          )}
        </form>

        {/* Send Manual Alert + Per-Friend Rules */}
        <div className="space-y-5">
          <form onSubmit={handleSendNudge} className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
            <div className="flex items-center gap-2">
              <Send className="h-4 w-4 text-amber-400" />
              <h3 className="text-base font-semibold text-white">Send Instant Reminder</h3>
            </div>
            <p className="text-xs text-slate-400">
              Posts an alert directly onto the shared dashboard and logs it in Alert History.
            </p>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Recipient</label>
              <select
                value={targetMemberId}
                onChange={(e) => setTargetMemberId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                <option value="">All members behind today</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.computed.todayTotal}/{m.computed.goal} today)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Message (optional)</label>
              <textarea
                rows={2}
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                placeholder="Bro don't break the streak — solve 1 Easy right now!"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!isOfficer}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition"
            >
              <BellRing className="h-3.5 w-3.5" />
              {isOfficer ? 'Trigger Alert Now' : 'Officer / Admin Required'}
            </button>
          </form>

          {/* Per-Member Toggle */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
            <h3 className="mb-3 text-sm font-semibold text-white">Member Alert Rules</h3>
            {members.length === 0 ? (
              <p className="text-xs text-slate-500">Add friends to configure individual alert toggles.</p>
            ) : (
              <div className="space-y-2">
                {members.map((m) => (
                  <label
                    key={m.id}
                    className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: m.color || '#10b981' }}
                      />
                      <div>
                        <p className="text-xs font-semibold text-slate-200">{m.name}</p>
                        <p className="text-[11px] text-slate-500">
                          Daily target: {m.computed.goal} · {m.computed.status.toUpperCase()}
                        </p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={m.alertsEnabled !== false}
                      disabled={!isOfficer}
                      onChange={(e) => onToggleMemberAlert(m.id, e.target.checked)}
                      className="h-4 w-4 accent-emerald-500 disabled:opacity-50"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Alert History Log */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">Alert History</h3>
            <p className="text-xs text-slate-400">Recent reminders, streak warnings, and completed goals</p>
          </div>
          {alerts.length > 0 && isAdmin && (
            <button
              onClick={onClearAlerts}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-400 hover:border-rose-500/50 hover:text-rose-300 transition"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </button>
          )}
        </div>

        {alerts.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">No alerts triggered yet.</p>
        ) : (
          <div className="space-y-2.5">
            {alerts.map((a) => {
              const isGood = a.type === 'safe';
              const isMissed = a.type === 'missed';
              return (
                <div
                  key={a.id}
                  className={`flex items-start justify-between gap-3 rounded-xl border p-3 ${
                    isGood
                      ? 'border-emerald-500/25 bg-emerald-500/5'
                      : isMissed
                      ? 'border-rose-500/35 bg-rose-500/10'
                      : 'border-amber-500/25 bg-amber-500/5'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {isGood ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <AlertTriangle
                        className={`mt-0.5 h-4 w-4 shrink-0 ${isMissed ? 'text-rose-400' : 'text-amber-400'}`}
                      />
                    )}
                    <div>
                      <p className="text-xs font-semibold text-white">{a.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-300">{a.message}</p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="block font-mono text-[10px] text-slate-400">
                      {formatRelativeTime(a.createdAt)}
                    </span>
                    <span className="text-[10px] uppercase text-slate-500">{a.source}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
