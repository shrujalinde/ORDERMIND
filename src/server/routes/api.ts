import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  suppliers,
  materials,
  supplierBatches,
  orders,
  orderMaterialRequirements,
  batchAllocations,
  inventoryMovements,
  disruptions,
  recoveryScenarios,
  scenarioActions,
  documents,
  auditLogs,
} from '../../db/schema.ts';
import {
  requireAuth,
  requireRole,
  createRateLimiter,
  issueDemoEvaluatorToken,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { isDemoSessionEnabled } from '../config/env.ts';
import { ensureOrganizationSeeded } from '../database/seed.ts';
import {
  SupplierInputSchema,
  MaterialInputSchema,
  StockTransactionInputSchema,
  BatchInputSchema,
  OrderInputSchema,
  OrderRequirementInputSchema,
  AllocationInputSchema,
  AllocationReleaseSchema,
  DisruptionInputSchema,
} from '../../lib/validation/schemas.ts';
import {
  calculateBatchAvailableQuantity,
  validateAllocationRequest,
  propagateDisruptionImpact,
  reconcileWorkspaceInventory,
} from '../../lib/utilities/impactEngine.ts';
import {
  calculateOrderFinancials,
  calculateCashFlowSchedule,
  addDaysIso,
  diffDaysIso,
  safeAdd,
  safeSubtract,
} from '../../lib/utilities/financialEngine.ts';
import { evaluateRecoveryScenarios } from '../../lib/utilities/recoveryEngine.ts';
import {
  extractDocumentWithGemini,
  explainRecoveryScenariosWithGemini,
  validatePdfUpload,
} from '../../lib/gemini/geminiService.ts';

export const apiRouter = Router();

const authRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60 });
const apiRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 120 });
const aiRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 });
const allocationIdempotencyCache = new Map<string, { createdAt: number; payload: any }>();

// Public endpoint to issue an authenticated Synthetic Demo Evaluator session token
apiRouter.post('/auth/demo-session', authRateLimiter, async (_req, res) => {
  try {
    if (!isDemoSessionEnabled()) {
      return res.status(403).json({
        error: 'Synthetic demo session is disabled in this environment.',
      });
    }
    const token = issueDemoEvaluatorToken();
    return res.json({ token });
  } catch (error) {
    console.error('Error issuing demo session token:', error);
    return res.status(500).json({ error: 'Failed to create demo session.' });
  }
});

// Apply shared limiter to authenticated API surface to protect auth + downstream handlers
apiRouter.use(apiRateLimiter);

// Require server-verified authentication & organization resolution for all routes below
// Explicitly rate-limit auth checks to protect authorization middleware from abuse
apiRouter.use(authRateLimiter, requireAuth);

apiRouter.get('/auth/session', (req: AuthenticatedRequest, res) => {
  return res.json({
    user: req.user,
    organization: req.organization,
  });
});

// Helper to load all workspace domain entities for deterministic engines
async function loadWorkspaceDomainData(organizationId: string) {
  try {
    const [
      supplierRows,
      materialRows,
      batchRows,
      orderRows,
      reqRows,
      allocRows,
      disruptionRows,
      movementRows,
    ] = await Promise.all([
      db
        .select()
        .from(suppliers)
        .where(eq(suppliers.organizationId, organizationId))
        .orderBy(desc(suppliers.createdAt)),
      db
        .select()
        .from(materials)
        .where(eq(materials.organizationId, organizationId))
        .orderBy(materials.code),
      db
        .select()
        .from(supplierBatches)
        .where(eq(supplierBatches.organizationId, organizationId))
        .orderBy(supplierBatches.batchReference),
      db
        .select()
        .from(orders)
        .where(eq(orders.organizationId, organizationId))
        .orderBy(orders.orderReference),
      db
        .select()
        .from(orderMaterialRequirements)
        .where(eq(orderMaterialRequirements.organizationId, organizationId)),
      db
        .select()
        .from(batchAllocations)
        .where(eq(batchAllocations.organizationId, organizationId))
        .orderBy(desc(batchAllocations.createdAt)),
      db
        .select()
        .from(disruptions)
        .where(eq(disruptions.organizationId, organizationId))
        .orderBy(desc(disruptions.createdAt)),
      db
        .select()
        .from(inventoryMovements)
        .where(eq(inventoryMovements.organizationId, organizationId))
        .orderBy(desc(inventoryMovements.createdAt)),
    ]);

    return {
      supplierRows,
      materialRows,
      batchRows,
      orderRows,
      reqRows,
      allocRows,
      disruptionRows,
      movementRows,
    };
  } catch (error) {
    console.error('Database query failed in loadWorkspaceDomainData:', error);
    throw new Error('Database query failed while loading workspace records.', { cause: error });
  }
}

// ============================================================================
// 1. DASHBOARD SUMMARY (GET /api/dashboard/summary)
// ============================================================================
apiRouter.get('/dashboard/summary', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const data = await loadWorkspaceDomainData(orgId);

    const supplierMap = new Map(data.supplierRows.map((s) => [s.id, s]));
    const materialMap = new Map(data.materialRows.map((m) => [m.id, m]));

    // Calculate live order financials & schedule status from actual DB records
    const orderSummaries = data.orderRows
      .filter((o) => o.orderStatus !== 'Cancelled')
      .map((o) => {
        const oReqs = data.reqRows.filter((r) => r.orderId === o.id);
        const oAllocs = data.allocRows.filter(
          (a) => a.orderId === o.id && a.allocationStatus === 'Reserved'
        );

        let latestReadyDate = o.orderDate;
        for (const alloc of oAllocs) {
          const b = data.batchRows.find((batch) => batch.id === alloc.batchId);
          if (b && b.actualAvailabilityDate > latestReadyDate) {
            latestReadyDate = b.actualAvailabilityDate;
          }
        }
        const projectedCompletion =
          o.projectedCompletionDate || addDaysIso(latestReadyDate, o.productionDurationDays);

        return calculateOrderFinancials({
          orderId: o.id,
          orderReference: o.orderReference,
          productName: o.productName,
          customerName: o.customerName,
          orderedQuantity: Number(o.orderedQuantity),
          sellingPricePerUnit: Number(o.sellingPricePerUnit),
          labourCost: Number(o.labourCost),
          overheadCost: Number(o.overheadCost),
          shippingCost: Number(o.shippingCost),
          lateDeliveryPenaltyPerDay: Number(o.lateDeliveryPenaltyPerDay),
          additionalDisruptionCost: Number(o.additionalDisruptionCost),
          customerDeliveryDeadline: o.customerDeliveryDeadline,
          projectedCompletionDate: projectedCompletion,
          allocations: oAllocs.map((a) => {
            const mat = materialMap.get(a.materialId);
            return {
              allocatedQuantity: Number(a.allocatedQuantity),
              actualUnitCost: Number(a.unitCostSnapshot),
              standardUnitCost: mat ? Number(mat.standardUnitCost) : Number(a.unitCostSnapshot),
            };
          }),
          requirements: oReqs.map((r) => {
            const mat = materialMap.get(r.materialId);
            return {
              requiredQuantity: Number(r.requiredQuantity),
              allocatedQuantity: Number(r.allocatedQuantity),
              standardUnitCost: mat ? Number(mat.standardUnitCost) : 0,
            };
          }),
        });
      });

    const totalActiveOrders = orderSummaries.length;
    const ordersAtRisk = orderSummaries.filter((o) => o.isAtRisk).length;

    // On-time delivery percentage based on recorded batches
    const totalBatches = data.batchRows.length;
    const onTimeBatches = data.batchRows.filter(
      (b) => b.actualAvailabilityDate <= b.expectedAvailabilityDate && b.delayDays === 0
    ).length;
    const onTimeDeliveryPct =
      totalBatches > 0 ? Number(((onTimeBatches / totalBatches) * 100).toFixed(1)) : 100;

    const pendingQualityInspections = data.batchRows.filter(
      (b) => b.qualityInspectionStatus === 'Pending inspection'
    ).length;

    const totalExpectedRevenue = orderSummaries.reduce(
      (sum, o) => safeAdd(sum, o.revenue),
      0
    );
    const estimatedGrossProfit = orderSummaries.reduce(
      (sum, o) => safeAdd(sum, o.revisedEstimatedProfit),
      0
    );
    const originalGrossProfit = orderSummaries.reduce(
      (sum, o) => safeAdd(sum, o.originalEstimatedProfit),
      0
    );

    const cashFlow = calculateCashFlowSchedule({
      orders: data.orderRows
        .filter((o) => o.orderStatus !== 'Cancelled')
        .map((o) => {
          const fin = orderSummaries.find((s) => s.orderId === o.id);
          return {
            orderReference: o.orderReference,
            productName: o.productName,
            orderDate: o.orderDate,
            projectedCompletionDate:
              o.projectedCompletionDate ||
              addDaysIso(o.orderDate, o.productionDurationDays + 5),
            paymentTerms: o.paymentTerms,
            revenue: fin ? fin.revenue : 0,
            labourCost: Number(o.labourCost),
            overheadCost: Number(o.overheadCost),
            shippingCost: Number(o.shippingCost),
            lateDeliveryPenalty: fin ? fin.lateDeliveryPenalty : 0,
            additionalDisruptionCost: Number(o.additionalDisruptionCost),
          };
        }),
      batches: data.batchRows.map((b) => {
        const sup = supplierMap.get(b.supplierId);
        return {
          batchReference: b.batchReference,
          receivedDate: b.receivedDate,
          supplierPaymentTerms: sup ? sup.paymentTerms : 'Net 30',
          quantityReceived: Number(b.quantityReceived),
          unitPurchaseCost: Number(b.unitPurchaseCost),
        };
      }),
    });

    // Material availability summary
    const materialAvailabilityChart = data.materialRows.map((m) => ({
      code: m.code,
      name: m.name.replace(' (Synthetic)', ''),
      unit: m.unitOfMeasurement,
      available: Number(m.currentAvailableQuantity),
      reserved: Number(m.reservedQuantity),
      reorderLevel: Number(m.reorderLevel),
      isLowStock: Number(m.currentAvailableQuantity) < Number(m.reorderLevel),
    }));

    // Supplier performance chart from recorded batch history (null if 0 batches — never fabricate 100%)
    const supplierPerformanceChart = data.supplierRows.map((s) => {
      const sBatches = data.batchRows.filter((b) => b.supplierId === s.id);
      const sOnTime = sBatches.filter(
        (b) => b.delayDays === 0 && b.actualAvailabilityDate <= b.expectedAvailabilityDate
      ).length;
      const rate =
        sBatches.length > 0 ? Number(((sOnTime / sBatches.length) * 100).toFixed(1)) : null;
      const totalApprovedUnits = sBatches.reduce(
        (acc, b) => acc + Math.max(0, Number(b.quantityReceived) - Number(b.quantityRejected)),
        0
      );
      return {
        supplierName: s.name.replace(' (Synthetic)', ''),
        onTimeRatePct: rate,
        performanceStatus:
          rate === null
            ? 'Insufficient history'
            : rate >= 95
              ? 'Reliable'
              : rate >= 80
                ? 'Monitor'
                : 'Delayed Risk',
        batchesCount: sBatches.length,
        leadTimeDays: s.standardLeadTimeDays,
        totalApprovedUnits,
      };
    });

    // Order status breakdown chart
    const statusMap = new Map<string, number>();
    for (const o of data.orderRows) {
      statusMap.set(o.orderStatus, (statusMap.get(o.orderStatus) || 0) + 1);
    }
    const orderStatusChart = Array.from(statusMap.entries()).map(([status, count]) => ({
      status,
      count,
    }));

    const auditRows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.organizationId, orgId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(8);

    return res.json({
      kpis: {
        totalActiveOrders,
        ordersAtRisk,
        onTimeDeliveryPct,
        totalSupplierBatches: totalBatches,
        lowStockMaterialsCount: materialAvailabilityChart.filter((m) => m.isLowStock).length,
        totalMaterialsCount: data.materialRows.length,
        pendingQualityInspections,
        totalExpectedRevenue,
        originalGrossProfit,
        estimatedGrossProfit,
        peakFundingRequirement: cashFlow.peakFundingRequirement,
        activeDisruptionsCount: data.disruptionRows.filter((d) => d.status === 'Active').length,
      },
      orderStatusChart,
      supplierPerformanceChart,
      materialAvailabilityChart,
      recentDisruptions: data.disruptionRows.map((d) => ({
        ...d,
        batchReference: data.batchRows.find((b) => b.id === d.batchId)?.batchReference,
        supplierName: d.supplierId ? supplierMap.get(d.supplierId)?.name : undefined,
      })),
      upcomingDeliveries: data.orderRows
        .filter((o) => o.orderStatus !== 'Cancelled')
        .map((o) => {
          const fin = orderSummaries.find((s) => s.orderId === o.id);
          return {
            id: o.id,
            orderReference: o.orderReference,
            customerName: o.customerName,
            productName: o.productName,
            orderedQuantity: Number(o.orderedQuantity),
            deadline: o.customerDeliveryDeadline,
            projectedCompletionDate: o.projectedCompletionDate,
            priority: o.priority,
            status: o.orderStatus,
            lateDays: fin?.lateDays || 0,
            latePenalty: fin?.lateDeliveryPenalty || 0,
            revisedProfit: fin?.revisedEstimatedProfit || 0,
            isAtRisk: fin?.isAtRisk || false,
          };
        }),
      recentActivity: auditRows,
    });
  } catch (error: any) {
    console.error('Error in GET /api/dashboard/summary:', error);
    return res.status(500).json({ error: error.message || 'Failed to load dashboard summary.' });
  }
});

// ============================================================================
// 2. SUPPLIER MANAGEMENT CRUD (GET/POST/PATCH/DELETE /api/suppliers)
// ============================================================================
apiRouter.get('/suppliers', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const data = await loadWorkspaceDomainData(orgId);
    const materialMap = new Map(data.materialRows.map((m) => [m.id, m]));

    const enrichedSuppliers = data.supplierRows.map((s) => {
      const sBatches = data.batchRows.filter((b) => b.supplierId === s.id);
      const onTimeCount = sBatches.filter(
        (b) => b.delayDays === 0 && b.actualAvailabilityDate <= b.expectedAvailabilityDate
      ).length;
      const onTimeRatePct =
        sBatches.length > 0 ? Number(((onTimeCount / sBatches.length) * 100).toFixed(1)) : null;
      const performanceStatus =
        onTimeRatePct === null
          ? 'Insufficient history'
          : onTimeRatePct >= 95
            ? 'Reliable'
            : onTimeRatePct >= 80
              ? 'Monitor'
              : 'Delayed Risk';

      const batchIds = new Set(sBatches.map((b) => b.id));
      const delayedBatchIds = new Set(
        sBatches.filter((b) => b.delayDays > 0 || b.batchStatus === 'Delayed').map((b) => b.id)
      );
      const affectedOrderIds = new Set(
        data.allocRows
          .filter((a) => delayedBatchIds.has(a.batchId) && a.allocationStatus === 'Reserved')
          .map((a) => a.orderId)
      );

      return {
        ...s,
        expediteCostPremiumPct: Number(s.expediteCostPremiumPct),
        batchesCount: sBatches.length,
        onTimeRatePct,
        performanceStatus,
        totalSuppliedQty: sBatches.reduce((sum, b) => sum + Number(b.quantityReceived), 0),
        outstandingDeliveries: sBatches.filter(
          (b) => b.batchStatus === 'Expected' || b.batchStatus === 'Delayed'
        ).length,
        affectedOrdersCount: affectedOrderIds.size,
        batches: sBatches.map((b) => {
          const mat = materialMap.get(b.materialId);
          return {
            id: b.id,
            batchReference: b.batchReference,
            materialId: b.materialId,
            materialName: mat?.name || 'Material',
            materialCode: mat?.code || '',
            unitOfMeasurement: mat?.unitOfMeasurement || 'units',
            unitPurchaseCost: Number(b.unitPurchaseCost),
            quantityReceived: Number(b.quantityReceived),
            quantityRejected: Number(b.quantityRejected),
            reservedQuantity: Number(b.reservedQuantity),
            availableQuantity: calculateBatchAvailableQuantity(b),
            receivedDate: b.receivedDate,
            expectedAvailabilityDate: b.expectedAvailabilityDate,
            actualAvailabilityDate: b.actualAvailabilityDate,
            delayDays: b.delayDays,
            batchStatus: b.batchStatus,
            qualityInspectionStatus: b.qualityInspectionStatus,
          };
        }),
        affectedOrders: data.orderRows
          .filter((o) => affectedOrderIds.has(o.id))
          .map((o) => ({
            id: o.id,
            orderReference: o.orderReference,
            productName: o.productName,
            customerName: o.customerName,
            customerDeliveryDeadline: o.customerDeliveryDeadline,
          })),
        linkedOrderCount: new Set(
          data.allocRows.filter((a) => batchIds.has(a.batchId)).map((a) => a.orderId)
        ).size,
      };
    });

    return res.json(enrichedSuppliers);
  } catch (error: any) {
    console.error('Failed to fetch suppliers:', error);
    return res.status(500).json({ error: 'Failed to fetch suppliers.' });
  }
});

