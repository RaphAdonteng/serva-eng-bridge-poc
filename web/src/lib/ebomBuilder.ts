import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from './api.js';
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
  reviewStatus: 'active' | 'pending_review';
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

// --- MBOM Excel export/import (whole nested tree under a root, one branch) ---
// Bypasses the shared `api` helper for these two: it always sends/expects JSON, but a file download
// needs a Blob response and a file upload needs a browser-set multipart Content-Type (not JSON).

async function throwApiError(res: Response): Promise<never> {
  const body = await res.json().catch(() => ({ error: res.statusText }));
  throw new ApiError(body.error || res.statusText, res.status);
}

async function downloadMbomExcel(rootPartNumber: string, branch: string) {
  const res = await fetch(`/api/ebom-builder/mbom-export/${encodeURIComponent(rootPartNumber)}?branch=${encodeURIComponent(branch)}`, { credentials: 'include' });
  if (!res.ok) return throwApiError(res);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `MBOM_${rootPartNumber}_${branch}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

async function uploadMbomFile<T>(path: string, file: File): Promise<T> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch(`/api${path}`, { method: 'POST', credentials: 'include', body: formData });
  if (!res.ok) return throwApiError(res);
  return res.json();
}

export function useExportMbomExcel() {
  return useMutation({
    mutationFn: ({ rootPartNumber, branch }: { rootPartNumber: string; branch: string }) => downloadMbomExcel(rootPartNumber, branch),
  });
}

export interface MbomImportError {
  row: number;
  parentPartNumber: string;
  componentPartNumber: string;
  message: string;
}

export interface MbomNewItem {
  partNumber: string;
  description: string | null;
}

export interface MbomNewEbomLine {
  parentPartNumber: string;
  componentPartNumber: string;
  quantityPer: number;
  uom: string | null;
}

export interface MbomImportPreview {
  rootPartNumber: string;
  isNewRoot: boolean;
  totalRows: number;
  changedCount: number;
  unchangedCount: number;
  newItems: MbomNewItem[];
  newEbomLines: MbomNewEbomLine[];
  newWorkCenters: { code: string; name: string }[];
  newSubSequences: { workCenterCode: string; sequenceNumber: number }[];
  errors: MbomImportError[];
  readOnlyEdits: MbomImportError[];
  assignmentsIgnored: boolean;
  sample: { parentPartNumber: string; componentPartNumber: string; before: string; after: string }[];
}

// No rootPartNumber — the uploaded file is the source of truth for what it's importing (its Level-1
// rows' shared Parent value). branch is optional: pass '' / omit when nothing is selected yet, since
// EBOM structure alone doesn't need one; only the MBOM work-center assignment part does.
export function usePreviewMbomImport() {
  return useMutation({
    mutationFn: ({ branch, file }: { branch?: string; file: File }) =>
      uploadMbomFile<MbomImportPreview>(`/ebom-builder/mbom-import/preview${branch ? `?branch=${encodeURIComponent(branch)}` : ''}`, file),
  });
}

export interface MbomImportResult {
  rootPartNumber: string;
  isNewRoot: boolean;
  appliedCount: number;
  newItemsCreated: number;
  newEbomLinesCreated: number;
  newWorkCentersCreated: number;
  newSubSequencesCreated: number;
}

export function useApplyMbomImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ branch, file }: { branch?: string; file: File }) =>
      uploadMbomFile<MbomImportResult>(`/ebom-builder/mbom-import${branch ? `?branch=${encodeURIComponent(branch)}` : ''}`, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ebom-builder'] });
    },
  });
}

export function usePendingWorkCenters(branch: string) {
  return useQuery<WorkCenter[]>({
    queryKey: ['ebom-builder', 'work-centers-pending', branch],
    queryFn: () => api.get(`/ebom-builder/work-centers/pending?branch=${encodeURIComponent(branch)}`),
    enabled: Boolean(branch),
  });
}

// Work-center approval affects whatever parent(s) reference it, not just the currently-viewed one —
// broad invalidation (matches how a rejected work center's un-assigned parts could surface on any
// parent's MBOM view) rather than the single-parent-scoped useInvalidateBuilder pattern above.
export function useApproveWorkCenter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.post(`/ebom-builder/work-centers/${id}/approve`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['ebom-builder'] }),
  });
}

export function useRejectWorkCenter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.post(`/ebom-builder/work-centers/${id}/reject`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['ebom-builder'] }),
  });
}
