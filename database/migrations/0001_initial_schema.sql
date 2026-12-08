-- ============================================================================
-- ORDERMIND: Reconciled Initial PostgreSQL Schema Migration (0001_initial_schema.sql)
-- 100% aligned with Drizzle ORM schema in src/db/schema.ts (UUID Primary Keys)
-- Safe & idempotent: uses native PostgreSQL gen_random_uuid() and CREATE TABLE IF NOT EXISTS.
-- ============================================================================

-- 1. organizations
CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  currency TEXT NOT NULL DEFAULT 'INR',
  is_synthetic_demo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- 2. users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role_title TEXT NOT NULL DEFAULT 'Operations Director',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- 3. organization_members
CREATE TABLE IF NOT EXISTS organization_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS org_member_unique_idx ON organization_members(organization_id, user_id);
CREATE INDEX IF NOT EXISTS org_members_org_idx ON organization_members(organization_id);

-- 4. customers
CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  payment_terms TEXT NOT NULL DEFAULT 'Net 30',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS customers_org_idx ON customers(organization_id);

-- 5. suppliers
CREATE TABLE IF NOT EXISTS suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  category TEXT NOT NULL,
  payment_terms TEXT NOT NULL DEFAULT 'Net 30',
  standard_lead_time_days INTEGER NOT NULL DEFAULT 7 CHECK (standard_lead_time_days >= 0),
  notes TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_alternative_approved BOOLEAN NOT NULL DEFAULT FALSE,
  expedite_cost_premium_pct NUMERIC(6, 2) NOT NULL DEFAULT 12.00 CHECK (expedite_cost_premium_pct >= 0),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS suppliers_org_idx ON suppliers(organization_id);
CREATE INDEX IF NOT EXISTS suppliers_category_idx ON suppliers(organization_id, category);
CREATE UNIQUE INDEX IF NOT EXISTS suppliers_org_name_idx ON suppliers(organization_id, name);

-- 6. materials
CREATE TABLE IF NOT EXISTS materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  unit_of_measurement TEXT NOT NULL,
  standard_unit_cost NUMERIC(12, 2) NOT NULL CHECK (standard_unit_cost >= 0),
  minimum_stock_level NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (minimum_stock_level >= 0),
  current_available_quantity NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (current_available_quantity >= 0),
  reserved_quantity NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (reserved_quantity >= 0),
  rejected_quantity NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (rejected_quantity >= 0),
  quality_status TEXT NOT NULL DEFAULT 'Approved',
  primary_supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS materials_org_idx ON materials(organization_id);
CREATE UNIQUE INDEX IF NOT EXISTS materials_org_code_idx ON materials(organization_id, code);

-- 7. supplier_batches
CREATE TABLE IF NOT EXISTS supplier_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  batch_reference TEXT NOT NULL,
  supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  material_id UUID NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  quantity_received NUMERIC(12, 2) NOT NULL CHECK (quantity_received >= 0),
  quantity_rejected NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (quantity_rejected >= 0),
  reserved_quantity NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (reserved_quantity >= 0),
  consumed_quantity NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (consumed_quantity >= 0),
  unit_purchase_cost NUMERIC(12, 2) NOT NULL CHECK (unit_purchase_cost >= 0),
  received_date TEXT NOT NULL,
  expected_availability_date TEXT NOT NULL,
  actual_availability_date TEXT NOT NULL,
  quality_inspection_status TEXT NOT NULL DEFAULT 'Approved',
  batch_status TEXT NOT NULL DEFAULT 'Available',
  delay_days INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT batch_quantities_balance_chk CHECK (quantity_rejected + reserved_quantity + consumed_quantity <= quantity_received)
);
CREATE INDEX IF NOT EXISTS batches_org_idx ON supplier_batches(organization_id);
CREATE INDEX IF NOT EXISTS batches_material_idx ON supplier_batches(material_id);
CREATE INDEX IF NOT EXISTS batches_supplier_idx ON supplier_batches(supplier_id);
CREATE UNIQUE INDEX IF NOT EXISTS batches_org_ref_idx ON supplier_batches(organization_id, batch_reference);

-- 8. orders
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  order_reference TEXT NOT NULL,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_contact TEXT NOT NULL,
  product_name TEXT NOT NULL,
  product_description TEXT NOT NULL DEFAULT '',
  ordered_quantity NUMERIC(12, 2) NOT NULL CHECK (ordered_quantity > 0),
  selling_price_per_unit NUMERIC(12, 2) NOT NULL CHECK (selling_price_per_unit >= 0),
  payment_terms TEXT NOT NULL DEFAULT 'Net 30',
  order_date TEXT NOT NULL,
  production_duration_days INTEGER NOT NULL DEFAULT 5 CHECK (production_duration_days > 0),
  customer_delivery_deadline TEXT NOT NULL,
  planned_production_start TEXT,
  projected_completion_date TEXT,
  priority TEXT NOT NULL DEFAULT 'High',
  order_status TEXT NOT NULL DEFAULT 'Confirmed',
  labour_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (labour_cost >= 0),
  overhead_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (overhead_cost >= 0),
  shipping_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (shipping_cost >= 0),
  late_delivery_penalty_per_day NUMERIC(12, 2) NOT NULL DEFAULT 15000.00 CHECK (late_delivery_penalty_per_day >= 0),
  additional_disruption_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (additional_disruption_cost >= 0),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS orders_org_idx ON orders(organization_id);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders(organization_id, order_status);
CREATE UNIQUE INDEX IF NOT EXISTS orders_org_ref_idx ON orders(organization_id, order_reference);

