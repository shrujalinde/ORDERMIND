import {
  addDaysIso,
  calculateOrderFinancials,
  diffDaysIso,
  safeAdd,
  safeSubtract,
} from './financialEngine.ts';
import type { OrderFinancialSummary } from '../../types/index.ts';

/**
 * BUSINESS RULE:
 * Available batch quantity =
 *   Received quantity - Rejected quantity - Active reserved quantity - Consumed quantity.
 * Never allow negative available quantity.
 */
export function calculateBatchAvailableQuantity(batch: {
  quantityReceived: number | string;
  quantityRejected: number | string;
  reservedQuantity: number | string;
  consumedQuantity: number | string;
  qualityInspectionStatus?: string;
  batchStatus?: string;
}): number {
  if (
    batch.qualityInspectionStatus &&
    batch.qualityInspectionStatus !== 'Approved' &&
    batch.qualityInspectionStatus !== 'Partially approved'
  ) {
    return 0;
  }
  if (batch.batchStatus === 'Closed') {
    return 0;
  }

  const received = Number(batch.quantityReceived) || 0;
  const rejected = Number(batch.quantityRejected) || 0;
  const reserved = Number(batch.reservedQuantity) || 0;
  const consumed = Number(batch.consumedQuantity) || 0;

  const net = safeSubtract(safeSubtract(safeSubtract(received, rejected), reserved), consumed);
  return Math.max(0, net);
}

export interface InventoryReconciliationDiscrepancy {
  entityType: 'Batch' | 'Requirement' | 'Material';
  entityId: string;
  entityReference: string;
  cachedReservedOrAllocated: number;
  expectedReservedOrAllocated: number;
  difference: number;
  message: string;
}

export interface InventoryReconciliationBatchSummary {
  batchId: string;
  batchReference: string;
  materialId?: string;
  cachedReserved: number;
  actualReservedFromAllocations: number;
  authoritativeAvailable: number;
}

export interface InventoryReconciliationMaterialSummary {
  materialId: string;
  materialCode: string;
  cachedAvailable: number;
  cachedReserved: number;
  authoritativeAvailable: number;
  authoritativeReserved: number;
}

export interface InventoryReconciliationReport {
  isConsistent: boolean;
  checkedBatchesCount: number;
  checkedRequirementsCount: number;
  checkedMaterialsCount: number;
  discrepanciesCount: number;
  discrepancies: InventoryReconciliationDiscrepancy[];
  batchSummaries: InventoryReconciliationBatchSummary[];
  materialSummaries: InventoryReconciliationMaterialSummary[];
}

/**
 * Reconciles cached batch reserved quantities, order requirement allocated quantities,
 * and material aggregate stock levels against active batch_allocations records.
 */
