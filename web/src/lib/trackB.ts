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

export interface TrackBDetail extends TrackBClassification {
  lineDiff: LineDiffEntry[];
  draftMbom: DraftMbom | null;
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
  action: 'Manually Deferred' | 'Resume Review';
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
