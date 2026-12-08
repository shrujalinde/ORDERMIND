import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  FileText,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.ts';
import { formatCurrencyINR } from '../../lib/utilities/financialEngine.ts';

interface RecoveryScenariosViewProps {
  disruptions: any[];
  onRefresh: () => Promise<void>;
}

export const RecoveryScenariosView: React.FC<RecoveryScenariosViewProps> = ({
  disruptions,
  onRefresh,
}) => {
  const [selectedDisruptionId, setSelectedDisruptionId] = useState<string>(
    disruptions[0]?.id || ''
  );
  const [scenarios, setScenarios] = useState<any[]>([]);
  const [originalBaseline, setOriginalBaseline] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [managementNoteInput, setManagementNoteInput] = useState<string>(
    'Authorized by Operations Committee to protect Reliance Lifestyle 5,000-shirt SLA.'
  );

  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadScenarios = async (forceRecalculate = false) => {
    const targetId = selectedDisruptionId || disruptions[0]?.id;
    if (!targetId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<any>('/api/recovery/scenarios', {
        method: 'POST',
        body: JSON.stringify({
          disruptionId: targetId,
          forceRecalculate,
        }),
      });
      setScenarios(res.scenarios || []);
      setOriginalBaseline(res.originalBaseline || null);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadScenarios(false);
  }, [selectedDisruptionId, disruptions.length]);

  const handleSelectScenario = async (scenario: any) => {
    setSelectingId(scenario.id);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/recovery/scenarios/${scenario.id}/select`, {
        method: 'POST',
        body: JSON.stringify({
          managementNotes: managementNoteInput,
        }),
      });
      await loadScenarios(false);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSelectingId(null);
    }
  };

  const handleExplainWithGemini = async () => {
    setLoadingAi(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ explanation: string }>('/api/recovery/explain', {
        method: 'POST',
        body: JSON.stringify({
          disruptionId: selectedDisruptionId || disruptions[0]?.id,
        }),
      });
      setAiExplanation(res.explanation);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoadingAi(false);
    }
  };

  const selectedScenario = scenarios.find((s) => s.isSelected);

  const STRATEGY_CATEGORY_MAP: Record<string, string> = {
    A: '1. Alternative supplier procurement',
    B: '2. Batch reallocation',
    C: '3. Expedited procurement',
    D: '4. Revised delivery commitment',
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Recovery Scenario Comparison & Decision Engine
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Compare the Original Disrupted Scenario side by side with deterministic recovery
            strategies (A–D). Management selects and records the chosen strategy in PostgreSQL.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {disruptions.length > 1 && (
            <select
              value={selectedDisruptionId}
              onChange={(e) => setSelectedDisruptionId(e.target.value)}
              aria-label="Select disruption for recovery scenarios"
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-900"
            >
              {disruptions.map((d) => (
                <option key={d.id} value={d.id}>
                  [{d.disruptionType}] {d.title}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => loadScenarios(true)}
            disabled={loading}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Recalculate Scenarios
          </button>

          <button
            type="button"
            onClick={handleExplainWithGemini}
            disabled={loadingAi}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            {loadingAi ? 'Generating Gemini Briefing...' : 'Explain Results with Gemini'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Gemini Executive Briefing Panel */}
      {aiExplanation && (
        <div className="bg-white border border-teal-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-teal-800">
              Gemini Executive Decision Briefing (Grounded on Deterministic Engine Values)
            </span>
            <button
              type="button"
              onClick={() => setAiExplanation(null)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Close
            </button>
          </div>
          <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
            {aiExplanation}
          </div>
        </div>
      )}

      {/* Side-by-Side Original Baseline vs 4 Recovery Scenarios Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
        {/* Original Disrupted Baseline Card */}
        {originalBaseline && (
          <div className="bg-red-50/40 border border-red-200 rounded-xl p-4 flex flex-col justify-between space-y-3">
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                Original Scenario (Baseline)
              </div>
              <div className="text-xs font-bold text-slate-900 leading-snug">
                {originalBaseline.strategyName}
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                {originalBaseline.description}
              </p>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-red-200/70 text-[11px] font-mono-tabular">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-sans whitespace-nowrap">Additional Cost:</span>
                <span className="font-semibold text-red-700 whitespace-nowrap">
                  +{formatCurrencyINR(originalBaseline.latePenaltiesIncurred || 0)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-sans whitespace-nowrap">Revised Avail.:</span>
                <span className="text-slate-900 whitespace-nowrap">
                  {originalBaseline.revisedMaterialAvailabilityDate}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-sans whitespace-nowrap">Completion:</span>
                <span className="font-semibold text-red-700 whitespace-nowrap">
                  {originalBaseline.revisedCompletionDate}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-sans whitespace-nowrap">Delivery Status:</span>
                <span className="font-semibold text-red-600 whitespace-nowrap">
                  {originalBaseline.deliveryStatus}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-sans whitespace-nowrap">Revised Profit:</span>
                <span className="font-bold text-slate-900 whitespace-nowrap">
                  {formatCurrencyINR(originalBaseline.revisedProfit)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-sans whitespace-nowrap">Cash Req.:</span>
                <span className="text-slate-800 whitespace-nowrap">
                  {formatCurrencyINR(originalBaseline.peakCashRequirement)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-sans whitespace-nowrap">Orders Protected:</span>
                <span className="font-bold text-red-600 whitespace-nowrap">
                  {originalBaseline.ordersProtectedCount} /{' '}
                  {originalBaseline.totalAffectedOrders || 3}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* 4 Recovery Scenario Cards Side by Side */}
        {scenarios.map((s) => {
          const totalAffected = originalBaseline?.totalAffectedOrders || 3;
          const feasibility = s.feasibilityStatus || 'Feasible';
          const isInfeasible = feasibility === 'Infeasible';

          return (
            <div
              key={s.id || s.strategyCode}
              className={`rounded-xl p-4 flex flex-col justify-between space-y-3 border transition-colors ${
                s.isSelected
                  ? 'bg-teal-50/50 border-teal-500 shadow-sm'
                  : isInfeasible
                    ? 'bg-red-50/20 border-red-200'
                    : 'bg-white border-slate-200'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold text-teal-800 truncate">
                    {STRATEGY_CATEGORY_MAP[s.strategyCode] || `Strategy ${s.strategyCode}`}
                  </span>
                  <span className="w-5 h-5 rounded bg-slate-900 text-white font-mono-tabular font-bold flex items-center justify-center text-[11px] shrink-0">
                    {s.strategyCode}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-slate-900 leading-snug">
                    {s.strategyName}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                      feasibility === 'Feasible'
                        ? 'bg-teal-100 text-teal-800'
                        : feasibility === 'Partially Feasible'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {feasibility}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">{s.description}</p>
                {s.infeasibilityReason && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded p-2 leading-snug">
                    {s.infeasibilityReason}
                  </p>
                )}
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-200 text-[11px] font-mono-tabular">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-sans whitespace-nowrap">Additional Cost:</span>
                  <span className="font-semibold text-amber-700 whitespace-nowrap">
                    +{formatCurrencyINR(s.procurementCostDifference)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-sans whitespace-nowrap">Revised Avail.:</span>
                  <span className="text-slate-900 whitespace-nowrap">
                    {s.revisedMaterialAvailabilityDate}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-sans whitespace-nowrap">Completion:</span>
                  <span className="font-semibold text-slate-900 whitespace-nowrap">
                    {s.revisedCompletionDate}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-sans whitespace-nowrap">Delivery Status:</span>
                  <span
                    className={`font-semibold whitespace-nowrap ${
                      s.deliveryStatus === 'On Time'
                        ? 'text-teal-700'
                        : s.deliveryStatus === 'Minor Delay'
                          ? 'text-amber-600'
                          : 'text-red-600'
                    }`}
                  >
                    {s.deliveryStatus}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-sans whitespace-nowrap">Revised Profit:</span>
                  <span className="font-bold text-teal-800 whitespace-nowrap">
                    {formatCurrencyINR(s.revisedProfit)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-sans whitespace-nowrap">Cash Req.:</span>
                  <span className="text-slate-800 whitespace-nowrap">
                    {formatCurrencyINR(s.peakCashRequirement)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-sans whitespace-nowrap">Orders Protected:</span>
                  <span className="font-bold text-slate-900 whitespace-nowrap">
                    {s.fullyProtectedOrdersCount ?? s.ordersProtectedCount} / {totalAffected} Full
                    {(s.partiallyProtectedOrdersCount ?? 0) > 0
                      ? ` (+${s.partiallyProtectedOrdersCount} Partial)`
                      : ''}
                  </span>
                </div>
                {(s.remainingShortageQuantity ?? 0) > 0 && (
                  <div className="flex items-center justify-between gap-2 text-amber-700">
                    <span className="font-sans whitespace-nowrap">Rem. Shortage:</span>
                    <span className="font-bold whitespace-nowrap">
                      {Number(s.remainingShortageQuantity).toLocaleString('en-IN')} m
                    </span>
                  </div>
                )}

                <div className="pt-2 font-sans">
                  {s.isSelected ? (
                    <div className="w-full py-1.5 px-3 rounded-lg bg-teal-600 text-white text-center font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Selected in PostgreSQL
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={selectingId === s.id || isInfeasible}
                      onClick={() => handleSelectScenario(s)}
                      className="w-full py-1.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 text-white font-semibold transition-colors whitespace-nowrap"
                    >
                      {isInfeasible
                        ? 'Infeasible Strategy'
                        : selectingId === s.id
                          ? 'Saving...'
                          : 'Select Scenario'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Side-by-Side Scenario Comparison Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Full Scenario Comparison Matrix (Original Baseline vs. Strategies A, B, C, D)
            </h2>
            <p className="text-xs text-slate-500">
              All values calculated deterministically in INR from PostgreSQL batch & order records
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label className="text-slate-600 font-medium">Decision Note:</label>
            <input
              type="text"
              value={managementNoteInput}
              onChange={(e) => setManagementNoteInput(e.target.value)}
              aria-label="Management decision note"
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs w-72"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Strategy & Description</th>
                <th className="py-3 px-3 text-right">Add. Material Cost</th>
                <th className="py-3 px-3 text-right">Additional Cost / Diff</th>
                <th className="py-3 px-3">Revised Avail. Date</th>
                <th className="py-3 px-3">Revised Completion</th>
                <th className="py-3 px-3">Delivery Status</th>
                <th className="py-3 px-3 text-right">Orders Protected</th>
                <th className="py-3 px-3 text-right">Revised Profit & Margin</th>
                <th className="py-3 px-3 text-right">Cash Requirement</th>
                <th className="py-3 px-4 text-right">Management Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {originalBaseline && (
                <tr className="bg-red-50/30">
                  <td className="py-4 px-4 min-w-[340px] max-w-md align-top">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-red-700 text-white font-mono-tabular font-bold text-[10px] shrink-0">
                        BASE
                      </span>
                      <span className="font-bold text-slate-900">
                        {originalBaseline.strategyName}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                      {originalBaseline.description}
                    </p>
                  </td>
                  <td className="py-4 px-3 text-right font-mono-tabular text-slate-800 whitespace-nowrap align-top">
                    {formatCurrencyINR(0)}
                  </td>
                  <td className="py-4 px-3 text-right font-mono-tabular font-semibold text-red-700 whitespace-nowrap align-top">
                    +{formatCurrencyINR(originalBaseline.latePenaltiesIncurred || 0)} SLA
                  </td>
                  <td className="py-4 px-3 font-mono-tabular text-slate-800 whitespace-nowrap align-top">
                    {originalBaseline.revisedMaterialAvailabilityDate}
                  </td>
                  <td className="py-4 px-3 font-mono-tabular font-semibold text-red-700 whitespace-nowrap align-top">
                    {originalBaseline.revisedCompletionDate}
                  </td>
                  <td className="py-4 px-3 whitespace-nowrap align-top">
                    <span className="font-semibold text-red-600">
                      {originalBaseline.deliveryStatus}
                    </span>
                  </td>
                  <td className="py-4 px-3 text-right font-mono-tabular font-bold text-red-600 whitespace-nowrap align-top">
                    {originalBaseline.ordersProtectedCount} /{' '}
                    {originalBaseline.totalAffectedOrders || 3}
                  </td>
                  <td className="py-4 px-3 text-right font-mono-tabular whitespace-nowrap align-top">
                    <div className="font-bold text-slate-900">
                      {formatCurrencyINR(originalBaseline.revisedProfit)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {originalBaseline.profitMarginPct}% margin
                    </div>
                  </td>
                  <td className="py-4 px-3 text-right font-mono-tabular text-slate-800 whitespace-nowrap align-top">
                    {formatCurrencyINR(originalBaseline.peakCashRequirement)}
                  </td>
                  <td className="py-4 px-4 text-right whitespace-nowrap align-top text-slate-500">
                    Unmitigated Reference
                  </td>
                </tr>
              )}
              {scenarios.map((s) => {
                const totalAffected = originalBaseline?.totalAffectedOrders || 3;
                const feasibility = s.feasibilityStatus || 'Feasible';
                const isInfeasible = feasibility === 'Infeasible';

                return (
                  <tr
                    key={s.id || s.strategyCode}
                    className={`transition-colors ${
                      s.isSelected ? 'bg-teal-50/60' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-4 px-4 min-w-[340px] max-w-md align-top">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded bg-slate-900 text-white font-mono-tabular font-bold flex items-center justify-center text-xs shrink-0">
                          {s.strategyCode}
                        </span>
                        <span className="font-bold text-slate-900">{s.strategyName}</span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                            feasibility === 'Feasible'
                              ? 'bg-teal-100 text-teal-800'
                              : feasibility === 'Partially Feasible'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {feasibility}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-teal-800 mt-0.5">
                        {STRATEGY_CATEGORY_MAP[s.strategyCode]}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                        {s.description}
                      </p>
                      {s.infeasibilityReason && (
                        <p className="text-[11px] text-amber-800 mt-1 font-medium leading-relaxed">
                          Constraint Note: {s.infeasibilityReason}
                        </p>
                      )}
                      {s.aiExplanation && (
                        <p className="text-[11px] text-teal-800 mt-1.5 italic leading-relaxed">
                          {s.aiExplanation}
                        </p>
                      )}
                    </td>
                    <td className="py-4 px-3 text-right font-mono-tabular text-slate-800 whitespace-nowrap align-top">
                      {formatCurrencyINR(s.additionalMaterialCost)}
                    </td>
                    <td className="py-4 px-3 text-right font-mono-tabular font-semibold text-amber-700 whitespace-nowrap align-top">
                      +{formatCurrencyINR(s.procurementCostDifference)}
                    </td>
                    <td className="py-4 px-3 font-mono-tabular text-slate-800 whitespace-nowrap align-top">
                      {s.revisedMaterialAvailabilityDate}
                    </td>
                    <td className="py-4 px-3 font-mono-tabular font-semibold text-slate-900 whitespace-nowrap align-top">
                      {s.revisedCompletionDate}
                    </td>
                    <td className="py-4 px-3 whitespace-nowrap align-top">
                      <span
                        className={`font-semibold ${
                          s.deliveryStatus === 'On Time'
                            ? 'text-teal-700'
                            : s.deliveryStatus === 'Minor Delay'
                              ? 'text-amber-600'
                              : 'text-red-600'
                        }`}
                      >
                        {s.deliveryStatus}
                      </span>
                    </td>
                    <td className="py-4 px-3 text-right font-mono-tabular whitespace-nowrap align-top">
                      <div className="font-bold text-slate-900">
                        {s.fullyProtectedOrdersCount ?? s.ordersProtectedCount} / {totalAffected} Full
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {s.partiallyProtectedOrdersCount ?? 0} Partial ·{' '}
                        {s.unprotectedOrdersCount ?? 0} Unprotected
                      </div>
                      {(s.remainingShortageQuantity ?? 0) > 0 && (
                        <div className="text-[10px] text-amber-700 font-semibold">
                          Shortage: {Number(s.remainingShortageQuantity).toLocaleString('en-IN')} m
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-3 text-right font-mono-tabular whitespace-nowrap align-top">
                      <div className="font-bold text-teal-800">
                        {formatCurrencyINR(s.revisedProfit)}
                      </div>
                      <div className="text-[11px] text-slate-500">{s.profitMarginPct}% margin</div>
                    </td>
                    <td className="py-4 px-3 text-right font-mono-tabular text-slate-800 whitespace-nowrap align-top">
                      {formatCurrencyINR(s.peakCashRequirement)}
                    </td>
                    <td className="py-4 px-4 text-right whitespace-nowrap align-top">
                      {s.isSelected ? (
                        <div className="space-y-1">
                          <span className="inline-flex items-center gap-1 text-teal-800 font-bold">
                            <CheckCircle2 className="w-4 h-4 text-teal-600" />
                            Selected Strategy
                          </span>
                          <div className="text-[10px] text-slate-500">
                            By {s.selectedBy || 'Operations Director'}
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={selectingId === s.id || isInfeasible}
                          onClick={() => handleSelectScenario(s)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 whitespace-nowrap"
                        >
                          {isInfeasible
                            ? 'Infeasible'
                            : selectingId === s.id
                              ? 'Recording...'
                              : 'Select & Record Decision'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recorded Decision Governance Card */}
      {selectedScenario && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-teal-700 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              Recorded Executive Recovery Decision (Persisted in PostgreSQL)
            </div>
            <div className="text-sm font-bold text-slate-900">
              Strategy {selectedScenario.strategyCode}: {selectedScenario.strategyName}
            </div>
            <div className="text-xs text-slate-600">
              Management Note: {selectedScenario.managementNotes || managementNoteInput}
            </div>
          </div>
          <div className="text-right font-mono-tabular text-xs shrink-0">
            <div className="text-slate-500">Protected Portfolio Profit</div>
            <div className="text-base font-bold text-teal-800">
              {formatCurrencyINR(selectedScenario.revisedProfit)} ({selectedScenario.profitMarginPct}
              %)
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