export function reconcileWorkspaceInventory(input: {
  batches: Array<{
    id: string;
    batchReference: string;
    materialId?: string;
    quantityReceived: number | string;
    quantityRejected: number | string;
    reservedQuantity: number | string;
    consumedQuantity: number | string;
    qualityInspectionStatus?: string;
    batchStatus?: string;
  }>;
  requirements?: Array<{
    id: string;
    orderId: string;
    materialId: string;
    requiredQuantity: number | string;
    allocatedQuantity: number | string;
  }>;
  materials?: Array<{
    id: string;
    code?: string;
    name?: string;
    currentAvailableQuantity: number | string;
    reservedQuantity: number | string;
  }>;
  allocations: Array<{
    id: string;
    batchId: string;
    orderRequirementId?: string;
    materialId?: string;
    allocatedQuantity: number | string;
    allocationStatus: string;
  }>;
}): InventoryReconciliationReport {
  const discrepancies: InventoryReconciliationDiscrepancy[] = [];
  const batchSummaries: InventoryReconciliationBatchSummary[] = [];
  const materialSummaries: InventoryReconciliationMaterialSummary[] = [];

  const activeAllocations = input.allocations.filter((a) => a.allocationStatus === 'Reserved');

  for (const batch of input.batches) {
    const cachedReserved = Number(batch.reservedQuantity) || 0;
    const actualReservedFromAllocations = activeAllocations
      .filter((a) => a.batchId === batch.id)
      .reduce((sum, a) => safeAdd(sum, Number(a.allocatedQuantity) || 0), 0);

    const authoritativeAvailable = calculateBatchAvailableQuantity({
      quantityReceived: batch.quantityReceived,
      quantityRejected: batch.quantityRejected,
      reservedQuantity: actualReservedFromAllocations,
      consumedQuantity: batch.consumedQuantity,
      qualityInspectionStatus: batch.qualityInspectionStatus,
      batchStatus: batch.batchStatus,
    });

    batchSummaries.push({
      batchId: batch.id,
      batchReference: batch.batchReference,
      materialId: batch.materialId,
      cachedReserved,
      actualReservedFromAllocations,
      authoritativeAvailable,
    });

    if (cachedReserved !== actualReservedFromAllocations) {
      discrepancies.push({
        entityType: 'Batch',
        entityId: batch.id,
        entityReference: batch.batchReference,
        cachedReservedOrAllocated: cachedReserved,
        expectedReservedOrAllocated: actualReservedFromAllocations,
        difference: safeSubtract(cachedReserved, actualReservedFromAllocations),
        message: `Batch ${batch.batchReference} cached reservedQuantity (${cachedReserved}) differs from sum of active Reserved allocations (${actualReservedFromAllocations}).`,
      });
    }
  }

  const reqList = input.requirements || [];
  for (const req of reqList) {
    const cachedAllocated = Number(req.allocatedQuantity) || 0;
    const actualAllocatedFromAllocations = activeAllocations
      .filter((a) => a.orderRequirementId === req.id)
      .reduce((sum, a) => safeAdd(sum, Number(a.allocatedQuantity) || 0), 0);

    if (cachedAllocated !== actualAllocatedFromAllocations) {
      discrepancies.push({
        entityType: 'Requirement',
        entityId: req.id,
        entityReference: req.id,
        cachedReservedOrAllocated: cachedAllocated,
        expectedReservedOrAllocated: actualAllocatedFromAllocations,
        difference: safeSubtract(cachedAllocated, actualAllocatedFromAllocations),
        message: `Order requirement ${req.id} cached allocatedQuantity (${cachedAllocated}) differs from sum of active Reserved allocations (${actualAllocatedFromAllocations}).`,
      });
    }
  }

  const matList = input.materials || [];
  for (const mat of matList) {
    const matBatchSummaries = batchSummaries.filter((b) => b.materialId === mat.id);
    if (matBatchSummaries.length === 0) {
      continue;
    }
    const authoritativeAvailable = matBatchSummaries.reduce(
      (sum, b) => safeAdd(sum, b.authoritativeAvailable),
      0
    );
    const authoritativeReserved = matBatchSummaries.reduce(
      (sum, b) => safeAdd(sum, b.actualReservedFromAllocations),
      0
    );
    const cachedAvailable = Number(mat.currentAvailableQuantity) || 0;
    const cachedReserved = Number(mat.reservedQuantity) || 0;

    materialSummaries.push({
      materialId: mat.id,
      materialCode: mat.code || mat.name || mat.id,
      cachedAvailable,
      cachedReserved,
      authoritativeAvailable,
      authoritativeReserved,
    });

    if (cachedReserved !== authoritativeReserved || cachedAvailable !== authoritativeAvailable) {
      discrepancies.push({
        entityType: 'Material',
        entityId: mat.id,
        entityReference: mat.code || mat.name || mat.id,
        cachedReservedOrAllocated: cachedReserved,
        expectedReservedOrAllocated: authoritativeReserved,
        difference: safeSubtract(cachedReserved, authoritativeReserved),
        message: `Material ${mat.code || mat.id} cached stock (Avail: ${cachedAvailable}, Res: ${cachedReserved}) differs from authoritative batch totals (Avail: ${authoritativeAvailable}, Res: ${authoritativeReserved}).`,
      });
    }
  }

  return {
    isConsistent: discrepancies.length === 0,
    checkedBatchesCount: input.batches.length,
    checkedRequirementsCount: reqList.length,
    checkedMaterialsCount: matList.length,
    discrepanciesCount: discrepancies.length,
    discrepancies,
    batchSummaries,
    materialSummaries,
  };
}

export interface AllocationValidationContext {
  orderStatus: string;
  requirementMaterialId: string;
  requiredQuantity: number;
  alreadyAllocatedQuantity: number;
  batchMaterialId: string;
  batchQualityStatus: string;
  batchStatus: string;
  batchQuantityReceived: number;
  batchQuantityRejected: number;
  batchReservedQuantity: number;
  batchConsumedQuantity: number;
  quantityToAllocate: number;
}

