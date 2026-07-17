import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useEngineeringDashboard } from '../lib/dashboards.js';
import { KpiTile } from '../components/KpiTile.js';
import { TRACK_A_STATUS_HEX, AGE_BUCKET_HEX, CHART_HEX } from '../design-system/chartColors.js';

export function EngineeringDashboard() {
  const { data } = useEngineeringDashboard();
  if (!data) return null;

  const totalPending = data.statusBreakdown.find((s) => s.status === 'pending')?.count ?? 0;
  const totalApproved = data.statusBreakdown.find((s) => s.status === 'approved')?.count ?? 0;
  const overAging = data.agingBreakdown.find((b) => b.bucket === '>5d')?.count ?? 0;

  return (
    <div>
      <h1 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">Engineering Dashboard</h1>

      <div className="mt-4 grid grid-cols-4 gap-3">
        <KpiTile label="Pending" value={totalPending} />
        <KpiTile label="Approved" value={totalApproved} />
        <KpiTile label="Pending >5 business days" value={overAging} sublabel="aging matters for an interim bridge" />
        <KpiTile label="Failed imports" value={data.importOutcome.find((o) => o.outcome === 'Failed')?.count ?? 0} />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4">
        <div className="rounded-md border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <h2 className="mb-2 text-sm font-semibold">Queue by status</h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={data.statusBreakdown}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#DEE2E7" />
              <XAxis dataKey="status" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                {data.statusBreakdown.map((s) => (
                  <Cell key={s.status} fill={TRACK_A_STATUS_HEX[s.status] ?? CHART_HEX.info} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-md border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <h2 className="mb-2 text-sm font-semibold">Pending age</h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={data.agingBreakdown}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#DEE2E7" />
              <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                {data.agingBreakdown.map((b) => (
                  <Cell key={b.bucket} fill={AGE_BUCKET_HEX[b.bucket]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-md border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <h2 className="mb-2 text-sm font-semibold">Import outcome (this period)</h2>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={data.importOutcome} dataKey="count" nameKey="outcome" innerRadius={50} outerRadius={80}>
                {data.importOutcome.map((o) => (
                  <Cell key={o.outcome} fill={o.outcome === 'Success' ? CHART_HEX.success : CHART_HEX.danger} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-md border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <h2 className="mb-2 text-sm font-semibold">Recent activity</h2>
          <ul className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
            {data.activity.map((a) => (
              <li key={a.id} className="border-b border-neutral-100 pb-1.5 dark:border-neutral-800">
                <span className="font-medium">{a.action}</span> on <span className="tabular-nums">{a.entityKey}</span> by {a.actor}
              </li>
            ))}
            {data.activity.length === 0 && <li className="text-neutral-400">No decisions recorded yet.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}
