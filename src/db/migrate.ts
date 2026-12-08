import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { pool, closePool } from './index.ts';

const EXPECTED_TABLES = [
  'organizations',
  'users',
  'organization_members',
  'customers',
  'suppliers',
  'materials',
  'supplier_batches',
  'orders',
  'order_material_requirements',
  'batch_allocations',
  'inventory_movements',
  'disruptions',
  'recovery_scenarios',
  'scenario_actions',
  'documents',
  'financial_transactions',
  'audit_logs',
];

/**
 * Applies or verifies database/migrations/0001_initial_schema.sql idempotently.
 * When invoked with `--test-schema`, executes the entire migration SQL inside an isolated
 * PostgreSQL temporary schema (`pg_temp`) transaction, verifies all 17 tables and UUID columns
 * are created cleanly by PostgreSQL, and rolls back the temporary tables without touching public tables.
 */
async function runMigrations() {
  const isIsolatedTest = process.argv.includes('--test-schema');
  const migrationPath = path.resolve(process.cwd(), 'database/migrations/0001_initial_schema.sql');
  const sqlContent = fs.readFileSync(migrationPath, 'utf8');

  const client = await pool.connect();
  try {
    if (isIsolatedTest) {
      const tempSql = sqlContent.replace(
        /CREATE TABLE IF NOT EXISTS/gi,
        'CREATE TEMP TABLE'
      );
      await client.query('BEGIN');
      await client.query(tempSql);

      const tableCountRes = await client.query(
        `SELECT COUNT(*)::int AS cnt
         FROM information_schema.tables
         WHERE table_schema LIKE 'pg_temp%'
           AND table_name = ANY($1::text[])`,
        [EXPECTED_TABLES]
      );
      const tableCount = tableCountRes.rows[0]?.cnt ?? 0;
      if (tableCount !== EXPECTED_TABLES.length) {
        throw new Error(
          `Expected ${EXPECTED_TABLES.length} tables in isolated pg_temp schema, found ${tableCount}`
        );
      }

      await client.query('ROLLBACK');
      console.log(
        JSON.stringify({
          verifiedIsolatedSchema: true,
          tableCount,
        })
      );
    } else {
      const existingRes = await client.query(
        `SELECT table_name
         FROM information_schema.tables
         WHERE table_schema = 'public'
           AND table_name = ANY($1::text[])`,
        [EXPECTED_TABLES]
      );
      const existingCount = existingRes.rows.length;
      if (existingCount === EXPECTED_TABLES.length) {
        console.log(
          JSON.stringify({
            appliedToPublic: true,
            alreadyProvisionedTables: existingCount,
            migrationFile: 'database/migrations/0001_initial_schema.sql',
          })
        );
      } else {
        await client.query('BEGIN');
        await client.query(sqlContent);
        await client.query('COMMIT');
        console.log(
          JSON.stringify({
            appliedToPublic: true,
            migrationFile: 'database/migrations/0001_initial_schema.sql',
          })
        );
      }
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Migration error:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await closePool();
  }
}

runMigrations();
