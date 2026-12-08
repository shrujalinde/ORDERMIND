# ORDERMIND — End-to-End Live Demo Scenario (`DEMO_SCENARIO.md`)

## Scenario Overview: The 5,000 Cotton Oxford Shirts Shared-Batch Disruption

The Synthetic Demonstration Workspace models **Bharat Apparel & Technical Textiles**, an Indian garment manufacturer fulfilling three active B2B customer orders that share a primary fabric batch (**`BCH-FAB-001`**):

1. **`ORD-2026-101` (Flagship Order — Critical Priority)**:
   - **Customer**: Reliance Lifestyle Retail Ltd
   - **Product**: 5,000 Executive Combed Cotton Oxford Shirts @ INR 650/unit (**Revenue: INR 32,50,000**)
   - **BOM Requirements**: 7,500 meters of `MAT-FAB-40OX` (allocated from `BCH-FAB-001`), 45,000 Mother-of-Pearl Buttons (`BCH-BTN-003`), 450 Polyester Thread Cones (`BCH-THD-004`)
   - **Delivery Deadline**: `2026-12-18` (Production duration: 6 days; late penalty: **INR 35,000/day**)
2. **`ORD-2026-102` (High Priority)**:
   - **Customer**: Tata Industrial Services
   - **Product**: 2,500 Corporate Workwear Oxford Shirts @ INR 680/unit (**Revenue: INR 17,00,000**)
   - **Shared Fabric Allocation**: 4,000 meters from `BCH-FAB-001`
   - **Delivery Deadline**: `2026-12-19` (Production duration: 5 days; late penalty: **INR 15,000/day**)
3. **`ORD-2026-103` (Medium Priority)**:
   - **Customer**: Myntra Private Brands
   - **Product**: 2,000 Casual Oxford Overshirts @ INR 635/unit (**Revenue: INR 12,70,000**)
   - **Shared Fabric Allocation**: 3,000 meters from `BCH-FAB-001`
   - **Delivery Deadline**: `2026-12-20` (Production duration: 4 days; late penalty: **INR 10,000/day**)

---

## Step-by-Step Walkthrough

### Step 1: Observe the Shared-Batch 6-Day Delay Propagation (`Order Impact & Graph`)
- Primary supplier **Arvind Fine Mills Pvt Ltd** reports a **6-day delay** on batch **`BCH-FAB-001`** (15,000m received, 14,500m reserved across `ORD-2026-101`, `ORD-2026-102`, and `ORD-2026-103`), shifting material availability from `2026-12-10` to `2026-12-16`.
- The deterministic **Order Impact Engine** traverses `Supplier -> Batch -> Material -> Allocation -> BOM Requirement -> Customer Order -> Delivery Commitment -> Financial Outcome`:
  - `ORD-2026-101` completion shifts from `2026-12-16` to `2026-12-22` (**4 days late** $\rightarrow$ **INR 1,40,000 penalty**).
  - `ORD-2026-102` completion shifts from `2026-12-15` to `2026-12-21` (**2 days late** $\rightarrow$ **INR 30,000 penalty**).
  - `ORD-2026-103` completion shifts from `2026-12-14` to `2026-12-20` (**0 days late**, buffer exhausted).
  - **Total Revenue Exposed**: **INR 62,20,000** across all 3 orders.

### Step 2: Inspect Material Distribution & Ledger Reconciliation (`Material Distribution`)
- Select `ORD-2026-101` or any order to inspect BOM requirements, eligible quality-approved batches (`BCH-FAB-002` has **8,000 meters** available at INR 192/m), and rejected stock guards (`BCH-BTN-003` has 2,000 rejected buttons excluded from available stock; `BCH-FUS-005` is `Pending inspection` with `0` allocatable stock).
- Click **"Verify & Reconcile Ledger"** (`POST /api/allocations/reconcile`) to verify that all batch and material reserved quantities match the active `batch_allocations` ledger.

### Step 3: Compare Recovery Scenarios (`Recovery Scenarios`)
- No scenario is pre-selected before management decision.
- **Strategy A (Alternative Approved Supplier — Vardhman Technical Textiles)**: Procure all 14,500m at INR 192/m (+INR 1,74,000 cost variance, 4-day lead time) $\rightarrow$ **Feasible**, **3/3 orders fully protected**.
- **Strategy B (Reallocate Available Material from `BCH-FAB-002`)**: Priority-ordered reallocation assigns 7,500m of the 8,000m available in `BCH-FAB-002` to Critical order `ORD-2026-101` (100% covered $\rightarrow$ fully protected), 500m to High-priority `ORD-2026-102` (partial coverage), leaving 6,500m remaining shortage across `ORD-2026-102` and `ORD-2026-103` $\rightarrow$ **Partially Feasible** (**1 Full, 1 Partial, 1 Unprotected**).
- **Strategy C (Expedite Procurement +12% Premium)** and **Strategy D (Negotiate +4d Deadline Extension)** are compared side-by-side with dynamically calculated peak funding requirements.

### Step 4: Upload a PDF or Extract Procurement Documents (`Document Intelligence (AI)`)
- Upload a real PDF file (`application/pdf`, validated for `%PDF-` header and $\le 5\text{ MB}$) or use one of the realistic procurement templates.
- Review the extracted JSON fields and flagged `missingFields` (never fabricated), edit any field in the Human Review modal, and click **"Approve & Commit as Confirmed Order"** to create the order and BOM requirement in PostgreSQL with full source-document audit lineage.
