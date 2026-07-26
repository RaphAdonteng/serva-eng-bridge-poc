import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, CheckCircle2, XCircle } from 'lucide-react';
import { useAcumaticaItems, useAcumaticaItemDetail, useAcumaticaMboms } from '../lib/acumatica.js';
import { Input } from '../components/ui/Input.js';
import { Badge } from '../components/ui/Badge.js';
import { Sheet, SheetContent } from '../components/ui/Sheet.js';
import { Tabs } from '../components/ui/Tabs.js';

function SourceBadge({ sourceMode }: { sourceMode: string }) {
  if (sourceMode === 'MANUAL_CREATE') return <Badge tone="info">Created here</Badge>;
  if (sourceMode === 'API') return <Badge tone="success">Live API</Badge>;
  return <Badge tone="neutral-status">Mock</Badge>;
}

function ItemDetail({ itemNumber, onClose }: { itemNumber: string; onClose: () => void }) {
  const detail = useAcumaticaItemDetail(itemNumber);

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent onClose={onClose} className="max-w-xl">
        {detail.data && (
          <div className="overflow-y-auto p-6">
            <h2 className="font-mono text-lg font-semibold tabular-nums">{detail.data.itemNumber}</h2>
            <p className="mt-0.5 text-sm text-neutral-600 dark:text-neutral-400">{detail.data.description}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <SourceBadge sourceMode={detail.data.sourceMode} />
              <Badge tone={detail.data.hasMbom ? 'success' : 'danger'}>{detail.data.hasMbom ? 'Has M-BOM' : 'No M-BOM'}</Badge>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
              <div>
                <span className="text-xs text-neutral-400">Revision</span>
                <p>{detail.data.revision ?? '—'}</p>
              </div>
              <div>
                <span className="text-xs text-neutral-400">Branch</span>
                <p>{detail.data.branch ?? '—'}</p>
              </div>
              <div>
                <span className="text-xs text-neutral-400">Item Class</span>
                <p>{detail.data.itemClass ?? '—'}</p>
              </div>
              <div>
                <span className="text-xs text-neutral-400">Posting Class</span>
                <p>{detail.data.postingClass ?? '—'}</p>
              </div>
              <div>
                <span className="text-xs text-neutral-400">UOM</span>
                <p>{detail.data.uom ?? '—'}</p>
              </div>
              <div>
                <span className="text-xs text-neutral-400">Status</span>
                <p>{detail.data.activeStatus ?? '—'}</p>
              </div>
            </div>

            {detail.data.mbomLines.length > 0 && (
              <div className="mt-6">
                <h3 className="font-display text-sm font-semibold text-neutral-800 dark:text-neutral-100">M-BOM Components</h3>
                <div className="mt-2 overflow-x-auto rounded-xl border border-neutral-100 dark:border-neutral-800">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-neutral-100 text-xs uppercase text-neutral-400 dark:border-neutral-800">
                        <th className="py-2 pl-3 pr-2">Component</th>
                        <th className="py-2 pr-2">Qty</th>
                        <th className="py-2 pr-3">Revision</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.data.mbomLines.map((l) => (
                        <tr key={l.componentItemNumber} className="border-b border-neutral-50 last:border-0 dark:border-neutral-900">
                          <td className="py-2 pl-3 pr-2 font-mono tabular-nums">{l.componentItemNumber}</td>
                          <td className="py-2 pr-2 font-mono tabular-nums">{l.quantityPer}</td>
                          <td className="py-2 pr-3">{l.mbomRevision ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function ItemsTable({ search, onSelect }: { search: string; onSelect: (itemNumber: string) => void }) {
  const items = useAcumaticaItems(search);
  return (
    <div className="mt-4 overflow-x-auto rounded-2xl bg-white shadow-card dark:bg-neutral-900">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-100 text-xs uppercase text-neutral-400 dark:border-neutral-800">
            <th className="py-2.5 pl-4 pr-2">Item Number</th>
            <th className="py-2.5 pr-2">Description</th>
            <th className="py-2.5 pr-2">Item Class</th>
            <th className="py-2.5 pr-2">Branch</th>
            <th className="py-2.5 pr-2">Status</th>
            <th className="py-2.5 pr-2">Source</th>
            <th className="py-2.5 pr-4">M-BOM</th>
          </tr>
        </thead>
        <tbody>
          {items.data?.map((item) => (
            <tr
              key={item.itemNumber}
              onClick={() => onSelect(item.itemNumber)}
              className="cursor-pointer border-b border-neutral-50 last:border-0 hover:bg-neutral-50 dark:border-neutral-900 dark:hover:bg-neutral-800/50"
            >
              <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums">{item.itemNumber}</td>
              <td className="py-2.5 pr-2 text-neutral-600 dark:text-neutral-400">{item.description}</td>
              <td className="py-2.5 pr-2">{item.itemClass}</td>
              <td className="py-2.5 pr-2 font-mono tabular-nums">{item.branch}</td>
              <td className="py-2.5 pr-2">{item.activeStatus}</td>
              <td className="py-2.5 pr-2">
                <SourceBadge sourceMode={item.sourceMode} />
              </td>
              <td className="py-2.5 pr-4">
                {item.hasMbom ? <CheckCircle2 className="h-4 w-4 text-success" /> : <XCircle className="h-4 w-4 text-danger" />}
              </td>
            </tr>
          ))}
          {items.data?.length === 0 && (
            <tr>
              <td colSpan={7} className="py-8 text-center text-neutral-400">
                No items match "{search}".
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function MbomsTable({ search, onSelect }: { search: string; onSelect: (parentItemNumber: string) => void }) {
  const mboms = useAcumaticaMboms(search);
  return (
    <div className="mt-4 overflow-x-auto rounded-2xl bg-white shadow-card dark:bg-neutral-900">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-100 text-xs uppercase text-neutral-400 dark:border-neutral-800">
            <th className="py-2.5 pl-4 pr-2">Parent Item</th>
            <th className="py-2.5 pr-2">Description</th>
            <th className="py-2.5 pr-2">Branch</th>
            <th className="py-2.5 pr-2">Revision</th>
            <th className="py-2.5 pr-4">Components</th>
          </tr>
        </thead>
        <tbody>
          {mboms.data?.map((m) => (
            <tr
              key={`${m.parentItemNumber}-${m.branch}-${m.mbomId}`}
              onClick={() => onSelect(m.parentItemNumber)}
              className="cursor-pointer border-b border-neutral-50 last:border-0 hover:bg-neutral-50 dark:border-neutral-900 dark:hover:bg-neutral-800/50"
            >
              <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums">{m.parentItemNumber}</td>
              <td className="py-2.5 pr-2 text-neutral-600 dark:text-neutral-400">{m.description}</td>
              <td className="py-2.5 pr-2 font-mono tabular-nums">{m.branch}</td>
              <td className="py-2.5 pr-2">{m.mbomRevision ?? '—'}</td>
              <td className="py-2.5 pr-4 font-mono tabular-nums">{m.componentCount}</td>
            </tr>
          ))}
          {mboms.data?.length === 0 && (
            <tr>
              <td colSpan={5} className="py-8 text-center text-neutral-400">
                No M-BOMs match "{search}".
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function AcumaticaExplorer() {
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<'items' | 'mboms'>('items');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const item = searchParams.get('item');
    if (item) setSelected(item);
  }, [searchParams]);

  return (
    <div>
      <div>
        <h1 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">Acumatica</h1>
        <p className="mt-1 text-sm text-neutral-500">Items and M-BOMs that currently exist in Acumatica — the source of truth this bridge checks against.</p>
      </div>

      <div className="mt-4">
        <Tabs
          items={[
            { key: 'items', label: 'Items' },
            { key: 'mboms', label: 'M-BOMs' },
          ]}
          active={tab}
          onSelect={(k) => setTab((k as 'items' | 'mboms') ?? 'items')}
        />
      </div>

      <div className="mt-4 flex items-center gap-2">
        <div className="relative w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <Input
            className="pl-9"
            placeholder={tab === 'items' ? 'Search item number or description…' : 'Search parent item or description…'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {tab === 'items' ? <ItemsTable search={search} onSelect={setSelected} /> : <MbomsTable search={search} onSelect={setSelected} />}

      {selected && <ItemDetail itemNumber={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
