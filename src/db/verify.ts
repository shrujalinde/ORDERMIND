import 'dotenv/config';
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

async function verifySchema() {
  const client = await pool.connect();
  try {
    const res = await client.query(
      `SELECT table_name, column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name = 'id'`
    );
    const idMap = new Map<string, string>();
    for (const row of res.rows) {
      idMap.set(row.table_name, row.data_type);
    }

    const missingTables: string[] = [];
    const nonUuidTables: string[] = [];

    for (const table of EXPECTED_TABLES) {
      const dtype = idMap.get(table);
      if (!dtype) {
        missingTables.push(table);
      } else if (dtype !== 'uuid') {
        nonUuidTables.push(`${table}(${dtype})`);
      }
    }

    if (missingTables.length > 0 || nonUuidTables.length > 0) {
      throw new Error(
        `Schema verification failed. Missing tables: [${missingTables.join(', ')}]; Non-UUID primary keys: [${nonUuidTables.join(', ')}]`
      );
    }

    console.log(
      JSON.stringify({
        ok: true,
        tablesVerified: EXPECTED_TABLES.length,
        allPrimaryKeysUuid: true,
      })
    );
  } finally {
    client.release();
    await closePool();
  }
}

verifySchema().catch((err) => {
  console.error(err);
  process.exit(1);
});
