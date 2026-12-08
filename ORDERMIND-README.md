# ORDERMIND

### AI-Assisted Manufacturing Order Impact & Recovery Intelligence Platform

**Hack2skill — Build Smarter Ecosystems | Selected vertical: Industries**

> Understand the impact. Calculate the consequences. Compare recovery options.

**Live application:** `REPLACE_WITH_PUBLIC_CLOUD_RUN_URL`  
**GitHub repository:** `REPLACE_WITH_PUBLIC_GITHUB_REPOSITORY_URL`

ORDERMIND is a manufacturing operations and decision-support application designed for small and medium-sized manufacturers, particularly textile, apparel and batch-production businesses. It connects customer orders, suppliers, materials, supplier batches and material allocations so that a supply disruption can be traced through affected orders, delivery commitments and estimated financial outcomes.

The central workflow is straightforward: record an operational change, identify the orders and material requirements connected to it, recalculate the impact, and compare possible recovery strategies before a manager decides what to do.

---

## 1. Problem statement

Small and medium-sized manufacturers often manage customer orders, supplier commitments, material availability, quality status and financial obligations in separate spreadsheets or disconnected systems. When a supplier batch is delayed, a material is rejected or procurement costs increase, the manufacturer must manually determine:

- Which customer orders depend on the affected material or batch?
- Which orders may miss their delivery commitments?
- How much additional material or procurement cost is involved?
- How could the disruption change order profitability and short-term cash requirements?
- Which recovery option is feasible with the material, suppliers and time actually available?

Fragmented information makes it difficult to assess these consequences consistently and quickly.

## 2. Proposed solution

ORDERMIND brings these records and calculations into one workflow. It maintains relationships between suppliers, supplier batches, materials, order material requirements, allocations and customer orders. Its deterministic business-logic modules use these relationships to calculate material availability, trace disruptions and estimate operational and financial consequences.

Gemini is used as a document-intelligence and explanation layer. Extracted document data is presented for human review; deterministic application logic remains responsible for business calculations.

## 3. Target users

- Manufacturing owners and operations managers.
- Production planners.
- Procurement and supplier-management teams.
- Inventory and material controllers.
- Finance teams reviewing order profitability and working-capital needs.

The initial demonstration is based on a synthetic textile/apparel manufacturer. The sample companies, suppliers, customers, documents and transactions are illustrative and do not imply affiliation with real businesses.

## 4. Main capabilities

### Overview dashboard

- Summarises active orders, material and supplier activity, disruptions and operational indicators.
- Presents order, supplier and financial information through dashboard cards, tables and charts.
- Uses records returned by the application backend for its operational views.

### Supplier management

- Create, view, update and deactivate supplier records.
- Store contact details, category, payment terms and standard lead time.
- Review supplier-related batches and delivery information.
- Distinguish suppliers with insufficient delivery history from suppliers with measured history.

### Materials and supplier batches

- Maintain material codes, categories, units, descriptions and standard costs.
- Track reorder thresholds and stock-related quantities.
- Register supplier batches with received quantity, rejected quantity, unit purchase cost and availability dates.
- Record quality-inspection status and batch status.
- Exclude rejected or pending-inspection stock from normal allocation eligibility.

### Customer order management

- Create and update customer manufacturing orders.
- Store quantities, selling prices, delivery deadlines, production duration and order priority.
- Associate multiple material requirements with an order (a simplified bill of materials).
- Track order status and material fulfilment.
- Apply workflow guards to prevent certain production or delivery transitions when material requirements are not fulfilled.

### Material distribution and allocation

- Connect an order's material requirement to an eligible supplier batch.
- Support partial allocation and allocation from more than one batch.
- Track reservations, releases and consumption statuses.
- Validate material compatibility and available quantities.
- Provide an inventory reconciliation operation to compare batch/material counters with allocation records.

### Order Impact Engine

- Trace relationships from supplier and batch records through materials and allocations to affected orders.
- Evaluate supplier delays, material shortages, quality rejection, price increases and batch unavailability.
- Identify affected order requirements and delivery commitments.
- Present the dependency chain through an interactive graph.
- Use a simplified scheduling model based on required material availability and configured production duration.

