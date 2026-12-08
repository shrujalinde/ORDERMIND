import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  SupplierInputSchema,
  MaterialInputSchema,
  BatchInputSchema,
  OrderInputSchema,
  AllocationInputSchema,
  DisruptionInputSchema,
  GeminiDocumentExtractionSchema,
} from '../../src/lib/validation/schemas.ts';
import {
  propagateDisruptionImpact,
} from '../../src/lib/utilities/impactEngine.ts';
import { evaluateRecoveryScenarios } from '../../src/lib/utilities/recoveryEngine.ts';
import {
  issueDemoEvaluatorToken,
  syncUserAndResolveOrganization,
} from '../../src/server/middleware/auth.ts';

test('1. Supplier, Material, Batch, Order, and Disruption schema validation', () => {
  const validSupplier = SupplierInputSchema.safeParse({
    name: 'Kalyani Precision Looms',
    contactPerson: 'Vikram Rao',
    email: 'v.rao@kalyanilooms.in',
    phone: '+91 98201 44510',
    address: 'Plot 18, MIDC Bhosari, Pune',
    category: 'Woven Fabrics',
    paymentTerms: 'Net 30',
    standardLeadTimeDays: 6,
    notes: 'ISO 9001 certified',
    isActive: true,
    isAlternativeApproved: true,
    expediteCostPremiumPct: 12,
  });
  assert.equal(validSupplier.success, true);

  const invalidSupplier = SupplierInputSchema.safeParse({
    name: '',
    contactPerson: 'A',
    email: 'not-an-email',
    phone: '12',
    address: 'No',
    category: '',
    paymentTerms: '',
    standardLeadTimeDays: -5,
  });
  assert.equal(invalidSupplier.success, false);

  const validMaterial = MaterialInputSchema.safeParse({
    name: '12oz Selvedge Indigo Denim',
    code: 'MAT-DEN-09',
    category: 'Fabrics',
    unitOfMeasurement: 'meters',
    standardUnitCost: 245.5,
    reorderLevel: 1200,
    qualityStatus: 'Approved',
  });
  assert.equal(validMaterial.success, true);

  const validBatch = BatchInputSchema.safeParse({
    batchReference: 'BCH-DEN-101',
    supplierId: crypto.randomUUID(),
    materialId: crypto.randomUUID(),
    quantityReceived: 4000,
    quantityRejected: 100,
    unitPurchaseCost: 240,
    receivedDate: '2026-12-01',
    expectedAvailabilityDate: '2026-12-05',
    actualAvailabilityDate: '2026-12-05',
    qualityInspectionStatus: 'Approved',
    batchStatus: 'Available',
  });
  assert.equal(validBatch.success, true);

  const invalidBatch = BatchInputSchema.safeParse({
    batchReference: 'BCH-INVALID',
    supplierId: 'not-a-uuid',
    materialId: crypto.randomUUID(),
    quantityReceived: -100,
    unitPurchaseCost: 150,
    receivedDate: '2026-12-01',
    expectedAvailabilityDate: '2026-12-05',
    actualAvailabilityDate: '2026-12-05',
  });
  assert.equal(invalidBatch.success, false);

  const validOrder = OrderInputSchema.safeParse({
    orderReference: 'ORD-2026-999',
    customerName: 'Apex Garments',
    customerContact: 'procurement@apexgarments.in',
    productName: 'Industrial Work Jacket',
    orderedQuantity: 1000,
    sellingPricePerUnit: 1250,
    orderDate: '2026-12-01',
    customerDeliveryDeadline: '2026-12-25',
    productionDurationDays: 7,
    priority: 'High',
    requirements: [
      { materialId: crypto.randomUUID(), requiredQuantity: 2200 },
    ],
  });
  assert.equal(validOrder.success, true);

  const validDisruption = DisruptionInputSchema.safeParse({
    title: '6-Day Loom Breakdown Delay',
    disruptionType: 'Supplier delay',
    severity: 'Critical',
    batchId: crypto.randomUUID(),
    delayDays: 6,
  });
  assert.equal(validDisruption.success, true);

  const validAllocation = AllocationInputSchema.safeParse({
    orderId: crypto.randomUUID(),
    orderRequirementId: crypto.randomUUID(),
    batchId: crypto.randomUUID(),
    quantityToAllocate: 500,
  });
  assert.equal(validAllocation.success, true);
});

