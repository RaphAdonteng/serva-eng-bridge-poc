import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';

export interface ItemAttributesShape {
  itemClass: string | null;
  postingClass: string | null;
  type: string | null;
  isKit: boolean;
  valuationMethod: string | null;
  taxCategory: string | null;
  lotSerialClass: string | null;
  baseUnit: string | null;
  salesUnit: string | null;
  purchaseUnit: string | null;
  revisionNumber: string | null;
}

export interface ItemClassification {
  partNumber: string;
  itemId: string;
  description: string;
  uom: string | null;
  original: { description: string; uom: string | null };
  hasOverride: boolean;
  attributes: ItemAttributesShape;
  deltaStatus: string | null;
  isCandidate: boolean;
  matchedRules: string[];
  acumaticaMatch: { description: string | null; revision: string | null } | null;
  mismatchDetails: string[];
  latestDecision:
    | { status: string; assignedReviewer: string | null; decisionReason: string | null; followUpDate: string | null; ownerOrQuestion: string | null; readyForManufacturingAt: string | null }
    | null;
}

export interface BomComparisonSummary {
  status: string;
  ebomRevision: string | null;
  lineDiff: { componentPartNumber: string; inEbom: boolean; inMbom: boolean; ebomQty: number | null; mbomQty: number | null; qtyMismatch: boolean }[];
}

export interface ItemLookupResult extends ItemClassification {
  bomComparison: BomComparisonSummary | null;
}

export interface ItemRevisionEntry {
  batchId: string;
  sourceDate: string;
  status: string;
  fieldDiffs: unknown;
}

export const DECISIONS = ['Approve', 'Reject', 'Defer', 'Needs Clarification', 'Promote Exception'] as const;

export function useCandidateQueue() {
  return useQuery<ItemClassification[]>({ queryKey: ['track-a', 'candidates'], queryFn: () => api.get('/track-a/candidates') });
}

export function useExcludedQueue() {
  return useQuery<ItemClassification[]>({ queryKey: ['track-a', 'excluded'], queryFn: () => api.get('/track-a/excluded') });
}

export function useItemLookup(partNumber: string | undefined) {
  return useQuery<ItemLookupResult>({
    queryKey: ['track-a', 'lookup', partNumber],
    queryFn: () => api.get(`/track-a/lookup/${encodeURIComponent(partNumber!)}`),
    enabled: Boolean(partNumber),
    retry: false,
  });
}

export function useItemRevisionHistory(partNumber: string | undefined) {
  return useQuery<ItemRevisionEntry[]>({
    queryKey: ['track-a', 'revisions', partNumber],
    queryFn: () => api.get(`/track-a/revisions/${encodeURIComponent(partNumber!)}`),
    enabled: Boolean(partNumber),
  });
}

export function useUpdateItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ partNumber, ...body }: { partNumber: string; description?: string; uom?: string }) => api.put(`/track-a/items/${encodeURIComponent(partNumber)}`, body),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['track-a'] });
      queryClient.invalidateQueries({ queryKey: ['track-a', 'lookup', variables.partNumber] });
    },
  });
}

export function useMarkReadyForManufacturing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (partNumber: string) => api.post('/track-a/ready-for-manufacturing', { partNumber }),
    onSuccess: (_data, partNumber) => {
      queryClient.invalidateQueries({ queryKey: ['track-a'] });
      queryClient.invalidateQueries({ queryKey: ['track-a', 'lookup', partNumber] });
      queryClient.invalidateQueries({ queryKey: ['track-b'] });
    },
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
