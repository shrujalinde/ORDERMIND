import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';
import { getEnvConfig } from '../server/config/env.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function buildPoolConfig(): PoolConfig {
  const env = getEnvConfig();
  if (env.DATABASE_URL) {
    return {
      connectionString: env.DATABASE_URL,
      max: 10,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 30000,
      allowExitOnIdle: true,
      ssl: env.SQL_SSL ? { rejectUnauthorized: false } : undefined,
    };
  }
  return {
    host: env.SQL_HOST,
    port: env.SQL_PORT,
    user: env.SQL_USER,
    password: env.SQL_PASSWORD,
    database: env.SQL_DB_NAME,
    max: 10,
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 30000,
    allowExitOnIdle: true,
    ssl: env.SQL_SSL ? { rejectUnauthorized: false } : undefined,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle PostgreSQL pool client:', err.message);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });

export async function checkDatabaseHealth(): Promise<{
  connected: boolean;
  latencyMs: number;
  error?: string;
}> {
  const start = Date.now();
  try {
    await pool.query('SELECT 1 AS ok');
    return {
      connected: true,
      latencyMs: Date.now() - start,
    };
  } catch (err: any) {
    return {
      connected: false,
      latencyMs: Date.now() - start,
      error: err?.message || 'Database connection check failed',
    };
  }
}

export async function closePool(): Promise<void> {
  if (global._postgresPool) {
    const activePool = global._postgresPool;
    global._postgresPool = undefined;
    await activePool.end();
  }
}
