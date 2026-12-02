import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Search,
  ShieldBan,
  ShieldCheck,
  Tag,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState } from '../../components/common/EmptyState';
import { LoadingTableSkeleton } from '../../components/common/LoadingState';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';
import { requestService } from '../../services/requestService';
import { resourceService } from '../../services/resourceService';
import type {
  InfraRequest,
  InfraResource,
  UserAccount,
  UserRole,
} from '../../types/platform';
import { formatRelativeTime } from '../../utils/formatters';

const ENGINEERING_TAGS = [
  'Software Developer',
  'Data Engineer',
  'DevOps / SRE',
  'Cloud Engineer',
  'Backend Engineer',
  'Frontend Engineer',
  'ML Engineer',
  'Security Engineer',
  'QA Engineer',
] as const;

function getTagBadgeStyle(tag: string): string {
  const lower = tag.toLowerCase();
  if (lower.includes('data') || lower.includes('ml')) {
    return 'bg-violet-50 text-violet-700 border-violet-200';
  }
  if (lower.includes('devops') || lower.includes('sre') || lower.includes('cloud')) {
    return 'bg-sky-50 text-sky-700 border-sky-200';
  }
  if (lower.includes('security')) {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  if (lower.includes('admin')) {
    return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  }
  return 'bg-blue-50 text-blue-700 border-blue-200';
}

function generateTempPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)];
  const chars = [
    pick(upper),
    pick(upper),
    pick(lower),
    pick(lower),
    pick(digits),
    pick(digits),
    pick(symbols),
  ];
  while (chars.length < 12) {
    chars.push(pick(all));
  }
  return chars.sort(() => Math.random() - 0.5).join('');
}

