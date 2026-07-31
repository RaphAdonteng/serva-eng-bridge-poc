import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DndContext, useDraggable, useDroppable, type DragEndEvent } from '@dnd-kit/core';
import { Plus, Trash2, Wand2, AlertTriangle, Flag, GripVertical, CheckCircle2, XCircle, Ban, ChevronDown, ChevronRight, PackageSearch, Loader2, Download, Upload, Sparkles } from 'lucide-react';
import {
  useBranches,
  useEbomRoots,
  useEbomTree,
  useUnassignedComponents,
  useWorkCenters,
  useMbomView,
  useCreateWorkCenter,
  useWorkCenterCandidates,
  useDeleteWorkCenter,
  useAddSubSequence,
  useRemoveSubSequence,
  useAssignComponent,
  useAssignComponentsBulk,
  useExportMbomExcel,
  usePreviewMbomImport,
  useApplyMbomImport,
  useApproveWorkCenter,
  useRejectWorkCenter,
  type ComponentAssignment,
  type MbomImportPreview,
} from '../lib/ebomBuilder.js';
import { useCreateAcumaticaItem, useCreateAcumaticaMbom, useMbomPushStatus } from '../lib/acumatica.js';
import { useToast } from '../components/ui/Toast.js';
import { Tree, type TreeNodeData } from '../components/ui/Tree.js';
import { Tabs } from '../components/ui/Tabs.js';
import { Button } from '../components/ui/Button.js';
import { Input } from '../components/ui/Input.js';
import { Badge } from '../components/ui/Badge.js';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.js';
import { Sheet, SheetContent } from '../components/ui/Sheet.js';
import { cn } from '../lib/cn.js';

const WORK_CENTERS_VISIBLE_DEFAULT = 3;
const UNASSIGNED_VISIBLE_DEFAULT = 10;

function findNode(node: TreeNodeData, partNumber: string): TreeNodeData | null {
  if (node.partNumber === partNumber) return node;
  for (const child of node.children) {
    const found = findNode(child, partNumber);
    if (found) return found;
  }
  return null;
}

const ROW_GRID = 'grid grid-cols-[1fr_48px_48px_28px] items-center gap-x-4';
const EBOM_ROW_GRID = 'grid grid-cols-[140px_1fr_80px] items-center gap-x-3';

function DraggablePart({
  part,
  selected,
  dragGroupSize,
  onToggleSelect,
  onFlagOutsideProcess,
}: {
  part: { componentPartNumber: string; description: string | null; quantityPer: number; uom: string | null };
  selected: boolean;
  dragGroupSize?: number;
  onToggleSelect: () => void;
  onFlagOutsideProcess: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: part.componentPartNumber });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        ROW_GRID,
        'group border-t border-neutral-50 px-3 py-1.5 text-sm transition-colors dark:border-neutral-900',
        !isDragging && 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40',
        selected && 'bg-primary-50 dark:bg-primary-600/10',
        isDragging && 'z-50 bg-white opacity-60 shadow-floating dark:bg-neutral-900',
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelect}
          className="shrink-0"
          aria-label={`Select ${part.componentPartNumber}`}
        />
        <button
          {...listeners}
          {...attributes}
          className="-m-1.5 shrink-0 cursor-grab rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-200 hover:text-primary-600 active:cursor-grabbing dark:hover:bg-neutral-700"
          aria-label="Drag to assign"
        >
          <GripVertical className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="font-mono tabular-nums">{part.componentPartNumber}</span>
            {isDragging && dragGroupSize && dragGroupSize > 1 && (
              <span className="shrink-0 rounded-full bg-primary-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">+{dragGroupSize - 1} more</span>
            )}
          </div>
          <div className="truncate text-xs text-neutral-500" title={part.description ?? undefined}>
            {part.description}
          </div>
        </div>
      </div>
      <div className="font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-300">{part.quantityPer}</div>
      <div className="text-xs text-neutral-500">{part.uom}</div>
      <button onClick={onFlagOutsideProcess} className="shrink-0 justify-self-end text-neutral-400 hover:text-warning" aria-label="Flag as outside process / non-stock" title="Flag as outside process / non-stock">
        <Flag className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function ComponentRow({ c }: { c: ComponentAssignment }) {
  return (
    <div className={cn(ROW_GRID, 'border-t border-neutral-50 py-1.5 pl-9 pr-3 text-sm dark:border-neutral-900')}>
      <div className="min-w-0">
        <div className="font-mono tabular-nums">{c.componentPartNumber}</div>
        <div className="truncate text-xs text-neutral-500" title={c.description ?? undefined}>
          {c.description}
        </div>
      </div>
      <div className="font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-300">{c.quantityPer}</div>
      <div className="text-xs text-neutral-500">{c.uom}</div>
      <div className="justify-self-end">{c.isOutsideProcess && <Flag className="h-3.5 w-3.5 text-warning" aria-label="Outside process" />}</div>
    </div>
  );
}

// Drag-to-resize a left column's pixel width, persisted so the user's chosen layout sticks around.
// Delta-based (not tracking a container rect) so it works the same regardless of which split it's
// attached to — the tree/detail split and the MBOM view's Work Centers/Unassigned Parts split both
// use this same hook.
function useResizableWidth(storageKey: string, defaultWidth: number, min: number, max: number) {
  const [width, setWidth] = useState<number>(() => {
    const stored = Number(localStorage.getItem(storageKey));
    return Number.isFinite(stored) && stored > 0 ? stored : defaultWidth;
  });
  const [isDragging, setIsDragging] = useState(false);

  function startDrag(e: React.MouseEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    setIsDragging(true);

    function clamp(next: number) {
      return Math.min(max, Math.max(min, next));
    }
    function onMouseMove(ev: MouseEvent) {
      setWidth(clamp(startWidth + (ev.clientX - startX)));
    }
    function onMouseUp(ev: MouseEvent) {
      const next = clamp(startWidth + (ev.clientX - startX));
      localStorage.setItem(storageKey, String(next));
      setIsDragging(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    }
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }

  return { width, isDragging, startDrag };
}

function ResizeHandle({ onMouseDown, isDragging, className }: { onMouseDown: (e: React.MouseEvent) => void; isDragging: boolean; className?: string }) {
  return (
    <div
      onMouseDown={onMouseDown}
      role="separator"
      aria-orientation="vertical"
      aria-label="Drag to resize"
      className={cn('hidden w-2 cursor-col-resize items-stretch justify-center', className)}
    >
      <div className={cn('w-px bg-neutral-200 transition-colors dark:bg-neutral-800', isDragging && 'bg-primary-500 dark:bg-primary-500')} />
    </div>
  );
}

function WorkCenterDropZone({ id, children, className }: { id: string; children: React.ReactNode; className?: string }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={cn('border-t border-neutral-100 dark:border-neutral-800', isOver && 'bg-primary-50 dark:bg-primary-600/10', className)}>
      {children}
    </div>
  );
}

