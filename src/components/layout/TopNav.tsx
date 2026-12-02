import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Menu,
  Search,
  LogOut,
  ChevronDown,
  Shield,
  Code2,
  CheckCheck,
  Settings,
} from 'lucide-react';
import { monitoringService } from '../../services/monitoringService';
import type { NotificationItem, UserAccount } from '../../types/platform';

interface TopNavProps {
  user: UserAccount;
  notifications: NotificationItem[];
  onOpenMobileMenu: () => void;
  onMarkAllRead: () => void;
  onLogout: () => void;
}

export function TopNav({
  user,
  notifications,
  onOpenMobileMenu,
  onMarkAllRead,
  onLogout,
}: TopNavProps) {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [apiReady, setApiReady] = useState<boolean | null>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    let active = true;
    monitoringService
      .getReadiness()
      .then((res) => {
        if (active) setApiReady(res.status === 'ready');
      })
      .catch(() => {
        if (active) setApiReady(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    if (user.role === 'admin') {
      navigate(`/admin/requests?q=${encodeURIComponent(q)}`);
    } else {
      navigate(`/developer/requests?q=${encodeURIComponent(q)}`);
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 backdrop-blur-sm px-4 sm:px-6">
      <div className="flex items-center gap-3 flex-1 max-w-xl">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <form onSubmit={handleSearchSubmit} className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              user.role === 'admin'
                ? 'Search users, requests, resources...'
                : 'Search resources, requests...'
            }
            className="w-full rounded-xl border border-slate-200 bg-slate-50/80 py-2 pl-10 pr-4 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/15"
          />
        </form>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() =>
            navigate(
              user.role === 'admin' ? '/admin/monitoring' : '/developer/settings'
            )
          }
          className={`hidden md:inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
            apiReady === false
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
          title="Click to inspect service readiness"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              apiReady === false ? 'bg-rose-600' : 'bg-emerald-600'
            }`}
          />
          {apiReady === false
            ? 'Service Degraded'
            : apiReady === true
            ? 'Platform Ready'
            : 'Checking Health...'}
        </button>

        {/* Notifications */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            className="relative flex h-9.5 w-9.5 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            aria-label="Notifications"
          >
            <Bell className="h-4.5 w-4.5" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10 overflow-hidden z-40">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <span className="text-xs font-semibold text-slate-900">
                  Notifications
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                {notifications.length === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-500">
                    No notifications yet.
                  </p>
                ) : (
                  notifications.slice(0, 6).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        navigate(item.linkTo);
                      }}
                      className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                        !item.read ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {item.title}
                        </p>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {item.timestamp}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">
                        {item.description}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Profile dropdown */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setProfileOpen((prev) => !prev)}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1 pl-1.5 pr-2.5 hover:bg-slate-50"
          >
            <div className="flex h-7.5 w-7.5 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
              {user.avatarInitials}
            </div>
            <span className="hidden sm:inline text-xs font-semibold text-slate-700">
              {user.name.split(' ')[0]}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10 py-2 z-40">
              <div className="border-b border-slate-100 px-4 py-2.5">
                <p className="text-xs font-semibold text-slate-900">{user.name}</p>
                <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
                <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                  {user.role === 'admin' ? (
                    <>
                      <Shield className="h-3 w-3" /> Super Admin
                    </>
                  ) : (
                    <>
                      <Code2 className="h-3 w-3" /> Developer ({user.team})
                    </>
                  )}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  navigate(
                    user.role === 'admin'
                      ? '/admin/settings'
                      : '/developer/settings'
                  );
                }}
                className="flex w-full items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Settings className="h-4 w-4 text-slate-400" />
                Workspace Settings
              </button>

              <button
                type="button"
                onClick={async () => {
                  setProfileOpen(false);
                  const target =
                    user.role === 'admin' ? '/login' : '/admin/login';
                  navigate(target, { replace: true });
                  await onLogout();
                }}
                className="flex w-full items-center gap-2.5 px-4 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50"
              >
                {user.role === 'admin' ? (
                  <>
                    <Code2 className="h-4 w-4" />
                    Switch to Developer Login
                  </>
                ) : (
                  <>
                    <Shield className="h-4 w-4" />
                    Switch to Admin Portal
                  </>
                )}
              </button>

              <div className="my-1 border-t border-slate-100" />

              <button
                type="button"
                onClick={async () => {
                  setProfileOpen(false);
                  const target =
                    user.role === 'admin' ? '/admin/login' : '/login';
                  navigate(target, { replace: true });
                  await onLogout();
                }}
                className="flex w-full items-center gap-2.5 px-4 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