apiRouter.post('/suppliers', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = SupplierInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const orgId = req.organization!.id;
    const v = parsed.data;

    // Prevent duplicate supplier names within the organization
    const existingWithSameName = await db
      .select({ id: suppliers.id, name: suppliers.name })
      .from(suppliers)
      .where(eq(suppliers.organizationId, orgId));

    if (
      existingWithSameName.some(
        (s) => s.name.trim().toLowerCase() === v.name.trim().toLowerCase()
      )
    ) {
      return res.status(409).json({
        error: `A supplier named "${v.name}" already exists in this workspace.`,
      });
    }

    const inserted = await db
      .insert(suppliers)
      .values({
        organizationId: orgId,
        name: v.name,
        contactPerson: v.contactPerson,
        email: v.email,
        phone: v.phone,
        address: v.address,
        category: v.category,
        paymentTerms: v.paymentTerms,
        standardLeadTimeDays: v.standardLeadTimeDays,
        notes: v.notes,
        isActive: v.isActive,
        isAlternativeApproved: v.isAlternativeApproved,
        expediteCostPremiumPct: v.expediteCostPremiumPct.toFixed(2),
      })
      .returning();

    await db.insert(auditLogs).values({
      organizationId: orgId,
      actorEmail: req.user!.email,
      action: 'CREATE_SUPPLIER',
      entityType: 'Supplier',
      entityReference: inserted[0].name,
      details: `Added supplier ${inserted[0].name} (${inserted[0].category}, lead time ${inserted[0].standardLeadTimeDays}d).`,
    });

    return res.status(201).json(inserted[0]);
  } catch (error: any) {
    console.error('Failed to create supplier:', error);
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'Supplier with this name already exists in workspace.' });
    }
    return res.status(500).json({ error: 'Failed to create supplier.' });
  }
});

apiRouter.patch('/suppliers/:id', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = SupplierInputSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const orgId = req.organization!.id;
    const supplierId = req.params.id;
    const v = parsed.data;

    const updatePayload: Record<string, unknown> = { updatedAt: new Date() };
    if (v.name !== undefined) updatePayload.name = v.name;
    if (v.contactPerson !== undefined) updatePayload.contactPerson = v.contactPerson;
    if (v.email !== undefined) updatePayload.email = v.email;
    if (v.phone !== undefined) updatePayload.phone = v.phone;
    if (v.address !== undefined) updatePayload.address = v.address;
    if (v.category !== undefined) updatePayload.category = v.category;
    if (v.paymentTerms !== undefined) updatePayload.paymentTerms = v.paymentTerms;
    if (v.standardLeadTimeDays !== undefined)
      updatePayload.standardLeadTimeDays = v.standardLeadTimeDays;
    if (v.notes !== undefined) updatePayload.notes = v.notes;
    if (v.isActive !== undefined) updatePayload.isActive = v.isActive;
    if (v.isAlternativeApproved !== undefined)
      updatePayload.isAlternativeApproved = v.isAlternativeApproved;
    if (v.expediteCostPremiumPct !== undefined)
      updatePayload.expediteCostPremiumPct = v.expediteCostPremiumPct.toFixed(2);

    const updated = await db
      .update(suppliers)
      .set(updatePayload)
      .where(and(eq(suppliers.id, supplierId), eq(suppliers.organizationId, orgId)))
      .returning();

    if (updated.length === 0) {
      return res.status(404).json({ error: 'Supplier not found in workspace.' });
    }

    return res.json(updated[0]);
  } catch (error: any) {
    console.error('Failed to update supplier:', error);
    return res.status(500).json({ error: 'Failed to update supplier.' });
  }
});

apiRouter.delete('/suppliers/:id', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const supplierId = req.params.id;

    // Check if supplier has batches; if so, deactivate safely instead of breaking FK constraints
    const linkedBatches = await db
      .select({ id: supplierBatches.id })
      .from(supplierBatches)
      .where(
        and(eq(supplierBatches.supplierId, supplierId), eq(supplierBatches.organizationId, orgId))
      )
      .limit(1);

    if (linkedBatches.length > 0) {
      const deactivated = await db
        .update(suppliers)
        .set({ isActive: false, updatedAt: new Date() })
        .where(and(eq(suppliers.id, supplierId), eq(suppliers.organizationId, orgId)))
        .returning();
      return res.json({
        deactivated: true,
        supplier: deactivated[0],
        message: 'Supplier has historical batches and has been marked inactive.',
      });
    }

    const deleted = await db
      .delete(suppliers)
      .where(and(eq(suppliers.id, supplierId), eq(suppliers.organizationId, orgId)))
      .returning();

    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Supplier not found.' });
    }

    return res.json({ deleted: true, supplier: deleted[0] });
  } catch (error: any) {
    console.error('Failed to delete supplier:', error);
    return res.status(500).json({ error: 'Failed to delete supplier.' });
  }
});

// ============================================================================
// 3. MATERIALS & INVENTORY CRUD (GET/POST/PATCH/DELETE /api/materials)
// ============================================================================
apiRouter.get('/materials', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const data = await loadWorkspaceDomainData(orgId);
    const supplierMap = new Map(data.supplierRows.map((s) => [s.id, s]));

    const enrichedMaterials = data.materialRows.map((m) => {
      const mBatches = data.batchRows.filter((b) => b.materialId === m.id);
      const mReqs = data.reqRows.filter((r) => r.materialId === m.id);
      const mMovements = data.movementRows.filter((mv) => mv.materialId === m.id);

      // Compute available, reserved, and rejected from active batches & movements
      const batchComputedAvailable = mBatches.reduce(
        (sum, b) => sum + calculateBatchAvailableQuantity(b),
        0
      );
      const batchComputedReserved = mBatches.reduce(
        (sum, b) => sum + Number(b.reservedQuantity),
        0
      );
      const batchComputedRejected = mBatches.reduce(
        (sum, b) => sum + Number(b.quantityRejected),
        0
      );

      const currentAvailableQuantity =
        mBatches.length > 0 ? batchComputedAvailable : Number(m.currentAvailableQuantity);
      const reservedQuantity =
        mBatches.length > 0 ? batchComputedReserved : Number(m.reservedQuantity);
      const rejectedQuantity =
        mBatches.length > 0 ? batchComputedRejected : Number(m.rejectedQuantity);

      return {
        ...m,
        standardUnitCost: Number(m.standardUnitCost),
        reorderLevel: Number(m.reorderLevel),
        currentAvailableQuantity,
        reservedQuantity,
        rejectedQuantity,
        alternativeUnitCost: m.alternativeUnitCost ? Number(m.alternativeUnitCost) : null,
        isLowStock: currentAvailableQuantity < Number(m.reorderLevel),
        batches: mBatches.map((b) => ({
          id: b.id,
          batchReference: b.batchReference,
          supplierId: b.supplierId,
          supplierName: supplierMap.get(b.supplierId)?.name || 'Supplier',
          unitPurchaseCost: Number(b.unitPurchaseCost),
          receivedDate: b.receivedDate,
          expectedAvailabilityDate: b.expectedAvailabilityDate,
          actualAvailabilityDate: b.actualAvailabilityDate,
          delayDays: b.delayDays,
          quantityReceived: Number(b.quantityReceived),
          quantityRejected: Number(b.quantityRejected),
          availableQuantity: calculateBatchAvailableQuantity(b),
          reservedQuantity: Number(b.reservedQuantity),
          qualityInspectionStatus: b.qualityInspectionStatus,
          batchStatus: b.batchStatus,
        })),
        requiringOrders: mReqs.map((r) => {
          const ord = data.orderRows.find((o) => o.id === r.orderId);
          return {
            orderId: r.orderId,
            orderReference: ord?.orderReference || 'Order',
            productName: ord?.productName || '',
            requiredQuantity: Number(r.requiredQuantity),
            allocatedQuantity: Number(r.allocatedQuantity),
            fulfillmentStatus: r.fulfillmentStatus,
          };
        }),
        movements: mMovements.slice(0, 10).map((mv) => ({
          id: mv.id,
          movementType: mv.movementType,
          quantityDelta: Number(mv.quantityDelta),
          referenceNote: mv.referenceNote,
          createdAt: mv.createdAt,
        })),
      };
    });

    return res.json(enrichedMaterials);
  } catch (error: any) {
    console.error('Failed to fetch materials:', error);
    return res.status(500).json({ error: 'Failed to fetch materials.' });
  }
});

apiRouter.post('/materials', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = MaterialInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const orgId = req.organization!.id;
    const v = parsed.data;

    if (v.preferredSupplierId) {
      const prefRows = await db
        .select({ id: suppliers.id })
        .from(suppliers)
        .where(and(eq(suppliers.id, v.preferredSupplierId), eq(suppliers.organizationId, orgId)));
      if (prefRows.length === 0) {
        return res.status(400).json({
          error: 'Cross-organization reference rejected: Preferred supplier does not belong to this workspace.',
        });
      }
    }
    if (v.alternativeSupplierId) {
      const altRows = await db
        .select({ id: suppliers.id })
        .from(suppliers)
        .where(and(eq(suppliers.id, v.alternativeSupplierId), eq(suppliers.organizationId, orgId)));
      if (altRows.length === 0) {
        return res.status(400).json({
          error: 'Cross-organization reference rejected: Alternative supplier does not belong to this workspace.',
        });
      }
    }

    const inserted = await db
      .insert(materials)
      .values({
        organizationId: orgId,
        name: v.name,
        code: v.code.toUpperCase(),
        category: v.category,
        description: v.description,
        unitOfMeasurement: v.unitOfMeasurement,
        standardUnitCost: v.standardUnitCost.toFixed(2),
        reorderLevel: v.reorderLevel.toFixed(2),
        qualityStatus: v.qualityStatus,
        preferredSupplierId: v.preferredSupplierId || null,
        alternativeSupplierId: v.alternativeSupplierId || null,
        alternativeUnitCost: v.alternativeUnitCost ? v.alternativeUnitCost.toFixed(2) : null,
        alternativeLeadTimeDays: v.alternativeLeadTimeDays || null,
      })
      .returning();

    await db.insert(auditLogs).values({
      organizationId: orgId,
      actorEmail: req.user!.email,
      action: 'CREATE_MATERIAL',
      entityType: 'Material',
      entityReference: inserted[0].code,
      details: `Created material ${inserted[0].code} (${inserted[0].name}).`,
    });

    return res.status(201).json(inserted[0]);
  } catch (error: any) {
    console.error('Failed to create material:', error);
    return res.status(400).json({ error: 'Failed to create material. Code must be unique.' });
  }
});

apiRouter.patch('/materials/:id', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = MaterialInputSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const orgId = req.organization!.id;
    const materialId = req.params.id;
    const v = parsed.data;

    const updatePayload: Record<string, unknown> = { updatedAt: new Date() };
    if (v.name !== undefined) updatePayload.name = v.name;
    if (v.code !== undefined) updatePayload.code = v.code.toUpperCase();
    if (v.category !== undefined) updatePayload.category = v.category;
    if (v.description !== undefined) updatePayload.description = v.description;
    if (v.unitOfMeasurement !== undefined) updatePayload.unitOfMeasurement = v.unitOfMeasurement;
    if (v.standardUnitCost !== undefined)
      updatePayload.standardUnitCost = v.standardUnitCost.toFixed(2);
    if (v.reorderLevel !== undefined) updatePayload.reorderLevel = v.reorderLevel.toFixed(2);
    if (v.qualityStatus !== undefined) updatePayload.qualityStatus = v.qualityStatus;

    const updated = await db
      .update(materials)
      .set(updatePayload)
      .where(and(eq(materials.id, materialId), eq(materials.organizationId, orgId)))
      .returning();

    if (updated.length === 0) {
      return res.status(404).json({ error: 'Material not found.' });
    }

    return res.json(updated[0]);
  } catch (error: any) {
    console.error('Failed to update material:', error);
    return res.status(500).json({ error: 'Failed to update material.' });
  }
});

apiRouter.post('/materials/:id/transactions', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = StockTransactionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const orgId = req.organization!.id;
    const materialId = req.params.id;
    const { movementType, quantityDelta, referenceNote } = parsed.data;

    const result = await db.transaction(async (tx) => {
      const matRows = await tx
        .select()
        .from(materials)
        .where(and(eq(materials.id, materialId), eq(materials.organizationId, orgId)))
        .for('update');

      if (matRows.length === 0) {
        throw new Error('Material not found.');
      }
      const mat = matRows[0];
      const currentAvail = Number(mat.currentAvailableQuantity);
      const currentRejected = Number(mat.rejectedQuantity);

      const newAvail =
        movementType === 'Quality_Rejection'
          ? Math.max(0, safeSubtract(currentAvail, Math.abs(quantityDelta)))
          : Math.max(0, safeAdd(currentAvail, quantityDelta));

      const newRejected =
        movementType === 'Quality_Rejection'
          ? safeAdd(currentRejected, Math.abs(quantityDelta))
          : currentRejected;

      await tx
        .update(materials)
        .set({
          currentAvailableQuantity: newAvail.toFixed(2),
          rejectedQuantity: newRejected.toFixed(2),
          updatedAt: new Date(),
        })
        .where(eq(materials.id, materialId));

      const movement = await tx
        .insert(inventoryMovements)
        .values({
          organizationId: orgId,
          materialId,
          movementType,
          quantityDelta: quantityDelta.toFixed(2),
          referenceNote,
        })
        .returning();

      return movement[0];
    });

    return res.status(201).json(result);
  } catch (error: any) {
    console.error('Failed to record inventory transaction:', error);
    return res.status(400).json({ error: error.message || 'Failed to record stock movement.' });
  }
});

apiRouter.delete('/materials/:id', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const materialId = req.params.id;

    const linkedBatches = await db
      .select({ id: supplierBatches.id })
      .from(supplierBatches)
      .where(
        and(eq(supplierBatches.materialId, materialId), eq(supplierBatches.organizationId, orgId))
      )
      .limit(1);

    if (linkedBatches.length > 0) {
      return res.status(400).json({
        error: 'Cannot delete material with existing supplier batches or order requirements.',
      });
    }

    const deleted = await db
      .delete(materials)
      .where(and(eq(materials.id, materialId), eq(materials.organizationId, orgId)))
      .returning();

    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Material not found.' });
    }

    return res.json({ deleted: true });
  } catch (error: any) {
    console.error('Failed to delete material:', error);
    return res.status(400).json({ error: 'Cannot delete material referenced by orders/batches.' });
  }
});

