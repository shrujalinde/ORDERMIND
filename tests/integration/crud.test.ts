import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { Server } from 'node:http';
import { apiRouter } from '../../src/server/routes/api.ts';
import { issueDemoEvaluatorToken } from '../../src/server/middleware/auth.ts';
import { pool, db } from '../../src/db/index.ts';
import {
  suppliers,
  materials,
  supplierBatches,
  orders,
  orderMaterialRequirements,
  batchAllocations,
  inventoryMovements,
  disruptions,
} from '../../src/db/schema.ts';
import { eq, inArray } from 'drizzle-orm';
import { calculateBatchAvailableQuantity } from '../../src/lib/utilities/impactEngine.ts';

async function startTestServer(): Promise<{
  server: Server;
  baseUrl: string;
  headers: Record<string, string>;
}> {
  const app = express();
  app.use(express.json());
  app.use('/api', apiRouter);

  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const token = issueDemoEvaluatorToken();
  return {
    server,
    baseUrl: `http://127.0.0.1:${port}`,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  };
}

async function apiJson(
  baseUrl: string,
  path: string,
  headers: Record<string, string>,
  init?: RequestInit
): Promise<{ status: number; body: any }> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...headers,
      ...(init?.headers || {}),
    },
  });
  const body = await res.json();
  return { status: res.status, body };
}

