import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { format } from 'date-fns';
import { Search, Download, FileWarning, Pencil, Check, X, GitCompare, Send, CheckCircle2, AlertTriangle } from 'lucide-react';
import {
  useCandidateQueue,
  useExcludedQueue,
  useItemLookup,
  useRecordDecision,
  useExportPreview,
  useUpdateItem,
  useMarkReadyForManufacturing,
  useItemRevisionHistory,
  useRevisionDispositionHistory,
  useRecordRevisionDisposition,
  DECISIONS,
  REVISION_DISPOSITIONS,
  REVISION_DISPOSITION_LABELS,
  REWORK_REFERENCE_TYPES,
  REWORK_REFERENCE_TYPE_LABELS,
  NOTIFIABLE_ROLES,
  type ItemClassification,
  type ItemAttributesShape,
  type RecordDecisionInput,
  type RevisionDisposition,
  type ReworkReferenceType,
} from '../lib/trackA.js';
import { useUpdateItemAttributes, useDerivedDefaults, VALUATION_METHODS } from '../lib/itemAttributes.js';
import { TrackAStatusBadge, TrackBStatusBadge } from '../components/StatusBadge.js';
import { Input } from '../components/ui/Input.js';
import { Button } from '../components/ui/Button.js';
import { Badge } from '../components/ui/Badge.js';
import { Sheet, SheetContent } from '../components/ui/Sheet.js';
import { Tabs } from '../components/ui/Tabs.js';
import { RevisionHistory } from '../components/RevisionHistory.js';