export function AdminDevelopersPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [developers, setDevelopers] = useState<UserAccount[]>([]);
  const [requests, setRequests] = useState<InfraRequest[]>([]);
  const [resources, setResources] = useState<InfraResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState('ALL');
  const [targetDev, setTargetDev] = useState<UserAccount | null>(null);
  const [saving, setSaving] = useState(false);

  // Create user modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newTeam, setNewTeam] = useState('Platform Engineering');
  const [newRoleTag, setNewRoleTag] = useState('Software Developer');
  const [newRole, setNewRole] = useState<UserRole>('developer');
  const [requireReset, setRequireReset] = useState(true);
  const [createError, setCreateError] = useState('');
  const [createdReceipt, setCreatedReceipt] = useState<{
    user: UserAccount;
    tempPassword: string;
  } | null>(null);
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  // Edit tag modal state
  const [editTagTarget, setEditTagTarget] = useState<UserAccount | null>(null);
  const [editTagValue, setEditTagValue] = useState('');
  const [editTeamValue, setEditTeamValue] = useState('');

  // Reset temporary password modal state
  const [resetPwTarget, setResetPwTarget] = useState<UserAccount | null>(null);
  const [resetTempPw, setResetTempPw] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [devs, reqs, res] = await Promise.all([
        adminService.listDevelopers(),
        requestService.listAllRequests(),
        resourceService.listAllResources(),
      ]);
      setDevelopers(devs);
      setRequests(reqs);
      setResources(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const availableTags = useMemo(() => {
    const set = new Set<string>(ENGINEERING_TAGS);
    developers.forEach((d) => {
      const t = d.roleTag || d.jobTitle;
      if (t) set.add(t);
    });
    return Array.from(set);
  }, [developers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return developers.filter((dev) => {
      const tag = dev.roleTag || dev.jobTitle || '';
      if (tagFilter !== 'ALL' && tag !== tagFilter) return false;
      if (!q) return true;
      return (
        dev.name.toLowerCase().includes(q) ||
        dev.email.toLowerCase().includes(q) ||
        dev.team.toLowerCase().includes(q) ||
        tag.toLowerCase().includes(q)
      );
    });
  }, [developers, search, tagFilter]);

  const stats = useMemo(() => {
    const pendingReset = developers.filter((d) => d.mustChangePassword).length;
    const activeCount = developers.filter((d) => d.status === 'active').length;
    const tagCount = new Set(
      developers.map((d) => d.roleTag || d.jobTitle).filter(Boolean)
    ).size;
    return {
      total: developers.length,
      active: activeCount,
      pendingReset,
      tagCount,
    };
  }, [developers]);

  const openCreateModal = () => {
    setCreateError('');
    setCreatedReceipt(null);
    setCopiedReceipt(false);
    setNewFullName('');
    setNewEmail('');
    setNewPassword(generateTempPassword());
    setShowNewPassword(true);
    setNewTeam('Platform Engineering');
    setNewRoleTag('Software Developer');
    setNewRole('developer');
    setRequireReset(true);
    setCreateOpen(true);
  };

  const handleToggleStatus = async () => {
    if (!user || !targetDev) return;
    setSaving(true);
    try {
      const nextStatus = targetDev.status === 'active' ? 'suspended' : 'active';
      const updated = await adminService.updateDeveloperStatus(
        targetDev.id,
        nextStatus
      );
      showToast(
        updated.status === 'suspended' ? 'User suspended' : 'User reactivated',
        `${updated.name} (${updated.email}) is now ${updated.status}.`,
        updated.status === 'suspended' ? 'info' : 'success'
      );
      setTargetDev(null);
      await loadData();
    } catch (err) {
      showToast(
        'Action failed',
        err instanceof Error ? err.message : 'Unable to update user status.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCreateDeveloper = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    const tag = newRoleTag.trim();
    if (!tag) {
      setCreateError('Please assign a user tag (e.g. Software Developer, Data Engineer).');
      return;
    }
    setSaving(true);
    try {
      const created = await adminService.createDeveloper({
        full_name: newFullName,
        email: newEmail,
        password: newPassword,
        team: newTeam,
        job_title: tag,
        role_tag: tag,
        role: newRole,
        must_change_password: requireReset,
      });
      showToast(
        'User account provisioned',
        `${created.name} (${tag}) added. Invite credentials ready.`
      );
      setCreatedReceipt({ user: created, tempPassword: newPassword });
      await loadData();
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Failed to create user.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTagTarget || !editTagValue.trim()) return;
    setSaving(true);
    try {
      const updated = await adminService.updateUserTag(
        editTagTarget.id,
        editTagValue.trim(),
        editTeamValue.trim() || undefined
      );
      showToast(
        'Tag updated',
        `${updated.name} is now tagged as ${updated.roleTag || updated.jobTitle}.`
      );
      setEditTagTarget(null);
      await loadData();
    } catch (err) {
      showToast(
        'Update failed',
        err instanceof Error ? err.message : 'Could not update user tag.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAdminResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPwTarget || resetTempPw.length < 8) return;
    setSaving(true);
    try {
      const updated = await adminService.resetUserPassword(
        resetPwTarget.id,
        resetTempPw,
        true
      );
      showToast(
        'Temporary password issued',
        `${updated.name} must reset their password on next login.`
      );
      setResetPwTarget(null);
      await loadData();
    } catch (err) {
      showToast(
        'Reset failed',
        err instanceof Error ? err.message : 'Could not reset password.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const copyOnboardingDetails = async () => {
    if (!createdReceipt) return;
    const portalUrl =
      createdReceipt.user.role === 'admin'
        ? `${window.location.origin}/admin/login`
        : `${window.location.origin}/login`;
    const text = [
      `CloudPro Platform Access`,
      `Name: ${createdReceipt.user.name}`,
      `Email: ${createdReceipt.user.email}`,
      `Assigned Tag: ${createdReceipt.user.roleTag || createdReceipt.user.jobTitle}`,
      `Team: ${createdReceipt.user.team}`,
      `Temporary Password: ${createdReceipt.tempPassword}`,
      `Sign-in URL: ${portalUrl}`,
      createdReceipt.user.mustChangePassword
        ? `Note: You will be prompted to set a new personal password on your first sign-in.`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
    await navigator.clipboard.writeText(text);
    setCopiedReceipt(true);
    setTimeout(() => setCopiedReceipt(false), 2500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Users &amp; Access Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Invite-only directory: only users added by a Super Admin can sign in. Assign discipline tags and enforce first-login password resets.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700 self-start sm:self-auto"
        >
          <UserPlus className="h-4 w-4" />
          Add User
        </button>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Provisioned Users</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stats.total}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Active Accounts</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{stats.active}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Pending First Reset</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{stats.pendingReset}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Role Tags in Use</p>
          <p className="mt-1 text-2xl font-bold text-blue-700">{stats.tagCount}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search users by name, email, tag, or squad..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-3.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <Tag className="h-4 w-4 text-slate-400 shrink-0" />
          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none"
          >
            <option value="ALL">All Tags</option>
            {availableTags.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingTableSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No users match your filter"
          description="Add a user account or clear your search/tag filter."
          actionLabel="Add User"
          onAction={openCreateModal}
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-3.5 py-3">User</th>
                  <th className="px-3.5 py-3">Tag &amp; Team</th>
                  <th className="px-3.5 py-3">Requests / Res</th>
                  <th className="px-3.5 py-3">Onboarding</th>
                  <th className="px-3.5 py-3">Status</th>
                  <th className="px-3.5 py-3">Last Active</th>
                  <th className="px-3.5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((dev) => {
                  const reqCount = requests.filter(
                    (r) => r.requesterId === dev.id
                  ).length;
                  const resCount = resources.filter(
                    (r) => r.ownerId === dev.id
                  ).length;
                  const roleTag = dev.roleTag || dev.jobTitle || 'Software Developer';
                  const isAdminAccount = dev.role === 'admin';
                  return (
                    <tr key={dev.id} className="hover:bg-blue-50/30">
                      <td className="px-3.5 py-3">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${
                              isAdminAccount ? 'bg-[#081d52]' : 'bg-blue-600'
                            }`}
                          >
                            {dev.avatarInitials}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <p className="font-semibold text-slate-900 whitespace-nowrap">
                                {dev.name}
                              </p>
                              {isAdminAccount && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                  <ShieldCheck className="h-2.5 w-2.5" />
                                  Super Admin
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500">{dev.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getTagBadgeStyle(
                            roleTag
                          )}`}
                        >
                          <Tag className="h-3 w-3" />
                          {roleTag}
                        </span>
                        <p className="text-[11px] text-slate-500 mt-1">
                          {dev.team}
                        </p>
                      </td>
                      <td className="px-3.5 py-3 text-xs font-semibold text-slate-700 whitespace-nowrap">
                        {reqCount} req · {resCount} res
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        {dev.mustChangePassword ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                            <KeyRound className="h-3 w-3" />
                            Reset Required
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <Check className="h-3 w-3" />
                            Verified
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            dev.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              dev.status === 'active'
                                ? 'bg-emerald-500'
                                : 'bg-rose-500'
                            }`}
                          />
                          {dev.status === 'active' ? 'Active' : 'Suspended'}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-xs text-slate-500 whitespace-nowrap">
                        {formatRelativeTime(dev.lastActiveAt)}
                      </td>
                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditTagTarget(dev);
                              setEditTagValue(roleTag);
                              setEditTeamValue(dev.team);
                            }}
                            title="Edit Tag & Team"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Tag className="h-3.5 w-3.5" />
                            Tag
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setResetPwTarget(dev);
                              setResetTempPw(generateTempPassword());
                            }}
                            title="Issue Temporary Password"
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Reset PW
                          </button>

                          {!isAdminAccount && (
                            <button
                              type="button"
                              onClick={() => setTargetDev(dev)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                                dev.status === 'active'
                                  ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              }`}
                            >
                              {dev.status === 'active' ? (
                                <>
                                  <ShieldBan className="h-3.5 w-3.5" />
                                  Suspend
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3.5 w-3.5" />
                                  Activate
                                </>
                              )}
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
        </div>
      )}

      {/* Admin Add User Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {createdReceipt ? 'User Provisioned Successfully' : 'Add New CloudPro User'}
                </h3>
                <p className="text-xs text-slate-500">
                  {createdReceipt
                    ? 'Share these onboarding credentials securely with the engineer.'
                    : 'Only Super Admin-provisioned users can log in.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createdReceipt ? (
              <div className="p-6 space-y-4">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-900 text-sm">
                      {createdReceipt.user.name}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getTagBadgeStyle(
                        createdReceipt.user.roleTag || createdReceipt.user.jobTitle
                      )}`}
                    >
                      <Tag className="h-3 w-3" />
                      {createdReceipt.user.roleTag || createdReceipt.user.jobTitle}
                    </span>
                  </div>
                  <p className="text-slate-700">
                    <strong>Email:</strong> {createdReceipt.user.email}
                  </p>
                  <p className="text-slate-700">
                    <strong>Temporary Password:</strong>{' '}
                    <code className="rounded bg-white px-2 py-0.5 font-mono font-semibold text-slate-900 border border-emerald-200">
                      {createdReceipt.tempPassword}
                    </code>
                  </p>
                  <p className="text-slate-600">
                    {createdReceipt.user.mustChangePassword
                      ? 'First-login password reset is enforced: they must set a new personal password immediately upon signing in.'
                      : 'Account is ready for immediate login.'}
                  </p>
                </div>

                <div className="flex justify-between gap-2">
                  <button
                    type="button"
                    onClick={copyOnboardingDetails}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    {copiedReceipt ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Copied Onboarding Details
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Invite Credentials
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateDeveloper} className="p-6 space-y-4">
                {createError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    {createError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={newFullName}
                      onChange={(e) => setNewFullName(e.target.value)}
                      placeholder="e.g. Jane Okafor"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Work Email
                    </label>
                    <input
                      type="email"
                      required
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="jane@company.com"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Assigned Engineering Tag
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {ENGINEERING_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setNewRoleTag(tag)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                          newRoleTag === tag
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    required
                    value={newRoleTag}
                    onChange={(e) => setNewRoleTag(e.target.value)}
                    placeholder="Or type a custom tag (e.g. Site Reliability Engineer)"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Team / Squad
                    </label>
                    <input
                      type="text"
                      required
                      value={newTeam}
                      onChange={(e) => setNewTeam(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Portal Access Role
                    </label>
                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value as UserRole)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="developer">Developer / Engineer</option>
                      <option value="admin">Super Admin</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Temporary Password (min 8 chars)
                    </label>
                    <button
                      type="button"
                      onClick={() => setNewPassword(generateTempPassword())}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Generate Strong
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 pr-10 font-mono text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((p) => !p)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showNewPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireReset}
                    onChange={(e) => setRequireReset(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span className="text-xs text-slate-700 leading-relaxed">
                    <strong className="block text-slate-900">
                      Require password reset on first login
                    </strong>
                    The user must replace this temporary password with their own
                    personal password before accessing CloudPro.
                  </span>
                </label>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {saving ? 'Provisioning...' : 'Create User'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Edit Tag Modal */}
      {editTagTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-base font-bold text-slate-900">
                Assign Tag — {editTagTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditTagTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTag} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Engineering Tag
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {ENGINEERING_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setEditTagValue(tag)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                        editTagValue === tag
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  required
                  value={editTagValue}
                  onChange={(e) => setEditTagValue(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Team / Squad
                </label>
                <input
                  type="text"
                  required
                  value={editTeamValue}
                  onChange={(e) => setEditTeamValue(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditTagTarget(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Tag'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Reset Temp Password Modal */}
      {resetPwTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-base font-bold text-slate-900">
                Issue Temporary Password
              </h3>
              <button
                type="button"
                onClick={() => setResetPwTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAdminResetPassword} className="p-6 space-y-4">
              <p className="text-xs text-slate-600">
                Issuing a temporary password for{' '}
                <strong className="text-slate-900">{resetPwTarget.name}</strong>{' '}
                ({resetPwTarget.email}) revokes existing sessions and requires a
                password reset on their next login.
              </p>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    New Temporary Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setResetTempPw(generateTempPassword())}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Regenerate
                  </button>
                </div>
                <input
                  type="text"
                  required
                  minLength={8}
                  value={resetTempPw}
                  onChange={(e) => setResetTempPw(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetPwTarget(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                >
                  {saving ? 'Issuing...' : 'Set Temporary Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(targetDev)}
        title={
          targetDev?.status === 'active'
            ? `Suspend ${targetDev?.name}?`
            : `Reactivate ${targetDev?.name}?`
        }
        description={
          targetDev?.status === 'active'
            ? `${targetDev?.email} will no longer be able to sign into the Developer Portal or submit new requests until reactivated.`
            : `${targetDev?.email} will regain full access to submit infrastructure requests.`
        }
        confirmLabel={
          targetDev?.status === 'active' ? 'Suspend Access' : 'Reactivate User'
        }
        variant={targetDev?.status === 'active' ? 'danger' : 'success'}
        isSubmitting={saving}
        onConfirm={handleToggleStatus}
        onCancel={() => setTargetDev(null)}
      />
    </div>
  );
}
