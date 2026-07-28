import { useNavigate } from 'react-router-dom';
import { Compass, Factory, ShieldCheck, Handshake, Sun, Moon } from 'lucide-react';
import { useAuthMutations, DEV_USERS, type RoleName } from '../lib/useAuth.js';
import { useTheme } from '../lib/useTheme.js';

const ROLE_ICON: Record<RoleName, typeof Compass> = {
  engineer: Compass,
  manufacturer: Factory,
  admin: ShieldCheck,
  sales: Handshake,
};

export function LoginPage() {
  const { login } = useAuthMutations();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="relative flex h-screen items-center justify-center">
      <button
        type="button"
        aria-label="Toggle theme"
        onClick={toggleTheme}
        className="absolute right-6 top-6 flex h-10 w-10 items-center justify-center rounded-xl text-neutral-500 transition-colors hover:bg-white/60 dark:text-neutral-400 dark:hover:bg-white/5"
      >
        {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <div className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-floating dark:bg-neutral-900">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-600 font-display text-base font-bold text-white">
          SB
        </div>
        <h1 className="mt-4 font-display text-lg font-semibold text-neutral-900 dark:text-white">Serva Engineering Bridge</h1>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">Dev-mode sign-in — pick a role to continue.</p>
        <div className="mt-6 flex flex-col gap-2">
          {DEV_USERS.map((u) => {
            const Icon = ROLE_ICON[u.role];
            return (
              <button
                key={u.email}
                onClick={() => login.mutate(u.email, { onSuccess: () => navigate('/') })}
                className="group flex items-center gap-3 rounded-xl border border-neutral-200 px-4 py-3 text-left transition-colors hover:border-primary-500 hover:bg-primary-50 dark:border-neutral-700 dark:hover:border-primary-500 dark:hover:bg-primary-600/10"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-500 transition-colors group-hover:bg-primary-100 group-hover:text-primary-700 dark:bg-neutral-800 dark:text-neutral-400 dark:group-hover:bg-primary-600/20 dark:group-hover:text-primary-100">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-medium text-neutral-800 dark:text-neutral-100">{u.name}</div>
                  <div className="text-xs capitalize text-neutral-400">{u.role}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
