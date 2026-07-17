import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';

export interface ItemClassification {
  partNumber: string;
  itemId: string;
  description: string;
  uom: string | null;
  deltaStatus: string | null;
  isCandidate: boolean;
  matchedRules: string[];
  acumaticaMatch: { description: string | null; revision: string | null } | null;
  mismatchDetails: string[];
  latestDecision: { status: string; assignedReviewer: string | null; decisionReason: string | null; followUpDate: string | null; ownerOrQuestion: string | null } | null;
}

export const DECISIONS = ['Approve', 'Reject', 'Defer', 'Needs Clarification', 'Promote Exception'] as const;

export function useCandidateQueue() {
  return useQuery<ItemClassification[]>({ queryKey: ['track-a', 'candidates'], queryFn: () => api.get('/track-a/candidates') });
}

export function useExcludedQueue() {
  return useQuery<ItemClassification[]>({ queryKey: ['track-a', 'excluded'], queryFn: () => api.get('/track-a/excluded') });
}

export function useItemLookup(partNumber: string | undefined) {
  return useQuery<ItemClassification>({
    queryKey: ['track-a', 'lookup', partNumber],
    queryFn: () => api.get(`/track-a/lookup/${encodeURIComponent(partNumber!)}`),
    enabled: Boolean(partNumber),
    retry: false,
  });
}

export interface RecordDecisionInput {
  partNumber: string;
  decision: (typeof DECISIONS)[number];
  reason?: string;
  followUpDate?: string;
  ownerOrQuestion?: string;
}

export function useRecordDecision() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RecordDecisionInput) => api.post('/track-a/decisions', input),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['track-a'] });
      queryClient.invalidateQueries({ queryKey: ['track-a', 'lookup', variables.partNumber] });
      queryClient.invalidateQueries({ queryKey: ['dashboards'] });
    },
  });
}

export interface ExportResult {
  csv: string;
  includedCount: number;
  skipped: { partNumber: string; missingFields: string[] }[];
}

export function useExportPreview() {
  return useMutation({ mutationFn: () => api.get<ExportResult>('/track-a/export') });
}
