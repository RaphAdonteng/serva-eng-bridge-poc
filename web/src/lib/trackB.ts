import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';

export interface BomLine {
  parentPartNumber: string;
  componentPartNumber: string;
  bomSequence: string;
  quantityPer: string;
  isZeroQty: boolean;
  uom: string | null;
}

export interface TrackBClassification {
  parentPartNumber: string;
  branch: string;
  status: string;
  detail: Record<string, unknown>;
  ebomLines: BomLine[];
  mbomLines: unknown[];
  ebomRevision: string | null;
  latestDecision: { reason: string | null; followUpDate: string | null; actor: string } | null;
}

export interface LineDiffEntry {
  componentPartNumber: string;
  inEbom: boolean;
  inMbom: boolean;
  ebomQty: number | null;
  mbomQty: number | null;
  qtyMismatch: boolean;
}

export interface DraftMbom {
  parentPartNumber: string;
  branch: string;
  ebomRevision: string | null;
  lines: { parentPartNumber: string; componentPartNumber: string; qtyPer: number; uom: string | null; ebomRevision: string | null }[];
}

export type ExportReadiness = 'ready' | 'not_ready';

export interface TrackBDetail extends TrackBClassification {
  lineDiff: LineDiffEntry[];
  draftMbom: DraftMbom | null;
  exportReadiness: ExportReadiness;
}

export interface BomRevisionEntry {
  batchId: string;
  sourceDate: string;
  status: string;
  matchProvenance: string;
  matchConfidence: string | null;
  fieldDiffs: unknown;
}

export interface ManufacturingStep {
  id: number;
  parentPartNumber: string;
  branch: string;
  operationSequence: string;
  workCenter: string;
  description: string | null;
  setupRunMinutes: string | null;
  createdBy: string;
  createdAt: string;
}

export function useTrackBQueue() {
  return useQuery<TrackBClassification[]>({ queryKey: ['track-b', 'queue'], queryFn: () => api.get('/track-b/queue') });
}

export function useTrackBDetail(parentPartNumber: string | undefined) {
  return useQuery<TrackBDetail>({
    queryKey: ['track-b', 'parent', parentPartNumber],
    queryFn: () => api.get(`/track-b/parent/${encodeURIComponent(parentPartNumber!)}`),
    enabled: Boolean(parentPartNumber),
  });
}

export interface RecordTrackBDecisionInput {
  parentPartNumber: string;
  action: 'Manually Deferred' | 'Resume Review' | 'Ready for Export' | 'Not Ready';
  reason?: string;
  followUpDate?: string;
}

export function useRecordTrackBDecision() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RecordTrackBDecisionInput) => api.post('/track-b/decisions', input),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['track-b'] });
      queryClient.invalidateQueries({ queryKey: ['track-b', 'parent', variables.parentPartNumber] });
      queryClient.invalidateQueries({ queryKey: ['dashboards'] });
    },
  });
}

export function useBomRevisionHistory(parentPartNumber: string | undefined) {
  return useQuery<BomRevisionEntry[]>({
    queryKey: ['track-b', 'revisions', parentPartNumber],
    queryFn: () => api.get(`/track-b/revisions/${encodeURIComponent(parentPartNumber!)}`),
    enabled: Boolean(parentPartNumber),
  });
}

export function useManufacturingSteps(parentPartNumber: string | undefined) {
  return useQuery<ManufacturingStep[]>({
    queryKey: ['track-b', 'manufacturing-steps', parentPartNumber],
    queryFn: () => api.get(`/track-b/manufacturing-steps/${encodeURIComponent(parentPartNumber!)}`),
    enabled: Boolean(parentPartNumber),
  });
}

export interface AddManufacturingStepInput {
  parentPartNumber: string;
  operationSequence: string;
  workCenter: string;
  description?: string;
  setupRunMinutes?: number;
}

export function useAddManufacturingStep() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ parentPartNumber, ...body }: AddManufacturingStepInput) => api.post(`/track-b/manufacturing-steps/${encodeURIComponent(parentPartNumber)}`, body),
    onSuccess: (_data, variables) => queryClient.invalidateQueries({ queryKey: ['track-b', 'manufacturing-steps', variables.parentPartNumber] }),
  });
}

export function useRemoveManufacturingStep() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.delete(`/track-b/manufacturing-steps/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['track-b', 'manufacturing-steps'] }),
  });
}
