import { format } from 'date-fns';
import { UploadCloud, GitBranch } from 'lucide-react';
import { useExecuteImport, useImportHistory } from '../lib/importExecution.js';
import { Button } from '../components/ui/Button.js';
import { Badge } from '../components/ui/Badge.js';

const STATUS_TONE: Record<string, 'success' | 'danger' | 'warning'> = {
  SUCCESS: 'success',
  FAILED: 'danger',
  PENDING: 'warning',
};

function ResultTable({ title, rows }: { title: string; rows: { entityKey: string; status: string }[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="mt-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400">{title}</h3>
      <div className="mt-2 overflow-x-auto rounded-xl border border-neutral-100 dark:border-neutral-800">
        <table className="w-full border-collapse text-left text-sm">
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-neutral-50 last:border-0 dark:border-neutral-900">
                <td className="py-2 pl-3 pr-2 font-mono tabular-nums">{r.entityKey}</td>
                <td className="py-2 pr-3 text-right">
                  <Badge tone={STATUS_TONE[r.status] ?? 'warning'}>{r.status}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ImportExecution() {
  const execute = useExecuteImport();
  const history = useImportHistory();

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">Import Execution</h1>
          <p className="mt-1 text-sm text-neutral-500">
            Submits Approved + validated Track A items, then sequences Track B MBOM imports component-first. Never automatic on Approve.
          </p>
        </div>
        <Button variant="primary" onClick={() => execute.mutate()} disabled={execute.isPending}>
          <UploadCloud className="h-4 w-4" /> {execute.isPending ? 'Running…' : 'Run Import'}
        </Button>
      </div>

      {execute.isError && (
        <div className="mt-4 rounded-2xl bg-danger-bg p-3 text-sm text-danger">{execute.error instanceof Error ? execute.error.message : 'Import failed.'}</div>
      )}

      {execute.data && (
        <div className="mt-4 rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
          <div className="flex items-center justify-between">
            <div className="font-mono text-sm font-medium text-neutral-800 dark:text-neutral-100">{execute.data.importBatchRef}</div>
            {execute.data.cyclesDetected > 0 && (
              <div className="flex items-center gap-1.5 text-xs font-medium text-warning">
                <GitBranch className="h-3.5 w-3.5" /> {execute.data.cyclesDetected} BOM cycle(s) quarantined
              </div>
            )}
          </div>
          <ResultTable title={`Items (${execute.data.itemResults.length})`} rows={execute.data.itemResults} />
          <ResultTable title={`MBOMs (${execute.data.mbomResults.length})`} rows={execute.data.mbomResults} />
          {execute.data.itemResults.length === 0 && execute.data.mbomResults.length === 0 && (
            <p className="mt-3 text-sm text-neutral-400">Nothing to import — no approved items or pending MBOMs found.</p>
          )}
        </div>
      )}

      <div className="mt-6 rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
        <h2 className="mb-3 text-sm font-semibold text-neutral-800 dark:text-neutral-100">Import History</h2>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 text-xs font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-800">
                <th className="py-2 pr-3">Batch</th>
                <th className="py-2 pr-3">Entity</th>
                <th className="py-2 pr-3">Key</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Submitted by</th>
                <th className="py-2 pr-3">When</th>
              </tr>
            </thead>
            <tbody>
              {history.data?.map((r) => (
                <tr key={r.id} className="border-b border-neutral-100 last:border-0 dark:border-neutral-800">
                  <td className="py-2.5 pr-3 font-mono text-xs text-neutral-500">{r.importBatchRef}</td>
                  <td className="py-2.5 pr-3">
                    <Badge tone="neutral-status">{r.entityType}</Badge>
                  </td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-neutral-800 dark:text-neutral-100">{r.entityKey}</td>
                  <td className="py-2.5 pr-3">
                    <Badge tone={STATUS_TONE[r.status] ?? 'warning'}>{r.status}</Badge>
                  </td>
                  <td className="py-2.5 pr-3 text-neutral-500">{r.submittedBy}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-neutral-500">{format(new Date(r.submittedAt), 'MMM d, HH:mm')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {(history.data?.length ?? 0) === 0 && <p className="py-6 text-center text-sm text-neutral-400">No imports run yet.</p>}
      </div>
    </div>
  );
}
