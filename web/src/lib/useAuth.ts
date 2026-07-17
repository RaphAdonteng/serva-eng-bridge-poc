import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';

export type RoleName = 'engineer' | 'manufacturer' | 'admin';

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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: AUTH_ME_KEY }),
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

export const DEV_USERS: { email: string; label: string; role: RoleName }[] = [
  { email: 'engineer@servagroup.com', label: 'Engineer (Dev)', role: 'engineer' },
  { email: 'manufacturer@servagroup.com', label: 'Manufacturer (Dev)', role: 'manufacturer' },
  { email: 'admin@servagroup.com', label: 'Admin (Dev)', role: 'admin' },
];
