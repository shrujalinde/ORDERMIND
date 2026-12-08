import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderFinancials,
  calculateCashFlowSchedule,
  safeAdd,
  safeMultiply,
  safeSubtract,
} from '../../src/lib/utilities/financialEngine.ts';
import {
  calculateBatchAvailableQuantity,
  validateAllocationRequest,
  propagateDisruptionImpact,
} from '../../src/lib/utilities/impactEngine.ts';
import { evaluateRecoveryScenarios } from '../../src/lib/utilities/recoveryEngine.ts';
import {
  SupplierInputSchema,
  MaterialInputSchema,
  OrderInputSchema,
  AllocationInputSchema,
  GeminiDocumentExtractionSchema,
} from '../../src/lib/validation/schemas.ts';

test('Batch available quantity formula and non-negative enforcement', () => {
  const avail = calculateBatchAvailableQuantity({
    quantityReceived: 12000,
    quantityRejected: 500,
    reservedQuantity: 8000,
    consumedQuantity: 1000,
    qualityInspectionStatus: 'Approved',
    batchStatus: 'Partially allocated',
  });
  // 12000 - 500 - 8000 - 1000 = 2500
  assert.equal(avail, 2500);

  // Unapproved batch must report 0 allocatable quantity
  const pendingAvail = calculateBatchAvailableQuantity({
    quantityReceived: 5000,
    quantityRejected: 0,
    reservedQuantity: 0,
    consumedQuantity: 0,
    qualityInspectionStatus: 'Pending inspection',
    batchStatus: 'Received',
  });
  assert.equal(pendingAvail, 0);
});

test('Allocation validation prevents over-allocation, material mismatch, and unapproved batches', () => {
  // Valid allocation
  const validRes = validateAllocationRequest({
    orderStatus: 'Confirmed',
    requirementMaterialId: 'mat-fabric-01',
    requiredQuantity: 7500,
    alreadyAllocatedQuantity: 5000,
    batchMaterialId: 'mat-fabric-01',
    batchQualityStatus: 'Approved',
    batchStatus: 'Partially allocated',
    batchQuantityReceived: 12000,
    batchQuantityRejected: 0,
    batchReservedQuantity: 8000,
    batchConsumedQuantity: 0,
    quantityToAllocate: 2500,
  });
  assert.equal(validRes.valid, true);
  assert.equal(validRes.batchAvailableAfter, 1500);
  assert.equal(validRes.requirementRemainingAfter, 0);

  // Prevent over-allocation beyond order requirement
  const overReq = validateAllocationRequest({
    orderStatus: 'Confirmed',
    requirementMaterialId: 'mat-fabric-01',
    requiredQuantity: 7500,
    alreadyAllocatedQuantity: 5000,
    batchMaterialId: 'mat-fabric-01',
    batchQualityStatus: 'Approved',
    batchStatus: 'Partially allocated',
    batchQuantityReceived: 12000,
    batchQuantityRejected: 0,
    batchReservedQuantity: 8000,
    batchConsumedQuantity: 0,
    quantityToAllocate: 3000,
  });
  assert.equal(overReq.valid, false);
  assert.match(overReq.error || '', /Over-allocation prevented/);

  // Prevent over-allocation beyond batch availability
  const overBatch = validateAllocationRequest({
    orderStatus: 'Confirmed',
    requirementMaterialId: 'mat-fabric-01',
    requiredQuantity: 10000,
    alreadyAllocatedQuantity: 0,
    batchMaterialId: 'mat-fabric-01',
    batchQualityStatus: 'Approved',
    batchStatus: 'Partially allocated',
    batchQuantityReceived: 12000,
    batchQuantityRejected: 0,
    batchReservedQuantity: 10000,
    batchConsumedQuantity: 0,
    quantityToAllocate: 3500,
  });
  assert.equal(overBatch.valid, false);
  assert.match(overBatch.error || '', /Insufficient batch stock/);

  // Prevent allocating pending inspection or rejected batches
  const unapproved = validateAllocationRequest({
    orderStatus: 'Confirmed',
    requirementMaterialId: 'mat-fabric-01',
    requiredQuantity: 1000,
    alreadyAllocatedQuantity: 0,
    batchMaterialId: 'mat-fabric-01',
    batchQualityStatus: 'Rejected',
    batchStatus: 'Received',
    batchQuantityReceived: 5000,
    batchQuantityRejected: 5000,
    batchReservedQuantity: 0,
    batchConsumedQuantity: 0,
    quantityToAllocate: 500,
  });
  assert.equal(unapproved.valid, false);
  assert.match(unapproved.error || '', /Only approved material quantities may be allocated/);
});

