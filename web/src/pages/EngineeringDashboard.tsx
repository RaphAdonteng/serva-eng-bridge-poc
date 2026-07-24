import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Clock, CheckCircle2, Hourglass, XCircle } from 'lucide-react';
import { useEngineeringDashboard } from '../lib/dashboards.js';
import { KpiTile } from '../components/KpiTile.js';
import { ChartTooltip } from '../components/ChartTooltip.js';
import { TRACK_A_STATUS_HEX, AGE_BUCKET_HEX, CHART_HEX } from '../design-system/chartColors.js';

export function EngineeringDashboard() {
  const { data } = useEngineeringDashboard();
  if (!data) return null;

  const totalPending = data.statusBreakdown.find((s) => s.status === 'pending')?.count ?? 0;
  const totalApproved = data.statusBreakdown.find((s) => s.status === 'approved')?.count ?? 0;
  const overAging = data.agingBreakdown.find((b) => b.bucket === '>5d')?.count ?? 0;
  const totalImports = data.importOutcome.reduce((sum, o) => sum + o.count, 0);

  return (
    <div>
      <h1 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">Engineering Dashboard</h1>

      <div className="mt-4 grid grid-cols-4 gap-3">
        <KpiTile label="Pending" value={totalPending} icon={Clock} tone="info" />
        <KpiTile label="Approved" value={totalApproved} icon={CheckCircle2} tone="success" />
        <KpiTile
          label="Pending >5 business days"
          value={overAging}
          sublabel="aging matters for an interim bridge"
          icon={Hourglass}
          tone="warning"
        />
        <KpiTile label="Failed imports" value={data.importOutcome.find((o) => o.outcome === 'Failed')?.count ?? 0} icon={XCircle} tone="danger" />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
          <h2 className="mb-3 text-sm font-semibold text-neutral-800 dark:text-neutral-100">Queue by status</h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={data.statusBreakdown} barCategoryGap="30%">
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.25)" />
              <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} allowDecimals={false} axisLine={false} tickLine={false} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(99,102,241,0.06)' }} />
              <Bar dataKey="count" radius={[8, 8, 0, 0]} maxBarSize={48}>
                {data.statusBreakdown.map((s) => (
                  <Cell key={s.status} fill={TRACK_A_STATUS_HEX[s.status] ?? CHART_HEX.info} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
          <h2 className="mb-3 text-sm font-semibold text-neutral-800 dark:text-neutral-100">Pending age</h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={data.agingBreakdown} barCategoryGap="30%">
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.25)" />
              <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} allowDecimals={false} axisLine={false} tickLine={false} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(99,102,241,0.06)' }} />
              <Bar dataKey="count" radius={[8, 8, 0, 0]} maxBarSize={48}>
                {data.agingBreakdown.map((b) => (
                  <Cell key={b.bucket} fill={AGE_BUCKET_HEX[b.bucket]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
          <h2 className="mb-3 text-sm font-semibold text-neutral-800 dark:text-neutral-100">Import outcome (this period)</h2>
          <div className="relative">
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={data.importOutcome} dataKey="count" nameKey="outcome" innerRadius={58} outerRadius={82} paddingAngle={3} cornerRadius={6}>
                  {data.importOutcome.map((o) => (
                    <Cell key={o.outcome} fill={o.outcome === 'Success' ? CHART_HEX.success : CHART_HEX.danger} stroke="none" />
                  ))}
                </Pie>
                <Tooltip content={<ChartTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <div className="font-display text-2xl font-bold tabular-nums text-neutral-900 dark:text-white">{totalImports}</div>
              <div className="text-[11px] text-neutral-400">total</div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
          <h2 className="mb-3 text-sm font-semibold text-neutral-800 dark:text-neutral-100">Recent activity</h2>
          <ul className="max-h-56 space-y-1 overflow-y-auto text-xs">
            {data.activity.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 border-b border-neutral-100 py-2 last:border-0 dark:border-neutral-800">
                <span className="text-neutral-600 dark:text-neutral-300">
                  <span className="font-semibold text-neutral-900 dark:text-white">{a.action}</span> on{' '}
                  <span className="font-mono tabular-nums text-neutral-700 dark:text-neutral-200">{a.entityKey}</span>
                </span>
                <span className="shrink-0 text-neutral-400">{a.actor}</span>
              </li>
            ))}
            {data.activity.length === 0 && <li className="text-neutral-400">No decisions recorded yet.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}
