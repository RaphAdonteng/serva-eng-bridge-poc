import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useManufacturingDashboard } from '../lib/dashboards.js';
import { KpiTile } from '../components/KpiTile.js';
import { TRACK_B_STATUS_HEX, AGE_BUCKET_HEX } from '../design-system/chartColors.js';

export function ManufacturingDashboard() {
  const { data } = useManufacturingDashboard();
  if (!data) return null;

  return (
    <div>
      <h1 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">Manufacturing / PM Dashboard</h1>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <KpiTile label="Total tracked parents" value={data.syncStatusBreakdown.reduce((sum, s) => sum + s.count, 0)} />
        <KpiTile
          label="Item Blockers"
          value={
            <Link to="/engineering/queue" className="underline">
              {data.itemBlockerCount}
            </Link>
          }
          sublabel="click to resolve in Track A"
        />
        <KpiTile label="Missing / behind (>5d)" value={data.agingBreakdown.find((b) => b.bucket === '>5d')?.count ?? 0} />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4">
        <div className="col-span-2 rounded-md border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <h2 className="mb-2 text-sm font-semibold">Sync status breakdown — how far behind is Manufacturing right now</h2>
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie data={data.syncStatusBreakdown} dataKey="count" nameKey="status" innerRadius={60} outerRadius={95} paddingAngle={2}>
                {data.syncStatusBreakdown.map((s) => (
                  <Cell key={s.status} fill={TRACK_B_STATUS_HEX[s.status] ?? '#475569'} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-md border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <h2 className="mb-2 text-sm font-semibold">Aging: MBOM Missing / EBOM Revision Ahead</h2>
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
          <h2 className="mb-2 text-sm font-semibold">Recent activity</h2>
          <ul className="max-h-48 space-y-1.5 overflow-y-auto text-xs">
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
