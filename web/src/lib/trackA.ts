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

export const REVISION_DISPOSITIONS = ['no_impact', 'use_up_stock', 'scrap', 'send_for_rework'] as const;
export type RevisionDisposition = (typeof REVISION_DISPOSITIONS)[number];

export const REVISION_DISPOSITION_LABELS: Record<RevisionDisposition, string> = {
  no_impact: 'No Impact',
  use_up_stock: 'Use Up Stock',
  scrap: 'Scrap',
  send_for_rework: 'Send for Rework',
};

export const REWORK_REFERENCE_TYPES = ['work_order', 'outside_process_po'] as const;
export type ReworkReferenceType = (typeof REWORK_REFERENCE_TYPES)[number];

export const REWORK_REFERENCE_TYPE_LABELS: Record<ReworkReferenceType, string> = {
  work_order: 'Work Order',
  outside_process_po: 'Outside-Process PO',
};

export const NOTIFIABLE_ROLES = ['engineer', 'manufacturer', 'admin', 'sales'] as const;

export interface RevisionDispositionEntry {
  id: number;
  partNumber: string;
  disposition: RevisionDisposition;
  reason: string | null;
  ncrLocation: string | null;
  reworkReferenceType: ReworkReferenceType | null;
  reworkReferenceNumber: string | null;
  notifyRoles: string[];
  decidedBy: string;
  decidedAt: string;
}

export function useRevisionDispositionHistory(partNumber: string | undefined) {
  return useQuery<RevisionDispositionEntry[]>({
    queryKey: ['track-a', 'revision-disposition', partNumber],
    queryFn: () => api.get(`/track-a/items/${encodeURIComponent(partNumber!)}/revision-disposition`),
    enabled: Boolean(partNumber),
  });
}

export interface RecordRevisionDispositionInput {
  partNumber: string;
  disposition: RevisionDisposition;
  reason?: string;
  ncrLocation?: string;
  reworkReferenceType?: ReworkReferenceType;
  reworkReferenceNumber?: string;
  notifyRoles?: string[];
}

export function useRecordRevisionDisposition() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ partNumber, ...body }: RecordRevisionDispositionInput) => api.post(`/track-a/items/${encodeURIComponent(partNumber)}/revision-disposition`, body),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['track-a', 'revision-disposition', variables.partNumber] });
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
