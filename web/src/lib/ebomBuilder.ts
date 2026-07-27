import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';
import type { TreeNodeData } from '../components/ui/Tree.js';

export interface BranchOption {
  code: string;
  name: string;
}

export function useBranches() {
  return useQuery<BranchOption[]>({ queryKey: ['ebom-builder', 'branches'], queryFn: () => api.get('/ebom-builder/branches') });
}

export interface EbomRootOption {
  partNumber: string;
  description: string | null;
  componentCount: number;
}

export function useEbomRoots() {
  return useQuery<EbomRootOption[]>({ queryKey: ['ebom-builder', 'roots'], queryFn: () => api.get('/ebom-builder/roots') });
}

export function useEbomTree(rootPartNumber: string | undefined, branch: string) {
  return useQuery<TreeNodeData>({
    queryKey: ['ebom-builder', 'tree', rootPartNumber, branch],
    queryFn: () => api.get(`/ebom-builder/tree/${encodeURIComponent(rootPartNumber!)}?branch=${encodeURIComponent(branch)}`),
    enabled: Boolean(rootPartNumber),
  });
}

export interface UnassignedComponent {
  componentPartNumber: string;
  description: string | null;
  quantityPer: number;
  uom: string | null;
}

export function useUnassignedComponents(parentPartNumber: string | undefined, branch: string) {
  return useQuery<UnassignedComponent[]>({
    queryKey: ['ebom-builder', 'unassigned', parentPartNumber, branch],
    queryFn: () => api.get(`/ebom-builder/unassigned/${encodeURIComponent(parentPartNumber!)}?branch=${encodeURIComponent(branch)}`),
    enabled: Boolean(parentPartNumber && branch),
  });
}

export interface WorkCenter {
  id: number;
  branch: string;
  code: string | null;
  name: string;
  sortOrder: number;
}

export function useWorkCenters(branch: string) {
  return useQuery<WorkCenter[]>({
    queryKey: ['ebom-builder', 'work-centers', branch],
    queryFn: () => api.get(`/ebom-builder/work-centers?branch=${encodeURIComponent(branch)}`),
    enabled: Boolean(branch),
  });
}

export interface WorkCenterCandidate {
  code: string;
  name: string;
}

export function useWorkCenterCandidates(branch: string) {
  return useQuery<WorkCenterCandidate[]>({
    queryKey: ['ebom-builder', 'work-center-candidates', branch],
    queryFn: () => api.get(`/ebom-builder/work-centers/candidates?branch=${encodeURIComponent(branch)}`),
    enabled: Boolean(branch),
  });
}

export interface SubSequence {
  id: number;
  workCenterId: number;
  sequenceNumber: number;
  description: string | null;
}

export interface ComponentAssignment {
  id: number;
  parentPartNumber: string;
  branch: string;
  componentPartNumber: string;
  workCenterId: number | null;
  subSequenceId: number | null;
  isOutsideProcess: boolean;
  description: string | null;
  quantityPer: number;
  uom: string | null;
}

export interface WorkCenterWithAssignments extends WorkCenter {
  subSequences: SubSequence[];
  components: ComponentAssignment[];
}

export function useMbomView(parentPartNumber: string | undefined, branch: string) {
  return useQuery<WorkCenterWithAssignments[]>({
    queryKey: ['ebom-builder', 'mbom-view', parentPartNumber, branch],
    queryFn: () => api.get(`/ebom-builder/mbom-view/${encodeURIComponent(parentPartNumber!)}?branch=${encodeURIComponent(branch)}`),
    enabled: Boolean(parentPartNumber && branch),
  });
}

function useInvalidateBuilder(parentPartNumber: string | undefined, branch: string) {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ['ebom-builder', 'work-centers', branch] });
    queryClient.invalidateQueries({ queryKey: ['ebom-builder', 'work-center-candidates', branch] });
    queryClient.invalidateQueries({ queryKey: ['ebom-builder', 'mbom-view', parentPartNumber, branch] });
    queryClient.invalidateQueries({ queryKey: ['ebom-builder', 'unassigned', parentPartNumber, branch] });
    // Work-center/sub-sequence assignment changes affect whether "Update in Acumatica" should show.
    queryClient.invalidateQueries({ queryKey: ['acumatica', 'push-status', parentPartNumber, branch] });
  };
}

export function useCreateWorkCenter(parentPartNumber: string | undefined, branch: string) {
  const invalidate = useInvalidateBuilder(parentPartNumber, branch);
  return useMutation({
    mutationFn: ({ name, code }: { name: string; code?: string }) => api.post('/ebom-builder/work-centers', { branch, name, code }),
    onSuccess: invalidate,
  });
}

export function useDeleteWorkCenter(parentPartNumber: string | undefined, branch: string) {
  const invalidate = useInvalidateBuilder(parentPartNumber, branch);
  return useMutation({
    mutationFn: (id: number) => api.delete(`/ebom-builder/work-centers/${id}`),
    onSuccess: invalidate,
  });
}

export function useReorderWorkCenters(parentPartNumber: string | undefined, branch: string) {
  const invalidate = useInvalidateBuilder(parentPartNumber, branch);
  return useMutation({
    mutationFn: (orderedIds: number[]) => api.post('/ebom-builder/work-centers/reorder', { orderedIds }),
    onSuccess: invalidate,
  });
}

export function useAddSubSequence(parentPartNumber: string | undefined, branch: string) {
  const invalidate = useInvalidateBuilder(parentPartNumber, branch);
  return useMutation({
    mutationFn: ({ workCenterId, description }: { workCenterId: number; description?: string }) =>
      api.post(`/ebom-builder/work-centers/${workCenterId}/sub-sequences`, { description }),
    onSuccess: invalidate,
  });
}

export function useRemoveSubSequence(parentPartNumber: string | undefined, branch: string) {
  const invalidate = useInvalidateBuilder(parentPartNumber, branch);
  return useMutation({
    mutationFn: (id: number) => api.delete(`/ebom-builder/sub-sequences/${id}`),
    onSuccess: invalidate,
  });
}

export interface AssignComponentInput {
  parentPartNumber: string;
  branch?: string;
  componentPartNumber: string;
  workCenterId?: number | null;
  subSequenceId?: number | null;
  isOutsideProcess?: boolean;
}

export function useAssignComponent(parentPartNumber: string | undefined, branch: string) {
  const invalidate = useInvalidateBuilder(parentPartNumber, branch);
  return useMutation({
    mutationFn: (input: AssignComponentInput) => api.post('/ebom-builder/assignments', input),
    onSuccess: invalidate,
  });
}

export interface AssignComponentsBulkInput {
  parentPartNumber: string;
  branch: string;
  componentPartNumbers: string[];
  workCenterId: number;
  subSequenceDescription?: string;
}

export interface AssignComponentsBulkResult {
  subSequenceId: number;
  sequenceNumber: number;
  assignedCount: number;
}

export function useAssignComponentsBulk(parentPartNumber: string | undefined, branch: string) {
  const invalidate = useInvalidateBuilder(parentPartNumber, branch);
  return useMutation({
    mutationFn: (input: AssignComponentsBulkInput) => api.post<AssignComponentsBulkResult>('/ebom-builder/assignments/bulk', input),
    onSuccess: invalidate,
  });
}