// Real Acumatica routing carries legacy reference numbers (e.g. "30.01") forward into the operation
// description for continuity when a bridge-organized sub-sequence gets converted — this is the only
// place that description can be captured, so surface it inline rather than silently creating blank
// sub-sequences (Jul 27 call).
function AddSubSequenceControl({ onAdd, pending }: { onAdd: (description?: string) => void; pending: boolean }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');

  if (!open) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        <Plus className="h-3 w-3" /> Sub-sequence
      </Button>
    );
  }

  function submit() {
    onAdd(value.trim() || undefined);
    setValue('');
    setOpen(false);
  }

  return (
    <div className="flex items-center gap-1">
      <Input
        autoFocus
        className="h-7 w-40 text-xs"
        placeholder="Legacy ref # — optional"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
          if (e.key === 'Escape') {
            setValue('');
            setOpen(false);
          }
        }}
      />
      <Button size="sm" variant="ghost" disabled={pending} onClick={submit}>
        Add
      </Button>
      <button
        onClick={() => {
          setValue('');
          setOpen(false);
        }}
        className="text-xs text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
      >
        Cancel
      </button>
    </div>
  );
}

interface StoredSelection {
  branch: string;
  rootPartNumber: string;
  selectedPartNumber: string | null;
  view: 'ebom' | 'mbom';
}

// Remembers which EBOM/branch/node/tab was open so switching to another page and back within the
// same app session doesn't drop the user back at the empty state — work-center/assignment data
// itself is already persisted server-side, this is just restoring where they were looking.
// Deliberately an in-memory module-level variable, not localStorage: it should survive SPA
// navigation (this module stays loaded) but reset on a hard refresh, same as any other in-app state.
let inMemorySelection: StoredSelection | null = null;

function loadStoredSelection(): StoredSelection | null {
  return inMemorySelection;
}

function Legend() {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl bg-neutral-50 px-3 py-2 text-xs text-neutral-500 dark:bg-neutral-800/40 dark:text-neutral-400">
      <span className="font-medium text-neutral-600 dark:text-neutral-300">Legend:</span>
      <span className="inline-flex items-center gap-1">
        <CheckCircle2 className="h-3.5 w-3.5 text-success" /> Item exists in Acumatica
      </span>
      <span className="inline-flex items-center gap-1">
        <XCircle className="h-3.5 w-3.5 text-danger" /> Item not in Acumatica
      </span>
      <span className="inline-flex items-center gap-1">
        <Ban className="h-3.5 w-3.5 text-danger" /> No M-BOM in Acumatica for this item — separate from item existence
      </span>
    </div>
  );
}

