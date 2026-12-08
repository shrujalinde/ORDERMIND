import {
  addDaysIso,
  diffDaysIso,
  safeAdd,
  safeMultiply,
  safeSubtract,
} from './financialEngine.ts';
import type { AffectedOrderImpact } from './impactEngine.ts';
import type { RecoveryScenarioEvaluation } from '../../types/index.ts';

export interface RecoveryEngineInput {
  disruptionId: string;
  detectedDate: string;
  affectedBatchId?: string;
  affectedBatchReference?: string;
  affectedBatchUnitCost: number;
  affectedBatchExpectedDate: string;
  affectedBatchRevisedDate: string;
  totalAllocatedOnAffectedBatch: number;
  alternativeSupplier: {
    id?: string;
    name: string;
    unitCost: number;
    leadTimeDays: number;
    isAlternativeApproved?: boolean;
  } | null;
  eligibleAlternativeBatch: {
    id?: string;
    batchReference: string;
    availableQuantity: number;
    unitCost: number;
    availabilityDate: string;
  } | null;
  expeditePremiumPct: number;
  expediteDaysSaved: number;
  negotiatedExtensionDays: number;
  baselinePeakFunding: number;
  affectedOrders: AffectedOrderImpact[];
}

const PRIORITY_WEIGHT: Record<string, number> = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

/**
 * Deterministic Recovery Scenario Comparison Engine.
 *
 * Evaluates strategies A, B, C, and D across all affected orders:
 * A. Procure from an alternative approved supplier (marked Infeasible if none exists).
 * B. Reallocate available material from another distinct eligible batch, subject to strict quantity availability
 *    in priority order (Critical -> High -> Medium -> Low, then earliest delivery deadline).
 *    Never marks an order as fully protected unless its full affected requirement fits within available stock.
 * C. Expedite procurement with a calculated cost premium.
 * D. Negotiate an adjusted customer delivery deadline.
 */
