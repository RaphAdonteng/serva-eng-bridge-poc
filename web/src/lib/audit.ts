import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';

export interface AuditLogEntry {
  id: number;
  track: string;
  entityType: string;
  entityKey: string;
  action: string;
  actor: string;
  reason: string | null;
  followUpDate: string | null;
  ownerOrQuestion: string | null;
  createdAt: string;
}

export function useAuditLog() {
  return useQuery<AuditLogEntry[]>({ queryKey: ['audit'], queryFn: () => api.get('/audit') });
}
