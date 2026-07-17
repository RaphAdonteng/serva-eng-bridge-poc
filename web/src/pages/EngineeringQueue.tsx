import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useCandidateQueue, useExcludedQueue, useItemLookup, useRecordDecision, DECISIONS, type ItemClassification, type RecordDecisionInput } from '../lib/trackA.js';
import { TrackAStatusBadge } from '../components/StatusBadge.js';
import { Input } from '../components/ui/Input.js';
import { Button } from '../components/ui/Button.js';
import { Sheet, SheetContent } from '../components/ui/Sheet.js';

const PAGE_SIZE = 25;

function DecisionForm({ partNumber, onDone }: { partNumber: string; onDone?: () => void }) {
  const [decision, setDecision] = useState<RecordDecisionInput['decision']>('Approve');
  const [reason, setReason] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [ownerOrQuestion, setOwnerOrQuestion] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recordDecision = useRecordDecision();

  const needsReason = ['Reject', 'Defer', 'Promote Exception'].includes(decision);
  const needsFollowUp = decision === 'Defer';
  const needsOwner = decision === 'Needs Clarification';

  return (
    <div className="rounded-md border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex flex-wrap items-center gap-2">
        <select
          className="h-8 rounded-sm border border-neutral-300 bg-white px-2 text-xs dark:border-neutral-700 dark:bg-neutral-900"
          value={decision}
          onChange={(e) => setDecision(e.target.value as RecordDecisionInput['decision'])}
        >
          {DECISIONS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        {needsReason && <Input className="h-8 max-w-[220px] text-xs" placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />}
        {needsFollowUp && <Input type="date" className="h-8 max-w-[160px] text-xs" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} />}
        {needsOwner && (
          <Input className="h-8 max-w-[220px] text-xs" placeholder="Owner / question" value={ownerOrQuestion} onChange={(e) => setOwnerOrQuestion(e.target.value)} />
        )}
        <Button
          size="sm"
          variant="primary"
          onClick={() => {
            setError(null);
            recordDecision.mutate(
              { partNumber, decision, reason: reason || undefined, followUpDate: followUpDate || undefined, ownerOrQuestion: ownerOrQuestion || undefined },
              { onSuccess: () => onDone?.(), onError: (err) => setError(err instanceof Error ? err.message : String(err)) },
            );
          }}
          disabled={recordDecision.isPending}
        >
          Submit
        </Button>
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}

function CandidateRow({ item, expanded, onToggle }: { item: ItemClassification; expanded: boolean; onToggle: () => void }) {
  return (
    <>
      <tr className="border-b border-neutral-100 text-sm hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900">
        <td className="py-2 pr-3 font-medium tabular-nums">{item.partNumber}</td>
        <td className="py-2 pr-3 text-neutral-600 dark:text-neutral-400">{item.description}</td>
        <td className="py-2 pr-3 text-xs text-neutral-500">{item.matchedRules.join(', ') || '(manual)'}</td>
        <td className="py-2 pr-3">{item.latestDecision ? <TrackAStatusBadge status={item.latestDecision.status} /> : <span className="text-xs text-neutral-400">—</span>}</td>
        <td className="py-2 pr-3">
          <Button size="sm" variant="outline" onClick={onToggle}>
            Decide
          </Button>
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={5} className="pb-3">
            <DecisionForm partNumber={item.partNumber} />
          </td>
        </tr>
      )}
    </>
  );
}

function QueueTable({ items }: { items: ItemClassification[] }) {
  const [filter, setFilter] = useState('');
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!filter.trim()) return items;
    const q = filter.toLowerCase();
    return items.filter((i) => i.partNumber.toLowerCase().includes(q) || i.description.toLowerCase().includes(q));
  }, [items, filter]);

  const shown = filter.trim() ? filtered : filtered.slice(0, PAGE_SIZE);

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
          <Input className="pl-8" placeholder="Filter by item number or description…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        <span className="text-xs text-neutral-500">
          {filter.trim() ? `${filtered.length} of ${items.length} match` : `Showing first ${shown.length} of ${items.length}`}
        </span>
      </div>
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-neutral-200 text-xs font-medium uppercase tracking-wide text-neutral-500 dark:border-neutral-800">
            <th className="py-2 pr-3">Item</th>
            <th className="py-2 pr-3">Description</th>
            <th className="py-2 pr-3">Matched Rules</th>
            <th className="py-2 pr-3">Latest Decision</th>
            <th className="py-2 pr-3"></th>
          </tr>
        </thead>
        <tbody>
          {shown.map((item) => (
            <CandidateRow
              key={item.partNumber}
              item={item}
              expanded={expandedRow === item.partNumber}
              onToggle={() => setExpandedRow(expandedRow === item.partNumber ? null : item.partNumber)}
            />
          ))}
        </tbody>
      </table>
      {shown.length === 0 && <p className="py-6 text-center text-sm text-neutral-400">No items.</p>}
    </div>
  );
}