function downloadCsv(csv: string, filename: string) {
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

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
    <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-800/50">
      <div className="flex flex-wrap items-center gap-2">
        <select
          className="h-8 rounded-xl border border-neutral-300 bg-white px-2 text-xs dark:border-neutral-700 dark:bg-neutral-900"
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

// What should actually happen to inventory/manufacturing because a revision changed — distinct from
// DecisionForm above (that's "is this item record ready to proceed"). Only shown when the item has a
// detected Acumatica revision mismatch (see DetailSlideOver).
function RevisionDispositionForm({ partNumber }: { partNumber: string }) {
  const [disposition, setDisposition] = useState<RevisionDisposition>('no_impact');
  const [reason, setReason] = useState('');
  const [ncrLocation, setNcrLocation] = useState('');
  const [reworkReferenceType, setReworkReferenceType] = useState<ReworkReferenceType>('work_order');
  const [reworkReferenceNumber, setReworkReferenceNumber] = useState('');
  const [notifyRoles, setNotifyRoles] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const record = useRecordRevisionDisposition();
  const history = useRevisionDispositionHistory(partNumber);

  const needsScrapFields = disposition === 'scrap';
  const needsReworkFields = disposition === 'send_for_rework';

  function toggleRole(role: string) {
    setNotifyRoles((prev) => {
      const next = new Set(prev);
      if (next.has(role)) next.delete(role);
      else next.add(role);
      return next;
    });
  }

  return (
    <div className="mt-3 rounded-2xl border border-warning-bg bg-warning-bg/30 p-3 dark:border-warning-bg/40">
      <h3 className="flex items-center gap-1.5 font-display text-sm font-semibold text-neutral-800 dark:text-neutral-100">
        <AlertTriangle className="h-4 w-4 text-warning" /> Revision Disposition
      </h3>
      <p className="mt-1 text-xs text-neutral-500">What should happen to inventory/manufacturing because this revision changed?</p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select
          className="h-8 rounded-xl border border-neutral-300 bg-white px-2 text-xs dark:border-neutral-700 dark:bg-neutral-900"
          value={disposition}
          onChange={(e) => setDisposition(e.target.value as RevisionDisposition)}
        >
          {REVISION_DISPOSITIONS.map((d) => (
            <option key={d} value={d}>
              {REVISION_DISPOSITION_LABELS[d]}
            </option>
          ))}
        </select>
        {needsScrapFields && (
          <>
            <Input className="h-8 max-w-[200px] text-xs" placeholder="ECR reason" value={reason} onChange={(e) => setReason(e.target.value)} />
            <Input className="h-8 max-w-[160px] text-xs" placeholder="NCR location" value={ncrLocation} onChange={(e) => setNcrLocation(e.target.value)} />
          </>
        )}
        {needsReworkFields && (
          <>
            <select
              className="h-8 rounded-xl border border-neutral-300 bg-white px-2 text-xs dark:border-neutral-700 dark:bg-neutral-900"
              value={reworkReferenceType}
              onChange={(e) => setReworkReferenceType(e.target.value as ReworkReferenceType)}
            >
              {REWORK_REFERENCE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {REWORK_REFERENCE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <Input className="h-8 max-w-[180px] text-xs" placeholder="Reference #" value={reworkReferenceNumber} onChange={(e) => setReworkReferenceNumber(e.target.value)} />
          </>
        )}
        {disposition === 'use_up_stock' && <Input className="h-8 max-w-[220px] text-xs" placeholder="Note (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-neutral-500">
        <span>Notify:</span>
        {NOTIFIABLE_ROLES.map((role) => (
          <label key={role} className="flex items-center gap-1 capitalize">
            <input type="checkbox" checked={notifyRoles.has(role)} onChange={() => toggleRole(role)} /> {role}
          </label>
        ))}
      </div>

      <div className="mt-3">
        <Button
          size="sm"
          variant="primary"
          disabled={record.isPending}
          onClick={() => {
            setError(null);
            record.mutate(
              {
                partNumber,
                disposition,
                reason: reason || undefined,
                ncrLocation: ncrLocation || undefined,
                reworkReferenceType: needsReworkFields ? reworkReferenceType : undefined,
                reworkReferenceNumber: reworkReferenceNumber || undefined,
                notifyRoles: [...notifyRoles],
              },
              {
                onSuccess: () => {
                  setReason('');
                  setNcrLocation('');
                  setReworkReferenceNumber('');
                  setNotifyRoles(new Set());
                },
                onError: (err) => setError(err instanceof Error ? err.message : String(err)),
              },
            );
          }}
        >
          Record Disposition
        </Button>
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}

      {history.data && history.data.length > 0 && (
        <ol className="mt-3 space-y-2 border-l border-neutral-200 pl-3 dark:border-neutral-700">
          {history.data.map((h) => (
            <li key={h.id} className="text-sm">
              <div className="flex items-center gap-2">
                <span className="font-medium text-neutral-800 dark:text-neutral-100">{REVISION_DISPOSITION_LABELS[h.disposition]}</span>
                <span className="text-xs text-neutral-400">
                  {format(new Date(h.decidedAt), 'MMM d, yyyy')} — {h.decidedBy}
                </span>
              </div>
              {h.reason && <p className="text-xs text-neutral-500">{h.reason}</p>}
              {h.ncrLocation && <p className="text-xs text-neutral-500">NCR: {h.ncrLocation}</p>}
              {h.reworkReferenceType && (
                <p className="text-xs text-neutral-500">
                  {REWORK_REFERENCE_TYPE_LABELS[h.reworkReferenceType]}: {h.reworkReferenceNumber}
                </p>
              )}
              {h.notifyRoles.length > 0 && <p className="text-xs text-neutral-400">Notified: {h.notifyRoles.join(', ')}</p>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function CandidateRow({ item, expanded, onToggle }: { item: ItemClassification; expanded: boolean; onToggle: () => void }) {
  return (
    <>
      <tr className="border-b border-neutral-100 text-sm hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-800/60">
        <td className="py-2.5 pr-3 font-mono tabular-nums text-neutral-800 dark:text-neutral-100">{item.partNumber}</td>
        <td className="py-2.5 pr-3 text-neutral-600 dark:text-neutral-400">{item.description}</td>
        <td className="py-2.5 pr-3 text-xs text-neutral-500">{item.matchedRules.join(', ') || '(manual)'}</td>
        <td className="py-2.5 pr-3">{item.latestDecision ? <TrackAStatusBadge status={item.latestDecision.status} /> : <span className="text-xs text-neutral-400">—</span>}</td>
        <td className="py-2.5 pr-3">
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link to={`/engineering/queue/${item.partNumber}`}>View</Link>
            </Button>
            <Button size="sm" variant="outline" onClick={onToggle}>
              Decide
            </Button>
          </div>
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
    <div className="rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
      <div className="mb-3 flex items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
          <Input className="pl-9" placeholder="Filter by item number or description…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        <span className="text-xs text-neutral-500">
          {filter.trim() ? `${filtered.length} of ${items.length} match` : `Showing first ${shown.length} of ${items.length}`}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-neutral-200 text-xs font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-800">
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
      </div>
      {shown.length === 0 && <p className="py-6 text-center text-sm text-neutral-400">No items.</p>}
    </div>
  );
}

function ManualLookup() {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<string | undefined>(undefined);
  const lookup = useItemLookup(active);

  return (
    <div className="mt-6 rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
      <h2 className="font-display text-sm font-semibold text-neutral-900 dark:text-white">Manual Lookup / Exception Promotion</h2>
      <p className="mt-1 text-xs text-neutral-500">Look up any 2BB item not shown above, see why it wasn't selected, and promote it with an override reason.</p>
      <div className="mt-3 flex max-w-sm items-center gap-2">
        <Input placeholder="2BB item number, e.g. 278464" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && setActive(query)} />
        <Button variant="primary" size="sm" onClick={() => setActive(query)}>
          Look up
        </Button>
      </div>
      {active && lookup.isError && <p className="mt-3 text-sm text-danger">Item "{active}" was not found.</p>}
      {active && lookup.data && (
        <div className="mt-3 rounded-2xl border border-neutral-200 p-3 dark:border-neutral-800">
          <div className="flex items-center justify-between">
            <div className="font-mono text-sm font-medium tabular-nums">
              {lookup.data.partNumber} — <span className="font-sans font-normal text-neutral-600 dark:text-neutral-400">{lookup.data.description || '(no description)'}</span>
            </div>
            <Button size="sm" variant="outline" asChild>
              <Link to={`/engineering/queue/${lookup.data.partNumber}`}>View full details</Link>
            </Button>
          </div>
          <div className="mt-1 text-xs text-neutral-500">
            {lookup.data.isCandidate ? (
              <>Already a candidate via: {lookup.data.matchedRules.join(', ')}</>
            ) : (
              <>Not currently a candidate — no Bronze-worthy delta, not on a released EBOM, and no Acumatica mismatch found.</>
            )}
          </div>
          <div className="mt-3">
            <DecisionForm partNumber={lookup.data.partNumber} />
          </div>
        </div>
      )}
    </div>
  );
}

function EditableField({ label, value, onSave }: { label: string; value: string; onSave: (next: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  if (!editing) {
    return (
      <div className="group flex items-center gap-1.5">
        <span>{value}</span>
        <button
          className="opacity-0 transition-opacity group-hover:opacity-100"
          onClick={() => {
            setDraft(value);
            setEditing(true);
          }}
          aria-label={`Edit ${label}`}
        >
          <Pencil className="h-3 w-3 text-neutral-400 hover:text-primary-600" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <Input className="h-7 max-w-[220px] text-xs" value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
      <button
        onClick={() => {
          onSave(draft);
          setEditing(false);
        }}
        aria-label={`Save ${label}`}
      >
        <Check className="h-4 w-4 text-success" />
      </button>
      <button onClick={() => setEditing(false)} aria-label="Cancel">
        <X className="h-4 w-4 text-neutral-400" />
      </button>
    </div>
  );
}

const ITEM_CLASS_OPTIONS = ['Standard Stock Item', 'Serialized Stock Item', 'Non-Stock Item', 'Finished Good'];
const POSTING_CLASS_OPTIONS = ['RAW MATERIALS', 'FINISHED GOODS', 'WORK IN PROCESS'];
const TYPE_OPTIONS = ['Component Part', 'Subassembly', 'Finished Good'];
const TAX_CATEGORY_OPTIONS = ['Standard', 'Exempt', 'Non-Taxable'];
const LOT_SERIAL_CLASS_OPTIONS = ['Not Tracked', 'Serial Numbered', 'Lot Numbered'];

function Select({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-8 w-full rounded-xl border border-neutral-300 bg-white px-2 text-xs dark:border-neutral-700 dark:bg-neutral-900"
    >
      <option value="">—</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

// Section 3 field set (item-bridge-poc-revision-plan.md) — replaces the old assumed field list.
// Item Class / Lot-Serial Class have a Valuation-Method-derived default (never locked, always
// overridable — the derivation rule itself is an open question, see docs/open_questions.md).
function ItemAttributesForm({ partNumber, attributes }: { partNumber: string; attributes: ItemAttributesShape }) {
  const [form, setForm] = useState(attributes);
  const [uomDiffer, setUomDiffer] = useState(attributes.salesUnit !== attributes.baseUnit || attributes.purchaseUnit !== attributes.baseUnit);
  const [touchedDerived, setTouchedDerived] = useState(false);
  const update = useUpdateItemAttributes();
  const derived = useDerivedDefaults(form.valuationMethod ?? undefined);
  const skipDerivedEffect = useRef(true);

  function set<K extends keyof ItemAttributesShape>(key: K, value: ItemAttributesShape[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function handleValuationMethodChange(value: string) {
    set('valuationMethod', value);
  }

  // Applies the Valuation-Method-derived defaults once the query for the *new* value resolves —
  // reading derived.data synchronously in the onChange above would still reflect the previous
  // valuationMethod, since the query only refetches on the next render. Skipped on mount so it
  // doesn't clobber already-saved Item Class / Lot-Serial Class values.
  useEffect(() => {
    if (skipDerivedEffect.current) {
      skipDerivedEffect.current = false;
      return;
    }
    if (!touchedDerived && derived.data) {
      setForm((f) => ({ ...f, itemClass: derived.data!.itemClass, lotSerialClass: derived.data!.lotSerialClass }));
    }
  }, [derived.data, touchedDerived]);

  return (
    <div className="mt-4 rounded-2xl border border-neutral-200 p-3 dark:border-neutral-800">
      <h3 className="font-display text-sm font-semibold text-neutral-800 dark:text-neutral-100">Item Attributes</h3>
      <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
        <label className="space-y-1">
          <span className="text-neutral-500">Type</span>
          <Select value={form.type ?? ''} onChange={(v) => set('type', v)} options={TYPE_OPTIONS} />
        </label>
        <label className="space-y-1">
          <span className="text-neutral-500">Valuation Method</span>
          <Select value={form.valuationMethod ?? ''} onChange={handleValuationMethodChange} options={[...VALUATION_METHODS]} />
        </label>
        <label className="space-y-1">
          <span className="text-neutral-500">Item Class</span>
          <Select
            value={form.itemClass ?? ''}
            onChange={(v) => {
              set('itemClass', v);
              setTouchedDerived(true);
            }}
            options={ITEM_CLASS_OPTIONS}
          />
        </label>
        <label className="space-y-1">
          <span className="text-neutral-500">Posting Class</span>
          <Select value={form.postingClass ?? ''} onChange={(v) => set('postingClass', v)} options={POSTING_CLASS_OPTIONS} />
        </label>
        <label className="space-y-1">
          <span className="text-neutral-500">Lot/Serial Class</span>
          <Select
            value={form.lotSerialClass ?? ''}
            onChange={(v) => {
              set('lotSerialClass', v);
              setTouchedDerived(true);
            }}
            options={LOT_SERIAL_CLASS_OPTIONS}
          />
        </label>
        <label className="space-y-1">
          <span className="text-neutral-500">Tax Category</span>
          <Select value={form.taxCategory ?? ''} onChange={(v) => set('taxCategory', v)} options={TAX_CATEGORY_OPTIONS} />
        </label>
        <label className="flex items-center gap-2 pt-4">
          <input type="checkbox" checked={form.isKit} onChange={(e) => set('isKit', e.target.checked)} />
          <span className="text-neutral-500">Is a Kit</span>
        </label>
        <label className="space-y-1">
          <span className="text-neutral-500">Revision Number</span>
          <Input className="h-8 text-xs" value={form.revisionNumber ?? ''} onChange={(e) => set('revisionNumber', e.target.value)} />
        </label>
      </div>

      <div className="mt-3 border-t border-neutral-100 pt-3 dark:border-neutral-800">
        <div className="flex items-center justify-between">
          <span className="text-xs text-neutral-500">Unit of Measure</span>
          <label className="flex items-center gap-1.5 text-xs text-neutral-400">
            <input type="checkbox" checked={uomDiffer} onChange={(e) => setUomDiffer(e.target.checked)} />
            Sales/Purchase differ from Base
          </label>
        </div>
        <div className="mt-1.5 grid grid-cols-3 gap-2">
          <label className="space-y-1">
            <span className="text-[11px] text-neutral-400">Base</span>
            <Input
              className="h-8 text-xs"
              value={form.baseUnit ?? ''}
              onChange={(e) => {
                const v = e.target.value;
                setForm((f) => ({ ...f, baseUnit: v, ...(uomDiffer ? {} : { salesUnit: v, purchaseUnit: v }) }));
              }}
            />
          </label>
          {uomDiffer && (
            <>
              <label className="space-y-1">
                <span className="text-[11px] text-neutral-400">Sales</span>
                <Input className="h-8 text-xs" value={form.salesUnit ?? ''} onChange={(e) => set('salesUnit', e.target.value)} />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-neutral-400">Purchase</span>
                <Input className="h-8 text-xs" value={form.purchaseUnit ?? ''} onChange={(e) => set('purchaseUnit', e.target.value)} />
              </label>
            </>
          )}
        </div>
      </div>

      <Button
        className="mt-3"
        size="sm"
        variant="primary"
        onClick={() =>
          update.mutate({
            partNumber,
            itemClass: form.itemClass ?? undefined,
            postingClass: form.postingClass ?? undefined,
            type: form.type ?? undefined,
            isKit: form.isKit,
            valuationMethod: form.valuationMethod ?? undefined,
            taxCategory: form.taxCategory ?? undefined,
            lotSerialClass: form.lotSerialClass ?? undefined,
            baseUnit: form.baseUnit ?? undefined,
            salesUnit: uomDiffer ? (form.salesUnit ?? undefined) : (form.baseUnit ?? undefined),
            purchaseUnit: uomDiffer ? (form.purchaseUnit ?? undefined) : (form.baseUnit ?? undefined),
            revisionNumber: form.revisionNumber ?? undefined,
          })
        }
        disabled={update.isPending}
      >
        {update.isPending ? 'Saving…' : 'Save Attributes'}
      </Button>
      {update.isSuccess && <span className="ml-2 text-xs text-success">Saved.</span>}
    </div>
  );
}

function DetailSlideOver() {
  const { partNumber } = useParams();
  const navigate = useNavigate();
  const lookup = useItemLookup(partNumber);
  const revisions = useItemRevisionHistory(partNumber);
  const updateItem = useUpdateItem();
  const markReady = useMarkReadyForManufacturing();
  const [readyError, setReadyError] = useState<string | null>(null);

  const data = lookup.data;
  const isApproved = data?.latestDecision?.status === 'approved';
  const isReadyForMfg = Boolean(data?.latestDecision?.readyForManufacturingAt);

  return (
    <Sheet open={Boolean(partNumber)} onOpenChange={(open) => !open && navigate('/engineering/queue')}>
      <SheetContent onClose={() => navigate('/engineering/queue')}>
        <div className="flex-1 overflow-y-auto p-6">
          {data && (
            <>
              <div className="flex items-center gap-2">
                <h2 className="font-mono text-lg font-semibold tabular-nums">{data.partNumber}</h2>
                {data.hasOverride && <Badge tone="info">Edited</Badge>}
              </div>
              <div className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                <EditableField label="description" value={data.description} onSave={(next) => updateItem.mutate({ partNumber: data.partNumber, description: next })} />
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800">
                  <div className="text-xs font-medium uppercase tracking-wide text-neutral-400">2BB (read-only)</div>
                  <div className="mt-1.5">
                    Description: <span>{data.original.description}</span>
                  </div>
                  <div>
                    UoM: <span className="font-mono">{data.original.uom}</span>
                  </div>
                  <div>Delta status: {data.deltaStatus}</div>
                </div>
                <div className="rounded-xl bg-primary-50 p-3 dark:bg-primary-600/10">
                  <div className="text-xs font-medium uppercase tracking-wide text-neutral-500">Acumatica match</div>
                  {data.acumaticaMatch ? (
                    <>
                      <div className="mt-1.5">{data.acumaticaMatch.description}</div>
                      <div>
                        Revision: <span className="font-mono">{data.acumaticaMatch.revision}</span>
                      </div>
                    </>
                  ) : (
                    <div className="mt-1.5 text-neutral-400">No existing Acumatica item</div>
                  )}
                </div>
              </div>

              <div className="mt-3 flex items-center gap-2 text-sm">
                <span className="text-neutral-500">UoM (2BB, editable):</span>
                <EditableField label="uom" value={data.uom ?? ''} onSave={(next) => updateItem.mutate({ partNumber: data.partNumber, uom: next })} />
              </div>

              <ItemAttributesForm partNumber={data.partNumber} attributes={data.attributes} />

              {data.mismatchDetails.length > 0 && (
                <ul className="mt-3 list-inside list-disc text-sm text-warning">
                  {data.mismatchDetails.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              )}

              {data.mismatchDetails.some((m) => m.startsWith('revision differs')) && <RevisionDispositionForm partNumber={data.partNumber} />}

              <div className="mt-4 rounded-2xl border border-neutral-200 p-3 dark:border-neutral-800">
                {isReadyForMfg ? (
                  <div className="flex items-center gap-1.5 text-sm font-medium text-success">
                    <CheckCircle2 className="h-4 w-4" /> Ready for Manufacturing — forwarded, Manufacturing has been notified
                  </div>
                ) : (
                  <>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!isApproved || markReady.isPending}
                      onClick={() => {
                        setReadyError(null);
                        markReady.mutate(data.partNumber, { onError: (err) => setReadyError(err instanceof Error ? err.message : String(err)) });
                      }}
                    >
                      <Send className="h-3.5 w-3.5" /> Mark Ready for Manufacturing
                    </Button>
                    {!isApproved && <p className="mt-1.5 text-xs text-neutral-400">Approve this item first.</p>}
                    {readyError && <p className="mt-1.5 text-xs text-danger">{readyError}</p>}
                  </>
                )}
              </div>

              <div className="mt-4">
                <DecisionForm partNumber={data.partNumber} onDone={() => navigate('/engineering/queue')} />
              </div>

              {data.bomComparison && (
                <div className="mt-6">
                  <h3 className="flex items-center gap-1.5 font-display text-sm font-semibold text-neutral-800 dark:text-neutral-100">
                    <GitCompare className="h-4 w-4 text-neutral-400" /> MBOM in Acumatica (read-only)
                  </h3>
                  <div className="mt-2">
                    <TrackBStatusBadge status={data.bomComparison.status} />
                  </div>
                  <div className="mt-2 overflow-x-auto rounded-xl border border-neutral-100 dark:border-neutral-800">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-neutral-100 text-xs uppercase text-neutral-400 dark:border-neutral-800">
                          <th className="py-1.5 pl-3 pr-2">Component</th>
                          <th className="py-1.5 pr-2">EBOM Qty</th>
                          <th className="py-1.5 pr-3">MBOM Qty</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.bomComparison.lineDiff.map((l) => (
                          <tr key={l.componentPartNumber} className="border-b border-neutral-50 last:border-0 dark:border-neutral-900">
                            <td className="py-1.5 pl-3 pr-2 font-mono tabular-nums">{l.componentPartNumber}</td>
                            <td className="py-1.5 pr-2 font-mono tabular-nums">{l.ebomQty ?? '—'}</td>
                            <td className="py-1.5 pr-3 font-mono tabular-nums">
                              {l.mbomQty ?? '—'} {l.qtyMismatch && <span className="ml-1 font-sans text-xs font-semibold text-warning">MISMATCH</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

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

function ExportPanel() {
  const exportPreview = useExportPreview();

  return (
    <div className="mt-6 rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-sm font-semibold text-neutral-900 dark:text-white">Export to Acumatica</h2>
          <p className="mt-1 text-xs text-neutral-500">Only Approved records with all hard-required fields present are included.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => exportPreview.mutate()} disabled={exportPreview.isPending}>
          {exportPreview.isPending ? 'Building…' : 'Preview Export'}
        </Button>
      </div>

      {exportPreview.data && (
        <div className="mt-4">
          <div className="flex items-center justify-between rounded-xl bg-success-bg px-3 py-2 text-sm text-success">
            <span>{exportPreview.data.includedCount} record(s) ready for import</span>
            <Button
              size="sm"
              variant="primary"
              onClick={() => downloadCsv(exportPreview.data!.csv, 'track_a_export.csv')}
            >
              <Download className="h-3.5 w-3.5" /> Download CSV
            </Button>
          </div>

          {exportPreview.data.skipped.length > 0 && (
            <div className="mt-3 rounded-xl bg-warning-bg p-3 text-sm text-warning">
              <div className="flex items-center gap-1.5 font-medium">
                <FileWarning className="h-4 w-4" /> {exportPreview.data.skipped.length} skipped — missing hard-required fields
              </div>
              <ul className="mt-1.5 space-y-1 text-xs">
                {exportPreview.data.skipped.map((s) => (
                  <li key={s.partNumber}>
                    <span className="font-mono font-medium">{s.partNumber}</span>: {s.missingFields.join(', ')}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

type StatusTabKey = 'unreviewed' | 'approved' | 'rejected' | 'deferred' | 'needs_clarification' | 'promoted_exception' | 'ready_for_manufacturing';

function matchesTab(item: ItemClassification, tab: StatusTabKey): boolean {
  if (tab === 'unreviewed') return !item.latestDecision;
  if (tab === 'ready_for_manufacturing') return Boolean(item.latestDecision?.readyForManufacturingAt);
  return item.latestDecision?.status === tab;
}

export function EngineeringQueue() {
  const candidates = useCandidateQueue();
  const excluded = useExcludedQueue();
  const [tab, setTab] = useState<string | null>(null);

  const tabbedCandidates = useMemo(() => {
    if (!candidates.data) return candidates.data;
    if (!tab) return candidates.data;
    return candidates.data.filter((item) => matchesTab(item, tab as StatusTabKey));
  }, [candidates.data, tab]);

  const counts = useMemo(() => {
    const c: Record<StatusTabKey, number> = {
      unreviewed: 0,
      approved: 0,
      rejected: 0,
      deferred: 0,
      needs_clarification: 0,
      promoted_exception: 0,
      ready_for_manufacturing: 0,
    };
    for (const item of candidates.data ?? []) {
      (Object.keys(c) as StatusTabKey[]).forEach((key) => {
        if (matchesTab(item, key)) c[key] += 1;
      });
    }
    return c;
  }, [candidates.data]);

  return (
    <div>
      <h1 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">Candidate Review Queue</h1>
      <p className="mt-1 text-sm text-neutral-500">Items flagged by OR-based inclusion logic — not a blind dump of the 2BB extract.</p>

      <div className="mt-4">
        <Tabs
          items={[
            { key: 'unreviewed', label: 'Unreviewed', count: counts.unreviewed },
            { key: 'approved', label: 'Approved', count: counts.approved },
            { key: 'ready_for_manufacturing', label: 'Ready for Mfg', count: counts.ready_for_manufacturing },
            { key: 'rejected', label: 'Rejected', count: counts.rejected },
            { key: 'deferred', label: 'Deferred', count: counts.deferred },
            { key: 'needs_clarification', label: 'Needs Clarification', count: counts.needs_clarification },
            { key: 'promoted_exception', label: 'Promoted Exception', count: counts.promoted_exception },
          ]}
          active={tab}
          onSelect={setTab}
        />
      </div>

      <div className="mt-4">{tabbedCandidates && <QueueTable items={tabbedCandidates} />}</div>

      <ManualLookup />
      <ExportPanel />

      <div className="mt-6">
        <h2 className="mb-3 font-display text-sm font-semibold text-neutral-900 dark:text-white">Recently Excluded</h2>
        {excluded.data && <QueueTable items={excluded.data} />}
      </div>

      <DetailSlideOver />
    </div>
  );
}