test('Multiple orders sharing one batch and 6-day supplier delay propagation (5,000 shirts live demo)', () => {
  const impact = propagateDisruptionImpact({
    disruption: {
      id: 'dis-6day-delay',
      title: '6-Day Loom Breakdown Delay on Cotton Oxford Fabric Batch BCH-FAB-001',
      disruptionType: 'Supplier delay',
      batchId: 'batch-fab-001',
      delayDays: 6,
      shortageQuantity: 0,
      rejectedQuantity: 0,
      priceIncreasePct: 0,
    },
    batches: [
      {
        id: 'batch-fab-001',
        batchReference: 'BCH-FAB-001',
        supplierId: 'sup-arvind',
        supplierName: 'Arvind Fine Mills Pvt Ltd',
        materialId: 'mat-oxford-cotton',
        materialName: '40s Combed Cotton Oxford Fabric',
        unitOfMeasurement: 'meters',
        quantityReceived: 15000,
        quantityRejected: 0,
        reservedQuantity: 14500,
        consumedQuantity: 0,
        unitPurchaseCost: 180,
        expectedAvailabilityDate: '2026-12-10',
        actualAvailabilityDate: '2026-12-16',
        qualityInspectionStatus: 'Approved',
        batchStatus: 'Delayed',
      },
      {
        id: 'batch-fab-002',
        batchReference: 'BCH-FAB-002',
        supplierId: 'sup-vardhman',
        supplierName: 'Vardhman Technical Textiles',
        materialId: 'mat-oxford-cotton',
        materialName: '40s Combed Cotton Oxford Fabric',
        unitOfMeasurement: 'meters',
        quantityReceived: 9000,
        quantityRejected: 0,
        reservedQuantity: 1000,
        consumedQuantity: 0,
        unitPurchaseCost: 192,
        expectedAvailabilityDate: '2026-12-11',
        actualAvailabilityDate: '2026-12-11',
        qualityInspectionStatus: 'Approved',
        batchStatus: 'Partially allocated',
      },
    ],
    allocations: [
      {
        id: 'alloc-1',
        orderId: 'order-5000-shirts',
        orderRequirementId: 'req-1',
        batchId: 'batch-fab-001',
        materialId: 'mat-oxford-cotton',
        allocatedQuantity: 7500,
        unitCostSnapshot: 180,
        allocationStatus: 'Reserved',
      },
      {
        id: 'alloc-2',
        orderId: 'order-corporate-uniforms',
        orderRequirementId: 'req-2',
        batchId: 'batch-fab-001',
        materialId: 'mat-oxford-cotton',
        allocatedQuantity: 4000,
        unitCostSnapshot: 180,
        allocationStatus: 'Reserved',
      },
      {
        id: 'alloc-3',
        orderId: 'order-retail-apparel',
        orderRequirementId: 'req-3',
        batchId: 'batch-fab-001',
        materialId: 'mat-oxford-cotton',
        allocatedQuantity: 3000,
        unitCostSnapshot: 180,
        allocationStatus: 'Reserved',
      },
    ],
    requirements: [
      {
        id: 'req-1',
        orderId: 'order-5000-shirts',
        materialId: 'mat-oxford-cotton',
        materialName: '40s Combed Cotton Oxford Fabric',
        unitOfMeasurement: 'meters',
        standardUnitCost: 180,
        requiredQuantity: 7500,
        allocatedQuantity: 7500,
      },
      {
        id: 'req-2',
        orderId: 'order-corporate-uniforms',
        materialId: 'mat-oxford-cotton',
        materialName: '40s Combed Cotton Oxford Fabric',
        unitOfMeasurement: 'meters',
        standardUnitCost: 180,
        requiredQuantity: 4000,
        allocatedQuantity: 4000,
      },
      {
        id: 'req-3',
        orderId: 'order-retail-apparel',
        materialId: 'mat-oxford-cotton',
        materialName: '40s Combed Cotton Oxford Fabric',
        unitOfMeasurement: 'meters',
        standardUnitCost: 180,
        requiredQuantity: 3000,
        allocatedQuantity: 3000,
      },
    ],
    orders: [
      {
        id: 'order-5000-shirts',
        orderReference: 'ORD-2026-101',
        customerName: 'Reliance Lifestyle Retail Ltd',
        productName: '5,000 Executive Cotton Oxford Shirts',
        orderedQuantity: 5000,
        sellingPricePerUnit: 650,
        orderDate: '2026-12-05',
        customerDeliveryDeadline: '2026-12-18',
        productionDurationDays: 6,
        priority: 'Critical',
        orderStatus: 'Confirmed',
        labourCost: 420000,
        overheadCost: 180000,
        shippingCost: 45000,
        lateDeliveryPenaltyPerDay: 35000,
        additionalDisruptionCost: 0,
      },
      {
        id: 'order-corporate-uniforms',
        orderReference: 'ORD-2026-102',
        customerName: 'Tata Industrial Services',
        productName: '2,500 Corporate Workwear Shirts',
        orderedQuantity: 2500,
        sellingPricePerUnit: 620,
        orderDate: '2026-12-06',
        customerDeliveryDeadline: '2026-12-19',
        productionDurationDays: 5,
        priority: 'High',
        orderStatus: 'Confirmed',
        labourCost: 210000,
        overheadCost: 95000,
        shippingCost: 25000,
        lateDeliveryPenaltyPerDay: 20000,
        additionalDisruptionCost: 0,
      },
      {
        id: 'order-retail-apparel',
        orderReference: 'ORD-2026-103',
        customerName: 'Myntra Private Brands',
        productName: '2,000 Casual Oxford Overshirts',
        orderedQuantity: 2000,
        sellingPricePerUnit: 710,
        orderDate: '2026-12-06',
        customerDeliveryDeadline: '2026-12-20',
        productionDurationDays: 5,
        priority: 'Medium',
        orderStatus: 'Confirmed',
        labourCost: 175000,
        overheadCost: 80000,
        shippingCost: 20000,
        lateDeliveryPenaltyPerDay: 15000,
        additionalDisruptionCost: 0,
      },
    ],
  });

  // All 3 orders sharing BCH-FAB-001 must be identified
  assert.equal(impact.affectedOrders.length, 3);
  assert.equal(impact.alternativeBatchAvailableQty, 8000);

  const shirtsOrder = impact.affectedOrders.find((o) => o.orderReference === 'ORD-2026-101');
  assert.ok(shirtsOrder);
  // Original completion: 2026-12-10 + 6 days = 2026-12-16 (2 days before 2026-12-18 deadline)
  // Revised completion after 6-day delay: 2026-12-16 + 6 days = 2026-12-22 (4 days late past 2026-12-18)
  assert.equal(shirtsOrder.originalCompletionDate, '2026-12-16');
  assert.equal(shirtsOrder.revisedCompletionDate, '2026-12-22');
  assert.equal(shirtsOrder.lateDays, 4);
  assert.equal(shirtsOrder.isDeliveryAtRisk, true);
  assert.equal(shirtsOrder.financialImpact.lateDeliveryPenalty, 140000); // 4 days * 35,000 INR

  // Test Recovery Scenario Comparison Engine on this impact result
  const scenarios = evaluateRecoveryScenarios({
    disruptionId: impact.disruptionId,
    detectedDate: '2026-12-08',
    affectedBatchUnitCost: 180,
    affectedBatchExpectedDate: '2026-12-10',
    affectedBatchRevisedDate: '2026-12-16',
    totalAllocatedOnAffectedBatch: 14500,
    alternativeSupplier: {
      name: 'Vardhman Technical Textiles',
      unitCost: 192,
      leadTimeDays: 4,
    },
    eligibleAlternativeBatch: {
      batchReference: 'BCH-FAB-002',
      availableQuantity: 8000,
      unitCost: 192,
      availabilityDate: '2026-12-11',
    },
    expeditePremiumPct: 12,
    expediteDaysSaved: 4,
    negotiatedExtensionDays: 4,
    baselinePeakFunding: 2850000,
    affectedOrders: impact.affectedOrders,
  });

  assert.equal(scenarios.length, 4);
  const stratA = scenarios.find((s) => s.strategyCode === 'A')!;
  assert.equal(stratA.ordersProtectedCount, 3);
  assert.equal(stratA.deliveryStatus, 'On Time');
});

