import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';

export interface ImportResultRow {
  entityKey: string;
  status: 'SUCCESS' | 'FAILED' | 'PENDING';
  rawResponse: unknown;
}

export interface ImportExecutionResult {
  importBatchRef: string;
  itemResults: ImportResultRow[];
  mbomResults: ImportResultRow[];
  cyclesDetected: number;
}

export interface ImportRecord {
  id: number;
  importBatchRef: string;
  entityType: string;
  entityKey: string;
  status: string;
  submittedBy: string;
  submittedAt: string;
}

export function useImportHistory() {
  return useQuery<ImportRecord[]>({ queryKey: ['import', 'history'], queryFn: () => api.get('/import/history') });
}

export function useExecuteImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<ImportExecutionResult>('/import/execute'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['import', 'history'] }),
  });
}
