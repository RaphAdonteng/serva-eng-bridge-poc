import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';

export interface OpenQuestion {
  id: string;
  area: string;
  question: string;
  currentAssumption: string;
  status: 'unresolved' | 'assumption-documented';
}

export interface FieldMappingConfigRow {
  id: number;
  entityType: string;
  sourceField: string | null;
  targetField: string;
  defaultValue: string | null;
  requirementLevel: string;
  active: boolean;
}

export function useOpenQuestions() {
  return useQuery<OpenQuestion[]>({ queryKey: ['admin', 'open-questions'], queryFn: () => api.get('/admin/open-questions') });
}

export function useFieldMappingConfig() {
  return useQuery<FieldMappingConfigRow[]>({ queryKey: ['admin', 'field-mapping'], queryFn: () => api.get('/admin/field-mapping') });
}

export function useUpdateFieldMapping() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: number; defaultValue?: string; requirementLevel?: string; active?: boolean }) => api.put(`/admin/field-mapping/${id}`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'field-mapping'] }),
  });
}