test('Quality rejection propagation identifies shortfall across shared orders', () => {
  const impact = propagateDisruptionImpact({
    disruption: {
      id: 'dis-quality-reject',
      title: 'Quality Rejection of 3,000 Meters in Batch BCH-FAB-001',
      disruptionType: 'Quality rejection',
      batchId: 'batch-fab-001',
      delayDays: 0,
      shortageQuantity: 0,
      rejectedQuantity: 3000,
      priceIncreasePct: 0,
    },
    batches: [
      {
        id: 'batch-fab-001',
        batchReference: 'BCH-FAB-001',
        supplierId: 'sup-arvind',
        supplierName: 'Arvind Fine Mills Pvt Ltd',
        materialId: 'mat-oxford-cotton',
        materialName: '40s Combed Cotton Oxford Fabric',
        unitOfMeasurement: 'meters',
        quantityReceived: 10000,
        quantityRejected: 0,
        reservedQuantity: 9000,
        consumedQuantity: 0,
        unitPurchaseCost: 180,
        expectedAvailabilityDate: '2026-12-10',
        actualAvailabilityDate: '2026-12-10',
        qualityInspectionStatus: 'Partially approved',
        batchStatus: 'Partially allocated',
      },
    ],
    allocations: [
      {
        id: 'alloc-1',
        orderId: 'order-1',
        orderRequirementId: 'req-1',
        batchId: 'batch-fab-001',
        materialId: 'mat-oxford-cotton',
        allocatedQuantity: 9000,
        unitCostSnapshot: 180,
        allocationStatus: 'Reserved',
      },
    ],
    requirements: [
      {
        id: 'req-1',
        orderId: 'order-1',
        materialId: 'mat-oxford-cotton',
        materialName: '40s Combed Cotton Oxford Fabric',
        unitOfMeasurement: 'meters',
        standardUnitCost: 180,
        requiredQuantity: 9000,
        allocatedQuantity: 9000,
      },
    ],
    orders: [
      {
        id: 'order-1',
        orderReference: 'ORD-2026-101',
        customerName: 'Reliance Lifestyle Retail Ltd',
        productName: '5,000 Executive Cotton Oxford Shirts',
        orderedQuantity: 5000,
        sellingPricePerUnit: 650,
        orderDate: '2026-12-05',
        customerDeliveryDeadline: '2026-12-18',
        productionDurationDays: 6,
        priority: 'Critical',
        orderStatus: 'Confirmed',
        labourCost: 420000,
        overheadCost: 180000,
        shippingCost: 45000,
        lateDeliveryPenaltyPerDay: 35000,
        additionalDisruptionCost: 0,
      },
    ],
  });

  // 10,000 received - 3,000 rejected = 7,000 usable vs 9,000 reserved -> 2,000 shortfall
  assert.equal(impact.affectedOrders[0].materialShortfallQuantity, 2000);
  assert.equal(impact.affectedOrders[0].isReadyForProduction, false);
});

