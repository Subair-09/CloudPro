import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { requestService } from '../../services/requestService';
import type { NotificationItem } from '../../types/platform';
import { formatRelativeTime } from '../../utils/formatters';
import { Sidebar } from './Sidebar';
import { TopNav } from './TopNav';

export function AppShell() {
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    if (!user) return;
    let active = true;

    async function loadChromeData() {
      if (!user) return;
      try {
        const reqs =
          user.role === 'admin'
            ? await requestService.listAllRequests()
            : await requestService.listMyRequests();
        if (!active) return;

        if (user.role === 'admin') {
          const pending = reqs.filter(
            (r) =>
              r.approvalStatus === 'PENDING_APPROVAL' ||
              r.approvalStatus === 'PENDING' ||
              r.status === 'Pending Approval' ||
              r.status === 'Pending'
          );
          setPendingCount(pending.length);
          setNotifications(
            pending.slice(0, 5).map((r) => ({
              id: `notif-${r.id}`,
              title: `Pending Request #${r.id}`,
              description: `${r.requesterName} requested ${r.resourceName} (${r.resourceType}) in ${r.environment}.`,
              timestamp: formatRelativeTime(r.submittedAt),
              read: false,
              targetRole: 'admin',
              linkTo: `/admin/requests?tab=Pending`,
            }))
          );
        } else {
          setNotifications(
            reqs.slice(0, 5).map((r) => ({
              id: `notif-${r.id}`,
              title: `Request #${r.id} — ${r.status}`,
              description: `${r.resourceName} (${r.resourceType}) in ${r.environment}`,
              timestamp: formatRelativeTime(r.updatedAt),
              read: r.status === 'Pending',
              targetRole: 'developer',
              linkTo: `/developer/requests/${r.id}`,
            }))
          );
        }
      } catch {
        // Keep shell responsive if transient request fails
      }
    }

    loadChromeData();
    const interval = setInterval(loadChromeData, 10000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [user]);

  if (!user) return null;

  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar
        user={user}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        pendingCount={pendingCount}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopNav
          user={user}
          notifications={notifications}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onMarkAllRead={handleMarkAllRead}
          onLogout={logout}
        />

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
