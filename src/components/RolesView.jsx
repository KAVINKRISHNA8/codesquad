import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Shield,
  User,
  Check,
  Minus,
  Plus,
  Trash2,
  KeyRound,
  LogIn,
  LogOut,
  Loader2,
  Users,
  Mail,
  Send,
  Copy,
  CheckCircle2,
  XCircle,
  Clock,
  Ticket,
  Ban,
} from 'lucide-react';
import { ROLE_META, hasRole } from '../lib/roles.js';
import { api } from '../lib/api.js';
import { formatRelativeTime } from '../lib/notifications.js';

export default function RolesView({
  state,
  currentUser,
  onOpenAuth,
  onOpenLinkLeetCode,
  onLogout,
  onAccountsChanged,
  onSessionCreated,
  showToast,
}) {
  const { members, authMeta, permissionMatrix = [], settings } = state;
  const isAdmin = hasRole(currentUser?.role, 'admin');
  const isOfficer = currentUser?.role === 'officer';

  const [accounts, setAccounts] = useState([]);
  const [officerRequests, setOfficerRequests] = useState([]);
  const [credentials, setCredentials] = useState([]);
  const [loadingAdminData, setLoadingAdminData] = useState(false);

  // Admin: Issue Officer Credential form
  const [intendedFor, setIntendedFor] = useState('');
  const [customCode, setCustomCode] = useState('');
  const [credNote, setCredNote] = useState('');
  const [ttlDays, setTtlDays] = useState(7);
  const [issuingCred, setIssuingCred] = useState(false);
  const [latestRawCode, setLatestRawCode] = useState(null);

  // Friend / User: Redeem Officer Credential form
  const [redeemCode, setRedeemCode] = useState('');
  const [redeemUsername, setRedeemUsername] = useState('');
  const [redeemDisplayName, setRedeemDisplayName] = useState('');
  const [redeemPassword, setRedeemPassword] = useState('');
  const [redeemReason, setRedeemReason] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  // Admin: Create Friend Account
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('user');
  const [memberId, setMemberId] = useState('');
  const [creating, setCreating] = useState(false);

  // Admin: Approval email config + Company Problems credentials
  const [approvalEmail, setApprovalEmail] = useState(
    authMeta?.approvalEmail || settings?.adminApprovalEmail || 'kavinkrishna2007@gmail.com'
  );
  const [savingEmail, setSavingEmail] = useState(false);
  const [companyCreds, setCompanyCreds] = useState([]);
  const [compIntendedFor, setCompIntendedFor] = useState('');
  const [compCustomCode, setCompCustomCode] = useState('');
  const [issuingCompCred, setIssuingCompCred] = useState(false);
  const [latestCompRawCode, setLatestCompRawCode] = useState(null);

  useEffect(() => {
    setApprovalEmail(authMeta?.approvalEmail || settings?.adminApprovalEmail || 'kavinkrishna2007@gmail.com');
  }, [authMeta?.approvalEmail, settings?.adminApprovalEmail]);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingAdminData(true);
    try {
      const [accRes, reqRes, credRes, compRes] = await Promise.all([
        api.listAccounts(),
        api.listOfficerRequests(),
        api.listOfficerCredentials(),
        api.listCompanyCredentials(),
      ]);
      setAccounts(accRes.accounts || []);
      setOfficerRequests(reqRes.requests || []);
      setCredentials(credRes.credentials || []);
      setCompanyCreds(compRes.credentials || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoadingAdminData(false);
    }
  }, [isAdmin, showToast]);

  useEffect(() => {
    if (!isAdmin) {
      setAccounts([]);
      setOfficerRequests([]);
      setCredentials([]);
      return;
    }
    loadAdminData();
    const poll = setInterval(() => {
      loadAdminData();
    }, 15000);
    return () => clearInterval(poll);
  }, [isAdmin, currentUser?.id, loadAdminData]);

  async function handleIssueCredential(e) {
    e.preventDefault();
    setIssuingCred(true);
    try {
      const res = await api.issueOfficerCredential({
        intendedFor: intendedFor.trim(),
        customCode: customCode.trim(),
        note: credNote.trim(),
        ttlDays: Number(ttlDays) || 7,
      });
      setCredentials(res.credentials || []);
      setLatestRawCode({
        code: res.rawCode,
        intendedFor: res.credential?.intendedFor || 'Officer candidate',
      });
      onAccountsChanged(res.state);
      setIntendedFor('');
      setCustomCode('');
      setCredNote('');
      showToast('Officer credential issued! Copy and send it privately to your friend.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setIssuingCred(false);
    }
  }

  async function handleRevokeCredential(c) {
    const label = c.status === 'issued' ? 'Revoke' : 'Delete';
    if (!window.confirm(`${label} credential ${c.codeHint}?`)) return;
    try {
      const res = await api.revokeOfficerCredential(c.id);
      setCredentials(res.credentials || []);
      onAccountsChanged(res.state);
      showToast(`Credential ${c.status === 'issued' ? 'revoked' : 'removed'}`, 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleIssueCompanyCredential(e) {
    e.preventDefault();
    setIssuingCompCred(true);
    try {
      const res = await api.issueCompanyCredential({
        intendedFor: compIntendedFor.trim(),
        customCode: compCustomCode.trim(),
      });
      setCompanyCreds(res.credentials || []);
      setLatestCompRawCode({
        code: res.rawCode,
        intendedFor: res.credential?.intendedFor || 'User',
      });
      setCompIntendedFor('');
      setCompCustomCode('');
      showToast('Company Problems credential issued! Share it privately.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setIssuingCompCred(false);
    }
  }

  async function handleRevokeCompanyCredential(c) {
    try {
      const res = await api.revokeCompanyCredential(c.id);
      setCompanyCreds(res.credentials || []);
      showToast(c.status === 'issued' ? 'Company credential revoked' : 'Company credential removed', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleRedeemCredential(e) {
    e.preventDefault();
    setRedeeming(true);
    try {
      const res = await api.redeemOfficerCredential({
        credentialCode: redeemCode.trim(),
        username: redeemUsername.trim(),
        displayName: redeemDisplayName.trim() || redeemUsername.trim(),
        password: redeemPassword,
        reason: redeemReason.trim(),
      });
      if (res.token && onSessionCreated) {
        onSessionCreated(res.token, res.user);
      }
      onAccountsChanged(res.state);
      setRedeemCode('');
      setRedeemUsername('');
      setRedeemDisplayName('');
      setRedeemPassword('');
      setRedeemReason('');
      showToast(
        res.emailStatus?.sent
          ? `Credential verified! Email sent to Admin (${authMeta?.approvalEmail}) for final appointment.`
          : 'Credential accepted! Waiting for Admin email verification to appoint you as Officer.',
        res.emailStatus?.sent ? 'success' : 'warning'
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setRedeeming(false);
    }
  }

  async function handleCreateAccount(e) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await api.createAccount({
        username: username.trim(),
        displayName: displayName.trim() || username.trim(),
        password,
        role,
        memberId: memberId || null,
      });
      setAccounts(res.accounts || []);
      onAccountsChanged(res.state);
      await loadAdminData();
      setUsername('');
      setDisplayName('');
      setPassword('');
      setRole('user');
      setMemberId('');
      if (res.pendingRequest) {
        showToast(
          res.pendingRequest.emailStatus?.sent
            ? `Account created as User — verification email sent to ${approvalEmail}!`
            : `Account created as User — awaiting Admin verification below.`,
          'warning'
        );
      } else {
        showToast(`Created ${res.account.role.toUpperCase()} account "${res.account.username}"`, 'success');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setCreating(false);
    }
  }

  async function handleUpdateAccount(id, patch) {
    try {
      const res = await api.updateAccount(id, patch);
      setAccounts(res.accounts || []);
      onAccountsChanged(res.state);
      if (res.pendingRequest) {
        await loadAdminData();
        showToast(
          res.pendingRequest.emailStatus?.sent
            ? `Verification email sent to ${approvalEmail}!`
            : `Awaiting Admin verification below before Officer appointment.`,
          'warning'
        );
      } else {
        showToast('Updated account role/settings', 'success');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleResolveRequest(reqItem, decision) {
    try {
      const res = await api.resolveOfficerRequest(reqItem.id, decision);
      setAccounts(res.accounts || []);
      setOfficerRequests(res.requests || []);
      onAccountsChanged(res.state);
      await loadAdminData();
      showToast(
        decision === 'approve'
          ? `Verified & appointed ${reqItem.displayName} as Officer!`
          : `Rejected Officer appointment for ${reqItem.displayName}`,
        decision === 'approve' ? 'success' : 'info'
      );
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleSaveApprovalEmail(e) {
    e.preventDefault();
    setSavingEmail(true);
    try {
      const res = await api.updateSettings({ adminApprovalEmail: approvalEmail.trim() });
      onAccountsChanged(res.state);
      showToast(`Approval email updated to ${approvalEmail.trim()}`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingEmail(false);
    }
  }

  function copyText(value, label = 'Copied!') {
    navigator.clipboard?.writeText(value).then(
      () => showToast(label, 'success'),
      () => showToast('Could not copy automatically', 'error')
    );
  }

  async function handleResetPassword(acc) {
    const next = window.prompt(`Enter a new password for "${acc.username}" (min 4 characters):`);
    if (!next) return;
    await handleUpdateAccount(acc.id, { password: next });
  }

  async function handleDeleteAccount(acc) {
    if (!window.confirm(`Delete account "${acc.username}"?`)) return;
    try {
      const res = await api.deleteAccount(acc.id);
      setAccounts(res.accounts || []);
      onAccountsChanged(res.state);
      showToast(`Deleted account "${acc.username}"`, 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  const pendingRequests = officerRequests.filter((r) => r.status === 'pending');
  const activeMeta = currentUser ? ROLE_META[currentUser.role] : null;
  const ActiveIcon = activeMeta?.icon || KeyRound;

  return (
    <div className="space-y-6">
      {/* Current Session Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                activeMeta ? activeMeta.badgeClasses : 'border-slate-700 bg-slate-800 text-slate-400'
              }`}
            >
              <ActiveIcon className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-white">
                  {currentUser ? `${currentUser.displayName} (@${currentUser.username})` : 'Viewing as Guest'}
                </h2>
                {activeMeta && (
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${activeMeta.badgeClasses}`}>
                    {activeMeta.label}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                {currentUser
                  ? activeMeta.description
                  : 'Sign in with your account, or redeem an Admin-issued Officer credential below.'}
              </p>
              {currentUser && !isAdmin && (
                <p className="mt-1 text-[11px] text-purple-300">
                  Trying to assign Officers or manage accounts? Sign out and sign in as the sole Admin (<strong>@{authMeta?.soleAdminUsername || 'kavin'}</strong>).
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap shrink-0 gap-2">
            {currentUser && onOpenLinkLeetCode && (
              <button
                onClick={onOpenLinkLeetCode}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 transition"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {members.find((m) => m.id === currentUser.memberId)?.leetcodeUsername
                  ? `LC: ${members.find((m) => m.id === currentUser.memberId).leetcodeUsername}`
                  : 'Link LeetCode'}
              </button>
            )}
            {currentUser ? (
              <button
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            ) : (
              <button
                onClick={onOpenAuth}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Admin: Front-and-center Officer Approval Panel (always at top for Admin!) */}
      {isAdmin && (
        <div
          id="admin-officer-approvals"
          className={`rounded-2xl border p-5 space-y-4 ${
            pendingRequests.length > 0
              ? 'border-amber-400/60 bg-gradient-to-br from-amber-950/45 via-slate-900 to-slate-950 shadow-lg shadow-amber-500/10'
              : 'border-amber-500/30 bg-slate-900/75'
          }`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">
                  Admin Approval Center — Officers
                </h3>
                {pendingRequests.length > 0 ? (
                  <span className="rounded-full bg-amber-500 px-2.5 py-0.5 font-mono text-[11px] font-bold text-slate-950">
                    {pendingRequests.length} waiting
                  </span>
                ) : (
                  <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                    All caught up
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Approve or reject Officer requests right here on the Admin web page (auto-refreshes every 15s, plus mirrored via email).
              </p>
            </div>

            <form onSubmit={handleSaveApprovalEmail} className="flex items-center gap-2">
              <input
                type="email"
                value={approvalEmail}
                onChange={(e) => setApprovalEmail(e.target.value)}
                required
                className="w-52 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-white focus:border-amber-500 focus:outline-none"
                title="Admin approval email address"
              />
              <button
                type="submit"
                disabled={savingEmail}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
              >
                {savingEmail ? 'Saving...' : 'Save Mail'}
              </button>
            </form>
          </div>

          {!authMeta?.emailProviderConfigured && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-[11px] text-amber-200">
              All pending approvals always appear right here on your Admin web page. *(Optional: add <code className="font-mono text-amber-100">RESEND_API_KEY</code> on Netlify if you also want inbox emails sent to <strong>{approvalEmail}</strong>.)*
            </div>
          )}

          {officerRequests.length === 0 ? (
            <p className="py-3 text-center text-xs text-slate-500">
              No Officer approval requests waiting right now.
            </p>
          ) : (
            <div className="space-y-2.5">
              {officerRequests.slice(0, 12).map((r) => (
                <div
                  key={r.id}
                  className={`flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                    r.status === 'pending'
                      ? 'border-amber-400/55 bg-amber-500/10'
                      : 'border-slate-800 bg-slate-950/60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-white">{r.displayName}</span>
                      <span className="font-mono text-[11px] text-slate-400">@{r.username}</span>
                      {r.credentialHint && (
                        <code className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                          {r.credentialHint}
                        </code>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          r.status === 'pending'
                            ? 'bg-amber-500 text-slate-950'
                            : r.status === 'approved'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                    {r.reason && <p className="mt-1 text-xs text-slate-200">"{r.reason}"</p>}
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
                      <Clock className="h-3 w-3" />
                      {formatRelativeTime(r.createdAt)} · {r.resolvedVia ? `Resolved via ${r.resolvedVia}` : r.emailStatus?.message || 'Pending Admin review'}
                    </p>
                  </div>

                  {r.status === 'pending' && (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        onClick={() => handleResolveRequest(r, 'approve')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400 transition"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Approve Officer
                      </button>
                      <button
                        onClick={() => handleResolveRequest(r, 'deny')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 transition"
                      >
                        <XCircle className="h-4 w-4" />
                        Reject
                      </button>
                      <button
                        onClick={() => copyText(r.approveUrl, 'Approval link copied!')}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-2.5 py-2 text-[11px] text-slate-300 hover:bg-slate-800 transition"
                        title="Copy email approval link"
                      >
                        <Copy className="h-3 w-3" />
                        Link
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Friend / User: Redeem Admin-Issued Officer Credential */}
      {!isAdmin && !isOfficer && (
        <form
          onSubmit={handleRedeemCredential}
          className="rounded-2xl border border-sky-500/35 bg-sky-500/5 p-5 space-y-4"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <Ticket className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">Have an Officer Credential from Admin?</h3>
              <p className="mt-0.5 text-xs text-slate-300">
                Enter the one-time credential given by <strong>@{authMeta?.soleAdminUsername || 'kavin'}</strong>. Your request will be sent to the Admin's email for final verification before you are appointed as <strong>Officer</strong>.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-sky-300">Officer Credential Code</label>
              <input
                type="text"
                value={redeemCode}
                onChange={(e) => setRedeemCode(e.target.value.toUpperCase())}
                placeholder="e.g. OFF-8F3K-9M2Q"
                required
                className="w-full rounded-lg border border-sky-500/40 bg-slate-950 px-3 py-2 text-sm font-mono uppercase tracking-wider text-amber-300 placeholder:text-slate-600 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Note for Admin (optional)</label>
              <input
                type="text"
                value={redeemReason}
                onChange={(e) => setRedeemReason(e.target.value)}
                placeholder="e.g. Ready to help manage daily reminders"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
              />
            </div>
          </div>

          {!currentUser && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Choose Username</label>
                <input
                  type="text"
                  value={redeemUsername}
                  onChange={(e) => setRedeemUsername(e.target.value)}
                  placeholder="e.g. arjun"
                  required
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white focus:border-sky-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Your Name</label>
                <input
                  type="text"
                  value={redeemDisplayName}
                  onChange={(e) => setRedeemDisplayName(e.target.value)}
                  placeholder="e.g. Arjun Nair"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Set Password</label>
                <input
                  type="password"
                  value={redeemPassword}
                  onChange={(e) => setRedeemPassword(e.target.value)}
                  placeholder="min 4 chars"
                  required
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={redeeming}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition"
          >
            {redeeming ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Submit Credential for Admin Email Verification
          </button>
        </form>
      )}

      {/* Admin: Issue One-Time Officer Credentials */}
      {isAdmin && (
        <div className="rounded-2xl border border-amber-500/35 bg-slate-900/75 p-5 space-y-4">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-amber-400" />
              <h3 className="text-base font-semibold text-white">Company Problems Access Credentials (Admin Only)</h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Bulk Recruiting Company problems in the Roadmap tab are locked. Generate a one-time credential here for any user to unlock them.
            </p>
          </div>

          {latestCompRawCode && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/45 bg-emerald-500/10 p-3.5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                  Save &amp; Send Privately Now (Shown Once) — For {latestCompRawCode.intendedFor}
                </p>
                <p className="mt-1 font-mono text-lg font-bold tracking-widest text-white">{latestCompRawCode.code}</p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => copyText(latestCompRawCode.code, 'Company credential copied!')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Code
                </button>
                <button
                  onClick={() => setLatestCompRawCode(null)}
                  className="rounded-lg border border-slate-600 px-2.5 py-2 text-xs text-slate-300 hover:bg-slate-800 transition"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleIssueCompanyCredential} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={compIntendedFor}
              onChange={(e) => setCompIntendedFor(e.target.value)}
              placeholder="For Student / Friend (optional)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
            />
            <input
              type="text"
              value={compCustomCode}
              onChange={(e) => setCompCustomCode(e.target.value.toUpperCase())}
              placeholder="Custom Code (optional, auto: CSQ-COMP-...)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono uppercase text-white focus:border-amber-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={issuingCompCred}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition"
            >
              {issuingCompCred ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
              Generate Company Credential
            </button>
          </form>

          {companyCreds.length > 0 && (
            <div className="space-y-2">
              {companyCreds.slice(0, 10).map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="font-mono font-semibold text-amber-300">{c.codeHint}</code>
                    {c.intendedFor && <span className="text-slate-300">for {c.intendedFor}</span>}
                    {c.claimedByUsername && (
                      <span className="font-mono text-[10px] text-emerald-300">
                        unlocked @{c.claimedByUsername}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                        c.status === 'issued'
                          ? 'bg-sky-500/20 text-sky-300'
                          : c.status === 'used'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                  <button
                    onClick={() => handleRevokeCompanyCredential(c)}
                    className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 transition"
                    title={c.status === 'issued' ? 'Revoke' : 'Remove'}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {isAdmin && (
        <div className="rounded-2xl border border-sky-500/35 bg-slate-900/75 p-5 space-y-4">
          <div>
            <div className="flex items-center gap-2">
              <Ticket className="h-4 w-4 text-sky-400" />
              <h3 className="text-base font-semibold text-white">Issue Officer Credential (Admin Only)</h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Generate a one-time Officer credential and send it privately to your chosen friend. When they submit it, you get a verification email — only after you verify are they appointed as <strong>Officer</strong>.
            </p>
          </div>

          {latestRawCode && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/45 bg-emerald-500/10 p-3.5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                  Save &amp; Send Privately Now (Shown Once) — For {latestRawCode.intendedFor}
                </p>
                <p className="mt-1 font-mono text-lg font-bold tracking-widest text-white">{latestRawCode.code}</p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => copyText(latestRawCode.code, 'Officer credential copied!')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Code
                </button>
                <button
                  onClick={() => setLatestRawCode(null)}
                  className="rounded-lg border border-slate-600 px-2.5 py-2 text-xs text-slate-300 hover:bg-slate-800 transition"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleIssueCredential} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">For Friend (Name/Handle)</label>
              <input
                type="text"
                value={intendedFor}
                onChange={(e) => setIntendedFor(e.target.value)}
                placeholder="e.g. Arjun"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Custom Code (optional)</label>
              <input
                type="text"
                value={customCode}
                onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
                placeholder="Auto: OFF-XXXX-XXXX"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono uppercase text-white focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Expires In</label>
              <select
                value={ttlDays}
                onChange={(e) => setTtlDays(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
              >
                <option value={1}>1 day</option>
                <option value={3}>3 days</option>
                <option value={7}>7 days</option>
                <option value={30}>30 days</option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={issuingCred}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition"
              >
                {issuingCred ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Issue Credential
              </button>
            </div>
          </form>

          {credentials.length > 0 && (
            <div className="space-y-2 pt-1">
              {credentials.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="font-mono text-amber-300">{c.codeHint}</code>
                    {c.intendedFor && <span className="font-semibold text-slate-200">{c.intendedFor}</span>}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        c.status === 'issued'
                          ? 'bg-sky-500/20 text-sky-300'
                          : c.status === 'awaiting_verification'
                          ? 'bg-amber-500/20 text-amber-300'
                          : c.status === 'appointed'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {c.status.replace('_', ' ')}
                    </span>
                    {c.claimedByUsername && (
                      <span className="text-[11px] text-slate-400">by @{c.claimedByUsername}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-slate-500">
                      exp {c.expiresAt.slice(0, 10)}
                    </span>
                    <button
                      onClick={() => handleRevokeCredential(c)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-300 transition"
                      title={c.status === 'issued' ? 'Revoke credential' : 'Remove entry'}
                    >
                      {c.status === 'issued' ? <Ban className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Role Cards Overview */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {[
          { key: 'admin', Icon: ShieldCheck, accent: 'border-purple-500/35 bg-purple-500/5' },
          { key: 'officer', Icon: Shield, accent: 'border-sky-500/35 bg-sky-500/5' },
          { key: 'user', Icon: User, accent: 'border-slate-700 bg-slate-900/60' },
        ].map(({ key, Icon, accent }) => {
          const meta = ROLE_META[key];
          return (
            <div key={key} className={`rounded-2xl border p-4 ${accent}`}>
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold uppercase ${meta.badgeClasses}`}>
                  <Icon className="h-3 w-3" />
                  {meta.label}
                </span>
                {currentUser?.role === key && (
                  <span className="text-[10px] font-semibold uppercase text-emerald-400">Your Role</span>
                )}
              </div>
              <p className="mt-2 text-xs text-slate-300">{meta.description}</p>
            </div>
          );
        })}
      </div>

      {/* Admin-only Account Management */}
      {isAdmin && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <form
            onSubmit={handleCreateAccount}
            className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 lg:col-span-2"
          >
            <div className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-emerald-400" />
              <h3 className="text-base font-semibold text-white">Create Friend Account</h3>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. arjun"
                required
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Arjun Nair"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="min 4 chars"
                  required
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="user">User</option>
                  <option value="officer">Officer (email verify)</option>
                </select>
              </div>
            </div>
            <p className="text-[11px] text-purple-300/90">
              Admin is locked exclusively to <strong>@{authMeta?.soleAdminUsername || 'kavin'}</strong>.
            </p>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Link to Squad Member <span className="text-slate-500">(for User self-logging)</span>
              </label>
              <select
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="">None</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition"
            >
              {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              {role === 'officer' ? 'Create & Send Verification Mail' : 'Create Account'}
            </button>
          </form>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 lg:col-span-3">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-purple-400" />
                <h3 className="text-base font-semibold text-white">Accounts ({accounts.length})</h3>
              </div>
              {loadingAdminData && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
            </div>

            <div className="space-y-2.5">
              {accounts.map((acc) => {
                const isSelf = acc.id === currentUser?.id;
                return (
                  <div
                    key={acc.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white">{acc.displayName}</span>
                        <span className="font-mono text-[11px] text-slate-400">@{acc.username}</span>
                        {isSelf && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                            YOU
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Linked:{' '}
                        <span className="text-slate-300">
                          {members.find((m) => m.id === acc.memberId)?.name || 'None'}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {acc.role === 'admin' ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-purple-500/45 bg-purple-500/15 px-2.5 py-1 text-[11px] font-bold text-purple-300">
                          <ShieldCheck className="h-3 w-3" />
                          Sole Admin
                        </span>
                      ) : acc.role === 'officer' ? (
                        <button
                          onClick={() => handleUpdateAccount(acc.id, { role: 'user' })}
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-500/45 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25 transition"
                          title="Click to demote back to User"
                        >
                          <Shield className="h-3 w-3" />
                          Officer (click to User)
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={() => handleUpdateAccount(acc.id, { role: 'officer', directApprove: true })}
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-sky-400 transition"
                            title="Appoint as Officer immediately (Admin privilege)"
                          >
                            <Shield className="h-3 w-3" />
                            Make Officer
                          </button>
                          <button
                            onClick={() => handleUpdateAccount(acc.id, { role: 'officer' })}
                            className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/20 transition"
                            title="Send email verification request instead"
                          >
                            Via Mail
                          </button>
                        </>
                      )}

                      <select
                        value={acc.memberId || ''}
                        onChange={(e) => handleUpdateAccount(acc.id, { memberId: e.target.value || null })}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 focus:border-emerald-500 focus:outline-none"
                        title="Link to member card"
                      >
                        <option value="">No member link</option>
                        {members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>

                      <button
                        onClick={() => handleResetPassword(acc)}
                        className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white transition"
                        title="Reset password"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                      </button>

                      {!isSelf && (
                        <button
                          onClick={() => handleDeleteAccount(acc)}
                          className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-300 transition"
                          title="Delete account"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Permissions Matrix */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 overflow-x-auto">
        <h3 className="mb-3 text-base font-semibold text-white">Role Permissions</h3>
        <table className="w-full min-w-[480px] text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              <th className="py-2 pr-4 font-semibold">Action</th>
              <th className="py-2 px-3 text-center font-semibold text-slate-300">User</th>
              <th className="py-2 px-3 text-center font-semibold text-sky-300">Officer</th>
              <th className="py-2 px-3 text-center font-semibold text-purple-300">Admin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {permissionMatrix.map((row) => (
              <tr key={row.capability}>
                <td className="py-2.5 pr-4 text-slate-200">{row.capability}</td>
                {['user', 'officer', 'admin'].map((r) => (
                  <td key={r} className="py-2.5 px-3 text-center">
                    {row[r] ? (
                      <Check className="mx-auto h-4 w-4 text-emerald-400" />
                    ) : (
                      <Minus className="mx-auto h-4 w-4 text-slate-700" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