test('Decimal-safe financial calculations and cash flow peak funding requirement', () => {
  assert.equal(safeAdd(0.1, 0.2), 0.3);
  assert.equal(safeSubtract(1000.5, 0.45), 1000.05);
  assert.equal(safeMultiply(5000, 650), 3250000);

  const fin = calculateOrderFinancials({
    orderId: 'ord-1',
    orderReference: 'ORD-2026-101',
    productName: '5,000 Shirts',
    customerName: 'Reliance Lifestyle',
    orderedQuantity: 5000,
    sellingPricePerUnit: 650,
    labourCost: 420000,
    overheadCost: 180000,
    shippingCost: 45000,
    lateDeliveryPenaltyPerDay: 35000,
    additionalDisruptionCost: 0,
    customerDeliveryDeadline: '2026-12-18',
    projectedCompletionDate: '2026-12-22',
    allocations: [
      {
        allocatedQuantity: 7500,
        actualUnitCost: 180,
        standardUnitCost: 180,
      },
    ],
    requirements: [
      {
        requiredQuantity: 7500,
        allocatedQuantity: 7500,
        standardUnitCost: 180,
      },
    ],
  });

  assert.equal(fin.revenue, 3250000);
  assert.equal(fin.actualMaterialCost, 1350000);
  assert.equal(fin.originalTotalCost, 1995000);
  assert.equal(fin.originalEstimatedProfit, 1255000);
  assert.equal(fin.lateDeliveryPenalty, 140000);
  assert.equal(fin.revisedEstimatedProfit, 1115000);
  assert.equal(fin.profitReduction, 140000);

  const cf = calculateCashFlowSchedule({
    orders: [
      {
        orderReference: 'ORD-2026-101',
        productName: '5,000 Shirts',
        orderDate: '2026-12-05',
        projectedCompletionDate: '2026-12-22',
        paymentTerms: 'Net 30',
        revenue: 3250000,
        labourCost: 420000,
        overheadCost: 180000,
        shippingCost: 45000,
        lateDeliveryPenalty: 140000,
        additionalDisruptionCost: 0,
      },
    ],
    batches: [
      {
        batchReference: 'BCH-FAB-001',
        receivedDate: '2026-12-08',
        supplierPaymentTerms: 'Net 15',
        quantityReceived: 15000,
        unitPurchaseCost: 180,
      },
    ],
  });

  assert.ok(cf.peakFundingRequirement > 0);
  assert.equal(cf.totalInflows, 3110000);
});

