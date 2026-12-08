-- ============================================================================
-- ORDERMIND: Reconciled Demo Workspace Seed Reference (seed_demo.sql)
-- Matches Drizzle ORM UUID schema in src/db/schema.ts and database/migrations/0001_initial_schema.sql.
-- Runtime seeding and one-click reset are executed transactionally via Drizzle in src/server/database/seed.ts.
-- ============================================================================

INSERT INTO organizations (name, slug, currency, is_synthetic_demo)
VALUES ('Synthetic Demonstration Workspace — Bharat Apparel & Technical Textiles', 'synthetic-demo-workspace', 'INR', TRUE)
ON CONFLICT (slug) DO NOTHING;

-- Primary suppliers (seeded per organization via ensureOrganizationSeeded in src/server/database/seed.ts):
-- 1. Arvind Fine Mills Pvt Ltd (Primary Textiles & Fabrics, 7d lead time, Net 30)
-- 2. Vardhman Technical Textiles Ltd (Approved Alternative Supplier, 4d lead time, Net 30)
-- 3. Coats & Madura Industrial Trims (Trims, Thread, Buttons & Packaging, 5d lead time, Net 15)

-- Primary orders:
-- ORD-2026-101: 5,000 Executive Combed Cotton Oxford Shirts @ INR 650.00 = INR 32,50,000.00 (Reliance Lifestyle Retail Ltd)
-- ORD-2026-102: 2,500 Corporate Workwear Oxford Shirts @ INR 680.00 = INR 17,00,000.00 (Tata Industrial Services)
-- ORD-2026-103: 2,000 Casual Oxford Overshirts @ INR 635.00 = INR 12,70,000.00 (Myntra Private Brands)

-- Shared disrupted batch:
-- BCH-FAB-001 (Arvind Fine Mills Pvt Ltd): 15,000m received, 0m rejected, 14,500m reserved across ORD-2026-101 (7,500m), ORD-2026-102 (4,000m), and ORD-2026-103 (3,000m); delayed by 6 days (2026-12-10 -> 2026-12-16).
-- BCH-FAB-002 (Vardhman Technical Textiles Ltd): 8,000m received, Approved, 8,000m available at INR 192/m (eligible alternative batch).