### Financial Intelligence

- Calculate order revenue, material cost, labour, overhead, shipping and disruption-related cost components.
- Estimate revised order profitability and late-delivery consequences.
- Build dated cash-flow projections from configured customer receipts and supplier/operational outflows.
- Show estimated peak funding requirements under the model assumptions.

### Recovery Scenarios

The application compares four initial strategy types:

1. **Alternative supplier procurement** — assess sourcing from another approved supplier.
2. **Material reallocation** — assess moving available, eligible material from another batch.
3. **Expedited procurement** — assess a faster procurement option and its cost premium.
4. **Customer delivery renegotiation** — assess a proposed revised delivery commitment.

Scenario outputs are intended to show feasibility, shortages, affected orders, revised dates and estimated financial consequences. A manager must review and select a strategy; the application does not autonomously place purchase orders or change customer commitments.

### Gemini document intelligence

- Accepts procurement document text and PDF input in the document workflow.
- Sends document content to Gemini from the server-side application.
- Requests structured extraction for purchase orders, supplier invoices and supplier delay communications.
- Validates the structured result and identifies missing fields.
- Presents extracted details for human review before committing supported order data.

AI-extracted information is not treated as verified business data until reviewed and approved.

### Authentication, workspace and audit support

- Firebase Authentication is used for Google sign-in.
- The backend verifies Firebase identity using Firebase Admin SDK when configured.
- A separately gated evaluator/demo-session flow is present for the synthetic demonstration workspace.
- Workspace membership and roles are represented in the relational data model.
- The backend includes audit-log records and endpoints for reviewing recorded activity.

---

## 5. How ORDERMIND works

The primary business workflow is:

1. **Register suppliers** and configure lead times, payment terms and approval information.
2. **Create materials** and define units, standard costs and reorder thresholds.
3. **Receive supplier batches** with quantities, dates, purchase costs and inspection status.
4. **Create customer orders** and attach all required materials and quantities.
5. **Allocate eligible batch quantities** to the material requirements of each order.
6. **Record a disruption**, such as a supplier delay or quality rejection.
7. **Trace the impact** from the affected batch to material requirements and customer orders.
8. **Recalculate the consequences**, including projected completion dates and estimated financial outcomes.
9. **Compare recovery scenarios** using available supplier and batch information.
10. **Review and select a response** as the responsible manager.

### Core inventory rule

The application uses the following batch-availability model:

```text
Available quantity = Received quantity
                   - Rejected quantity
                   - Reserved quantity
                   - Consumed quantity
```

Only stock that is eligible under the batch's quality and status rules should be considered allocatable.

### Simplified production-date model

For an order with multiple required materials:

```text
Production start = latest availability date
                   across the order's required materials

Projected completion = production start
                        + configured production duration
```

This is an intentionally simplified planning model. It is not a finite-capacity factory scheduler.

---

## 6. Demonstration scenario

The synthetic demonstration workspace represents a textile/apparel manufacturer with three customer orders sharing a primary cotton Oxford fabric batch.

The demonstration introduces a **six-day delay** to the shared supplier batch. ORDERMIND is expected to trace the batch's active allocations, identify the affected orders, recalculate material availability and compare alternative recovery approaches.

The demo walkthrough is documented in [`DEMO_SCENARIO.md`](./DEMO_SCENARIO.md).

**Important:** All names, records, dates, quantities and commercial values in this demonstration are synthetic sample data. They should not be interpreted as verified information about real suppliers or customers.

---

## 7. Technology stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React 19, TypeScript | Application interface and typed UI components |
| Build tooling | Vite | Frontend development and production asset bundling |
| Styling | Tailwind CSS v4 | Responsive interface styling |
| Backend | Node.js, Express | REST API and server-side request handling |
| Database | PostgreSQL | Relational business records and transactions |
| ORM | Drizzle ORM | Typed database schema and queries |
| Validation | Zod | Request, environment and structured AI-output validation |
| Authentication | Firebase Authentication, Firebase Admin SDK | User sign-in and server-side identity verification |
| AI | Google Gemini API via `@google/genai` | Document extraction and narrative explanation |
| Dependency graph | `@xyflow/react` | Interactive supplier/batch/material/order graph |
| Charts | Recharts | Dashboard and financial visualisations |
| Icons | Lucide React | Interface icons |
| Tests | Node test runner via `tsx` | Unit and integration test execution |