test('Zod validation rejects invalid inputs and validates Gemini extraction output', () => {
  const badSupplier = SupplierInputSchema.safeParse({
    name: 'A',
    contactPerson: '',
    email: 'invalid-email',
  });
  assert.equal(badSupplier.success, false);

  const badOrder = OrderInputSchema.safeParse({
    orderReference: 'ORD-1',
    customerName: 'Cust',
    customerContact: '12345',
    productName: 'Shirt',
    orderedQuantity: -10,
    sellingPricePerUnit: 100,
    orderDate: '2026-12-01',
    customerDeliveryDeadline: '2026-12-10',
    productionDurationDays: 5,
    requirements: [], // Empty requirements must fail
  });
  assert.equal(badOrder.success, false);

  const validExtraction = GeminiDocumentExtractionSchema.safeParse({
    documentType: 'Supplier Email',
    sourceDocumentName: 'arvind_delay_notice_dec2026.eml',
    pageReferences: ['Page 1, Paragraph 2'],
    documentNumber: null,
    supplierName: 'Arvind Fine Mills Pvt Ltd',
    customerName: null,
    batchReference: 'BCH-FAB-001',
    orderReference: 'ORD-2026-101',
    documentDate: '2026-12-08',
    originalDeliveryDate: '2026-12-10',
    revisedDeliveryDate: '2026-12-16',
    detectedDelayDays: 6,
    currency: 'INR',
    totalAmount: null,
    lineItems: [],
    missingFields: ['documentNumber', 'totalAmount'],
    disruptionRiskDetected: true,
    executiveSummary: 'Supplier notified a 6-day delay on batch BCH-FAB-001 due to loom maintenance.',
  });
  assert.equal(validExtraction.success, true);
});

