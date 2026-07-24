import { useMemo, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { AlertTriangle, Plus, Trash2, PackageCheck, PackageX } from 'lucide-react';
import {
  useTrackBQueue,
  useTrackBDetail,
  useRecordTrackBDecision,
  useBomRevisionHistory,
  useManufacturingSteps,
  useAddManufacturingStep,
  useRemoveManufacturingStep,
} from '../lib/trackB.js';
import { TrackBStatusBadge } from '../components/StatusBadge.js';
import { Input } from '../components/ui/Input.js';
import { Button } from '../components/ui/Button.js';
import { Badge } from '../components/ui/Badge.js';
import { Sheet, SheetContent } from '../components/ui/Sheet.js';
import { Tabs } from '../components/ui/Tabs.js';
import { RevisionHistory } from '../components/RevisionHistory.js';
import { TRACK_B_STATUS_TOKENS } from '../design-system/statusTokens.js';

const ALL_STATUSES = Object.keys(TRACK_B_STATUS_TOKENS);

function DeferForm({ parentPartNumber, onDone }: { parentPartNumber: string; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const record = useRecordTrackBDecision();

  return (
    <div className="mt-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-800/50">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="h-8 max-w-[220px] text-xs" placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        <Input type="date" className="h-8 max-w-[160px] text-xs" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} />
        <Button
          size="sm"
          variant="primary"
          onClick={() => {
            setError(null);
            record.mutate({ parentPartNumber, action: 'Manually Deferred', reason, followUpDate }, { onSuccess: onDone, onError: (err) => setError(err instanceof Error ? err.message : String(err)) });
          }}
        >
          Manually Defer
        </Button>
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}

function ManufacturingProcessEditor({ parentPartNumber, branch }: { parentPartNumber: string; branch: string }) {
  const steps = useManufacturingSteps(parentPartNumber);
  const addStep = useAddManufacturingStep();
  const removeStep = useRemoveManufacturingStep();
  const [operationSequence, setOperationSequence] = useState('');
  const [workCenter, setWorkCenter] = useState('');
  const [description, setDescription] = useState('');
  const [setupRunMinutes, setSetupRunMinutes] = useState('');
  const [error, setError] = useState<string | null>(null);

  return (
    <div>
      <h3 className="font-display text-sm font-semibold text-neutral-800 dark:text-neutral-100">Manufacturing Processes</h3>
      <p className="mt-0.5 text-xs text-neutral-500">Convert this EBOM into an MBOM by adding the manufacturing steps — never auto-authored.</p>

      {steps.data && steps.data.length > 0 && (
        <div className="mt-2 overflow-x-auto rounded-xl border border-neutral-100 dark:border-neutral-800">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-100 text-xs uppercase text-neutral-400 dark:border-neutral-800">
                <th className="py-1.5 pl-3 pr-2">Seq</th>
                <th className="py-1.5 pr-2">Work Center</th>
                <th className="py-1.5 pr-2">Description</th>
                <th className="py-1.5 pr-2">Setup/Run (min)</th>
                <th className="py-1.5 pr-3"></th>
              </tr>
            </thead>
            <tbody>
              {steps.data.map((s) => (
                <tr key={s.id} className="border-b border-neutral-50 last:border-0 dark:border-neutral-900">
                  <td className="py-1.5 pl-3 pr-2 font-mono tabular-nums">{s.operationSequence}</td>
                  <td className="py-1.5 pr-2">{s.workCenter}</td>
                  <td className="py-1.5 pr-2 text-neutral-500">{s.description}</td>
                  <td className="py-1.5 pr-2 font-mono tabular-nums">{s.setupRunMinutes ?? '—'}</td>
                  <td className="py-1.5 pr-3">
                    <button onClick={() => removeStep.mutate(s.id)} aria-label="Remove step">
                      <Trash2 className="h-3.5 w-3.5 text-neutral-400 hover:text-danger" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Input className="h-8 w-20 text-xs" placeholder="Seq" value={operationSequence} onChange={(e) => setOperationSequence(e.target.value)} />
        <Input className="h-8 w-32 text-xs" placeholder="Work center" value={workCenter} onChange={(e) => setWorkCenter(e.target.value)} />
        <Input className="h-8 max-w-[220px] text-xs" placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
        <Input className="h-8 w-28 text-xs" placeholder="Minutes" value={setupRunMinutes} onChange={(e) => setSetupRunMinutes(e.target.value)} />
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setError(null);
            if (!operationSequence || !workCenter) {
              setError('Operation sequence and work center are required.');
              return;
            }
            addStep.mutate(
              { parentPartNumber, operationSequence, workCenter, description: description || undefined, setupRunMinutes: setupRunMinutes ? Number(setupRunMinutes) : undefined },
              {
                onSuccess: () => {
                  setOperationSequence('');
                  setWorkCenter('');
                  setDescription('');
                  setSetupRunMinutes('');
                },
                onError: (err) => setError(err instanceof Error ? err.message : String(err)),
              },
            );
          }}
        >
          <Plus className="h-3.5 w-3.5" /> Add step
        </Button>
      </div>
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
      <p className="mt-1 text-xs text-neutral-400">Branch {branch}</p>
    </div>
  );
}

function ExportReadinessToggle({ parentPartNumber, readiness }: { parentPartNumber: string; readiness: 'ready' | 'not_ready' }) {
  const record = useRecordTrackBDecision();
  const isReady = readiness === 'ready';

  return (
    <div className="flex items-center gap-2">
      <Badge tone={isReady ? 'success' : 'neutral-status'}>{isReady ? 'Ready for Export' : 'Not Ready'}</Badge>
      <Button
        size="sm"
        variant="outline"
        onClick={() => record.mutate({ parentPartNumber, action: isReady ? 'Not Ready' : 'Ready for Export' })}
        disabled={record.isPending}
      >
        {isReady ? (
          <>
            <PackageX className="h-3.5 w-3.5" /> Mark Not Ready
          </>
        ) : (
          <>
            <PackageCheck className="h-3.5 w-3.5" /> Mark Ready for Export
          </>
        )}
      </Button>
    </div>
  );
}

function DetailSlideOver() {
  const { parentPartNumber } = useParams();
  const navigate = useNavigate();
  const detail = useTrackBDetail(parentPartNumber);
  const revisions = useBomRevisionHistory(parentPartNumber);
  const record = useRecordTrackBDecision();

  return (
    <Sheet open={Boolean(parentPartNumber)} onOpenChange={(open) => !open && navigate('/manufacturing/queue')}>
      <SheetContent onClose={() => navigate('/manufacturing/queue')}>
        <div className="flex-1 overflow-y-auto p-6">
          {detail.data && (
            <>
              <div className="flex items-center gap-2">
                <h2 className="font-mono text-lg font-semibold tabular-nums">{detail.data.parentPartNumber}</h2>
                <span className="text-xs text-neutral-400">branch {detail.data.branch}</span>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <TrackBStatusBadge status={detail.data.status} />
                <ExportReadinessToggle parentPartNumber={detail.data.parentPartNumber} readiness={detail.data.exportReadiness} />
              </div>

              {detail.data.status === 'Manually Deferred' ? (
                <div className="mt-3 rounded-2xl bg-neutral-50 p-3 text-sm dark:bg-neutral-800/50">
                  <div>Reason: {String(detail.data.detail.reason)}</div>
                  <div>Follow-up: {String(detail.data.detail.followUpDate)}</div>
                  <Button
                    className="mt-2"
                    size="sm"
                    variant="outline"
                    onClick={() => record.mutate({ parentPartNumber: detail.data!.parentPartNumber, action: 'Resume Review' })}
                  >
                    Resume Review (un-defer)
                  </Button>
                </div>
              ) : (
                <>
                  {Array.isArray(detail.data.detail.missingComponents) && (
                    <div className="mt-3 flex items-start gap-2 rounded-2xl bg-danger-bg p-3 text-sm text-danger">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <ul className="list-inside list-disc space-y-1">
                        {(detail.data.detail.missingComponents as string[]).map((c) => (
                          <li key={c}>
                            Missing from Acumatica:{' '}
                            <Link className="font-mono font-medium underline" to={`/engineering/queue/${c}`}>
                              {c}
                            </Link>
                          </li>
                        ))}
                        {Boolean(detail.data.detail.parentMissing) && <li>Parent item {detail.data.parentPartNumber} missing from Acumatica</li>}
                      </ul>
                    </div>
                  )}
                  {typeof detail.data.detail.reason === 'string' && !Array.isArray(detail.data.detail.missingComponents) && (
                    <div className="mt-3 flex items-start gap-2 rounded-2xl bg-danger-bg p-3 text-sm text-danger">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      {detail.data.detail.reason}
                    </div>
                  )}
                  {detail.data.detail.ebomRevision !== undefined && Array.isArray(detail.data.detail.mbomRevisions) && (
                    <p className="mt-3 text-sm">
                      2BB EBOM revision: <strong className="font-mono">{String(detail.data.detail.ebomRevision)}</strong> · Acumatica MBOM revision(s):{' '}
                      <strong className="font-mono">{(detail.data.detail.mbomRevisions as string[]).join(', ')}</strong>
                    </p>
                  )}
                  <DeferForm parentPartNumber={detail.data.parentPartNumber} onDone={() => {}} />
                </>
              )}

              <h3 className="mt-6 font-display text-sm font-semibold text-neutral-800 dark:text-neutral-100">Line diff (2BB EBOM vs mock Acumatica MBOM)</h3>
              <div className="mt-2 overflow-x-auto rounded-2xl border border-neutral-100 dark:border-neutral-800">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-neutral-100 text-xs uppercase text-neutral-400 dark:border-neutral-800">
                      <th className="py-2 pl-3 pr-2">Component</th>
                      <th className="py-2 pr-2">In EBOM</th>
                      <th className="py-2 pr-2">In MBOM</th>
                      <th className="py-2 pr-2">EBOM Qty</th>
                      <th className="py-2 pr-3">MBOM Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.data.lineDiff.map((d) => (
                      <tr
                        key={d.componentPartNumber}
                        className={`border-b border-neutral-50 last:border-0 dark:border-neutral-900 ${d.qtyMismatch ? 'border-l-2 border-l-warning bg-warning-bg/40' : ''}`}
                      >
                        <td className="py-2 pl-3 pr-2 font-mono tabular-nums">{d.componentPartNumber}</td>
                        <td className="py-2 pr-2">{d.inEbom ? '✓' : '—'}</td>
                        <td className="py-2 pr-2">{d.inMbom ? '✓' : '—'}</td>
                        <td className="py-2 pr-2 font-mono tabular-nums">{d.ebomQty ?? '—'}</td>
                        <td className="py-2 pr-3 font-mono tabular-nums">
                          {d.mbomQty ?? '—'} {d.qtyMismatch && <span className="ml-1 font-sans text-xs font-semibold text-warning">MISMATCH</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {detail.data.draftMbom && (
                <>
                  <h3 className="mt-6 font-display text-sm font-semibold text-neutral-800 dark:text-neutral-100">
                    Draft MBOM prefill (2BB-sourced, reviewer-editable — not final)
                  </h3>
                  <div className="mt-2 overflow-x-auto rounded-2xl border border-neutral-100 dark:border-neutral-800">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-neutral-100 text-xs uppercase text-neutral-400 dark:border-neutral-800">
                          <th className="py-2 pl-3 pr-2">Component</th>
                          <th className="py-2 pr-2">Qty</th>
                          <th className="py-2 pr-2">UoM</th>
                          <th className="py-2 pr-3">EBOM Revision</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.data.draftMbom.lines.map((l) => (
                          <tr key={l.componentPartNumber} className="border-b border-neutral-50 bg-primary-50/60 last:border-0 dark:border-neutral-900 dark:bg-primary-600/10">
                            <td className="py-2 pl-3 pr-2 font-mono tabular-nums">{l.componentPartNumber}</td>
                            <td className="py-2 pr-2 font-mono tabular-nums">{l.qtyPer}</td>
                            <td className="py-2 pr-2">{l.uom}</td>
                            <td className="py-2 pr-3">{l.ebomRevision}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <div className="mt-6">
                <ManufacturingProcessEditor parentPartNumber={detail.data.parentPartNumber} branch={detail.data.branch} />
              </div>

              <div className="mt-6">
                <RevisionHistory entries={revisions.data} />
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function ManufacturingQueue() {
  const queue = useTrackBQueue();
  const [filter, setFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const item of queue.data ?? []) c[item.status] = (c[item.status] ?? 0) + 1;
    return c;
  }, [queue.data]);

  const filtered = useMemo(() => {
    let rows = queue.data ?? [];
    if (statusFilter) rows = rows.filter((r) => r.status === statusFilter);
    if (filter.trim()) rows = rows.filter((r) => r.parentPartNumber.toLowerCase().includes(filter.toLowerCase()));
    return rows;
  }, [queue.data, statusFilter, filter]);

  return (
    <div>
      <h1 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">EBOM-to-MBOM Alignment Queue</h1>
      <p className="mt-1 text-sm text-neutral-500">Compared at (parent item, branch) grain — branch simplified to a single default value for this build.</p>

      <div className="mt-4">
        <Tabs items={ALL_STATUSES.map((status) => ({ key: status, label: status, count: counts[status] ?? 0 }))} active={statusFilter} onSelect={setStatusFilter} />
      </div>

      <div className="mt-4 rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
        <div className="max-w-sm">
          <Input placeholder="Filter by parent item…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 text-xs font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-800">
                <th className="py-2 pr-3">Parent Item</th>
                <th className="py-2 pr-3">Branch</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={`${c.parentPartNumber}-${c.branch}`} className="border-b border-neutral-100 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-800/60">
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-neutral-800 dark:text-neutral-100">{c.parentPartNumber}</td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-neutral-500">{c.branch}</td>
                  <td className="py-2.5 pr-3">
                    <TrackBStatusBadge status={c.status} />
                  </td>
                  <td className="py-2.5 pr-3">
                    <Button size="sm" variant="outline" asChild>
                      <Link to={`/manufacturing/queue/${c.parentPartNumber}`}>View</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && <p className="py-6 text-center text-sm text-neutral-400">No parents match.</p>}
      </div>

      <DetailSlideOver />
    </div>
  );
}