// ============================================================================
// 4. SUPPLIER BATCH MANAGEMENT (GET/POST/PATCH /api/batches)
// ============================================================================
apiRouter.get('/batches', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const data = await loadWorkspaceDomainData(orgId);
    const supplierMap = new Map(data.supplierRows.map((s) => [s.id, s]));
    const materialMap = new Map(data.materialRows.map((m) => [m.id, m]));
    const orderMap = new Map(data.orderRows.map((o) => [o.id, o]));

    const enrichedBatches = data.batchRows.map((b) => {
      const sup = supplierMap.get(b.supplierId);
      const mat = materialMap.get(b.materialId);
      const availableQuantity = calculateBatchAvailableQuantity(b);
      const qtyReceived = Number(b.quantityReceived);
      const qtyRejected = Number(b.quantityRejected);
      const qtyReserved = Number(b.reservedQuantity);
      const usableApprovedQty =
        b.qualityInspectionStatus === 'Approved' ||
        b.qualityInspectionStatus === 'Partially approved'
          ? Math.max(0, safeSubtract(qtyReceived, qtyRejected))
          : 0;
      const overReservedShortfallQty = Math.max(0, safeSubtract(qtyReserved, usableApprovedQty));

      const batchAllocs = data.allocRows
        .filter((a) => a.batchId === b.id && a.allocationStatus === 'Reserved')
        .map((a) => {
          const ord = orderMap.get(a.orderId);
          return {
            allocationId: a.id,
            orderId: a.orderId,
            orderReference: ord?.orderReference || 'Order',
            productName: ord?.productName || '',
            customerName: ord?.customerName || '',
            allocatedQuantity: Number(a.allocatedQuantity),
            unitCostSnapshot: Number(a.unitCostSnapshot),
          };
        });

      return {
        ...b,
        supplierName: sup?.name || 'Supplier',
        materialName: mat?.name || 'Material',
        materialCode: mat?.code || '',
        unitOfMeasurement: mat?.unitOfMeasurement || 'units',
        quantityReceived: qtyReceived,
        quantityRejected: qtyRejected,
        reservedQuantity: qtyReserved,
        consumedQuantity: Number(b.consumedQuantity),
        usableApprovedQty,
        availableQuantity,
        isOverReserved: overReservedShortfallQty > 0,
        overReservedShortfallQty,
        unitPurchaseCost: Number(b.unitPurchaseCost),
        allocations: batchAllocs,
      };
    });

    return res.json(enrichedBatches);
  } catch (error: any) {
    console.error('Failed to fetch batches:', error);
    return res.status(500).json({ error: 'Failed to fetch supplier batches.' });
  }
});

apiRouter.post('/batches', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = BatchInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const orgId = req.organization!.id;
    const v = parsed.data;

    if (v.quantityRejected > v.quantityReceived) {
      return res
        .status(400)
        .json({ error: 'Rejected quantity cannot exceed received quantity.' });
    }

    const delayDays = Math.max(
      0,
      diffDaysIso(v.actualAvailabilityDate, v.expectedAvailabilityDate)
    );

    const created = await db.transaction(async (tx) => {
      // Cross-organization ownership verification on supplierId and materialId
      const supRows = await tx
        .select({ id: suppliers.id })
        .from(suppliers)
        .where(and(eq(suppliers.id, v.supplierId), eq(suppliers.organizationId, orgId)));
      if (supRows.length === 0) {
        throw new Error(
          'CROSS_ORG:Cross-organization reference rejected: Supplier does not belong to this workspace.'
        );
      }

      const matRows = await tx
        .select()
        .from(materials)
        .where(and(eq(materials.id, v.materialId), eq(materials.organizationId, orgId)))
        .for('update');
      if (matRows.length === 0) {
        throw new Error(
          'CROSS_ORG:Cross-organization reference rejected: Material does not belong to this workspace.'
        );
      }

      const inserted = await tx
        .insert(supplierBatches)
        .values({
          organizationId: orgId,
          batchReference: v.batchReference.toUpperCase(),
          supplierId: v.supplierId,
          materialId: v.materialId,
          quantityReceived: v.quantityReceived.toFixed(2),
          quantityRejected: v.quantityRejected.toFixed(2),
          reservedQuantity: '0.00',
          consumedQuantity: '0.00',
          unitPurchaseCost: v.unitPurchaseCost.toFixed(2),
          receivedDate: v.receivedDate,
          expectedAvailabilityDate: v.expectedAvailabilityDate,
          actualAvailabilityDate: v.actualAvailabilityDate,
          delayDays,
          qualityInspectionStatus: v.qualityInspectionStatus,
          batchStatus: delayDays > 0 ? 'Delayed' : v.batchStatus,
          notes: v.notes,
        })
        .returning();

      const netApproved =
        v.qualityInspectionStatus === 'Approved' ||
        v.qualityInspectionStatus === 'Partially approved'
          ? Math.max(0, safeSubtract(v.quantityReceived, v.quantityRejected))
          : 0;

      const newAvail = safeAdd(Number(matRows[0].currentAvailableQuantity), netApproved);
      const newRej = safeAdd(Number(matRows[0].rejectedQuantity), v.quantityRejected);
      await tx
        .update(materials)
        .set({
          currentAvailableQuantity: newAvail.toFixed(2),
          rejectedQuantity: newRej.toFixed(2),
          updatedAt: new Date(),
        })
        .where(eq(materials.id, v.materialId));

      await tx.insert(inventoryMovements).values({
        organizationId: orgId,
        materialId: v.materialId,
        batchId: inserted[0].id,
        movementType: 'Receipt',
        quantityDelta: v.quantityReceived.toFixed(2),
        referenceNote: `Received batch ${inserted[0].batchReference} (${v.qualityInspectionStatus})`,
      });

      if (v.quantityRejected > 0) {
        await tx.insert(inventoryMovements).values({
          organizationId: orgId,
          materialId: v.materialId,
          batchId: inserted[0].id,
          movementType: 'Quality_Rejection',
          quantityDelta: (-v.quantityRejected).toFixed(2),
          referenceNote: `Initial QC rejection on batch ${inserted[0].batchReference}`,
        });
      }

      await tx.insert(auditLogs).values({
        organizationId: orgId,
        actorEmail: req.user!.email,
        action: 'CREATE_BATCH',
        entityType: 'SupplierBatch',
        entityReference: inserted[0].batchReference,
        details: `Created batch ${inserted[0].batchReference} with ${v.quantityReceived} units (${v.qualityInspectionStatus}).`,
      });

      return inserted[0];
    });

    return res.status(201).json(created);
  } catch (error: any) {
    console.error('Failed to create batch:', error);
    const msg = error?.message || '';
    if (msg.startsWith('CROSS_ORG:')) {
      return res.status(400).json({ error: msg.replace('CROSS_ORG:', '') });
    }
    return res
      .status(400)
      .json({ error: 'Failed to create batch. Ensure batch reference is unique.' });
  }
});

apiRouter.patch('/batches/:id', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = BatchInputSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const orgId = req.organization!.id;
    const batchId = req.params.id;
    const v = parsed.data;

    const updatedBatch = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(supplierBatches)
        .where(and(eq(supplierBatches.id, batchId), eq(supplierBatches.organizationId, orgId)))
        .for('update');

      if (existingRows.length === 0) {
        throw new Error('NOT_FOUND:Supplier batch not found.');
      }

      const existing = existingRows[0];
      const nextReceived =
        v.quantityReceived !== undefined ? v.quantityReceived : Number(existing.quantityReceived);
      let nextRejected =
        v.quantityRejected !== undefined ? v.quantityRejected : Number(existing.quantityRejected);
      const nextQualityStatus =
        v.qualityInspectionStatus !== undefined
          ? v.qualityInspectionStatus
          : existing.qualityInspectionStatus;

      // If marked fully Rejected and quantityRejected wasn't explicitly set, reject full received qty
      if (nextQualityStatus === 'Rejected' && v.quantityRejected === undefined && nextRejected === 0) {
        nextRejected = nextReceived;
      }

      if (nextRejected > nextReceived) {
        throw new Error('VALIDATION:Rejected quantity cannot exceed received quantity.');
      }

      const nextExpectedDate =
        v.expectedAvailabilityDate !== undefined
          ? v.expectedAvailabilityDate
          : existing.expectedAvailabilityDate;
      const nextActualDate =
        v.actualAvailabilityDate !== undefined
          ? v.actualAvailabilityDate
          : existing.actualAvailabilityDate;
      const nextDelayDays = Math.max(0, diffDaysIso(nextActualDate, nextExpectedDate));

      let nextBatchStatus = v.batchStatus !== undefined ? v.batchStatus : existing.batchStatus;
      if (nextDelayDays > 0 && nextBatchStatus !== 'Closed') {
        nextBatchStatus = 'Delayed';
      }

      const updatePayload: Record<string, unknown> = {
        quantityReceived: nextReceived.toFixed(2),
        quantityRejected: nextRejected.toFixed(2),
        qualityInspectionStatus: nextQualityStatus,
        expectedAvailabilityDate: nextExpectedDate,
        actualAvailabilityDate: nextActualDate,
        delayDays: nextDelayDays,
        batchStatus: nextBatchStatus,
        updatedAt: new Date(),
      };
      if (v.unitPurchaseCost !== undefined)
        updatePayload.unitPurchaseCost = v.unitPurchaseCost.toFixed(2);
      if (v.receivedDate !== undefined) updatePayload.receivedDate = v.receivedDate;
      if (v.notes !== undefined) updatePayload.notes = v.notes;

      const updatedRows = await tx
        .update(supplierBatches)
        .set(updatePayload)
        .where(and(eq(supplierBatches.id, batchId), eq(supplierBatches.organizationId, orgId)))
        .returning();

      const updated = updatedRows[0];

      // Log inventory movement if rejected quantity or quality inspection status changed
      const prevRejected = Number(existing.quantityRejected);
      const rejectedDelta = safeSubtract(nextRejected, prevRejected);
      if (rejectedDelta !== 0 || nextQualityStatus !== existing.qualityInspectionStatus) {
        await tx.insert(inventoryMovements).values({
          organizationId: orgId,
          materialId: existing.materialId,
          batchId: existing.id,
          movementType: rejectedDelta > 0 || nextQualityStatus === 'Rejected' ? 'Quality_Rejection' : 'Adjustment',
          quantityDelta: (-rejectedDelta).toFixed(2),
          referenceNote: `QA inspection update on ${existing.batchReference}: ${nextQualityStatus} (Rejected: ${nextRejected})`,
        });
      }

      // Reconcile parent material's available, reserved, and rejected totals across all batches of this material
      const allMaterialBatches = await tx
        .select()
        .from(supplierBatches)
        .where(
          and(
            eq(supplierBatches.materialId, existing.materialId),
            eq(supplierBatches.organizationId, orgId)
          )
        );

      const totalAvail = allMaterialBatches.reduce(
        (sum, b) => sum + calculateBatchAvailableQuantity(b),
        0
      );
      const totalReserved = allMaterialBatches.reduce(
        (sum, b) => sum + Number(b.reservedQuantity),
        0
      );
      const totalRejected = allMaterialBatches.reduce(
        (sum, b) => sum + Number(b.quantityRejected),
        0
      );

      await tx
        .update(materials)
        .set({
          currentAvailableQuantity: totalAvail.toFixed(2),
          reservedQuantity: totalReserved.toFixed(2),
          rejectedQuantity: totalRejected.toFixed(2),
          updatedAt: new Date(),
        })
        .where(and(eq(materials.id, existing.materialId), eq(materials.organizationId, orgId)));

      // Confirmed Phase 1 Rule: If quality rejection reduces usable stock below active reservations,
      // flag over-reserved orders at risk and record a quality disruption
      const usableNow =
        nextQualityStatus === 'Approved' || nextQualityStatus === 'Partially approved'
          ? Math.max(0, safeSubtract(nextReceived, nextRejected))
          : 0;
      const reservedNow = Number(existing.reservedQuantity);

      if (reservedNow > usableNow) {
        const shortfall = safeSubtract(reservedNow, usableNow);
        const activeAllocs = await tx
          .select()
          .from(batchAllocations)
          .where(
            and(
              eq(batchAllocations.batchId, existing.id),
              eq(batchAllocations.allocationStatus, 'Reserved'),
              eq(batchAllocations.organizationId, orgId)
            )
          );

        for (const alloc of activeAllocs) {
          await tx
            .update(orders)
            .set({ orderStatus: 'Delayed', updatedAt: new Date() })
            .where(and(eq(orders.id, alloc.orderId), eq(orders.organizationId, orgId)));
        }

        const existingDisruption = await tx
          .select()
          .from(disruptions)
          .where(
            and(
              eq(disruptions.batchId, existing.id),
              eq(disruptions.disruptionType, 'Quality rejection'),
              eq(disruptions.organizationId, orgId)
            )
          )
          .limit(1);

        if (existingDisruption.length === 0) {
          await tx.insert(disruptions).values({
            organizationId: orgId,
            title: `Quality Rejection on Batch ${existing.batchReference} (${shortfall} units over-reserved)`,
            disruptionType: 'Quality rejection',
            severity: 'Critical',
            status: 'Active',
            batchId: existing.id,
            supplierId: existing.supplierId,
            materialId: existing.materialId,
            delayDays: nextDelayDays,
            shortageQuantity: shortfall.toFixed(2),
            rejectedQuantity: nextRejected.toFixed(2),
            priceIncreasePct: '0.00',
            detectedDate: new Date().toISOString().slice(0, 10),
            description: `Quality inspection recorded ${nextRejected} rejected units (${nextQualityStatus}), leaving ${usableNow} usable units against ${reservedNow} reserved units across ${activeAllocs.length} order allocation(s).`,
          });
        }
      }

      await tx.insert(auditLogs).values({
        organizationId: orgId,
        actorEmail: req.user!.email,
        action: 'UPDATE_BATCH',
        entityType: 'SupplierBatch',
        entityReference: updated.batchReference,
        details: `Updated batch ${updated.batchReference}: QA=${updated.qualityInspectionStatus}, Rejected=${updated.quantityRejected}, AvailDate=${updated.actualAvailabilityDate}.`,
      });

      return updated;
    });

    return res.json(updatedBatch);
  } catch (error: any) {
    console.error('Failed to update batch:', error);
    const msg = error.message || '';
    if (msg.startsWith('NOT_FOUND:')) {
      return res.status(404).json({ error: msg.replace('NOT_FOUND:', '') });
    }
    if (msg.startsWith('VALIDATION:')) {
      return res.status(400).json({ error: msg.replace('VALIDATION:', '') });
    }
    return res.status(500).json({ error: 'Failed to update supplier batch.' });
  }
});

