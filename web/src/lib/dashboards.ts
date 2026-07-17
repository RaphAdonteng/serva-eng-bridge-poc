import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';

export interface AuditEntry {
  id: number;
  track: string;
  entityKey: string;
  action: string;
  actor: string;
  reason: string | null;
  createdAt: string;
}

export interface EngineeringDashboardData {
  statusBreakdown: { status: string; count: number }[];
  agingBreakdown: { bucket: string; count: number }[];
  importOutcome: { outcome: string; count: number }[];
  topReasons: { reason: string; count: number }[];
  activity: AuditEntry[];
}

export interface ManufacturingDashboardData {
  syncStatusBreakdown: { status: string; count: number }[];
  agingBreakdown: { bucket: string; count: number }[];
  itemBlockerCount: number;
  activity: AuditEntry[];
}

export interface AdminDashboardData {
  engineering: { statusBreakdown: { status: string; count: number }[]; importOutcome: { outcome: string; count: number }[] };
  manufacturing: { syncStatusBreakdown: { status: string; count: number }[]; itemBlockerCount: number };
  systemHealth: { lastIngestionAt: string | null; lastIngestionBatchId: string | null; lastImportAt: string | null; failedImportCount: number };
}

export function useEngineeringDashboard() {
  return useQuery<EngineeringDashboardData>({ queryKey: ['dashboards', 'engineering'], queryFn: () => api.get('/dashboards/engineering') });
}

export function useManufacturingDashboard() {
  return useQuery<ManufacturingDashboardData>({ queryKey: ['dashboards', 'manufacturing'], queryFn: () => api.get('/dashboards/manufacturing') });
}

export function useAdminDashboard() {
  return useQuery<AdminDashboardData>({ queryKey: ['dashboards', 'admin'], queryFn: () => api.get('/dashboards/admin') });
}
