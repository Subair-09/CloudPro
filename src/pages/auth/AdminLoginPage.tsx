import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Shield,
  ShieldCheck,
  BarChart3,
  Users,
  Cloud,
} from 'lucide-react';
import { CloudProLogo } from '../../components/layout/CloudProLogo';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function AdminLoginPage() {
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
        expectedRole: 'admin',
      });
      if (account.mustChangePassword) {
        showToast(
          'Password reset required',
          'Please set your personal password before entering the Admin Console.',
          'info'
        );
        navigate('/change-password');
        return;
      }
      showToast('Admin session active', `Signed in as ${account.name}`);
      navigate('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#061844]">
      {/* Left Deep Navy Brand Hero */}
      <div className="lg:col-span-6 flex flex-col justify-between p-8 sm:p-12 lg:p-14 text-white bg-gradient-to-br from-[#081d52] via-[#0b276b] to-[#051234]">
        <CloudProLogo theme="dark" />

        <div className="my-10 space-y-6 max-w-lg">
          <div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
              Platform Administration <span className="text-blue-400">Portal</span>
            </h1>
            <p className="mt-3 text-sm sm:text-base text-blue-100/85 leading-relaxed">
              Manage the CloudPro platform, review and approve infrastructure requests, enforce quotas, and oversee governance audit logs.
            </p>
          </div>

          <ul className="space-y-2.5 text-sm font-medium text-blue-100">
            {[
              'Approve & manage infrastructure requests',
              'Monitor queued & active deployments',
              'Ensure platform security & audit compliance',
              'Control developer accounts, quotas & instance policies',
            ].map((item) => (
              <li key={item} className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4.5 w-4.5 text-blue-400 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="hidden sm:grid grid-cols-3 gap-3 pt-2">
            <div className="rounded-2xl border border-blue-400/20 bg-white/5 p-3.5 backdrop-blur-xs">
              <BarChart3 className="h-5 w-5 text-blue-300 mb-1.5" />
              <p className="text-xs font-semibold">Telemetry</p>
              <p className="text-[11px] text-blue-200/70">Live metrics</p>
            </div>
            <div className="rounded-2xl border border-blue-400/20 bg-white/5 p-3.5 backdrop-blur-xs">
              <Cloud className="h-5 w-5 text-sky-300 mb-1.5" />
              <p className="text-xs font-semibold">AWS Policies</p>
              <p className="text-[11px] text-blue-200/70">Quotas &amp; SKUs</p>
            </div>
            <div className="rounded-2xl border border-blue-400/20 bg-white/5 p-3.5 backdrop-blur-xs">
              <Users className="h-5 w-5 text-indigo-300 mb-1.5" />
              <p className="text-xs font-semibold">Governance</p>
              <p className="text-[11px] text-blue-200/70">RBAC &amp; Audit</p>
            </div>
          </div>
        </div>

        <p className="text-xs text-blue-200/60">
          CloudPro Internal Platform • Supabase PostgreSQL + FastAPI
        </p>
      </div>

      {/* Right White Card Container */}
      <div className="lg:col-span-6 flex items-center justify-center bg-slate-50 lg:rounded-l-[2rem] p-6 sm:p-10">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 sm:p-9 shadow-xl shadow-slate-900/10">
          <div className="flex flex-col items-center text-center mb-6">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-md shadow-blue-600/30">
              <Shield className="h-6 w-6" />
            </div>
            <h2 className="text-2xl font-bold text-slate-900">Super Admin Login</h2>
            <p className="mt-1 text-sm text-slate-500">
              Access the CloudPro administration console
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
                  placeholder="Enter administrator email"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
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
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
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
              <span className="text-slate-400">JWT Protected</span>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              {isLoading ? 'Authenticating...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 space-y-3 text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-medium text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Authorized Personnel Only
            </div>

            <div>
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Developer Portal
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
