import React, { useState, useEffect, useMemo } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MarkerType,
  type Node,
  type Edge,
} from '@xyflow/react';
import {
  AlertTriangle,
  Plus,
  ArrowRight,
  Info,
  X,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.ts';
import { formatCurrencyINR } from '../../lib/utilities/financialEngine.ts';
import type { NavigationTab } from '../../types/index.ts';
import { useTheme } from '../../context/ThemeContext.tsx';

interface OrderImpactViewProps {
  disruptions: any[];
  batches: any[];
  onRefresh: () => Promise<void>;
  onNavigate: (tab: NavigationTab) => void;
}

const COLUMN_X_BY_TYPE: Record<string, number> = {
  supplier: 20,
  batch: 250,
  material: 490,
  allocation: 730,
  requirement: 970,
  order: 1210,
  commitment: 1460,
  financial: 1710,
};

export const OrderImpactView: React.FC<OrderImpactViewProps> = ({
  disruptions,
  batches,
  onRefresh,
  onNavigate,
}) => {
  const { isDark } = useTheme();
  const [selectedDisruptionId, setSelectedDisruptionId] = useState<string>(
    disruptions[0]?.id || ''
  );
  const [impactData, setImpactData] = useState<any | null>(null);
  const [loadingImpact, setLoadingImpact] = useState(false);

  // Create New Disruption Modal
  const [showDisruptionModal, setShowDisruptionModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [disruptionForm, setDisruptionForm] = useState({
    title: 'Quality Rejection of 1,500 Meters in Shared Fabric Batch BCH-FAB-001',
    disruptionType: 'Supplier delay' as
      | 'Supplier delay'
      | 'Material shortage'
      | 'Quality rejection'
      | 'Procurement price increase'
      | 'Batch unavailability',
    severity: 'Critical' as 'Critical' | 'High' | 'Medium',
    batchId: batches[0]?.id || '',
    delayDays: 6,
    shortageQuantity: 0,
    rejectedQuantity: 0,
    priceIncreasePct: 0,
    description: '',
    detectedDate: '2026-12-08',
  });

  useEffect(() => {
    if (disruptions.length > 0 && !selectedDisruptionId) {
      setSelectedDisruptionId(disruptions[0].id);
    }
  }, [disruptions]);

  useEffect(() => {
    const loadImpact = async () => {
      if (!selectedDisruptionId && disruptions.length === 0) return;
      const targetId = selectedDisruptionId || disruptions[0]?.id;
      if (!targetId) return;
      setLoadingImpact(true);
      try {
        const res = await apiFetch<any>(`/api/impact/${targetId}`);
        setImpactData(res);
      } catch (err) {
        console.error('Failed to load impact:', err);
      } finally {
        setLoadingImpact(false);
      }
    };
    loadImpact();
  }, [selectedDisruptionId, disruptions]);

  // Convert deterministic dependency graph nodes & edges into React Flow layout
  const { rfNodes, rfEdges } = useMemo(() => {
    if (!impactData?.graphNodes) {
      return { rfNodes: [], rfEdges: [] };
    }

    const typeRowCounters: Record<string, number> = {};
    const nodes: Node[] = impactData.graphNodes.map((gn: any) => {
      const colX = COLUMN_X_BY_TYPE[gn.type] ?? 100;
      const rowIndex = typeRowCounters[gn.type] ?? 0;
      typeRowCounters[gn.type] = rowIndex + 1;

      const isRoot = gn.type === 'supplier' || gn.type === 'batch' || gn.type === 'material';
      const yPos = isRoot ? 150 : 30 + rowIndex * 125;

      const borderColor = isDark
        ? gn.status === 'critical'
          ? '#F87171'
          : gn.status === 'warning'
            ? '#FBBF24'
            : '#2DD4BF'
        : gn.status === 'critical'
          ? '#DC2626'
          : gn.status === 'warning'
            ? '#D97706'
            : '#0F766E';

      const bgColor = isDark
        ? gn.status === 'critical'
          ? '#2A161B'
          : gn.status === 'warning'
            ? '#2A2115'
            : '#132826'
        : gn.status === 'critical'
          ? '#FEF2F2'
          : gn.status === 'warning'
            ? '#FFFBEB'
            : '#F0FDF4';

      return {
        id: gn.id,
        position: { x: colX, y: yPos },
        data: {
          label: (
            <div className="text-left space-y-0.5">
              <div
                className="text-[10px] uppercase tracking-wider font-semibold"
                style={{ color: isDark ? '#A7B4C7' : '#64748B' }}
              >
                {gn.type}
              </div>
              <div
                className="text-xs font-bold leading-snug"
                style={{ color: isDark ? '#F1F5F9' : '#172B4D' }}
              >
                {gn.label}
              </div>
              <div
                className="text-[11px] leading-tight"
                style={{ color: isDark ? '#CBD5E1' : '#475569' }}
              >
                {gn.sublabel}
              </div>
              {gn.metrics && (
                <div
                  className="text-[11px] font-mono-tabular font-semibold pt-0.5"
                  style={{ color: isDark ? '#F87171' : '#B91C1C' }}
                >
                  {gn.metrics}
                </div>
              )}
            </div>
          ),
        },
        style: {
          background: bgColor,
          border: `1.5px solid ${borderColor}`,
          borderRadius: '10px',
          padding: '10px 12px',
          width: 210,
          boxShadow: isDark
            ? '0 4px 12px rgba(2,6,23,0.45)'
            : '0 1px 3px rgba(15,23,42,0.06)',
        },
      };
    });

    const edges: Edge[] = (impactData.graphEdges || []).map((ge: any) => {
      const edgeStroke = isDark
        ? ge.status === 'critical'
          ? '#F87171'
          : '#FBBF24'
        : ge.status === 'critical'
          ? '#DC2626'
          : '#D97706';
      return {
        id: ge.id,
        source: ge.source,
        target: ge.target,
        label: ge.label,
        animated: Boolean(ge.animated),
        style: {
          stroke: edgeStroke,
          strokeWidth: 1.75,
        },
        labelStyle: {
          fontSize: 10,
          fontWeight: 600,
          fill: isDark ? '#F1F5F9' : '#334155',
        },
        labelBgStyle: {
          fill: isDark ? '#172235' : '#FFFFFF',
          fillOpacity: 0.9,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: edgeStroke,
        },
      };
    });

    return { rfNodes: nodes, rfEdges: edges };
  }, [impactData, isDark]);

  const handleCreateDisruption = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<any>('/api/disruptions', {
        method: 'POST',
        body: JSON.stringify(disruptionForm),
      });
      setShowDisruptionModal(false);
      await onRefresh();
      if (res.disruption?.id) {
        setSelectedDisruptionId(res.disruption.id);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to log disruption.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Order Impact & Dependency Propagation Engine
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Deterministic graph traversal: Supplier → Supplier Batch → Material → Batch Allocation
            → Order Material Requirement → Customer Order → Delivery Commitment → Financial Outcome
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedDisruptionId}
            onChange={(e) => setSelectedDisruptionId(e.target.value)}
            aria-label="Select active disruption event"
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-900"
          >
            {disruptions.map((d) => (
              <option key={d.id} value={d.id}>
                [{d.disruptionType}] {d.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setDisruptionForm({
                title: 'Quality Rejection of 2,500m in Shared Oxford Batch BCH-FAB-001',
                disruptionType: 'Quality rejection',
                severity: 'Critical',
                batchId: batches[0]?.id || '',
                delayDays: 4,
                shortageQuantity: 0,
                rejectedQuantity: 2500,
                priceIncreasePct: 0,
                description:
                  'QA inspection flagged weave defect on 2,500 meters of shared batch BCH-FAB-001.',
                detectedDate: '2026-12-09',
              });
              setShowDisruptionModal(true);
            }}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Log / Simulate Disruption
          </button>
        </div>
      </div>

      {/* Simplified Scheduling Model Disclosure Note */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
        <div className="flex items-start gap-2.5 text-slate-700">
          <Info className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
          <div>
            <strong className="text-slate-900">Simplified Scheduling Model Active:</strong>{' '}
            Production start equals the latest availability date among all required materials;
            projected completion equals production start plus configured production duration (not
            full machine-capacity optimization).
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('recovery')}
          className="px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 flex items-center gap-1.5 shrink-0 whitespace-nowrap"
        >
          Evaluate Recovery Scenarios
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Propagated Impact Summary KPIs */}
      {impactData && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Directly Affected Orders</div>
            <div className="text-lg font-bold font-mono-tabular text-red-600 mt-0.5">
              {impactData.directlyAffectedOrdersCount ?? impactData.affectedOrders?.length ?? 0} Orders
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              Shared batch {impactData.affectedBatchReference}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Indirectly Affected Orders</div>
            <div className="text-lg font-bold font-mono-tabular text-amber-600 mt-0.5">
              {impactData.indirectlyAffectedOrdersCount ?? 1} Order
              {(impactData.indirectlyAffectedOrdersCount ?? 1) === 1 ? '' : 's'}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              Competing for {impactData.affectedMaterialName}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Material Shortage</div>
            <div className="text-lg font-bold font-mono-tabular text-amber-700 mt-0.5">
              {(impactData.totalMaterialShortage ?? 0).toLocaleString('en-IN')} m
            </div>
            <div className="text-[11px] text-teal-700 font-mono-tabular truncate">
              Alt stock: {impactData.alternativeBatchAvailableQty.toLocaleString('en-IN')} m
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Delivery Delay</div>
            <div className="text-lg font-bold font-mono-tabular text-red-600 mt-0.5">
              +{impactData.maxDeliveryDelayDays ?? 6} Days
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              Schedule shift across commitments
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 min-w-0">
            <div className="text-xs text-slate-500">Expected Financial Impact</div>
            <div className="text-base xl:text-lg font-bold font-mono-tabular text-red-600 mt-0.5 truncate">
              -{formatCurrencyINR(impactData.totalProfitReduction)}
            </div>
            <div className="text-[11px] text-red-700 font-mono-tabular truncate">
              Penalties: {formatCurrencyINR(impactData.totalLatePenalties)}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 min-w-0">
            <div className="text-xs text-slate-500">Revised Portfolio Profit</div>
            <div className="text-base xl:text-lg font-bold font-mono-tabular text-slate-900 mt-0.5 truncate">
              {formatCurrencyINR(impactData.totalRevisedProfit)}
            </div>
            <div className="text-[11px] text-slate-500 font-mono-tabular truncate">
              Rev Exposed: {formatCurrencyINR(impactData.totalRevenueExposed)}
            </div>
          </div>
        </div>
      )}

      {/* Interactive React Flow Dependency Graph */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Interactive Dependency Propagation Graph (React Flow)
            </h2>
            <p className="text-xs text-slate-500">
              Pan and zoom to trace how the disruption on {impactData?.affectedBatchReference}{' '}
              propagates through allocations to orders, deadlines, and profit margins.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="text-red-700 font-semibold">Red: Critical SLA / Margin Breach</span>
            <span className="text-amber-700 font-semibold">Amber: Buffer Reduced</span>
            <span className="text-teal-700 font-semibold">Green: Nominal</span>
          </div>
        </div>

        <div className="h-[430px] w-full bg-slate-50" data-testid="dependency-flow-canvas">
          {loadingImpact ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              Traversing dependency graph...
            </div>
          ) : (
            <ReactFlow
              nodes={rfNodes}
              edges={rfEdges}
              fitView
              fitViewOptions={{ padding: 0.15 }}
              minZoom={0.3}
              maxZoom={1.5}
            >
              <Background color={isDark ? '#293548' : '#cbd5e1'} gap={20} />
              <Controls />
            </ReactFlow>
          )}
        </div>
      </div>

      {/* Propagated Affected Customer Orders Table */}
      {impactData && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h2 className="text-sm font-bold text-slate-900">
              Affected Customer Orders & Recalculated Schedule / Financial Outcomes (
              {impactData.affectedOrders?.length || 0})
            </h2>
            <p className="text-xs text-slate-500">
              Deterministic recalculation of material availability, production start, projected
              completion, delivery deadlines, and revised profitability
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Order Ref & Product</th>
                  <th className="py-3 px-3 text-right">Shared Batch Alloc</th>
                  <th className="py-3 px-3">Orig. vs Revised Start</th>
                  <th className="py-3 px-3">Orig. vs Revised Completion</th>
                  <th className="py-3 px-3">Customer Deadline</th>
                  <th className="py-3 px-3 text-right">Late Days & Penalty</th>
                  <th className="py-3 px-3 text-right">Original Profit</th>
                  <th className="py-3 px-4 text-right">Revised Profit & Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {impactData.affectedOrders?.map((ao: any) => (
                  <tr key={ao.orderId} className="hover:bg-slate-50/80">
                    <td className="py-3.5 px-4">
                      <div className="font-mono-tabular font-bold text-slate-900">
                        {ao.orderReference} · {ao.priority}
                      </div>
                      <div className="font-medium text-slate-800">{ao.productName}</div>
                      <div className="text-[11px] text-slate-500">{ao.customerName}</div>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-tabular">
                      <div className="font-semibold text-slate-900">
                        {ao.allocatedFromAffectedBatch.toLocaleString('en-IN')} m
                      </div>
                      {ao.materialShortfallQuantity > 0 && (
                        <div className="text-[11px] text-red-600 font-semibold">
                          Shortfall: {ao.materialShortfallQuantity.toLocaleString('en-IN')} m
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-3 font-mono-tabular">
                      <div className="text-slate-500">Orig: {ao.originalProductionStartDate}</div>
                      <div className="font-semibold text-slate-900">
                        Rev: {ao.revisedProductionStartDate}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 font-mono-tabular">
                      <div className="text-slate-500">Orig: {ao.originalCompletionDate}</div>
                      <div className="font-semibold text-red-600">
                        Rev: {ao.revisedCompletionDate} (+{ao.delayDays}d)
                      </div>
                    </td>
                    <td className="py-3.5 px-3 font-mono-tabular font-semibold text-slate-800">
                      {ao.customerDeliveryDeadline}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-tabular">
                      {ao.lateDays > 0 ? (
                        <>
                          <div className="font-bold text-red-600">{ao.lateDays} Days Late</div>
                          <div className="text-[11px] text-red-700">
                            -{formatCurrencyINR(ao.financialImpact.lateDeliveryPenalty)}
                          </div>
                        </>
                      ) : (
                        <span className="text-teal-700 font-semibold">On Time</span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-tabular text-slate-700">
                      <div>{formatCurrencyINR(ao.financialImpact.originalEstimatedProfit)}</div>
                      <div className="text-[11px] text-slate-500">
                        {ao.financialImpact.originalGrossMarginPct}% margin
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular">
                      <div className="font-bold text-slate-900">
                        {formatCurrencyINR(ao.financialImpact.revisedEstimatedProfit)}
                      </div>
                      <div className="text-[11px] text-red-600">
                        {ao.financialImpact.revisedGrossMarginPct}% (-
                        {formatCurrencyINR(ao.financialImpact.profitReduction)})
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Log / Simulate New Disruption Modal */}
      {showDisruptionModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                Log or Simulate Manufacturing Supply Disruption
              </h2>
              <button
                type="button"
                onClick={() => setShowDisruptionModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleCreateDisruption} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Disruption Title *</label>
                <input
                  type="text"
                  required
                  value={disruptionForm.title}
                  onChange={(e) =>
                    setDisruptionForm({ ...disruptionForm, title: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Disruption Type *
                  </label>
                  <select
                    value={disruptionForm.disruptionType}
                    onChange={(e) =>
                      setDisruptionForm({
                        ...disruptionForm,
                        disruptionType: e.target.value as any,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Supplier delay">Supplier delay</option>
                    <option value="Material shortage">Material shortage</option>
                    <option value="Quality rejection">Quality rejection</option>
                    <option value="Procurement price increase">Procurement price increase</option>
                    <option value="Batch unavailability">Batch unavailability</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Affected Supplier Batch *
                  </label>
                  <select
                    value={disruptionForm.batchId}
                    onChange={(e) =>
                      setDisruptionForm({ ...disruptionForm, batchId: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.batchReference} — {b.materialName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Delay (Days)</label>
                  <input
                    type="number"
                    min="0"
                    value={disruptionForm.delayDays}
                    onChange={(e) =>
                      setDisruptionForm({
                        ...disruptionForm,
                        delayDays: parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Rejected / Short Qty
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={disruptionForm.rejectedQuantity}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value) || 0;
                      setDisruptionForm({
                        ...disruptionForm,
                        rejectedQuantity: val,
                        shortageQuantity: val,
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Price Increase (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={disruptionForm.priceIncreasePct}
                    onChange={(e) =>
                      setDisruptionForm({
                        ...disruptionForm,
                        priceIncreasePct: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={disruptionForm.description}
                  onChange={(e) =>
                    setDisruptionForm({ ...disruptionForm, description: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowDisruptionModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700"
                >
                  {submitting ? 'Propagating Impact...' : 'Propagate Disruption Impact'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