function ManualLookup() {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<string | undefined>(undefined);
  const lookup = useItemLookup(active);

  return (
    <div className="mt-8">
      <h2 className="font-display text-sm font-semibold text-neutral-900 dark:text-white">Manual Lookup / Exception Promotion</h2>
      <p className="mt-1 text-xs text-neutral-500">Look up any 2BB item not shown above, see why it wasn't selected, and promote it with an override reason.</p>
      <div className="mt-2 flex max-w-sm items-center gap-2">
        <Input placeholder="2BB item number, e.g. 278464" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && setActive(query)} />
        <Button variant="primary" size="sm" onClick={() => setActive(query)}>
          Look up
        </Button>
      </div>
      {active && lookup.isError && <p className="mt-3 text-sm text-danger">Item "{active}" was not found.</p>}
      {active && lookup.data && (
        <div className="mt-3 rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
          <div className="text-sm font-medium">
            {lookup.data.partNumber} — {lookup.data.description || '(no description)'}
          </div>
          <div className="mt-1 text-xs text-neutral-500">
            {lookup.data.isCandidate ? (
              <>Already a candidate via: {lookup.data.matchedRules.join(', ')}</>
            ) : (
              <>Not currently a candidate — no Bronze-worthy delta, not on a released EBOM, and no Acumatica mismatch found.</>
            )}
          </div>
          <div className="mt-2">
            <DecisionForm partNumber={lookup.data.partNumber} />
          </div>
        </div>
      )}
    </div>
  );
}

function DetailSlideOver() {
  const { partNumber } = useParams();
  const navigate = useNavigate();
  const lookup = useItemLookup(partNumber);

  return (
    <Sheet open={Boolean(partNumber)} onOpenChange={(open) => !open && navigate('/engineering/queue')}>
      <SheetContent onClose={() => navigate('/engineering/queue')}>
        <div className="flex-1 overflow-y-auto p-6">
          {lookup.data && (
            <>
              <h2 className="font-display text-lg font-semibold">{lookup.data.partNumber}</h2>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{lookup.data.description}</p>
              <div className="mt-4 grid grid-cols-2 gap-4 rounded-md border border-neutral-200 p-4 text-sm dark:border-neutral-800">
                <div className="rounded-sm bg-neutral-50 p-2 dark:bg-neutral-900">
                  <div className="text-xs text-neutral-400">2BB (read-only)</div>
                  <div className="mt-1">UoM: {lookup.data.uom}</div>
                  <div>Delta status: {lookup.data.deltaStatus}</div>
                </div>
                <div className="rounded-sm bg-primary-100 p-2 dark:bg-neutral-800">
                  <div className="text-xs text-neutral-500">Acumatica match</div>
                  {lookup.data.acumaticaMatch ? (
                    <>
                      <div className="mt-1">{lookup.data.acumaticaMatch.description}</div>
                      <div>Revision: {lookup.data.acumaticaMatch.revision}</div>
                    </>
                  ) : (
                    <div className="mt-1 text-neutral-400">No existing Acumatica item</div>
                  )}
                </div>
              </div>
              {lookup.data.mismatchDetails.length > 0 && (
                <ul className="mt-3 list-inside list-disc text-sm text-warning">
                  {lookup.data.mismatchDetails.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              )}
              <div className="mt-4">
                <DecisionForm partNumber={lookup.data.partNumber} onDone={() => navigate('/engineering/queue')} />
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function EngineeringQueue() {
  const candidates = useCandidateQueue();
  const excluded = useExcludedQueue();

  return (
    <div>
      <h1 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">Candidate Review Queue</h1>
      <p className="mt-1 text-sm text-neutral-500">Items flagged by OR-based inclusion logic — not a blind dump of the 2BB extract.</p>
      <div className="mt-4">{candidates.data && <QueueTable items={candidates.data} />}</div>

      <ManualLookup />

      <div className="mt-8">
        <h2 className="font-display text-sm font-semibold text-neutral-900 dark:text-white">Recently Excluded</h2>
        <div className="mt-2">{excluded.data && <QueueTable items={excluded.data} />}</div>
      </div>

      <DetailSlideOver />
    </div>
  );
}