export interface AllocationValidationResult {
  valid: boolean;
  error?: string;
  batchAvailableBefore: number;
  batchAvailableAfter: number;
  requirementRemainingBefore: number;
  requirementRemainingAfter: number;
}

/**
 * Validates all business rules for Material Distribution & Allocation:
 * 1. Positive allocation quantity
 * 2. Order cannot be Cancelled or Delivered
 * 3. Material compatibility (batch.materialId === requirement.materialId)
 * 4. Batch quality status must be Approved or Partially approved (never Rejected or Pending inspection)
 * 5. Batch availability check (no negative available quantity)
 * 6. Requirement remaining quantity check (never allow over-allocation)
 */
export function validateAllocationRequest(
  ctx: AllocationValidationContext
): AllocationValidationResult {
  const batchAvailableBefore = calculateBatchAvailableQuantity({
    quantityReceived: ctx.batchQuantityReceived,
    quantityRejected: ctx.batchQuantityRejected,
    reservedQuantity: ctx.batchReservedQuantity,
    consumedQuantity: ctx.batchConsumedQuantity,
    qualityInspectionStatus: ctx.batchQualityStatus,
    batchStatus: ctx.batchStatus,
  });

  const requirementRemainingBefore = Math.max(
    0,
    safeSubtract(ctx.requiredQuantity, ctx.alreadyAllocatedQuantity)
  );

  if (ctx.quantityToAllocate <= 0 || Number.isNaN(ctx.quantityToAllocate)) {
    return {
      valid: false,
      error: 'Allocation quantity must be greater than zero.',
      batchAvailableBefore,
      batchAvailableAfter: batchAvailableBefore,
      requirementRemainingBefore,
      requirementRemainingAfter: requirementRemainingBefore,
    };
  }

  if (ctx.orderStatus === 'Cancelled' || ctx.orderStatus === 'Delivered') {
    return {
      valid: false,
      error: `Cannot allocate materials to an order with status "${ctx.orderStatus}".`,
      batchAvailableBefore,
      batchAvailableAfter: batchAvailableBefore,
      requirementRemainingBefore,
      requirementRemainingAfter: requirementRemainingBefore,
    };
  }

  if (ctx.requirementMaterialId !== ctx.batchMaterialId) {
    return {
      valid: false,
      error: 'Material mismatch: Selected supplier batch does not match the required material.',
      batchAvailableBefore,
      batchAvailableAfter: batchAvailableBefore,
      requirementRemainingBefore,
      requirementRemainingAfter: requirementRemainingBefore,
    };
  }

  if (
    ctx.batchQualityStatus !== 'Approved' &&
    ctx.batchQualityStatus !== 'Partially approved'
  ) {
    return {
      valid: false,
      error: `Batch cannot be allocated because quality inspection status is "${ctx.batchQualityStatus}". Only approved material quantities may be allocated.`,
      batchAvailableBefore: 0,
      batchAvailableAfter: 0,
      requirementRemainingBefore,
      requirementRemainingAfter: requirementRemainingBefore,
    };
  }

  if (ctx.batchStatus === 'Closed') {
    return {
      valid: false,
      error: 'Batch is closed and unavailable for allocation.',
      batchAvailableBefore: 0,
      batchAvailableAfter: 0,
      requirementRemainingBefore,
      requirementRemainingAfter: requirementRemainingBefore,
    };
  }

  if (ctx.quantityToAllocate > requirementRemainingBefore) {
    return {
      valid: false,
      error: `Over-allocation prevented: Requested ${ctx.quantityToAllocate} exceeds remaining order requirement of ${requirementRemainingBefore}.`,
      batchAvailableBefore,
      batchAvailableAfter: batchAvailableBefore,
      requirementRemainingBefore,
      requirementRemainingAfter: requirementRemainingBefore,
    };
  }

  if (ctx.quantityToAllocate > batchAvailableBefore) {
    return {
      valid: false,
      error: `Insufficient batch stock: Requested ${ctx.quantityToAllocate} exceeds available batch quantity of ${batchAvailableBefore}.`,
      batchAvailableBefore,
      batchAvailableAfter: batchAvailableBefore,
      requirementRemainingBefore,
      requirementRemainingAfter: requirementRemainingBefore,
    };
  }

  return {
    valid: true,
    batchAvailableBefore,
    batchAvailableAfter: safeSubtract(batchAvailableBefore, ctx.quantityToAllocate),
    requirementRemainingBefore,
    requirementRemainingAfter: safeSubtract(requirementRemainingBefore, ctx.quantityToAllocate),
  };
}

