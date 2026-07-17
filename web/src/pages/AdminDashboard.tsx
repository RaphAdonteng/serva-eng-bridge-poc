import { formatDistanceToNow } from 'date-fns';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAdminDashboard } from '../lib/dashboards.js';
import { KpiTile } from '../components/KpiTile.js';
import { TRACK_A_STATUS_HEX, TRACK_B_STATUS_HEX, CHART_HEX } from '../design-system/chartColors.js';
import { useOpenQuestions } from '../lib/admin.js';
import { CheckCircle2, CircleDashed } from 'lucide-react';

export function AdminDashboard() {
  const { data } = useAdminDashboard();
  const openQuestions = useOpenQuestions();
  if (!data) return null;

  return (
    <div>
      <h1 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">Admin — Combined View</h1>

      <div className="mt-4 grid grid-cols-4 gap-3">
        <KpiTile label="Last ingestion" value={data.systemHealth.lastIngestionAt ? formatDistanceToNow(new Date(data.systemHealth.lastIngestionAt), { addSuffix: true }) : '—'} sublabel={data.systemHealth.lastIngestionBatchId ?? undefined} />
        <KpiTile label="Last import" value={data.systemHealth.lastImportAt ? formatDistanceToNow(new Date(data.systemHealth.lastImportAt), { addSuffix: true }) : 'none yet'} />
        <KpiTile label="Failed imports awaiting attention" value={data.systemHealth.failedImportCount} />
        <KpiTile label="Open questions unresolved" value={openQuestions.data?.filter((q) => q.status === 'unresolved').length ?? '—'} />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4">
        <div className="rounded-md border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <h2 className="mb-2 text-sm font-semibold">Engineering — queue by status</h2>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={data.engineering.statusBreakdown}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#DEE2E7" />
              <XAxis dataKey="status" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                {data.engineering.statusBreakdown.map((s) => (
                  <Cell key={s.status} fill={TRACK_A_STATUS_HEX[s.status] ?? CHART_HEX.info} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-md border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <h2 className="mb-2 text-sm font-semibold">Manufacturing — sync status breakdown</h2>
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie data={data.manufacturing.syncStatusBreakdown} dataKey="count" nameKey="status" innerRadius={45} outerRadius={75}>
                {data.manufacturing.syncStatusBreakdown.map((s) => (
                  <Cell key={s.status} fill={TRACK_B_STATUS_HEX[s.status] ?? '#475569'} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="mt-6 rounded-md border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="mb-2 text-sm font-semibold">Open questions checklist</h2>
        <p className="mb-3 text-xs text-neutral-500">Every unconfirmed integration detail, as a real checklist — not a buried doc.</p>
        <ul className="space-y-2">
          {openQuestions.data?.map((q) => (
            <li key={q.id} className="flex items-start gap-2 border-b border-neutral-100 pb-2 text-sm last:border-0 dark:border-neutral-800">
              {q.status === 'unresolved' ? (
                <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              )}
              <div>
                <div className="font-medium">
                  {q.area}: {q.question}
                </div>
                <div className="text-xs text-neutral-500">{q.currentAssumption}</div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
