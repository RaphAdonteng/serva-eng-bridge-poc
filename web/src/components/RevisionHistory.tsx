import { format } from 'date-fns';
import { History } from 'lucide-react';

export interface RevisionHistoryEntry {
  batchId: string;
  sourceDate: string;
  status: string;
  fieldDiffs: unknown;
}

function renderFieldDiffs(fieldDiffs: unknown) {
  if (!Array.isArray(fieldDiffs) || fieldDiffs.length === 0) return null;
  return (
    <ul className="mt-1 space-y-0.5 text-xs text-neutral-500">
      {fieldDiffs.map((d, i) => (
        <li key={i}>
          <span className="font-mono">{d.field}</span>: {String(d.previous ?? '—')} → <span className="font-medium text-neutral-700 dark:text-neutral-200">{String(d.current ?? '—')}</span>
        </li>
      ))}
    </ul>
  );
}

export function RevisionHistory({ entries }: { entries: RevisionHistoryEntry[] | undefined }) {
  return (
    <div>
      <h3 className="flex items-center gap-1.5 font-display text-sm font-semibold text-neutral-800 dark:text-neutral-100">
        <History className="h-4 w-4 text-neutral-400" /> Revision History
      </h3>
      {entries && entries.length > 0 ? (
        <ol className="mt-2 space-y-2 border-l border-neutral-100 pl-3 dark:border-neutral-800">
          {entries.map((e, i) => (
            <li key={`${e.batchId}-${i}`} className="text-sm">
              <div className="flex items-center gap-2">
                <span className="font-medium text-neutral-800 dark:text-neutral-100">{format(new Date(e.sourceDate), 'MMM d, yyyy')}</span>
                <span className="text-xs text-neutral-400">{e.status}</span>
              </div>
              {renderFieldDiffs(e.fieldDiffs)}
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2 text-sm text-neutral-400">No prior revisions recorded for this batch history.</p>
      )}
    </div>
  );
}
