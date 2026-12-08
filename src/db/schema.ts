import {
  pgTable,
  uuid,
  text,
  integer,
  numeric,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. organizations
export const organizations = pgTable('organizations', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  currency: text('currency').notNull().default('INR'),
  isSyntheticDemo: boolean('is_synthetic_demo').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 2. users
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  roleTitle: text('role_title').notNull().default('Operations Manager'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 3. organization_members
export const organizationMembers = pgTable(
  'organization_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('admin'), // admin | planner | finance | viewer
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('org_members_org_user_idx').on(table.organizationId, table.userId),
    index('org_members_user_idx').on(table.userId),
  ]
);

// 4. customers
export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    contactPerson: text('contact_person').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    address: text('address').notNull(),
    paymentTerms: text('payment_terms').notNull().default('Net 30'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('customers_org_idx').on(table.organizationId)]
);

// 5. suppliers
export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    contactPerson: text('contact_person').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    address: text('address').notNull(),
    category: text('category').notNull(),
    paymentTerms: text('payment_terms').notNull().default('Net 30'),
    standardLeadTimeDays: integer('standard_lead_time_days').notNull().default(7),
    notes: text('notes').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    isAlternativeApproved: boolean('is_alternative_approved').notNull().default(false),
    expediteCostPremiumPct: numeric('expedite_cost_premium_pct', { precision: 6, scale: 2 })
      .notNull()
      .default('12.00'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('suppliers_org_idx').on(table.organizationId),
    uniqueIndex('suppliers_org_name_unique_idx').on(table.organizationId, table.name),
  ]
);

// 6. materials
export const materials = pgTable(
  'materials',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    code: text('code').notNull(),
    category: text('category').notNull(),
    description: text('description').notNull().default(''),
    unitOfMeasurement: text('unit_of_measurement').notNull(), // meters, kg, units, cones, boxes
    standardUnitCost: numeric('standard_unit_cost', { precision: 14, scale: 2 }).notNull(),
    reorderLevel: numeric('reorder_level', { precision: 14, scale: 2 }).notNull(),
    currentAvailableQuantity: numeric('current_available_quantity', {
      precision: 14,
      scale: 2,
    })
      .notNull()
      .default('0.00'),
    reservedQuantity: numeric('reserved_quantity', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    rejectedQuantity: numeric('rejected_quantity', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    qualityStatus: text('quality_status').notNull().default('Approved'),
    preferredSupplierId: uuid('preferred_supplier_id').references(() => suppliers.id, {
      onDelete: 'set null',
    }),
    alternativeSupplierId: uuid('alternative_supplier_id').references(() => suppliers.id, {
      onDelete: 'set null',
    }),
    alternativeUnitCost: numeric('alternative_unit_cost', { precision: 14, scale: 2 }),
    alternativeLeadTimeDays: integer('alternative_lead_time_days'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('materials_org_idx').on(table.organizationId),
    uniqueIndex('materials_org_code_unique_idx').on(table.organizationId, table.code),
  ]
);

// 7. supplier_batches
export const supplierBatches = pgTable(
  'supplier_batches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    batchReference: text('batch_reference').notNull(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    materialId: uuid('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'restrict' }),
    quantityReceived: numeric('quantity_received', { precision: 14, scale: 2 }).notNull(),
    quantityRejected: numeric('quantity_rejected', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    reservedQuantity: numeric('reserved_quantity', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    consumedQuantity: numeric('consumed_quantity', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    unitPurchaseCost: numeric('unit_purchase_cost', { precision: 14, scale: 2 }).notNull(),
    receivedDate: text('received_date').notNull(), // YYYY-MM-DD
    expectedAvailabilityDate: text('expected_availability_date').notNull(), // YYYY-MM-DD
    actualAvailabilityDate: text('actual_availability_date').notNull(), // YYYY-MM-DD
    delayDays: integer('delay_days').notNull().default(0),
    qualityInspectionStatus: text('quality_inspection_status').notNull().default('Approved'),
    batchStatus: text('batch_status').notNull().default('Available'),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('batches_org_idx').on(table.organizationId),
    index('batches_supplier_idx').on(table.supplierId),
    index('batches_material_idx').on(table.materialId),
    uniqueIndex('batches_org_ref_unique_idx').on(table.organizationId, table.batchReference),
  ]
);

// 8. orders
export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    orderReference: text('order_reference').notNull(),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    customerName: text('customer_name').notNull(),
    customerContact: text('customer_contact').notNull(),
    productName: text('product_name').notNull(),
    productDescription: text('product_description').notNull().default(''),
    orderedQuantity: numeric('ordered_quantity', { precision: 14, scale: 2 }).notNull(),
    sellingPricePerUnit: numeric('selling_price_per_unit', { precision: 14, scale: 2 }).notNull(),
    orderDate: text('order_date').notNull(), // YYYY-MM-DD
    customerDeliveryDeadline: text('customer_delivery_deadline').notNull(), // YYYY-MM-DD
    productionDurationDays: integer('production_duration_days').notNull().default(5),
    priority: text('priority').notNull().default('High'), // Critical | High | Medium | Low
    orderStatus: text('order_status').notNull().default('Confirmed'),
    paymentTerms: text('payment_terms').notNull().default('Net 30'),
    labourCost: numeric('labour_cost', { precision: 14, scale: 2 }).notNull().default('0.00'),
    overheadCost: numeric('overhead_cost', { precision: 14, scale: 2 }).notNull().default('0.00'),
    shippingCost: numeric('shipping_cost', { precision: 14, scale: 2 }).notNull().default('0.00'),
    lateDeliveryPenaltyPerDay: numeric('late_delivery_penalty_per_day', {
      precision: 14,
      scale: 2,
    })
      .notNull()
      .default('0.00'),
    additionalDisruptionCost: numeric('additional_disruption_cost', {
      precision: 14,
      scale: 2,
    })
      .notNull()
      .default('0.00'),
    plannedProductionStart: text('planned_production_start'),
    projectedCompletionDate: text('projected_completion_date'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('orders_org_idx').on(table.organizationId),
    uniqueIndex('orders_org_ref_unique_idx').on(table.organizationId, table.orderReference),
  ]
);

// 9. order_material_requirements
export const orderMaterialRequirements = pgTable(
  'order_material_requirements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    materialId: uuid('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'restrict' }),
    requiredQuantity: numeric('required_quantity', { precision: 14, scale: 2 }).notNull(),
    allocatedQuantity: numeric('allocated_quantity', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    fulfillmentStatus: text('fulfillment_status').notNull().default('Unallocated'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('omr_org_idx').on(table.organizationId),
    index('omr_order_idx').on(table.orderId),
    index('omr_material_idx').on(table.materialId),
  ]
);

