import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, ListChecks, Settings, LogOut, Search, Bell, ChevronDown, ChevronLeft, ChevronRight, Sun, Moon, ScrollText, UploadCloud, GitBranch, Database } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useAuth } from '../lib/useAuth.js';
import { useTheme } from '../lib/useTheme.js';
import { useNotifications, useMarkNotificationRead, useMarkAllNotificationsRead } from '../lib/notifications.js';
import { cn } from '../lib/cn.js';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from './ui/DropdownMenu.js';

const SIDEBAR_COLLAPSED_KEY = 'serva-bridge-sidebar-collapsed';

const NAV_BY_ROLE: Record<string, { to: string; label: string; icon: typeof LayoutDashboard }[]> = {
  engineer: [
    { to: '/engineering', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/engineering/queue', label: 'Item Review', icon: ListChecks },
    { to: '/acumatica', label: 'Acumatica', icon: Database },
  ],
  manufacturer: [
    { to: '/manufacturing', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/manufacturing/queue', label: 'EBOM/MBOM Alignment', icon: ListChecks },
    { to: '/manufacturing/ebom-builder', label: 'EBOM → MBOM Builder', icon: GitBranch },
    { to: '/acumatica', label: 'Acumatica', icon: Database },
  ],
  admin: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/engineering/queue', label: 'Item Review', icon: ListChecks },
    { to: '/manufacturing/queue', label: 'EBOM/MBOM Alignment', icon: ListChecks },
    { to: '/manufacturing/ebom-builder', label: 'EBOM → MBOM Builder', icon: GitBranch },
    { to: '/acumatica', label: 'Acumatica', icon: Database },
  ],
};

const SYSTEM_NAV_BY_ROLE: Record<string, { to: string; label: string; icon: typeof LayoutDashboard }[]> = {
  engineer: [{ to: '/audit-log', label: 'Audit Log', icon: ScrollText }],
  manufacturer: [{ to: '/audit-log', label: 'Audit Log', icon: ScrollText }],
  admin: [
    { to: '/admin/config', label: 'Configuration', icon: Settings },
    { to: '/admin/import', label: 'Import Execution', icon: UploadCloud },
    { to: '/audit-log', label: 'Audit Log', icon: ScrollText },
  ],
};

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return (parts[0]?.[0] ?? '').concat(parts[1]?.[0] ?? '').toUpperCase();
}