// ============================================================================
// 5. ORDER MANAGEMENT CRUD (GET/POST/PATCH /api/orders & /api/orders/:id/requirements)
// ============================================================================
apiRouter.get('/orders', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const data = await loadWorkspaceDomainData(orgId);
    const materialMap = new Map(data.materialRows.map((m) => [m.id, m]));
    const batchMap = new Map(data.batchRows.map((b) => [b.id, b]));
    const supplierMap = new Map(data.supplierRows.map((s) => [s.id, s]));

    const enrichedOrders = data.orderRows.map((o) => {
      const oReqs = data.reqRows.filter((r) => r.orderId === o.id);
      const oAllocs = data.allocRows.filter(
        (a) => a.orderId === o.id && a.allocationStatus === 'Reserved'
      );

      let latestReadyDate = o.orderDate;
      let allMaterialsFulfilled = oReqs.length > 0;
      let hasOverReservedBatch = false;

      for (const reqItem of oReqs) {
        if (Number(reqItem.allocatedQuantity) < Number(reqItem.requiredQuantity)) {
          allMaterialsFulfilled = false;
        }
      }

      const affectedByDisruptions: Array<{
        id: string;
        title: string;
        disruptionType: string;
        delayDays: number;
        batchReference: string;
      }> = [];

      for (const alloc of oAllocs) {
        const b = batchMap.get(alloc.batchId);
        if (b) {
          if (b.actualAvailabilityDate > latestReadyDate) {
            latestReadyDate = b.actualAvailabilityDate;
          }
          const usableInBatch =
            b.qualityInspectionStatus === 'Approved' ||
            b.qualityInspectionStatus === 'Partially approved'
              ? Math.max(0, safeSubtract(Number(b.quantityReceived), Number(b.quantityRejected)))
              : 0;
          if (Number(b.reservedQuantity) > usableInBatch) {
            hasOverReservedBatch = true;
          }
        }
        const batchDisruptions = data.disruptionRows.filter(
          (d) => d.batchId === alloc.batchId && d.status === 'Active'
        );
        for (const d of batchDisruptions) {
          if (!affectedByDisruptions.some((x) => x.id === d.id)) {
            affectedByDisruptions.push({
              id: d.id,
              title: d.title,
              disruptionType: d.disruptionType,
              delayDays: d.delayDays,
              batchReference: b?.batchReference || '',
            });
          }
        }
      }

      const projectedCompletion = addDaysIso(latestReadyDate, o.productionDurationDays);

      const financials = calculateOrderFinancials({
        orderId: o.id,
        orderReference: o.orderReference,
        productName: o.productName,
        customerName: o.customerName,
        orderedQuantity: Number(o.orderedQuantity),
        sellingPricePerUnit: Number(o.sellingPricePerUnit),
        labourCost: Number(o.labourCost),
        overheadCost: Number(o.overheadCost),
        shippingCost: Number(o.shippingCost),
        lateDeliveryPenaltyPerDay: Number(o.lateDeliveryPenaltyPerDay),
        additionalDisruptionCost: Number(o.additionalDisruptionCost),
        customerDeliveryDeadline: o.customerDeliveryDeadline,
        projectedCompletionDate: projectedCompletion,
        allocations: oAllocs.map((a) => {
          const mat = materialMap.get(a.materialId);
          return {
            allocatedQuantity: Number(a.allocatedQuantity),
            actualUnitCost: Number(a.unitCostSnapshot),
            standardUnitCost: mat ? Number(mat.standardUnitCost) : Number(a.unitCostSnapshot),
          };
        }),
        requirements: oReqs.map((r) => {
          const mat = materialMap.get(r.materialId);
          return {
            requiredQuantity: Number(r.requiredQuantity),
            allocatedQuantity: Number(r.allocatedQuantity),
            standardUnitCost: mat ? Number(mat.standardUnitCost) : 0,
          };
        }),
      });

      return {
        ...o,
        orderedQuantity: Number(o.orderedQuantity),
        sellingPricePerUnit: Number(o.sellingPricePerUnit),
        labourCost: Number(o.labourCost),
        overheadCost: Number(o.overheadCost),
        shippingCost: Number(o.shippingCost),
        lateDeliveryPenaltyPerDay: Number(o.lateDeliveryPenaltyPerDay),
        additionalDisruptionCost: Number(o.additionalDisruptionCost),
        plannedProductionStart: latestReadyDate,
        projectedCompletionDate: projectedCompletion,
        hasOverReservedBatch,
        isReadyForProduction:
          allMaterialsFulfilled && affectedByDisruptions.length === 0 && !hasOverReservedBatch,
        financialSummary: financials,
        affectedByDisruptions,
        requirements: oReqs.map((r) => {
          const mat = materialMap.get(r.materialId);
          const reqQty = Number(r.requiredQuantity);
          const allocQty = Number(r.allocatedQuantity);
          return {
            id: r.id,
            orderId: r.orderId,
            materialId: r.materialId,
            materialName: mat?.name || 'Material',
            materialCode: mat?.code || '',
            unitOfMeasurement: mat?.unitOfMeasurement || 'units',
            requiredQuantity: reqQty,
            allocatedQuantity: allocQty,
            remainingQuantity: Math.max(0, safeSubtract(reqQty, allocQty)),
            fulfillmentStatus: r.fulfillmentStatus,
          };
        }),
        allocatedBatches: oAllocs.map((a) => {
          const b = batchMap.get(a.batchId);
          const sup = b ? supplierMap.get(b.supplierId) : undefined;
          const mat = materialMap.get(a.materialId);
          return {
            allocationId: a.id,
            batchId: a.batchId,
            batchReference: b?.batchReference || '',
            supplierName: sup?.name || '',
            materialName: mat?.name || '',
            unitOfMeasurement: mat?.unitOfMeasurement || '',
            allocatedQuantity: Number(a.allocatedQuantity),
            unitCostSnapshot: Number(a.unitCostSnapshot),
            actualAvailabilityDate: b?.actualAvailabilityDate || '',
            allocationStatus: a.allocationStatus,
          };
        }),
      };
    });

    return res.json(enrichedOrders);
  } catch (error: any) {
    console.error('Failed to fetch orders:', error);
    return res.status(500).json({ error: 'Failed to fetch customer orders.' });
  }
});

apiRouter.post('/orders', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = OrderInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const orgId = req.organization!.id;
    const v = parsed.data;

    // Business rule: A newly created order has 0 allocated materials so it cannot start in Delivered, Completed, In production, or Quality inspection
    if (
      v.orderStatus === 'Delivered' ||
      v.orderStatus === 'Completed' ||
      v.orderStatus === 'In production' ||
      v.orderStatus === 'Quality inspection'
    ) {
      return res.status(400).json({
        error: `Cannot create a new order with status "${v.orderStatus}" before material allocation and production completion.`,
      });
    }

    const effectiveInitialStatus =
      v.orderStatus === 'Ready for production' ? 'Material pending' : v.orderStatus;

    const createdOrder = await db.transaction(async (tx) => {
      // Verify all requirement materialIds belong to this organization
      const orgMaterialRows = await tx
        .select({ id: materials.id })
        .from(materials)
        .where(eq(materials.organizationId, orgId));
      const orgMaterialSet = new Set(orgMaterialRows.map((m) => m.id));

      for (const reqItem of v.requirements) {
        if (!orgMaterialSet.has(reqItem.materialId)) {
          throw new Error(
            'CROSS_ORG:Cross-organization reference rejected: Material in order requirements does not belong to this workspace.'
          );
        }
      }

      const inserted = await tx
        .insert(orders)
        .values({
          organizationId: orgId,
          orderReference: v.orderReference.toUpperCase(),
          customerName: v.customerName,
          customerContact: v.customerContact,
          productName: v.productName,
          productDescription: v.productDescription,
          orderedQuantity: v.orderedQuantity.toFixed(2),
          sellingPricePerUnit: v.sellingPricePerUnit.toFixed(2),
          orderDate: v.orderDate,
          customerDeliveryDeadline: v.customerDeliveryDeadline,
          productionDurationDays: v.productionDurationDays,
          priority: v.priority,
          orderStatus: effectiveInitialStatus,
          paymentTerms: v.paymentTerms,
          labourCost: v.labourCost.toFixed(2),
          overheadCost: v.overheadCost.toFixed(2),
          shippingCost: v.shippingCost.toFixed(2),
          lateDeliveryPenaltyPerDay: v.lateDeliveryPenaltyPerDay.toFixed(2),
          plannedProductionStart: v.orderDate,
          projectedCompletionDate: addDaysIso(v.orderDate, v.productionDurationDays),
        })
        .returning();

      const ord = inserted[0];

      for (const reqItem of v.requirements) {
        await tx.insert(orderMaterialRequirements).values({
          organizationId: orgId,
          orderId: ord.id,
          materialId: reqItem.materialId,
          requiredQuantity: reqItem.requiredQuantity.toFixed(2),
          allocatedQuantity: '0.00',
          fulfillmentStatus: 'Unallocated',
        });
      }

      await tx.insert(auditLogs).values({
        organizationId: orgId,
        actorEmail: req.user!.email,
        action: 'CREATE_ORDER',
        entityType: 'Order',
        entityReference: ord.orderReference,
        details: `Created customer order ${ord.orderReference} (${ord.productName}) for ${ord.customerName} with ${v.requirements.length} material requirements.`,
      });

      return ord;
    });

    return res.status(201).json(createdOrder);
  } catch (error: any) {
    console.error('Failed to create order:', error);
    const msg = error?.message || '';
    if (msg.startsWith('CROSS_ORG:')) {
      return res.status(400).json({ error: msg.replace('CROSS_ORG:', '') });
    }
    return res
      .status(400)
      .json({ error: 'Failed to create order. Ensure order reference is unique.' });
  }
});

apiRouter.patch('/orders/:id', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const orderId = req.params.id;
    const body = req.body;

    const updatedOrder = await db.transaction(async (tx) => {
      const existingOrderRows = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.organizationId, orgId)))
        .for('update');

      if (existingOrderRows.length === 0) {
        throw new Error('NOT_FOUND:Order not found.');
      }

      const existingOrder = existingOrderRows[0];

      // 1. Handle multi-material BOM requirement edits (Confirmed Decision 1: allow editing & adding BOM lines if unallocated)
      if (Array.isArray(body.requirements)) {
        if (body.requirements.length === 0) {
          throw new Error('VALIDATION:Every order must include at least one material requirement.');
        }

        const orgMaterialRows = await tx
          .select({ id: materials.id })
          .from(materials)
          .where(eq(materials.organizationId, orgId));
        const orgMaterialSet = new Set(orgMaterialRows.map((m) => m.id));

        const existingReqs = await tx
          .select()
          .from(orderMaterialRequirements)
          .where(
            and(
              eq(orderMaterialRequirements.orderId, orderId),
              eq(orderMaterialRequirements.organizationId, orgId)
            )
          )
          .for('update');

        const incomingWithId = new Map<string, any>();
        for (const r of body.requirements) {
          const reqParsed = OrderRequirementInputSchema.safeParse({
            materialId: r.materialId,
            requiredQuantity: r.requiredQuantity,
          });
          if (!reqParsed.success) {
            throw new Error(
              `VALIDATION:${reqParsed.error.issues.map((i) => i.message).join('; ')}`
            );
          }
          if (!orgMaterialSet.has(r.materialId)) {
            throw new Error(
              'VALIDATION:Cross-organization reference rejected: Material does not belong to this workspace.'
            );
          }
          if (r.id) {
            incomingWithId.set(r.id, r);
          }
        }

        // Remove unallocated BOM lines that were deleted in the form
        for (const ex of existingReqs) {
          if (!incomingWithId.has(ex.id)) {
            if (Number(ex.allocatedQuantity) > 0) {
              throw new Error(
                'VALIDATION:Cannot remove a BOM requirement that already has allocated batch stock. Release allocations first.'
              );
            }
            await tx
              .delete(orderMaterialRequirements)
              .where(eq(orderMaterialRequirements.id, ex.id));
          }
        }

        // Update existing BOM lines or insert new ones
        for (const r of body.requirements) {
          const reqQty = Number(r.requiredQuantity);
          const existingMatch = r.id ? existingReqs.find((ex) => ex.id === r.id) : undefined;

          if (existingMatch) {
            const allocQty = Number(existingMatch.allocatedQuantity);
            if (allocQty > 0 && existingMatch.materialId !== r.materialId) {
              throw new Error(
                'VALIDATION:Cannot change material SKU on a BOM line that already has allocated batch stock.'
              );
            }
            if (reqQty < allocQty) {
              throw new Error(
                `VALIDATION:Required quantity (${reqQty}) cannot be reduced below already allocated quantity (${allocQty}).`
              );
            }
            const nextFulfillment =
              allocQty === 0
                ? 'Unallocated'
                : allocQty >= reqQty
                  ? 'Fulfilled'
                  : 'Partially Allocated';

            await tx
              .update(orderMaterialRequirements)
              .set({
                materialId: r.materialId,
                requiredQuantity: reqQty.toFixed(2),
                fulfillmentStatus: nextFulfillment,
                updatedAt: new Date(),
              })
              .where(eq(orderMaterialRequirements.id, existingMatch.id));
          } else {
            await tx.insert(orderMaterialRequirements).values({
              organizationId: orgId,
              orderId,
              materialId: r.materialId,
              requiredQuantity: reqQty.toFixed(2),
              allocatedQuantity: '0.00',
              fulfillmentStatus: 'Unallocated',
            });
          }
        }
      }

      // 2. Enforce business rules on order status transitions
      if (
        body.orderStatus === 'Ready for production' ||
        body.orderStatus === 'In production' ||
        body.orderStatus === 'Quality inspection' ||
        body.orderStatus === 'Completed' ||
        body.orderStatus === 'Delivered'
      ) {
        const oReqs = await tx
          .select()
          .from(orderMaterialRequirements)
          .where(
            and(
              eq(orderMaterialRequirements.orderId, orderId),
              eq(orderMaterialRequirements.organizationId, orgId)
            )
          );

        const insufficient = oReqs.some(
          (r) => Number(r.allocatedQuantity) < Number(r.requiredQuantity)
        );
        if (insufficient || oReqs.length === 0) {
          throw new Error(
            `VALIDATION:Order cannot transition to "${body.orderStatus}" while required approved material quantities are insufficient.`
          );
        }
      }

      if (body.orderStatus === 'Delivered') {
        const validPriorStatusesForDelivery = new Set([
          'In production',
          'Quality inspection',
          'Completed',
          'Delivered',
        ]);
        if (!validPriorStatusesForDelivery.has(existingOrder.orderStatus)) {
          throw new Error(
            `VALIDATION:Order cannot be marked "Delivered" directly from "${existingOrder.orderStatus}" before production and completion stages are met.`
          );
        }
      }

      // 3. If order is being cancelled, release any active batch reservations transactionally
      if (body.orderStatus === 'Cancelled' && existingOrder.orderStatus !== 'Cancelled') {
        const activeAllocs = await tx
          .select()
          .from(batchAllocations)
          .where(
            and(
              eq(batchAllocations.orderId, orderId),
              eq(batchAllocations.allocationStatus, 'Reserved'),
              eq(batchAllocations.organizationId, orgId)
            )
          )
          .for('update');

        for (const alloc of activeAllocs) {
          const releaseQty = Number(alloc.allocatedQuantity);
          await tx
            .update(batchAllocations)
            .set({ allocationStatus: 'Released', updatedAt: new Date() })
            .where(eq(batchAllocations.id, alloc.id));

          const batchRows = await tx
            .select()
            .from(supplierBatches)
            .where(eq(supplierBatches.id, alloc.batchId))
            .for('update');

          if (batchRows.length > 0) {
            const b = batchRows[0];
            const nextReserved = Math.max(0, safeSubtract(Number(b.reservedQuantity), releaseQty));
            await tx
              .update(supplierBatches)
              .set({
                reservedQuantity: nextReserved.toFixed(2),
                batchStatus: nextReserved > 0 ? 'Partially allocated' : 'Available',
                updatedAt: new Date(),
              })
              .where(eq(supplierBatches.id, b.id));
          }

          await tx.insert(inventoryMovements).values({
            organizationId: orgId,
            materialId: alloc.materialId,
            batchId: alloc.batchId,
            orderId,
            movementType: 'Allocation_Release',
            quantityDelta: releaseQty.toFixed(2),
            referenceNote: `Auto-released ${releaseQty} units upon cancellation of order ${existingOrder.orderReference}`,
          });
        }

        await tx
          .update(orderMaterialRequirements)
          .set({
            allocatedQuantity: '0.00',
            fulfillmentStatus: 'Unallocated',
            updatedAt: new Date(),
          })
          .where(eq(orderMaterialRequirements.orderId, orderId));
      }

      const updatePayload: Record<string, unknown> = { updatedAt: new Date() };
      if (body.orderStatus !== undefined) updatePayload.orderStatus = body.orderStatus;
      if (body.priority !== undefined) updatePayload.priority = body.priority;
      if (body.customerDeliveryDeadline !== undefined)
        updatePayload.customerDeliveryDeadline = body.customerDeliveryDeadline;
      if (body.orderDate !== undefined) updatePayload.orderDate = body.orderDate;
      if (body.productName !== undefined) updatePayload.productName = body.productName;
      if (body.productDescription !== undefined)
        updatePayload.productDescription = body.productDescription;
      if (body.customerName !== undefined) updatePayload.customerName = body.customerName;
      if (body.customerContact !== undefined) updatePayload.customerContact = body.customerContact;
      if (body.paymentTerms !== undefined) updatePayload.paymentTerms = body.paymentTerms;
      if (body.productionDurationDays !== undefined)
        updatePayload.productionDurationDays = Number(body.productionDurationDays);
      if (body.orderedQuantity !== undefined)
        updatePayload.orderedQuantity = Number(body.orderedQuantity).toFixed(2);
      if (body.sellingPricePerUnit !== undefined)
        updatePayload.sellingPricePerUnit = Number(body.sellingPricePerUnit).toFixed(2);
      if (body.labourCost !== undefined)
        updatePayload.labourCost = Number(body.labourCost).toFixed(2);
      if (body.overheadCost !== undefined)
        updatePayload.overheadCost = Number(body.overheadCost).toFixed(2);
      if (body.shippingCost !== undefined)
        updatePayload.shippingCost = Number(body.shippingCost).toFixed(2);
      if (body.lateDeliveryPenaltyPerDay !== undefined)
        updatePayload.lateDeliveryPenaltyPerDay = Number(body.lateDeliveryPenaltyPerDay).toFixed(2);

      const updatedRows = await tx
        .update(orders)
        .set(updatePayload)
        .where(and(eq(orders.id, orderId), eq(orders.organizationId, orgId)))
        .returning();

      const updated = updatedRows[0];

      await tx.insert(auditLogs).values({
        organizationId: orgId,
        actorEmail: req.user!.email,
        action: body.orderStatus === 'Cancelled' ? 'CANCEL_ORDER' : 'UPDATE_ORDER',
        entityType: 'Order',
        entityReference: updated.orderReference,
        details: `Updated order ${updated.orderReference} (status: ${updated.orderStatus}, qty: ${updated.orderedQuantity}).`,
      });

      return updated;
    });

    return res.json(updatedOrder);
  } catch (error: any) {
    console.error('Failed to update order:', error);
    const msg = error.message || '';
    if (msg.startsWith('NOT_FOUND:')) {
      return res.status(404).json({ error: msg.replace('NOT_FOUND:', '') });
    }
    if (msg.startsWith('VALIDATION:')) {
      return res.status(400).json({ error: msg.replace('VALIDATION:', '') });
    }
    return res.status(500).json({ error: 'Failed to update order.' });
  }
});