test('PostgreSQL CRUD Integration Suite: Suppliers, Materials, Batches, and Orders', async (t) => {
  const { server, baseUrl, headers } = await startTestServer();
  const suffix = Date.now().toString().slice(-6);

  let createdSupplierId = '';
  let tempDeleteSupplierId = '';
  let createdMaterial1Id = '';
  let createdMaterial2Id = '';
  let createdBatchRejectedId = '';
  let createdBatchApprovedId = '';
  let createdOrderId = '';

  t.after(async () => {
    try {
      const batchIds = [createdBatchRejectedId, createdBatchApprovedId].filter(Boolean);
      const matIds = [createdMaterial1Id, createdMaterial2Id].filter(Boolean);
      if (batchIds.length > 0) {
        await db.delete(disruptions).where(inArray(disruptions.batchId, batchIds));
        await db.delete(batchAllocations).where(inArray(batchAllocations.batchId, batchIds));
      }
      if (createdOrderId) {
        await db.delete(batchAllocations).where(eq(batchAllocations.orderId, createdOrderId));
        await db
          .delete(orderMaterialRequirements)
          .where(eq(orderMaterialRequirements.orderId, createdOrderId));
        await db.delete(orders).where(eq(orders.id, createdOrderId));
      }
      if (matIds.length > 0) {
        await db.delete(inventoryMovements).where(inArray(inventoryMovements.materialId, matIds));
      }
      if (batchIds.length > 0) {
        await db.delete(supplierBatches).where(inArray(supplierBatches.id, batchIds));
      }
      if (matIds.length > 0) {
        await db.delete(materials).where(inArray(materials.id, matIds));
      }
      if (createdSupplierId) {
        await db.delete(suppliers).where(eq(suppliers.id, createdSupplierId));
      }
    } catch {
      // Ignore cleanup errors
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  });

  await t.test('1. SUPPLIER MANAGEMENT: Add, edit, batch history, deactivate vs delete', async () => {
    // 1a. Create primary supplier
    const createRes = await apiJson(baseUrl, '/api/suppliers', headers, {
      method: 'POST',
      body: JSON.stringify({
        name: `Test Precision Mills ${suffix}`,
        contactPerson: 'Ananya Deshmukh',
        email: `ananya.${suffix}@precisionmills.in`,
        phone: '+91 98201 77112',
        address: 'Plot 42, MIDC Tarapur, Maharashtra',
        category: 'Woven Fabrics',
        paymentTerms: 'Net 30',
        standardLeadTimeDays: 7,
        notes: 'Automated integration test supplier',
        isActive: true,
        isAlternativeApproved: true,
        expediteCostPremiumPct: 10,
      }),
    });
    assert.equal(createRes.status, 201, `Create supplier failed: ${JSON.stringify(createRes.body)}`);
    createdSupplierId = createRes.body.id;
    assert.ok(createdSupplierId);

    // 1b. Edit supplier
    const patchRes = await apiJson(baseUrl, `/api/suppliers/${createdSupplierId}`, headers, {
      method: 'PATCH',
      body: JSON.stringify({
        standardLeadTimeDays: 5,
        paymentTerms: 'Net 45',
        contactPerson: 'Ananya Deshmukh (VP Ops)',
      }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.standardLeadTimeDays, 5);
    assert.equal(patchRes.body.paymentTerms, 'Net 45');

    // 1c. Create a temporary supplier with no batches and delete it permanently
    const tempRes = await apiJson(baseUrl, '/api/suppliers', headers, {
      method: 'POST',
      body: JSON.stringify({
        name: `Temp Disposable Supplier ${suffix}`,
        contactPerson: 'Rahul Verma',
        email: `rahul.${suffix}@temp.in`,
        phone: '+91 98111 22334',
        address: 'Sector 18, Gurugram',
        category: 'Packaging',
        paymentTerms: 'Net 15',
        standardLeadTimeDays: 4,
      }),
    });
    assert.equal(tempRes.status, 201);
    tempDeleteSupplierId = tempRes.body.id;

    const delTempRes = await apiJson(baseUrl, `/api/suppliers/${tempDeleteSupplierId}`, headers, {
      method: 'DELETE',
    });
    assert.equal(delTempRes.status, 200);
    assert.equal(delTempRes.body.deleted, true);
  });

  await t.test('2. MATERIAL MANAGEMENT: Create, edit, track available/reserved/rejected stock & low-stock alerts', async () => {
    // 2a. Create Material 1
    const mat1Res = await apiJson(baseUrl, '/api/materials', headers, {
      method: 'POST',
      body: JSON.stringify({
        name: `Mercerized Cotton Twill ${suffix}`,
        code: `MAT-TWL-${suffix}`,
        category: 'Woven Fabrics',
        description: 'High-density mercerized cotton twill',
        unitOfMeasurement: 'meters',
        standardUnitCost: 210,
        reorderLevel: 1500,
        qualityStatus: 'Approved',
      }),
    });
    assert.equal(mat1Res.status, 201, `Create material 1 failed: ${JSON.stringify(mat1Res.body)}`);
    createdMaterial1Id = mat1Res.body.id;

    // 2b. Create Material 2 (for multi-material BOM test)
    const mat2Res = await apiJson(baseUrl, '/api/materials', headers, {
      method: 'POST',
      body: JSON.stringify({
        name: `Corozo Nut Buttons ${suffix}`,
        code: `MAT-BTN-${suffix}`,
        category: 'Trims & Hardware',
        description: 'Natural corozo buttons',
        unitOfMeasurement: 'pieces',
        standardUnitCost: 4.5,
        reorderLevel: 5000,
        qualityStatus: 'Approved',
      }),
    });
    assert.equal(mat2Res.status, 201);
    createdMaterial2Id = mat2Res.body.id;

    // 2c. Edit Material 1 standard cost
    const editMatRes = await apiJson(baseUrl, `/api/materials/${createdMaterial1Id}`, headers, {
      method: 'PATCH',
      body: JSON.stringify({
        standardUnitCost: 225,
        reorderLevel: 1200,
      }),
    });
    assert.equal(editMatRes.status, 200);
    assert.equal(Number(editMatRes.body.standardUnitCost), 225);

    // 2d. Verify low-stock alert when available stock (0) < reorderLevel (1200)
    const listMatBefore = await apiJson(baseUrl, '/api/materials', headers);
    const mat1Before = listMatBefore.body.find((m: any) => m.id === createdMaterial1Id);
    assert.ok(mat1Before);
    assert.equal(mat1Before.isLowStock, true);

    // 2e. Record stock receipt (+8000) via transactions endpoint
    const txReceipt = await apiJson(
      baseUrl,
      `/api/materials/${createdMaterial2Id}/transactions`,
      headers,
      {
        method: 'POST',
        body: JSON.stringify({
          movementType: 'Receipt',
          quantityDelta: 8000,
          referenceNote: 'Initial warehouse cycle receipt',
        }),
      }
    );
    assert.equal(txReceipt.status, 201);

    const listMatAfterTx = await apiJson(baseUrl, '/api/materials', headers);
    const mat2AfterTx = listMatAfterTx.body.find((m: any) => m.id === createdMaterial2Id);
    assert.equal(mat2AfterTx.currentAvailableQuantity, 8000);
    assert.equal(mat2AfterTx.isLowStock, false);
  });

  await t.test('3. BATCH MANAGEMENT: Receive batches, record QA inspection, update availability, block rejected stock', async () => {
    // 3a. Receive Batch 1 (Pending inspection -> then Rejected)
    const batch1Res = await apiJson(baseUrl, '/api/batches', headers, {
      method: 'POST',
      body: JSON.stringify({
        batchReference: `BCH-REJ-${suffix}`,
        supplierId: createdSupplierId,
        materialId: createdMaterial1Id,
        quantityReceived: 1000,
        quantityRejected: 0,
        unitPurchaseCost: 220,
        receivedDate: '2026-12-08',
        expectedAvailabilityDate: '2026-12-10',
        actualAvailabilityDate: '2026-12-10',
        qualityInspectionStatus: 'Pending inspection',
        batchStatus: 'Received',
        notes: 'Awaiting lab test',
      }),
    });
    assert.equal(batch1Res.status, 201);
    createdBatchRejectedId = batch1Res.body.id;
    // Pending inspection batch must have 0 allocatable availableQuantity
    assert.equal(calculateBatchAvailableQuantity(batch1Res.body), 0);

    // 3b. Record Quality Inspection as Rejected and update availability date
    const qaRejectRes = await apiJson(
      baseUrl,
      `/api/batches/${createdBatchRejectedId}`,
      headers,
      {
        method: 'PATCH',
        body: JSON.stringify({
          qualityInspectionStatus: 'Rejected',
          quantityRejected: 1000,
          actualAvailabilityDate: '2026-12-14',
          batchStatus: 'Delayed',
        }),
      }
    );
    assert.equal(qaRejectRes.status, 200);
    assert.equal(qaRejectRes.body.qualityInspectionStatus, 'Rejected');
    assert.equal(calculateBatchAvailableQuantity(qaRejectRes.body), 0);
    assert.equal(Number(qaRejectRes.body.delayDays), 4);

    // 3c. Receive Batch 2 (Approved, 3000 meters available)
    const batch2Res = await apiJson(baseUrl, '/api/batches', headers, {
      method: 'POST',
      body: JSON.stringify({
        batchReference: `BCH-APP-${suffix}`,
        supplierId: createdSupplierId,
        materialId: createdMaterial1Id,
        quantityReceived: 3000,
        quantityRejected: 0,
        unitPurchaseCost: 225,
        receivedDate: '2026-12-08',
        expectedAvailabilityDate: '2026-12-10',
        actualAvailabilityDate: '2026-12-10',
        qualityInspectionStatus: 'Approved',
        batchStatus: 'Available',
        notes: 'Passed tensile test',
      }),
    });
    assert.equal(batch2Res.status, 201);
    createdBatchApprovedId = batch2Res.body.id;
    assert.equal(calculateBatchAvailableQuantity(batch2Res.body), 3000);

    // 3d. Verify Supplier Batch History and Material Batch History include both batches
    const suppliersList = await apiJson(baseUrl, '/api/suppliers', headers);
    const supRecord = suppliersList.body.find((s: any) => s.id === createdSupplierId);
    assert.ok(supRecord);
    assert.equal(supRecord.batches.length, 2);

    const materialsList = await apiJson(baseUrl, '/api/materials', headers);
    const matRecord = materialsList.body.find((m: any) => m.id === createdMaterial1Id);
    assert.ok(matRecord);
    assert.equal(matRecord.batches.length, 2);
    assert.equal(matRecord.currentAvailableQuantity, 3000);
    assert.equal(matRecord.rejectedQuantity, 1000);

    // Deactivating a supplier with batches should soft-deactivate rather than hard-delete
    const deactRes = await apiJson(baseUrl, `/api/suppliers/${createdSupplierId}`, headers, {
      method: 'DELETE',
    });
    assert.equal(deactRes.status, 200);
    assert.equal(deactRes.body.deactivated, true);
    assert.equal(deactRes.body.supplier.isActive, false);

    // Reactivate supplier
    await apiJson(baseUrl, `/api/suppliers/${createdSupplierId}`, headers, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: true }),
    });
  });

  await t.test('4. ORDER MANAGEMENT & QA OVER-RESERVATION: Multi-material BOM, edit BOM, block rejected allocation, flag over-reserved orders, cancel order', async () => {
    // 4a. Create Order with 2 BOM material requirements
    const createOrdRes = await apiJson(baseUrl, '/api/orders', headers, {
      method: 'POST',
      body: JSON.stringify({
        orderReference: `ORD-TEST-${suffix}`,
        customerName: 'Raymond Lifestyle Apparel',
        customerContact: 'sourcing@raymond.in',
        productName: '2,000 Executive Twill Trousers',
        productDescription: 'Export lot',
        orderedQuantity: 2000,
        sellingPricePerUnit: 950,
        orderDate: '2026-12-08',
        customerDeliveryDeadline: '2026-12-24',
        productionDurationDays: 6,
        priority: 'High',
        orderStatus: 'Confirmed',
        paymentTerms: 'Net 30',
        labourCost: 180000,
        overheadCost: 75000,
        shippingCost: 20000,
        lateDeliveryPenaltyPerDay: 25000,
        requirements: [
          { materialId: createdMaterial1Id, requiredQuantity: 2400 },
          { materialId: createdMaterial2Id, requiredQuantity: 4000 },
        ],
      }),
    });
    assert.equal(createOrdRes.status, 201, `Create order failed: ${JSON.stringify(createOrdRes.body)}`);
    createdOrderId = createOrdRes.body.id;

    // Fetch order details to get requirement IDs and verify financial details
    const ordersList1 = await apiJson(baseUrl, '/api/orders', headers);
    const ord1 = ordersList1.body.find((o: any) => o.id === createdOrderId);
    assert.ok(ord1);
    assert.equal(ord1.requirements.length, 2);
    assert.equal(ord1.financialSummary.revenue, 2000 * 950);

    const reqMat1 = ord1.requirements.find((r: any) => r.materialId === createdMaterial1Id);
    const reqMat2 = ord1.requirements.find((r: any) => r.materialId === createdMaterial2Id);
    assert.ok(reqMat1);
    assert.ok(reqMat2);

    // 4b. Attempt to allocate from Rejected Batch 1 -> MUST be blocked with HTTP 400
    const badAllocRes = await apiJson(baseUrl, '/api/allocations', headers, {
      method: 'POST',
      body: JSON.stringify({
        orderId: createdOrderId,
        orderRequirementId: reqMat1.id,
        batchId: createdBatchRejectedId,
        quantityToAllocate: 500,
      }),
    });
    assert.equal(badAllocRes.status, 400);

    // 4c. Allocate 2000 meters from Approved Batch 2 with idempotencyKey -> MUST succeed
    const idemKey = `idem-test-${suffix}-2000`;
    const goodAllocRes = await apiJson(baseUrl, '/api/allocations', headers, {
      method: 'POST',
      body: JSON.stringify({
        orderId: createdOrderId,
        orderRequirementId: reqMat1.id,
        batchId: createdBatchApprovedId,
        quantityToAllocate: 2000,
        idempotencyKey: idemKey,
      }),
    });
    assert.equal(goodAllocRes.status, 201);

    // 4c-ii. Submitting the exact same idempotencyKey a second time returns idempotentReplay: true and does NOT double-reserve stock
    const replayAllocRes = await apiJson(baseUrl, '/api/allocations', headers, {
      method: 'POST',
      body: JSON.stringify({
        orderId: createdOrderId,
        orderRequirementId: reqMat1.id,
        batchId: createdBatchApprovedId,
        quantityToAllocate: 2000,
        idempotencyKey: idemKey,
      }),
    });
    assert.equal(replayAllocRes.status, 200);
    assert.equal(replayAllocRes.body.idempotentReplay, true);

    // 4d. Edit Order: update unallocated BOM line (reqMat2) and increase allocated line (reqMat1)
    const editOrdRes = await apiJson(baseUrl, `/api/orders/${createdOrderId}`, headers, {
      method: 'PATCH',
      body: JSON.stringify({
        customerDeliveryDeadline: '2026-12-26',
        sellingPricePerUnit: 980,
        requirements: [
          { id: reqMat1.id, materialId: createdMaterial1Id, requiredQuantity: 2500 },
          { id: reqMat2.id, materialId: createdMaterial2Id, requiredQuantity: 4500 },
        ],
      }),
    });
    assert.equal(editOrdRes.status, 200);

    const ordersList2 = await apiJson(baseUrl, '/api/orders', headers);
    const ord2 = ordersList2.body.find((o: any) => o.id === createdOrderId);
    assert.equal(ord2.customerDeliveryDeadline, '2026-12-26');
    assert.equal(ord2.financialSummary.revenue, 2000 * 980);
    const updatedReq2 = ord2.requirements.find((r: any) => r.id === reqMat2.id);
    assert.equal(updatedReq2.requiredQuantity, 4500);

    // 4e. Record QA rejection of 1,500 meters on Approved Batch 2 (leaving 1,500 usable < 2,000 reserved)
    // Verify rejected stock is deducted and dependent order is automatically flagged at risk ('Delayed')
    const partialRejectRes = await apiJson(
      baseUrl,
      `/api/batches/${createdBatchApprovedId}`,
      headers,
      {
        method: 'PATCH',
        body: JSON.stringify({
          qualityInspectionStatus: 'Partially approved',
          quantityRejected: 1500,
        }),
      }
    );
    assert.equal(partialRejectRes.status, 200);

    const batchesListAfterQA = await apiJson(baseUrl, '/api/batches', headers);
    const batch2AfterQA = batchesListAfterQA.body.find((b: any) => b.id === createdBatchApprovedId);
    assert.equal(batch2AfterQA.isOverReserved, true);
    assert.equal(batch2AfterQA.overReservedShortfallQty, 500);

    const ordersList3 = await apiJson(baseUrl, '/api/orders', headers);
    const ord3 = ordersList3.body.find((o: any) => o.id === createdOrderId);
    assert.equal(ord3.orderStatus, 'Delayed');

    // 4f. Cancel Order and verify reserved batch stock is released
    const cancelRes = await apiJson(baseUrl, `/api/orders/${createdOrderId}`, headers, {
      method: 'PATCH',
      body: JSON.stringify({ orderStatus: 'Cancelled' }),
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.orderStatus, 'Cancelled');

    const batchesAfterCancel = await apiJson(baseUrl, '/api/batches', headers);
    const batch2AfterCancel = batchesAfterCancel.body.find(
      (b: any) => b.id === createdBatchApprovedId
    );
    assert.equal(batch2AfterCancel.reservedQuantity, 0);
    assert.equal(batch2AfterCancel.availableQuantity, 1500);
  });

  let extraOrderAId = '';
  let extraOrderBId = '';
  let extraOrderCId = '';
  let committedDocOrderId = '';

  await t.test(
    '5. MATERIAL DISTRIBUTION & ROW-LOCKED CONCURRENCY: Invalid material selection, insufficient quantity, and simultaneous Promise.all concurrent allocation',
    async () => {
      // Batch 2 currently has 1,500 available meters (3000 received - 1500 rejected - 0 reserved).
      // Create two competing orders (Order A and Order B) each needing 1,200 meters of createdMaterial1Id.
      const ordARes = await apiJson(baseUrl, '/api/orders', headers, {
        method: 'POST',
        body: JSON.stringify({
          orderReference: `ORD-CONC-A-${suffix}`,
          customerName: 'Aditya Birla Fashion',
          customerContact: 'sourcing@abfrl.in',
          productName: '1,000 Formal Blazers',
          productDescription: 'Concurrency test order A',
          orderedQuantity: 1000,
          sellingPricePerUnit: 1200,
          orderDate: '2026-12-08',
          customerDeliveryDeadline: '2026-12-20',
          productionDurationDays: 5,
          priority: 'Critical',
          orderStatus: 'Confirmed',
          paymentTerms: 'Net 30',
          labourCost: 90000,
          overheadCost: 40000,
          shippingCost: 15000,
          lateDeliveryPenaltyPerDay: 20000,
          requirements: [{ materialId: createdMaterial1Id, requiredQuantity: 1200 }],
        }),
      });
      assert.equal(ordARes.status, 201, `Create Order A failed: ${JSON.stringify(ordARes.body)}`);
      extraOrderAId = ordARes.body.id;

      const ordBRes = await apiJson(baseUrl, '/api/orders', headers, {
        method: 'POST',
        body: JSON.stringify({
          orderReference: `ORD-CONC-B-${suffix}`,
          customerName: 'Shoppers Stop Retail',
          customerContact: 'buying@shoppersstop.in',
          productName: '1,000 Chinos',
          productDescription: 'Concurrency test order B',
          orderedQuantity: 1000,
          sellingPricePerUnit: 850,
          orderDate: '2026-12-08',
          customerDeliveryDeadline: '2026-12-21',
          productionDurationDays: 5,
          priority: 'High',
          orderStatus: 'Confirmed',
          paymentTerms: 'Net 30',
          labourCost: 75000,
          overheadCost: 35000,
          shippingCost: 12000,
          lateDeliveryPenaltyPerDay: 15000,
          requirements: [
            { materialId: createdMaterial1Id, requiredQuantity: 1200 },
            { materialId: createdMaterial2Id, requiredQuantity: 2000 },
          ],
        }),
      });
      assert.equal(ordBRes.status, 201, `Create Order B failed: ${JSON.stringify(ordBRes.body)}`);
      extraOrderBId = ordBRes.body.id;

      const allOrders = await apiJson(baseUrl, '/api/orders', headers);
      const ordA = allOrders.body.find((o: any) => o.id === extraOrderAId);
      const ordB = allOrders.body.find((o: any) => o.id === extraOrderBId);
      const reqAMat1 = ordA.requirements.find((r: any) => r.materialId === createdMaterial1Id);
      const reqBMat1 = ordB.requirements.find((r: any) => r.materialId === createdMaterial1Id);
      const reqBMat2 = ordB.requirements.find((r: any) => r.materialId === createdMaterial2Id);

      // 5a. Invalid material selection: try allocating createdBatchApprovedId (Material 1) to reqBMat2 (Material 2)
      const invalidMatRes = await apiJson(baseUrl, '/api/allocations', headers, {
        method: 'POST',
        body: JSON.stringify({
          orderId: extraOrderBId,
          orderRequirementId: reqBMat2.id,
          batchId: createdBatchApprovedId,
          quantityToAllocate: 100,
        }),
      });
      assert.equal(invalidMatRes.status, 400);
      assert.match(invalidMatRes.body.error, /Material mismatch/i);

      // 5b. Insufficient quantity: try allocating 1,800 (> 1,500 available)
      await apiJson(baseUrl, `/api/orders/${extraOrderAId}`, headers, {
        method: 'PATCH',
        body: JSON.stringify({
          requirements: [{ id: reqAMat1.id, materialId: createdMaterial1Id, requiredQuantity: 2000 }],
        }),
      });
      const insuffRes = await apiJson(baseUrl, '/api/allocations', headers, {
        method: 'POST',
        body: JSON.stringify({
          orderId: extraOrderAId,
          orderRequirementId: reqAMat1.id,
          batchId: createdBatchApprovedId,
          quantityToAllocate: 1800,
        }),
      });
      assert.equal(insuffRes.status, 400);
      assert.match(insuffRes.body.error, /Insufficient batch stock/i);

      // 5c. Concurrent allocation under PostgreSQL FOR UPDATE row locking:
      // Batch has 1,500 available. Fire two simultaneous POST /api/allocations for 1,000 each via Promise.all.
      // Only ONE can succeed (reserving 1,000 and leaving 500 available); the second MUST fail with 400 Insufficient batch stock.
      const [conc1, conc2] = await Promise.all([
        apiJson(baseUrl, '/api/allocations', headers, {
          method: 'POST',
          body: JSON.stringify({
            orderId: extraOrderAId,
            orderRequirementId: reqAMat1.id,
            batchId: createdBatchApprovedId,
            quantityToAllocate: 1000,
          }),
        }),
        apiJson(baseUrl, '/api/allocations', headers, {
          method: 'POST',
          body: JSON.stringify({
            orderId: extraOrderBId,
            orderRequirementId: reqBMat1.id,
            batchId: createdBatchApprovedId,
            quantityToAllocate: 1000,
          }),
        }),
      ]);

      const statuses = [conc1.status, conc2.status].sort();
      assert.deepEqual(
        statuses,
        [201, 400],
        `Expected one 201 and one 400 in concurrent allocation, got ${statuses}`
      );

      // Verify remaining batch balance is 500 (never negative, never over-allocated)
      const batchesCheck = await apiJson(baseUrl, '/api/batches', headers);
      const lockedBatch = batchesCheck.body.find((b: any) => b.id === createdBatchApprovedId);
      assert.equal(lockedBatch.reservedQuantity, 1000);
      assert.equal(lockedBatch.availableQuantity, 500);
      assert.ok(lockedBatch.availableQuantity >= 0);
    }
  );

  await t.test(
    '6. ORDER IMPACT ENGINE (SHARED BATCH AFFECTING >= 3 ORDERS) & HUMAN-REVIEWED DOCUMENT TO ORDER COMMIT',
    async () => {
      // 6a. Create a 3rd active order (Order C) and allocate from createdBatchApprovedId so 3 orders share the same batch
      await apiJson(baseUrl, `/api/batches/${createdBatchApprovedId}`, headers, {
        method: 'PATCH',
        body: JSON.stringify({
          qualityInspectionStatus: 'Approved',
          quantityRejected: 0,
        }),
      });

      const ordCRes = await apiJson(baseUrl, '/api/orders', headers, {
        method: 'POST',
        body: JSON.stringify({
          orderReference: `ORD-CONC-C-${suffix}`,
          customerName: 'Trent Westside Retail',
          customerContact: 'apparel@trent-tata.com',
          productName: '800 Twill Jackets',
          productDescription: 'Shared batch test order C',
          orderedQuantity: 800,
          sellingPricePerUnit: 1400,
          orderDate: '2026-12-08',
          customerDeliveryDeadline: '2026-12-19',
          productionDurationDays: 6,
          priority: 'High',
          orderStatus: 'Confirmed',
          paymentTerms: 'Net 30',
          labourCost: 70000,
          overheadCost: 30000,
          shippingCost: 10000,
          lateDeliveryPenaltyPerDay: 18000,
          requirements: [{ materialId: createdMaterial1Id, requiredQuantity: 800 }],
        }),
      });
      assert.equal(ordCRes.status, 201, `Create Order C failed: ${JSON.stringify(ordCRes.body)}`);
      extraOrderCId = ordCRes.body.id;

      const allOrders = await apiJson(baseUrl, '/api/orders', headers);
      const ordA = allOrders.body.find((o: any) => o.id === extraOrderAId);
      const ordB = allOrders.body.find((o: any) => o.id === extraOrderBId);
      const ordC = allOrders.body.find((o: any) => o.id === extraOrderCId);

      const reqAMat1 = ordA.requirements.find((r: any) => r.materialId === createdMaterial1Id);
      const reqBMat1 = ordB.requirements.find((r: any) => r.materialId === createdMaterial1Id);
      const reqCMat1 = ordC.requirements.find((r: any) => r.materialId === createdMaterial1Id);

      // Ensure all 3 orders (A, B, C) have active reservations on createdBatchApprovedId
      if (reqAMat1.allocatedQuantity === 0) {
        const resA = await apiJson(baseUrl, '/api/allocations', headers, {
          method: 'POST',
          body: JSON.stringify({
            orderId: extraOrderAId,
            orderRequirementId: reqAMat1.id,
            batchId: createdBatchApprovedId,
            quantityToAllocate: 600,
          }),
        });
        assert.equal(resA.status, 201);
      }
      if (reqBMat1.allocatedQuantity === 0) {
        const resB = await apiJson(baseUrl, '/api/allocations', headers, {
          method: 'POST',
          body: JSON.stringify({
            orderId: extraOrderBId,
            orderRequirementId: reqBMat1.id,
            batchId: createdBatchApprovedId,
            quantityToAllocate: 600,
          }),
        });
        assert.equal(resB.status, 201);
      }
      const resC = await apiJson(baseUrl, '/api/allocations', headers, {
        method: 'POST',
        body: JSON.stringify({
          orderId: extraOrderCId,
          orderRequirementId: reqCMat1.id,
          batchId: createdBatchApprovedId,
          quantityToAllocate: 500,
        }),
      });
      assert.equal(resC.status, 201);

      // Log a 7-day Supplier Delay + 10% Procurement Price Increase disruption on createdBatchApprovedId
      const disRes = await apiJson(baseUrl, '/api/disruptions', headers, {
        method: 'POST',
        body: JSON.stringify({
          title: `Shared Batch 3-Order Delay Test ${suffix}`,
          disruptionType: 'Supplier delay',
          severity: 'Critical',
          batchId: createdBatchApprovedId,
          delayDays: 7,
          shortageQuantity: 0,
          rejectedQuantity: 0,
          priceIncreasePct: 10,
          detectedDate: '2026-12-08',
        }),
      });
      assert.equal(disRes.status, 201);

      const impact = disRes.body.impact;
      assert.ok(impact);
      assert.ok(
        impact.affectedOrders.length >= 3,
        `Expected shared batch disruption to affect at least 3 customer orders, got ${impact.affectedOrders.length}`
      );
      assert.equal(impact.directlyAffectedOrdersCount, 3);
      assert.ok(impact.maxDeliveryDelayDays >= 7);
      assert.ok(impact.totalProfitReduction > 0);
      assert.ok(impact.graphNodes.length >= 10);
      assert.ok(impact.graphEdges.length >= 9);

      // 6b. Human-reviewed Document -> Commit Confirmed Order to PostgreSQL with source document reference in audit_logs
      const docsRes = await apiJson(baseUrl, '/api/documents', headers);
      assert.equal(docsRes.status, 200);
      assert.ok(docsRes.body.length > 0);
      const targetDoc = docsRes.body[0];
      const originalExtractedJson = targetDoc.extractedJson;

      const commitRes = await apiJson(
        baseUrl,
        `/api/documents/${targetDoc.id}/commit-order`,
        headers,
        {
          method: 'POST',
          body: JSON.stringify({
            customerName: 'Lifestyle International Pvt Ltd',
            orderReference: `ORD-PO-${suffix}`,
            productName: '1,500 Verified Poplin Dress Shirts',
            orderedQuantity: 1500,
            sellingPricePerUnit: 720,
            paymentTerms: 'Net 30',
            customerDeliveryDeadline: '2026-12-27',
            sourceReference: 'verified_lifestyle_po_2026.pdf · Page 1',
            materialId: createdMaterial1Id,
            requiredQuantity: 2250,
          }),
        }
      );
      assert.equal(commitRes.status, 201);
      assert.equal(commitRes.body.document.reviewStatus, 'Approved');
      assert.equal(commitRes.body.order.orderReference, `ORD-PO-${suffix}`);
      committedDocOrderId = commitRes.body.order.id;

      // Verify source document reference was recorded in audit_logs
      const logsRes = await apiJson(baseUrl, '/api/audit-logs', headers);
      assert.equal(logsRes.status, 200);
      const commitLog = logsRes.body.find(
        (l: any) =>
          l.action === 'COMMIT_DOCUMENT_TO_ORDER' && l.entityReference === `ORD-PO-${suffix}`
      );
      assert.ok(commitLog, 'Expected COMMIT_DOCUMENT_TO_ORDER audit log with source document reference');
      assert.match(commitLog.details, /verified_lifestyle_po_2026\.pdf/);

      // Restore original document extractedJson so the seeded demo document remains untouched
      await apiJson(baseUrl, `/api/documents/${targetDoc.id}/review`, headers, {
        method: 'PATCH',
        body: JSON.stringify({
          reviewStatus: 'Approved',
          extractedJson: originalExtractedJson,
        }),
      });

      // Clean up extra orders created in tests 5 and 6
      const extraOrdIds = [extraOrderAId, extraOrderBId, extraOrderCId, committedDocOrderId].filter(
        Boolean
      );
      if (extraOrdIds.length > 0) {
        await db.delete(batchAllocations).where(inArray(batchAllocations.orderId, extraOrdIds));
        await db
          .delete(orderMaterialRequirements)
          .where(inArray(orderMaterialRequirements.orderId, extraOrdIds));
        await db.delete(orders).where(inArray(orders.id, extraOrdIds));
      }
    }
  );
});