function NotificationBell() {
  const { data: items } = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const unreadCount = items?.filter((n) => !n.read).length ?? 0;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Notifications"
          className="relative flex h-10 w-10 items-center justify-center rounded-xl text-neutral-500 transition-colors hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-danger text-[9px] font-semibold text-white">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-80 p-0">
        <div className="flex items-center justify-between px-3 py-2.5">
          <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">Notifications</span>
          {unreadCount > 0 && (
            <button className="text-xs font-medium text-primary-600 hover:underline" onClick={() => markAllRead.mutate()}>
              Mark all read
            </button>
          )}
        </div>
        <DropdownMenuSeparator className="my-0" />
        <div className="max-h-80 space-y-1 overflow-y-auto p-1.5">
          {items && items.length > 0 ? (
            items.map((n) => (
              <button
                key={n.id}
                onClick={() => !n.read && markRead.mutate(n.id)}
                className={cn(
                  'flex w-full items-start gap-2 rounded-lg px-2.5 py-2.5 text-left text-xs transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800',
                  !n.read && 'bg-primary-50 dark:bg-primary-600/10',
                )}
              >
                {!n.read && <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary-600" />}
                <span className={cn('flex-1', n.read && 'pl-3.5 text-neutral-500 dark:text-neutral-400', !n.read && 'text-neutral-800 dark:text-neutral-100')}>
                  {n.message}
                  <div className="mt-1 text-[11px] text-neutral-400">{formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}</div>
                </span>
              </button>
            ))
          ) : (
            <p className="px-2.5 py-4 text-center text-xs text-neutral-400">No notifications yet.</p>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NavItem({ to, label, icon: Icon, collapsed }: { to: string; label: string; icon: typeof LayoutDashboard; collapsed?: boolean }) {
  return (
    <NavLink
      to={to}
      end={to === '/engineering' || to === '/manufacturing' || to === '/admin'}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-neutral-600 transition-colors hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
          collapsed && 'justify-center px-0',
          isActive && 'bg-primary-600 text-white shadow-card hover:bg-primary-600 dark:bg-primary-600 dark:hover:bg-primary-600',
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && label}
    </NavLink>
  );
}

export function AppShell() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1');

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
      return next;
    });
  }

  // Hard navigation, not react-router's navigate(): logout must land on a completely fresh app boot
  // (fresh QueryClient, no chance of a stale cached user racing the redirect and bouncing back).
  const switchUser = () => logout.mutate(undefined, { onSuccess: () => (window.location.href = '/login') });

  if (!user) return null;
  const primaryRole = user.roles.includes('admin') ? 'admin' : user.roles[0];
  const navItems = NAV_BY_ROLE[primaryRole] ?? [];
  const systemNavItems = SYSTEM_NAV_BY_ROLE[primaryRole] ?? [];

  return (
    <div className="flex h-screen items-stretch p-3">
      <div className="flex w-full overflow-hidden rounded-3xl bg-white shadow-floating dark:bg-neutral-900">
        <aside className={cn('flex shrink-0 flex-col border-r border-neutral-100 transition-[width] duration-200 dark:border-neutral-800', collapsed ? 'w-[4.5rem]' : 'w-64')}>
          <div className={cn('flex h-16 items-center gap-2.5 px-5', collapsed && 'justify-center px-0')}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-600 font-display text-sm font-bold text-white">
              SB
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate font-display text-sm font-semibold text-neutral-900 dark:text-white">Serva Bridge</div>
                <div className="truncate text-[11px] uppercase tracking-wide text-neutral-400">{primaryRole}</div>
              </div>
            )}
            {!collapsed && (
              <button
                type="button"
                aria-label="Collapse sidebar"
                onClick={toggleCollapsed}
                className="shrink-0 rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
          </div>
          {collapsed && (
            <div className="flex justify-center pb-1">
              <button
                type="button"
                aria-label="Expand sidebar"
                onClick={toggleCollapsed}
                className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-3 pb-4 pt-2">
            {!collapsed && <div className="px-2.5 pb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">Main menu</div>}
            <nav className="flex flex-col gap-1">
              {navItems.map((item) => (
                <NavItem key={item.to} {...item} collapsed={collapsed} />
              ))}
            </nav>

            {systemNavItems.length > 0 && (
              <>
                {collapsed ? (
                  <div className="mx-2 mt-3 border-t border-neutral-100 pt-3 dark:border-neutral-800" />
                ) : (
                  <div className="mt-5 px-2.5 pb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">System</div>
                )}
                <nav className="flex flex-col gap-1">
                  {systemNavItems.map((item) => (
                    <NavItem key={item.to} {...item} collapsed={collapsed} />
                  ))}
                </nav>
              </>
            )}
          </div>

          <div className="border-t border-neutral-100 p-3 dark:border-neutral-800">
            <button
              title={collapsed ? 'Switch user' : undefined}
              className={cn(
                'flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-danger dark:text-neutral-400 dark:hover:bg-neutral-800',
                collapsed && 'justify-center px-0',
              )}
              onClick={switchUser}
            >
              <LogOut className="h-4 w-4 shrink-0" /> {!collapsed && 'Switch user'}
            </button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-neutral-100 px-6 dark:border-neutral-800">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                placeholder="Search item or parent number…"
                className="h-10 w-full rounded-xl border border-neutral-200 bg-neutral-50 pl-9 pr-3 text-sm text-neutral-700 placeholder:text-neutral-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
              />
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                aria-label="Toggle theme"
                onClick={toggleTheme}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-neutral-500 transition-colors hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <NotificationBell />

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="flex items-center gap-2 rounded-xl py-1.5 pl-1.5 pr-2.5 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-100 text-xs font-semibold text-primary-700 dark:bg-neutral-700 dark:text-white">
                      {initials(user.displayName)}
                    </div>
                    <span className="text-left leading-tight">
                      <span className="block text-sm font-semibold text-neutral-800 dark:text-neutral-100">{user.displayName}</span>
                      <span className="block text-[11px] capitalize text-neutral-400">{primaryRole}</span>
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-neutral-400" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuLabel>{user.email}</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={switchUser}>
                    <LogOut className="h-4 w-4" /> Switch user
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          <main className="flex-1 overflow-y-auto bg-neutral-50/60 p-6 dark:bg-neutral-950/40">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