apiRouter.get('/orders/:id/requirements', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const orderId = req.params.id;

    const reqRows = await db
      .select()
      .from(orderMaterialRequirements)
      .where(
        and(
          eq(orderMaterialRequirements.orderId, orderId),
          eq(orderMaterialRequirements.organizationId, orgId)
        )
      );

    return res.json(reqRows);
  } catch (error) {
    console.error('Failed to fetch order requirements:', error);
    return res.status(500).json({ error: 'Failed to fetch order requirements.' });
  }
});

apiRouter.post('/orders/:id/requirements', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = OrderRequirementInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const orgId = req.organization!.id;
    const orderId = req.params.id;

    // Verify order and material belong to this organization
    const [orderRows, matRows] = await Promise.all([
      db
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.organizationId, orgId))),
      db
        .select({ id: materials.id })
        .from(materials)
        .where(and(eq(materials.id, parsed.data.materialId), eq(materials.organizationId, orgId))),
    ]);

    if (orderRows.length === 0 || matRows.length === 0) {
      return res.status(400).json({
        error: 'Cross-organization reference rejected: Order or material does not belong to this workspace.',
      });
    }

    const inserted = await db
      .insert(orderMaterialRequirements)
      .values({
        organizationId: orgId,
        orderId,
        materialId: parsed.data.materialId,
        requiredQuantity: parsed.data.requiredQuantity.toFixed(2),
        allocatedQuantity: '0.00',
        fulfillmentStatus: 'Unallocated',
      })
      .returning();

    return res.status(201).json(inserted[0]);
  } catch (error) {
    console.error('Failed to add order requirement:', error);
    return res.status(500).json({ error: 'Failed to add order requirement.' });
  }
});

// ============================================================================
// 6. MATERIAL DISTRIBUTION & ALLOCATION (ROW-LEVEL LOCKED TRANSACTIONS)
// ============================================================================
apiRouter.get('/allocations/reconcile', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const data = await loadWorkspaceDomainData(orgId);
    const report = reconcileWorkspaceInventory({
      batches: data.batchRows,
      materials: data.materialRows,
      allocations: data.allocRows,
    });
    return res.json(report);
  } catch (error) {
    console.error('Failed to run inventory reconciliation check:', error);
    return res.status(500).json({ error: 'Failed to run inventory reconciliation check.' });
  }
});

apiRouter.post(
  '/allocations/reconcile',
  requireRole(['admin', 'planner']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const orgId = req.organization!.id;
      const result = await db.transaction(async (tx) => {
        const batchRows = await tx
          .select()
          .from(supplierBatches)
          .where(eq(supplierBatches.organizationId, orgId))
          .for('update');
        const materialRows = await tx
          .select()
          .from(materials)
          .where(eq(materials.organizationId, orgId))
          .for('update');
        const allocRows = await tx
          .select()
          .from(batchAllocations)
          .where(eq(batchAllocations.organizationId, orgId));

        const report = reconcileWorkspaceInventory({
          batches: batchRows,
          materials: materialRows,
          allocations: allocRows,
        });

        for (const bs of report.batchSummaries) {
          if (bs.cachedReserved !== bs.actualReservedFromAllocations) {
            await tx
              .update(supplierBatches)
              .set({
                reservedQuantity: bs.actualReservedFromAllocations.toFixed(2),
                updatedAt: new Date(),
              })
              .where(eq(supplierBatches.id, bs.batchId));
          }
        }

        for (const ms of report.materialSummaries) {
          if (
            ms.cachedReserved !== ms.authoritativeReserved ||
            ms.cachedAvailable !== ms.authoritativeAvailable
          ) {
            await tx
              .update(materials)
              .set({
                reservedQuantity: ms.authoritativeReserved.toFixed(2),
                currentAvailableQuantity: ms.authoritativeAvailable.toFixed(2),
                updatedAt: new Date(),
              })
              .where(eq(materials.id, ms.materialId));
          }
        }

        return {
          ...report,
          repairedCount: report.discrepancies.length,
        };
      });

      return res.json(result);
    } catch (error) {
      console.error('Failed to reconcile inventory:', error);
      return res.status(500).json({ error: 'Failed to reconcile inventory.' });
    }
  }
);

apiRouter.get('/allocations', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const data = await loadWorkspaceDomainData(orgId);

    const orderMap = new Map(data.orderRows.map((o) => [o.id, o]));
    const reqMap = new Map(data.reqRows.map((r) => [r.id, r]));
    const batchMap = new Map(data.batchRows.map((b) => [b.id, b]));
    const supplierMap = new Map(data.supplierRows.map((s) => [s.id, s]));
    const materialMap = new Map(data.materialRows.map((m) => [m.id, m]));

    const enrichedAllocations = data.allocRows.map((a) => {
      const ord = orderMap.get(a.orderId);
      const reqItem = reqMap.get(a.orderRequirementId);
      const batch = batchMap.get(a.batchId);
      const sup = batch ? supplierMap.get(batch.supplierId) : undefined;
      const mat = materialMap.get(a.materialId);

      const reqQty = reqItem ? Number(reqItem.requiredQuantity) : 0;
      const reqAllocQty = reqItem ? Number(reqItem.allocatedQuantity) : 0;
      const reqRemQty = reqItem ? Math.max(0, safeSubtract(reqQty, reqAllocQty)) : 0;

      const isBatchBlocked =
        batch &&
        (batch.qualityInspectionStatus === 'Rejected' ||
          batch.qualityInspectionStatus === 'Pending inspection' ||
          batch.batchStatus === 'Closed');

      let displayAllocationStatus:
        | 'Pending'
        | 'Partially Allocated'
        | 'Fully Allocated'
        | 'Released'
        | 'Blocked' = 'Fully Allocated';

      if (a.allocationStatus === 'Released') {
        displayAllocationStatus = 'Released';
      } else if (isBatchBlocked) {
        displayAllocationStatus = 'Blocked';
      } else if (reqAllocQty <= 0) {
        displayAllocationStatus = 'Pending';
      } else if (reqRemQty > 0) {
        displayAllocationStatus = 'Partially Allocated';
      } else {
        displayAllocationStatus = 'Fully Allocated';
      }

      return {
        ...a,
        orderReference: ord?.orderReference || '',
        productName: ord?.productName || '',
        requiredQuantity: reqQty,
        requirementAllocatedQuantity: reqAllocQty,
        requirementRemainingQuantity: reqRemQty,
        batchReference: batch?.batchReference || '',
        batchQualityStatus: batch?.qualityInspectionStatus || 'Approved',
        batchAvailableQuantity: batch ? calculateBatchAvailableQuantity(batch) : 0,
        batchReservedQuantity: batch ? Number(batch.reservedQuantity) : 0,
        supplierName: sup?.name || '',
        materialName: mat?.name || '',
        materialCode: mat?.code || '',
        unitOfMeasurement: mat?.unitOfMeasurement || '',
        allocatedQuantity: Number(a.allocatedQuantity),
        unitCostSnapshot: Number(a.unitCostSnapshot),
        displayAllocationStatus,
      };
    });

    return res.json(enrichedAllocations);
  } catch (error) {
    console.error('Failed to fetch allocations:', error);
    return res.status(500).json({ error: 'Failed to fetch batch allocations.' });
  }
});

/**
 * POST /api/allocations
 * Uses a PostgreSQL transaction with row-level locking (.for('update'))
 * on supplier_batches, order_material_requirements, and materials so two
 * concurrent users can never reserve the same remaining quantity simultaneously.
 * Includes idempotency-key protection against duplicate double-click submissions.
 */
apiRouter.post('/allocations', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = AllocationInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const orgId = req.organization!.id;
    const { orderId, orderRequirementId, batchId, quantityToAllocate, notes, idempotencyKey } =
      parsed.data;
    const effectiveIdempotencyKey =
      idempotencyKey || (req.headers['x-idempotency-key'] as string | undefined)?.trim();

    if (effectiveIdempotencyKey) {
      const cacheKey = `${orgId}:${effectiveIdempotencyKey}`;
      const existingCached = allocationIdempotencyCache.get(cacheKey);
      if (existingCached && Date.now() - existingCached.createdAt < 10 * 60 * 1000) {
        return res.status(200).json({
          ...existingCached.payload,
          idempotentReplay: true,
        });
      }
    }

    const createdAllocation = await db.transaction(async (tx) => {
      // 1. Lock the order row
      const ordRows = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.organizationId, orgId)))
        .for('update');
      if (ordRows.length === 0) {
        throw new Error('Customer order not found.');
      }
      const ord = ordRows[0];

      // 2. Lock the order material requirement row
      const reqRows = await tx
        .select()
        .from(orderMaterialRequirements)
        .where(
          and(
            eq(orderMaterialRequirements.id, orderRequirementId),
            eq(orderMaterialRequirements.orderId, orderId),
            eq(orderMaterialRequirements.organizationId, orgId)
          )
        )
        .for('update');
      if (reqRows.length === 0) {
        throw new Error('Order material requirement not found.');
      }
      const reqItem = reqRows[0];

      // 3. Lock the supplier batch row with FOR UPDATE
      const batchRows = await tx
        .select()
        .from(supplierBatches)
        .where(and(eq(supplierBatches.id, batchId), eq(supplierBatches.organizationId, orgId)))
        .for('update');
      if (batchRows.length === 0) {
        throw new Error('Supplier batch not found.');
      }
      const batch = batchRows[0];

      // 4. Validate business rules (material compatibility, approval status, batch availability, no over-allocation)
      const validation = validateAllocationRequest({
        orderStatus: ord.orderStatus,
        requirementMaterialId: reqItem.materialId,
        requiredQuantity: Number(reqItem.requiredQuantity),
        alreadyAllocatedQuantity: Number(reqItem.allocatedQuantity),
        batchMaterialId: batch.materialId,
        batchQualityStatus: batch.qualityInspectionStatus,
        batchStatus: batch.batchStatus,
        batchQuantityReceived: Number(batch.quantityReceived),
        batchQuantityRejected: Number(batch.quantityRejected),
        batchReservedQuantity: Number(batch.reservedQuantity),
        batchConsumedQuantity: Number(batch.consumedQuantity),
        quantityToAllocate,
      });

      if (!validation.valid) {
        throw new Error(validation.error || 'Allocation validation failed.');
      }

      // 5. Update supplier batch reserved quantity and status
      const newBatchReserved = safeAdd(Number(batch.reservedQuantity), quantityToAllocate);
      const newBatchStatus =
        validation.batchAvailableAfter === 0
          ? 'Fully allocated'
          : batch.delayDays > 0
            ? 'Delayed'
            : 'Partially allocated';

      await tx
        .update(supplierBatches)
        .set({
          reservedQuantity: newBatchReserved.toFixed(2),
          batchStatus: newBatchStatus,
          updatedAt: new Date(),
        })
        .where(eq(supplierBatches.id, batch.id));

      // 6. Update order material requirement allocated quantity and fulfillment status
      const newReqAllocated = safeAdd(Number(reqItem.allocatedQuantity), quantityToAllocate);
      const newFulfillmentStatus =
        validation.requirementRemainingAfter === 0 ? 'Fulfilled' : 'Partially Allocated';

      await tx
        .update(orderMaterialRequirements)
        .set({
          allocatedQuantity: newReqAllocated.toFixed(2),
          fulfillmentStatus: newFulfillmentStatus,
          updatedAt: new Date(),
        })
        .where(eq(orderMaterialRequirements.id, reqItem.id));

      // 7. Lock and update material aggregate stock levels
      const matRows = await tx
        .select()
        .from(materials)
        .where(and(eq(materials.id, batch.materialId), eq(materials.organizationId, orgId)))
        .for('update');
      if (matRows.length > 0) {
        const mat = matRows[0];
        const updatedMatAvail = Math.max(
          0,
          safeSubtract(Number(mat.currentAvailableQuantity), quantityToAllocate)
        );
        const updatedMatReserved = safeAdd(Number(mat.reservedQuantity), quantityToAllocate);
        await tx
          .update(materials)
          .set({
            currentAvailableQuantity: updatedMatAvail.toFixed(2),
            reservedQuantity: updatedMatReserved.toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(materials.id, mat.id));
      }

      // 8. Insert batch_allocations record
      const insertedAlloc = await tx
        .insert(batchAllocations)
        .values({
          organizationId: orgId,
          orderId: ord.id,
          orderRequirementId: reqItem.id,
          batchId: batch.id,
          materialId: batch.materialId,
          allocatedQuantity: quantityToAllocate.toFixed(2),
          unitCostSnapshot: batch.unitPurchaseCost,
          allocationStatus: 'Reserved',
          notes: notes || `Allocated ${quantityToAllocate} from ${batch.batchReference}`,
          allocatedBy: req.user!.fullName,
        })
        .returning();

      // 9. Record inventory movement & audit log
      await tx.insert(inventoryMovements).values({
        organizationId: orgId,
        materialId: batch.materialId,
        batchId: batch.id,
        orderId: ord.id,
        movementType: 'Reservation',
        quantityDelta: (-quantityToAllocate).toFixed(2),
        referenceNote: `Reserved ${quantityToAllocate} from ${batch.batchReference} for ${ord.orderReference}`,
      });

      await tx.insert(auditLogs).values({
        organizationId: orgId,
        actorEmail: req.user!.email,
        action: 'ALLOCATE_BATCH_MATERIAL',
        entityType: 'BatchAllocation',
        entityReference: `${batch.batchReference} -> ${ord.orderReference}`,
        details: `Reserved ${quantityToAllocate} units from batch ${batch.batchReference} for order ${ord.orderReference}. Remaining batch available: ${validation.batchAvailableAfter}.`,
      });

      return insertedAlloc[0];
    });

    if (effectiveIdempotencyKey) {
      allocationIdempotencyCache.set(`${orgId}:${effectiveIdempotencyKey}`, {
        createdAt: Date.now(),
        payload: createdAllocation,
      });
    }

    return res.status(201).json(createdAllocation);
  } catch (error: any) {
    console.error('Allocation transaction rejected:', error);
    return res.status(400).json({ error: error.message || 'Failed to allocate batch material.' });
  }
});