---

## 8. Architecture

ORDERMIND is organised into five logical layers:

```text
┌──────────────────────────────────────────────────────┐
│ FRONTEND                                             │
│ React + TypeScript + Vite + Tailwind                 │
│ Dashboard | Orders | Suppliers | Materials           │
│ Distribution | Impact | Finance | Recovery | AI       │
└────────────────────────┬─────────────────────────────┘
                         │ Authenticated HTTP requests
┌────────────────────────▼─────────────────────────────┐
│ BACKEND                                               │
│ Express REST API | Authentication | RBAC | Validation│
│ Health endpoints | Workspace-scoped request handling │
└───────────────┬──────────────────────┬────────────────┘
                │                      │
┌───────────────▼────────────┐  ┌──────▼────────────────┐
│ DETERMINISTIC DOMAIN LOGIC │  │ AI DOCUMENT SERVICES  │
│ Impact Engine              │  │ Google Gemini API     │
│ Financial Engine           │  │ Structured extraction │
│ Recovery Engine            │  │ Human review          │
└───────────────┬────────────┘  └───────────────────────┘
                │
┌───────────────▼──────────────────────────────────────┐
│ DATA LAYER                                            │
│ PostgreSQL + Drizzle ORM                              │
│ Orders | Suppliers | Materials | Batches | Allocations│
│ Disruptions | Scenarios | Documents | Audit records   │
└──────────────────────────────────────────────────────┘
```

### Main source directories

```text
src/
├── App.tsx                         # Application shell and view routing
├── components/layout/              # Shared application layout
├── features/
│   ├── dashboard/                  # Overview dashboard
│   ├── suppliers/                  # Supplier management
│   ├── materials/                  # Materials and supplier batches
│   ├── orders/                     # Customer orders and requirements
│   ├── allocation/                 # Material distribution
│   ├── impact/                     # Disruptions and dependency graph
│   ├── finance/                    # Financial intelligence
│   ├── recovery/                   # Recovery scenario comparison
│   ├── documents/                  # Gemini document workflow
│   └── settings/                   # Workspace settings
├── lib/
│   ├── utilities/                  # Impact, financial and recovery engines
│   ├── validation/                 # Zod validation schemas
│   ├── gemini/                     # Gemini service integration
│   ├── firebase.ts                 # Firebase browser client
│   ├── firebase-admin.ts           # Firebase Admin integration
│   └── apiClient.ts                # Authenticated API client
├── server/
│   ├── config/                     # Environment validation
│   ├── middleware/                 # Authentication and authorization
│   ├── database/                   # Workspace/demo data seeding
│   └── routes/                     # Express API routes
├── db/
│   ├── schema.ts                   # Drizzle relational schema
│   ├── index.ts                    # PostgreSQL pool and Drizzle client
│   ├── migrate.ts                  # Migration runner
│   └── verify.ts                   # Database schema verification
└── types/                          # Shared TypeScript domain types

database/
├── migrations/                     # PostgreSQL migration SQL
└── seeds/                          # SQL demonstration seed data

tests/
├── unit/                           # Domain engine and validation tests
└── integration/                    # API and PostgreSQL workflow tests

docs/screenshots/                   # Application screenshots
```

---

## 9. Database model

The Drizzle data model defines the following 17 relational entities:

1. `organizations`
2. `users`
3. `organization_members`
4. `customers`
5. `suppliers`
6. `materials`
7. `supplier_batches`
8. `orders`
9. `order_material_requirements`
10. `batch_allocations`
11. `inventory_movements`
12. `disruptions`
13. `recovery_scenarios`
14. `scenario_actions`
15. `documents`
16. `financial_transactions`
17. `audit_logs`

These entities represent the relationships required to trace material from a supplier batch to the customer orders that depend on it.

