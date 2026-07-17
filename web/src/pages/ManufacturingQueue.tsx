import { useMemo, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useTrackBQueue, useTrackBDetail, useRecordTrackBDecision } from '../lib/trackB.js';
import { TrackBStatusBadge } from '../components/StatusBadge.js';
import { Input } from '../components/ui/Input.js';
import { Button } from '../components/ui/Button.js';
import { Sheet, SheetContent } from '../components/ui/Sheet.js';
import { TRACK_B_STATUS_TOKENS } from '../design-system/statusTokens.js';

const ALL_STATUSES = Object.keys(TRACK_B_STATUS_TOKENS);

function StatusChips({ counts, active, onSelect }: { counts: Record<string, number>; active: string | null; onSelect: (s: string | null) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {ALL_STATUSES.map((status) => {
        const count = counts[status] ?? 0;
        const selected = active === status;
        return (
          <button
            key={status}
            onClick={() => onSelect(selected ? null : status)}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              selected ? 'border-primary-600 bg-primary-600 text-white' : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
            }`}
          >
            {status} <span className="tabular-nums opacity-70">({count})</span>
          </button>
        );
      })}
    </div>
  );
}

function DeferForm({ parentPartNumber, onDone }: { parentPartNumber: string; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const record = useRecordTrackBDecision();

  return (
    <div className="mt-3 rounded-md border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-900">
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

function DetailSlideOver() {
  const { parentPartNumber } = useParams();
  const navigate = useNavigate();
  const detail = useTrackBDetail(parentPartNumber);
  const record = useRecordTrackBDecision();

  return (
    <Sheet open={Boolean(parentPartNumber)} onOpenChange={(open) => !open && navigate('/manufacturing/queue')}>
      <SheetContent onClose={() => navigate('/manufacturing/queue')}>
        <div className="flex-1 overflow-y-auto p-6">
          {detail.data && (
            <>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-semibold">{detail.data.parentPartNumber}</h2>
                <span className="text-xs text-neutral-400">branch {detail.data.branch}</span>
              </div>
              <div className="mt-2">
                <TrackBStatusBadge status={detail.data.status} />
              </div>

              {detail.data.status === 'Manually Deferred' ? (
                <div className="mt-3 text-sm">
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
                    <ul className="mt-3 list-inside list-disc text-sm text-danger">
                      {(detail.data.detail.missingComponents as string[]).map((c) => (
                        <li key={c}>
                          Missing from Acumatica:{' '}
                          <Link className="underline" to={`/engineering/queue/${c}`}>
                            {c}
                          </Link>
                        </li>
                      ))}
                      {Boolean(detail.data.detail.parentMissing) && <li>Parent item {detail.data.parentPartNumber} missing from Acumatica</li>}
                    </ul>
                  )}
                  {typeof detail.data.detail.reason === 'string' && !Array.isArray(detail.data.detail.missingComponents) && (
                    <p className="mt-3 text-sm text-danger">{detail.data.detail.reason}</p>
                  )}
                  {detail.data.detail.ebomRevision !== undefined && Array.isArray(detail.data.detail.mbomRevisions) && (
                    <p className="mt-3 text-sm">
                      2BB EBOM revision: <strong>{String(detail.data.detail.ebomRevision)}</strong> · Acumatica MBOM revision(s):{' '}
                      <strong>{(detail.data.detail.mbomRevisions as string[]).join(', ')}</strong>
                    </p>
                  )}
                  <DeferForm parentPartNumber={detail.data.parentPartNumber} onDone={() => {}} />
                </>
              )}

              <h3 className="mt-6 font-display text-sm font-semibold">Line diff (2BB EBOM vs mock Acumatica MBOM)</h3>
              <table className="mt-2 w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 text-xs uppercase text-neutral-500 dark:border-neutral-800">
                    <th className="py-1.5 pr-2">Component</th>
                    <th className="py-1.5 pr-2">In EBOM</th>
                    <th className="py-1.5 pr-2">In MBOM</th>
                    <th className="py-1.5 pr-2">EBOM Qty</th>
                    <th className="py-1.5 pr-2">MBOM Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.data.lineDiff.map((d) => (
                    <tr key={d.componentPartNumber} className={`border-b border-neutral-100 dark:border-neutral-900 ${d.qtyMismatch ? 'border-l-2 border-l-warning bg-warning-bg/40' : ''}`}>
                      <td className="py-1.5 pr-2 tabular-nums">{d.componentPartNumber}</td>
                      <td className="py-1.5 pr-2">{d.inEbom ? '✓' : '—'}</td>
                      <td className="py-1.5 pr-2">{d.inMbom ? '✓' : '—'}</td>
                      <td className="py-1.5 pr-2 tabular-nums">{d.ebomQty ?? '—'}</td>
                      <td className="py-1.5 pr-2 tabular-nums">
                        {d.mbomQty ?? '—'} {d.qtyMismatch && <span className="ml-1 text-xs font-semibold text-warning">MISMATCH</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {detail.data.draftMbom && (
                <>
                  <h3 className="mt-6 font-display text-sm font-semibold">Draft MBOM prefill (2BB-sourced, reviewer-editable — not final)</h3>
                  <table className="mt-2 w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-neutral-200 text-xs uppercase text-neutral-500 dark:border-neutral-800">
                        <th className="py-1.5 pr-2">Component</th>
                        <th className="py-1.5 pr-2">Qty</th>
                        <th className="py-1.5 pr-2">UoM</th>
                        <th className="py-1.5 pr-2">EBOM Revision</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.data.draftMbom.lines.map((l) => (
                        <tr key={l.componentPartNumber} className="border-b border-neutral-100 bg-primary-100/40 dark:border-neutral-900">
                          <td className="py-1.5 pr-2 tabular-nums">{l.componentPartNumber}</td>
                          <td className="py-1.5 pr-2 tabular-nums">{l.qtyPer}</td>
                          <td className="py-1.5 pr-2">{l.uom}</td>
                          <td className="py-1.5 pr-2">{l.ebomRevision}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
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
        <StatusChips counts={counts} active={statusFilter} onSelect={setStatusFilter} />
      </div>

      <div className="mt-4 max-w-sm">
        <Input placeholder="Filter by parent item…" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>

      <table className="mt-4 w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-xs font-medium uppercase tracking-wide text-neutral-500 dark:border-neutral-800">
            <th className="py-2 pr-3">Parent Item</th>
            <th className="py-2 pr-3">Branch</th>
            <th className="py-2 pr-3">Status</th>
            <th className="py-2 pr-3"></th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((c) => (
            <tr key={`${c.parentPartNumber}-${c.branch}`} className="border-b border-neutral-100 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900">
              <td className="py-2 pr-3 font-medium tabular-nums">{c.parentPartNumber}</td>
              <td className="py-2 pr-3 tabular-nums">{c.branch}</td>
              <td className="py-2 pr-3">
                <TrackBStatusBadge status={c.status} />
              </td>
              <td className="py-2 pr-3">
                <Button size="sm" variant="outline" asChild>
                  <Link to={`/manufacturing/queue/${c.parentPartNumber}`}>View</Link>
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {filtered.length === 0 && <p className="py-6 text-center text-sm text-neutral-400">No parents match.</p>}

      <DetailSlideOver />
    </div>
  );
}