/**
 * POST /api/allocations/:id/release
 * Releases or adjusts an existing material reservation under controlled business rules
 * inside a row-locked PostgreSQL transaction.
 */
apiRouter.post('/allocations/:id/release', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = AllocationReleaseSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const orgId = req.organization!.id;
    const allocationId = req.params.id;
    const { releaseQuantity, reason } = parsed.data;

    const result = await db.transaction(async (tx) => {
      const allocRows = await tx
        .select()
        .from(batchAllocations)
        .where(
          and(eq(batchAllocations.id, allocationId), eq(batchAllocations.organizationId, orgId))
        )
        .for('update');

      if (allocRows.length === 0) {
        throw new Error('Batch allocation record not found.');
      }
      const alloc = allocRows[0];

      if (alloc.allocationStatus !== 'Reserved') {
        throw new Error(
          `Cannot release allocation with status "${alloc.allocationStatus}". Only active Reserved allocations can be released.`
        );
      }

      const currentAllocated = Number(alloc.allocatedQuantity);
      const qtyToRelease = releaseQuantity ? releaseQuantity : currentAllocated;

      if (qtyToRelease <= 0 || qtyToRelease > currentAllocated) {
        throw new Error(
          `Invalid release quantity ${qtyToRelease}. Must be between 0.01 and ${currentAllocated}.`
        );
      }

      // Lock batch
      const batchRows = await tx
        .select()
        .from(supplierBatches)
        .where(eq(supplierBatches.id, alloc.batchId))
        .for('update');
      const batch = batchRows[0];

      // Lock requirement
      const reqRows = await tx
        .select()
        .from(orderMaterialRequirements)
        .where(eq(orderMaterialRequirements.id, alloc.orderRequirementId))
        .for('update');
      const reqItem = reqRows[0];

      const remainingInAlloc = safeSubtract(currentAllocated, qtyToRelease);
      const updatedAlloc = await tx
        .update(batchAllocations)
        .set({
          allocatedQuantity: remainingInAlloc > 0 ? remainingInAlloc.toFixed(2) : alloc.allocatedQuantity,
          allocationStatus: remainingInAlloc === 0 ? 'Released' : 'Reserved',
          notes: `${alloc.notes} | Released ${qtyToRelease} (${reason})`,
          updatedAt: new Date(),
        })
        .where(eq(batchAllocations.id, alloc.id))
        .returning();

      if (batch) {
        const newBatchReserved = Math.max(
          0,
          safeSubtract(Number(batch.reservedQuantity), qtyToRelease)
        );
        await tx
          .update(supplierBatches)
          .set({
            reservedQuantity: newBatchReserved.toFixed(2),
            batchStatus:
              batch.delayDays > 0
                ? 'Delayed'
                : newBatchReserved > 0
                  ? 'Partially allocated'
                  : 'Available',
            updatedAt: new Date(),
          })
          .where(eq(supplierBatches.id, batch.id));
      }

      if (reqItem) {
        const newReqAlloc = Math.max(
          0,
          safeSubtract(Number(reqItem.allocatedQuantity), qtyToRelease)
        );
        await tx
          .update(orderMaterialRequirements)
          .set({
            allocatedQuantity: newReqAlloc.toFixed(2),
            fulfillmentStatus:
              newReqAlloc === 0
                ? 'Unallocated'
                : newReqAlloc >= Number(reqItem.requiredQuantity)
                  ? 'Fulfilled'
                  : 'Partially Allocated',
            updatedAt: new Date(),
          })
          .where(eq(orderMaterialRequirements.id, reqItem.id));
      }

      const matRows = await tx
        .select()
        .from(materials)
        .where(eq(materials.id, alloc.materialId))
        .for('update');
      if (matRows.length > 0) {
        const mat = matRows[0];
        await tx
          .update(materials)
          .set({
            currentAvailableQuantity: safeAdd(
              Number(mat.currentAvailableQuantity),
              qtyToRelease
            ).toFixed(2),
            reservedQuantity: Math.max(
              0,
              safeSubtract(Number(mat.reservedQuantity), qtyToRelease)
            ).toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(materials.id, mat.id));
      }

      await tx.insert(inventoryMovements).values({
        organizationId: orgId,
        materialId: alloc.materialId,
        batchId: alloc.batchId,
        orderId: alloc.orderId,
        movementType: 'Release',
        quantityDelta: qtyToRelease.toFixed(2),
        referenceNote: `Released ${qtyToRelease} units from reservation (${reason})`,
      });

      await tx.insert(auditLogs).values({
        organizationId: orgId,
        actorEmail: req.user!.email,
        action: 'RELEASE_ALLOCATION',
        entityType: 'BatchAllocation',
        entityReference: alloc.id.slice(0, 8),
        details: `Released ${qtyToRelease} reserved units (${reason}).`,
      });

      return updatedAlloc[0];
    });

    return res.json(result);
  } catch (error: any) {
    console.error('Failed to release allocation:', error);
    return res.status(400).json({ error: error.message || 'Failed to release allocation.' });
  }
});

// ============================================================================
// 7. DISRUPTIONS & ORDER IMPACT ENGINE (GET/POST /api/disruptions, GET /api/impact/:disruptionId, GET /api/impact/graph)
// ============================================================================
async function computeImpactForDisruption(organizationId: string, disruptionId?: string) {
  const data = await loadWorkspaceDomainData(organizationId);
  const targetDisruption = disruptionId
    ? data.disruptionRows.find((d) => d.id === disruptionId)
    : data.disruptionRows[0];

  if (!targetDisruption) {
    return null;
  }

  const supplierMap = new Map(data.supplierRows.map((s) => [s.id, s]));
  const materialMap = new Map(data.materialRows.map((m) => [m.id, m]));

  return propagateDisruptionImpact({
    disruption: {
      id: targetDisruption.id,
      title: targetDisruption.title,
      disruptionType: targetDisruption.disruptionType,
      batchId: targetDisruption.batchId,
      delayDays: targetDisruption.delayDays,
      shortageQuantity: Number(targetDisruption.shortageQuantity),
      rejectedQuantity: Number(targetDisruption.rejectedQuantity),
      priceIncreasePct: Number(targetDisruption.priceIncreasePct),
    },
    batches: data.batchRows.map((b) => {
      const sup = supplierMap.get(b.supplierId);
      const mat = materialMap.get(b.materialId);
      return {
        id: b.id,
        batchReference: b.batchReference,
        supplierId: b.supplierId,
        supplierName: sup?.name || 'Supplier',
        materialId: b.materialId,
        materialName: mat?.name || 'Material',
        unitOfMeasurement: mat?.unitOfMeasurement || 'units',
        quantityReceived: Number(b.quantityReceived),
        quantityRejected: Number(b.quantityRejected),
        reservedQuantity: Number(b.reservedQuantity),
        consumedQuantity: Number(b.consumedQuantity),
        unitPurchaseCost: Number(b.unitPurchaseCost),
        expectedAvailabilityDate: b.expectedAvailabilityDate,
        actualAvailabilityDate: b.actualAvailabilityDate,
        qualityInspectionStatus: b.qualityInspectionStatus,
        batchStatus: b.batchStatus,
      };
    }),
    allocations: data.allocRows.map((a) => ({
      id: a.id,
      orderId: a.orderId,
      orderRequirementId: a.orderRequirementId,
      batchId: a.batchId,
      materialId: a.materialId,
      allocatedQuantity: Number(a.allocatedQuantity),
      unitCostSnapshot: Number(a.unitCostSnapshot),
      allocationStatus: a.allocationStatus,
    })),
    requirements: data.reqRows.map((r) => {
      const mat = materialMap.get(r.materialId);
      return {
        id: r.id,
        orderId: r.orderId,
        materialId: r.materialId,
        materialName: mat?.name || 'Material',
        unitOfMeasurement: mat?.unitOfMeasurement || 'units',
        standardUnitCost: mat ? Number(mat.standardUnitCost) : 0,
        requiredQuantity: Number(r.requiredQuantity),
        allocatedQuantity: Number(r.allocatedQuantity),
      };
    }),
    orders: data.orderRows.map((o) => ({
      id: o.id,
      orderReference: o.orderReference,
      customerName: o.customerName,
      productName: o.productName,
      orderedQuantity: Number(o.orderedQuantity),
      sellingPricePerUnit: Number(o.sellingPricePerUnit),
      orderDate: o.orderDate,
      customerDeliveryDeadline: o.customerDeliveryDeadline,
      productionDurationDays: o.productionDurationDays,
      priority: o.priority,
      orderStatus: o.orderStatus,
      labourCost: Number(o.labourCost),
      overheadCost: Number(o.overheadCost),
      shippingCost: Number(o.shippingCost),
      lateDeliveryPenaltyPerDay: Number(o.lateDeliveryPenaltyPerDay),
      additionalDisruptionCost: Number(o.additionalDisruptionCost),
    })),
  });
}

apiRouter.get('/disruptions', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const data = await loadWorkspaceDomainData(orgId);
    const batchMap = new Map(data.batchRows.map((b) => [b.id, b]));
    const supplierMap = new Map(data.supplierRows.map((s) => [s.id, s]));
    const materialMap = new Map(data.materialRows.map((m) => [m.id, m]));

    const enriched = data.disruptionRows.map((d) => {
      const b = batchMap.get(d.batchId);
      const s = d.supplierId ? supplierMap.get(d.supplierId) : b ? supplierMap.get(b.supplierId) : undefined;
      const m = d.materialId ? materialMap.get(d.materialId) : b ? materialMap.get(b.materialId) : undefined;
      return {
        ...d,
        shortageQuantity: Number(d.shortageQuantity),
        rejectedQuantity: Number(d.rejectedQuantity),
        priceIncreasePct: Number(d.priceIncreasePct),
        batchReference: b?.batchReference || '',
        supplierName: s?.name || '',
        materialName: m?.name || '',
      };
    });

    return res.json(enriched);
  } catch (error) {
    console.error('Failed to fetch disruptions:', error);
    return res.status(500).json({ error: 'Failed to fetch disruptions.' });
  }
});

apiRouter.post('/disruptions', requireRole(['admin', 'planner']), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = DisruptionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const orgId = req.organization!.id;
    const v = parsed.data;

    const created = await db.transaction(async (tx) => {
      const batchRows = await tx
        .select()
        .from(supplierBatches)
        .where(and(eq(supplierBatches.id, v.batchId), eq(supplierBatches.organizationId, orgId)))
        .for('update');

      if (batchRows.length === 0) {
        throw new Error('Target supplier batch not found.');
      }
      const batch = batchRows[0];

      const effectiveDelay = v.delayDays;
      const revisedActualDate =
        effectiveDelay > 0
          ? addDaysIso(batch.expectedAvailabilityDate, effectiveDelay)
          : batch.actualAvailabilityDate;

      const updatedRejected =
        v.disruptionType === 'Quality rejection'
          ? safeAdd(Number(batch.quantityRejected), v.rejectedQuantity)
          : Number(batch.quantityRejected);

      await tx
        .update(supplierBatches)
        .set({
          delayDays: effectiveDelay,
          actualAvailabilityDate: revisedActualDate,
          quantityRejected: updatedRejected.toFixed(2),
          batchStatus: effectiveDelay > 0 ? 'Delayed' : batch.batchStatus,
          qualityInspectionStatus:
            v.disruptionType === 'Quality rejection'
              ? updatedRejected >= Number(batch.quantityReceived)
                ? 'Rejected'
                : 'Partially approved'
              : batch.qualityInspectionStatus,
          updatedAt: new Date(),
        })
        .where(eq(supplierBatches.id, batch.id));

      const insertedDisruption = await tx
        .insert(disruptions)
        .values({
          organizationId: orgId,
          title: v.title,
          disruptionType: v.disruptionType,
          severity: v.severity,
          supplierId: batch.supplierId,
          batchId: batch.id,
          materialId: batch.materialId,
          delayDays: v.delayDays,
          shortageQuantity: v.shortageQuantity.toFixed(2),
          rejectedQuantity: v.rejectedQuantity.toFixed(2),
          priceIncreasePct: v.priceIncreasePct.toFixed(2),
          status: 'Active',
          description:
            v.description ||
            `${v.disruptionType} logged on batch ${batch.batchReference} (${v.delayDays}d delay).`,
          detectedDate: v.detectedDate || '2026-12-08',
        })
        .returning();

      await tx.insert(auditLogs).values({
        organizationId: orgId,
        actorEmail: req.user!.email,
        action: 'CREATE_DISRUPTION',
        entityType: 'Disruption',
        entityReference: batch.batchReference,
        details: `Logged ${v.disruptionType} "${v.title}" on batch ${batch.batchReference}.`,
      });

      return insertedDisruption[0];
    });

    const impact = await computeImpactForDisruption(orgId, created.id);
    return res.status(201).json({ disruption: created, impact });
  } catch (error: any) {
    console.error('Failed to create disruption:', error);
    return res.status(400).json({ error: error.message || 'Failed to create disruption.' });
  }
});

apiRouter.get('/impact/graph', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const disruptionId = req.query.disruptionId as string | undefined;
    const impact = await computeImpactForDisruption(orgId, disruptionId);
    if (!impact) {
      return res.json({ graphNodes: [], graphEdges: [], affectedOrders: [] });
    }
    return res.json(impact);
  } catch (error: any) {
    console.error('Failed to load impact graph:', error);
    return res.status(500).json({ error: 'Failed to calculate dependency impact graph.' });
  }
});

apiRouter.get('/impact/:disruptionId', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const impact = await computeImpactForDisruption(orgId, req.params.disruptionId);
    if (!impact) {
      return res.status(404).json({ error: 'Disruption not found.' });
    }
    return res.json(impact);
  } catch (error: any) {
    console.error('Failed to compute disruption impact:', error);
    return res.status(500).json({ error: 'Failed to compute disruption impact.' });
  }
});

