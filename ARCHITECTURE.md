# ORDERMIND — System Architecture (`ARCHITECTURE.md`)

## 1. Layered System Architecture

ORDERMIND enforces a strict separation of concerns across four layers:

```
┌───────────────────────────────────────────────────────────────────────────┐
│ 1. PRESENTATION LAYER (React 19 + TypeScript + Tailwind CSS v4)           │
│    - src/App.tsx (Authenticated Shell, Global Search, Navigation)         │
│    - src/features/* (Overview, Suppliers, Materials/Batches, Orders,      │
│      Material Distribution, Impact Graph, Financial Intelligence,         │
│      Recovery Scenarios, Document Intelligence, Audit Logs)               │
└────────────────────────────────────┬──────────────────────────────────────┘
                                     │ Bearer Token (Firebase ID Token / Signed HMAC Token)
┌────────────────────────────────────▼──────────────────────────────────────┐
│ 2. API & SECURITY MIDDLEWARE LAYER (Express.js)                           │
│    - server.ts (/api/health, /api/health/ready, static SPA, SIGTERM)      │
│    - src/server/config/env.ts (Zod-validated runtime configuration)       │
│    - src/server/middleware/auth.ts (Token verification, exp enforcement,  │
│      atomic tenant provisioning, requireRole RBAC, sliding rate limiter)  │
│    - src/server/routes/api.ts (REST endpoints, cross-org FK guards)       │
└───────────────┬───────────────────────────────────────────┬───────────────┘
                │                                           │
┌───────────────▼───────────────────────────┐ ┌─────────────▼───────────────┐
│ 3. DETERMINISTIC DOMAIN ENGINES           │ │ 4. AI INTELLIGENCE LAYER    │
│    - src/lib/utilities/financialEngine.ts │ │    - src/lib/gemini/        │
│    - src/lib/utilities/impactEngine.ts    │ │      geminiService.ts       │
│    - src/lib/utilities/recoveryEngine.ts  │ │    - PDF %PDF- validation   │
│    - src/lib/validation/schemas.ts (Zod)  │ │    - Multimodal inlineData  │
└───────────────┬───────────────────────────┘ └─────────────────────────────┘
                │
┌───────────────▼───────────────────────────────────────────────────────────┐
│ 5. RELATIONAL PERSISTENCE LAYER (PostgreSQL + Drizzle ORM)                │
│    - src/db/schema.ts (17 UUID-keyed tables with org isolation)           │
│    - database/migrations/0001_initial_schema.sql (Reconciled SQL DDL)     │
│    - Row-level locking (.for('update')) & ledger reconciliation           │
└───────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Multi-Tenant Isolation & Role-Based Access Control (RBAC)

- **Tenant Resolution**: Every authenticated request resolves its `user` and `organization` inside a PostgreSQL transaction (`syncUserAndResolveOrganization`). Organization slugs use a deterministic SHA-256 hash suffix of the user's UID (`buildIsolatedOrgSlug(email, uid)`) so two users with the same local email prefix across different domains can never collide.
- **Cross-Organization Foreign Key Verification**: Every write route (`POST /api/materials`, `POST /api/batches`, `POST /api/orders`, `POST /api/allocations`, `POST /api/disruptions`) verifies that referenced `supplierId`, `materialId`, `batchId`, `orderId`, and `orderRequirementId` belong to the caller's `organizationId` before inserting or updating rows.
- **RBAC Matrix (`requireRole`)**:
  - `admin`: Full access including `/api/demo/reset` and master data deletion.
  - `planner`: Operational write access across suppliers, materials, batches, orders, allocations, disruptions, recovery scenario selection, and document review/commit.
  - `finance`: Read access across all operational modules + write access to recovery scenario financial evaluation.
  - `viewer`: Read-only access across all workspace endpoints (`403 Forbidden` on any mutation).

---

## 3. Concurrency & Ledger Consistency

- **Row-Level Locking**: `POST /api/allocations`, `POST /api/allocations/:id/release`, `PATCH /api/batches/:id/inspection`, and `POST /api/documents/:id/commit-order` execute inside `db.transaction(...)` and acquire `.for('update')` locks on the target rows in deterministic order (`orders` $\rightarrow$ `order_material_requirements` $\rightarrow$ `supplier_batches` $\rightarrow$ `materials`).
- **Idempotency Protection**: `POST /api/allocations` supports `idempotencyKey` (in request body or `X-Idempotency-Key` header) to prevent duplicate allocations on rapid double-clicks or network retries.
- **Inventory Reconciliation (`/api/allocations/reconcile`)**: Compares cached `reserved_quantity` and `current_available_quantity` on batches and materials against the authoritative sum of active `Reserved` rows in `batch_allocations`, reporting and repairing any drift inside a locked transaction.

---

## 4. Explicit Model Disclosures

- **Simplified Scheduling Model**: Production start date equals the latest material availability date across all required BOM lines (`max(availabilityDate)`); projected completion equals production start plus configured `productionDurationDays`. It does not perform finite machine-capacity or shift-roster optimization.
- **Working-Capital Cash-Flow Model**: Models direct order inflows and batch/operational outflows starting from a zero opening cash baseline without external credit facilities. Same-day cash outflows are sequenced before same-day cash inflows to capture conservative intraday peak funding exposure.
