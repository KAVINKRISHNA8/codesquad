import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import {
  LayoutDashboard,
  BarChart3,
  Bell,
  ShieldCheck,
  RefreshCw,
  Terminal,
  Sparkles,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Info,
  X,
  LogIn,
  LogOut,
  Layers,
  ClipboardCheck,
  Map as MapIcon,
  User as UserIcon,
  Sun,
  Moon,
} from 'lucide-react';
import { api, setAuthToken } from './lib/api.js';
import { ROLE_META, hasRole } from './lib/roles.js';
import {
  getNotificationPermission,
  requestNotificationPermission,
  showBrowserNotification,
} from './lib/notifications.js';
import DashboardView from './components/DashboardView.jsx';
const BatchesView = lazy(() => import('./components/BatchesView.jsx'));
const AnalyticsView = lazy(() => import('./components/AnalyticsView.jsx'));
const AlertsView = lazy(() => import('./components/AlertsView.jsx'));
const RolesView = lazy(() => import('./components/RolesView.jsx'));
const OfficerTaskSpace = lazy(() => import('./components/OfficerTaskSpace.jsx'));
const RoadmapView = lazy(() => import('./components/RoadmapView.jsx'));
const UserProfileView = lazy(() => import('./components/UserProfileView.jsx'));
import MemberModal from './components/MemberModal.jsx';
import LogSolveModal from './components/LogSolveModal.jsx';
import AuthModal from './components/AuthModal.jsx';
import InviteJoinModal from './components/InviteJoinModal.jsx';
import LinkLeetCodeModal from './components/LinkLeetCodeModal.jsx';
import MemberDetailsModal from './components/MemberDetailsModal.jsx';

