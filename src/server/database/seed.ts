import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  customers,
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
  financialTransactions,
  auditLogs,
} from '../../db/schema.ts';

/**
 * Seeds or resets the Synthetic Demonstration Workspace for an organization
 * using Drizzle ORM's type-safe transaction API.
 */
export async function ensureOrganizationSeeded(organizationId: string, forceReset = false) {
  try {
    const existingSuppliers = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(eq(suppliers.organizationId, organizationId))
      .limit(1);

    if (existingSuppliers.length > 0 && !forceReset) {
      return;
    }

    await db.transaction(async (tx) => {
      if (forceReset) {
        await tx.delete(auditLogs).where(eq(auditLogs.organizationId, organizationId));
        await tx
          .delete(financialTransactions)
          .where(eq(financialTransactions.organizationId, organizationId));
        await tx.delete(documents).where(eq(documents.organizationId, organizationId));
        await tx.delete(scenarioActions).where(eq(scenarioActions.organizationId, organizationId));
        await tx
          .delete(recoveryScenarios)
          .where(eq(recoveryScenarios.organizationId, organizationId));
        await tx.delete(disruptions).where(eq(disruptions.organizationId, organizationId));
        await tx
          .delete(inventoryMovements)
          .where(eq(inventoryMovements.organizationId, organizationId));
        await tx
          .delete(batchAllocations)
          .where(eq(batchAllocations.organizationId, organizationId));
        await tx
          .delete(orderMaterialRequirements)
          .where(eq(orderMaterialRequirements.organizationId, organizationId));
        await tx.delete(orders).where(eq(orders.organizationId, organizationId));
        await tx.delete(supplierBatches).where(eq(supplierBatches.organizationId, organizationId));
        await tx.delete(materials).where(eq(materials.organizationId, organizationId));
        await tx.delete(suppliers).where(eq(suppliers.organizationId, organizationId));
        await tx.delete(customers).where(eq(customers.organizationId, organizationId));
      }

      // 1. Customers (3 synthetic B2B customers)
      const insertedCustomers = await tx
        .insert(customers)
        .values([
          {
            organizationId,
            name: 'Reliance Lifestyle Retail Ltd (Synthetic)',
            contactPerson: 'Vikramaditya Singhania',
            email: 'procurement@reliancelifestyle-demo.in',
            phone: '+91 22 6767 4100',
            address: 'Plot C-44, Bandra Kurla Complex, Mumbai, MH 400051',
            paymentTerms: 'Net 30',
          },
          {
            organizationId,
            name: 'Tata Industrial Services (Synthetic)',
            contactPerson: 'Nandini Deshmukh',
            email: 'supplychain@tataindustrial-demo.in',
            phone: '+91 20 6601 8200',
            address: 'MIDC Pimpri Industrial Area, Pune, MH 411018',
            paymentTerms: 'Net 30',
          },
          {
            organizationId,
            name: 'Myntra Private Brands (Synthetic)',
            contactPerson: 'Rohan Kulkarni',
            email: 'sourcing@myntrabrands-demo.in',
            phone: '+91 80 4000 9100',
            address: 'Outer Ring Road, Bellandur, Bengaluru, KA 560103',
            paymentTerms: 'Net 15',
          },
        ])
        .returning();

      // 2. Suppliers (3 suppliers: Primary Fabric, Alternative Approved Fabric, Trims & Hardware)
      const insertedSuppliers = await tx
        .insert(suppliers)
        .values([
          {
            organizationId,
            name: 'Arvind Fine Mills Pvt Ltd (Synthetic)',
            contactPerson: 'Rajeshwari Patel',
            email: 'dispatch@arvindfinemills-demo.in',
            phone: '+91 79 6826 8000',
            address: 'Naroda Road Textile Zone, Ahmedabad, GJ 380025',
            category: 'Textiles & Fabrics',
            paymentTerms: 'Net 15',
            standardLeadTimeDays: 7,
            notes:
              'Primary woven shirting fabric mill. Experiencing 6-day loom overhaul delay on BCH-FAB-001.',
            isActive: true,
            isAlternativeApproved: false,
            expediteCostPremiumPct: '12.00',
          },
          {
            organizationId,
            name: 'Vardhman Technical Textiles (Synthetic)',
            contactPerson: 'Harpreet Singh Gill',
            email: 'orders@vardhmantextiles-demo.in',
            phone: '+91 161 222 8943',
            address: 'Chandigarh Road Industrial Focal Point, Ludhiana, PB 141010',
            category: 'Textiles & Fabrics',
            paymentTerms: 'Net 30',
            standardLeadTimeDays: 4,
            notes:
              'ISO-9001 approved alternative shirting fabric supplier with rapid 4-day dispatch guarantee.',
            isActive: true,
            isAlternativeApproved: true,
            expediteCostPremiumPct: '8.00',
          },
          {
            organizationId,
            name: 'Coats & YKK Industrial Trims India (Synthetic)',
            contactPerson: 'Suresh Nair',
            email: 'b2b@coatsykk-demo.in',
            phone: '+91 44 2852 1900',
            address: 'Ambattur Industrial Estate, Chennai, TN 600058',
            category: 'Trims & Hardware',
            paymentTerms: 'Net 30',
            standardLeadTimeDays: 5,
            notes:
              'High-tenacity sewing threads, mother-of-pearl buttons, and export packaging supplies.',
            isActive: true,
            isAlternativeApproved: true,
            expediteCostPremiumPct: '10.00',
          },
        ])
        .returning();

      const supArvind = insertedSuppliers[0];
      const supVardhman = insertedSuppliers[1];
      const supCoats = insertedSuppliers[2];

      // 3. Materials (5 materials)
      const insertedMaterials = await tx
        .insert(materials)
        .values([
          {
            organizationId,
            name: '40s Combed Cotton Oxford Fabric (Synthetic)',
            code: 'MAT-FAB-40OX',
            category: 'Woven Fabrics',
            description:
              '100% Giza combed cotton Oxford weave, 145 GSM, mercerized white & sky blue.',
            unitOfMeasurement: 'meters',
            standardUnitCost: '180.00',
            reorderLevel: '5000.00',
            currentAvailableQuantity: '8500.00',
            reservedQuantity: '14500.00',
            rejectedQuantity: '0.00',
            qualityStatus: 'Approved',
            preferredSupplierId: supArvind.id,
            alternativeSupplierId: supVardhman.id,
            alternativeUnitCost: '192.00',
            alternativeLeadTimeDays: 4,
          },
          {
            organizationId,
            name: '18L Mother-of-Pearl Shirt Buttons (Synthetic)',
            code: 'MAT-TRM-BTN18',
            category: 'Trims & Fasteners',
            description: '4-hole laser-engraved shell buttons for executive & workwear shirts.',
            unitOfMeasurement: 'units',
            standardUnitCost: '2.50',
            reorderLevel: '15000.00',
            currentAvailableQuantity: '4500.00',
            reservedQuantity: '83500.00',
            rejectedQuantity: '2000.00',
            qualityStatus: 'Approved',
            preferredSupplierId: supCoats.id,
            alternativeSupplierId: supVardhman.id,
            alternativeUnitCost: '2.75',
            alternativeLeadTimeDays: 3,
          },
          {
            organizationId,
            name: 'High-Tenacity Polyester Core Thread Cones (Synthetic)',
            code: 'MAT-TRM-THD40',
            category: 'Sewing Threads',
            description:
              '5,000m cones, Tex 27 core-spun sewing thread for high-speed lockstitch machines.',
            unitOfMeasurement: 'cones',
            standardUnitCost: '95.00',
            reorderLevel: '250.00',
            currentAvailableQuantity: '300.00',
            reservedQuantity: '900.00',
            rejectedQuantity: '0.00',
            qualityStatus: 'Approved',
            preferredSupplierId: supCoats.id,
            alternativeSupplierId: null,
            alternativeUnitCost: '102.00',
            alternativeLeadTimeDays: 4,
          },
          {
            organizationId,
            name: 'Woven Cotton Collar & Cuff Interlining (Synthetic)',
            code: 'MAT-FUS-COL01',
            category: 'Interlinings',
            description: 'High-density HDPE fusible collar interlining for crisp collar retention.',
            unitOfMeasurement: 'meters',
            standardUnitCost: '45.00',
            reorderLevel: '2000.00',
            currentAvailableQuantity: '0.00',
            reservedQuantity: '0.00',
            rejectedQuantity: '0.00',
            qualityStatus: 'Inspection Pending',
            preferredSupplierId: supArvind.id,
            alternativeSupplierId: supVardhman.id,
            alternativeUnitCost: '49.00',
            alternativeLeadTimeDays: 3,
          },
          {
            organizationId,
            name: 'Export Corrugated Garment Master Cartons (Synthetic)',
            code: 'MAT-PKG-BOX01',
            category: 'Packaging',
            description:
              '5-ply moisture-resistant garment shipping cartons (capacity: 25 shirts/box).',
            unitOfMeasurement: 'boxes',
            standardUnitCost: '60.00',
            reorderLevel: '300.00',
            currentAvailableQuantity: '180.00',
            reservedQuantity: '200.00',
            rejectedQuantity: '0.00',
            qualityStatus: 'Approved',
            preferredSupplierId: supCoats.id,
            alternativeSupplierId: null,
            alternativeUnitCost: '66.00',
            alternativeLeadTimeDays: 2,
          },
        ])
        .returning();

      const matFabric = insertedMaterials[0];
      const matButtons = insertedMaterials[1];
      const matThread = insertedMaterials[2];
      const matInterlining = insertedMaterials[3];

      // 4. Supplier Batches (5 batches)
      const insertedBatches = await tx
        .insert(supplierBatches)
        .values([
          {
            organizationId,
            batchReference: 'BCH-FAB-001',
            supplierId: supArvind.id,
            materialId: matFabric.id,
            quantityReceived: '15000.00',
            quantityRejected: '0.00',
            reservedQuantity: '14500.00',
            consumedQuantity: '0.00',
            unitPurchaseCost: '180.00',
            receivedDate: '2026-12-08',
            expectedAvailabilityDate: '2026-12-10',
            actualAvailabilityDate: '2026-12-16',
            delayDays: 6,
            qualityInspectionStatus: 'Approved',
            batchStatus: 'Delayed',
            notes:
              'Primary Oxford cotton batch shared across ORD-2026-101 (5,000 shirts), ORD-2026-102, and ORD-2026-103. Delayed 6 days due to loom gearbox overhaul at Arvind Fine Mills.',
          },
          {
            organizationId,
            batchReference: 'BCH-FAB-002',
            supplierId: supVardhman.id,
            materialId: matFabric.id,
            quantityReceived: '8000.00',
            quantityRejected: '0.00',
            reservedQuantity: '0.00',
            consumedQuantity: '0.00',
            unitPurchaseCost: '192.00',
            receivedDate: '2026-12-09',
            expectedAvailabilityDate: '2026-12-11',
            actualAvailabilityDate: '2026-12-11',
            delayDays: 0,
            qualityInspectionStatus: 'Approved',
            batchStatus: 'Available',
            notes:
              'Secondary approved Oxford fabric lot from Vardhman Technical Textiles. 8,000 meters unreserved and ready for immediate reallocation.',
          },
          {
            organizationId,
            batchReference: 'BCH-BTN-003',
            supplierId: supCoats.id,
            materialId: matButtons.id,
            quantityReceived: '90000.00',
            quantityRejected: '2000.00',
            reservedQuantity: '83500.00',
            consumedQuantity: '0.00',
            unitPurchaseCost: '2.50',
            receivedDate: '2026-12-07',
            expectedAvailabilityDate: '2026-12-09',
            actualAvailabilityDate: '2026-12-09',
            delayDays: 0,
            qualityInspectionStatus: 'Partially approved',
            batchStatus: 'Partially allocated',
            notes: '88,000 units approved after QA sampling rejected 2,000 chipped buttons.',
          },
          {
            organizationId,
            batchReference: 'BCH-THD-004',
            supplierId: supCoats.id,
            materialId: matThread.id,
            quantityReceived: '1200.00',
            quantityRejected: '0.00',
            reservedQuantity: '900.00',
            consumedQuantity: '0.00',
            unitPurchaseCost: '95.00',
            receivedDate: '2026-12-07',
            expectedAvailabilityDate: '2026-12-09',
            actualAvailabilityDate: '2026-12-09',
            delayDays: 0,
            qualityInspectionStatus: 'Approved',
            batchStatus: 'Partially allocated',
            notes: 'Full lot passed tensile strength inspection on schedule.',
          },
          {
            organizationId,
            batchReference: 'BCH-FUS-005',
            supplierId: supArvind.id,
            materialId: matInterlining.id,
            quantityReceived: '4500.00',
            quantityRejected: '0.00',
            reservedQuantity: '0.00',
            consumedQuantity: '0.00',
            unitPurchaseCost: '45.00',
            receivedDate: '2026-12-09',
            expectedAvailabilityDate: '2026-12-11',
            actualAvailabilityDate: '2026-12-11',
            delayDays: 0,
            qualityInspectionStatus: 'Pending inspection',
            batchStatus: 'Received',
            notes: 'Awaiting QA peel-bond strength lab test before allocation is permitted.',
          },
        ])
        .returning();

      const batchFab1 = insertedBatches[0];
      const batchBtn3 = insertedBatches[2];
      const batchThd4 = insertedBatches[3];

      // 5. Customer Orders (3 orders)
      const insertedOrders = await tx
        .insert(orders)
        .values([
          {
            organizationId,
            orderReference: 'ORD-2026-101',
            customerId: insertedCustomers[0].id,
            customerName: 'Reliance Lifestyle Retail Ltd (Synthetic)',
            customerContact: 'Vikramaditya Singhania · +91 22 6767 4100',
            productName: '5,000 Executive Cotton Oxford Shirts',
            productDescription:
              'Flagship retail order of 5,000 long-sleeve combed cotton Oxford shirts with mother-of-pearl buttons. Linked to shared fabric batch BCH-FAB-001.',
            orderedQuantity: '5000.00',
            sellingPricePerUnit: '650.00',
            orderDate: '2026-12-05',
            customerDeliveryDeadline: '2026-12-18',
            productionDurationDays: 6,
            priority: 'Critical',
            orderStatus: 'Delayed',
            paymentTerms: 'Net 30',
            labourCost: '420000.00',
            overheadCost: '180000.00',
            shippingCost: '45000.00',
            lateDeliveryPenaltyPerDay: '35000.00',
            additionalDisruptionCost: '0.00',
            plannedProductionStart: '2026-12-16',
            projectedCompletionDate: '2026-12-22',
          },
          {
            organizationId,
            orderReference: 'ORD-2026-102',
            customerId: insertedCustomers[1].id,
            customerName: 'Tata Industrial Services (Synthetic)',
            customerContact: 'Nandini Deshmukh · +91 20 6601 8200',
            productName: '2,500 Corporate Workwear Shirts',
            productDescription:
              'Uniform contract for 2,500 durable Oxford weave corporate shirts sharing fabric batch BCH-FAB-001.',
            orderedQuantity: '2500.00',
            sellingPricePerUnit: '620.00',
            orderDate: '2026-12-06',
            customerDeliveryDeadline: '2026-12-19',
            productionDurationDays: 5,
            priority: 'High',
            orderStatus: 'Delayed',
            paymentTerms: 'Net 30',
            labourCost: '210000.00',
            overheadCost: '95000.00',
            shippingCost: '25000.00',
            lateDeliveryPenaltyPerDay: '20000.00',
            additionalDisruptionCost: '0.00',
            plannedProductionStart: '2026-12-16',
            projectedCompletionDate: '2026-12-21',
          },
          {
            organizationId,
            orderReference: 'ORD-2026-103',
            customerId: insertedCustomers[2].id,
            customerName: 'Myntra Private Brands (Synthetic)',
            customerContact: 'Rohan Kulkarni · +91 80 4000 9100',
            productName: '2,000 Casual Oxford Overshirts',
            productDescription:
              'Seasonal drop of 2,000 relaxed-fit Oxford overshirts sharing fabric batch BCH-FAB-001.',
            orderedQuantity: '2000.00',
            sellingPricePerUnit: '710.00',
            orderDate: '2026-12-06',
            customerDeliveryDeadline: '2026-12-20',
            productionDurationDays: 5,
            priority: 'Medium',
            orderStatus: 'Delayed',
            paymentTerms: 'Net 15',
            labourCost: '175000.00',
            overheadCost: '80000.00',
            shippingCost: '20000.00',
            lateDeliveryPenaltyPerDay: '15000.00',
            additionalDisruptionCost: '0.00',
            plannedProductionStart: '2026-12-16',
            projectedCompletionDate: '2026-12-21',
          },
        ])
        .returning();

      const ord101 = insertedOrders[0];
      const ord102 = insertedOrders[1];
      const ord103 = insertedOrders[2];

      // 6. Order Material Requirements (3 per order = 9 total)
      const insertedReqs = await tx
        .insert(orderMaterialRequirements)
        .values([
          {
            organizationId,
            orderId: ord101.id,
            materialId: matFabric.id,
            requiredQuantity: '7500.00',
            allocatedQuantity: '7500.00',
            fulfillmentStatus: 'Fulfilled',
          },
          {
            organizationId,
            orderId: ord101.id,
            materialId: matButtons.id,
            requiredQuantity: '45000.00',
            allocatedQuantity: '45000.00',
            fulfillmentStatus: 'Fulfilled',
          },
          {
            organizationId,
            orderId: ord101.id,
            materialId: matThread.id,
            requiredQuantity: '450.00',
            allocatedQuantity: '450.00',
            fulfillmentStatus: 'Fulfilled',
          },
          {
            organizationId,
            orderId: ord102.id,
            materialId: matFabric.id,
            requiredQuantity: '4000.00',
            allocatedQuantity: '4000.00',
            fulfillmentStatus: 'Fulfilled',
          },
          {
            organizationId,
            orderId: ord102.id,
            materialId: matButtons.id,
            requiredQuantity: '22500.00',
            allocatedQuantity: '22500.00',
            fulfillmentStatus: 'Fulfilled',
          },
          {
            organizationId,
            orderId: ord102.id,
            materialId: matThread.id,
            requiredQuantity: '250.00',
            allocatedQuantity: '250.00',
            fulfillmentStatus: 'Fulfilled',
          },
          {
            organizationId,
            orderId: ord103.id,
            materialId: matFabric.id,
            requiredQuantity: '3500.00',
            allocatedQuantity: '3000.00',
            fulfillmentStatus: 'Partially Allocated',
          },
          {
            organizationId,
            orderId: ord103.id,
            materialId: matButtons.id,
            requiredQuantity: '16000.00',
            allocatedQuantity: '16000.00',
            fulfillmentStatus: 'Fulfilled',
          },
          {
            organizationId,
            orderId: ord103.id,
            materialId: matThread.id,
            requiredQuantity: '200.00',
            allocatedQuantity: '200.00',
            fulfillmentStatus: 'Fulfilled',
          },
        ])
        .returning();

      // 7. Batch Allocations
      await tx.insert(batchAllocations).values([
        {
          organizationId,
          orderId: ord101.id,
          orderRequirementId: insertedReqs[0].id,
          batchId: batchFab1.id,
          materialId: matFabric.id,
          allocatedQuantity: '7500.00',
          unitCostSnapshot: '180.00',
          allocationStatus: 'Reserved',
          notes: 'Primary fabric allocation for 5,000 shirts order (shared batch BCH-FAB-001)',
          allocatedBy: 'Aarav Mehta',
        },
        {
          organizationId,
          orderId: ord101.id,
          orderRequirementId: insertedReqs[1].id,
          batchId: batchBtn3.id,
          materialId: matButtons.id,
          allocatedQuantity: '45000.00',
          unitCostSnapshot: '2.50',
          allocationStatus: 'Reserved',
          notes: 'Mother-of-pearl buttons allocation for ORD-2026-101',
          allocatedBy: 'Aarav Mehta',
        },
        {
          organizationId,
          orderId: ord101.id,
          orderRequirementId: insertedReqs[2].id,
          batchId: batchThd4.id,
          materialId: matThread.id,
          allocatedQuantity: '450.00',
          unitCostSnapshot: '95.00',
          allocationStatus: 'Reserved',
          notes: 'Polyester thread cones allocation for ORD-2026-101',
          allocatedBy: 'Aarav Mehta',
        },
        {
          organizationId,
          orderId: ord102.id,
          orderRequirementId: insertedReqs[3].id,
          batchId: batchFab1.id,
          materialId: matFabric.id,
          allocatedQuantity: '4000.00',
          unitCostSnapshot: '180.00',
          allocationStatus: 'Reserved',
          notes: 'Shared fabric allocation from BCH-FAB-001 for Tata Industrial workwear order',
          allocatedBy: 'Aarav Mehta',
        },
        {
          organizationId,
          orderId: ord102.id,
          orderRequirementId: insertedReqs[4].id,
          batchId: batchBtn3.id,
          materialId: matButtons.id,
          allocatedQuantity: '22500.00',
          unitCostSnapshot: '2.50',
          allocationStatus: 'Reserved',
          notes: 'Button allocation for ORD-2026-102',
          allocatedBy: 'Aarav Mehta',
        },
        {
          organizationId,
          orderId: ord102.id,
          orderRequirementId: insertedReqs[5].id,
          batchId: batchThd4.id,
          materialId: matThread.id,
          allocatedQuantity: '250.00',
          unitCostSnapshot: '95.00',
          allocationStatus: 'Reserved',
          notes: 'Thread allocation for ORD-2026-102',
          allocatedBy: 'Aarav Mehta',
        },
        {
          organizationId,
          orderId: ord103.id,
          orderRequirementId: insertedReqs[6].id,
          batchId: batchFab1.id,
          materialId: matFabric.id,
          allocatedQuantity: '3000.00',
          unitCostSnapshot: '180.00',
          allocationStatus: 'Reserved',
          notes: 'Shared fabric allocation from BCH-FAB-001 for Myntra overshirts order',
          allocatedBy: 'Aarav Mehta',
        },
        {
          organizationId,
          orderId: ord103.id,
          orderRequirementId: insertedReqs[7].id,
          batchId: batchBtn3.id,
          materialId: matButtons.id,
          allocatedQuantity: '16000.00',
          unitCostSnapshot: '2.50',
          allocationStatus: 'Reserved',
          notes: 'Button allocation for ORD-2026-103',
          allocatedBy: 'Aarav Mehta',
        },
        {
          organizationId,
          orderId: ord103.id,
          orderRequirementId: insertedReqs[8].id,
          batchId: batchThd4.id,
          materialId: matThread.id,
          allocatedQuantity: '200.00',
          unitCostSnapshot: '95.00',
          allocationStatus: 'Reserved',
          notes: 'Thread allocation for ORD-2026-103',
          allocatedBy: 'Aarav Mehta',
        },
      ]);

      // 8. Inventory Movements
      await tx.insert(inventoryMovements).values([
        {
          organizationId,
          materialId: matFabric.id,
          batchId: batchFab1.id,
          movementType: 'Receipt',
          quantityDelta: '15000.00',
          referenceNote: 'Batch BCH-FAB-001 logged from Arvind Fine Mills',
        },
        {
          organizationId,
          materialId: matFabric.id,
          batchId: batchFab1.id,
          orderId: ord101.id,
          movementType: 'Reservation',
          quantityDelta: '-7500.00',
          referenceNote: 'Allocated 7,500m to ORD-2026-101 (5,000 Cotton Oxford Shirts)',
        },
        {
          organizationId,
          materialId: matFabric.id,
          batchId: batchFab1.id,
          orderId: ord102.id,
          movementType: 'Reservation',
          quantityDelta: '-4000.00',
          referenceNote: 'Allocated 4,000m to ORD-2026-102 (2,500 Corporate Workwear Shirts)',
        },
        {
          organizationId,
          materialId: matFabric.id,
          batchId: batchFab1.id,
          orderId: ord103.id,
          movementType: 'Reservation',
          quantityDelta: '-3000.00',
          referenceNote: 'Allocated 3,000m to ORD-2026-103 (2,000 Casual Oxford Overshirts)',
        },
        {
          organizationId,
          materialId: matButtons.id,
          batchId: batchBtn3.id,
          movementType: 'Quality_Rejection',
          quantityDelta: '-2000.00',
          referenceNote: 'QA rejected 2,000 chipped shell buttons in batch BCH-BTN-003',
        },
      ]);

      // 9. Active Live Demo Disruption (6-Day Supplier Delay on Shared Batch BCH-FAB-001)
      const insertedDisruptions = await tx
        .insert(disruptions)
        .values([
          {
            organizationId,
            title: '6-Day Supplier Delay on Shared Oxford Fabric Batch BCH-FAB-001',
            disruptionType: 'Supplier delay',
            severity: 'Critical',
            supplierId: supArvind.id,
            batchId: batchFab1.id,
            materialId: matFabric.id,
            delayDays: 6,
            shortageQuantity: '0.00',
            rejectedQuantity: '0.00',
            priceIncreasePct: '0.00',
            status: 'Active',
            description:
              'Arvind Fine Mills reported a 6-day dispatch delay on 15,000m Combed Cotton Oxford batch BCH-FAB-001 (availability shifted from 2026-12-10 to 2026-12-16). Propagates across ORD-2026-101 (5,000 shirts), ORD-2026-102 (2,500 shirts), and ORD-2026-103 (2,000 overshirts).',
            detectedDate: '2026-12-08',
          },
        ])
        .returning();

      const mainDisruption = insertedDisruptions[0];

      // 10. Pre-seeded Recovery Scenarios
      const insertedScenarios = await tx
        .insert(recoveryScenarios)
        .values([
          {
            organizationId,
            disruptionId: mainDisruption.id,
            strategyCode: 'A',
            strategyName:
              'Procure from Alternative Approved Supplier (Vardhman Technical Textiles)',
            description:
              'Source 14,500 meters of 40s Combed Cotton Oxford Fabric from approved secondary mill Vardhman Technical Textiles at INR 192/m with 4-day turnaround (ready 2026-12-12). Eliminates all late delivery penalties across all 3 orders.',
            additionalMaterialCost: '2784000.00',
            procurementCostDifference: '174000.00',
            revisedMaterialAvailabilityDate: '2026-12-12',
            revisedCompletionDate: '2026-12-18',
            deliveryStatus: 'On Time',
            revisedProfit: '2072250.00',
            profitMarginPct: '33.32',
            peakCashRequirement: '3024000.00',
            ordersProtectedCount: 3,
            isSelected: false,
            managementNotes: '',
            aiExplanation:
              'Strategy A protects all 3 orders (including the 5,000-shirt Reliance Lifestyle commitment) by absorbing an INR 1,74,000 procurement variance (INR 12/m delta on 14,500m) to avoid INR 1,95,000 in contractual late penalties, preserving a 33.32% portfolio gross margin.',
          },
          {
            organizationId,
            disruptionId: mainDisruption.id,
            strategyCode: 'B',
            strategyName:
              'Reallocate Available Material from Eligible Batch (BCH-FAB-002)',
            description:
              'Reallocate 7,500 meters of immediately available approved fabric from in-house batch BCH-FAB-002 (8,000m available) to fully protect critical 5,000-shirt order ORD-2026-101 without new external PO lead time.',
            additionalMaterialCost: '1440000.00',
            procurementCostDifference: '90000.00',
            revisedMaterialAvailabilityDate: '2026-12-11',
            revisedCompletionDate: '2026-12-17',
            deliveryStatus: 'Minor Delay',
            revisedProfit: '2101250.00',
            profitMarginPct: '33.78',
            peakCashRequirement: '2940000.00',
            ordersProtectedCount: 1,
            isSelected: false,
            selectedBy: null,
            selectedAt: null,
            managementNotes:
              'Recommended hybrid play: immediately reallocate 7,500m from BCH-FAB-002 to protect ORD-2026-101 (saving INR 1,40,000 in Reliance penalties).',
            aiExplanation:
              'Strategy B leverages 7,500m of existing approved inventory in batch BCH-FAB-002 to immediately shield flagship order ORD-2026-101 (5,000 shirts) from INR 1,40,000 in SLA penalties while requiring only INR 90,000 in unit-cost variance.',
          },
          {
            organizationId,
            disruptionId: mainDisruption.id,
            strategyCode: 'C',
            strategyName: 'Expedite Procurement with Air/Express Freight (+12% Premium)',
            description:
              'Authorize a 12% expedited finishing & express road-air charter premium with Arvind Fine Mills to compress the 6-day delay down to 2 days (material ready 2026-12-12).',
            additionalMaterialCost: '313200.00',
            procurementCostDifference: '313200.00',
            revisedMaterialAvailabilityDate: '2026-12-12',
            revisedCompletionDate: '2026-12-18',
            deliveryStatus: 'On Time',
            revisedProfit: '1933050.00',
            profitMarginPct: '31.08',
            peakCashRequirement: '3163200.00',
            ordersProtectedCount: 3,
            isSelected: false,
            managementNotes: '',
            aiExplanation:
              'Strategy C recovers 4 calendar days so all 3 orders deliver on time, but the 12% expedite surcharge (INR 3,13,200) exceeds the INR 1,95,000 total late delivery penalty exposure, making Strategy A or B financially superior.',
          },
          {
            organizationId,
            disruptionId: mainDisruption.id,
            strategyCode: 'D',
            strategyName: 'Negotiate Adjusted Customer Delivery Deadline (+4 Days)',
            description:
              'Accept the 2026-12-16 batch arrival date and offer a 1.5% commercial invoice rebate across affected buyers in exchange for a 4-day contractual deadline extension.',
            additionalMaterialCost: '0.00',
            procurementCostDifference: '93300.00',
            revisedMaterialAvailabilityDate: '2026-12-16',
            revisedCompletionDate: '2026-12-22',
            deliveryStatus: 'On Time',
            revisedProfit: '2152950.00',
            profitMarginPct: '34.61',
            peakCashRequirement: '2943300.00',
            ordersProtectedCount: 3,
            isSelected: false,
            managementNotes: '',
            aiExplanation:
              'Strategy D yields the highest net profit (INR 21,52,950; 34.61% margin) if customers grant a 4-day SLA waiver for a 1.5% rebate (INR 93,300), though it carries relationship risk on the flagship 5,000-shirt retail launch.',
          },
        ])
        .returning();

      // 11. Scenario Actions
      await tx.insert(scenarioActions).values([
        {
          organizationId,
          scenarioId: insertedScenarios[0].id,
          actionTitle: 'Issue Emergency PO to Vardhman Technical Textiles for 14,500m 40s Oxford',
          actionType: 'Alternative_Procurement',
          targetReference: 'MAT-FAB-40OX',
          estimatedCostImpact: '174000.00',
          status: 'Pending Approval',
        },
        {
          organizationId,
          scenarioId: insertedScenarios[1].id,
          actionTitle:
            'Transfer 7,500m Reservation from BCH-FAB-001 to BCH-FAB-002 for ORD-2026-101',
          actionType: 'Batch_Reallocation',
          targetReference: 'BCH-FAB-002 -> ORD-2026-101',
          estimatedCostImpact: '90000.00',
          status: 'Approved',
        },
      ]);

      // 12. Sample Documents
      await tx.insert(documents).values([
        {
          organizationId,
          documentTitle: 'Arvind Fine Mills — Dispatch Delay Advisory Email (BCH-FAB-001)',
          documentType: 'Supplier Email',
          sourceReference: 'arvind_dispatch_advisory_dec08.eml · Page 1',
          rawText: `From: Rajeshwari Patel <dispatch@arvindfinemills-demo.in>
To: Procurement Desk <procurement@ordermind-demo.in>
Date: 2026-12-08
Subject: URGENT: 6-Day Dispatch Delay on Batch BCH-FAB-001 (40s Combed Cotton Oxford Fabric)

Dear Operations Team,
Please note that our high-speed air-jet weaving line #4 in Ahmedabad suffered an unexpected main gearbox bearing failure last night.
Consequently, Batch BCH-FAB-001 (15,000 meters of MAT-FAB-40OX 40s Combed Cotton Oxford Fabric at INR 180.00/meter, linked to your flagship production order ORD-2026-101) cannot be released on the original availability date of 2026-12-10.
Our revised actual availability date at your factory gate is 2026-12-16 (a 6-day delay).
We can offer an expedited air-charter & overtime finishing option at a 12% surcharge to deliver by 2026-12-12 if authorized by 18:00 IST today.
Regards,
Rajeshwari Patel
VP Dispatch, Arvind Fine Mills Pvt Ltd`,
          extractedJson: {
            documentType: 'Supplier Email',
            sourceDocumentName: 'arvind_dispatch_advisory_dec08.eml',
            pageReferences: ['Page 1, Lines 6-14'],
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
            totalAmount: 2700000,
            lineItems: [
              {
                itemCode: 'MAT-FAB-40OX',
                description: '40s Combed Cotton Oxford Fabric',
                quantity: 15000,
                unit: 'meters',
                unitPrice: 180,
                totalAmount: 2700000,
                pageReference: 'Page 1, Line 8',
              },
            ],
            missingFields: ['documentNumber', 'customerName'],
            disruptionRiskDetected: true,
            executiveSummary:
              'Supplier Arvind Fine Mills reported a 6-day delay on 15,000m fabric batch BCH-FAB-001 (shifting availability from 2026-12-10 to 2026-12-16), impacting order ORD-2026-101.',
          },
          missingFields: ['documentNumber', 'customerName'],
          detectedDelayDays: 6,
          summary:
            'Supplier Arvind Fine Mills reported a 6-day delay on 15,000m fabric batch BCH-FAB-001 (2026-12-10 -> 2026-12-16), offering a 12% expedite option for 2026-12-12 arrival.',
          reviewStatus: 'Pending Human Review',
        },
        {
          organizationId,
          documentTitle: 'Vardhman Technical Textiles — Tax Invoice #VTT-INV-2026-884',
          documentType: 'Supplier Invoice',
          sourceReference: 'vardhman_invoice_884.pdf · Page 1 of 1',
          rawText: `TAX INVOICE: VTT-INV-2026-884
Supplier: Vardhman Technical Textiles, Ludhiana, PB
Invoice Date: 2026-12-09
Batch Reference: BCH-FAB-002
Payment Terms: Net 30
Line 1: MAT-FAB-40OX | 40s Combed Cotton Oxford Fabric | Qty: 9,000 meters | Unit Rate: INR 192.00 | Line Total: INR 17,28,000.00
Expected Availability Date: 2026-12-11
Total Invoice Amount: INR 17,28,000.00`,
          extractedJson: {
            documentType: 'Supplier Invoice',
            sourceDocumentName: 'vardhman_invoice_884.pdf',
            pageReferences: ['Page 1'],
            documentNumber: 'VTT-INV-2026-884',
            supplierName: 'Vardhman Technical Textiles',
            customerName: null,
            batchReference: 'BCH-FAB-002',
            orderReference: null,
            documentDate: '2026-12-09',
            originalDeliveryDate: '2026-12-11',
            revisedDeliveryDate: '2026-12-11',
            detectedDelayDays: 0,
            currency: 'INR',
            totalAmount: 1728000,
            lineItems: [
              {
                itemCode: 'MAT-FAB-40OX',
                description: '40s Combed Cotton Oxford Fabric',
                quantity: 9000,
                unit: 'meters',
                unitPrice: 192,
                totalAmount: 1728000,
                pageReference: 'Page 1, Line 6',
              },
            ],
            missingFields: ['customerName', 'orderReference'],
            disruptionRiskDetected: false,
            executiveSummary:
              'Tax invoice VTT-INV-2026-884 from Vardhman Technical Textiles for 9,000 meters of 40s Combed Cotton Oxford Fabric (Batch BCH-FAB-002) totaling INR 17,28,000.',
          },
          missingFields: ['customerName', 'orderReference'],
          detectedDelayDays: 0,
          summary:
            'Verified supplier invoice VTT-INV-2026-884 for 9,000m Oxford fabric batch BCH-FAB-002 at INR 192/m (INR 17,28,000).',
          reviewStatus: 'Approved',
          reviewedBy: 'Aarav Mehta (Demo Evaluator)',
          reviewedAt: new Date(),
        },
      ]);

      // 13. Financial Transactions
      await tx.insert(financialTransactions).values([
        {
          organizationId,
          batchId: batchFab1.id,
          transactionType: 'Supplier_Payment',
          direction: 'Outflow',
          amount: '2700000.00',
          currency: 'INR',
          scheduledDate: '2026-12-23',
          description: 'Supplier invoice settlement for BCH-FAB-001 (Arvind Fine Mills, Net 15)',
          status: 'Committed',
        },
        {
          organizationId,
          orderId: ord101.id,
          transactionType: 'Customer_Receipt',
          direction: 'Inflow',
          amount: '3110000.00',
          currency: 'INR',
          scheduledDate: '2027-01-21',
          description:
            'Customer receipt from Reliance Lifestyle Retail for ORD-2026-101 (net of 4d penalty)',
          status: 'Projected',
        },
      ]);

      // 14. Audit Logs
      await tx.insert(auditLogs).values([
        {
          organizationId,
          actorEmail: 'system@ordermind-demo.in',
          action: 'SEED_SYNTHETIC_DEMO',
          entityType: 'Workspace',
          entityReference: 'ordermind-synthetic-demo',
          details:
            'Initialized synthetic demo workspace with 3 suppliers, 5 materials, 5 batches, 3 customer orders (5,000 shirts live demo), shared allocations, and 6-day delay disruption.',
        },
      ]);
    });
  } catch (error) {
    console.error('Error seeding synthetic demonstration workspace:', error);
    throw new Error('Failed to seed demonstration data.', { cause: error });
  }
}
