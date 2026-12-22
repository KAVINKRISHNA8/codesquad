import React, { useState, useEffect, useCallback } from 'react';
import {
  Layers,
  Users,
  Plus,
  Pencil,
  Trash2,
  X,
  Loader2,
  Lock,
  CheckCircle2,
  Flame,
  Trophy,
  Link2,
  Copy,
  Ban,
  ClipboardCheck,
} from 'lucide-react';
import { hasRole } from '../lib/roles.js';
import { initials } from '../lib/notifications.js';
import { api } from '../lib/api.js';
import OfficerTaskSpace from './OfficerTaskSpace.jsx';
import MockContestsSection from './MockContestsSection.jsx';

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7'];

function EntityModal({ open, type, initial, batches, members, onClose, onSave }) {
  const isBatch = type === 'batch';
  const [name, setName] = useState(initial?.name || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [color, setColor] = useState(initial?.color || (isBatch ? '#6366f1' : '#10b981'));
  const [dailyGoal, setDailyGoal] = useState(initial?.dailyGoal ?? '');
  const [batchId, setBatchId] = useState(initial?.batchId || '');
  const [selectedMembers, setSelectedMembers] = useState(new Set(initial?.memberIds || []));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  function toggleMember(id) {
    setSelectedMembers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!name.trim()) return setError(`${isBatch ? 'Batch' : 'Group'} name is required.`);
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        description: description.trim(),
        color,
        ...(isBatch
          ? { dailyGoal: dailyGoal === '' ? null : Number(dailyGoal) }
          : { batchId: batchId || null }),
        memberIds: Array.from(selectedMembers),
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            {isBatch ? <Layers className="h-5 w-5 text-indigo-400" /> : <Users className="h-5 w-5 text-emerald-400" />}
            <h2 className="text-base font-semibold text-white">
              {initial ? `Edit ${isBatch ? 'Batch' : 'Group'}` : `Create ${isBatch ? 'Batch' : 'Group'}`}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              {isBatch ? 'Batch Name' : 'Group Name'}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isBatch ? 'e.g. 2026 Placement Batch A' : 'e.g. Weekend Coders Pod'}
              required
              autoFocus
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Description (optional)</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={isBatch ? 'e.g. Daily DP + Graphs cohort' : 'e.g. 2 problems every evening'}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            {isBatch ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Batch Daily Goal</label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={dailyGoal}
                  onChange={(e) => setDailyGoal(e.target.value)}
                  placeholder="Default"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Assign to Batch</label>
                <select
                  value={batchId}
                  onChange={(e) => setBatchId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="">Standalone Group</option>
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Color</label>
              <div className="flex flex-wrap gap-1.5 pt-1.5">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`h-6 w-6 rounded-full transition ${
                      color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900 scale-110' : 'opacity-75 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Members ({selectedMembers.size} selected)
            </label>
            {members.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-700 p-3 text-center text-[11px] text-slate-500">
                No squad members yet — you can add them later.
              </p>
            ) : (
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950 p-2">
                {members.map((m) => (
                  <label
                    key={m.id}
                    className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs hover:bg-slate-900"
                  >
                    <span className="flex items-center gap-2 text-slate-200">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: m.color || '#10b981' }} />
                      {m.name}
                    </span>
                    <input
                      type="checkbox"
                      checked={selectedMembers.has(m.id)}
                      onChange={() => toggleMember(m.id)}
                      className="h-3.5 w-3.5 accent-emerald-500"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-60 transition ${
                isBatch ? 'bg-indigo-400 hover:bg-indigo-300' : 'bg-emerald-500 hover:bg-emerald-400'
              }`}
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {initial ? 'Save Changes' : `Create ${isBatch ? 'Batch' : 'Group'}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function BatchesView({
  state,
  currentUser,
  onStateChanged,
  onSelectMember,
  onOpenAuth,
  onTriggerAlert,
  showToast,
}) {
  const { batches = [], groups = [], members = [] } = state;
  const isOfficer = hasRole(currentUser?.role, 'officer');
  const isUser = hasRole(currentUser?.role, 'user');

  const [taskBatchId, setTaskBatchId] = useState(null);

  const [modal, setModal] = useState(null); // { type: 'batch' | 'group', initial: obj | null }
  const [invites, setInvites] = useState([]);
  const [loadingInvites, setLoadingInvites] = useState(false);
  const [invLabel, setInvLabel] = useState('');
  const [invBatchId, setInvBatchId] = useState('');
  const [invGroupId, setInvGroupId] = useState('');
  const [invMaxUses, setInvMaxUses] = useState('');
  const [invTtlDays, setInvTtlDays] = useState(7);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [latestInviteUrl, setLatestInviteUrl] = useState('');
  const [addMemberSelection, setAddMemberSelection] = useState({});

  const memberMap = new Map(members.map((m) => [m.id, m]));

  const loadInvites = useCallback(async () => {
    if (!isOfficer) {
      setInvites([]);
      return;
    }
    setLoadingInvites(true);
    try {
      const res = await api.listInvites();
      setInvites(res.invites || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoadingInvites(false);
    }
  }, [isOfficer, showToast]);

  useEffect(() => {
    loadInvites();
  }, [loadInvites, currentUser?.id]);

  function copyInvite(url) {
    navigator.clipboard?.writeText(url).then(
      () => showToast('Invite link copied! Share it with new friends.', 'success'),
      () => showToast('Could not copy automatically — copy from the box.', 'warning')
    );
  }

  async function handleQuickInvite({ label, batchId = null, groupId = null }) {
    try {
      const res = await api.createInvite({ label, batchId, groupId, ttlDays: 7 });
      setLatestInviteUrl(res.invite.url);
      await loadInvites();
      copyInvite(res.invite.url);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleCreateInvite(e) {
    e.preventDefault();
    setCreatingInvite(true);
    try {
      const res = await api.createInvite({
        label: invLabel.trim() || 'Squad Invite Link',
        batchId: invBatchId || null,
        groupId: invGroupId || null,
        maxUses: invMaxUses === '' ? null : Number(invMaxUses),
        ttlDays: Number(invTtlDays) || 7,
      });
      setLatestInviteUrl(res.invite.url);
      setInvLabel('');
      setInvBatchId('');
      setInvGroupId('');
      setInvMaxUses('');
      await loadInvites();
      copyInvite(res.invite.url);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setCreatingInvite(false);
    }
  }

  async function handleRevokeInvite(inv) {
    try {
      await api.revokeInvite(inv.id);
      await loadInvites();
      showToast(inv.status === 'active' ? 'Invite link revoked' : 'Invite link removed', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleSave(payload) {
    if (!modal) return;
    if (modal.type === 'batch') {
      const res = modal.initial
        ? await api.updateBatch(modal.initial.id, payload)
        : await api.createBatch(payload);
      onStateChanged(res.state);
      showToast(modal.initial ? `Updated batch "${payload.name}"` : `Created batch "${payload.name}"`, 'success');
    } else {
      const res = modal.initial
        ? await api.updateGroup(modal.initial.id, payload)
        : await api.createGroup(payload);
      onStateChanged(res.state);
      showToast(modal.initial ? `Updated group "${payload.name}"` : `Created group "${payload.name}"`, 'success');
    }
  }

  async function handleDeleteBatch(b) {
    if (!window.confirm(`Delete batch "${b.name}"? Groups inside will become standalone.`)) return;
    try {
      const res = await api.deleteBatch(b.id);
      onStateChanged(res.state);
      showToast(`Deleted batch "${b.name}"`, 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleBatchMemberAction(batch, action, memberId) {
    if (!memberId) return;
    const memberName = memberMap.get(memberId)?.name || 'User';
    try {
      const res = await api.updateBatchMember(batch.id, action, memberId);
      onStateChanged(res.state);
      if (action === 'add') {
        setAddMemberSelection((prev) => ({ ...prev, [batch.id]: '' }));
        showToast(`Added ${memberName} to ${batch.name}`, 'success');
      } else {
        showToast(`Removed ${memberName} from ${batch.name}`, 'info');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleDeleteGroup(g) {
    if (!window.confirm(`Delete group "${g.name}"?`)) return;
    try {
      const res = await api.deleteGroup(g.id);
      onStateChanged(res.state);
      showToast(`Deleted group "${g.name}"`, 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  if (taskBatchId && isOfficer) {
    return (
      <OfficerTaskSpace
        state={state}
        initialBatchId={taskBatchId}
        onBack={() => setTaskBatchId(null)}
        onStateChanged={onStateChanged}
        onTriggerAlert={onTriggerAlert}
        showToast={showToast}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header / Role Rule Bar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-white">Batches &amp; Groups</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            <strong className="text-indigo-300">Officers &amp; Admin</strong> can create <strong>Batches</strong> (cohorts containing multiple groups).{' '}
            <strong className="text-emerald-300">Users</strong> can create their own <strong>Groups</strong> only.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          {isOfficer ? (
            <button
              onClick={() => setModal({ type: 'batch', initial: null })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-400 transition"
            >
              <Layers className="h-3.5 w-3.5" />
              New Batch
            </button>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-500"
              title="Only Officers and Admin can create Batches"
            >
              <Lock className="h-3.5 w-3.5" />
              Batch (Officer only)
            </span>
          )}

          {isUser ? (
            <button
              onClick={() => setModal({ type: 'group', initial: null })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              New Group
            </button>
          ) : (
            <button
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              Sign In to Create Group
            </button>
          )}
        </div>
      </div>

      {/* Shareable Invite Links (Officer & Admin only) */}
      {isOfficer && (
        <section className="rounded-2xl border border-emerald-500/30 bg-slate-900/75 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-emerald-400" />
                <h3 className="text-base font-semibold text-white">Shareable Invite Links</h3>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Send a link to new friends so they can join automatically as <strong>User</strong> — optionally straight into a Batch or Group.
              </p>
            </div>
            {loadingInvites && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
          </div>

          {latestInviteUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/45 bg-emerald-500/10 px-3.5 py-2.5">
              <code className="truncate font-mono text-xs text-emerald-200">{latestInviteUrl}</code>
              <div className="flex shrink-0 gap-1.5">
                <button
                  onClick={() => copyInvite(latestInviteUrl)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 transition"
                >
                  <Copy className="h-3 w-3" />
                  Copy Link
                </button>
                <button
                  onClick={() => setLatestInviteUrl('')}
                  className="rounded-lg border border-slate-600 px-2 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800 transition"
                >
                  Hide
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleCreateInvite} className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <input
              type="text"
              value={invLabel}
              onChange={(e) => setInvLabel(e.target.value)}
              placeholder="Label (e.g. Placement Batch A)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
            <select
              value={invBatchId}
              onChange={(e) => setInvBatchId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Any / No Batch</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  Batch: {b.name}
                </option>
              ))}
            </select>
            <select
              value={invGroupId}
              onChange={(e) => setInvGroupId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            >
              <option value="">Any / No Group</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  Group: {g.name}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                min="1"
                max="500"
                value={invMaxUses}
                onChange={(e) => setInvMaxUses(e.target.value)}
                placeholder="Max uses (∞)"
                className="w-1/2 rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs font-mono text-white focus:border-emerald-500 focus:outline-none"
              />
              <select
                value={invTtlDays}
                onChange={(e) => setInvTtlDays(Number(e.target.value))}
                className="w-1/2 rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value={1}>1d</option>
                <option value={7}>7d</option>
                <option value={30}>30d</option>
                <option value={90}>90d</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={creatingInvite}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition"
            >
              {creatingInvite ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
              Create Invite Link
            </button>
          </form>

          {invites.length > 0 && (
            <div className="space-y-2 pt-1">
              {invites.slice(0, 10).map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-semibold text-white">{inv.label}</span>
                    {inv.batchName && (
                      <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-300">
                        {inv.batchName}
                      </span>
                    )}
                    {inv.groupName && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                        {inv.groupName}
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-slate-400">
                      {inv.usesCount}{inv.maxUses ? `/${inv.maxUses}` : ''} joined · exp {inv.expiresAt.slice(0, 10)}
                    </span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                        inv.status === 'active' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {inv.status}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {inv.status === 'active' && (
                      <button
                        onClick={() => copyInvite(inv.url)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-slate-800 transition"
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </button>
                    )}
                    <button
                      onClick={() => handleRevokeInvite(inv)}
                      className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 transition"
                      title={inv.status === 'active' ? 'Revoke link' : 'Delete link'}
                    >
                      {inv.status === 'active' ? <Ban className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Batches Section */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-indigo-400" />
          <h3 className="text-base font-semibold text-white">Batches ({batches.length})</h3>
        </div>

        {batches.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center">
            <Layers className="mx-auto h-8 w-8 text-slate-600" />
            <p className="mt-2 text-xs text-slate-400">
              No batches yet. {isOfficer ? 'Click "New Batch" to organize your squad into cohorts.' : 'An Officer or Admin can create Batches here.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {batches.map((b) => {
              const childGroups = groups.filter((g) => g.batchId === b.id);
              return (
                <div
                  key={b.id}
                  className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-4"
                  style={{ borderTopColor: b.color || '#6366f1', borderTopWidth: '3px' }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="truncate text-base font-bold text-white">{b.name}</h4>
                        <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-300">
                          Batch
                        </span>
                      </div>
                      {b.description && <p className="mt-0.5 text-xs text-slate-400">{b.description}</p>}
                      <p className="mt-1 text-[11px] text-slate-500">
                        Created by @{b.createdByUsername}
                        {b.dailyGoal ? ` · Goal: ${b.dailyGoal}/day` : ''}
                      </p>
                    </div>

                    {isOfficer && (
                      <div className="flex shrink-0 gap-1.5">
                        <button
                          onClick={() => setTaskBatchId(b.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2 py-1 text-[11px] font-semibold text-indigo-300 hover:bg-indigo-500/25 transition"
                          title="Manage daily tasks, due time, sort & filter for this batch"
                        >
                          <ClipboardCheck className="h-3 w-3" />
                          Tasks
                        </button>
                        <button
                          onClick={() => handleQuickInvite({ label: `Join ${b.name}`, batchId: b.id })}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 transition"
                          title="Generate & copy invite link for this batch"
                        >
                          <Link2 className="h-3 w-3" />
                          Invite
                        </button>
                        <button
                          onClick={() => setModal({ type: 'batch', initial: b })}
                          className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 transition"
                          title="Edit batch"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteBatch(b)}
                          className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-300 transition"
                          title="Delete batch"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2">
                      <p className="font-mono text-base font-bold text-white">{b.stats.memberCount}</p>
                      <p className="text-[10px] text-slate-400">Members</p>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2">
                      <p className="font-mono text-base font-bold text-emerald-400">{b.stats.todayTotalSolves}</p>
                      <p className="text-[10px] text-slate-400">Today</p>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2">
                      <p className="font-mono text-base font-bold text-indigo-300">{childGroups.length}</p>
                      <p className="text-[10px] text-slate-400">Groups</p>
                    </div>
                  </div>

                  {childGroups.length > 0 && (
                    <div className="space-y-1.5 border-t border-slate-800/80 pt-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Groups in this batch
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {childGroups.map((cg) => (
                          <span
                            key={cg.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] font-medium text-slate-200"
                          >
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: cg.color || '#10b981' }} />
                            {cg.name} ({cg.stats.memberCount})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Users present in this Batch */}
                  <div className="space-y-2 border-t border-slate-800/80 pt-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Users in this batch ({b.memberIds?.length || 0})
                    </p>
                    {!b.memberIds || b.memberIds.length === 0 ? (
                      <p className="text-[11px] text-slate-500">
                        No users in this batch yet.{isOfficer ? ' Click Edit or Invite to add members.' : ''}
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {b.memberIds.map((mid) => {
                          const m = memberMap.get(mid);
                          if (!m) return null;
                          const isSafe = m.computed?.status === 'safe';
                          const progressLabel =
                            m.computed?.tasksTotalCount > 0
                              ? `${m.computed.tasksCompletedCount}/${m.computed.tasksTotalCount}`
                              : `${m.computed?.todayTotal || 0}/${m.computed?.goal || 1}`;
                          return (
                            <span
                              key={mid}
                              className={`inline-flex items-center gap-1 rounded-full border pl-2 pr-1 py-0.5 text-[11px] ${
                                isSafe
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                                  : 'border-slate-700/80 bg-slate-950 text-slate-200'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => onSelectMember && onSelectMember(m)}
                                className="inline-flex items-center gap-1.5 py-0.5 hover:underline"
                                title="Click to view full member details"
                              >
                                <span
                                  className="flex h-4 w-4 items-center justify-center rounded-full text-[8px] font-bold text-slate-950"
                                  style={{ backgroundColor: m.color || '#10b981' }}
                                >
                                  {initials(m.name)}
                                </span>
                                <span className="font-medium">{m.name}</span>
                                {m.leetcodeUsername && (
                                  <span className="font-mono text-[10px] text-amber-400/90">@{m.leetcodeUsername}</span>
                                )}
                                <span
                                  className={`rounded px-1 font-mono text-[10px] font-semibold ${
                                    isSafe ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
                                  }`}
                                >
                                  {progressLabel}
                                </span>
                              </button>
                              {isOfficer && (
                                <button
                                  type="button"
                                  onClick={() => handleBatchMemberAction(b, 'remove', mid)}
                                  className="ml-0.5 rounded-full p-0.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 transition"
                                  title={`Remove ${m.name} from ${b.name}`}
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {/* Quick Add User to Batch (Officer & Admin) */}
                    {isOfficer && (() => {
                      const available = members.filter((m) => !(b.memberIds || []).includes(m.id));
                      if (available.length === 0) return null;
                      const pickedId = addMemberSelection[b.id] || '';
                      return (
                        <div className="flex items-center gap-2 pt-1">
                          <select
                            value={pickedId}
                            onChange={(e) =>
                              setAddMemberSelection((prev) => ({ ...prev, [b.id]: e.target.value }))
                            }
                            className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                          >
                            <option value="">+ Add user to {b.name}...</option>
                            {available.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}{m.leetcodeUsername ? ` (@${m.leetcodeUsername})` : ''}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!pickedId}
                            onClick={() => handleBatchMemberAction(b, 'add', pickedId)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-40 transition"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Timed Batch Mock Contests */}
      <MockContestsSection
        state={state}
        currentUser={currentUser}
        onStateChanged={onStateChanged}
        showToast={showToast}
      />

      {/* Groups Section */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-emerald-400" />
          <h3 className="text-base font-semibold text-white">Groups ({groups.length})</h3>
        </div>

        {groups.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center">
            <Users className="mx-auto h-8 w-8 text-slate-600" />
            <p className="mt-2 text-xs text-slate-400">
              No groups yet. Any signed-in <strong>User</strong>, <strong>Officer</strong>, or <strong>Admin</strong> can create a Group!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {groups.map((g) => {
              const canEdit = isOfficer || (currentUser && g.createdByAccountId === currentUser.id);
              const parentBatch = batches.find((b) => b.id === g.batchId);
              const pct = g.stats.memberCount
                ? Math.round((g.stats.safeCount / g.stats.memberCount) * 100)
                : 0;

              return (
                <div key={g.id} className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: g.color || '#10b981' }}
                        />
                        <h4 className="truncate text-sm font-bold text-white sm:text-base">{g.name}</h4>
                        {parentBatch && (
                          <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                            {parentBatch.name}
                          </span>
                        )}
                      </div>
                      {g.description && <p className="mt-0.5 text-xs text-slate-400">{g.description}</p>}
                      <p className="mt-1 text-[11px] text-slate-500">Created by @{g.createdByUsername}</p>
                    </div>

                    {canEdit && (
                      <div className="flex shrink-0 gap-1.5">
                        {isOfficer && (
                          <button
                            onClick={() =>
                              handleQuickInvite({
                                label: `Join ${g.name}`,
                                batchId: g.batchId || null,
                                groupId: g.id,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 transition"
                            title="Generate & copy invite link for this group"
                          >
                            <Link2 className="h-3 w-3" />
                            Invite
                          </button>
                        )}
                        <button
                          onClick={() => setModal({ type: 'group', initial: g })}
                          className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 transition"
                          title="Edit group"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteGroup(g)}
                          className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-300 transition"
                          title="Delete group"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Progress bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1 text-slate-300">
                        <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                        {g.stats.safeCount}/{g.stats.memberCount} safe today
                      </span>
                      <span className="inline-flex items-center gap-2 font-mono text-slate-400">
                        <span className="inline-flex items-center gap-1 text-amber-300">
                          <Flame className="h-3 w-3" /> {g.stats.todayTotalSolves} today
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Trophy className="h-3 w-3 text-slate-500" /> {g.stats.combinedAllTime}
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                      <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  {/* Member chips */}
                  {g.memberIds.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {g.memberIds.map((mid) => {
                        const m = memberMap.get(mid);
                        if (!m) return null;
                        return (
                          <button
                            type="button"
                            key={mid}
                            onClick={() => onSelectMember && onSelectMember(m)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-200 hover:border-emerald-500/50 hover:text-white transition"
                            title="Click to view full member details"
                          >
                            <span
                              className="flex h-4 w-4 items-center justify-center rounded-full text-[8px] font-bold text-slate-950"
                              style={{ backgroundColor: m.color || '#10b981' }}
                            >
                              {initials(m.name)}
                            </span>
                            {m.name}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">No members added yet.</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {modal && (
        <EntityModal
          open
          type={modal.type}
          initial={modal.initial}
          batches={batches}
          members={members}
          onClose={() => setModal(null)}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
