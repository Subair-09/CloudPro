import { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, ServerCog, User, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { adminService, type HealthResponse } from '../../services/adminService';
import { API_CONFIG } from '../../services/apiClient';

export function SettingsPage() {
  const { user } = useAuth();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [checking, setChecking] = useState(false);

  const checkHealth = async () => {
    setChecking(true);
    try {
      const res = await adminService.getHealth();
      setHealth(res);
    } catch {
      setHealth({ status: 'degraded', database: 'disconnected' });
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Workspace Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Account profile and live FastAPI + Supabase Managed PostgreSQL connectivity status.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
          <User className="h-5 w-5 text-blue-600" />
          <h2 className="text-base font-bold text-slate-900">Profile Details</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <p className="text-slate-400 font-medium">Full Name</p>
            <p className="mt-1 font-semibold text-slate-900">{user?.name}</p>
          </div>
          <div>
            <p className="text-slate-400 font-medium">Email Address</p>
            <p className="mt-1 font-semibold text-slate-900">{user?.email}</p>
          </div>
          <div>
            <p className="text-slate-400 font-medium">Team / Department</p>
            <p className="mt-1 font-semibold text-slate-900">{user?.team}</p>
          </div>
          <div>
            <p className="text-slate-400 font-medium">Role</p>
            <p className="mt-1 font-semibold text-slate-900 uppercase">
              {user?.role}
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <ServerCog className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">
              Backend &amp; Database Connectivity
            </h2>
          </div>

          <button
            type="button"
            onClick={checkHealth}
            disabled={checking}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            Check Health
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <p className="text-slate-400 font-medium">API Endpoint</p>
            <p className="mt-1 font-mono font-semibold text-slate-800">
              {API_CONFIG.baseUrl}
            </p>
          </div>
          <div>
            <p className="text-slate-400 font-medium">API Status</p>
            <p className="mt-1 inline-flex items-center gap-1.5 font-semibold text-slate-900">
              {health?.status === 'healthy' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <XCircle className="h-4 w-4 text-rose-600" />
              )}
              {health?.status ?? 'Checking...'}
            </p>
          </div>
          <div>
            <p className="text-slate-400 font-medium">PostgreSQL Connection</p>
            <p className="mt-1 inline-flex items-center gap-1.5 font-semibold text-slate-900">
              {health?.database === 'connected' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <XCircle className="h-4 w-4 text-rose-600" />
              )}
              {health?.database ?? 'Checking...'}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