export default function App() {
  const [state, setState] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('dashboard');
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('codesquad_theme') || 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('codesquad_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]); // 'dashboard' | 'analytics' | 'alerts' | 'roles'
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncingIds, setSyncingIds] = useState(new Set());
  const [tickOffsetSec, setTickOffsetSec] = useState(0);
  const [notificationPermission, setNotificationPermission] = useState(getNotificationPermission());
  const [toast, setToast] = useState(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [logMember, setLogMember] = useState(null);
  const [activeInvite, setActiveInvite] = useState(null);
  const [inviteError, setInviteError] = useState('');
  const [linkLeetModalOpen, setLinkLeetModalOpen] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState(null);

  const lastSeenAlertIdRef = useRef(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type });
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const applyNewState = useCallback(
    (nextState, { checkAlerts = false } = {}) => {
      setState(nextState);
      setTickOffsetSec(0);
      setError('');

      const newestAlert = nextState?.alerts?.[0];
      if (checkAlerts && newestAlert && lastSeenAlertIdRef.current && newestAlert.id !== lastSeenAlertIdRef.current) {
        if (nextState.settings?.browserAlertsEnabled !== false && newestAlert.source !== 'demo') {
          showBrowserNotification(newestAlert.title, newestAlert.message, {
            playSound: nextState.settings?.soundAlertsEnabled !== false,
          });
          showToast(newestAlert.title, newestAlert.type === 'safe' ? 'success' : 'warning');
        }
      }
      if (newestAlert) {
        lastSeenAlertIdRef.current = newestAlert.id;
      }
    },
    [showToast]
  );

  // Initial load + restore session + periodic refresh every 30s
  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const [data, me] = await Promise.all([api.getState(), api.me().catch(() => ({ user: null }))]);
        if (mounted) {
          applyNewState(data, { checkAlerts: false });
          setCurrentUser(me?.user || null);
          setLoading(false);

          // Automatically fetch live LeetCode / GFG status in background right on load
          if (data?.members?.some((m) => !m.isDemo && (m.leetcodeUsername || m.gfgUsername))) {
            setSyncingAll(true);
            api
              .syncAll({ auto: true })
              .then((res) => {
                if (mounted && res?.state) applyNewState(res.state, { checkAlerts: true });
              })
              .catch(() => {})
              .finally(() => {
                if (mounted) setSyncingAll(false);
              });
          }
        }
      } catch (err) {
        if (mounted) {
          setError(err.message || 'Unable to connect to CodeSquad server');
          setLoading(false);
        }
      }
    }
    load();

    const pollId = setInterval(async () => {
      try {
        const data = await api.getState();
        if (mounted) applyNewState(data, { checkAlerts: true });
      } catch {
        // silent background poll error
      }
    }, 30000);

    // Automatically re-fetch live LeetCode & GFG status every 2 minutes (server-throttled)
    const autoSyncId = setInterval(async () => {
      try {
        const res = await api.syncAll({ auto: true });
        if (mounted && !res.skipped && res.state) {
          applyNewState(res.state, { checkAlerts: true });
        }
      } catch {
        // silent auto-sync error
      }
    }, 2 * 60 * 1000);

    // Check URL for shareable ?invite=CODE
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('invite');
    if (inviteCode) {
      api
        .previewInvite(inviteCode)
        .then((res) => {
          if (mounted) {
            setActiveInvite(res);
            setInviteError('');
          }
        })
        .catch((err) => {
          if (mounted) {
            setActiveInvite(null);
            setInviteError(err.message || 'This invite link is invalid or expired.');
          }
        });
    }

    return () => {
      mounted = false;
      clearInterval(pollId);
      clearInterval(autoSyncId);
    };
  }, [applyNewState]);

  function clearInviteParam() {
    setActiveInvite(null);
    setInviteError('');
    const url = new URL(window.location.href);
    if (url.searchParams.has('invite')) {
      url.searchParams.delete('invite');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  }

  async function handleAcceptInvite(code, payload) {
    const res = await api.acceptInvite(code, payload);
    setAuthToken(res.token);
    setCurrentUser(res.user);
    applyNewState(res.state);
    showToast(`Welcome ${res.user.displayName}! You joined via invite link.`, 'success');
    clearInviteParam();
  }

  // 1-second live countdown ticker
  useEffect(() => {
    const id = setInterval(() => {
      setTickOffsetSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  async function handleLogin(credentials) {
    const res = await api.login(credentials);
    setAuthToken(res.token);
    setCurrentUser(res.user);
    showToast(`Signed in as ${res.user.displayName} (${res.user.role.toUpperCase()})`, 'success');
  }

  async function handleRegister(payload) {
    const res = await api.register(payload);
    setAuthToken(res.token);
    setCurrentUser(res.user);
    applyNewState(res.state);
    showToast(`Welcome ${res.user.displayName}! LeetCode linked & synced live.`, 'success');
  }

  async function handleLinkMyLeetCode(payload) {
    const res = await api.linkMyLeetCode(payload);
    if (res.user) setCurrentUser(res.user);
    applyNewState(res.state, { checkAlerts: true });
    showToast(`Linked LeetCode @${res.state.members.find((m) => m.id === res.memberId)?.leetcodeUsername || ''} & synced live!`, 'success');
  }

  async function handleSetupAdmin(payload) {
    const res = await api.setupAdmin(payload);
    setAuthToken(res.token);
    setCurrentUser(res.user);
    applyNewState(res.state);
    showToast(`Admin account "${res.user.username}" created! You have full access.`, 'success');
  }

  function handleLogout() {
    setAuthToken('');
    setCurrentUser(null);
    showToast('Signed out (now viewing as Guest)', 'info');
  }

  async function handleSyncAll() {
    setSyncingAll(true);
    try {
      const res = await api.syncAll();
      applyNewState(res.state, { checkAlerts: true });
      const liveOk = (res.results || []).filter((r) => r.leetcode?.ok || r.gfg?.ok).length;
      showToast(`Synced ${res.results?.length || 0} member(s) — ${liveOk} returned live data`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSyncingAll(false);
    }
  }

  async function handleSyncMember(id) {
    setSyncingIds((prev) => new Set(prev).add(id));
    try {
      const res = await api.syncMember(id);
      applyNewState(res.state, { checkAlerts: true });
      const parts = [];
      if (res.result?.leetcode) parts.push(res.result.leetcode.ok ? 'LC ✓' : 'LC failed');
      if (res.result?.gfg) parts.push(res.result.gfg.ok ? 'GFG ✓' : 'GFG unavailable');
      showToast(
        `${res.result?.name}: ${parts.join(' · ') || 'Done'}`,
        res.result?.leetcode?.ok || res.result?.gfg?.ok ? 'success' : 'warning'
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSyncingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }

  async function handleSaveMember(payload) {
    if (editingMember) {
      const res = await api.updateMember(editingMember.id, payload);
      applyNewState(res.state);
      const lcStatus = res.syncResult?.leetcode;
      const gfgStatus = res.syncResult?.gfg;
      if (lcStatus?.ok || gfgStatus?.ok) {
        showToast(`Updated ${payload.name} & synced live!`, 'success');
      } else if (lcStatus && !lcStatus.ok) {
        showToast(`Updated ${payload.name} — ${lcStatus.message}`, 'warning');
      } else {
        showToast(`Updated ${payload.name}`, 'success');
      }
    } else {
      const res = await api.addMember(payload);
      applyNewState(res.state);
      const lcOk = res.syncResult?.leetcode?.ok;
      const gfgOk = res.syncResult?.gfg?.ok;
      if (lcOk || gfgOk) {
        showToast(`Added ${payload.name} & synced live!`, 'success');
      } else {
        showToast(`Added ${payload.name} (live sync pending — use + Log if needed)`, 'warning');
      }
    }
  }

  async function handleDeleteMember(member) {
    if (!window.confirm(`Remove ${member.name} from the squad?`)) return;
    try {
      const res = await api.deleteMember(member.id);
      applyNewState(res.state);
      showToast(`Removed ${member.name}`, 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleLogSolve(payload) {
    try {
      const res = await api.logSolve(payload);
      applyNewState(res.state, { checkAlerts: true });
      showToast('Solve logged! Streak & progress updated.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleDeleteLog(id) {
    try {
      const res = await api.deleteLog(id);
      applyNewState(res.state);
      showToast('Removed manual log', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleNudge(member) {
    try {
      const res = await api.triggerAlert({ memberId: member?.id || null });
      applyNewState(res.state, { checkAlerts: false });
      if (state?.settings?.browserAlertsEnabled !== false) {
        showBrowserNotification(res.alert.title, res.alert.message, {
          playSound: state?.settings?.soundAlertsEnabled !== false,
        });
      }
      showToast(res.alert.title, 'warning');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleTriggerAlert(payload) {
    try {
      const res = await api.triggerAlert(payload);
      applyNewState(res.state, { checkAlerts: false });
      if (state?.settings?.browserAlertsEnabled !== false) {
        showBrowserNotification(res.alert.title, res.alert.message, {
          playSound: state?.settings?.soundAlertsEnabled !== false,
        });
      }
      showToast(res.alert.title, 'warning');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleSaveSettings(payload) {
    try {
      const res = await api.updateSettings(payload);
      applyNewState(res.state);
      showToast('Alert schedule saved', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleToggleMemberAlert(id, enabled) {
    try {
      const res = await api.updateMember(id, { alertsEnabled: enabled });
      applyNewState(res.state);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleClearAlerts() {
    try {
      const res = await api.clearAlerts();
      applyNewState(res.state);
      showToast('Alert history cleared', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleEnableNotifications() {
    const perm = await requestNotificationPermission();
    setNotificationPermission(perm);
    if (perm === 'granted') {
      showBrowserNotification(
        'CodeSquad Alerts Enabled!',
        'You will be notified here when any friend is behind on their daily goal.',
        { playSound: true }
      );
      showToast('Browser notifications enabled!', 'success');
    } else if (perm === 'denied') {
      showToast('Notifications blocked by browser. In-page alerts & chimes still work.', 'warning');
    }
  }

  function handleTestAlert() {
    const behind = state?.members?.filter((m) => m.computed.status !== 'safe') || [];
    const msg = behind.length
      ? `${behind.map((m) => m.name).join(', ')} still need to finish today's problems!`
      : 'Everyone hit today’s goal — alert system is working great!';
    const shown = showBrowserNotification('CodeSquad Alert Test', msg, { playSound: true });
    showToast(
      shown ? 'Test browser notification & chime sent!' : 'Chime played! Enable browser notifications for system popups.',
      'info'
    );
  }

  async function handleClearDemo() {
    if (!window.confirm('Remove the sample demo profiles so you can add your real squad?')) return;
    try {
      const res = await api.clearDemo();
      applyNewState(res.state);
      showToast('Demo data cleared — add your friends now!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleRestoreDemo() {
    try {
      const res = await api.restoreDemo();
      applyNewState(res.state);
      showToast('Sample demo profiles restored', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        <div className="flex items-center gap-3 text-sm">
          <RefreshCw className="h-5 w-5 animate-spin text-emerald-400" />
          Loading squad progress...
        </div>
      </div>
    );
  }

  if (error || !state) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6">
        <div className="max-w-md rounded-2xl border border-rose-500/40 bg-slate-900 p-6 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-rose-400" />
          <h1 className="mt-3 text-lg font-bold text-white">Couldn't load CodeSquad</h1>
          <p className="mt-1 text-xs text-slate-400">{error || 'Backend server is not responding.'}</p>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const riskBadgeCount = state.members.filter((m) => m.computed.status === 'risk' || m.computed.status === 'missed').length;
  const isOfficer = hasRole(currentUser?.role, 'officer');
  const isAdmin = hasRole(currentUser?.role, 'admin');
  const myLinkedMember = currentUser?.memberId
    ? state.members.find((m) => m.id === currentUser.memberId) || null
    : null;
  const needsLeetCodeLink = Boolean(currentUser && (!myLinkedMember || !myLinkedMember.leetcodeUsername));
  const userRoleMeta = currentUser ? ROLE_META[currentUser.role] : null;
  const UserRoleIcon = userRoleMeta?.icon || LogIn;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-3">
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-slate-950 shadow-lg shadow-emerald-500/20">
              <Terminal className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold leading-tight text-white sm:text-base">
                {state.settings.squadName || 'CodeSquad'}
              </h1>
              <p className="hidden sm:block text-[11px] leading-tight text-slate-400">Coding Progress &amp; Cohort Tracker</p>
            </div>
          </div>

          <nav className="order-3 flex w-full items-center justify-between gap-1 overflow-x-auto rounded-xl border border-slate-800/90 bg-slate-900/80 p-1 md:order-none md:w-auto md:justify-start">
            {[
              { id: 'dashboard', label: 'Squad', icon: LayoutDashboard },
              { id: 'batches', label: 'Batches', icon: Layers },
              { id: 'roadmap', label: 'Roadmap', icon: MapIcon },
              { id: 'analytics', label: 'Progress', icon: BarChart3 },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`relative flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 sm:px-3 text-xs font-medium whitespace-nowrap transition ${
                    active ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-emerald-400' : ''}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="inline-flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800 hover:text-white transition"
              title={theme === 'dark' ? 'Switch to Bright Mode' : 'Switch to Dark Mode'}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-400" />}
            </button>

            <button
              onClick={() => setTab('alerts')}
              className={`relative inline-flex items-center justify-center rounded-xl border p-2 text-xs transition ${
                tab === 'alerts'
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                  : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
              title="Alerts & Settings"
            >
              <Bell className="h-4 w-4" />
              {riskBadgeCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white">
                  {riskBadgeCount}
                </span>
              )}
            </button>

            <button
              onClick={handleSyncAll}
              disabled={syncingAll}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60 transition"
              title="Sync All"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-emerald-400 ${syncingAll ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">{syncingAll ? 'Syncing...' : 'Sync'}</span>
            </button>

            {currentUser ? (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setTab('roles')}
                  className={`relative inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    tab === 'roles' ? 'ring-1 ring-emerald-400/50 ' : ''
                  }${userRoleMeta.pillClasses}`}
                  title={`Profile & Roles (@${currentUser.username})`}
                >
                  <UserRoleIcon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{currentUser.displayName || userRoleMeta.label}</span>
                  {(state.authMeta?.pendingOfficerCount || 0) > 0 && (
                    <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white">
                      {state.authMeta.pendingOfficerCount}
                    </span>
                  )}
                </button>
                <button
                  onClick={handleLogout}
                  className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition"
                  title="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                {!state.authMeta?.needsAdminSetup && (
                  <button
                    onClick={() => {
                      setAuthModalMode('register');
                      setAuthModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
                  >
                    <span>Join</span>
                  </button>
                )}
                <button
                  onClick={() => {
                    setAuthModalMode('login');
                    setAuthModalOpen(true);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    state.authMeta?.needsAdminSetup
                      ? 'bg-purple-400 text-slate-950 hover:bg-purple-300'
                      : 'border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>{state.authMeta?.needsAdminSetup ? 'Set Up Admin' : 'Sign In'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
        {/* Prompt signed-in users without a linked LeetCode account (Squad & Profile tabs only) */}
        {needsLeetCodeLink && (tab === 'dashboard' || tab === 'roles') && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/45 bg-amber-500/10 px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5 text-amber-100">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                <strong>Link your LeetCode account</strong> so your daily progress and assigned 2-problem tasks update automatically!
              </span>
            </div>
            <button
              onClick={() => setLinkLeetModalOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-amber-300 transition"
            >
              Link LeetCode Now
            </button>
          </div>
        )}

        {/* Global Admin Pending Officer Approval Banner */}
        {isAdmin && (state.authMeta?.pendingOfficerCount || 0) > 0 && tab !== 'roles' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/55 bg-amber-500/15 px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5 text-amber-100">
              <ShieldCheck className="h-4 w-4 shrink-0 text-amber-300" />
              <span>
                <strong>
                  {state.authMeta.pendingOfficerCount} Officer{' '}
                  {state.authMeta.pendingOfficerCount === 1 ? 'approval' : 'approvals'}
                </strong>{' '}
                waiting for your review on the Admin panel.
              </span>
            </div>
            <button
              onClick={() => setTab('roles')}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-amber-300 transition"
            >
              Review &amp; Approve
            </button>
          </div>
        )}

        {/* Demo Data Notice */}
        {state.summary.hasDemoData && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-500/35 bg-indigo-500/10 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-indigo-200">
              <Sparkles className="h-4 w-4 shrink-0 text-indigo-400" />
              <span>
                Showing <strong>sample demo friends</strong> with example <strong>Admin / Officer / User</strong> roles.
                {isAdmin
                  ? ' Clear them whenever you’re ready to add your real squad!'
                  : ' Sign in as Admin to clear demo data and manage roles.'}
              </span>
            </div>
            {isAdmin && (
              <button
                onClick={handleClearDemo}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-2.5 py-1 text-[11px] font-semibold text-indigo-100 hover:bg-indigo-500/30 transition"
              >
                <Trash2 className="h-3 w-3" />
                Clear Demo Data
              </button>
            )}
          </div>
        )}

        {!state.summary.hasDemoData && state.members.length === 0 && isAdmin && (
          <div className="flex justify-end">
            <button
              onClick={handleRestoreDemo}
              className="text-xs text-slate-400 hover:text-emerald-300 underline underline-offset-4"
            >
              Load sample demo data to preview
            </button>
          </div>
        )}

        {/* Active View */}
        {tab === 'dashboard' && (
          <DashboardView
            state={state}
            currentUser={currentUser}
            tickOffsetSec={tickOffsetSec}
            syncingIds={syncingIds}
            onSyncMember={handleSyncMember}
            onNudge={handleNudge}
            onOpenLog={(m) => setLogMember(m)}
            onEditMember={(m) => {
              setEditingMember(m);
              setMemberModalOpen(true);
            }}
            onDeleteMember={handleDeleteMember}
            onSelectMember={(m) => setSelectedMemberId(m.id)}
            onOpenAdd={() => {
              setEditingMember(null);
              setMemberModalOpen(true);
            }}
            onTestBrowserAlert={handleTestAlert}
            onStateChanged={(nextState) => applyNewState(nextState)}
            showToast={showToast}
          />
        )}

        <Suspense
          fallback={
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-xs text-slate-400">
              Loading view...
            </div>
          }
        >
        {tab === 'batches' && (
          <BatchesView
            state={state}
            currentUser={currentUser}
            onStateChanged={(nextState) => applyNewState(nextState)}
            onSelectMember={(m) => setSelectedMemberId(m.id)}
            onOpenAuth={() => {
              setAuthModalMode('login');
              setAuthModalOpen(true);
            }}
            onTriggerAlert={handleTriggerAlert}
            showToast={showToast}
          />
        )}

        {tab === 'roadmap' && (
          <RoadmapView
            state={state}
            currentUser={currentUser}
            onStateChanged={(nextState) => applyNewState(nextState)}
            onUserUpdated={(userObj) => setCurrentUser(userObj)}
            onOpenAuth={() => setAuthModalOpen(true)}
            showToast={showToast}
          />
        )}

        {tab === 'officer_tasks' && isOfficer && (
          <OfficerTaskSpace
            state={state}
            onStateChanged={(nextState) => applyNewState(nextState)}
            onTriggerAlert={handleTriggerAlert}
            showToast={showToast}
          />
        )}

        {tab === 'analytics' && (
          <AnalyticsView state={state} currentUser={currentUser} onDeleteLog={handleDeleteLog} />
        )}

        {tab === 'alerts' && (
          <AlertsView
            state={state}
            currentUser={currentUser}
            notificationPermission={notificationPermission}
            onEnableNotifications={handleEnableNotifications}
            onTestAlert={handleTestAlert}
            onSaveSettings={handleSaveSettings}
            onToggleMemberAlert={handleToggleMemberAlert}
            onTriggerAlert={handleTriggerAlert}
            onClearAlerts={handleClearAlerts}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        )}

        {tab === 'roles' && (
          <div className="space-y-6">
            {currentUser && (
              <UserProfileView
                state={state}
                currentUser={currentUser}
                onSyncMember={handleSyncMember}
                onDeleteLog={handleDeleteLog}
                onOpenLinkLeetCode={() => setLinkLeetModalOpen(true)}
                onOpenAuth={() => setAuthModalOpen(true)}
              />
            )}
            <RolesView
              state={state}
              currentUser={currentUser}
              onOpenAuth={() => setAuthModalOpen(true)}
              onOpenLinkLeetCode={() => setLinkLeetModalOpen(true)}
              onLogout={handleLogout}
              onAccountsChanged={(nextState) => applyNewState(nextState)}
              onSessionCreated={(token, userObj) => {
                if (token) setAuthToken(token);
                if (userObj) setCurrentUser(userObj);
              }}
              showToast={showToast}
            />
          </div>
        )}
        </Suspense>
      </main>

      {/* Modals */}
      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        needsAdminSetup={Boolean(state.authMeta?.needsAdminSetup)}
        members={state.members}
        onLogin={handleLogin}
        onRegister={handleRegister}
        onSetupAdmin={handleSetupAdmin}
      />

      <MemberModal
        open={memberModalOpen}
        onClose={() => {
          setMemberModalOpen(false);
          setEditingMember(null);
        }}
        onSave={handleSaveMember}
        initialMember={editingMember}
        defaultGoal={state.settings.dailyGoal}
        canEditRole={isAdmin}
      />

      <LogSolveModal
        open={Boolean(logMember)}
        onClose={() => setLogMember(null)}
        member={logMember}
        onLog={handleLogSolve}
      />

      <InviteJoinModal
        invite={activeInvite}
        error={inviteError}
        onClose={clearInviteParam}
        onAccept={handleAcceptInvite}
      />

      <LinkLeetCodeModal
        open={linkLeetModalOpen}
        currentUser={currentUser}
        member={myLinkedMember}
        onClose={() => setLinkLeetModalOpen(false)}
        onLink={handleLinkMyLeetCode}
      />

      <MemberDetailsModal
        member={state.members.find((m) => m.id === selectedMemberId) || null}
        state={state}
        isSyncing={syncingIds.has(selectedMemberId)}
        onSyncMember={handleSyncMember}
        onClose={() => setSelectedMemberId(null)}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-2.5 rounded-xl border border-slate-700 bg-slate-900/95 px-4 py-3 text-xs font-medium text-white shadow-2xl backdrop-blur">
          {toast.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : toast.type === 'warning' || toast.type === 'error' ? (
            <AlertTriangle className={`h-4 w-4 shrink-0 ${toast.type === 'error' ? 'text-rose-400' : 'text-amber-400'}`} />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-sky-400" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button onClick={() => setToast(null)} className="text-slate-400 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