export function EbomBuilder() {
  const stored = useMemo(loadStoredSelection, []);
  const [branch, setBranch] = useState(stored?.branch ?? '');
  const [rootInput, setRootInput] = useState(stored?.rootPartNumber ?? '');
  const [rootPartNumber, setRootPartNumber] = useState(stored?.rootPartNumber ?? '');
  const [selectedPartNumber, setSelectedPartNumber] = useState<string | null>(stored?.selectedPartNumber ?? null);
  const [view, setView] = useState<'ebom' | 'mbom'>(stored?.view ?? 'ebom');
  const [newWorkCenterCode, setNewWorkCenterCode] = useState('');

  const [selectedUnassigned, setSelectedUnassigned] = useState<Set<string>>(new Set());
  const [moveTargetWorkCenterId, setMoveTargetWorkCenterId] = useState('');
  const [expandedWorkCenterIds, setExpandedWorkCenterIds] = useState<Set<number> | null>(null);
  const [showAllWorkCenters, setShowAllWorkCenters] = useState(false);
  const [showAllUnassigned, setShowAllUnassigned] = useState(false);
  const [unassignedFilter, setUnassignedFilter] = useState('');
  const [unassignedSort, setUnassignedSort] = useState<'partNumber' | 'description'>('partNumber');
  const [draftDismissed, setDraftDismissed] = useState(false);
  const [workCenterPendingDelete, setWorkCenterPendingDelete] = useState<{ id: number; name: string; componentCount: number } | null>(null);
  const [workCenterPendingReject, setWorkCenterPendingReject] = useState<{ id: number; name: string; componentCount: number } | null>(null);
  const [importPreview, setImportPreview] = useState<MbomImportPreview | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const importFileInputRef = useRef<HTMLInputElement>(null);

  const treePanel = useResizableWidth('serva-bridge-ebom-tree-width', 340, 240, 640);
  const workCentersPanel = useResizableWidth('serva-bridge-ebom-workcenters-width', 480, 320, 900);

  const branches = useBranches();
  const branchName = branches.data?.find((b) => b.code === branch)?.name ?? branch;
  const roots = useEbomRoots();
  const tree = useEbomTree(rootPartNumber, branch);

  const selectedNode = tree.data ? findNode(tree.data, selectedPartNumber ?? tree.data.partNumber) : null;

  useEffect(() => {
    if (tree.data && !selectedPartNumber) setSelectedPartNumber(tree.data.partNumber);
  }, [tree.data, selectedPartNumber]);

  useEffect(() => {
    inMemorySelection = { branch, rootPartNumber, selectedPartNumber, view };
  }, [branch, rootPartNumber, selectedPartNumber, view]);

  // Every M-BOM is branch/location-specific (one E-BOM, many branch M-BOMs — Jul 24 stakeholder
  // review) — bounce back to the E-BOM view rather than silently letting the tab sit "active" with
  // no branch context, which is how work used to get saved against the wrong branch by accident.
  useEffect(() => {
    if (!branch && view === 'mbom') setView('ebom');
  }, [branch, view]);

  // Selection/expand/draft state is scoped to "whichever node+branch you're looking at" — reset it
  // whenever that changes so a "3 selected" bar or a dismissed draft banner doesn't linger onto an
  // unrelated part.
  useEffect(() => {
    setSelectedUnassigned(new Set());
    setMoveTargetWorkCenterId('');
    setExpandedWorkCenterIds(null);
    setShowAllWorkCenters(false);
    setShowAllUnassigned(false);
    setUnassignedFilter('');
    setUnassignedSort('partNumber');
    setDraftDismissed(false);
  }, [selectedNode?.partNumber, branch]);

  const unassigned = useUnassignedComponents(selectedNode?.partNumber, branch);
  const mbomView = useMbomView(selectedNode?.partNumber, branch);
  const pushStatus = useMbomPushStatus(selectedNode?.partNumber, branch);
  const workCenterCandidates = useWorkCenterCandidates(branch);
  const createWorkCenter = useCreateWorkCenter(selectedNode?.partNumber, branch);
  const deleteWorkCenter = useDeleteWorkCenter(selectedNode?.partNumber, branch);
  const addSubSequence = useAddSubSequence(selectedNode?.partNumber, branch);
  const removeSubSequence = useRemoveSubSequence(selectedNode?.partNumber, branch);
  const assignComponent = useAssignComponent(selectedNode?.partNumber, branch);
  const assignComponentsBulk = useAssignComponentsBulk(selectedNode?.partNumber, branch);
  const createAcumaticaItem = useCreateAcumaticaItem();
  const createAcumaticaMbom = useCreateAcumaticaMbom();
  const exportMbomExcel = useExportMbomExcel();
  const previewMbomImport = usePreviewMbomImport();
  const applyMbomImport = useApplyMbomImport();
  const approveWorkCenter = useApproveWorkCenter();
  const rejectWorkCenter = useRejectWorkCenter();
  const toast = useToast();

  // First 3 work centers (by real sequence — see deriveWorkCenterSortOrder) start expanded so the
  // common case ("check what's assigned so far") needs no clicking; anything revealed later via
  // "Show all" starts collapsed so it doesn't recreate the scrolling problem this was built to fix.
  useEffect(() => {
    if (mbomView.data && expandedWorkCenterIds === null) {
      setExpandedWorkCenterIds(new Set(mbomView.data.slice(0, WORK_CENTERS_VISIBLE_DEFAULT).map((wc) => wc.id)));
    }
  }, [mbomView.data, expandedWorkCenterIds]);

  function toggleWorkCenterExpanded(id: number) {
    setExpandedWorkCenterIds((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleUnassignedSelected(partNumber: string) {
    setSelectedUnassigned((prev) => {
      const next = new Set(prev);
      if (next.has(partNumber)) next.delete(partNumber);
      else next.add(partNumber);
      return next;
    });
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || !selectedNode) return;
    const overId = String(over.id);
    const draggedId = String(active.id);
    // Dragging one of several checked parts moves the whole selection together, not just the one
    // row the pointer happened to grab — mirrors "Move to work center" bulk-select behavior.
    const fromSelection = selectedUnassigned.has(draggedId) && selectedUnassigned.size > 0;
    const movingIds = fromSelection ? [...selectedUnassigned] : [draggedId];

    if (overId.startsWith('seq-')) {
      const seqId = Number(overId.slice(4));
      const seq = mbomView.data?.flatMap((wc) => wc.subSequences).find((s) => s.id === seqId);
      if (!seq) return;
      movingIds.forEach((componentPartNumber) =>
        assignComponent.mutate({ parentPartNumber: selectedNode.partNumber, branch, componentPartNumber, workCenterId: seq.workCenterId, subSequenceId: seq.id }),
      );
      if (fromSelection) setSelectedUnassigned(new Set());
    } else if (overId.startsWith('wc-')) {
      // Dropped on a work center's general area, not a specific sub-sequence — auto-create one
      // rather than leaving the part "Unsequenced" (sequences/subsequences are auto-assigned).
      const workCenterId = Number(overId.slice(3));
      assignComponentsBulk.mutate(
        { parentPartNumber: selectedNode.partNumber, branch, componentPartNumbers: movingIds, workCenterId },
        { onSuccess: () => { if (fromSelection) setSelectedUnassigned(new Set()); } },
      );
    }
  }

  function handleMoveSelectedToWorkCenter() {
    if (!selectedNode || !moveTargetWorkCenterId || selectedUnassigned.size === 0) return;
    assignComponentsBulk.mutate(
      { parentPartNumber: selectedNode.partNumber, branch, componentPartNumbers: [...selectedUnassigned], workCenterId: Number(moveTargetWorkCenterId) },
      { onSuccess: () => { setSelectedUnassigned(new Set()); setMoveTargetWorkCenterId(''); } },
    );
  }

  function pushMbomToAcumatica(actionLabel: 'created' | 'updated') {
    if (!selectedNode) return;
    const partNumber = selectedNode.partNumber;
    createAcumaticaMbom.mutate(
      { itemNumber: partNumber, branch },
      {
        onSuccess: () => {
          setDraftDismissed(false);
          toast({
            title: `M-BOM ${actionLabel} for ${partNumber} in Acumatica`,
            description: 'The current EBOM structure was pushed to Acumatica as its M-BOM.',
            actionLabel: 'View in Acumatica',
            actionTo: `/acumatica?item=${encodeURIComponent(partNumber)}`,
          });
        },
      },
    );
  }

  // Export always operates on the whole loaded root's tree for the selected branch — needs both.
  function handleExportMbomExcel() {
    if (!tree.data || !branch) return;
    exportMbomExcel.mutate({ rootPartNumber: tree.data.partNumber, branch });
  }

  // Import is deliberately independent of both — the uploaded file itself says what root it
  // describes (its Level-1 rows' shared Parent value), so it can bring in a brand-new product with
  // nothing loaded, or new parts under an existing one, not just reorganize what's already shown.
  // Branch is only needed for the Work Center/Sub-Sequence columns; with none selected those columns
  // are simply ignored (surfaced in the preview), EBOM structure still imports fine.
  function handleImportFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file again later
    if (!file) return;
    setImportFile(file);
    previewMbomImport.mutate({ branch: branch || undefined, file }, { onSuccess: (preview) => setImportPreview(preview) });
  }

  function handleApplyMbomImport() {
    if (!importFile) return;
    applyMbomImport.mutate(
      { branch: branch || undefined, file: importFile },
      {
        onSuccess: (result) => {
          setImportPreview(null);
          setImportFile(null);
          // Jump straight to what was just imported — otherwise a newly-created product is invisible
          // until the user thinks to go look it up by part number themselves.
          if (result.isNewRoot || result.newItemsCreated > 0 || result.newEbomLinesCreated > 0) {
            setRootInput(result.rootPartNumber);
            setRootPartNumber(result.rootPartNumber);
            setSelectedPartNumber(null);
          }
          const descriptionParts = [
            result.isNewRoot ? `created new product ${result.rootPartNumber}` : null,
            result.newItemsCreated > 0 ? `${result.newItemsCreated} new item(s)` : null,
            result.newEbomLinesCreated > 0 ? `${result.newEbomLinesCreated} new EBOM line(s)` : null,
            result.appliedCount > 0 ? `${result.appliedCount} assignment${result.appliedCount === 1 ? '' : 's'} updated` : null,
            result.newWorkCentersCreated > 0 ? `${result.newWorkCentersCreated} new work center(s) pending review` : null,
          ].filter(Boolean);
          toast({
            title: 'MBOM import applied',
            description:
              (descriptionParts.length > 0 ? descriptionParts.join(', ') : 'No changes were needed.') +
              (result.newItemsCreated > 0 ? '. New items should be reviewed in Item Review before they are pushed to Acumatica.' : '.'),
          });
        },
      },
    );
  }

  const allWorkCenters = mbomView.data ?? [];
  const visibleWorkCenters = showAllWorkCenters ? allWorkCenters : allWorkCenters.slice(0, WORK_CENTERS_VISIBLE_DEFAULT);
  const allUnassigned = unassigned.data ?? [];
  const filteredUnassigned = allUnassigned
    .filter((p) => {
      const needle = unassignedFilter.trim().toLowerCase();
      return !needle || p.componentPartNumber.toLowerCase().includes(needle) || (p.description ?? '').toLowerCase().includes(needle);
    })
    .sort((a, b) => (unassignedSort === 'description' ? (a.description ?? '').localeCompare(b.description ?? '') : a.componentPartNumber.localeCompare(b.componentPartNumber)));
  const visibleUnassigned = showAllUnassigned ? filteredUnassigned : filteredUnassigned.slice(0, UNASSIGNED_VISIBLE_DEFAULT);
  const hasUnassignedParts = allUnassigned.length > 0;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">EBOM → MBOM Builder</h1>
          <p className="mt-1 text-sm text-neutral-500">One E-BOM per product; the M-BOM is branch/location-specific — select a branch to view or edit its M-BOM.</p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            className="w-64"
            list="ebom-root-options"
            value={rootInput}
            onChange={(e) => setRootInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setRootPartNumber(rootInput);
                setSelectedPartNumber(null);
              }
            }}
            placeholder="Root part number — click to see available EBOMs"
          />
          <datalist id="ebom-root-options">
            {(roots.data ?? []).map((r) => (
              <option key={r.partNumber} value={r.partNumber} label={r.description ? `${r.description} (${r.componentCount} parts)` : `${r.componentCount} parts`} />
            ))}
          </datalist>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setRootPartNumber(rootInput);
              setSelectedPartNumber(null);
            }}
          >
            Load EBOM
          </Button>
          <select
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            className="h-9 rounded-xl border border-neutral-300 bg-white px-3 text-sm dark:border-neutral-700 dark:bg-neutral-900"
          >
            <option value="">Select branch…</option>
            {(branches.data ?? []).map((b) => (
              <option key={b.code} value={b.code}>
                {b.name}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            size="sm"
            disabled={!tree.data || !branch || exportMbomExcel.isPending}
            title={!tree.data ? 'Load an EBOM first' : !branch ? 'Select a branch first' : 'Export the whole nested MBOM for this branch to Excel'}
            onClick={handleExportMbomExcel}
          >
            <Upload className="h-3.5 w-3.5" /> {exportMbomExcel.isPending ? 'Exporting…' : 'Export to Excel'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={previewMbomImport.isPending}
            title="Upload an MBOM Excel file — bulk-apply work-center changes to what's loaded, or bring in a new product/parts that aren't in the system yet"
            onClick={() => importFileInputRef.current?.click()}
          >
            <Download className="h-3.5 w-3.5" /> {previewMbomImport.isPending ? 'Reading…' : 'Import from Excel'}
          </Button>
          <input ref={importFileInputRef} type="file" accept=".xlsx" className="hidden" onChange={handleImportFileSelected} />
        </div>
      </div>

      {!tree.data ? (
        <div className="flex min-h-[calc(100vh-16rem)] flex-col items-center justify-center gap-3 rounded-2xl bg-white p-8 text-center shadow-card dark:bg-neutral-900">
          {tree.isError ? (
            <>
              <XCircle className="h-10 w-10 text-danger" />
              <p className="text-sm font-medium text-neutral-700 dark:text-neutral-200">Root "{rootPartNumber}" was not found.</p>
              <p className="text-sm text-neutral-400">Check the part number and try loading again.</p>
            </>
          ) : tree.isLoading ? (
            <>
              <Loader2 className="h-10 w-10 animate-spin text-neutral-300 dark:text-neutral-700" />
              <p className="text-sm text-neutral-400">Loading EBOM…</p>
            </>
          ) : (
            <>
              <PackageSearch className="h-10 w-10 text-neutral-300 dark:text-neutral-700" />
              <p className="text-sm font-medium text-neutral-700 dark:text-neutral-200">No EBOM loaded yet.</p>
              <p className="text-sm text-neutral-400">Select one from the dropdown above and click "Load EBOM" to get started.</p>
            </>
          )}
        </div>
      ) : (
        <>
          <Legend />
          <div
            className="grid grid-cols-1 gap-4 lg:grid-cols-[var(--tree-panel-width)_auto_1fr] lg:gap-0"
            style={{ '--tree-panel-width': `${treePanel.width}px` } as React.CSSProperties}
          >
            <div className="max-h-64 self-start overflow-y-auto rounded-2xl bg-white shadow-card dark:bg-neutral-900 lg:sticky lg:top-0 lg:h-[calc(100vh-8.5rem)] lg:max-h-none">
              <div className="p-3">
                <Tree root={tree.data} selectedPartNumber={selectedNode?.partNumber ?? null} onSelect={(n) => setSelectedPartNumber(n.partNumber)} />
              </div>
            </div>

            <ResizeHandle onMouseDown={treePanel.startDrag} isDragging={treePanel.isDragging} className="lg:mx-2 lg:flex" />

            <div className="self-start overflow-y-auto rounded-2xl bg-white shadow-card dark:bg-neutral-900 lg:sticky lg:top-0 lg:h-[calc(100vh-8.5rem)]">
              {selectedNode && (
                <>
                  <div className="z-10 bg-white px-4 pt-4 dark:bg-neutral-900 lg:sticky lg:top-0">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="font-mono text-lg font-semibold tabular-nums">{selectedNode.partNumber}</h2>
                        <p className="mt-0.5 text-sm text-neutral-600 dark:text-neutral-400">{selectedNode.description}</p>
                      </div>
                      <Badge tone={selectedNode.existsInAcumatica ? 'success' : 'danger'} icon={selectedNode.existsInAcumatica ? CheckCircle2 : XCircle}>
                        {selectedNode.existsInAcumatica ? 'Exists in Acumatica' : 'Not in Acumatica'}
                      </Badge>
                    </div>

                    {!selectedNode.existsInAcumatica && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-warning-bg p-3 text-sm text-warning">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>This item doesn't exist in Acumatica yet.</span>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!branch || createAcumaticaItem.isPending}
                          title={!branch ? 'Select a branch above first' : undefined}
                          onClick={() => {
                            const partNumber = selectedNode.partNumber;
                            createAcumaticaItem.mutate(
                              { itemNumber: partNumber, branch },
                              {
                                onSuccess: () =>
                                  toast({
                                    title: `${partNumber} created in Acumatica`,
                                    description: 'Existence and M-BOM sync checks now reflect this item.',
                                    actionLabel: 'View in Acumatica',
                                    actionTo: `/acumatica?item=${encodeURIComponent(partNumber)}`,
                                  }),
                              },
                            );
                          }}
                        >
                          {createAcumaticaItem.isPending ? 'Creating…' : 'Create in Acumatica'}
                        </Button>
                        <Link to={`/engineering/queue/${selectedNode.partNumber}`} className="font-medium underline">
                          Edit item details
                        </Link>
                      </div>
                    )}

                    <div className="mt-4">
                      <Tabs
                        items={[
                          { key: 'ebom', label: 'EBOM view' },
                          { key: 'mbom', label: 'MBOM view', disabled: !branch, disabledReason: 'Select a branch above first — the M-BOM is branch-specific' },
                        ]}
                        active={view}
                        onSelect={(k) => setView((k as 'ebom' | 'mbom') ?? 'ebom')}
                      />
                    </div>

                    {view === 'ebom' && (
                      <div
                        className={cn(
                          EBOM_ROW_GRID,
                          'mt-4 rounded-t-xl border border-b-0 border-neutral-100 bg-neutral-50 px-3 py-2 text-xs font-medium uppercase text-neutral-400 dark:border-neutral-800 dark:bg-neutral-800/40',
                        )}
                      >
                        <span>Component</span>
                        <span>Description</span>
                        <span>Qty</span>
                      </div>
                    )}

                    {view === 'mbom' && branch && selectedNode.children.length > 0 && (
                      <div className="mt-4 divide-y divide-neutral-100 rounded-xl border border-neutral-100 dark:divide-neutral-800 dark:border-neutral-800">
                        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                          <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">M-BOM — Branch: {branchName}</span>
                          <div className="flex items-center gap-2">
                            <select
                              value={newWorkCenterCode}
                              onChange={(e) => setNewWorkCenterCode(e.target.value)}
                              className="h-7 w-56 rounded-xl border border-neutral-300 bg-white px-2 text-xs dark:border-neutral-700 dark:bg-neutral-900"
                              title="Real work centers are pre-loaded from Acumatica; this is a safety valve for ones deliberately left out"
                            >
                              <option value="">
                                {(workCenterCandidates.data?.length ?? 0) === 0 ? 'No additional work centers to add' : 'Select work center to add…'}
                              </option>
                              {workCenterCandidates.data?.map((c) => (
                                <option key={c.code} value={c.code}>
                                  {c.name} ({c.code})
                                </option>
                              ))}
                            </select>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={!newWorkCenterCode}
                              onClick={() => {
                                const candidate = workCenterCandidates.data?.find((c) => c.code === newWorkCenterCode);
                                if (!candidate) return;
                                createWorkCenter.mutate({ name: candidate.name, code: candidate.code }, { onSuccess: () => setNewWorkCenterCode('') });
                              }}
                            >
                              <Plus className="h-3.5 w-3.5" /> Add
                            </Button>
                            <Button size="sm" variant="outline" disabled title="Coming soon">
                              <Wand2 className="h-3.5 w-3.5" /> Auto-assign
                            </Button>
                          </div>
                        </div>

                        {selectedNode.mbomSyncStatus === 'missing' && (
                          <div className="flex flex-wrap items-center gap-2 bg-danger-bg p-3 text-sm text-danger">
                            <Ban className="h-4 w-4 shrink-0" />
                            <span>This item exists in Acumatica but has no M-BOM there yet.</span>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={createAcumaticaMbom.isPending || hasUnassignedParts}
                              title={hasUnassignedParts ? 'Assign all parts to a work center first' : undefined}
                              onClick={() => pushMbomToAcumatica('created')}
                            >
                              {createAcumaticaMbom.isPending ? 'Saving…' : 'Create M-BOM in Acumatica'}
                            </Button>
                            {hasUnassignedParts && <span className="text-xs text-danger/80">Assign all parts to a work center first.</span>}
                          </div>
                        )}

                        {selectedNode.mbomSyncStatus === 'out_of_sync' && (
                          <div className="flex flex-wrap items-center gap-2 bg-warning-bg p-3 text-sm text-warning">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            <span>Revision mismatch — this M-BOM is out of sync with Acumatica.</span>
                            <Button size="sm" variant="outline" disabled={createAcumaticaMbom.isPending} onClick={() => pushMbomToAcumatica('updated')}>
                              {createAcumaticaMbom.isPending ? 'Saving…' : 'Update in Acumatica'}
                            </Button>
                          </div>
                        )}

                        {selectedNode.mbomSyncStatus === 'in_sync' && pushStatus.data?.hasLocalChangesSincePush && !draftDismissed && (
                          <div className="flex flex-wrap items-center gap-2 bg-info-bg p-3 text-sm text-info">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            <span>Work centers or sequences have changed locally since this was last pushed to Acumatica.</span>
                            <Button size="sm" variant="outline" disabled={createAcumaticaMbom.isPending} onClick={() => pushMbomToAcumatica('updated')}>
                              {createAcumaticaMbom.isPending ? 'Saving…' : 'Update in Acumatica'}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setDraftDismissed(true)}>
                              Save as draft
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="px-4 pb-4">
                  {view === 'ebom' && (
                    <div className="rounded-b-xl border-x border-b border-neutral-100 dark:border-neutral-800">
                      {selectedNode.children.map((c) => (
                        <div key={c.partNumber} className={cn(EBOM_ROW_GRID, 'border-b border-neutral-50 px-3 py-2 text-sm last:border-0 dark:border-neutral-900')}>
                          <span className="font-mono tabular-nums">{c.partNumber}</span>
                          <span className="text-neutral-600 dark:text-neutral-400">{c.description}</span>
                          <span className="font-mono tabular-nums">{c.quantityPer}</span>
                        </div>
                      ))}
                      {selectedNode.children.length === 0 && (
                        <p className="px-3 py-6 text-center text-sm text-neutral-400">No child components — this is a leaf part.</p>
                      )}
                    </div>
                  )}

                  {view === 'mbom' &&
                    (!branch ? (
                      <div className="mt-4 rounded-xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-400 dark:border-neutral-700">
                        Select a branch above to view or edit its branch-specific M-BOM.
                      </div>
                    ) : selectedNode.children.length === 0 ? (
                      <div className="mt-4 rounded-xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
                        This item has no BOM structure — it's a leaf part, so there's nothing here to organize into work centers.
                        {!selectedNode.existsInAcumatica && (
                          <>
                            {' '}
                            It can still be{' '}
                            <Link to={`/engineering/queue/${selectedNode.partNumber}`} className="font-medium text-primary-600 underline dark:text-primary-300">
                              created in Acumatica
                            </Link>{' '}
                            independently of any M-BOM.
                          </>
                        )}
                      </div>
                    ) : (
                      <DndContext onDragEnd={handleDragEnd}>
                        <div
                          className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-[var(--wc-panel-width)_auto_1fr] md:gap-0"
                          style={{ '--wc-panel-width': `${workCentersPanel.width}px` } as React.CSSProperties}
                        >
                        <div className="rounded-xl border border-neutral-100 dark:border-neutral-800">
                          <div className="border-b border-neutral-100 px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-800">Work Centers</div>
                          <div className={cn(ROW_GRID, 'border-b border-neutral-100 bg-neutral-50 px-3 py-1 text-[11px] font-medium uppercase text-neutral-400 dark:border-neutral-800 dark:bg-neutral-800/40')}>
                            <span>Component</span>
                            <span>Qty</span>
                            <span>UoM</span>
                            <span />
                          </div>
                          {visibleWorkCenters.map((wc) => {
                        const unsequenced = wc.components.filter((c) => c.subSequenceId == null);
                        const expanded = expandedWorkCenterIds?.has(wc.id) ?? false;
                        return (
                          <WorkCenterDropZone key={wc.id} id={`wc-${wc.id}`}>
                            <div className="flex items-center justify-between bg-neutral-50/60 px-3 py-1.5 dark:bg-neutral-800/20">
                              <button
                                className="flex min-w-0 items-center gap-1.5 text-left text-sm font-semibold text-neutral-800 dark:text-neutral-100"
                                onClick={() => toggleWorkCenterExpanded(wc.id)}
                                aria-label={expanded ? `Collapse ${wc.name}` : `Expand ${wc.name}`}
                              >
                                {expanded ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-neutral-400" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-neutral-400" />}
                                <span className="truncate" title={wc.name}>
                                  {wc.name}
                                </span>
                                <span className="shrink-0 font-mono text-xs font-normal tabular-nums text-neutral-400">({wc.components.length})</span>
                                {wc.reviewStatus === 'pending_review' && (
                                  <Badge tone="warning" className="shrink-0">
                                    Pending Review
                                  </Badge>
                                )}
                              </button>
                              <div className="flex shrink-0 items-center gap-3">
                                {wc.reviewStatus === 'pending_review' && (
                                  <>
                                    <Button size="sm" variant="ghost" disabled={approveWorkCenter.isPending} onClick={() => approveWorkCenter.mutate(wc.id)}>
                                      Approve
                                    </Button>
                                    <button
                                      onClick={() => setWorkCenterPendingReject({ id: wc.id, name: wc.name, componentCount: wc.components.length })}
                                      className="text-xs font-medium text-danger hover:underline"
                                    >
                                      Reject
                                    </button>
                                  </>
                                )}
                                <AddSubSequenceControl onAdd={(description) => addSubSequence.mutate({ workCenterId: wc.id, description })} pending={addSubSequence.isPending} />
                                <button
                                  onClick={() => setWorkCenterPendingDelete({ id: wc.id, name: wc.name, componentCount: wc.components.length })}
                                  aria-label="Delete work center"
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-neutral-400 hover:text-danger" />
                                </button>
                              </div>
                            </div>

                            {expanded && (
                              <>
                                {wc.subSequences.map((seq) => {
                                  const seqComponents = wc.components.filter((c) => c.subSequenceId === seq.id);
                                  return (
                                    <WorkCenterDropZone key={seq.id} id={`seq-${seq.id}`} className="border-t-0">
                                      <div className="flex items-center justify-between border-t border-dashed border-neutral-100 px-3 pl-6 py-1 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                                        <span>
                                          Sub-sequence <span className="font-mono tabular-nums">{seq.sequenceNumber}</span>
                                          {seq.description ? ` — ${seq.description}` : ''}
                                        </span>
                                        <button onClick={() => removeSubSequence.mutate(seq.id)} aria-label="Remove sub-sequence" title="Remove sub-sequence">
                                          <Trash2 className="h-3 w-3 shrink-0 text-neutral-400 hover:text-danger" />
                                        </button>
                                      </div>
                                      {seqComponents.map((c) => (
                                        <ComponentRow key={c.id} c={c} />
                                      ))}
                                      {seqComponents.length === 0 && <p className="px-3 pl-9 py-1 text-xs text-neutral-300">Drop parts here.</p>}
                                    </WorkCenterDropZone>
                                  );
                                })}

                                {unsequenced.length > 0 && (
                                  <div>
                                    {wc.subSequences.length > 0 && (
                                      <div className="border-t border-dashed border-neutral-100 px-3 pl-6 py-1 text-xs text-neutral-400 dark:border-neutral-800">Unsequenced</div>
                                    )}
                                    {unsequenced.map((c) => (
                                      <ComponentRow key={c.id} c={c} />
                                    ))}
                                  </div>
                                )}

                                {wc.components.length === 0 && <p className="px-3 py-2 text-xs text-neutral-400">Drop parts here.</p>}
                              </>
                            )}
                          </WorkCenterDropZone>
                        );
                      })}
                      {allWorkCenters.length === 0 && <p className="px-3 py-3 text-sm text-neutral-400">No work centers yet — add one above.</p>}
                      {allWorkCenters.length > WORK_CENTERS_VISIBLE_DEFAULT && (
                        <div className="border-t border-neutral-100 px-3 py-2 dark:border-neutral-800">
                          <Button size="sm" variant="ghost" onClick={() => setShowAllWorkCenters((v) => !v)}>
                            {showAllWorkCenters ? 'Show first 3' : `Show all ${allWorkCenters.length} work centers`}
                          </Button>
                        </div>
                      )}
                        </div>

                        <ResizeHandle onMouseDown={workCentersPanel.startDrag} isDragging={workCentersPanel.isDragging} className="md:mx-2 md:flex" />

                        <div className="rounded-xl border border-neutral-100 dark:border-neutral-800">
                          <div className="border-b border-neutral-100 px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-800">Unassigned Parts</div>
                          {allUnassigned.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2 border-b border-neutral-100 px-3 py-1.5 dark:border-neutral-800">
                              <Input
                                className="h-7 min-w-0 flex-1 text-xs"
                                placeholder="Search part # or description…"
                                value={unassignedFilter}
                                onChange={(e) => setUnassignedFilter(e.target.value)}
                              />
                              <select
                                value={unassignedSort}
                                onChange={(e) => setUnassignedSort(e.target.value as 'partNumber' | 'description')}
                                className="h-7 shrink-0 rounded-lg border border-neutral-300 bg-white px-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-900"
                                title="Sort unassigned parts"
                              >
                                <option value="partNumber">Sort: Part #</option>
                                <option value="description">Sort: Description</option>
                              </select>
                              {visibleUnassigned.length > 0 && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="shrink-0"
                                  onClick={() => setSelectedUnassigned((prev) => new Set([...prev, ...visibleUnassigned.map((p) => p.componentPartNumber)]))}
                                >
                                  Select all shown ({visibleUnassigned.length})
                                </Button>
                              )}
                            </div>
                          )}
                          <div className={cn(ROW_GRID, 'border-b border-neutral-100 bg-neutral-50 px-3 py-1 text-[11px] font-medium uppercase text-neutral-400 dark:border-neutral-800 dark:bg-neutral-800/40')}>
                            <span>Component</span>
                            <span>Qty</span>
                            <span>UoM</span>
                            <span />
                          </div>
                      {visibleUnassigned.map((p) => (
                        <DraggablePart
                          key={p.componentPartNumber}
                          part={p}
                          selected={selectedUnassigned.has(p.componentPartNumber)}
                          dragGroupSize={selectedUnassigned.has(p.componentPartNumber) ? selectedUnassigned.size : undefined}
                          onToggleSelect={() => toggleUnassignedSelected(p.componentPartNumber)}
                          onFlagOutsideProcess={() =>
                            assignComponent.mutate({ parentPartNumber: selectedNode.partNumber, branch, componentPartNumber: p.componentPartNumber, isOutsideProcess: true })
                          }
                        />
                      ))}
                      {allUnassigned.length === 0 && <p className="px-3 py-2 text-xs text-neutral-400">All parts assigned to a work center.</p>}
                      {allUnassigned.length > 0 && filteredUnassigned.length === 0 && <p className="px-3 py-2 text-xs text-neutral-400">No unassigned parts match "{unassignedFilter}".</p>}
                      {filteredUnassigned.length > UNASSIGNED_VISIBLE_DEFAULT && (
                        <div className="border-t border-neutral-100 px-3 py-2 dark:border-neutral-800">
                          <Button size="sm" variant="ghost" onClick={() => setShowAllUnassigned((v) => !v)}>
                            {showAllUnassigned ? 'Show first 10' : `Show all ${filteredUnassigned.length} parts`}
                          </Button>
                        </div>
                      )}

                      {selectedUnassigned.size > 0 && (
                        <div className="z-10 flex flex-wrap items-center gap-2 rounded-b-xl border-t border-primary-100 bg-primary-50 px-3 py-2 text-xs dark:border-primary-900/40 dark:bg-neutral-800 lg:sticky lg:bottom-0">
                          <span className="font-medium text-neutral-700 dark:text-neutral-200">{selectedUnassigned.size} selected</span>
                          <select
                            value={moveTargetWorkCenterId}
                            onChange={(e) => setMoveTargetWorkCenterId(e.target.value)}
                            className="h-7 rounded-lg border border-neutral-300 bg-white px-2 text-xs dark:border-neutral-700 dark:bg-neutral-900"
                          >
                            <option value="">Move to work center…</option>
                            {allWorkCenters.map((wc) => (
                              <option key={wc.id} value={wc.id}>
                                {wc.name}
                              </option>
                            ))}
                          </select>
                          <Button size="sm" variant="primary" disabled={!moveTargetWorkCenterId || assignComponentsBulk.isPending} onClick={handleMoveSelectedToWorkCenter}>
                            {assignComponentsBulk.isPending ? 'Moving…' : 'Move'}
                          </Button>
                          <button
                            onClick={() => setSelectedUnassigned(new Set())}
                            className="text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                          >
                            Clear
                          </button>
                        </div>
                      )}
                        </div>
                        </div>

                    <p className="mt-2 text-xs text-neutral-400">
                      Note: Acumatica renumbers sub-sequences automatically when this MBOM is converted to a production order — the numbers shown here (1, 2, 3…) are this bridge's
                      own working numbers.
                    </p>
                  </DndContext>
                ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(workCenterPendingDelete)}
        onOpenChange={(open) => !open && setWorkCenterPendingDelete(null)}
        title={`Delete "${workCenterPendingDelete?.name}"?`}
        description={
          workCenterPendingDelete && workCenterPendingDelete.componentCount > 0
            ? `${workCenterPendingDelete.componentCount} part${workCenterPendingDelete.componentCount === 1 ? '' : 's'} currently assigned here will move back to Unassigned Parts, and its sub-sequences will be removed. This cannot be undone.`
            : 'This work center has no parts assigned. This cannot be undone.'
        }
        pending={deleteWorkCenter.isPending}
        onConfirm={() => {
          if (!workCenterPendingDelete) return;
          deleteWorkCenter.mutate(workCenterPendingDelete.id, { onSuccess: () => setWorkCenterPendingDelete(null) });
        }}
      />

      <ConfirmDialog
        open={Boolean(workCenterPendingReject)}
        onOpenChange={(open) => !open && setWorkCenterPendingReject(null)}
        title={`Reject "${workCenterPendingReject?.name}"?`}
        confirmLabel="Reject"
        description={
          workCenterPendingReject && workCenterPendingReject.componentCount > 0
            ? `This work center was auto-created by an Excel import and hasn't been approved. Rejecting removes it — ${workCenterPendingReject.componentCount} part${workCenterPendingReject.componentCount === 1 ? '' : 's'} currently assigned here will move back to Unassigned Parts. This cannot be undone.`
            : "This work center was auto-created by an Excel import and hasn't been approved. It has no parts assigned. This cannot be undone."
        }
        pending={rejectWorkCenter.isPending}
        onConfirm={() => {
          if (!workCenterPendingReject) return;
          rejectWorkCenter.mutate(workCenterPendingReject.id, { onSuccess: () => setWorkCenterPendingReject(null) });
        }}
      />

      <Sheet open={Boolean(importPreview)} onOpenChange={(open) => !open && setImportPreview(null)}>
        <SheetContent onClose={() => setImportPreview(null)}>
          <div className="flex-1 overflow-y-auto p-6">
            {importPreview && (
              <>
                <h2 className="font-display text-lg font-semibold text-neutral-900 dark:text-white">Import Preview</h2>
                <p className="mt-1 text-sm text-neutral-500">{importFile?.name}</p>

                <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800">
                    <div className="text-2xl font-semibold text-neutral-900 dark:text-white">{importPreview.changedCount}</div>
                    <div className="text-xs text-neutral-500">Changed</div>
                  </div>
                  <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800">
                    <div className="text-2xl font-semibold text-neutral-900 dark:text-white">{importPreview.unchangedCount}</div>
                    <div className="text-xs text-neutral-500">Unchanged</div>
                  </div>
                  <div className={cn('rounded-xl p-3', importPreview.errors.length > 0 ? 'bg-danger-bg' : 'bg-neutral-50 dark:bg-neutral-800')}>
                    <div className={cn('text-2xl font-semibold', importPreview.errors.length > 0 ? 'text-danger' : 'text-neutral-900 dark:text-white')}>{importPreview.errors.length}</div>
                    <div className="text-xs text-neutral-500">Errors</div>
                  </div>
                </div>

                {importPreview.isNewRoot && (
                  <div className="mt-4 rounded-xl bg-info-bg p-3 text-sm text-info">
                    <div className="flex items-center gap-1.5 font-medium">
                      <Sparkles className="h-4 w-4 shrink-0" /> This will create a new product: <span className="font-mono">{importPreview.rootPartNumber}</span>
                    </div>
                  </div>
                )}

                {importPreview.newItems.length > 0 && (
                  <div className="mt-4 rounded-xl bg-info-bg p-3 text-sm text-info">
                    <div className="flex items-center gap-1.5 font-medium">
                      <Sparkles className="h-4 w-4 shrink-0" /> {importPreview.newItems.length} new item(s) will be created:
                    </div>
                    <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto text-xs">
                      {importPreview.newItems.map((i) => (
                        <li key={i.partNumber}>
                          <span className="font-mono">{i.partNumber}</span>
                          {i.description ? ` — ${i.description}` : ''}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-xs">Review these in Item Review before pushing them to Acumatica.</p>
                  </div>
                )}

                {importPreview.newEbomLines.length > 0 && (
                  <p className="mt-2 text-xs text-neutral-500">{importPreview.newEbomLines.length} new EBOM line(s) will be created.</p>
                )}

                {importPreview.assignmentsIgnored && (
                  <div className="mt-4 rounded-xl bg-warning-bg p-3 text-sm text-warning">
                    <div className="flex items-center gap-1.5 font-medium">
                      <AlertTriangle className="h-4 w-4 shrink-0" /> No branch selected — Work Center/Sub-Sequence columns in this file will be ignored. Only EBOM structure will be imported.
                    </div>
                  </div>
                )}

                {importPreview.newWorkCenters.length > 0 && (
                  <div className="mt-4 rounded-xl bg-warning-bg p-3 text-sm text-warning">
                    <div className="flex items-center gap-1.5 font-medium">
                      <AlertTriangle className="h-4 w-4 shrink-0" /> {importPreview.newWorkCenters.length} new work center(s) will be created, pending review:
                    </div>
                    <ul className="mt-1 list-inside list-disc">
                      {importPreview.newWorkCenters.map((wc) => (
                        <li key={wc.code}>
                          <span className="font-mono">{wc.code}</span> — {wc.name}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {importPreview.newSubSequences.length > 0 && (
                  <p className="mt-2 text-xs text-neutral-500">{importPreview.newSubSequences.length} new sub-sequence(s) will be created.</p>
                )}

                {importPreview.errors.length > 0 && (
                  <div className="mt-4">
                    <h3 className="text-sm font-semibold text-danger">Errors — fix these in the sheet and re-upload</h3>
                    <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto rounded-xl border border-danger-bg p-2 text-xs text-danger">
                      {importPreview.errors.map((e, i) => (
                        <li key={i}>
                          Row {e.row} ({e.parentPartNumber} / {e.componentPartNumber}): {e.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {importPreview.readOnlyEdits.length > 0 && (
                  <div className="mt-4 rounded-xl bg-info-bg p-3 text-sm text-info">
                    <div className="flex items-center gap-1.5 font-medium">
                      <AlertTriangle className="h-4 w-4 shrink-0" /> {importPreview.readOnlyEdits.length} row(s) edited a read-only column — these edits are ignored:
                    </div>
                    <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto text-xs">
                      {importPreview.readOnlyEdits.map((e, i) => (
                        <li key={i}>
                          Row {e.row} ({e.parentPartNumber} / {e.componentPartNumber}): {e.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {importPreview.sample.length > 0 && (
                  <div className="mt-4">
                    <h3 className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">Sample of changes</h3>
                    <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto rounded-xl border border-neutral-100 p-2 text-xs dark:border-neutral-800">
                      {importPreview.sample.map((s, i) => (
                        <li key={i}>
                          <span className="font-mono">{s.componentPartNumber}</span> (under <span className="font-mono">{s.parentPartNumber}</span>): {s.before} → {s.after}
                        </li>
                      ))}
                    </ul>
                    {importPreview.changedCount > importPreview.sample.length && (
                      <p className="mt-1 text-xs text-neutral-400">+ {importPreview.changedCount - importPreview.sample.length} more not shown</p>
                    )}
                  </div>
                )}

                <div className="mt-6 flex items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={importPreview.errors.length > 0 || importPreview.changedCount === 0 || applyMbomImport.isPending}
                    title={importPreview.errors.length > 0 ? 'Fix errors before applying' : undefined}
                    onClick={handleApplyMbomImport}
                  >
                    {applyMbomImport.isPending ? 'Applying…' : `Apply Import (${importPreview.changedCount} change${importPreview.changedCount === 1 ? '' : 's'})`}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setImportPreview(null)}>
                    Cancel
                  </Button>
                </div>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
