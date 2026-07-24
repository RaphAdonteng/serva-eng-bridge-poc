import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Download } from 'lucide-react';
import { useAuditLog } from '../lib/audit.js';
import { Input } from '../components/ui/Input.js';
import { Button } from '../components/ui/Button.js';
import { Badge } from '../components/ui/Badge.js';

const TRACK_TONE: Record<string, 'info' | 'question' | 'success' | 'neutral-status'> = {
  A: 'info',
  B: 'question',
  IMPORT: 'success',
  SYSTEM: 'neutral-status',
};

export function AuditLog() {
  const log = useAuditLog();
  const [filter, setFilter] = useState('');
  const [trackFilter, setTrackFilter] = useState<string | null>(null);

  const tracks = useMemo(() => Array.from(new Set((log.data ?? []).map((e) => e.track))).sort(), [log.data]);

  const filtered = useMemo(() => {
    let rows = log.data ?? [];
    if (trackFilter) rows = rows.filter((r) => r.track === trackFilter);
    if (filter.trim()) {
      const q = filter.toLowerCase();
      rows = rows.filter((r) => r.entityKey.toLowerCase().includes(q) || r.actor.toLowerCase().includes(q) || r.action.toLowerCase().includes(q));
    }
    return rows;
  }, [log.data, trackFilter, filter]);

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">Audit Log</h1>
          <p className="mt-1 text-sm text-neutral-500">Every Track A/B decision and import outcome — append-only, compliance-relevant.</p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <a href="/api/audit/export" download>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
        </Button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={() => setTrackFilter(null)}
          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
            trackFilter === null ? 'border-primary-600 bg-primary-600 text-white shadow-card' : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
          }`}
        >
          All
        </button>
        {tracks.map((t) => (
          <button
            key={t}
            onClick={() => setTrackFilter(trackFilter === t ? null : t)}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              trackFilter === t ? 'border-primary-600 bg-primary-600 text-white shadow-card' : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
            }`}
          >
            Track {t}
          </button>
        ))}
      </div>

      <div className="mt-4 rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
        <div className="max-w-sm">
          <Input placeholder="Filter by item, actor, or action…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 text-xs font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-800">
                <th className="py-2 pr-3">When</th>
                <th className="py-2 pr-3">Track</th>
                <th className="py-2 pr-3">Entity</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Actor</th>
                <th className="py-2 pr-3">Detail</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((entry) => (
                <tr key={entry.id} className="border-b border-neutral-100 last:border-0 dark:border-neutral-800">
                  <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-neutral-500">{format(new Date(entry.createdAt), 'MMM d, HH:mm')}</td>
                  <td className="py-2.5 pr-3">
                    <Badge tone={TRACK_TONE[entry.track] ?? 'neutral-status'}>{entry.track}</Badge>
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className="font-mono tabular-nums text-neutral-800 dark:text-neutral-100">{entry.entityKey}</span>
                    <span className="ml-1.5 text-xs text-neutral-400">{entry.entityType}</span>
                  </td>
                  <td className="py-2.5 pr-3 font-medium text-neutral-800 dark:text-neutral-100">{entry.action}</td>
                  <td className="py-2.5 pr-3 text-neutral-500">{entry.actor}</td>
                  <td className="py-2.5 pr-3 text-xs text-neutral-500">
                    {entry.reason && <div>Reason: {entry.reason}</div>}
                    {entry.followUpDate && <div>Follow-up: {entry.followUpDate}</div>}
                    {entry.ownerOrQuestion && <div>Owner/question: {entry.ownerOrQuestion}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && <p className="py-6 text-center text-sm text-neutral-400">No audit entries yet.</p>}
      </div>
    </div>
  );
}
