import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  ShieldAlert,
} from 'lucide-react';
import { formatCurrencyINR } from '../../lib/utilities/financialEngine.ts';
import type { NavigationTab } from '../../types/index.ts';
import { useTheme } from '../../context/ThemeContext.tsx';

interface OverviewViewProps {
  summary: any;
  loading: boolean;
  onNavigate: (tab: NavigationTab) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  summary,
  loading,
  onNavigate,
}) => {
  const { isDark } = useTheme();

  if (loading || !summary) {
    return (
      <div className="space-y-6">
        <div className="h-36 bg-white dark:bg-[#172235] border border-slate-200 dark:border-[#293548] rounded-xl animate-pulse p-6" />
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className="h-24 bg-white dark:bg-[#172235] border border-slate-200 dark:border-[#293548] rounded-xl animate-pulse p-4"
            />
          ))}
        </div>
      </div>
    );
  }

  const { kpis } = summary;
  const chartGridColor = isDark ? '#293548' : '#E2E8F0';
  const chartTickColor = isDark ? '#A7B4C7' : '#64748B';
  const chartTooltipStyle = {
    fontSize: '12px',
    borderRadius: '8px',
    backgroundColor: isDark ? '#172235' : '#FFFFFF',
    border: `1px solid ${isDark ? '#293548' : '#CBD5E1'}`,
    color: isDark ? '#F1F5F9' : '#172B4D',
  };
  const primaryBarColor = isDark ? '#2DD4BF' : '#0F766E';
  const secondaryBarColor = isDark ? '#60A5FA' : '#2563EB';
  const warningBarColor = isDark ? '#FBBF24' : '#D97706';

  return (
    <div className="space-y-8">
      {/* A. Dashboard Hero Banner with Textile Manufacturing Background & Translucent Overlay */}
      <div
        className="relative overflow-hidden rounded-2xl border border-[#293548] shadow-md"
        style={{
          background: 'linear-gradient(135deg, #0B1220 0%, #101827 55%, #0F766E 100%)',
        }}
      >
        <img
          src="/images/textile-manufacturing-hero.webp"
          alt="Automated textile weaving looms and neatly stacked fabric rolls inside a garment factory"
          loading="eager"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-50 pointer-events-none select-none"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#0B1220]/94 via-[#0B1220]/84 to-[#0B1220]/68 pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative z-10 p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="font-display font-bold tracking-widest uppercase text-[#2DD4BF]">
                ORDERMIND
              </span>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="font-semibold text-[#F1F5F9]">
                Manufacturing Intelligence &amp; Recovery
              </span>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="text-[#2DD4BF] font-medium">
                Understand. Analyse. Recover.
              </span>
            </div>

            <h1 className="text-2xl lg:text-3xl font-bold text-[#F1F5F9] tracking-tight font-display">
              Manufacturing Order Impact &amp; Recovery Intelligence
            </h1>

            <p className="text-sm text-[#E2E8F0] leading-relaxed">
              Active Alert: A <strong className="text-white">6-day supplier delay</strong> on
              shared Combed Cotton Oxford batch{' '}
              <strong className="font-mono-tabular text-[#2DD4BF]">BCH-FAB-001</strong> propagates
              across <strong className="text-white">ORD-2026-101 (5,000 shirts)</strong> and two
              sibling orders, exposing{' '}
              <strong className="font-mono-tabular text-[#F87171]">
                {formatCurrencyINR(kpis.originalGrossProfit - kpis.estimatedGrossProfit)}
              </strong>{' '}
              in late delivery penalties.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('impact')}
              className="px-4 py-2.5 text-xs font-semibold text-[#0B1220] bg-[#2DD4BF] rounded-lg hover:bg-[#14B8A6] transition-colors flex items-center gap-2 whitespace-nowrap shadow-xs"
            >
              Inspect 6-Day Delay Impact Graph
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('recovery')}
              className="px-4 py-2.5 text-xs font-semibold text-[#F1F5F9] bg-[#172235]/90 border border-[#2DD4BF]/40 rounded-lg hover:bg-[#1E293B] transition-colors whitespace-nowrap"
            >
              Compare Recovery Scenarios (A–D)
            </button>
          </div>
        </div>
      </div>

      {/* 10 Database-Calculated KPIs */}
      <section aria-label="Live Operational and Financial Metrics">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-xs text-slate-500">Total Active Orders</div>
            <div className="text-2xl font-bold font-mono-tabular text-slate-900">
              {kpis.totalActiveOrders}
            </div>
            <div className="text-xs text-slate-500">9,500 total garment units</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-xs text-slate-500">Orders at Risk</div>
            <div className="text-2xl font-bold font-mono-tabular text-red-600">
              {kpis.ordersAtRisk}
            </div>
            <div className="text-xs text-red-700 font-medium">
              Shared batch BCH-FAB-001 delayed
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-xs text-slate-500">On-Time Delivery Rate</div>
            <div className="text-2xl font-bold font-mono-tabular text-amber-600">
              {kpis.onTimeDeliveryPct}%
            </div>
            <div className="text-xs text-slate-500">Recorded across {kpis.totalSupplierBatches} batches</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-xs text-slate-500">Total Supplier Batches</div>
            <div className="text-2xl font-bold font-mono-tabular text-slate-900">
              {kpis.totalSupplierBatches}
            </div>
            <div className="text-xs text-slate-500">3 active textile & trim mills</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-xs text-slate-500">Material Availability</div>
            <div className="text-2xl font-bold font-mono-tabular text-slate-900">
              {kpis.totalMaterialsCount - kpis.lowStockMaterialsCount}/{kpis.totalMaterialsCount}
            </div>
            <div className="text-xs text-amber-700">
              {kpis.lowStockMaterialsCount} low-stock alerts
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-xs text-slate-500">Pending Quality Inspections</div>
            <div className="text-2xl font-bold font-mono-tabular text-amber-600">
              {kpis.pendingQualityInspections}
            </div>
            <div className="text-xs text-slate-500">Batch BCH-FUS-005 in QA lab</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-xs text-slate-500">Total Expected Revenue</div>
            <div className="text-xl font-bold font-mono-tabular text-slate-900">
              {formatCurrencyINR(kpis.totalExpectedRevenue)}
            </div>
            <div className="text-xs text-slate-500">Confirmed B2B order book</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-xs text-slate-500">Estimated Gross Profit</div>
            <div className="text-xl font-bold font-mono-tabular text-teal-700">
              {formatCurrencyINR(kpis.estimatedGrossProfit)}
            </div>
            <div className="text-xs text-red-600">
              Down from {formatCurrencyINR(kpis.originalGrossProfit)}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-xs text-slate-500">Peak Funding Requirement</div>
            <div className="text-xl font-bold font-mono-tabular text-slate-900">
              {formatCurrencyINR(kpis.peakFundingRequirement)}
            </div>
            <div className="text-xs text-slate-500">Working capital excursion</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-xs text-slate-500">Current Disruptions</div>
            <div className="text-2xl font-bold font-mono-tabular text-red-600">
              {kpis.activeDisruptionsCount}
            </div>
            <div className="text-xs text-red-700 font-medium">Critical 6-day fabric delay</div>
          </div>
        </div>
      </section>

      {/* Analytical Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 1. Material Availability vs Reserved Chart */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Material Availability & Reservations</h2>
              <p className="text-xs text-slate-500">Available vs. active reserved stock by SKU</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('materials')}
              className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap shrink-0"
            >
              Manage Stock
            </button>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={summary.materialAvailabilityChart.map((m: any) => ({
                  ...m,
                  displayAvailable: m.unit === 'units' ? Math.round(m.available / 10) : m.available,
                  displayReserved: m.unit === 'units' ? Math.round(m.reserved / 10) : m.reserved,
                }))}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                <XAxis dataKey="code" tick={{ fontSize: 10, fill: chartTickColor }} />
                <YAxis tick={{ fontSize: 10, fill: chartTickColor }} />
                <Tooltip contentStyle={chartTooltipStyle} />
                <Bar dataKey="displayAvailable" name="Available" fill={primaryBarColor} radius={[4, 4, 0, 0]} />
                <Bar dataKey="displayReserved" name="Reserved" fill={secondaryBarColor} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Supplier Performance Chart */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Recorded Supplier Performance</h2>
              <p className="text-xs text-slate-500">Calculated from batch delivery history (%)</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('suppliers')}
              className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap shrink-0"
            >
              View Suppliers
            </button>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={summary.supplierPerformanceChart.map((entry: any) => ({
                  ...entry,
                  chartOnTimePct: entry.onTimeRatePct ?? 0,
                }))}
                layout="vertical"
                margin={{ top: 8, right: 16, left: 8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10, fill: chartTickColor }} />
                <YAxis
                  dataKey="supplierName"
                  type="category"
                  width={110}
                  tick={{ fontSize: 10, fill: chartTickColor }}
                />
                <Tooltip
                  formatter={(_value: any, _name: any, props: any) => {
                    const rawRate = props?.payload?.onTimeRatePct;
                    return [
                      rawRate === null || rawRate === undefined
                        ? 'Insufficient history (0 batches)'
                        : `${rawRate}%`,
                      'On-Time Delivery Rate',
                    ];
                  }}
                  contentStyle={chartTooltipStyle}
                />
                <Bar dataKey="chartOnTimePct" name="On-Time %" radius={[0, 4, 4, 0]}>
                  {summary.supplierPerformanceChart.map((entry: any, idx: number) => (
                    <Cell
                      key={idx}
                      fill={
                        entry.onTimeRatePct === null || entry.onTimeRatePct === undefined
                          ? '#94a3b8'
                          : entry.onTimeRatePct < 80
                            ? warningBarColor
                            : primaryBarColor
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Order Status & Risk Summary */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Order Book & Disruption Exposure</h2>
              <p className="text-xs text-slate-500">Orders by current production state</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap shrink-0"
            >
              All Orders
            </button>
          </div>
          <div className="space-y-3 pt-1">
            {summary.upcomingDeliveries.map((ord: any) => (
              <div
                key={ord.id}
                className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="font-mono-tabular font-bold text-slate-900 whitespace-nowrap shrink-0">
                      {ord.orderReference}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 shrink-0">
                      ·
                    </span>
                    <span className="text-slate-600 truncate">{ord.productName}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Deadline: <span className="font-mono-tabular">{ord.deadline}</span> · Projected:{' '}
                    <span className="font-mono-tabular font-medium text-slate-800">
                      {ord.projectedCompletionDate}
                    </span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {ord.lateDays > 0 ? (
                    <span className="text-xs font-semibold text-red-600 font-mono-tabular block">
                      +{ord.lateDays}d Late
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-teal-700 block">On Track</span>
                  )}
                  <span className="text-[11px] font-mono-tabular text-slate-500">
                    Penalty: {formatCurrencyINR(ord.latePenalty)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Split: Active Disruptions + Upcoming Delivery Commitments + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Active Disruptions & Orders Requiring Attention */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Upcoming Delivery Commitments & Orders Requiring Attention
              </h2>
              <p className="text-xs text-slate-500">
                Real-time schedule comparison against customer contractual deadlines
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('distribution')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 flex items-center gap-1.5"
            >
              <GitBranch className="w-3.5 h-3.5" />
              Material Distribution
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 pr-3">Order Ref</th>
                  <th className="py-2.5 px-3">Customer & Product</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3">Deadline</th>
                  <th className="py-2.5 px-3">Est. Completion</th>
                  <th className="py-2.5 px-3 text-right">SLA Status</th>
                  <th className="py-2.5 pl-3 text-right">Revised Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {summary.upcomingDeliveries.map((o: any) => (
                  <tr key={o.id} className="hover:bg-slate-50/80">
                    <td className="py-3 pr-3 font-mono-tabular font-semibold text-slate-900">
                      {o.orderReference}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-900">{o.productName}</div>
                      <div className="text-[11px] text-slate-500">{o.customerName}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular">
                      {o.orderedQuantity.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-3 font-mono-tabular text-slate-700">{o.deadline}</td>
                    <td className="py-3 px-3 font-mono-tabular font-medium text-slate-900">
                      {o.projectedCompletionDate}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {o.lateDays > 0 ? (
                        <span className="inline-flex items-center gap-1 text-red-600 font-semibold font-mono-tabular">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {o.lateDays}d Late (-{formatCurrencyINR(o.latePenalty)})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-teal-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          On Time
                        </span>
                      )}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono-tabular font-semibold text-slate-900">
                      {formatCurrencyINR(o.revisedProfit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Disruptions & Audit Activity */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Recent Disruptions & Activity</h2>

          <div className="space-y-3">
            {summary.recentDisruptions.map((d: any) => (
              <div
                key={d.id}
                className="p-3 rounded-lg border border-red-200 bg-red-50/50 space-y-1.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-red-900 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    {d.disruptionType}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-red-700">
                    Batch {d.batchReference}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{d.title}</p>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-slate-500 font-mono-tabular">
                    Detected: {d.detectedDate}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('impact')}
                    className="text-xs font-semibold text-red-700 hover:underline"
                  >
                    Open Impact Engine →
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-slate-200 pt-3 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">Recent Audit Trail</div>
            {summary.recentActivity.slice(0, 4).map((act: any) => (
              <div key={act.id} className="text-xs space-y-0.5 border-b border-slate-100 pb-2 last:border-0">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-mono-tabular font-medium text-slate-700">{act.action}</span>
                  <span>{act.entityReference}</span>
                </div>
                <p className="text-slate-600 line-clamp-2">{act.details}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
