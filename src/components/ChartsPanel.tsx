import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatInr, formatNumber } from '../services/api.ts';
import type { DashboardData } from '../types/portal.ts';

const AREA_COLORS = ['#15803D', '#CBD5E1'];

export function ChartsPanel({ data }: { data: DashboardData }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <section className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-baseline justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Acquisition Stage Funnel</h2>
            <p className="text-xs text-slate-500">Parcel count across statutory acquisition stages</p>
          </div>
          <span className="text-xs font-mono-tabular text-slate-500">
            {formatNumber(data.kpis.plotCount)} parcels
          </span>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.charts.stageFunnel} margin={{ top: 8, right: 16, left: -12, bottom: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: '#475569' }}
                interval={0}
                angle={-16}
                textAnchor="end"
                dy={4}
                height={58}
              />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
              <Tooltip
                formatter={(val) => [`${val} plots`, 'Count']}
                contentStyle={{ fontSize: '12px', borderColor: '#CBD5E1', borderRadius: '6px' }}
              />
              <Bar dataKey="count" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="mb-4">
          <h2 className="text-sm font-semibold text-slate-900">Area Acquired vs Pending</h2>
          <p className="text-xs text-slate-500">Square meters across visible parcels</p>
        </div>
        <div className="h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data.charts.areaBreakdown}
                dataKey="value"
                nameKey="name"
                innerRadius={48}
                outerRadius={74}
                paddingAngle={2}
              >
                {data.charts.areaBreakdown.map((entry, idx) => (
                  <Cell key={entry.name} fill={AREA_COLORS[idx % AREA_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(val) => [`${formatNumber(Number(val))} sqm`, 'Area']} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
          <div>
            <p className="text-slate-500">Acquired</p>
            <p className="font-mono-tabular font-semibold text-emerald-700">
              {formatNumber(data.kpis.areaAcquiredSqm)} sqm
            </p>
          </div>
          <div>
            <p className="text-slate-500">Pending</p>
            <p className="font-mono-tabular font-semibold text-slate-800">
              {formatNumber(data.kpis.areaPendingSqm)} sqm
            </p>
          </div>
        </div>
      </section>

      <section className="lg:col-span-3 bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-baseline justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Compensation Disbursement by Financial Year</h2>
            <p className="text-xs text-slate-500">Disbursed vs sanctioned/pending awards (INR)</p>
          </div>
          <span className="text-xs font-mono-tabular text-slate-600">
            Total: {formatInr(data.kpis.compensation.totalInr)}
          </span>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.charts.compensationByFy} margin={{ top: 8, right: 16, left: 16, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="financialYear" tick={{ fontSize: 12, fill: '#475569' }} />
              <YAxis
                tick={{ fontSize: 11, fill: '#475569' }}
                tickFormatter={(v) => `${Math.round(Number(v) / 100000)}L`}
              />
              <Tooltip
                formatter={(val) => [formatInr(Number(val)), 'Amount']}
                contentStyle={{ fontSize: '12px', borderColor: '#CBD5E1', borderRadius: '6px' }}
              />
              <Bar dataKey="disbursed" name="Disbursed" stackId="a" fill="#15803D" radius={[0, 0, 0, 0]} />
              <Bar dataKey="pending" name="Pending / Sanctioned" stackId="a" fill="#D97706" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
