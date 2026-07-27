import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Boxes, Link2, Hourglass } from 'lucide-react';
import { useManufacturingDashboard } from '../lib/dashboards.js';
import { KpiTile } from '../components/KpiTile.js';
import { ChartTooltip } from '../components/ChartTooltip.js';
import { TRACK_B_STATUS_HEX, AGE_BUCKET_HEX, CHART_HEX } from '../design-system/chartColors.js';

export function ManufacturingDashboard() {
  const { data } = useManufacturingDashboard();
  if (!data) return null;

  const totalTracked = data.syncStatusBreakdown.reduce((sum, s) => sum + s.count, 0);

  return (
    <div>
      <h1 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">Manufacturing / PM Dashboard</h1>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <KpiTile label="Total tracked parents" value={totalTracked} icon={Boxes} tone="primary" />
        <KpiTile
          label="Item blockers"
          value={
            <Link to="/engineering/queue" className="hover:underline">
              {data.itemBlockerCount}
            </Link>
          }
          sublabel="click to resolve in Track A"
          icon={Link2}
          tone="danger"
        />
        <KpiTile
          label="Missing / behind (>5d)"
          value={data.agingBreakdown.find((b) => b.bucket === '>5d')?.count ?? 0}
          icon={Hourglass}
          tone="warning"
        />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4">
        <div className="col-span-2 rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
          <h2 className="mb-3 text-sm font-semibold text-neutral-800 dark:text-neutral-100">
            Sync status breakdown — how far behind is Manufacturing right now
          </h2>
          <div className="flex items-center gap-6">
            {/* The center label is centered within this box alone, not the legend beside it — so it
                stays over the donut regardless of how wide the legend's text makes it, at any screen
                size. A Recharts <Legend> lives inside the same SVG as the Pie and eats into its
                width unpredictably, which is what pushed this label off-center before. */}
            <div className="relative h-[260px] w-[260px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.syncStatusBreakdown} dataKey="count" nameKey="status" innerRadius={64} outerRadius={98} paddingAngle={3} cornerRadius={6}>
                    {data.syncStatusBreakdown.map((s) => (
                      <Cell key={s.status} fill={TRACK_B_STATUS_HEX[s.status] ?? CHART_HEX['neutral-status']} stroke="none" />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <div className="font-display text-2xl font-bold tabular-nums text-neutral-900 dark:text-white">{totalTracked}</div>
                <div className="text-[11px] text-neutral-400">parents</div>
              </div>
            </div>
            <ul className="space-y-2">
              {data.syncStatusBreakdown.map((s) => (
                <li key={s.status} className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: TRACK_B_STATUS_HEX[s.status] ?? CHART_HEX['neutral-status'] }} />
                  {s.status}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-card dark:bg-neutral-900">
          <h2 className="mb-3 text-sm font-semibold text-neutral-800 dark:text-neutral-100">Aging: MBOM Missing / EBOM Revision Ahead</h2>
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
          <h2 className="mb-3 text-sm font-semibold text-neutral-800 dark:text-neutral-100">Recent activity</h2>
          <ul className="max-h-48 space-y-1 overflow-y-auto text-xs">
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
