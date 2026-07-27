import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';

export interface AcumaticaItemRow {
  itemNumber: string;
  description: string | null;
  revision: string | null;
  itemClass: string | null;
  postingClass: string | null;
  uom: string | null;
  branch: string | null;
  activeStatus: string | null;
  sourceMode: string;
  hasMbom: boolean;
}

export interface AcumaticaItemDetail extends AcumaticaItemRow {
  mbomLines: { componentItemNumber: string; quantityPer: string | null; uom: string | null; mbomRevision: string | null }[];
}

export function useAcumaticaItems(search: string) {
  return useQuery<AcumaticaItemRow[]>({
    queryKey: ['acumatica', 'items', search],
    queryFn: () => api.get(`/acumatica/items${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  });
}

export function useAcumaticaItemDetail(itemNumber: string | null) {
  return useQuery<AcumaticaItemDetail>({
    queryKey: ['acumatica', 'items', 'detail', itemNumber],
    queryFn: () => api.get(`/acumatica/items/${encodeURIComponent(itemNumber!)}`),
    enabled: Boolean(itemNumber),
  });
}

export function useCreateAcumaticaItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemNumber, branch }: { itemNumber: string; branch: string }) => api.post(`/acumatica/items/${encodeURIComponent(itemNumber)}/create`, { branch }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['acumatica'] });
      queryClient.invalidateQueries({ queryKey: ['ebom-builder'] });
    },
  });
}

export interface AcumaticaMbomSummary {
  parentItemNumber: string;
  description: string | null;
  branch: string | null;
  mbomId: string;
  mbomRevision: string | null;
  componentCount: number;
}

export function useAcumaticaMboms(search: string) {
  return useQuery<AcumaticaMbomSummary[]>({
    queryKey: ['acumatica', 'mboms', search],
    queryFn: () => api.get(`/acumatica/mboms${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  });
}

export function useCreateAcumaticaMbom() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemNumber, branch }: { itemNumber: string; branch: string }) => api.post(`/acumatica/items/${encodeURIComponent(itemNumber)}/create-mbom`, { branch }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['acumatica'] });
      queryClient.invalidateQueries({ queryKey: ['ebom-builder'] });
    },
  });
}

export interface MbomPushStatus {
  lastPushedAt: string | null;
  hasLocalChangesSincePush: boolean;
}

export function useMbomPushStatus(itemNumber: string | undefined, branch: string) {
  return useQuery<MbomPushStatus>({
    queryKey: ['acumatica', 'push-status', itemNumber, branch],
    queryFn: () => api.get(`/acumatica/items/${encodeURIComponent(itemNumber!)}/push-status?branch=${encodeURIComponent(branch)}`),
    enabled: Boolean(itemNumber && branch),
  });
}