test('Financial engine rejects NaN/negative inputs, flags unrecognized payment terms, and orders same-day outflows before inflows', async () => {
  const {
    parseValidFiniteNumber,
    parsePaymentTerms,
  } = await import('../../src/lib/utilities/financialEngine.ts');

  assert.throws(() => parseValidFiniteNumber(NaN, 'orderedQuantity'), /must be a finite number/);
  assert.throws(
    () => parseValidFiniteNumber(-50, 'sellingPricePerUnit', { allowNegative: false }),
    /cannot be negative/
  );
  assert.throws(
    () =>
      calculateOrderFinancials({
        orderId: 'ord-bad',
        orderReference: 'ORD-BAD',
        productName: 'Shirt',
        customerName: 'Buyer',
        orderedQuantity: -10,
        sellingPricePerUnit: 500,
        labourCost: 100,
        overheadCost: 50,
        shippingCost: 20,
        lateDeliveryPenaltyPerDay: 10,
        additionalDisruptionCost: 0,
        customerDeliveryDeadline: '2026-12-18',
        projectedCompletionDate: '2026-12-18',
        allocations: [],
        requirements: [],
      }),
    /cannot be negative/
  );

  const recognizedNet45 = parsePaymentTerms('Net 45', 30);
  assert.equal(recognizedNet45.recognized, true);
  assert.equal(recognizedNet45.netDays, 45);
  assert.equal(recognizedNet45.warning, null);

  const unrecognizedTerm = parsePaymentTerms('Custom Milestone 90/10', 30);
  assert.equal(unrecognizedTerm.recognized, false);
  assert.ok(unrecognizedTerm.warning);
  assert.match(unrecognizedTerm.warning!, /Unrecognized payment terms/);

  // Same-day cash flow ordering: outflow of 500,000 and inflow of 600,000 on 2026-12-15
  // Outflow must execute before inflow on the same day so intraday peak funding requirement is 500,000
  const sameDayCf = calculateCashFlowSchedule({
    orders: [
      {
        orderReference: 'ORD-SAMEDAY',
        productName: 'Same Day Order',
        orderDate: '2026-12-15',
        projectedCompletionDate: '2026-12-15',
        paymentTerms: 'Net 0',
        revenue: 600000,
        labourCost: 100000,
        overheadCost: 0,
        shippingCost: 0,
        lateDeliveryPenalty: 0,
        additionalDisruptionCost: 0,
      },
    ],
    batches: [
      {
        batchReference: 'BCH-SAMEDAY',
        receivedDate: '2026-12-15',
        supplierPaymentTerms: 'Net 0',
        quantityReceived: 2000,
        unitPurchaseCost: 200, // 400,000 outflow on 2026-12-15
      },
    ],
  });

  // Total outflows on 2026-12-15 = 100,000 + 400,000 = 500,000 processed before 600,000 inflow
  assert.equal(sameDayCf.peakFundingRequirement, 500000);
  assert.equal(sameDayCf.assumptions.openingCashBalanceIncluded, false);
  assert.equal(sameDayCf.assumptions.creditFacilitiesIncluded, false);
});