// 10. batch_allocations
export const batchAllocations = pgTable(
  'batch_allocations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    orderRequirementId: uuid('order_requirement_id')
      .notNull()
      .references(() => orderMaterialRequirements.id, { onDelete: 'cascade' }),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => supplierBatches.id, { onDelete: 'restrict' }),
    materialId: uuid('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'restrict' }),
    allocatedQuantity: numeric('allocated_quantity', { precision: 14, scale: 2 }).notNull(),
    unitCostSnapshot: numeric('unit_cost_snapshot', { precision: 14, scale: 2 }).notNull(),
    allocationStatus: text('allocation_status').notNull().default('Reserved'), // Reserved | Consumed | Released
    notes: text('notes').notNull().default(''),
    allocatedBy: text('allocated_by').notNull().default('System Planner'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('alloc_org_idx').on(table.organizationId),
    index('alloc_order_idx').on(table.orderId),
    index('alloc_batch_idx').on(table.batchId),
    index('alloc_req_idx').on(table.orderRequirementId),
  ]
);

// 11. inventory_movements
export const inventoryMovements = pgTable(
  'inventory_movements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    materialId: uuid('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'cascade' }),
    batchId: uuid('batch_id').references(() => supplierBatches.id, { onDelete: 'set null' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    movementType: text('movement_type').notNull(), // Receipt | Quality_Rejection | Reservation | Release | Adjustment
    quantityDelta: numeric('quantity_delta', { precision: 14, scale: 2 }).notNull(),
    referenceNote: text('reference_note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('inv_mov_org_idx').on(table.organizationId),
    index('inv_mov_material_idx').on(table.materialId),
  ]
);

// 12. disruptions
export const disruptions = pgTable(
  'disruptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    disruptionType: text('disruption_type').notNull(),
    severity: text('severity').notNull().default('Critical'), // Critical | High | Medium
    supplierId: uuid('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => supplierBatches.id, { onDelete: 'cascade' }),
    materialId: uuid('material_id').references(() => materials.id, { onDelete: 'set null' }),
    delayDays: integer('delay_days').notNull().default(0),
    shortageQuantity: numeric('shortage_quantity', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    rejectedQuantity: numeric('rejected_quantity', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    priceIncreasePct: numeric('price_increase_pct', { precision: 6, scale: 2 })
      .notNull()
      .default('0.00'),
    status: text('status').notNull().default('Active'), // Active | Mitigating | Resolved
    description: text('description').notNull().default(''),
    detectedDate: text('detected_date').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('disruptions_org_idx').on(table.organizationId),
    index('disruptions_batch_idx').on(table.batchId),
  ]
);

// 13. recovery_scenarios
export const recoveryScenarios = pgTable(
  'recovery_scenarios',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    disruptionId: uuid('disruption_id')
      .notNull()
      .references(() => disruptions.id, { onDelete: 'cascade' }),
    strategyCode: text('strategy_code').notNull(), // A | B | C | D
    strategyName: text('strategy_name').notNull(),
    description: text('description').notNull(),
    additionalMaterialCost: numeric('additional_material_cost', {
      precision: 14,
      scale: 2,
    }).notNull(),
    procurementCostDifference: numeric('procurement_cost_difference', {
      precision: 14,
      scale: 2,
    }).notNull(),
    revisedMaterialAvailabilityDate: text('revised_material_availability_date').notNull(),
    revisedCompletionDate: text('revised_completion_date').notNull(),
    deliveryStatus: text('delivery_status').notNull(), // On Time | Minor Delay | Late Penalty
    revisedProfit: numeric('revised_profit', { precision: 14, scale: 2 }).notNull(),
    profitMarginPct: numeric('profit_margin_pct', { precision: 6, scale: 2 }).notNull(),
    peakCashRequirement: numeric('peak_cash_requirement', { precision: 14, scale: 2 }).notNull(),
    ordersProtectedCount: integer('orders_protected_count').notNull().default(0),
    isSelected: boolean('is_selected').notNull().default(false),
    selectedBy: text('selected_by'),
    selectedAt: timestamp('selected_at', { withTimezone: true }),
    managementNotes: text('management_notes').notNull().default(''),
    aiExplanation: text('ai_explanation'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('recovery_org_idx').on(table.organizationId),
    index('recovery_disruption_idx').on(table.disruptionId),
    uniqueIndex('recovery_disruption_strategy_idx').on(table.disruptionId, table.strategyCode),
  ]
);

// 14. scenario_actions
export const scenarioActions = pgTable(
  'scenario_actions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    scenarioId: uuid('scenario_id')
      .notNull()
      .references(() => recoveryScenarios.id, { onDelete: 'cascade' }),
    actionTitle: text('action_title').notNull(),
    actionType: text('action_type').notNull(),
    targetReference: text('target_reference').notNull(),
    estimatedCostImpact: numeric('estimated_cost_impact', { precision: 14, scale: 2 }).notNull(),
    status: text('status').notNull().default('Pending Approval'),
    executedAt: timestamp('executed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('scenario_actions_org_idx').on(table.organizationId)]
);

// 15. documents
export const documents = pgTable(
  'documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    documentTitle: text('document_title').notNull(),
    documentType: text('document_type').notNull(), // Purchase Order | Supplier Invoice | Supplier Email
    sourceReference: text('source_reference').notNull(),
    rawText: text('raw_text').notNull(),
    extractedJson: jsonb('extracted_json').notNull(),
    missingFields: jsonb('missing_fields').notNull().default([]),
    detectedDelayDays: integer('detected_delay_days'),
    summary: text('summary').notNull().default(''),
    reviewStatus: text('review_status').notNull().default('Pending Human Review'),
    reviewedBy: text('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('documents_org_idx').on(table.organizationId)]
);

// 16. financial_transactions
export const financialTransactions = pgTable(
  'financial_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'cascade' }),
    batchId: uuid('batch_id').references(() => supplierBatches.id, { onDelete: 'set null' }),
    transactionType: text('transaction_type').notNull(), // Customer_Receipt | Supplier_Payment | Labour_Overhead | Late_Penalty | Disruption_Premium
    direction: text('direction').notNull(), // Inflow | Outflow
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('INR'),
    scheduledDate: text('scheduled_date').notNull(), // YYYY-MM-DD
    description: text('description').notNull(),
    status: text('status').notNull().default('Projected'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('fin_tx_org_idx').on(table.organizationId)]
);

// 17. audit_logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    actorEmail: text('actor_email').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityReference: text('entity_reference').notNull(),
    details: text('details').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('audit_logs_org_idx').on(table.organizationId)]
);
