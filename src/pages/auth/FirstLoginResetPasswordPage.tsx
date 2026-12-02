import { useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  Tag,
} from 'lucide-react';
import { CloudProLogo } from '../../components/layout/CloudProLogo';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function FirstLoginResetPasswordPage() {
  const navigate = useNavigate();
  const { user, completePasswordReset, logout, isLoading } = useAuth();
  const { showToast } = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState('');

  const rules = useMemo(() => {
    const lengthOk = newPassword.length >= 8;
    const letterOk = /[A-Za-z]/.test(newPassword);
    const numOrSymOk = /[0-9\W_]/.test(newPassword);
    const diffOk =
      newPassword.length > 0 &&
      currentPassword.length > 0 &&
      newPassword !== currentPassword;
    const matchOk = newPassword.length > 0 && newPassword === confirmPassword;
    return { lengthOk, letterOk, numOrSymOk, diffOk, matchOk };
  }, [newPassword, currentPassword, confirmPassword]);

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!user.mustChangePassword) {
    return (
      <Navigate to={user.role === 'admin' ? '/admin' : '/developer'} replace />
    );
  }

  const allValid =
    currentPassword.length > 0 &&
    rules.lengthOk &&
    rules.letterOk &&
    rules.numOrSymOk &&
    rules.diffOk &&
    rules.matchOk;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!allValid) {
      setError('Please complete all password security requirements below.');
      return;
    }
    try {
      const updated = await completePasswordReset(currentPassword, newPassword);
      showToast(
        'Password updated',
        `Welcome to CloudPro, ${updated.name}. Your account is now verified.`
      );
      navigate(updated.role === 'admin' ? '/admin' : '/developer', {
        replace: true,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update password.'
      );
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const tagLabel = user.roleTag || user.jobTitle || 'Software Developer';

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#061844] via-[#0b276b] to-slate-900 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-lg rounded-3xl border border-blue-800/40 bg-white shadow-2xl overflow-hidden">
        <div className="bg-gradient-to-r from-[#081d52] to-[#0b276b] px-7 py-6 text-white">
          <div className="flex items-center justify-between">
            <CloudProLogo theme="dark" />
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-blue-100 hover:bg-white/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
          <div className="mt-5 flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/30">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">
                First-Login Security Setup
              </h1>
              <p className="mt-1 text-xs text-blue-100/85 leading-relaxed">
                Your administrator created this account with a temporary
                password. Set a personal password to unlock CloudPro.
              </p>
            </div>
          </div>
        </div>

        <div className="p-7 space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-slate-900">{user.name}</p>
              <p className="text-xs text-slate-500">{user.email}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Team: <span className="font-medium text-slate-700">{user.team}</span>
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-semibold text-blue-700">
              <Tag className="h-3.5 w-3.5" />
              {tagLabel}
            </span>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Temporary Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showCurrent ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Re-enter your temporary password"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                New Personal Password
              </label>
              <div className="relative">
                <ShieldCheck className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showNew ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Create a strong personal password"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Confirm New Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showNew ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm your new password"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5 text-xs">
              {[
                { ok: rules.lengthOk, label: 'At least 8 characters long' },
                { ok: rules.letterOk, label: 'Includes letters (A–Z / a–z)' },
                { ok: rules.numOrSymOk, label: 'Includes at least one number or symbol' },
                { ok: rules.diffOk, label: 'Different from your temporary password' },
                { ok: rules.matchOk, label: 'Confirmation password matches' },
              ].map((item) => (
                <div
                  key={item.label}
                  className={`flex items-center gap-2 ${
                    item.ok ? 'text-emerald-700 font-medium' : 'text-slate-500'
                  }`}
                >
                  <CheckCircle2
                    className={`h-3.5 w-3.5 shrink-0 ${
                      item.ok ? 'text-emerald-600' : 'text-slate-300'
                    }`}
                  />
                  <span>{item.label}</span>
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={isLoading || !allValid}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {isLoading ? 'Updating Password...' : 'Set Password & Enter CloudPro'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