test('2. Dependency graph generation builds complete 8-tier manufacturing traceability chain', () => {
  const impact = propagateDisruptionImpact({
    disruption: {
      id: 'dis-graph-1',
      title: '6-Day Loom Breakdown Delay',
      disruptionType: 'Supplier delay',
      batchId: 'b-1',
      delayDays: 6,
      shortageQuantity: 0,
      rejectedQuantity: 0,
      priceIncreasePct: 0,
    },
    batches: [
      {
        id: 'b-1',
        batchReference: 'BCH-FAB-001',
        supplierId: 's-1',
        supplierName: 'Arvind Fine Mills',
        materialId: 'm-1',
        materialName: 'Cotton Fabric',
        unitOfMeasurement: 'meters',
        quantityReceived: 8000,
        quantityRejected: 0,
        reservedQuantity: 7500,
        consumedQuantity: 0,
        unitPurchaseCost: 180,
        expectedAvailabilityDate: '2026-12-10',
        actualAvailabilityDate: '2026-12-16',
        qualityInspectionStatus: 'Approved',
        batchStatus: 'Delayed',
      },
    ],
    allocations: [
      {
        id: 'a-1',
        orderId: 'o-1',
        orderRequirementId: 'r-1',
        batchId: 'b-1',
        materialId: 'm-1',
        allocatedQuantity: 7500,
        unitCostSnapshot: 180,
        allocationStatus: 'Reserved',
      },
    ],
    requirements: [
      {
        id: 'r-1',
        orderId: 'o-1',
        materialId: 'm-1',
        materialName: 'Cotton Fabric',
        unitOfMeasurement: 'meters',
        standardUnitCost: 180,
        requiredQuantity: 7500,
        allocatedQuantity: 7500,
      },
    ],
    orders: [
      {
        id: 'o-1',
        orderReference: 'ORD-2026-101',
        customerName: 'Reliance Lifestyle Retail Ltd',
        productName: '5,000 Cotton Oxford Shirts',
        orderedQuantity: 5000,
        sellingPricePerUnit: 800,
        orderDate: '2026-12-01',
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

  assert.equal(impact.graphNodes.length, 8);
  assert.equal(impact.graphEdges.length, 7);
  const nodeTypes = new Set(impact.graphNodes.map((n) => n.type));
  assert.ok(nodeTypes.has('supplier'));
  assert.ok(nodeTypes.has('batch'));
  assert.ok(nodeTypes.has('material'));
  assert.ok(nodeTypes.has('allocation'));
  assert.ok(nodeTypes.has('requirement'));
  assert.ok(nodeTypes.has('order'));
  assert.ok(nodeTypes.has('commitment'));
  assert.ok(nodeTypes.has('financial'));
});

test('3. End-to-end recovery scenario comparison and financial calculation consistency', () => {
  const impact = propagateDisruptionImpact({
    disruption: {
      id: 'dis-1',
      title: 'Supplier Delay + Quality Partial Rejection',
      disruptionType: 'Supplier delay',
      batchId: 'b-1',
      delayDays: 6,
      shortageQuantity: 0,
      rejectedQuantity: 200,
      priceIncreasePct: 0,
    },
    batches: [
      {
        id: 'b-1',
        batchReference: 'BCH-FAB-001',
        supplierId: 's-1',
        supplierName: 'Arvind Fine Mills',
        materialId: 'm-1',
        materialName: 'Cotton Fabric',
        unitOfMeasurement: 'meters',
        quantityReceived: 8000,
        quantityRejected: 0,
        reservedQuantity: 7500,
        consumedQuantity: 0,
        unitPurchaseCost: 180,
        expectedAvailabilityDate: '2026-12-10',
        actualAvailabilityDate: '2026-12-16',
        qualityInspectionStatus: 'Approved',
        batchStatus: 'Delayed',
      },
    ],
    allocations: [
      {
        id: 'a-1',
        orderId: 'o-1',
        orderRequirementId: 'r-1',
        batchId: 'b-1',
        materialId: 'm-1',
        allocatedQuantity: 7500,
        unitCostSnapshot: 180,
        allocationStatus: 'Reserved',
      },
    ],
    requirements: [
      {
        id: 'r-1',
        orderId: 'o-1',
        materialId: 'm-1',
        materialName: 'Cotton Fabric',
        unitOfMeasurement: 'meters',
        standardUnitCost: 180,
        requiredQuantity: 7500,
        allocatedQuantity: 7500,
      },
    ],
    orders: [
      {
        id: 'o-1',
        orderReference: 'ORD-2026-101',
        customerName: 'Metro Retail',
        productName: '5,000 Cotton Shirts',
        orderedQuantity: 5000,
        sellingPricePerUnit: 800,
        orderDate: '2026-12-01',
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

  assert.equal(impact.affectedOrders.length, 1);
  assert.equal(impact.affectedOrders[0].lateDays, 4);

  const scenarios = evaluateRecoveryScenarios({
    disruptionId: 'dis-1',
    detectedDate: '2026-12-08',
    affectedBatchUnitCost: 180,
    affectedBatchExpectedDate: '2026-12-10',
    affectedBatchRevisedDate: '2026-12-16',
    totalAllocatedOnAffectedBatch: 7500,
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
    baselinePeakFunding: 2500000,
    affectedOrders: impact.affectedOrders,
  });

  assert.equal(scenarios.length, 4);
  const stratB = scenarios.find((s) => s.strategyCode === 'B')!;
  assert.equal(stratB.deliveryStatus, 'On Time');
  assert.equal(stratB.ordersProtectedCount, 1);
  assert.ok(stratB.revisedProfit > 0);
});

test('4. Gemini extraction schema enforces null for missing values instead of hallucinated defaults', () => {
  const parsed = GeminiDocumentExtractionSchema.safeParse({
    documentType: 'Purchase Order',
    sourceDocumentName: 'PO-2026-8841.pdf',
    pageReferences: ['Page 1'],
    documentNumber: 'PO-2026-8841',
    supplierName: null,
    customerName: 'Reliance Lifestyle Retail Ltd',
    batchReference: null,
    orderReference: 'ORD-2026-101',
    documentDate: '2026-12-05',
    originalDeliveryDate: '2026-12-18',
    revisedDeliveryDate: null,
    detectedDelayDays: null,
    currency: 'INR',
    totalAmount: 3250000,
    lineItems: [
      {
        itemCode: 'SHIRT-OX-500',
        description: 'Executive Cotton Oxford Shirt',
        quantity: 5000,
        unit: 'pcs',
        unitPrice: 650,
        totalAmount: 3250000,
        pageReference: 'Page 1, Table Row 1',
      },
    ],
    missingFields: ['supplierName', 'batchReference', 'revisedDeliveryDate'],
    disruptionRiskDetected: false,
    executiveSummary: 'Customer PO for 5,000 Cotton Oxford Shirts totaling INR 32,50,000.',
  });

  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.supplierName, null);
    assert.equal(parsed.data.revisedDeliveryDate, null);
    assert.equal(parsed.data.lineItems[0].quantity, 5000);
  }
});

test('5. Server-side authentication, token expiration, RBAC, cross-org FK isolation, and domain rules', async () => {
  const express = (await import('express')).default;
  const { apiRouter } = await import('../../src/server/routes/api.ts');
  const {
    verifyDemoEvaluatorToken,
    buildIsolatedOrgSlug,
  } = await import('../../src/server/middleware/auth.ts');
  const { pool, db } = await import('../../src/db/index.ts');
  const { users, suppliers, materials } = await import('../../src/db/schema.ts');
  const { eq } = await import('drizzle-orm');

  const app = express();
  app.use(express.json());
  app.use('/api', apiRouter);

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 5a. Token verification: valid, expired, and tampered tokens
    const validToken = issueDemoEvaluatorToken(60_000);
    assert.ok(validToken.startsWith('demo.'));
    const verifiedPayload = verifyDemoEvaluatorToken(validToken);
    assert.ok(verifiedPayload);
    assert.equal(verifiedPayload?.sub, 'demo-evaluator-uid');

    const expiredToken = issueDemoEvaluatorToken(-10_000);
    assert.equal(verifyDemoEvaluatorToken(expiredToken), null);

    const tamperedToken = `${validToken}tampered`;
    assert.equal(verifyDemoEvaluatorToken(tamperedToken), null);

    // 5b. Collision-resistant organization slug generation
    const slugA = buildIsolatedOrgSlug('user@company-a.com', 'uid-11111111');
    const slugB = buildIsolatedOrgSlug('user@company-b.com', 'uid-22222222');
    assert.notEqual(slugA, slugB, 'Same local email prefix from different UIDs must never collide');

    // 5c. Missing, invalid, and expired tokens rejected with HTTP 401
    const noTokenRes = await fetch(`${baseUrl}/api/suppliers`);
    assert.equal(noTokenRes.status, 401);

    const expiredRes = await fetch(`${baseUrl}/api/suppliers`, {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    assert.equal(expiredRes.status, 401);

    // 5d. Tenant isolation provisioning
    const demoCtx = await syncUserAndResolveOrganization(
      'demo-evaluator-uid',
      'evaluator@ordermind-demo.in',
      'Aarav Mehta (Demo Evaluator)',
      true
    );

    const isolatedTenantCtx = await syncUserAndResolveOrganization(
      'tenant-alpha-uid-991',
      'ops@tenant-alpha.in',
      'Rohan Kulkarni',
      false
    );

    assert.notEqual(
      demoCtx.organization.id,
      isolatedTenantCtx.organization.id,
      'Different authenticated tenants must resolve to strictly isolated PostgreSQL organization IDs'
    );

    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${validToken}`,
    };

    // 5e. Cross-organization FK ownership enforcement:
    // Create a supplier in isolatedTenantCtx's organization and try referencing it from demoCtx
    const [foreignSupplier] = await db
      .insert(suppliers)
      .values({
        organizationId: isolatedTenantCtx.organization.id,
        name: `Foreign Org Supplier ${Date.now()}`,
        contactPerson: 'Foreign Contact',
        email: 'foreign@tenant-alpha.in',
        phone: '+91 98000 00000',
        address: 'Foreign Address, Pune',
        category: 'Fabrics',
        paymentTerms: 'Net 30',
        standardLeadTimeDays: 7,
      })
      .returning();

    const demoMatsRes = await fetch(`${baseUrl}/api/materials`, { headers: authHeaders });
    const demoMats = await demoMatsRes.json();
    const demoMatId = demoMats[0].id;

    const crossOrgBatchRes = await fetch(`${baseUrl}/api/batches`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        batchReference: `BCH-CROSS-${Date.now()}`,
        supplierId: foreignSupplier.id,
        materialId: demoMatId,
        quantityReceived: 1000,
        quantityRejected: 0,
        unitPurchaseCost: 180,
        receivedDate: '2026-12-08',
        expectedAvailabilityDate: '2026-12-12',
        actualAvailabilityDate: '2026-12-12',
        qualityInspectionStatus: 'Approved',
        batchStatus: 'Available',
      }),
    });
    assert.equal(
      crossOrgBatchRes.status,
      400,
      'Referencing a supplierId from another organization must be rejected with 400'
    );
    await db.delete(suppliers).where(eq(suppliers.id, foreignSupplier.id));

    // 5f. Supplier with 0 batches returns onTimeRatePct: null & 'Insufficient history' + Duplicate supplier name returns 409
    const uniqueSupName = `Zero History Mill ${Date.now()}`;
    const createSupRes = await fetch(`${baseUrl}/api/suppliers`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: uniqueSupName,
        contactPerson: 'Meera Nair',
        email: 'meera@zerohistory.in',
        phone: '+91 98200 11223',
        address: 'Industrial Estate, Coimbatore',
        category: 'Textiles & Fabrics',
        paymentTerms: 'Net 30',
        standardLeadTimeDays: 6,
      }),
    });
    assert.equal(createSupRes.status, 201);
    const createdSup = await createSupRes.json();

    const dupSupRes = await fetch(`${baseUrl}/api/suppliers`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: uniqueSupName,
        contactPerson: 'Duplicate Person',
        email: 'dup@zerohistory.in',
        phone: '+91 98200 11224',
        address: 'Industrial Estate, Coimbatore',
        category: 'Textiles & Fabrics',
        paymentTerms: 'Net 30',
        standardLeadTimeDays: 6,
      }),
    });
    assert.equal(dupSupRes.status, 409, 'Duplicate supplier name must return 409 Conflict');

    const supListRes = await fetch(`${baseUrl}/api/suppliers`, { headers: authHeaders });
    const supList = await supListRes.json();
    const zeroHistorySup = supList.find((s: any) => s.id === createdSup.id);
    assert.ok(zeroHistorySup);
    assert.equal(zeroHistorySup.batchesCount, 0);
    assert.equal(zeroHistorySup.onTimeRatePct, null);
    assert.equal(zeroHistorySup.performanceStatus, 'Insufficient history');

    await fetch(`${baseUrl}/api/suppliers/${createdSup.id}`, {
      method: 'DELETE',
      headers: authHeaders,
    });

    // 5g. Order status transitions: prevent Ready for production when unallocated, prevent Delivered from Confirmed
    const unallocOrdRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        orderReference: `ORD-TRANS-${Date.now().toString().slice(-5)}`,
        customerName: 'Transition Test Customer',
        customerContact: 'ops@transition.in',
        productName: 'Transition Test Garment',
        orderedQuantity: 500,
        sellingPricePerUnit: 700,
        orderDate: '2026-12-08',
        customerDeliveryDeadline: '2026-12-25',
        productionDurationDays: 5,
        priority: 'Medium',
        orderStatus: 'Confirmed',
        requirements: [{ materialId: demoMatId, requiredQuantity: 1000 }],
      }),
    });
    assert.equal(unallocOrdRes.status, 201);
    const unallocOrder = await unallocOrdRes.json();

    const prematureReadyRes = await fetch(`${baseUrl}/api/orders/${unallocOrder.id}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ orderStatus: 'Ready for production' }),
    });
    assert.equal(
      prematureReadyRes.status,
      400,
      'Order with unallocated material requirements must not transition to Ready for production'
    );

    const prematureDeliveredRes = await fetch(`${baseUrl}/api/orders/${unallocOrder.id}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ orderStatus: 'Delivered' }),
    });
    assert.equal(
      prematureDeliveredRes.status,
      400,
      'Order in Confirmed state must not transition directly to Delivered'
    );

    await fetch(`${baseUrl}/api/orders/${unallocOrder.id}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ orderStatus: 'Cancelled' }),
    });

    // 5h. Inventory reconciliation endpoint repairs any cached drift and verifies consistency
    const postReconcileRes = await fetch(`${baseUrl}/api/allocations/reconcile`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(postReconcileRes.status, 200);

    const reconcileRes = await fetch(`${baseUrl}/api/allocations/reconcile`, {
      headers: authHeaders,
    });
    assert.equal(reconcileRes.status, 200);
    const reconcileBody = await reconcileRes.json();
    assert.equal(reconcileBody.isConsistent, true);

    // 5i. Corrupted PDF upload to /api/ai/extract-document is rejected with 400
    const badPdfRes = await fetch(`${baseUrl}/api/ai/extract-document`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        documentTitle: 'Corrupted PDF Upload',
        documentType: 'Purchase Order',
        sourceReference: 'corrupted.pdf',
        pdfBase64: Buffer.from('Not a valid PDF binary', 'utf8').toString('base64'),
        pdfMimeType: 'application/pdf',
      }),
    });
    assert.equal(badPdfRes.status, 400);

    // 5j. RBAC enforcement: viewer role is blocked (403) on mutation endpoints
    const { organizationMembers } = await import('../../src/db/schema.ts');
    await db
      .update(organizationMembers)
      .set({ role: 'viewer' })
      .where(eq(organizationMembers.userId, demoCtx.user.id));

    try {
      const viewerMutateRes = await fetch(`${baseUrl}/api/suppliers`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          name: 'Viewer Blocked Supplier',
          contactPerson: 'Test',
          email: 'viewer@test.in',
          phone: '+91 98200 00001',
          address: 'Mumbai',
          category: 'Fabrics',
          paymentTerms: 'Net 30',
          standardLeadTimeDays: 5,
        }),
      });
      assert.equal(viewerMutateRes.status, 403, 'Viewer role must receive 403 on POST /api/suppliers');
    } finally {
      await db
        .update(organizationMembers)
        .set({ role: 'admin' })
        .where(eq(organizationMembers.userId, demoCtx.user.id));
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

