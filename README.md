# ORDERMIND — AI-Assisted Manufacturing Order Impact & Recovery Intelligence Platform

ORDERMIND is a production-grade, full-stack manufacturing decision intelligence platform built for small and medium-sized manufacturing organizations (apparel, textiles, industrial assembly, and batch manufacturing). It manages customer orders, multi-material bills of materials (BOM), suppliers, supplier batches, quality inspection, row-locked material distribution, multi-order disruption propagation, financial cash-flow intelligence, recovery scenario comparison, and human-in-the-loop Gemini document extraction.

---

## 1. Architecture & Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, `@xyflow/react` (interactive dependency propagation graph), `recharts` (financial & supplier performance analytics), `lucide-react`.
- **Backend**: Node.js (v22 native TypeScript execution), Express.js (`/api/*`), centralized Zod environment validation (`src/server/config/env.ts`), liveness & readiness health probes (`/api/health`, `/api/health/ready`), graceful `SIGTERM`/`SIGINT` connection pool drain.
- **Database**: PostgreSQL (Google Cloud SQL for PostgreSQL / standard PostgreSQL) with Drizzle ORM (`src/db/schema.ts`) and reconciled UUID schema migrations (`database/migrations/0001_initial_schema.sql`).
- **Authentication & Multi-Tenant RBAC**: Firebase Authentication (Google Sign-In & Email/Password) verified server-side via Firebase Admin SDK (`src/lib/firebase-admin.ts`), plus gated HMAC-SHA256 Evaluator Demo Sessions with mandatory `exp` timestamp verification (`SESSION_SECRET`, `ENABLE_DEMO_SESSION`). Enforces role-based access control (`admin`, `planner`, `finance`, `viewer`) and strict server-side `organization_id` isolation across all 17 relational tables.
- **AI Document & Decision Explanation Layer**: Server-side Google Gemini API (`@google/genai`, `src/lib/gemini/geminiService.ts`) supporting both raw procurement text and genuine PDF file uploads (`%PDF-` magic header validation, 5 MB limit, `application/pdf` MIME check, multimodal `inlineData`), with mandatory human review before committing records to PostgreSQL.

---

## 2. Environment Variables (`.env.example`)

Copy `.env.example` to `.env` and configure:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | Yes | `development`, `production`, or `test` |
| `PORT` | Yes | HTTP server port (defaults to `3000`; Cloud Run injects `PORT`) |
| `SQL_HOST` / `SQL_PORT` / `SQL_USER` / `SQL_PASSWORD` / `SQL_DB_NAME` | Yes (or `DATABASE_URL`) | PostgreSQL connection parameters |
| `DATABASE_URL` | Optional | Standard PostgreSQL connection URI alternative to `SQL_*` |
| `SESSION_SECRET` | Yes (min 16 chars) | HMAC-SHA256 signing secret for evaluator session tokens |
| `ENABLE_DEMO_SESSION` | Optional (`true`/`false`) | Enables or disables the synthetic demo evaluator login endpoint |
| `FIREBASE_PROJECT_ID` | Optional | Firebase project ID for verifying Firebase ID tokens |
| `GEMINI_API_KEY` | Yes (for AI features) | Server-side Google Gemini API key (never exposed to browser) |

---

## 3. Setup, Migration, Seeding & Verification Commands

```bash
# 1. Install dependencies
npm install

# 2. Verify and apply PostgreSQL schema migrations (idempotent)
npx tsx src/db/migrate.ts

# 3. Test the full SQL migration inside an isolated temporary PostgreSQL schema (non-destructive)
npx tsx src/db/migrate.ts --test-schema

# 4. Verify all 17 PostgreSQL tables and UUID primary keys
npx tsx src/db/verify.ts

# 5. Start full-stack development server on port 3000
npm run dev

# 6. Run TypeScript static typecheck
npm run lint

# 7. Run automated unit and PostgreSQL integration test suites (21 tests)
npm test

# 8. Build production frontend bundle and start production server
npm run build
npm start
```

---

## 4. Core Domain Formulas & Business Rules

1. **Batch Available Quantity Formula**:
   $$\text{Available Quantity} = \max\left(0,\; \text{Received} - \text{Rejected} - \text{Reserved} - \text{Consumed}\right)$$
   Batches with quality inspection status `Rejected` or `Pending inspection`, or batch status `Closed`, always report `0` allocatable quantity.
2. **Row-Locked Transactional Material Allocation (`POST /api/allocations`)**:
   Uses PostgreSQL `SELECT ... FOR UPDATE` row-level locks across `orders`, `order_material_requirements`, `supplier_batches`, and `materials` inside an atomic database transaction, paired with idempotency-key protection and `/api/allocations/reconcile` ledger verification.
3. **Supplier Performance Truthfulness**:
   Suppliers with `0` received batches report `onTimeRatePct: null` and `performanceStatus: 'Insufficient history'` (never fabricated `100%`).
4. **Order Lifecycle Guards**:
   Orders cannot transition to `Ready for production` or `In production` unless 100% of BOM requirements are covered by active `Reserved` allocations from quality-approved batches. Orders cannot transition to `Delivered` before reaching production/completion stages.
5. **Recovery Scenario Feasibility & Priority Reallocation**:
   - **Strategy A** is marked `Infeasible` if no active approved alternative supplier exists.
   - **Strategy B** performs strict priority-ordered (`Critical` $\rightarrow$ `High` $\rightarrow$ `Medium` $\rightarrow$ `Low`, then earliest deadline) quantity-constrained reallocation from distinct approved batches, reporting `fullyProtectedOrdersCount`, `partiallyProtectedOrdersCount`, `unprotectedOrdersCount`, and `remainingShortageQuantity`.
