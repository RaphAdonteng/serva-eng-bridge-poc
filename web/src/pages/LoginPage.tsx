import { useNavigate } from 'react-router-dom';
import { useAuthMutations, DEV_USERS } from '../lib/useAuth.js';
import { Button } from '../components/ui/Button.js';

export function LoginPage() {
  const { login } = useAuthMutations();
  const navigate = useNavigate();

  return (
    <div className="flex h-screen items-center justify-center bg-neutral-50 dark:bg-neutral-950">
      <div className="w-full max-w-sm rounded-md border border-neutral-200 bg-white p-8 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <h1 className="font-display text-lg font-semibold text-neutral-900 dark:text-white">Serva Engineering Bridge</h1>
        <p className="mt-1 text-sm text-neutral-500">Dev-mode sign-in — pick a role to continue.</p>
        <div className="mt-6 flex flex-col gap-2">
          {DEV_USERS.map((u) => (
            <Button
              key={u.email}
              variant="outline"
              className="justify-start"
              onClick={() => login.mutate(u.email, { onSuccess: () => navigate('/') })}
            >
              {u.label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
