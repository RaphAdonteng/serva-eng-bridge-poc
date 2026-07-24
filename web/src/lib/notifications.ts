import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';

export interface NotificationEntry {
  id: number;
  type: string;
  entityType: string;
  entityKey: string;
  message: string;
  read: boolean;
  createdAt: string;
}

const NOTIFICATIONS_KEY = ['notifications'] as const;

export function useNotifications() {
  return useQuery<NotificationEntry[]>({
    queryKey: NOTIFICATIONS_KEY,
    queryFn: () => api.get('/notifications'),
    refetchInterval: 30_000,
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.post(`/notifications/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  });
}