> **Database setup caution:** Before using the supplied SQL migration on a fresh or existing database, verify that every migration column and constraint matches `src/db/schema.ts`. The current exported source snapshot has differences between parts of the Drizzle schema and the SQL migration. Do not run a migration against a production database without a backup and a successful clean-database test.

---

## 10. Local setup

### Prerequisites

- Node.js compatible with the project's TypeScript tooling (Node.js 22 recommended for this source snapshot).
- npm.
- PostgreSQL database.
- Firebase project with Google sign-in enabled, if using Firebase login.
- Gemini API key, if using AI document extraction and explanation.

### 1. Clone the repository

```bash
git clone REPLACE_WITH_PUBLIC_GITHUB_REPOSITORY_URL.git
cd ordermind
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy the example file:

**Windows PowerShell**

```powershell
Copy-Item .env.example .env
```

**macOS / Linux**

```bash
cp .env.example .env
```

Edit `.env` with the values for your local environment. Never commit `.env` or real credentials.

### 4. Configure PostgreSQL

Provision a PostgreSQL database and configure either `DATABASE_URL` or the `SQL_*` connection variables shown below.

The source includes a migration runner and a schema verification utility. Because the exported SQL migration must be reconciled with the Drizzle schema before fresh-database use, verify the migration first rather than applying it blindly.

After the migration has been corrected and validated for your database:

```bash
npx tsx src/db/migrate.ts
npx tsx src/db/verify.ts
```

### 5. Start the development server

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

The Express server serves the Vite development middleware and the `/api` endpoints.

---

## 11. Environment variables

The names below are taken from `.env.example` and the server environment configuration.

| Variable | Purpose |
|---|---|
| `NODE_ENV` | Runtime mode: `development`, `production` or `test` |
| `PORT` | HTTP server port; the hosting platform may inject this value |
| `APP_URL` | Public application base URL, where required |
| `DATABASE_URL` | Optional PostgreSQL connection URI |
| `SQL_HOST` | PostgreSQL host when not using `DATABASE_URL` |
| `SQL_PORT` | PostgreSQL port |
| `SQL_USER` | PostgreSQL username |
| `SQL_PASSWORD` | PostgreSQL password |
| `SQL_DB_NAME` | PostgreSQL database name |
| `SQL_SSL` | Whether PostgreSQL SSL is enabled |
| `SESSION_SECRET` | HMAC signing secret for evaluator/demo session tokens |
| `ENABLE_DEMO_SESSION` | Enables/disables the demo-session endpoint |
| `FIREBASE_PROJECT_ID` | Firebase project identifier for server-side authentication |
| `GEMINI_API_KEY` | Server-side Gemini API key |

For production, set a unique high-entropy `SESSION_SECRET` through the hosting platform's secret manager. Do not use the example value. Configure Firebase Admin with the hosting environment's Application Default Credentials or another secure server-side credential mechanism. Never commit Firebase Admin service-account private keys.

`firebase-applet-config.json` is used by the browser Firebase client. It is Firebase web-app configuration, not a substitute for server-side Firebase Admin credentials. Configure Firebase Authentication's authorised domains for the deployed application.

---

## 12. Tests and quality checks

The repository contains unit tests for the domain engines and integration tests for API/database workflows.

```bash
# TypeScript static check (configured as the lint script)
npm run lint

# Unit tests
npm run test:unit

# PostgreSQL/API integration tests
npm run test:integration

# All configured tests
npm test

