import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DndContext, useDraggable, useDroppable, type DragEndEvent } from '@dnd-kit/core';
import { Plus, Trash2, Wand2, AlertTriangle, Flag, GripVertical, CheckCircle2, XCircle, Ban } from 'lucide-react';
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
  useAssignComponent,
  type ComponentAssignment,
} from '../lib/ebomBuilder.js';
import { useCreateAcumaticaItem, useCreateAcumaticaMbom } from '../lib/acumatica.js';
import { useToast } from '../components/ui/Toast.js';
import { Tree, type TreeNodeData } from '../components/ui/Tree.js';
import { Tabs } from '../components/ui/Tabs.js';
import { Button } from '../components/ui/Button.js';
import { Input } from '../components/ui/Input.js';
import { Badge } from '../components/ui/Badge.js';
import { cn } from '../lib/cn.js';

function findNode(node: TreeNodeData, partNumber: string): TreeNodeData | null {
  if (node.partNumber === partNumber) return node;
  for (const child of node.children) {
    const found = findNode(child, partNumber);
    if (found) return found;
  }
  return null;
}

const ROW_GRID = 'grid grid-cols-[1fr_64px_160px_36px] items-center gap-x-3';

function DraggablePart({
  part,
  onFlagOutsideProcess,
}: {
  part: { componentPartNumber: string; description: string | null; quantityPer: number; uom: string | null };
  onFlagOutsideProcess: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: part.componentPartNumber });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(ROW_GRID, 'border-t border-neutral-50 px-3 py-1.5 text-sm dark:border-neutral-900', isDragging && 'z-50 bg-white opacity-60 shadow-floating dark:bg-neutral-900')}
    >
      <div className="flex min-w-0 items-center gap-2">
        <button {...listeners} {...attributes} className="shrink-0 cursor-grab text-neutral-400 active:cursor-grabbing" aria-label="Drag to assign">
          <GripVertical className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="font-mono tabular-nums">{part.componentPartNumber}</div>
          <div className="truncate text-xs text-neutral-500">{part.description}</div>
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
        <div className="truncate text-xs text-neutral-500">{c.description}</div>
      </div>
      <div className="font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-300">{c.quantityPer}</div>
      <div className="text-xs text-neutral-500">{c.uom}</div>
      <div className="justify-self-end">{c.isOutsideProcess && <Flag className="h-3.5 w-3.5 text-warning" aria-label="Outside process" />}</div>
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
  const [branch, setBranch] = useState('');
  const [rootInput, setRootInput] = useState('');
  const [rootPartNumber, setRootPartNumber] = useState('');
  const [selectedPartNumber, setSelectedPartNumber] = useState<string | null>(null);
  const [view, setView] = useState<'ebom' | 'mbom'>('ebom');
  const [newWorkCenterCode, setNewWorkCenterCode] = useState('');

  const branches = useBranches();
  const branchName = branches.data?.find((b) => b.code === branch)?.name ?? branch;
  const roots = useEbomRoots();
  const tree = useEbomTree(rootPartNumber, branch);

  const selectedNode = tree.data ? findNode(tree.data, selectedPartNumber ?? tree.data.partNumber) : null;

  useEffect(() => {
    if (tree.data && !selectedPartNumber) setSelectedPartNumber(tree.data.partNumber);
  }, [tree.data, selectedPartNumber]);

  // Every M-BOM is branch/location-specific (one E-BOM, many branch M-BOMs — Jul 24 stakeholder
  // review) — bounce back to the E-BOM view rather than silently letting the tab sit "active" with
  // no branch context, which is how work used to get saved against the wrong branch by accident.
  useEffect(() => {
    if (!branch && view === 'mbom') setView('ebom');
  }, [branch, view]);

  const unassigned = useUnassignedComponents(selectedNode?.partNumber, branch);
  const mbomView = useMbomView(selectedNode?.partNumber, branch);
  const workCenterCandidates = useWorkCenterCandidates(branch);
  const createWorkCenter = useCreateWorkCenter(selectedNode?.partNumber, branch);
  const deleteWorkCenter = useDeleteWorkCenter(selectedNode?.partNumber, branch);
  const addSubSequence = useAddSubSequence(selectedNode?.partNumber, branch);
  const assignComponent = useAssignComponent(selectedNode?.partNumber, branch);
  const createAcumaticaItem = useCreateAcumaticaItem();
  const createAcumaticaMbom = useCreateAcumaticaMbom();
  const toast = useToast();

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || !selectedNode) return;
    const overId = String(over.id);

    let workCenterId: number | null = null;
    let subSequenceId: number | null = null;
    if (overId.startsWith('seq-')) {
      const seqId = Number(overId.slice(4));
      const seq = mbomView.data?.flatMap((wc) => wc.subSequences).find((s) => s.id === seqId);
      if (!seq) return;
      workCenterId = seq.workCenterId;
      subSequenceId = seq.id;
    } else if (overId.startsWith('wc-')) {
      workCenterId = Number(overId.slice(3));
    }

    assignComponent.mutate({ parentPartNumber: selectedNode.partNumber, branch, componentPartNumber: String(active.id), workCenterId, subSequenceId });
  }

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
        </div>
      </div>

      <Legend />

      <div className="grid grid-cols-[340px_1fr] gap-4">
        <div className="max-h-[calc(100vh-16rem)] overflow-y-auto rounded-2xl bg-white p-3 shadow-card dark:bg-neutral-900">
          {!rootPartNumber && <p className="p-3 text-sm text-neutral-400">Select or search for a root part number above, then click "Load EBOM".</p>}
          {tree.isError && <p className="p-2 text-sm text-danger">Root "{rootPartNumber}" was not found.</p>}
          {tree.data && <Tree root={tree.data} selectedPartNumber={selectedNode?.partNumber ?? null} onSelect={(n) => setSelectedPartNumber(n.partNumber)} />}
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
          {!rootPartNumber && (
            <p className="p-3 text-sm text-neutral-400">Select or search for a root part number above, then click "Load EBOM" to see its details here.</p>
          )}
          {selectedNode && (
            <>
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
                <div className="mt-4 overflow-x-auto rounded-xl border border-neutral-100 dark:border-neutral-800">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-neutral-100 text-xs uppercase text-neutral-400 dark:border-neutral-800">
                        <th className="py-2 pl-3 pr-2">Component</th>
                        <th className="py-2 pr-2">Description</th>
                        <th className="py-2 pr-3">Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedNode.children.map((c) => (
                        <tr key={c.partNumber} className="border-b border-neutral-50 last:border-0 dark:border-neutral-900">
                          <td className="py-2 pl-3 pr-2 font-mono tabular-nums">{c.partNumber}</td>
                          <td className="py-2 pr-2 text-neutral-600 dark:text-neutral-400">{c.description}</td>
                          <td className="py-2 pr-3 font-mono tabular-nums">{c.quantityPer}</td>
                        </tr>
                      ))}
                      {selectedNode.children.length === 0 && (
                        <tr>
                          <td colSpan={3} className="py-6 text-center text-neutral-400">
                            No child components — this is a leaf part.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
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
                    <div className="mt-4 rounded-xl border border-neutral-100 dark:border-neutral-800">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-3 py-2 dark:border-neutral-800">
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

                      {(selectedNode.mbomSyncStatus === 'missing' || selectedNode.mbomSyncStatus === 'out_of_sync') && (
                        <div
                          className={cn(
                            'flex flex-wrap items-center gap-2 border-b p-3 text-sm',
                            selectedNode.mbomSyncStatus === 'missing'
                              ? 'border-danger-bg bg-danger-bg text-danger'
                              : 'border-warning-bg bg-warning-bg text-warning',
                          )}
                        >
                          {selectedNode.mbomSyncStatus === 'missing' ? <Ban className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
                          <span>
                            {selectedNode.mbomSyncStatus === 'missing'
                              ? 'This item exists in Acumatica but has no M-BOM there yet.'
                              : 'Revision mismatch — this M-BOM is out of sync with Acumatica.'}
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={createAcumaticaMbom.isPending}
                            onClick={() => {
                              const partNumber = selectedNode.partNumber;
                              const wasMissing = selectedNode.mbomSyncStatus === 'missing';
                              createAcumaticaMbom.mutate(
                                { itemNumber: partNumber, branch },
                                {
                                  onSuccess: () =>
                                    toast({
                                      title: `M-BOM ${wasMissing ? 'created for' : 'updated for'} ${partNumber} in Acumatica`,
                                      description: 'The current EBOM structure was pushed to Acumatica as its M-BOM.',
                                      actionLabel: 'View in Acumatica',
                                      actionTo: `/acumatica?item=${encodeURIComponent(partNumber)}`,
                                    }),
                                },
                              );
                            }}
                          >
                            {createAcumaticaMbom.isPending ? 'Saving…' : selectedNode.mbomSyncStatus === 'missing' ? 'Create M-BOM in Acumatica' : 'Update in Acumatica'}
                          </Button>
                        </div>
                      )}

                      <div className={cn(ROW_GRID, 'border-b border-neutral-100 bg-neutral-50 px-3 py-1.5 text-[11px] font-medium uppercase text-neutral-400 dark:border-neutral-800 dark:bg-neutral-800/40')}>
                        <span>Component</span>
                        <span>Qty</span>
                        <span>UoM</span>
                        <span />
                      </div>

                      {mbomView.data?.map((wc) => {
                        const unsequenced = wc.components.filter((c) => c.subSequenceId == null);
                        return (
                          <WorkCenterDropZone key={wc.id} id={`wc-${wc.id}`}>
                            <div className="flex items-center justify-between bg-neutral-50/60 px-3 py-1.5 dark:bg-neutral-800/20">
                              <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">{wc.name}</span>
                              <div className="flex items-center gap-3">
                                <Button size="sm" variant="ghost" onClick={() => addSubSequence.mutate({ workCenterId: wc.id })}>
                                  <Plus className="h-3 w-3" /> Sub-sequence
                                </Button>
                                <button onClick={() => deleteWorkCenter.mutate(wc.id)} aria-label="Delete work center">
                                  <Trash2 className="h-3.5 w-3.5 text-neutral-400 hover:text-danger" />
                                </button>
                              </div>
                            </div>

                            {wc.subSequences.map((seq) => {
                              const seqComponents = wc.components.filter((c) => c.subSequenceId === seq.id);
                              return (
                                <WorkCenterDropZone key={seq.id} id={`seq-${seq.id}`} className="border-t-0">
                                  <div className="border-t border-dashed border-neutral-100 px-3 pl-6 py-1 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                                    Sub-sequence <span className="font-mono tabular-nums">{seq.sequenceNumber}</span>
                                    {seq.description ? ` — ${seq.description}` : ''}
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
                          </WorkCenterDropZone>
                        );
                      })}
                      {(mbomView.data?.length ?? 0) === 0 && <p className="px-3 py-3 text-sm text-neutral-400">No work centers yet — add one above.</p>}

                      <div className="border-t border-neutral-100 px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-800">Unassigned Parts</div>
                      {unassigned.data?.map((p) => (
                        <DraggablePart
                          key={p.componentPartNumber}
                          part={p}
                          onFlagOutsideProcess={() =>
                            assignComponent.mutate({ parentPartNumber: selectedNode.partNumber, branch, componentPartNumber: p.componentPartNumber, isOutsideProcess: true })
                          }
                        />
                      ))}
                      {(unassigned.data?.length ?? 0) === 0 && <p className="px-3 py-2 text-xs text-neutral-400">All parts assigned to a work center.</p>}
                    </div>

                    <p className="mt-2 text-xs text-neutral-400">
                      Note: Acumatica renumbers sub-sequences automatically when this MBOM is converted to a production order — the numbers shown here (10, 11, 12…) are this bridge's
                      own working numbers.
                    </p>
                  </DndContext>
                ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
