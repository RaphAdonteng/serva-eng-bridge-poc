import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LayoutDashboard, ListChecks, Settings, LogOut } from 'lucide-react';
import { useAuth } from '../lib/useAuth.js';
import { cn } from '../lib/cn.js';

const NAV_BY_ROLE: Record<string, { to: string; label: string; icon: typeof LayoutDashboard }[]> = {
  engineer: [
    { to: '/engineering', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/engineering/queue', label: 'Item Review', icon: ListChecks },
  ],
  manufacturer: [
    { to: '/manufacturing', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/manufacturing/queue', label: 'EBOM/MBOM Alignment', icon: ListChecks },
  ],
  admin: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/engineering/queue', label: 'Item Review', icon: ListChecks },
    { to: '/manufacturing/queue', label: 'EBOM/MBOM Alignment', icon: ListChecks },
    { to: '/admin/config', label: 'Configuration', icon: Settings },
  ],
};

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  if (!user) return null;
  const primaryRole = user.roles.includes('admin') ? 'admin' : user.roles[0];
  const navItems = NAV_BY_ROLE[primaryRole] ?? [];

  return (
    <div className="flex h-screen flex-col bg-neutral-50 dark:bg-neutral-950">
      <header className="flex h-14 items-center justify-between border-b border-neutral-200 bg-primary-700 px-5 dark:border-neutral-800">
        <div className="flex items-center gap-3">
          <span className="font-display text-base font-semibold text-white">Serva Engineering Bridge</span>
          <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-white/90">
            {primaryRole}
          </span>
        </div>
        <div className="flex items-center gap-3 text-sm text-white/90">
          <span>{user.displayName}</span>
          <button
            className="flex items-center gap-1 rounded-sm px-2 py-1 hover:bg-white/10"
            onClick={() => logout.mutate(undefined, { onSuccess: () => navigate('/login') })}
          >
            <LogOut className="h-3.5 w-3.5" /> Switch user
          </button>
        </div>
      </header>
      <div className="flex flex-1 overflow-hidden">
        <nav className="flex w-56 shrink-0 flex-col gap-1 border-r border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2 rounded-sm px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
                  isActive && 'bg-primary-100 text-primary-700 dark:bg-neutral-800 dark:text-white',
                )
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
