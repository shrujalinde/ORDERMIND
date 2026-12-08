import React from 'react';
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { formatCurrencyINR } from '../../lib/utilities/financialEngine.ts';
import { useTheme } from '../../context/ThemeContext.tsx';

interface FinancialIntelligenceViewProps {
  financeData: any | null;
  loading: boolean;
}

export const FinancialIntelligenceView: React.FC<FinancialIntelligenceViewProps> = ({
  financeData,
  loading,
}) => {
  const { isDark } = useTheme();

  if (loading || !financeData) {
    return (
      <div className="space-y-6">
        <div className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse p-6" />
        <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse p-6" />
      </div>
    );
  }

  const { totals, orderFinancials, cashFlowSchedule } = financeData;
  const chartGridColor = isDark ? '#293548' : '#E2E8F0';
  const chartTickColor = isDark ? '#A7B4C7' : '#475569';
  const chartTooltipStyle = {
    fontSize: '12px',
    borderRadius: '8px',
    backgroundColor: isDark ? '#172235' : '#FFFFFF',
    border: `1px solid ${isDark ? '#293548' : '#CBD5E1'}`,
    color: isDark ? '#F1F5F9' : '#172B4D',
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Deterministic Financial Intelligence & Cash-Flow Engine
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Decimal-safe INR accounting: Revenue − (Material + Labour + Overhead + Shipping +
            Disruption Costs + Late Penalties) = Gross Profit. Zero AI arithmetic.
          </p>
        </div>
        <div className="text-xs font-mono-tabular font-semibold text-slate-700 bg-white border border-slate-200 px-3 py-2 rounded-lg">
          Base Currency: INR (Indian Rupee)
        </div>
      </div>

      {/* Portfolio Financial KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Expected Revenue</div>
          <div className="text-lg font-bold font-mono-tabular text-slate-900 mt-0.5">
            {formatCurrencyINR(totals.totalRevenue)}
          </div>
          <div className="text-[11px] text-slate-500">Order Qty × Selling Price</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Original Est. Profit</div>
          <div className="text-lg font-bold font-mono-tabular text-slate-900 mt-0.5">
            {formatCurrencyINR(totals.totalOriginalProfit)}
          </div>
          <div className="text-[11px] text-slate-500">Pre-disruption baseline</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Revised Est. Profit</div>
          <div className="text-lg font-bold font-mono-tabular text-teal-700 mt-0.5">
            {formatCurrencyINR(totals.totalRevisedProfit)}
          </div>
          <div className="text-[11px] text-slate-500">Post-delay & penalty deduction</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Profit Reduction</div>
          <div className="text-lg font-bold font-mono-tabular text-red-600 mt-0.5">
            -{formatCurrencyINR(totals.totalProfitReduction)}
          </div>
          <div className="text-[11px] text-red-700">Margin erosion from delay</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Expected Late Penalties</div>
          <div className="text-lg font-bold font-mono-tabular text-red-600 mt-0.5">
            {formatCurrencyINR(totals.totalExpectedLatePenalties)}
          </div>
          <div className="text-[11px] text-slate-500">Contractual SLA charges</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Peak Funding Requirement</div>
          <div className="text-lg font-bold font-mono-tabular text-slate-900 mt-0.5">
            {formatCurrencyINR(totals.peakFundingRequirement)}
          </div>
          <div className="text-[11px] text-amber-700">Max cumulative cash deficit</div>
        </div>
      </div>

      {/* Explicit Working-Capital & Cash-Flow Assumptions Disclosure */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-700 space-y-1.5">
        <div className="font-bold text-slate-900">
          Deterministic Working-Capital & Cash-Flow Model Assumptions
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] text-slate-600">
          <div>
            • <strong>Opening Balance & Credit Lines:</strong>{' '}
            {financeData.assumptions?.openingCashBalanceIncluded
              ? 'Included'
              : 'Excluded (starts from INR 0 project-level working capital baseline; external revolving credit facilities excluded)'}
          </div>
          <div>
            • <strong>Intraday Event Ordering Rule:</strong>{' '}
            {financeData.assumptions?.sameDayOrderingRule ||
              'Supplier outflows and conversion outlays are applied before customer inflows on the same calendar date to capture true intraday peak funding exposure.'}
          </div>
        </div>
        {financeData.paymentTermsWarnings?.length > 0 && (
          <div className="mt-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
            <strong>Payment Terms Warning:</strong> {financeData.paymentTermsWarnings.join(' · ')}
          </div>
        )}
      </div>

      {/* Charts Split: Order Profitability Comparison + Cumulative Cash Balance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Original vs. Revised Profit by Customer Order (INR)
            </h2>
            <p className="text-xs text-slate-500">
              Comparing baseline profit against revised profit after late delivery penalties
            </p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={orderFinancials}
                margin={{ top: 10, right: 16, left: 12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                <XAxis dataKey="orderReference" tick={{ fontSize: 11, fill: chartTickColor }} />
                <YAxis
                  tickFormatter={(v) => `${Math.round(v / 100000)}L`}
                  tick={{ fontSize: 11, fill: chartTickColor }}
                />
                <Tooltip
                  formatter={(value: any) => formatCurrencyINR(Number(value))}
                  contentStyle={chartTooltipStyle}
                />
                <Bar
                  dataKey="originalEstimatedProfit"
                  name="Original Profit"
                  fill={isDark ? '#60A5FA' : '#2563EB'}
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="revisedEstimatedProfit"
                  name="Revised Profit"
                  fill={isDark ? '#2DD4BF' : '#0F766E'}
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="lateDeliveryPenalty"
                  name="Late Penalty"
                  fill={isDark ? '#F87171' : '#DC2626'}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Cumulative Cash Balance & Peak Funding Excursion (INR)
            </h2>
            <p className="text-xs text-slate-500">
              Dated supplier payment outflows vs. net customer receipt inflows over payment terms
            </p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={cashFlowSchedule}
                margin={{ top: 10, right: 16, left: 12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: chartTickColor }} />
                <YAxis
                  tickFormatter={(v) => `${Math.round(v / 100000)}L`}
                  tick={{ fontSize: 11, fill: chartTickColor }}
                />
                <Tooltip
                  formatter={(value: any) => formatCurrencyINR(Number(value))}
                  contentStyle={chartTooltipStyle}
                />
                <ReferenceLine y={0} stroke={isDark ? '#A7B4C7' : '#64748B'} strokeDasharray="3 3" />
                <Area
                  type="monotone"
                  dataKey="cumulativeBalance"
                  name="Cumulative Cash Balance"
                  stroke={isDark ? '#2DD4BF' : '#0F766E'}
                  fill={isDark ? '#134E4A' : '#99F6E4'}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Order-by-Order Financial Breakdown Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h2 className="text-sm font-bold text-slate-900">
            Order-by-Order Cost & Profitability Ledger (INR)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Order Ref & Customer</th>
                <th className="py-3 px-3 text-right">Revenue</th>
                <th className="py-3 px-3 text-right">Material Cost</th>
                <th className="py-3 px-3 text-right">Labour + Overhead + Ship</th>
                <th className="py-3 px-3 text-right">Late Penalties</th>
                <th className="py-3 px-3 text-right">Original Profit</th>
                <th className="py-3 px-3 text-right">Revised Profit</th>
                <th className="py-3 px-4 text-right">Gross Margin %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs font-mono-tabular">
              {orderFinancials.map((f: any) => (
                <tr key={f.orderId} className="hover:bg-slate-50/80">
                  <td className="py-3.5 px-4 font-sans">
                    <div className="font-mono-tabular font-bold text-slate-900">
                      {f.orderReference}
                    </div>
                    <div className="text-slate-700">{f.productName}</div>
                    <div className="text-[11px] text-slate-500">{f.customerName}</div>
                  </td>
                  <td className="py-3.5 px-3 text-right font-semibold text-slate-900">
                    {formatCurrencyINR(f.revenue)}
                  </td>
                  <td className="py-3.5 px-3 text-right text-slate-800">
                    {formatCurrencyINR(f.actualMaterialCost)}
                  </td>
                  <td className="py-3.5 px-3 text-right text-slate-700">
                    {formatCurrencyINR(f.labourCost + f.overheadCost + f.shippingCost)}
                  </td>
                  <td className="py-3.5 px-3 text-right text-red-600 font-semibold">
                    {f.lateDeliveryPenalty > 0
                      ? `-${formatCurrencyINR(f.lateDeliveryPenalty)} (${f.lateDays}d)`
                      : 'INR 0'}
                  </td>
                  <td className="py-3.5 px-3 text-right text-slate-700">
                    {formatCurrencyINR(f.originalEstimatedProfit)}
                  </td>
                  <td className="py-3.5 px-3 text-right font-bold text-teal-800">
                    {formatCurrencyINR(f.revisedEstimatedProfit)}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <span className="font-bold text-slate-900">{f.revisedGrossMarginPct}%</span>
                    <span className="block text-[11px] text-slate-500">
                      Orig: {f.originalGrossMarginPct}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Dated Cash Inflows & Outflows Schedule Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h2 className="text-sm font-bold text-slate-900">
            Dated Cash Inflows, Supplier Payment Outflows & Cumulative Cash Balance
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Scheduled Date</th>
                <th className="py-3 px-3">Transaction Description</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3 text-right">Cash Inflow</th>
                <th className="py-3 px-3 text-right">Cash Outflow</th>
                <th className="py-3 px-4 text-right">Cumulative Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs font-mono-tabular">
              {cashFlowSchedule.map((cf: any, idx: number) => (
                <tr key={idx} className="hover:bg-slate-50/80">
                  <td className="py-3 px-4 font-semibold text-slate-900">{cf.date}</td>
                  <td className="py-3 px-3 font-sans text-slate-800">{cf.description}</td>
                  <td className="py-3 px-3 font-sans text-slate-600">
                    {cf.type.replace('_', ' ')}
                  </td>
                  <td className="py-3 px-3 text-right text-teal-700 font-semibold">
                    {cf.inflow > 0 ? `+${formatCurrencyINR(cf.inflow)}` : '—'}
                  </td>
                  <td className="py-3 px-3 text-right text-red-600 font-semibold">
                    {cf.outflow > 0 ? `-${formatCurrencyINR(cf.outflow)}` : '—'}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-bold ${
                      cf.cumulativeBalance < 0 ? 'text-red-700' : 'text-teal-800'
                    }`}
                  >
                    {formatCurrencyINR(cf.cumulativeBalance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