export interface ImpactPropagationInput {
  disruption: {
    id: string;
    title: string;
    disruptionType: string;
    batchId: string;
    delayDays: number;
    shortageQuantity: number;
    rejectedQuantity: number;
    priceIncreasePct: number;
  };
  batches: Array<{
    id: string;
    batchReference: string;
    supplierId: string;
    supplierName: string;
    materialId: string;
    materialName: string;
    unitOfMeasurement: string;
    quantityReceived: number;
    quantityRejected: number;
    reservedQuantity: number;
    consumedQuantity: number;
    unitPurchaseCost: number;
    expectedAvailabilityDate: string;
    actualAvailabilityDate: string;
    qualityInspectionStatus: string;
    batchStatus: string;
  }>;
  allocations: Array<{
    id: string;
    orderId: string;
    orderRequirementId: string;
    batchId: string;
    materialId: string;
    allocatedQuantity: number;
    unitCostSnapshot: number;
    allocationStatus: string;
  }>;
  requirements: Array<{
    id: string;
    orderId: string;
    materialId: string;
    materialName: string;
    unitOfMeasurement: string;
    standardUnitCost: number;
    requiredQuantity: number;
    allocatedQuantity: number;
  }>;
  orders: Array<{
    id: string;
    orderReference: string;
    customerName: string;
    productName: string;
    orderedQuantity: number;
    sellingPricePerUnit: number;
    orderDate: string;
    customerDeliveryDeadline: string;
    productionDurationDays: number;
    priority: string;
    orderStatus: string;
    labourCost: number;
    overheadCost: number;
    shippingCost: number;
    lateDeliveryPenaltyPerDay: number;
    additionalDisruptionCost: number;
  }>;
}

export interface AffectedOrderImpact {
  orderId: string;
  orderReference: string;
  customerName: string;
  productName: string;
  priority: string;
  orderedQuantity: number;
  affectedAllocationIds: string[];
  affectedRequirementIds: string[];
  allocatedFromAffectedBatch: number;
  materialShortfallQuantity: number;
  alternativeMaterialAvailableQty: number;
  originalMaterialReadyDate: string;
  revisedMaterialReadyDate: string;
  originalProductionStartDate: string;
  revisedProductionStartDate: string;
  originalCompletionDate: string;
  revisedCompletionDate: string;
  customerDeliveryDeadline: string;
  delayDays: number;
  lateDays: number;
  isDeliveryAtRisk: boolean;
  isReadyForProduction: boolean;
  financialImpact: OrderFinancialSummary;
}

export interface DependencyGraphNode {
  id: string;
  type:
    | 'supplier'
    | 'batch'
    | 'material'
    | 'allocation'
    | 'requirement'
    | 'order'
    | 'commitment'
    | 'financial';
  label: string;
  sublabel: string;
  status: 'critical' | 'warning' | 'nominal';
  metrics?: string;
}

export interface DependencyGraphEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  animated?: boolean;
  status: 'critical' | 'warning' | 'nominal';
}

export interface ImpactPropagationResult {
  disruptionId: string;
  disruptionTitle: string;
  disruptionType: string;
  schedulingModelNote: string;
  affectedBatchReference: string;
  affectedSupplierName: string;
  affectedMaterialName: string;
  alternativeBatchAvailableQty: number;
  directlyAffectedOrdersCount: number;
  indirectlyAffectedOrdersCount: number;
  totalMaterialShortage: number;
  maxDeliveryDelayDays: number;
  affectedOrders: AffectedOrderImpact[];
  totalRevenueExposed: number;
  totalOriginalProfit: number;
  totalRevisedProfit: number;
  totalProfitReduction: number;
  totalLatePenalties: number;
  graphNodes: DependencyGraphNode[];
  graphEdges: DependencyGraphEdge[];
}

/**
 * ORDERMIND Deterministic Dependency Propagation Engine.
 *
 * Traverses:
 * Supplier -> Supplier Batch -> Material -> Batch Allocation ->
 * Order Material Requirement -> Customer Order -> Delivery Commitment -> Financial Outcome
 *
 * Scheduling model (Simplified Scheduling):
 * Production start = Latest availability date among all required materials.
 * Projected completion = Production start + configured production duration.
 */