// ============================================================================
// 8. FINANCIAL INTELLIGENCE ENGINE (GET /api/finance/intelligence)
// ============================================================================
apiRouter.get('/finance/intelligence', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const data = await loadWorkspaceDomainData(orgId);
    const materialMap = new Map(data.materialRows.map((m) => [m.id, m]));
    const supplierMap = new Map(data.supplierRows.map((s) => [s.id, s]));

    const orderFinancials = data.orderRows
      .filter((o) => o.orderStatus !== 'Cancelled')
      .map((o) => {
        const oReqs = data.reqRows.filter((r) => r.orderId === o.id);
        const oAllocs = data.allocRows.filter(
          (a) => a.orderId === o.id && a.allocationStatus === 'Reserved'
        );

        let latestReadyDate = o.orderDate;
        for (const alloc of oAllocs) {
          const b = data.batchRows.find((batch) => batch.id === alloc.batchId);
          if (b && b.actualAvailabilityDate > latestReadyDate) {
            latestReadyDate = b.actualAvailabilityDate;
          }
        }
        const projectedCompletion = addDaysIso(latestReadyDate, o.productionDurationDays);

        return calculateOrderFinancials({
          orderId: o.id,
          orderReference: o.orderReference,
          productName: o.productName,
          customerName: o.customerName,
          orderedQuantity: Number(o.orderedQuantity),
          sellingPricePerUnit: Number(o.sellingPricePerUnit),
          labourCost: Number(o.labourCost),
          overheadCost: Number(o.overheadCost),
          shippingCost: Number(o.shippingCost),
          lateDeliveryPenaltyPerDay: Number(o.lateDeliveryPenaltyPerDay),
          additionalDisruptionCost: Number(o.additionalDisruptionCost),
          customerDeliveryDeadline: o.customerDeliveryDeadline,
          projectedCompletionDate: projectedCompletion,
          allocations: oAllocs.map((a) => {
            const mat = materialMap.get(a.materialId);
            const activePriceDisruption = data.disruptionRows.find(
              (d) =>
                d.batchId === a.batchId &&
                d.status === 'Active' &&
                Number(d.priceIncreasePct) > 0
            );
            return {
              allocatedQuantity: Number(a.allocatedQuantity),
              actualUnitCost: Number(a.unitCostSnapshot),
              standardUnitCost: mat ? Number(mat.standardUnitCost) : Number(a.unitCostSnapshot),
              priceIncreasePct: activePriceDisruption
                ? Number(activePriceDisruption.priceIncreasePct)
                : 0,
            };
          }),
          requirements: oReqs.map((r) => {
            const mat = materialMap.get(r.materialId);
            return {
              requiredQuantity: Number(r.requiredQuantity),
              allocatedQuantity: Number(r.allocatedQuantity),
              standardUnitCost: mat ? Number(mat.standardUnitCost) : 0,
            };
          }),
        });
      });

    const cashFlow = calculateCashFlowSchedule({
      orders: data.orderRows
        .filter((o) => o.orderStatus !== 'Cancelled')
        .map((o) => {
          const fin = orderFinancials.find((f) => f.orderId === o.id);
          return {
            orderReference: o.orderReference,
            productName: o.productName,
            orderDate: o.orderDate,
            projectedCompletionDate:
              o.projectedCompletionDate || addDaysIso(o.orderDate, o.productionDurationDays + 5),
            paymentTerms: o.paymentTerms,
            revenue: fin ? fin.revenue : 0,
            labourCost: Number(o.labourCost),
            overheadCost: Number(o.overheadCost),
            shippingCost: Number(o.shippingCost),
            lateDeliveryPenalty: fin ? fin.lateDeliveryPenalty : 0,
            additionalDisruptionCost: fin ? fin.additionalDisruptionCost : 0,
          };
        }),
      batches: data.batchRows.map((b) => {
        const sup = supplierMap.get(b.supplierId);
        return {
          batchReference: b.batchReference,
          receivedDate: b.receivedDate,
          supplierPaymentTerms: sup ? sup.paymentTerms : 'Net 30',
          quantityReceived: Number(b.quantityReceived),
          unitPurchaseCost: Number(b.unitPurchaseCost),
        };
      }),
    });

    const totals = {
      currency: 'INR',
      totalRevenue: orderFinancials.reduce((s, o) => safeAdd(s, o.revenue), 0),
      totalOriginalProfit: orderFinancials.reduce(
        (s, o) => safeAdd(s, o.originalEstimatedProfit),
        0
      ),
      totalRevisedProfit: orderFinancials.reduce(
        (s, o) => safeAdd(s, o.revisedEstimatedProfit),
        0
      ),
      totalProfitReduction: orderFinancials.reduce((s, o) => safeAdd(s, o.profitReduction), 0),
      totalProcurementVariance: orderFinancials.reduce(
        (s, o) => safeAdd(s, o.procurementCostVariance),
        0
      ),
      totalExpectedLatePenalties: orderFinancials.reduce(
        (s, o) => safeAdd(s, o.lateDeliveryPenalty),
        0
      ),
      peakFundingRequirement: cashFlow.peakFundingRequirement,
      totalInflows: cashFlow.totalInflows,
      totalOutflows: cashFlow.totalOutflows,
      netCashFlow: cashFlow.netCashFlow,
    };

    return res.json({
      totals,
      orderFinancials,
      cashFlowSchedule: cashFlow.schedule,
      isCashFlowComplete: cashFlow.isCashFlowComplete,
      paymentTermsWarnings: cashFlow.paymentTermsWarnings,
      assumptions: cashFlow.assumptions,
    });
  } catch (error) {
    console.error('Failed to compute financial intelligence:', error);
    return res.status(500).json({ error: 'Failed to compute financial intelligence.' });
  }
});

// ============================================================================
// 9. RECOVERY SCENARIO ENGINE (POST /api/recovery/scenarios, GET /api/recovery/scenarios/:disruptionId)
// ============================================================================
apiRouter.post('/recovery/scenarios', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const { disruptionId, forceRecalculate } = req.body || {};

    if (forceRecalculate && req.user?.role === 'viewer') {
      return res.status(403).json({
        error: 'Forbidden: Role "viewer" does not have permission to recalculate recovery scenarios.',
      });
    }

    const data = await loadWorkspaceDomainData(orgId);
    const targetDisruption = disruptionId
      ? data.disruptionRows.find((d) => d.id === disruptionId)
      : data.disruptionRows[0];

    if (!targetDisruption) {
      return res.status(404).json({ error: 'No active disruption found to evaluate recovery scenarios.' });
    }

    const impact = await computeImpactForDisruption(orgId, targetDisruption.id);
    if (!impact) {
      return res.status(404).json({ error: 'Could not compute impact for disruption.' });
    }

    const affectedBatch = data.batchRows.find((b) => b.id === targetDisruption.batchId)!;
    const supplierMap = new Map(data.supplierRows.map((s) => [s.id, s]));

    // Compute actual baseline peak funding from workspace cash-flow schedule (never hardcode 2850000)
    const baselineCashFlow = calculateCashFlowSchedule({
      orders: data.orderRows
        .filter((o) => o.orderStatus !== 'Cancelled')
        .map((o) => {
          const ao = impact.affectedOrders.find((a) => a.orderId === o.id);
          return {
            orderReference: o.orderReference,
            productName: o.productName,
            orderDate: o.orderDate,
            projectedCompletionDate:
              ao?.revisedCompletionDate ||
              o.projectedCompletionDate ||
              addDaysIso(o.orderDate, o.productionDurationDays),
            paymentTerms: o.paymentTerms,
            revenue: Number(o.orderedQuantity) * Number(o.sellingPricePerUnit),
            labourCost: Number(o.labourCost),
            overheadCost: Number(o.overheadCost),
            shippingCost: Number(o.shippingCost),
            lateDeliveryPenalty: ao ? ao.financialImpact.lateDeliveryPenalty : 0,
            additionalDisruptionCost: Number(o.additionalDisruptionCost),
          };
        }),
      batches: data.batchRows.map((b) => {
        const sup = supplierMap.get(b.supplierId);
        return {
          batchReference: b.batchReference,
          receivedDate: b.receivedDate,
          supplierPaymentTerms: sup ? sup.paymentTerms : 'Net 30',
          quantityReceived: Number(b.quantityReceived),
          unitPurchaseCost: Number(b.unitPurchaseCost),
        };
      }),
    });

    const dynamicBaselinePeakFunding = baselineCashFlow.peakFundingRequirement;

    const latestDisruptedCompletion =
      impact.affectedOrders.reduce(
        (maxDate, o) => (o.revisedCompletionDate > maxDate ? o.revisedCompletionDate : maxDate),
        affectedBatch?.actualAvailabilityDate || '2026-12-16'
      ) || '2026-12-22';

    const baselineProtectedCount = impact.affectedOrders.filter((o) => o.lateDays === 0).length;
    const baselineMarginPct =
      impact.totalRevenueExposed > 0
        ? Number(((impact.totalRevisedProfit / impact.totalRevenueExposed) * 100).toFixed(2))
        : 0;

    const originalBaseline = {
      strategyCode: 'BASE',
      strategyName: 'Unmitigated Disrupted Baseline (No Recovery Action)',
      description: `Absorb the ${targetDisruption.delayDays}-day disruption on ${affectedBatch?.batchReference || 'shared batch'} without procurement intervention; incur contractual SLA late penalties.`,
      additionalMaterialCost: 0,
      procurementCostDifference: 0,
      latePenaltiesIncurred: impact.totalLatePenalties,
      revisedMaterialAvailabilityDate: affectedBatch?.actualAvailabilityDate || '2026-12-16',
      revisedCompletionDate: latestDisruptedCompletion,
      deliveryStatus: impact.totalLatePenalties > 0 ? 'Late Penalty' : 'On Time',
      originalProfit: impact.totalOriginalProfit,
      revisedProfit: impact.totalRevisedProfit,
      profitMarginPct: baselineMarginPct,
      peakCashRequirement: dynamicBaselinePeakFunding,
      ordersProtectedCount: baselineProtectedCount,
      totalAffectedOrders: impact.affectedOrders.length,
    };

    // Strict selection of distinct alternative batch (never fall back to affectedBatch!)
    const altBatch =
      data.batchRows.find(
        (b) =>
          b.materialId === affectedBatch.materialId &&
          b.id !== affectedBatch.id &&
          (b.qualityInspectionStatus === 'Approved' ||
            b.qualityInspectionStatus === 'Partially approved') &&
          b.batchStatus !== 'Closed' &&
          calculateBatchAvailableQuantity(b) > 0
      ) || null;

    // Strict selection of distinct approved alternative supplier (never fall back to supplierRows[0]!)
    const altSupplier =
      data.supplierRows.find(
        (s) => s.isActive && s.isAlternativeApproved && s.id !== affectedBatch.supplierId
      ) || null;

    const mat = data.materialRows.find((m) => m.id === affectedBatch.materialId);

    const totalAllocatedOnBatch = data.allocRows
      .filter((a) => a.batchId === affectedBatch.id && a.allocationStatus === 'Reserved')
      .reduce((s, a) => s + Number(a.allocatedQuantity), 0);

    const evaluated = evaluateRecoveryScenarios({
      disruptionId: targetDisruption.id,
      detectedDate: targetDisruption.detectedDate,
      affectedBatchId: affectedBatch.id,
      affectedBatchReference: affectedBatch.batchReference,
      affectedBatchUnitCost: Number(affectedBatch.unitPurchaseCost),
      affectedBatchExpectedDate: affectedBatch.expectedAvailabilityDate,
      affectedBatchRevisedDate: affectedBatch.actualAvailabilityDate,
      totalAllocatedOnAffectedBatch: totalAllocatedOnBatch,
      alternativeSupplier: altSupplier
        ? {
            id: altSupplier.id,
            name: altSupplier.name.replace(' (Synthetic)', ''),
            unitCost: mat?.alternativeUnitCost
              ? Number(mat.alternativeUnitCost)
              : Number(affectedBatch.unitPurchaseCost) * 1.07,
            leadTimeDays: mat?.alternativeLeadTimeDays || altSupplier.standardLeadTimeDays,
            isAlternativeApproved: altSupplier.isAlternativeApproved,
          }
        : null,
      eligibleAlternativeBatch: altBatch
        ? {
            id: altBatch.id,
            batchReference: altBatch.batchReference,
            availableQuantity: calculateBatchAvailableQuantity(altBatch),
            unitCost: Number(altBatch.unitPurchaseCost),
            availabilityDate: altBatch.actualAvailabilityDate,
          }
        : null,
      expeditePremiumPct: 12,
      expediteDaysSaved: Math.max(1, targetDisruption.delayDays - 2),
      negotiatedExtensionDays: Math.max(2, targetDisruption.delayDays - 2),
      baselinePeakFunding: dynamicBaselinePeakFunding,
      affectedOrders: impact.affectedOrders,
    });

    const evaluatedByCode = new Map(evaluated.map((ev) => [ev.strategyCode, ev]));

    // Check if scenarios already exist for this disruption in PostgreSQL
    const existingScenarios = await db
      .select()
      .from(recoveryScenarios)
      .where(
        and(
          eq(recoveryScenarios.organizationId, orgId),
          eq(recoveryScenarios.disruptionId, targetDisruption.id)
        )
      )
      .orderBy(recoveryScenarios.strategyCode);

    if (existingScenarios.length > 0 && !forceRecalculate) {
      return res.json({
        disruption: targetDisruption,
        originalBaseline,
        scenarios: existingScenarios.map((s) => {
          const ev = evaluatedByCode.get(s.strategyCode as 'A' | 'B' | 'C' | 'D');
          return {
            ...s,
            additionalMaterialCost: Number(s.additionalMaterialCost),
            procurementCostDifference: Number(s.procurementCostDifference),
            revisedProfit: Number(s.revisedProfit),
            profitMarginPct: Number(s.profitMarginPct),
            peakCashRequirement: Number(s.peakCashRequirement),
            fullyProtectedOrdersCount: ev?.fullyProtectedOrdersCount ?? s.ordersProtectedCount,
            partiallyProtectedOrdersCount: ev?.partiallyProtectedOrdersCount ?? 0,
            unprotectedOrdersCount:
              ev?.unprotectedOrdersCount ??
              Math.max(0, impact.affectedOrders.length - s.ordersProtectedCount),
            remainingShortageQuantity: ev?.remainingShortageQuantity ?? 0,
            feasibilityStatus: ev?.feasibilityStatus ?? 'Feasible',
            infeasibilityReason: ev?.infeasibilityReason ?? null,
          };
        }),
      });
    }

    const savedScenarios = await db.transaction(async (tx) => {
      await tx
        .delete(recoveryScenarios)
        .where(
          and(
            eq(recoveryScenarios.organizationId, orgId),
            eq(recoveryScenarios.disruptionId, targetDisruption.id)
          )
        );

      // Never auto-select any strategy on creation; human decision-makers must explicitly select
      const inserted = await tx
        .insert(recoveryScenarios)
        .values(
          evaluated.map((ev) => ({
            organizationId: orgId,
            disruptionId: targetDisruption.id,
            strategyCode: ev.strategyCode,
            strategyName: ev.strategyName,
            description: ev.description,
            additionalMaterialCost: ev.additionalMaterialCost.toFixed(2),
            procurementCostDifference: ev.procurementCostDifference.toFixed(2),
            revisedMaterialAvailabilityDate: ev.revisedMaterialAvailabilityDate,
            revisedCompletionDate: ev.revisedCompletionDate,
            deliveryStatus: ev.deliveryStatus,
            revisedProfit: ev.revisedProfit.toFixed(2),
            profitMarginPct: ev.profitMarginPct.toFixed(2),
            peakCashRequirement: ev.peakCashRequirement.toFixed(2),
            ordersProtectedCount: ev.ordersProtectedCount,
            isSelected: false,
            selectedBy: null,
            selectedAt: null,
            managementNotes: ev.managementNotes,
          }))
        )
        .returning();

      return inserted;
    });

    return res.json({
      disruption: targetDisruption,
      originalBaseline,
      scenarios: savedScenarios.map((s) => {
        const ev = evaluatedByCode.get(s.strategyCode as 'A' | 'B' | 'C' | 'D');
        return {
          ...s,
          additionalMaterialCost: Number(s.additionalMaterialCost),
          procurementCostDifference: Number(s.procurementCostDifference),
          revisedProfit: Number(s.revisedProfit),
          profitMarginPct: Number(s.profitMarginPct),
          peakCashRequirement: Number(s.peakCashRequirement),
          fullyProtectedOrdersCount: ev?.fullyProtectedOrdersCount ?? s.ordersProtectedCount,
          partiallyProtectedOrdersCount: ev?.partiallyProtectedOrdersCount ?? 0,
          unprotectedOrdersCount:
            ev?.unprotectedOrdersCount ??
            Math.max(0, impact.affectedOrders.length - s.ordersProtectedCount),
          remainingShortageQuantity: ev?.remainingShortageQuantity ?? 0,
          feasibilityStatus: ev?.feasibilityStatus ?? 'Feasible',
          infeasibilityReason: ev?.infeasibilityReason ?? null,
        };
      }),
    });
  } catch (error: any) {
    console.error('Failed to evaluate recovery scenarios:', error);
    return res.status(500).json({ error: 'Failed to evaluate recovery scenarios.' });
  }
});

