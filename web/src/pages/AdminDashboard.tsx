import { formatDistanceToNow } from 'date-fns';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Database, UploadCloud, XCircle, HelpCircle } from 'lucide-react';
import { useAdminDashboard } from '../lib/dashboards.js';
import { KpiTile } from '../components/KpiTile.js';
import { ChartTooltip } from '../components/ChartTooltip.js';
import { Badge } from '../components/ui/Badge.js';
import { TRACK_A_STATUS_HEX, TRACK_B_STATUS_HEX, CHART_HEX } from '../design-system/chartColors.js';
import { useOpenQuestions } from '../lib/admin.js';

export function AdminDashboard() {
  const { data } = useAdminDashboard();
  const openQuestions = useOpenQuestions();
  if (!data) return null;

  return (
    <div>
      <h1 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">Admin — Combined View</h1>

      <div className="mt-4 grid grid-cols-4 gap-3">
        <KpiTile
          label="Last ingestion"
          value={data.systemHealth.lastIngestionAt ? formatDistanceToNow(new Date(data.systemHealth.lastIngestionAt), { addSuffix: true }) : '—'}
          sublabel={data.systemHealth.lastIngestionBatchId ?? undefined}
          icon={Database}
          tone="primary"
        />
        <KpiTile
          label="Last import"
          value={data.systemHealth.lastImportAt ? formatDistanceToNow(new Date(data.systemHealth.lastImportAt), { addSuffix: true }) : 'none yet'}
          icon={UploadCloud}
          tone="info"
        />
        <KpiTile label="Failed imports awaiting attention" value={data.systemHealth.failedImportCount} icon={XCircle} tone="danger" />
        <KpiTile
          label="Open questions unresolved"
          value={openQuestions.data?.filter((q) => q.status === 'unresolved').length ?? '—'}
          icon={HelpCircle}
          tone="warning"
        />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
          <h2 className="mb-3 text-sm font-semibold text-neutral-800 dark:text-neutral-100">Engineering — queue by status</h2>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={data.engineering.statusBreakdown} barCategoryGap="30%">
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.25)" />
              <XAxis dataKey="status" tick={{ fontSize: 10, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: '#94A3B8' }} allowDecimals={false} axisLine={false} tickLine={false} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(99,102,241,0.06)' }} />
              <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={40}>
                {data.engineering.statusBreakdown.map((s) => (
                  <Cell key={s.status} fill={TRACK_A_STATUS_HEX[s.status] ?? CHART_HEX.info} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
          <h2 className="mb-3 text-sm font-semibold text-neutral-800 dark:text-neutral-100">Manufacturing — sync status breakdown</h2>
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie data={data.manufacturing.syncStatusBreakdown} dataKey="count" nameKey="status" innerRadius={45} outerRadius={75} paddingAngle={3} cornerRadius={5}>
                {data.manufacturing.syncStatusBreakdown.map((s) => (
                  <Cell key={s.status} fill={TRACK_B_STATUS_HEX[s.status] ?? CHART_HEX['neutral-status']} stroke="none" />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip />} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="mt-6 rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
        <h2 className="mb-1 text-sm font-semibold text-neutral-800 dark:text-neutral-100">Open questions checklist</h2>
        <p className="mb-3 text-xs text-neutral-500">Every unconfirmed integration detail, as a real checklist — not a buried doc.</p>
        <ul className="space-y-2.5">
          {openQuestions.data?.map((q) => (
            <li key={q.id} className="flex items-start gap-3 border-b border-neutral-100 pb-2.5 last:border-0 dark:border-neutral-800">
              <Badge tone={q.status === 'unresolved' ? 'warning' : 'success'} className="mt-0.5 shrink-0">
                {q.status === 'unresolved' ? 'Unresolved' : 'Documented'}
              </Badge>
              <div>
                <div className="text-sm font-medium text-neutral-800 dark:text-neutral-100">
                  {q.area}: {q.question}
                </div>
                <div className="mt-0.5 text-xs text-neutral-500">{q.currentAssumption}</div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