export function propagateDisruptionImpact(
  input: ImpactPropagationInput
): ImpactPropagationResult {
  const affectedBatch = input.batches.find((b) => b.id === input.disruption.batchId);
  if (!affectedBatch) {
    throw new Error(`Affected supplier batch ${input.disruption.batchId} not found.`);
  }

  // Step 1 & 2: Identify the affected supplier batch & all active allocations linked to it
  const activeAllocationsOnBatch = input.allocations.filter(
    (a) => a.batchId === affectedBatch.id && a.allocationStatus === 'Reserved'
  );

  // Step 3 & 4: Identify all affected order requirements and customer orders via graph traversal (deduplicated by orderId)
  const affectedOrderIdSet = new Set(activeAllocationsOnBatch.map((a) => a.orderId));

  // Step 5: Calculate alternative material availability from other approved batches of the same material
  const alternativeBatches = input.batches.filter(
    (b) =>
      b.materialId === affectedBatch.materialId &&
      b.id !== affectedBatch.id &&
      (b.qualityInspectionStatus === 'Approved' ||
        b.qualityInspectionStatus === 'Partially approved')
  );
  const alternativeBatchAvailableQty = alternativeBatches.reduce(
    (sum, b) => sum + calculateBatchAvailableQuantity(b),
    0
  );

  // Determine effective batch availability date & shortfall after disruption
  const effectiveDelayDays =
    input.disruption.delayDays > 0
      ? input.disruption.delayDays
      : Math.max(
          0,
          diffDaysIso(affectedBatch.actualAvailabilityDate, affectedBatch.expectedAvailabilityDate)
        );

  const revisedBatchAvailabilityDate = addDaysIso(
    affectedBatch.expectedAvailabilityDate,
    effectiveDelayDays
  );

  // If quality rejection or shortage occurs on the batch, compute usable quantity remaining
  const extraRejection =
    input.disruption.disruptionType === 'Quality rejection'
      ? input.disruption.rejectedQuantity
      : input.disruption.disruptionType === 'Material shortage'
        ? input.disruption.shortageQuantity
        : input.disruption.disruptionType === 'Batch unavailability'
          ? affectedBatch.quantityReceived
          : 0;

  const totalUsableInAffectedBatch = Math.max(
    0,
    affectedBatch.quantityReceived - affectedBatch.quantityRejected - extraRejection
  );
  const totalReservedOnAffectedBatch = activeAllocationsOnBatch.reduce(
    (s, a) => s + a.allocatedQuantity,
    0
  );
  const batchWideShortfall = Math.max(
    0,
    safeSubtract(totalReservedOnAffectedBatch, totalUsableInAffectedBatch)
  );

  const affectedOrders: AffectedOrderImpact[] = [];
  const processedOrderIds = new Set<string>();
  const graphNodes: DependencyGraphNode[] = [];
  const graphEdges: DependencyGraphEdge[] = [];

  // Root nodes: Supplier -> Batch -> Material
  const supplierNodeId = `supplier-${affectedBatch.supplierId}`;
  const batchNodeId = `batch-${affectedBatch.id}`;
  const materialNodeId = `material-${affectedBatch.materialId}`;

  graphNodes.push({
    id: supplierNodeId,
    type: 'supplier',
    label: affectedBatch.supplierName,
    sublabel: 'Supplier',
    status: 'critical',
    metrics: `${effectiveDelayDays}d delay`,
  });

  graphNodes.push({
    id: batchNodeId,
    type: 'batch',
    label: affectedBatch.batchReference,
    sublabel: `Supplier Batch (${affectedBatch.quantityReceived} ${affectedBatch.unitOfMeasurement})`,
    status: 'critical',
    metrics: `Ready: ${revisedBatchAvailabilityDate}`,
  });

  graphNodes.push({
    id: materialNodeId,
    type: 'material',
    label: affectedBatch.materialName,
    sublabel: 'Material',
    status: batchWideShortfall > 0 ? 'critical' : 'warning',
    metrics: `Alt Avail: ${alternativeBatchAvailableQty} ${affectedBatch.unitOfMeasurement}`,
  });

  graphEdges.push({
    id: `e-${supplierNodeId}-${batchNodeId}`,
    source: supplierNodeId,
    target: batchNodeId,
    label: 'Supplies',
    animated: true,
    status: 'critical',
  });

  graphEdges.push({
    id: `e-${batchNodeId}-${materialNodeId}`,
    source: batchNodeId,
    target: materialNodeId,
    label: input.disruption.disruptionType,
    animated: true,
    status: 'critical',
  });

  for (const order of input.orders) {
    if (!affectedOrderIdSet.has(order.id) || processedOrderIds.has(order.id)) continue;
    processedOrderIds.add(order.id);

    const orderReqs = input.requirements.filter((r) => r.orderId === order.id);
    const orderAllocs = input.allocations.filter(
      (a) => a.orderId === order.id && a.allocationStatus === 'Reserved'
    );

    // Step 6: Recalculate production start date (latest availability date among ALL required materials)
    let originalLatestReadyDate = order.orderDate;
    let revisedLatestReadyDate = order.orderDate;
    let allMaterialsSufficient = orderReqs.length > 0;

    for (const req of orderReqs) {
      const reqAllocs = orderAllocs.filter((a) => a.orderRequirementId === req.id);
      const sumApprovedAllocated = reqAllocs.reduce((sum, alloc) => {
        const b = input.batches.find((batch) => batch.id === alloc.batchId);
        if (
          !b ||
          (b.qualityInspectionStatus !== 'Approved' &&
            b.qualityInspectionStatus !== 'Partially approved')
        ) {
          return sum;
        }
        return safeAdd(sum, alloc.allocatedQuantity);
      }, 0);

      if (req.allocatedQuantity < req.requiredQuantity || sumApprovedAllocated < req.requiredQuantity) {
        allMaterialsSufficient = false;
      }

      for (const alloc of reqAllocs) {
        const b = input.batches.find((batch) => batch.id === alloc.batchId);
        if (!b) continue;
        if (b.expectedAvailabilityDate > originalLatestReadyDate) {
          originalLatestReadyDate = b.expectedAvailabilityDate;
        }
        const candidateRevisedDate =
          b.id === affectedBatch.id ? revisedBatchAvailabilityDate : b.actualAvailabilityDate;
        if (candidateRevisedDate > revisedLatestReadyDate) {
          revisedLatestReadyDate = candidateRevisedDate;
        }
      }
    }

    const allocatedFromAffected = orderAllocs
      .filter((a) => a.batchId === affectedBatch.id)
      .reduce((s, a) => s + a.allocatedQuantity, 0);

    // Proportional shortfall if the batch had a quality rejection or shortage
    const shareOfBatch =
      totalReservedOnAffectedBatch > 0
        ? allocatedFromAffected / totalReservedOnAffectedBatch
        : 0;
    const orderShortfall = Number((batchWideShortfall * shareOfBatch).toFixed(2));
    if (orderShortfall > 0) {
      allMaterialsSufficient = false;
    }

    // Step 7: Recalculate projected completion date
    const originalProductionStartDate = originalLatestReadyDate;
    const revisedProductionStartDate = revisedLatestReadyDate;
    const originalCompletionDate = addDaysIso(
      originalProductionStartDate,
      order.productionDurationDays
    );
    const revisedCompletionDate = addDaysIso(
      revisedProductionStartDate,
      order.productionDurationDays
    );

    // Step 8: Compare against customer delivery deadlines
    const lateDays = Math.max(
      0,
      diffDaysIso(revisedCompletionDate, order.customerDeliveryDeadline)
    );
    const delayDays = Math.max(0, diffDaysIso(revisedCompletionDate, originalCompletionDate));
    const isDeliveryAtRisk = lateDays > 0 || orderShortfall > 0;

    // Step 9 & 10: Calculate additional costs and revised order profitability
    const financialImpact = calculateOrderFinancials({
      orderId: order.id,
      orderReference: order.orderReference,
      productName: order.productName,
      customerName: order.customerName,
      orderedQuantity: order.orderedQuantity,
      sellingPricePerUnit: order.sellingPricePerUnit,
      labourCost: order.labourCost,
      overheadCost: order.overheadCost,
      shippingCost: order.shippingCost,
      lateDeliveryPenaltyPerDay: order.lateDeliveryPenaltyPerDay,
      additionalDisruptionCost: order.additionalDisruptionCost,
      customerDeliveryDeadline: order.customerDeliveryDeadline,
      projectedCompletionDate: revisedCompletionDate,
      allocations: orderAllocs.map((a) => {
        const req = orderReqs.find((r) => r.id === a.orderRequirementId);
        return {
          allocatedQuantity: a.allocatedQuantity,
          actualUnitCost: a.unitCostSnapshot,
          standardUnitCost: req ? req.standardUnitCost : a.unitCostSnapshot,
          priceIncreasePct:
            a.batchId === affectedBatch.id ? input.disruption.priceIncreasePct : 0,
        };
      }),
      requirements: orderReqs.map((r) => ({
        requiredQuantity: r.requiredQuantity,
        allocatedQuantity: r.allocatedQuantity,
        standardUnitCost: r.standardUnitCost,
      })),
    });

    const orderAffectedAllocs = orderAllocs.filter((a) => a.batchId === affectedBatch.id);

    affectedOrders.push({
      orderId: order.id,
      orderReference: order.orderReference,
      customerName: order.customerName,
      productName: order.productName,
      priority: order.priority,
      orderedQuantity: order.orderedQuantity,
      affectedAllocationIds: orderAffectedAllocs.map((a) => a.id),
      affectedRequirementIds: Array.from(
        new Set(orderAffectedAllocs.map((a) => a.orderRequirementId))
      ),
      allocatedFromAffectedBatch: allocatedFromAffected,
      materialShortfallQuantity: orderShortfall,
      alternativeMaterialAvailableQty: alternativeBatchAvailableQty,
      originalMaterialReadyDate: originalLatestReadyDate,
      revisedMaterialReadyDate: revisedLatestReadyDate,
      originalProductionStartDate,
      revisedProductionStartDate,
      originalCompletionDate,
      revisedCompletionDate,
      customerDeliveryDeadline: order.customerDeliveryDeadline,
      delayDays,
      lateDays,
      isDeliveryAtRisk,
      isReadyForProduction: allMaterialsSufficient && effectiveDelayDays === 0,
      financialImpact,
    });

    // Add dependency graph chain for this order
    for (const alloc of orderAffectedAllocs) {
      const allocNodeId = `alloc-${alloc.id}`;
      const reqNodeId = `req-${alloc.orderRequirementId}`;
      const reqObj = orderReqs.find((r) => r.id === alloc.orderRequirementId);

      graphNodes.push({
        id: allocNodeId,
        type: 'allocation',
        label: `Allocation: ${alloc.allocatedQuantity} ${affectedBatch.unitOfMeasurement}`,
        sublabel: `Unit Cost: INR ${alloc.unitCostSnapshot}`,
        status: isDeliveryAtRisk ? 'critical' : 'warning',
      });

      graphEdges.push({
        id: `e-${materialNodeId}-${allocNodeId}`,
        source: materialNodeId,
        target: allocNodeId,
        label: 'Allocated',
        animated: true,
        status: isDeliveryAtRisk ? 'critical' : 'warning',
      });

      if (!graphNodes.some((n) => n.id === reqNodeId)) {
        graphNodes.push({
          id: reqNodeId,
          type: 'requirement',
          label: `${reqObj?.materialName || 'Material'} Req`,
          sublabel: `Required: ${reqObj?.requiredQuantity || alloc.allocatedQuantity} ${affectedBatch.unitOfMeasurement}`,
          status: isDeliveryAtRisk ? 'critical' : 'warning',
        });
      }

      if (!graphEdges.some((e) => e.id === `e-${allocNodeId}-${reqNodeId}`)) {
        graphEdges.push({
          id: `e-${allocNodeId}-${reqNodeId}`,
          source: allocNodeId,
          target: reqNodeId,
          status: isDeliveryAtRisk ? 'critical' : 'warning',
        });
      }

      const orderNodeId = `order-${order.id}`;
      if (!graphNodes.some((n) => n.id === orderNodeId)) {
        graphNodes.push({
          id: orderNodeId,
          type: 'order',
          label: `${order.orderReference} (${order.productName})`,
          sublabel: `${order.customerName} · Qty: ${order.orderedQuantity.toLocaleString('en-IN')}`,
          status: isDeliveryAtRisk ? 'critical' : 'warning',
          metrics: `Priority: ${order.priority}`,
        });
      }

      if (!graphEdges.some((e) => e.id === `e-${reqNodeId}-${orderNodeId}`)) {
        graphEdges.push({
          id: `e-${reqNodeId}-${orderNodeId}`,
          source: reqNodeId,
          target: orderNodeId,
          status: isDeliveryAtRisk ? 'critical' : 'warning',
        });
      }

      const commitNodeId = `commit-${order.id}`;
      const finNodeId = `fin-${order.id}`;

      if (!graphNodes.some((n) => n.id === commitNodeId)) {
        graphNodes.push({
          id: commitNodeId,
          type: 'commitment',
          label: lateDays > 0 ? `${lateDays} Days Late` : 'On-Time Buffer Reduced',
          sublabel: `Deadline: ${order.customerDeliveryDeadline} · Est: ${revisedCompletionDate}`,
          status: lateDays > 0 ? 'critical' : 'warning',
        });

        graphEdges.push({
          id: `e-${orderNodeId}-${commitNodeId}`,
          source: orderNodeId,
          target: commitNodeId,
          status: lateDays > 0 ? 'critical' : 'warning',
        });

        graphNodes.push({
          id: finNodeId,
          type: 'financial',
          label: `Profit: INR ${financialImpact.revisedEstimatedProfit.toLocaleString('en-IN')}`,
          sublabel: `Penalty: INR ${financialImpact.lateDeliveryPenalty.toLocaleString('en-IN')} · Margin: ${financialImpact.revisedGrossMarginPct}%`,
          status: financialImpact.profitReduction > 0 ? 'critical' : 'nominal',
        });

        graphEdges.push({
          id: `e-${commitNodeId}-${finNodeId}`,
          source: commitNodeId,
          target: finNodeId,
          status: financialImpact.profitReduction > 0 ? 'critical' : 'nominal',
        });
      }
    }
  }

  let totalRevenueExposed = 0;
  let totalOriginalProfit = 0;
  let totalRevisedProfit = 0;
  let totalProfitReduction = 0;
  let totalLatePenalties = 0;
  let maxDeliveryDelayDays = effectiveDelayDays;

  for (const ao of affectedOrders) {
    totalRevenueExposed = safeAdd(totalRevenueExposed, ao.financialImpact.revenue);
    totalOriginalProfit = safeAdd(totalOriginalProfit, ao.financialImpact.originalEstimatedProfit);
    totalRevisedProfit = safeAdd(totalRevisedProfit, ao.financialImpact.revisedEstimatedProfit);
    totalProfitReduction = safeAdd(totalProfitReduction, ao.financialImpact.profitReduction);
    totalLatePenalties = safeAdd(totalLatePenalties, ao.financialImpact.lateDeliveryPenalty);
    if (ao.delayDays > maxDeliveryDelayDays) {
      maxDeliveryDelayDays = ao.delayDays;
    }
  }

  // Indirectly affected orders: non-cancelled orders that require the affected material and have remaining unallocated demand
  const indirectOrderIds = new Set<string>();
  let unallocatedAffectedMaterialDemand = 0;
  for (const req of input.requirements) {
    const parentOrd = input.orders.find((o) => o.id === req.orderId);
    if (!parentOrd || parentOrd.orderStatus === 'Cancelled') continue;
    if (req.materialId === affectedBatch.materialId) {
      const rem = Math.max(0, safeSubtract(req.requiredQuantity, req.allocatedQuantity));
      if (rem > 0) {
        unallocatedAffectedMaterialDemand = safeAdd(unallocatedAffectedMaterialDemand, rem);
        if (!affectedOrderIdSet.has(req.orderId)) {
          indirectOrderIds.add(req.orderId);
        }
      }
    }
  }

  const indirectlyAffectedOrdersCount =
    indirectOrderIds.size > 0
      ? indirectOrderIds.size
      : affectedOrders.filter(
          (ao) =>
            input.requirements.some(
              (r) =>
                r.orderId === ao.orderId &&
                r.materialId === affectedBatch.materialId &&
                r.allocatedQuantity < r.requiredQuantity
            )
        ).length;

  const totalMaterialShortage = safeAdd(batchWideShortfall, unallocatedAffectedMaterialDemand);

  return {
    disruptionId: input.disruption.id,
    disruptionTitle: input.disruption.title,
    disruptionType: input.disruption.disruptionType,
    schedulingModelNote:
      'Simplified Scheduling Model: Production start equals the latest availability date among all required materials; projected completion equals production start plus configured production duration (not full machine-capacity optimization).',
    affectedBatchReference: affectedBatch.batchReference,
    affectedSupplierName: affectedBatch.supplierName,
    affectedMaterialName: affectedBatch.materialName,
    alternativeBatchAvailableQty,
    directlyAffectedOrdersCount: affectedOrders.length,
    indirectlyAffectedOrdersCount,
    totalMaterialShortage,
    maxDeliveryDelayDays,
    affectedOrders,
    totalRevenueExposed,
    totalOriginalProfit,
    totalRevisedProfit,
    totalProfitReduction,
    totalLatePenalties,
    graphNodes,
    graphEdges,
  };
}
