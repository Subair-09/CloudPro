import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  Server,
  Cloud,
  GitBranch,
  ShieldCheck,
} from 'lucide-react';
import { CloudProLogo } from '../../components/layout/CloudProLogo';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function DeveloperLoginPage() {
  const navigate = useNavigate();
  const { login, isLoading } = useAuth();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const account = await login({
        email,
        password,
        expectedRole: 'developer',
      });
      if (account.mustChangePassword) {
        showToast(
          'Password reset required',
          'Please replace your temporary password before continuing.',
          'info'
        );
        navigate('/change-password');
        return;
      }
      showToast('Welcome back', `Signed in as ${account.name}`);
      navigate('/developer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/70 to-sky-100/80 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Hero */}
        <div className="lg:col-span-7 space-y-7 px-2">
          <CloudProLogo theme="light" />

          <div className="space-y-3">
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.12]">
              Request. Deploy. <span className="text-blue-600">Innovate.</span>
            </h1>
            <p className="text-base sm:text-lg text-slate-600 max-w-xl leading-relaxed">
              Get your AWS infrastructure in minutes, no manual tickets or waiting on platform handoffs.
            </p>
          </div>

          <ul className="space-y-2.5 text-sm sm:text-base font-medium text-slate-700">
            {[
              'Self-service EC2, S3 & RDS provisioning requests',
              'Track live approval & queued deployment status',
              'Policy-enforced quotas and controlled RBAC access',
            ].map((item) => (
              <li key={item} className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-blue-600 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="hidden sm:grid grid-cols-3 gap-3 max-w-lg pt-2">
            <div className="rounded-2xl border border-blue-100 bg-white/90 p-3.5 shadow-sm">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600 mb-2">
                <Cloud className="h-4.5 w-4.5" />
              </div>
              <p className="text-xs font-bold text-slate-800">FastAPI + Postgres</p>
              <p className="text-[11px] text-slate-500 mt-0.5">Persistent records</p>
            </div>
            <div className="rounded-2xl border border-blue-100 bg-white/90 p-3.5 shadow-sm">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600 mb-2">
                <Server className="h-4.5 w-4.5" />
              </div>
              <p className="text-xs font-bold text-slate-800">Policy Guardrails</p>
              <p className="text-[11px] text-slate-500 mt-0.5">Quotas &amp; SKUs</p>
            </div>
            <div className="rounded-2xl border border-blue-100 bg-white/90 p-3.5 shadow-sm">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-800 mb-2">
                <GitBranch className="h-4.5 w-4.5" />
              </div>
              <p className="text-xs font-bold text-slate-800">Approval Queue</p>
              <p className="text-[11px] text-slate-500 mt-0.5">Admin governance</p>
            </div>
          </div>
        </div>

        {/* Right Sign-in Card */}
        <div className="lg:col-span-5">
          <div className="rounded-3xl border border-slate-200/80 bg-white p-7 sm:p-9 shadow-xl shadow-blue-900/10">
            <div className="text-center mb-6">
              <h2 className="text-2xl font-bold text-slate-900">Welcome Back!</h2>
              <p className="mt-1 text-sm text-slate-500">
                Sign in to access the CloudPro developer platform
              </p>
            </div>

            {error && (
              <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  Remember me
                </label>
                <button
                  type="button"
                  onClick={() =>
                    showToast(
                      'Invite-Only Access',
                      'Only engineers added by your Super Admin can sign in. Ask your Super Admin for onboarding credentials.',
                      'info'
                    )
                  }
                  className="font-medium text-blue-600 hover:text-blue-700"
                >
                  Need an account?
                </button>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 disabled:opacity-60"
              >
                <LogIn className="h-4 w-4" />
                {isLoading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>

            <div className="mt-6 border-t border-slate-100 pt-4 flex items-center justify-between text-xs">
              <span className="text-slate-500">Platform Administrator?</span>
              <Link
                to="/admin/login"
                className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Admin Console Login
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