-- 9. order_material_requirements
CREATE TABLE IF NOT EXISTS order_material_requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  material_id UUID NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  required_quantity NUMERIC(12, 2) NOT NULL CHECK (required_quantity > 0),
  allocated_quantity NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (allocated_quantity >= 0),
  fulfillment_status TEXT NOT NULL DEFAULT 'Unallocated',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS omr_org_idx ON order_material_requirements(organization_id);
CREATE INDEX IF NOT EXISTS omr_order_idx ON order_material_requirements(order_id);
CREATE INDEX IF NOT EXISTS omr_material_idx ON order_material_requirements(material_id);

-- 10. batch_allocations
CREATE TABLE IF NOT EXISTS batch_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_requirement_id UUID NOT NULL REFERENCES order_material_requirements(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES supplier_batches(id) ON DELETE CASCADE,
  material_id UUID NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  allocated_quantity NUMERIC(12, 2) NOT NULL CHECK (allocated_quantity > 0),
  unit_cost_snapshot NUMERIC(12, 2) NOT NULL CHECK (unit_cost_snapshot >= 0),
  allocation_status TEXT NOT NULL DEFAULT 'Reserved',
  notes TEXT NOT NULL DEFAULT '',
  allocated_by TEXT NOT NULL DEFAULT 'Production Planner',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS allocations_org_idx ON batch_allocations(organization_id);
CREATE INDEX IF NOT EXISTS allocations_batch_idx ON batch_allocations(batch_id);
CREATE INDEX IF NOT EXISTS allocations_order_idx ON batch_allocations(order_id);
CREATE INDEX IF NOT EXISTS allocations_req_idx ON batch_allocations(order_requirement_id);

-- 11. inventory_movements
CREATE TABLE IF NOT EXISTS inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  material_id UUID NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES supplier_batches(id) ON DELETE SET NULL,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  movement_type TEXT NOT NULL,
  quantity_delta NUMERIC(12, 2) NOT NULL,
  reference_note TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS inv_movements_org_idx ON inventory_movements(organization_id);
CREATE INDEX IF NOT EXISTS inv_movements_batch_idx ON inventory_movements(batch_id);

-- 12. disruptions
CREATE TABLE IF NOT EXISTS disruptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  disruption_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'Critical',
  supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  batch_id UUID NOT NULL REFERENCES supplier_batches(id) ON DELETE CASCADE,
  material_id UUID REFERENCES materials(id) ON DELETE SET NULL,
  delay_days INTEGER NOT NULL DEFAULT 0,
  shortage_quantity NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  rejected_quantity NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  price_increase_pct NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
  status TEXT NOT NULL DEFAULT 'Active',
  description TEXT NOT NULL,
  detected_date TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS disruptions_org_idx ON disruptions(organization_id);
CREATE INDEX IF NOT EXISTS disruptions_batch_idx ON disruptions(batch_id);

-- 13. recovery_scenarios
CREATE TABLE IF NOT EXISTS recovery_scenarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  disruption_id UUID NOT NULL REFERENCES disruptions(id) ON DELETE CASCADE,
  strategy_code TEXT NOT NULL,
  strategy_name TEXT NOT NULL,
  description TEXT NOT NULL,
  additional_material_cost NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  procurement_cost_difference NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  revised_material_availability_date TEXT NOT NULL,
  revised_completion_date TEXT NOT NULL,
  delivery_status TEXT NOT NULL,
  revised_profit NUMERIC(14, 2) NOT NULL,
  profit_margin_pct NUMERIC(6, 2) NOT NULL,
  peak_cash_requirement NUMERIC(14, 2) NOT NULL,
  orders_protected_count INTEGER NOT NULL DEFAULT 0,
  is_selected BOOLEAN NOT NULL DEFAULT FALSE,
  selected_by TEXT,
  selected_at TIMESTAMP,
  management_notes TEXT NOT NULL DEFAULT '',
  ai_explanation TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS recovery_scenarios_org_idx ON recovery_scenarios(organization_id);
CREATE INDEX IF NOT EXISTS recovery_scenarios_disruption_idx ON recovery_scenarios(disruption_id);

-- 14. scenario_actions
CREATE TABLE IF NOT EXISTS scenario_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  scenario_id UUID NOT NULL REFERENCES recovery_scenarios(id) ON DELETE CASCADE,
  action_order INTEGER NOT NULL DEFAULT 1,
  action_title TEXT NOT NULL,
  owner_role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS scenario_actions_scenario_idx ON scenario_actions(scenario_id);

-- 15. documents
CREATE TABLE IF NOT EXISTS documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  document_title TEXT NOT NULL,
  document_type TEXT NOT NULL,
  source_reference TEXT NOT NULL,
  raw_text TEXT NOT NULL,
  extracted_json JSONB,
  missing_fields JSONB,
  detected_delay_days INTEGER,
  summary TEXT,
  review_status TEXT NOT NULL DEFAULT 'Pending Human Review',
  reviewed_by TEXT,
  reviewed_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS documents_org_idx ON documents(organization_id);

-- 16. financial_transactions
CREATE TABLE IF NOT EXISTS financial_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  batch_id UUID REFERENCES supplier_batches(id) ON DELETE SET NULL,
  transaction_type TEXT NOT NULL,
  direction TEXT NOT NULL,
  amount NUMERIC(14, 2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  scheduled_date TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Projected',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS fin_tx_org_idx ON financial_transactions(organization_id);
CREATE INDEX IF NOT EXISTS fin_tx_date_idx ON financial_transactions(organization_id, scheduled_date);

-- 17. audit_logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_reference TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS audit_logs_org_idx ON audit_logs(organization_id);
