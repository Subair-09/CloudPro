import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  PlusCircle,
  ClipboardList,
  Server,
  Terminal,
  Settings,
  HelpCircle,
  CheckSquare,
  Rocket,
  Users,
  SlidersHorizontal,
  FileText,
  X,
  ChevronLeft,
  ChevronRight,
  CloudCog,
  Activity,
  DollarSign,
  ShieldAlert,
} from 'lucide-react';
import { CloudProLogo } from './CloudProLogo';
import type { UserAccount } from '../../types/platform';

interface SidebarProps {
  user: UserAccount;
  collapsed: boolean;
  mobileOpen: boolean;
  pendingCount?: number;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
}

interface NavItem {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  badge?: number;
  matchExact?: boolean;
  matchSearch?: string;
}

export function Sidebar({
  user,
  collapsed,
  mobileOpen,
  pendingCount = 0,
  onToggleCollapse,
  onCloseMobile,
}: SidebarProps) {
  const location = useLocation();
  const isAdmin = user.role === 'admin';

  const developerItems: NavItem[] = [
    { label: 'Dashboard', to: '/developer', icon: LayoutDashboard, matchExact: true },
    { label: 'Request Infrastructure', to: '/developer/request', icon: PlusCircle },
    { label: 'My Requests', to: '/developer/requests', icon: ClipboardList },
    { label: 'My Infrastructure', to: '/developer/infrastructure', icon: Server },
    { label: 'Deployment Logs', to: '/developer/deployments', icon: Terminal },
  ];

  const adminItems: NavItem[] = [
    { label: 'Admin Dashboard', to: '/admin', icon: LayoutDashboard, matchExact: true },
    { label: 'All Requests', to: '/admin/requests', icon: ClipboardList, matchExact: true },
    {
      label: 'Pending Approvals',
      to: '/admin/requests?tab=Pending',
      icon: CheckSquare,
      badge: pendingCount > 0 ? pendingCount : undefined,
      matchSearch: '?tab=Pending',
    },
    { label: 'Deployments', to: '/admin/deployments', icon: Rocket },
    { label: 'Monitoring & Alerts', to: '/admin/monitoring', icon: Activity },
    { label: 'Cost Governance', to: '/admin/costs', icon: DollarSign },
    { label: 'Security Overview', to: '/admin/security', icon: ShieldAlert },
    { label: 'Users & Developers', to: '/admin/developers', icon: Users },
    { label: 'Infrastructure', to: '/admin/inventory', icon: Server },
    { label: 'Quotas & Policies', to: '/admin/quotas', icon: SlidersHorizontal },
    { label: 'Audit Logs', to: '/admin/audit-logs', icon: FileText },
  ];

  const secondaryItems: NavItem[] = [
    {
      label: 'Settings',
      to: isAdmin ? '/admin/settings' : '/developer/settings',
      icon: Settings,
    },
    {
      label: 'Help & Support',
      to: isAdmin ? '/admin/help' : '/developer/help',
      icon: HelpCircle,
    },
  ];

  const primaryItems = isAdmin ? adminItems : developerItems;

  const isNavActive = (item: NavItem) => {
    const [basePath, searchPart] = item.to.split('?');
    if (searchPart) {
      return (
        location.pathname === basePath &&
        location.search === `?${searchPart}`
      );
    }
    if (item.matchExact) {
      return location.pathname === basePath && !location.search;
    }
    return location.pathname.startsWith(basePath);
  };

  const renderNavLink = (item: NavItem) => {
    const Icon = item.icon;
    const active = isNavActive(item);
    return (
      <NavLink
        key={item.label}
        to={item.to}
        onClick={onCloseMobile}
        title={collapsed ? item.label : undefined}
        className={`group flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all ${
          active
            ? 'bg-blue-600 text-white shadow-sm shadow-blue-950/40'
            : 'text-slate-300 hover:bg-white/8 hover:text-white'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Icon className="h-4.5 w-4.5 shrink-0" />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </div>
        {!collapsed && item.badge !== undefined && (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white">
            {item.badge}
          </span>
        )}
      </NavLink>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0A1B47] text-white select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-5 border-b border-white/10">
        <CloudProLogo theme="dark" collapsed={collapsed} />
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden lg:inline-flex rounded-lg p-1.5 text-blue-200/70 hover:bg-white/10 hover:text-white"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Primary navigation */}
      <nav className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-0.5 custom-scrollbar">
        {primaryItems.map(renderNavLink)}

        <div className="my-3 border-t border-white/10" />

        {secondaryItems.map(renderNavLink)}
      </nav>

      {/* Bottom status / promo box */}
      {!collapsed && (
        <div className="mx-3 mb-3 rounded-2xl bg-gradient-to-br from-blue-600/35 to-blue-900/50 border border-blue-400/20 p-3.5 text-center">
          <div className="mx-auto mb-1.5 flex h-8 w-8 items-center justify-center rounded-xl bg-blue-500/25 text-blue-200">
            <CloudCog className="h-4.5 w-4.5" />
          </div>
          <p className="text-xs font-semibold text-white">
            {isAdmin ? 'AWS Control Plane' : 'Build Faster, Deploy Smarter'}
          </p>
          <p className="mt-0.5 text-[11px] text-blue-200/80">
            {isAdmin
              ? 'Terraform • CloudWatch • IAM'
              : 'Your cloud. Your control.'}
          </p>
        </div>
      )}

      {/* Bottom user profile strip */}
      <div className="border-t border-white/10 px-3 py-3">
        <div className="flex items-center gap-3 rounded-xl px-2 py-1.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white ring-2 ring-blue-400/30">
            {user.avatarInitials}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-white">
                {user.name}
              </p>
              <p className="truncate text-[11px] text-blue-200/75">
                {isAdmin ? 'Platform Admin' : user.team}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop fixed/collapsible sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-68 max-w-[85vw] h-full shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