# Build the frontend bundle
npm run build
```

Integration tests require a dedicated test PostgreSQL database and appropriate environment configuration. Never point integration tests at a production database.

Test coverage in the source includes batch availability, allocation validation, shared-batch disruption propagation, quality rejection, financial calculations, payment-term parsing, recovery feasibility, input validation, PDF upload validation and API/CRUD workflows.

A passing frontend build alone does not verify database migrations, the production server process or the deployed application's end-to-end behaviour. Those checks must be performed separately.

---

## 13. Deployment

The application is designed to run as a Node.js/Express service with a Vite-built frontend and PostgreSQL database. Google Cloud Run is the intended public hosting target for the Google AI Studio Build workflow.

Deployment checklist:

1. Correct and test the PostgreSQL migration against a clean test database.
2. Configure production PostgreSQL connectivity.
3. Configure Firebase Authentication authorised domains and server-side Firebase Admin credentials.
4. Configure `GEMINI_API_KEY` and a unique `SESSION_SECRET` using server-side secrets.
5. Build the frontend with `npm run build`.
6. Confirm the production server command uses a TypeScript runtime or compiled JavaScript entry point supported by the selected Node.js runtime.
7. Confirm the server binds to `0.0.0.0` and the platform-provided `PORT`.
8. Deploy the application through the selected Cloud Run/AI Studio publishing workflow.
9. Test `/api/health` and `/api/health/ready` on the public URL.
10. Test login/demo access, supplier creation, order creation, material allocation, disruption propagation and recovery scenario comparison on the deployed URL.

**Production-start note for this exported source snapshot:** `package.json` currently defines `start` as `node server.ts`. Verify this command with the exact Node.js runtime used for deployment. If that runtime does not support direct TypeScript execution, update the production build/start scripts to compile the server or launch it with the project's supported TypeScript runtime before deploying. Do not treat the application as production-verified until the actual production start command and live URL have been tested.

### Live deployment URL

Replace the placeholder at the top of this README with the public URL that evaluators can open without special access.

---

## 14. Assumptions and limitations

- The demonstration dataset is synthetic and intended to make the manufacturing workflow reproducible.
- Production start dates are estimated from the latest required material availability date and configured production duration.
- The current scheduling model does not optimise finite machine capacity, shift calendars, workforce availability, routing or detailed shop-floor sequencing.
- Cash-flow estimates depend on recorded payment terms and dated transactions. They do not automatically include bank balances, credit facilities, taxes or external financing unless represented in the input data.
- Alternative supplier recovery depends on recorded supplier approval, cost, lead-time and available-capacity information. Missing information must be reviewed rather than treated as guaranteed capacity.
- Gemini extraction can misread incomplete or ambiguous documents. Human review is required before extracted information is committed as a business record.
- Gemini is used for extraction and explanation; the application engines should remain the source of calculated financial and operational values.
- The uploaded source snapshot reviewed for this README uses a light interface. A dark/light theme selector and textile hero/background imagery were requested as a subsequent visual enhancement but are not present in that uploaded source snapshot. Update this section and the screenshots if those changes are included in the final export.
- Database migration parity and production startup must be verified against the exact final source before a production release.

---

## 15. Screenshots

### Overview dashboard

![ORDERMIND dashboard](docs/screenshots/dashboard.png)

### Order Impact dependency view

![ORDERMIND Order Impact](docs/screenshots/order-impact.png)

### Recovery scenario comparison

![ORDERMIND recovery scenarios](docs/screenshots/recovery-scenarios.png)

---

## 16. Competition submission checklist

Before submitting to Hack2skill, confirm:

- [ ] The selected vertical is stated as **Industries**.
- [ ] The GitHub repository is public and accessible without permission requests.
- [ ] The repository contains exactly one branch (`main`).
- [ ] The repository size is under 10 MB.
- [ ] All essential source code is included.
- [ ] No passwords, API keys, service-account private keys or `.env` files are committed.
- [ ] The public application URL opens and works for an evaluator.
- [ ] The deployed application has been tested, not just localhost.
- [ ] The README's live application link has been replaced with the real URL.
- [ ] The end-to-end disruption-to-recovery demonstration has been tested.
- [ ] The H2S portal submission is completed before the official deadline.

---

## 17. Project structure

For a detailed architecture, database entity list and demo walkthrough, see:

- [`ARCHITECTURE.md`](./ARCHITECTURE.md)
- [`DATA_MODEL.md`](./DATA_MODEL.md)
- [`DEMO_SCENARIO.md`](./DEMO_SCENARIO.md)
- [`PROJECT_PLAN.md`](./PROJECT_PLAN.md)

---

**ORDERMIND — Manufacturing decisions connected, quantified and explainable.**