test('Recovery Scenario Engine: priority-ordered quantity-constrained reallocation and infeasibility checks', () => {
  // Case 1: Critical order requires 7,500 meters, but alternative batch has only 3,000 meters.
  // The critical order MUST NOT be marked as fully protected!
  const singleCriticalOrders = [
    {
      orderId: 'ord-crit-1',
      orderReference: 'ORD-2026-101',
      customerName: 'Reliance Lifestyle',
      productName: '5,000 Shirts',
      orderedQuantity: 5000,
      priority: 'Critical',
      affectedAllocationIds: ['alloc-1'],
      affectedRequirementIds: ['req-1'],
      allocatedFromAffectedBatch: 7500,
      materialShortfallQuantity: 0,
      alternativeMaterialAvailableQty: 3000,
      originalMaterialReadyDate: '2026-12-10',
      revisedMaterialReadyDate: '2026-12-16',
      originalProductionStartDate: '2026-12-10',
      revisedProductionStartDate: '2026-12-16',
      originalCompletionDate: '2026-12-16',
      revisedCompletionDate: '2026-12-22',
      customerDeliveryDeadline: '2026-12-18',
      delayDays: 6,
      lateDays: 4,
      isReadyForProduction: true,
      isDeliveryAtRisk: true,
      financialImpact: {
        orderId: 'ord-crit-1',
        orderReference: 'ORD-2026-101',
        productName: '5,000 Shirts',
        customerName: 'Reliance Lifestyle',
        currency: 'INR',
        orderedQuantity: 5000,
        sellingPricePerUnit: 650,
        revenue: 3250000,
        originalMaterialCost: 1350000,
        actualMaterialCost: 1350000,
        procurementCostVariance: 0,
        labourCost: 420000,
        overheadCost: 180000,
        shippingCost: 45000,
        additionalDisruptionCost: 0,
        lateDays: 4,
        lateDeliveryPenalty: 140000,
        originalTotalCost: 1995000,
        revisedTotalCost: 2135000,
        originalEstimatedProfit: 1255000,
        revisedEstimatedProfit: 1115000,
        profitReduction: 140000,
        originalGrossMarginPct: 38.62,
        revisedGrossMarginPct: 34.31,
        isAtRisk: true,
      },
    },
  ];

  const scenarios3000 = evaluateRecoveryScenarios({
    disruptionId: 'dis-crit-short',
    detectedDate: '2026-12-08',
    affectedBatchUnitCost: 180,
    affectedBatchExpectedDate: '2026-12-10',
    affectedBatchRevisedDate: '2026-12-16',
    totalAllocatedOnAffectedBatch: 7500,
    alternativeSupplier: null,
    eligibleAlternativeBatch: {
      batchReference: 'BCH-FAB-002',
      availableQuantity: 3000,
      unitCost: 192,
      availabilityDate: '2026-12-11',
    },
    expeditePremiumPct: 12,
    expediteDaysSaved: 4,
    negotiatedExtensionDays: 4,
    baselinePeakFunding: 2100000,
    affectedOrders: singleCriticalOrders,
  });

  // Verify no scenario is pre-selected
  assert.ok(scenarios3000.every((s) => s.isSelected === false));

  // Verify Strategy A is Infeasible when no approved alternative supplier exists
  const stratAInfeasible = scenarios3000.find((s) => s.strategyCode === 'A')!;
  assert.equal(stratAInfeasible.feasibilityStatus, 'Infeasible');
  assert.equal(stratAInfeasible.fullyProtectedOrdersCount, 0);
  assert.ok(stratAInfeasible.infeasibilityReason);

  // Verify Strategy B with 3,000 available vs 7,500 needed does NOT mark the Critical order fully protected
  const stratB3000 = scenarios3000.find((s) => s.strategyCode === 'B')!;
  assert.equal(stratB3000.fullyProtectedOrdersCount, 0);
  assert.equal(stratB3000.ordersProtectedCount, 0);
  assert.equal(stratB3000.partiallyProtectedOrdersCount, 1);
  assert.equal(stratB3000.unprotectedOrdersCount, 0);
  assert.equal(stratB3000.remainingShortageQuantity, 4500);
  assert.equal(stratB3000.feasibilityStatus, 'Partially Feasible');

  // Case 2: Alternative batch has 8,000 meters across 3 orders needing 7,500 (Critical), 4,000 (High), 3,000 (Medium)
  const threeOrders = [
    ...singleCriticalOrders,
    {
      ...singleCriticalOrders[0],
      orderId: 'ord-high-2',
      orderReference: 'ORD-2026-102',
      priority: 'High',
      allocatedFromAffectedBatch: 4000,
    },
    {
      ...singleCriticalOrders[0],
      orderId: 'ord-med-3',
      orderReference: 'ORD-2026-103',
      priority: 'Medium',
      allocatedFromAffectedBatch: 3000,
    },
  ];

  const scenarios8000 = evaluateRecoveryScenarios({
    disruptionId: 'dis-8000',
    detectedDate: '2026-12-08',
    affectedBatchUnitCost: 180,
    affectedBatchExpectedDate: '2026-12-10',
    affectedBatchRevisedDate: '2026-12-16',
    totalAllocatedOnAffectedBatch: 14500,
    alternativeSupplier: {
      name: 'Vardhman Technical Textiles',
      unitCost: 192,
      leadTimeDays: 4,
    },
    eligibleAlternativeBatch: {
      batchReference: 'BCH-FAB-002',
      availableQuantity: 8000,
      unitCost: 192,
      availabilityDate: '2026-12-11',
    },
    expeditePremiumPct: 12,
    expediteDaysSaved: 4,
    negotiatedExtensionDays: 4,
    baselinePeakFunding: 2800000,
    affectedOrders: threeOrders,
  });

  const stratB8000 = scenarios8000.find((s) => s.strategyCode === 'B')!;
  assert.equal(stratB8000.fullyProtectedOrdersCount, 1);
  assert.equal(stratB8000.partiallyProtectedOrdersCount, 1);
  assert.equal(stratB8000.unprotectedOrdersCount, 1);
  assert.equal(stratB8000.remainingShortageQuantity, 6500);
  assert.equal(stratB8000.feasibilityStatus, 'Partially Feasible');

  // Case 3: No alternative batch exists -> Strategy B is Infeasible
  const scenariosNoAltBatch = evaluateRecoveryScenarios({
    disruptionId: 'dis-no-alt',
    detectedDate: '2026-12-08',
    affectedBatchUnitCost: 180,
    affectedBatchExpectedDate: '2026-12-10',
    affectedBatchRevisedDate: '2026-12-16',
    totalAllocatedOnAffectedBatch: 7500,
    alternativeSupplier: null,
    eligibleAlternativeBatch: null,
    expeditePremiumPct: 12,
    expediteDaysSaved: 4,
    negotiatedExtensionDays: 4,
    baselinePeakFunding: 2100000,
    affectedOrders: singleCriticalOrders,
  });
  const stratBInfeasible = scenariosNoAltBatch.find((s) => s.strategyCode === 'B')!;
  assert.equal(stratBInfeasible.feasibilityStatus, 'Infeasible');
  assert.equal(stratBInfeasible.fullyProtectedOrdersCount, 0);
});

