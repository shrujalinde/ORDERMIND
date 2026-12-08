# ORDERMIND — Relational Data Model (`DATA_MODEL.md`)

All 17 tables use PostgreSQL `UUID` primary keys (`DEFAULT gen_random_uuid()`) and enforce tenant isolation via `organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE`. The SQL migration in `database/migrations/0001_initial_schema.sql` is 100% reconciled with the Drizzle ORM schema in `src/db/schema.ts`.

---

## 1. Entity Inventory (17 Tables)

| # | Table Name | Primary Key | Key Foreign Keys | Purpose |
| :- | :--- | :--- | :--- | :--- |
| 1 | `organizations` | `id (UUID)` | — | Multi-tenant workspace root (`slug` unique, `currency`, `is_synthetic_demo`) |
| 2 | `users` | `id (UUID)` | — | Authenticated user identity (`uid` unique, `email`, `full_name`, `role_title`) |
| 3 | `organization_members` | `id (UUID)` | `organization_id`, `user_id` | Maps users to organizations with RBAC `role` (`admin`, `planner`, `finance`, `viewer`) |
| 4 | `customers` | `id (UUID)` | `organization_id` | B2B customer master records and default payment terms |
| 5 | `suppliers` | `id (UUID)` | `organization_id` | Supplier directory, lead times, payment terms, approval flags, expedite cost % |
| 6 | `materials` | `id (UUID)` | `organization_id`, `primary_supplier_id` | Raw material/component master, unit cost, reorder threshold, cached stock counters |
| 7 | `supplier_batches` | `id (UUID)` | `organization_id`, `supplier_id`, `material_id` | Lot-level inventory (`quantity_received`, `quantity_rejected`, `reserved_quantity`, `consumed_quantity`), QA status, availability dates |
| 8 | `orders` | `id (UUID)` | `organization_id`, `customer_id` | Customer manufacturing orders, deadlines, duration, unit selling price, cost components, penalty/day |
| 9 | `order_material_requirements` | `id (UUID)` | `organization_id`, `order_id`, `material_id` | Multi-material BOM requirements (`required_quantity`, `allocated_quantity`, `fulfillment_status`) |
| 10 | `batch_allocations` | `id (UUID)` | `organization_id`, `order_id`, `order_requirement_id`, `batch_id`, `material_id` | Authoritative reservation ledger linking a supplier batch to an order BOM requirement |
| 11 | `inventory_movements` | `id (UUID)` | `organization_id`, `material_id`, `batch_id`, `order_id` | Immutable stock movement log (`Receipt`, `Reservation`, `Release`, `Quality_Rejection`, `Consumption`) |
| 12 | `disruptions` | `id (UUID)` | `organization_id`, `supplier_id`, `batch_id`, `material_id` | Supply chain disruption events (`Supplier delay`, `Material shortage`, `Quality rejection`, `Price increase`, `Batch unavailability`) |
| 13 | `recovery_scenarios` | `id (UUID)` | `organization_id`, `disruption_id` | Evaluated recovery strategies (`A`, `B`, `C`, `D`) with profit, margin, peak cash, and selection state |
| 14 | `scenario_actions` | `id (UUID)` | `organization_id`, `scenario_id` | Action checklist items generated for each recovery strategy |
| 15 | `documents` | `id (UUID)` | `organization_id` | Uploaded procurement documents/PDFs, Gemini JSON extraction, missing fields, and human review status |
| 16 | `financial_transactions` | `id (UUID)` | `organization_id`, `order_id`, `batch_id` | Dated cash-flow inflows and outflows for working-capital analytics |
| 17 | `audit_logs` | `id (UUID)` | `organization_id` | Immutable audit trail recording actor email, action, entity reference, and timestamp |

---

## 2. Database Constraints & Indexes

- **Unique Constraints**:
  - `organizations(slug)`
  - `users(uid)`
  - `organization_members(organization_id, user_id)`
  - `suppliers(organization_id, name)`
  - `materials(organization_id, code)`
  - `supplier_batches(organization_id, batch_reference)`
  - `orders(organization_id, order_reference)`
- **Non-Negative & Balance Check Constraints**:
  - `supplier_batches`: `quantity_received >= 0`, `quantity_rejected >= 0`, `reserved_quantity >= 0`, `consumed_quantity >= 0`, and `quantity_rejected + reserved_quantity + consumed_quantity <= quantity_received`.
  - `orders`: `ordered_quantity > 0`, `selling_price_per_unit >= 0`, `production_duration_days > 0`, `labour_cost >= 0`, `overhead_cost >= 0`, `shipping_cost >= 0`, `late_delivery_penalty_per_day >= 0`.
  - `order_material_requirements`: `required_quantity > 0`, `allocated_quantity >= 0`.
  - `batch_allocations`: `allocated_quantity > 0`, `unit_cost_snapshot >= 0`.