apiRouter.post(
  '/recovery/scenarios/:id/select',
  requireRole(['admin', 'planner', 'finance']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const orgId = req.organization!.id;
      const scenarioId = req.params.id;
      const { managementNotes } = req.body || {};

      const updated = await db.transaction(async (tx) => {
        const targetRows = await tx
          .select()
          .from(recoveryScenarios)
          .where(
            and(
              eq(recoveryScenarios.id, scenarioId),
              eq(recoveryScenarios.organizationId, orgId)
            )
          );
        if (targetRows.length === 0) {
          throw new Error('Recovery scenario not found.');
        }
        const target = targetRows[0];

        // Deselect sibling scenarios for the same disruption
        await tx
          .update(recoveryScenarios)
          .set({ isSelected: false, updatedAt: new Date() })
          .where(
            and(
              eq(recoveryScenarios.disruptionId, target.disruptionId),
              eq(recoveryScenarios.organizationId, orgId)
            )
          );

        const selected = await tx
          .update(recoveryScenarios)
          .set({
            isSelected: true,
            selectedBy: req.user!.fullName,
            selectedAt: new Date(),
            managementNotes:
              managementNotes !== undefined ? String(managementNotes) : target.managementNotes,
            updatedAt: new Date(),
          })
          .where(eq(recoveryScenarios.id, scenarioId))
          .returning();

        await tx.insert(auditLogs).values({
          organizationId: orgId,
          actorEmail: req.user!.email,
          action: 'SELECT_RECOVERY_SCENARIO',
          entityType: 'RecoveryScenario',
          entityReference: `Strategy ${target.strategyCode}`,
          details: `Management recorded recovery decision: Strategy ${target.strategyCode} — ${target.strategyName}.`,
        });

        return selected[0];
      });

      return res.json(updated);
    } catch (error: any) {
      console.error('Failed to record recovery decision:', error);
      return res.status(400).json({ error: error.message || 'Failed to record recovery decision.' });
    }
  }
);

apiRouter.post('/recovery/explain', aiRateLimiter, async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const { disruptionId } = req.body || {};

    const impact = await computeImpactForDisruption(orgId, disruptionId);
    if (!impact) {
      return res.status(404).json({ error: 'Disruption impact not found.' });
    }

    const scenarios = await db
      .select()
      .from(recoveryScenarios)
      .where(
        and(
          eq(recoveryScenarios.organizationId, orgId),
          eq(recoveryScenarios.disruptionId, impact.disruptionId)
        )
      )
      .orderBy(recoveryScenarios.strategyCode);

    const explanation = await explainRecoveryScenariosWithGemini({
      disruptionTitle: impact.disruptionTitle,
      affectedBatchReference: impact.affectedBatchReference,
      affectedOrdersSummary: impact.affectedOrders.map((o) => ({
        orderReference: o.orderReference,
        productName: o.productName,
        customerName: o.customerName,
        lateDays: o.lateDays,
        latePenaltyINR: o.financialImpact.lateDeliveryPenalty,
        revisedProfitINR: o.financialImpact.revisedEstimatedProfit,
      })),
      scenarios: scenarios.map((s) => ({
        strategyCode: s.strategyCode,
        strategyName: s.strategyName,
        procurementCostDifference: Number(s.procurementCostDifference),
        revisedCompletionDate: s.revisedCompletionDate,
        deliveryStatus: s.deliveryStatus,
        revisedProfit: Number(s.revisedProfit),
        profitMarginPct: Number(s.profitMarginPct),
        ordersProtectedCount: s.ordersProtectedCount,
      })),
    });

    return res.json({ explanation });
  } catch (error: any) {
    console.error('Gemini explanation error:', error);
    return res.status(500).json({
      error:
        error.message ||
        'Failed to generate Gemini explanation. Verify GEMINI_API_KEY in Settings > Secrets.',
    });
  }
});

// ============================================================================
// 10. GEMINI DOCUMENT INTELLIGENCE & HUMAN REVIEW (POST /api/ai/extract-document)
// ============================================================================
apiRouter.get('/documents', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const docs = await db
      .select()
      .from(documents)
      .where(eq(documents.organizationId, orgId))
      .orderBy(desc(documents.createdAt));

    return res.json(docs);
  } catch (error) {
    console.error('Failed to fetch documents:', error);
    return res.status(500).json({ error: 'Failed to fetch documents.' });
  }
});

apiRouter.post(
  '/ai/extract-document',
  requireRole(['admin', 'planner']),
  aiRateLimiter,
  async (req: AuthenticatedRequest, res) => {
    try {
      const orgId = req.organization!.id;
      const { documentTitle, documentType, sourceReference, rawText, pdfBase64, pdfMimeType } =
        req.body || {};

      if (!documentTitle || String(documentTitle).trim().length < 2) {
        return res.status(400).json({ error: 'Document title is required.' });
      }

      const hasPdf = pdfBase64 !== undefined && pdfBase64 !== null && String(pdfBase64) !== '';
      const hasRawText = Boolean(rawText && String(rawText).trim().length >= 10);

      if (!hasPdf && !hasRawText) {
        return res.status(400).json({
          error:
            'Either a valid PDF file upload or raw text content (min 10 chars) is required.',
        });
      }

      let validatedPdfPreview = '';
      if (hasPdf) {
        try {
          const pdfValidation = validatePdfUpload(String(pdfBase64), pdfMimeType);
          validatedPdfPreview = pdfValidation.extractedAsciiPreview;
        } catch (pdfErr: any) {
          return res.status(400).json({
            error: pdfErr.message || 'Invalid PDF file uploaded.',
          });
        }
      }

      const validType: 'Purchase Order' | 'Supplier Invoice' | 'Supplier Email' =
        documentType === 'Purchase Order' ||
        documentType === 'Supplier Invoice' ||
        documentType === 'Supplier Email'
          ? documentType
          : 'Supplier Email';

      const extracted = await extractDocumentWithGemini({
        documentTitle: String(documentTitle).trim(),
        documentType: validType,
        sourceReference: String(sourceReference || documentTitle).trim(),
        rawText: hasRawText ? String(rawText) : undefined,
        pdfBase64: hasPdf ? String(pdfBase64) : undefined,
        pdfMimeType: pdfMimeType ? String(pdfMimeType) : undefined,
      });

      const storedRawText = hasRawText
        ? String(rawText)
        : validatedPdfPreview || `[PDF Document Upload: ${String(sourceReference || documentTitle)}]`;

      // Save in 'Pending Human Review' state — never auto-commit as a confirmed order or transaction until human approves
      const saved = await db
        .insert(documents)
        .values({
          organizationId: orgId,
          documentTitle: String(documentTitle).trim(),
          documentType: extracted.documentType,
          sourceReference: String(sourceReference || documentTitle).trim(),
          rawText: storedRawText,
          extractedJson: extracted,
          missingFields: extracted.missingFields,
          detectedDelayDays: extracted.detectedDelayDays,
          summary: extracted.executiveSummary,
          reviewStatus: 'Pending Human Review',
        })
        .returning();

      await db.insert(auditLogs).values({
        organizationId: orgId,
        actorEmail: req.user!.email,
        action: 'AI_EXTRACT_DOCUMENT',
        entityType: 'Document',
        entityReference: saved[0].documentTitle,
        details: `Extracted structured JSON via Gemini (${hasPdf ? 'PDF upload' : 'text input'}, ${extracted.missingFields.length} missing fields flagged, review status: Pending Human Review).`,
      });

      return res.status(201).json(saved[0]);
    } catch (error: any) {
      console.error('Gemini document extraction error:', error);
      return res.status(500).json({
        error:
          error.message ||
          'Gemini document extraction failed. Please check your GEMINI_API_KEY in Settings > Secrets.',
      });
    }
  }
);

apiRouter.patch(
  '/documents/:id/review',
  requireRole(['admin', 'planner']),
  async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const docId = req.params.id;
    const { reviewStatus, extractedJson } = req.body || {};

    if (reviewStatus !== 'Approved' && reviewStatus !== 'Rejected') {
      return res.status(400).json({ error: 'Review status must be Approved or Rejected.' });
    }

    const updated = await db
      .update(documents)
      .set({
        reviewStatus,
        extractedJson: extractedJson !== undefined ? extractedJson : undefined,
        reviewedBy: req.user!.fullName,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(documents.id, docId), eq(documents.organizationId, orgId)))
      .returning();

    if (updated.length === 0) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    await db.insert(auditLogs).values({
      organizationId: orgId,
      actorEmail: req.user!.email,
      action: `DOCUMENT_REVIEW_${reviewStatus.toUpperCase()}`,
      entityType: 'Document',
      entityReference: updated[0].documentTitle,
      details: `Human reviewer ${req.user!.fullName} marked extracted document "${updated[0].documentTitle}" as ${reviewStatus}.`,
    });

    return res.json(updated[0]);
  } catch (error) {
    console.error('Failed to update document review status:', error);
    return res.status(500).json({ error: 'Failed to update document review status.' });
  }
});

/**
 * POST /api/documents/:id/commit-order
 * Saves a human-reviewed and corrected document extraction as a confirmed customer order
 * in PostgreSQL, recording the source document reference in the order description and audit logs.
 */
apiRouter.post(
  '/documents/:id/commit-order',
  requireRole(['admin', 'planner']),
  async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const docId = req.params.id;
    const body = req.body || {};

    const result = await db.transaction(async (tx) => {
      const docRows = await tx
        .select()
        .from(documents)
        .where(and(eq(documents.id, docId), eq(documents.organizationId, orgId)))
        .for('update');

      if (docRows.length === 0) {
        throw new Error('NOT_FOUND:Document not found.');
      }
      const doc = docRows[0];
      const existingJson = (doc.extractedJson || {}) as Record<string, any>;

      const customerName = String(
        body.customerName || existingJson.customerName || 'Reliance Lifestyle Retail Ltd'
      ).trim();
      const rawOrderRef = String(
        body.orderReference ||
          existingJson.orderReference ||
          `ORD-DOC-${Date.now().toString().slice(-4)}`
      ).trim();
      const productName = String(
        body.productName ||
          existingJson.lineItems?.[0]?.description ||
          'Executive Combed Cotton Oxford Shirts'
      ).trim();
      const orderedQuantity = Number(
        body.orderedQuantity ?? existingJson.lineItems?.[0]?.quantity ?? 1000
      );
      const sellingPricePerUnit = Number(
        body.sellingPricePerUnit ?? existingJson.lineItems?.[0]?.unitPrice ?? 650
      );
      const paymentTerms =
        body.paymentTerms === 'Advance 50%' ||
        body.paymentTerms === 'Net 15' ||
        body.paymentTerms === 'Net 30' ||
        body.paymentTerms === 'Net 45'
          ? body.paymentTerms
          : 'Net 30';
      const customerDeliveryDeadline = String(
        body.customerDeliveryDeadline ||
          existingJson.revisedDeliveryDate ||
          existingJson.originalDeliveryDate ||
          '2026-12-24'
      ).trim();
      const sourceRef = String(
        body.sourceReference || doc.sourceReference || doc.documentTitle
      ).trim();

      if (!customerName || !productName || orderedQuantity <= 0 || sellingPricePerUnit <= 0) {
        throw new Error(
          'VALIDATION:Customer name, product name, positive ordered quantity, and positive unit price are required to commit a confirmed order.'
        );
      }

      // Ensure unique orderReference in PostgreSQL if the extracted reference already exists
      const existingOrderWithRef = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.organizationId, orgId), eq(orders.orderReference, rawOrderRef)));

      const finalOrderRef =
        existingOrderWithRef.length > 0
          ? `${rawOrderRef}-DOC${Date.now().toString().slice(-3)}`
          : rawOrderRef;

      // Pick material requirement (either specified materialId or first material in workspace)
      const orgMaterials = await tx
        .select()
        .from(materials)
        .where(eq(materials.organizationId, orgId));
      const targetMat =
        orgMaterials.find((m) => m.id === body.materialId) || orgMaterials[0];
      if (!targetMat) {
        throw new Error('VALIDATION:No materials exist in workspace to link BOM requirement.');
      }

      const requiredQty =
        Number(body.requiredQuantity) > 0
          ? Number(body.requiredQuantity)
          : Number((orderedQuantity * 1.6).toFixed(2));

      // Update document as Approved with human-corrected extractedJson
      const updatedExtractedJson = {
        ...existingJson,
        customerName,
        orderReference: finalOrderRef,
        originalDeliveryDate: customerDeliveryDeadline,
        sourceDocumentName: sourceRef,
        committedOrderReference: finalOrderRef,
      };

      const updatedDocRows = await tx
        .update(documents)
        .set({
          reviewStatus: 'Approved',
          extractedJson: updatedExtractedJson,
          reviewedBy: req.user!.fullName,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(documents.id, doc.id))
        .returning();

      const orderDate = '2026-12-08';
      const productionDurationDays = Number(body.productionDurationDays) || 6;
      const projectedStart = orderDate;
      const projectedCompletion = addDaysIso(projectedStart, productionDurationDays);

      const insertedOrderRows = await tx
        .insert(orders)
        .values({
          organizationId: orgId,
          orderReference: finalOrderRef,
          customerName,
          customerContact: String(body.customerContact || 'procurement@verified-doc.in'),
          productName,
          productDescription: `Confirmed after human review of ${doc.documentType} [Source Ref: ${sourceRef}]`,
          orderedQuantity: orderedQuantity.toFixed(2),
          sellingPricePerUnit: sellingPricePerUnit.toFixed(2),
          paymentTerms,
          orderDate,
          productionDurationDays,
          customerDeliveryDeadline,
          plannedProductionStart: projectedStart,
          projectedCompletionDate: projectedCompletion,
          priority: body.priority || 'High',
          orderStatus: 'Confirmed',
          labourCost: (orderedQuantity * 65).toFixed(2),
          overheadCost: (orderedQuantity * 35).toFixed(2),
          shippingCost: '35000.00',
          lateDeliveryPenaltyPerDay: '25000.00',
          additionalDisruptionCost: '0.00',
        })
        .returning();

      const createdOrder = insertedOrderRows[0];

      await tx.insert(orderMaterialRequirements).values({
        organizationId: orgId,
        orderId: createdOrder.id,
        materialId: targetMat.id,
        requiredQuantity: requiredQty.toFixed(2),
        allocatedQuantity: '0.00',
        fulfillmentStatus: 'Unallocated',
      });

      await tx.insert(auditLogs).values({
        organizationId: orgId,
        actorEmail: req.user!.email,
        action: 'COMMIT_DOCUMENT_TO_ORDER',
        entityType: 'Order',
        entityReference: createdOrder.orderReference,
        details: `Created confirmed order ${createdOrder.orderReference} for ${customerName} (${orderedQuantity} units of ${productName}) after human review. Source Document Reference: ${sourceRef} (Document ID: ${doc.id}).`,
      });

      return {
        document: updatedDocRows[0],
        order: createdOrder,
        sourceReference: sourceRef,
      };
    });

    return res.status(201).json(result);
  } catch (error: any) {
    console.error('Failed to commit document to confirmed order:', error);
    const msg = error.message || '';
    if (msg.startsWith('NOT_FOUND:')) {
      return res.status(404).json({ error: msg.replace('NOT_FOUND:', '') });
    }
    if (msg.startsWith('VALIDATION:')) {
      return res.status(400).json({ error: msg.replace('VALIDATION:', '') });
    }
    return res.status(500).json({ error: 'Failed to commit reviewed document to order.' });
  }
});

// ============================================================================
// 11. DEMO WORKSPACE RESET & AUDIT LOGS
// ============================================================================
apiRouter.post(
  '/demo/reset',
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.organization?.isSyntheticDemo) {
        return res.status(403).json({
          error: 'Demo reset is only permitted on synthetic demonstration workspaces.',
        });
      }
      const orgId = req.organization.id;
      await ensureOrganizationSeeded(orgId, true);
      return res.json({
        reset: true,
        message:
          'Synthetic Demonstration Workspace reset to initial 3 suppliers, 5 materials, 5 batches, 3 customer orders (5,000 shirts live demo), and 6-day delay scenario.',
      });
    } catch (error: any) {
      console.error('Failed to reset demo data:', error);
      return res.status(500).json({ error: 'Failed to reset demonstration data.' });
    }
  }
);

apiRouter.get('/audit-logs', async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.organization!.id;
    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.organizationId, orgId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(50);

    return res.json(logs);
  } catch (error) {
    console.error('Failed to fetch audit logs:', error);
    return res.status(500).json({ error: 'Failed to fetch audit logs.' });
  }
});