test('Inventory reconciliation helper and PDF upload validator work deterministically', async () => {
  const { reconcileWorkspaceInventory } = await import('../../src/lib/utilities/impactEngine.ts');
  const { validatePdfUpload } = await import('../../src/lib/gemini/geminiService.ts');

  const recon = reconcileWorkspaceInventory({
    batches: [
      {
        id: 'b-1',
        batchReference: 'BCH-1',
        quantityReceived: 1000,
        quantityRejected: 0,
        reservedQuantity: 500, // Mismatch: active allocation is 400
        consumedQuantity: 0,
        qualityInspectionStatus: 'Approved',
        batchStatus: 'Partially allocated',
      },
    ],
    requirements: [
      {
        id: 'r-1',
        orderId: 'o-1',
        materialId: 'm-1',
        requiredQuantity: 600,
        allocatedQuantity: 400,
      },
    ],
    allocations: [
      {
        id: 'a-1',
        batchId: 'b-1',
        orderRequirementId: 'r-1',
        allocatedQuantity: 400,
        allocationStatus: 'Reserved',
      },
    ],
  });

  assert.equal(recon.isConsistent, false);
  assert.equal(recon.discrepancies.length, 1);
  assert.equal(recon.discrepancies[0].entityReference, 'BCH-1');
  assert.equal(recon.discrepancies[0].expectedReservedOrAllocated, 400);

  // PDF upload validator tests
  const validPdfBuffer = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF',
    'utf8'
  );
  const validPdfCheck = validatePdfUpload({
    pdfBase64: validPdfBuffer.toString('base64'),
    pdfMimeType: 'application/pdf',
  });
  assert.equal(validPdfCheck.valid, true);

  const nonPdfCheck = validatePdfUpload({
    pdfBase64: Buffer.from('Hello world not a pdf', 'utf8').toString('base64'),
    pdfMimeType: 'application/pdf',
  });
  assert.equal(nonPdfCheck.valid, false);
  assert.match(nonPdfCheck.error || '', /missing %PDF- header/);

  const wrongMimeCheck = validatePdfUpload({
    pdfBase64: validPdfBuffer.toString('base64'),
    pdfMimeType: 'image/png',
  });
  assert.equal(wrongMimeCheck.valid, false);
  assert.match(wrongMimeCheck.error || '', /Only application\/pdf is supported/);
});

