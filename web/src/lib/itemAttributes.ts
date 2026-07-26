import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';

export const VALUATION_METHODS = ['Average', 'Specific'] as const;

export interface DerivedDefaults {
  itemClass: string;
  lotSerialClass: string;
}

export function useDerivedDefaults(valuationMethod: string | undefined) {
  return useQuery<DerivedDefaults>({
    queryKey: ['track-a', 'attributes', 'derive-defaults', valuationMethod],
    queryFn: () => api.get(`/track-a/attributes/derive-defaults?valuationMethod=${encodeURIComponent(valuationMethod ?? '')}`),
  });
}

export interface ItemAttributesInput {
  itemClass?: string;
  postingClass?: string;
  type?: string;
  isKit?: boolean;
  valuationMethod?: string;
  taxCategory?: string;
  lotSerialClass?: string;
  baseUnit?: string;
  salesUnit?: string;
  purchaseUnit?: string;
  revisionNumber?: string;
}

export function useUpdateItemAttributes() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ partNumber, ...body }: ItemAttributesInput & { partNumber: string }) => api.put(`/track-a/attributes/${encodeURIComponent(partNumber)}`, body),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['track-a'] });
      queryClient.invalidateQueries({ queryKey: ['track-a', 'lookup', variables.partNumber] });
    },
  });
}