export function evaluateRecoveryScenarios(
  input: RecoveryEngineInput
): RecoveryScenarioEvaluation[] {
  const totalOrdersCount = input.affectedOrders.length;
  const totalRevenue = input.affectedOrders.reduce(
    (s, o) => safeAdd(s, o.financialImpact.revenue),
    0
  );
  const totalOriginalProfitWithoutPenalties = input.affectedOrders.reduce(
    (s, o) =>
      safeAdd(
        s,
        safeAdd(o.financialImpact.revisedEstimatedProfit, o.financialImpact.lateDeliveryPenalty)
      ),
    0
  );

  // Baseline outcomes if no recovery action is taken (orders wait for affectedBatchRevisedDate)
  const computeFullCoverageOutcomes = (
    materialAvailabilityDate: string,
    extraProcurementCost: number,
    deadlineExtensionDays = 0
  ) => {
    let totalPenalties = 0;
    let latestCompletionDate = materialAvailabilityDate;
    let fullyProtectedCount = 0;

    for (const order of input.affectedOrders) {
      const duration = Math.max(
        1,
        diffDaysIso(order.originalCompletionDate, order.originalProductionStartDate)
      );
      const completionDate = addDaysIso(materialAvailabilityDate, duration);
      if (completionDate > latestCompletionDate) {
        latestCompletionDate = completionDate;
      }

      const effectiveDeadline = addDaysIso(
        order.customerDeliveryDeadline,
        deadlineExtensionDays
      );
      const lateDays = Math.max(0, diffDaysIso(completionDate, effectiveDeadline));
      const dailyPenalty =
        order.lateDays > 0
          ? order.financialImpact.lateDeliveryPenalty / order.lateDays
          : 25000;
      const orderPenalty = safeMultiply(lateDays, dailyPenalty);
      totalPenalties = safeAdd(totalPenalties, orderPenalty);

      if (lateDays === 0) {
        fullyProtectedCount += 1;
      }
    }

    const revisedProfit = safeSubtract(
      safeSubtract(totalOriginalProfitWithoutPenalties, extraProcurementCost),
      totalPenalties
    );
    const profitMarginPct =
      totalRevenue > 0 ? Number(((revisedProfit / totalRevenue) * 100).toFixed(2)) : 0;

    const deliveryStatus: 'On Time' | 'Minor Delay' | 'Late Penalty' =
      fullyProtectedCount === totalOrdersCount && totalOrdersCount > 0
        ? 'On Time'
        : totalPenalties > 0
          ? 'Late Penalty'
          : 'Minor Delay';

    return {
      latestCompletionDate,
      totalPenalties,
      revisedProfit,
      profitMarginPct,
      fullyProtectedCount,
      deliveryStatus,
    };
  };

  const unmitigatedBaseline = computeFullCoverageOutcomes(input.affectedBatchRevisedDate, 0, 0);

  // ==========================================================================
  // Strategy A: Procure from an alternative approved supplier
  // ==========================================================================
  const hasApprovedAltSupplier =
    input.alternativeSupplier !== null &&
    input.alternativeSupplier.isAlternativeApproved !== false;

  let scenarioA: RecoveryScenarioEvaluation;
  if (!hasApprovedAltSupplier || !input.alternativeSupplier) {
    scenarioA = {
      disruptionId: input.disruptionId,
      strategyCode: 'A',
      strategyName: 'Procure from Alternative Approved Supplier (Unavailable)',
      description:
        'Infeasible: No active approved alternative supplier is registered for this material.',
      additionalMaterialCost: 0,
      procurementCostDifference: 0,
      revisedMaterialAvailabilityDate: input.affectedBatchRevisedDate,
      revisedCompletionDate: unmitigatedBaseline.latestCompletionDate,
      deliveryStatus: unmitigatedBaseline.deliveryStatus,
      revisedProfit: unmitigatedBaseline.revisedProfit,
      profitMarginPct: unmitigatedBaseline.profitMarginPct,
      peakCashRequirement: input.baselinePeakFunding,
      ordersProtectedCount: 0,
      fullyProtectedOrdersCount: 0,
      partiallyProtectedOrdersCount: 0,
      unprotectedOrdersCount: totalOrdersCount,
      remainingShortageQuantity: input.totalAllocatedOnAffectedBatch,
      feasibilityStatus: 'Infeasible',
      infeasibilityReason:
        'No active approved alternative supplier is configured for this material.',
      isSelected: false,
      managementNotes: '',
    };
  } else {
    const altAvailableDate = addDaysIso(
      input.detectedDate,
      input.alternativeSupplier.leadTimeDays
    );
    const altUnitDiff = Math.max(
      0,
      safeSubtract(input.alternativeSupplier.unitCost, input.affectedBatchUnitCost)
    );
    const stratAProcurementDiff = safeMultiply(
      input.totalAllocatedOnAffectedBatch,
      altUnitDiff
    );
    const stratAAdditionalMaterialCost = safeMultiply(
      input.totalAllocatedOnAffectedBatch,
      input.alternativeSupplier.unitCost
    );
    const outcomeA = computeFullCoverageOutcomes(altAvailableDate, stratAProcurementDiff, 0);

    scenarioA = {
      disruptionId: input.disruptionId,
      strategyCode: 'A',
      strategyName: `Procure from Alternative Approved Supplier (${input.alternativeSupplier.name})`,
      description: `Source ${input.totalAllocatedOnAffectedBatch.toLocaleString('en-IN')} units from approved secondary vendor ${input.alternativeSupplier.name} with ${input.alternativeSupplier.leadTimeDays}-day expedited turnaround.`,
      additionalMaterialCost: stratAAdditionalMaterialCost,
      procurementCostDifference: stratAProcurementDiff,
      revisedMaterialAvailabilityDate: altAvailableDate,
      revisedCompletionDate: outcomeA.latestCompletionDate,
      deliveryStatus: outcomeA.deliveryStatus,
      revisedProfit: outcomeA.revisedProfit,
      profitMarginPct: outcomeA.profitMarginPct,
      peakCashRequirement: safeAdd(input.baselinePeakFunding, stratAProcurementDiff),
      ordersProtectedCount: outcomeA.fullyProtectedCount,
      fullyProtectedOrdersCount: outcomeA.fullyProtectedCount,
      partiallyProtectedOrdersCount: 0,
      unprotectedOrdersCount: Math.max(0, totalOrdersCount - outcomeA.fullyProtectedCount),
      remainingShortageQuantity: 0,
      feasibilityStatus:
        outcomeA.fullyProtectedCount === totalOrdersCount ? 'Feasible' : 'Partially Feasible',
      infeasibilityReason: null,
      isSelected: false,
      managementNotes: '',
    };
  }

  // ==========================================================================
  // Strategy B: Reallocate available material from another distinct eligible batch
  // ==========================================================================
  const isDistinctAltBatch =
    input.eligibleAlternativeBatch !== null &&
    input.eligibleAlternativeBatch.availableQuantity > 0 &&
    (!input.affectedBatchId || input.eligibleAlternativeBatch.id !== input.affectedBatchId) &&
    (!input.affectedBatchReference ||
      input.eligibleAlternativeBatch.batchReference !== input.affectedBatchReference);

  let scenarioB: RecoveryScenarioEvaluation;
  if (!isDistinctAltBatch || !input.eligibleAlternativeBatch) {
    scenarioB = {
      disruptionId: input.disruptionId,
      strategyCode: 'B',
      strategyName: 'Reallocate Available Material from Eligible Batch (No Eligible Batch)',
      description:
        'Infeasible: No distinct quality-approved alternative batch with positive available stock exists for this material.',
      additionalMaterialCost: 0,
      procurementCostDifference: 0,
      revisedMaterialAvailabilityDate: input.affectedBatchRevisedDate,
      revisedCompletionDate: unmitigatedBaseline.latestCompletionDate,
      deliveryStatus: unmitigatedBaseline.deliveryStatus,
      revisedProfit: unmitigatedBaseline.revisedProfit,
      profitMarginPct: unmitigatedBaseline.profitMarginPct,
      peakCashRequirement: input.baselinePeakFunding,
      ordersProtectedCount: 0,
      fullyProtectedOrdersCount: 0,
      partiallyProtectedOrdersCount: 0,
      unprotectedOrdersCount: totalOrdersCount,
      remainingShortageQuantity: input.totalAllocatedOnAffectedBatch,
      feasibilityStatus: 'Infeasible',
      infeasibilityReason:
        'No distinct approved alternative batch with available stock exists for reallocation.',
      isSelected: false,
      managementNotes: '',
    };
  } else {
    // Priority-ordered quantity-constrained reallocation:
    // Sort affected orders by priority descending, then customerDeliveryDeadline ascending
    const sortedOrders = [...input.affectedOrders].sort((a, b) => {
      const pwA = PRIORITY_WEIGHT[a.priority] || 0;
      const pwB = PRIORITY_WEIGHT[b.priority] || 0;
      if (pwA !== pwB) return pwB - pwA;
      return a.customerDeliveryDeadline.localeCompare(b.customerDeliveryDeadline);
    });

    let remainingAltStock = input.eligibleAlternativeBatch.availableQuantity;
    let totalReallocatedQty = 0;
    let fullyProtectedOrdersCount = 0;
    let partiallyProtectedOrdersCount = 0;
    let unprotectedOrdersCount = 0;
    let totalPenaltiesB = 0;
    let latestCompletionDateB = input.eligibleAlternativeBatch.availabilityDate;

    for (const order of sortedOrders) {
      const neededQty = Math.max(0, Number(order.allocatedFromAffectedBatch) || 0);
      const allocatedFromAlt = Math.min(remainingAltStock, neededQty);
      remainingAltStock = Math.max(0, safeSubtract(remainingAltStock, allocatedFromAlt));
      totalReallocatedQty = safeAdd(totalReallocatedQty, allocatedFromAlt);

      const isFullyCoveredByAltBatch = neededQty > 0 && allocatedFromAlt >= neededQty;
      const isPartiallyCoveredByAltBatch = allocatedFromAlt > 0 && allocatedFromAlt < neededQty;

      // An order only gets the early alternative batch availability date if 100% of its affected requirement is covered!
      const effectiveReadyDate = isFullyCoveredByAltBatch
        ? input.eligibleAlternativeBatch.availabilityDate
        : input.affectedBatchRevisedDate;

      const duration = Math.max(
        1,
        diffDaysIso(order.originalCompletionDate, order.originalProductionStartDate)
      );
      const completionDate = addDaysIso(effectiveReadyDate, duration);
      if (completionDate > latestCompletionDateB) {
        latestCompletionDateB = completionDate;
      }

      const lateDays = Math.max(
        0,
        diffDaysIso(completionDate, order.customerDeliveryDeadline)
      );
      const dailyPenalty =
        order.lateDays > 0
          ? order.financialImpact.lateDeliveryPenalty / order.lateDays
          : 25000;
      const orderPenalty = safeMultiply(lateDays, dailyPenalty);
      totalPenaltiesB = safeAdd(totalPenaltiesB, orderPenalty);

      if (isFullyCoveredByAltBatch && lateDays === 0) {
        fullyProtectedOrdersCount += 1;
      } else if (isPartiallyCoveredByAltBatch || (isFullyCoveredByAltBatch && lateDays > 0)) {
        partiallyProtectedOrdersCount += 1;
      } else {
        unprotectedOrdersCount += 1;
      }
    }

    const totalNeededAcrossOrders = sortedOrders.reduce(
      (sum, o) => safeAdd(sum, Math.max(0, Number(o.allocatedFromAffectedBatch) || 0)),
      0
    );
    const effectiveTotalNeeded =
      totalNeededAcrossOrders > 0 ? totalNeededAcrossOrders : input.totalAllocatedOnAffectedBatch;
    const remainingShortageQuantity = Math.max(
      0,
      safeSubtract(effectiveTotalNeeded, totalReallocatedQty)
    );
    const coverageRatioB =
      effectiveTotalNeeded > 0 ? totalReallocatedQty / effectiveTotalNeeded : 0;

    const batchBUnitDiff = safeSubtract(
      input.eligibleAlternativeBatch.unitCost,
      input.affectedBatchUnitCost
    );
    const stratBProcurementDiff = Math.max(0, safeMultiply(totalReallocatedQty, batchBUnitDiff));
    const stratBAdditionalMaterialCost = safeMultiply(
      totalReallocatedQty,
      input.eligibleAlternativeBatch.unitCost
    );

    const revisedProfitB = safeSubtract(
      safeSubtract(totalOriginalProfitWithoutPenalties, stratBProcurementDiff),
      totalPenaltiesB
    );
    const profitMarginPctB =
      totalRevenue > 0 ? Number(((revisedProfitB / totalRevenue) * 100).toFixed(2)) : 0;

    const deliveryStatusB: 'On Time' | 'Minor Delay' | 'Late Penalty' =
      fullyProtectedOrdersCount === totalOrdersCount && totalOrdersCount > 0
        ? 'On Time'
        : totalPenaltiesB > 0
          ? 'Late Penalty'
          : 'Minor Delay';

    const feasibilityStatusB: 'Feasible' | 'Partially Feasible' | 'Infeasible' =
      remainingShortageQuantity === 0 && fullyProtectedOrdersCount === totalOrdersCount
        ? 'Feasible'
        : totalReallocatedQty > 0
          ? 'Partially Feasible'
          : 'Infeasible';

    scenarioB = {
      disruptionId: input.disruptionId,
      strategyCode: 'B',
      strategyName: `Reallocate Available Material from Eligible Batch (${input.eligibleAlternativeBatch.batchReference})`,
      description: `Reallocate ${totalReallocatedQty.toLocaleString('en-IN')} available approved units from in-house batch ${input.eligibleAlternativeBatch.batchReference} (${Math.round(coverageRatioB * 100)}% requirement coverage; ${fullyProtectedOrdersCount} full, ${partiallyProtectedOrdersCount} partial, ${remainingShortageQuantity.toLocaleString('en-IN')} remaining shortage).`,
      additionalMaterialCost: stratBAdditionalMaterialCost,
      procurementCostDifference: stratBProcurementDiff,
      revisedMaterialAvailabilityDate: input.eligibleAlternativeBatch.availabilityDate,
      revisedCompletionDate: latestCompletionDateB,
      deliveryStatus: deliveryStatusB,
      revisedProfit: revisedProfitB,
      profitMarginPct: profitMarginPctB,
      peakCashRequirement: safeAdd(input.baselinePeakFunding, stratBProcurementDiff),
      ordersProtectedCount: fullyProtectedOrdersCount,
      fullyProtectedOrdersCount,
      partiallyProtectedOrdersCount,
      unprotectedOrdersCount,
      remainingShortageQuantity,
      feasibilityStatus: feasibilityStatusB,
      infeasibilityReason:
        remainingShortageQuantity > 0
          ? `Alternative batch ${input.eligibleAlternativeBatch.batchReference} covers ${totalReallocatedQty.toLocaleString('en-IN')} of ${effectiveTotalNeeded.toLocaleString('en-IN')} required units (${remainingShortageQuantity.toLocaleString('en-IN')} unit shortfall remains).`
          : null,
      isSelected: false,
      managementNotes: '',
    };
  }

  // ==========================================================================
  // Strategy C: Expedite procurement with a calculated cost premium
  // ==========================================================================
  const expeditedDate = addDaysIso(
    input.affectedBatchRevisedDate,
    -Math.abs(input.expediteDaysSaved)
  );
  const baseBatchValue = safeMultiply(
    input.totalAllocatedOnAffectedBatch,
    input.affectedBatchUnitCost
  );
  const stratCProcurementDiff = safeMultiply(baseBatchValue, input.expeditePremiumPct / 100);
  const outcomeC = computeFullCoverageOutcomes(expeditedDate, stratCProcurementDiff, 0);

  const scenarioC: RecoveryScenarioEvaluation = {
    disruptionId: input.disruptionId,
    strategyCode: 'C',
    strategyName: `Expedite Procurement with Air/Express Freight (+${input.expeditePremiumPct}% Premium)`,
    description: `Pay a ${input.expeditePremiumPct}% air-freight & overtime weaving premium on the delayed batch to recover ${input.expediteDaysSaved} calendar days on material arrival.`,
    additionalMaterialCost: stratCProcurementDiff,
    procurementCostDifference: stratCProcurementDiff,
    revisedMaterialAvailabilityDate: expeditedDate,
    revisedCompletionDate: outcomeC.latestCompletionDate,
    deliveryStatus: outcomeC.deliveryStatus,
    revisedProfit: outcomeC.revisedProfit,
    profitMarginPct: outcomeC.profitMarginPct,
    peakCashRequirement: safeAdd(input.baselinePeakFunding, stratCProcurementDiff),
    ordersProtectedCount: outcomeC.fullyProtectedCount,
    fullyProtectedOrdersCount: outcomeC.fullyProtectedCount,
    partiallyProtectedOrdersCount: 0,
    unprotectedOrdersCount: Math.max(0, totalOrdersCount - outcomeC.fullyProtectedCount),
    remainingShortageQuantity: 0,
    feasibilityStatus:
      outcomeC.fullyProtectedCount === totalOrdersCount ? 'Feasible' : 'Partially Feasible',
    infeasibilityReason: null,
    isSelected: false,
    managementNotes: '',
  };

  // ==========================================================================
  // Strategy D: Negotiate an adjusted customer delivery deadline
  // ==========================================================================
  const negotiationGoodwillCost = safeMultiply(totalRevenue, 0.015);
  const outcomeD = computeFullCoverageOutcomes(
    input.affectedBatchRevisedDate,
    negotiationGoodwillCost,
    input.negotiatedExtensionDays
  );

  const scenarioD: RecoveryScenarioEvaluation = {
    disruptionId: input.disruptionId,
    strategyCode: 'D',
    strategyName: `Negotiate Adjusted Customer Delivery Deadline (+${input.negotiatedExtensionDays} Days)`,
    description: `Keep current supplier batch schedule and negotiate a ${input.negotiatedExtensionDays}-day delivery window extension with affected customers using a 1.5% commercial rebate to waive SLA penalties.`,
    additionalMaterialCost: 0,
    procurementCostDifference: negotiationGoodwillCost,
    revisedMaterialAvailabilityDate: input.affectedBatchRevisedDate,
    revisedCompletionDate: outcomeD.latestCompletionDate,
    deliveryStatus: outcomeD.deliveryStatus,
    revisedProfit: outcomeD.revisedProfit,
    profitMarginPct: outcomeD.profitMarginPct,
    peakCashRequirement: safeAdd(input.baselinePeakFunding, negotiationGoodwillCost),
    ordersProtectedCount: outcomeD.fullyProtectedCount,
    fullyProtectedOrdersCount: outcomeD.fullyProtectedCount,
    partiallyProtectedOrdersCount: 0,
    unprotectedOrdersCount: Math.max(0, totalOrdersCount - outcomeD.fullyProtectedCount),
    remainingShortageQuantity: 0,
    feasibilityStatus:
      outcomeD.fullyProtectedCount === totalOrdersCount ? 'Feasible' : 'Partially Feasible',
    infeasibilityReason: null,
    isSelected: false,
    managementNotes: '',
  };

  return [scenarioA, scenarioB, scenarioC, scenarioD];
}
