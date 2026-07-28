import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';

export type RoleName = 'engineer' | 'manufacturer' | 'admin' | 'sales';

export interface AuthenticatedUser {
  id: number;
  email: string;
  displayName: string;
  roles: RoleName[];
  permissions: string[];
}

const AUTH_ME_KEY = ['auth', 'me'] as const;
const fetchMe = () => api.get<AuthenticatedUser>('/auth/me');

export function useAuthMutations() {
  const queryClient = useQueryClient();

  const login = useMutation({
    mutationFn: (email: string) => api.post('/auth/dev-login', { email }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: AUTH_ME_KEY }),
  });

  const logout = useMutation({
    mutationFn: () => api.post('/auth/logout'),
    // Clear synchronously (not invalidateQueries, which only schedules a background refetch) so the
    // cached user is already gone by the time the caller's onSuccess navigates to /login — otherwise
    // the still-stale cached user bounces the login route straight back to the dashboard.
    onSuccess: () => queryClient.removeQueries({ queryKey: AUTH_ME_KEY }),
  });

  return { login, logout };
}

export function useAuth() {
  const query = useQuery<AuthenticatedUser>({
    queryKey: AUTH_ME_KEY,
    queryFn: fetchMe,
    retry: false,
    staleTime: Infinity,
  });
  const { login, logout } = useAuthMutations();

  return { user: query.data, isLoading: query.isLoading, isError: query.isError, login, logout };
}

export const DEV_USERS: { email: string; name: string; role: RoleName }[] = [
  { email: 'engineer@servagroup.com', name: 'James Mitchell', role: 'engineer' },
  { email: 'manufacturer@servagroup.com', name: 'Sarah Chen', role: 'manufacturer' },
  { email: 'admin@servagroup.com', name: 'Michael Torres', role: 'admin' },
  { email: 'sales@servagroup.com', name: 'Dana Whitfield', role: 'sales' },
];
