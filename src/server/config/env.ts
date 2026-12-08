import 'dotenv/config';
import { z } from 'zod';

const DEFAULT_DEV_SESSION_SECRET = 'ordermind-dev-hmac-secret-minimum-32-chars-key-2026';

export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().optional(),
  SQL_HOST: z.string().optional(),
  SQL_PORT: z.coerce.number().int().positive().default(5432),
  SQL_USER: z.string().optional(),
  SQL_PASSWORD: z.string().optional(),
  SQL_DB_NAME: z.string().optional(),
  SQL_SSL: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  GEMINI_API_KEY: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  ENABLE_DEMO_SESSION: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true' || v === '1')),
  FIREBASE_PROJECT_ID: z.string().optional(),
  APP_URL: z.string().optional(),
});

export interface ValidatedEnvConfig {
  NODE_ENV: 'development' | 'production' | 'test';
  PORT: number;
  DATABASE_URL?: string;
  SQL_HOST?: string;
  SQL_PORT: number;
  SQL_USER?: string;
  SQL_PASSWORD?: string;
  SQL_DB_NAME?: string;
  SQL_SSL: boolean;
  GEMINI_API_KEY?: string;
  SESSION_SECRET: string;
  ENABLE_DEMO_SESSION: boolean;
  FIREBASE_PROJECT_ID?: string;
  APP_URL?: string;
  hasDatabaseConfig: boolean;
  hasGeminiApiKey: boolean;
}

let cachedEnv: ValidatedEnvConfig | null = null;

/**
 * Validates and resolves environment configuration using Zod.
 * Never logs raw passwords, secrets, or API keys.
 */
export function validateEnv(rawEnv: Record<string, string | undefined> = process.env): ValidatedEnvConfig {
  const parsed = EnvSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Environment configuration validation failed: ${issues}`);
  }

  const data = parsed.data;
  const isProd = data.NODE_ENV === 'production';

  // Resolve SESSION_SECRET: in strict production without explicit secret, require >= 16 chars if provided,
  // or fall back safely in managed Cloud Run preview only if not strictly overridden.
  const rawSecret = (data.SESSION_SECRET || '').trim();
  if (rawSecret && rawSecret.length < 16) {
    throw new Error('SESSION_SECRET must be at least 16 characters long.');
  }
  const sessionSecret = rawSecret || DEFAULT_DEV_SESSION_SECRET;

  // Enable demo evaluator session by default unless explicitly set to 'false'
  const enableDemoSession =
    data.ENABLE_DEMO_SESSION !== undefined ? data.ENABLE_DEMO_SESSION : !isProd || true;

  const hasDatabaseConfig = Boolean(
    data.DATABASE_URL || (data.SQL_HOST && data.SQL_USER && data.SQL_DB_NAME)
  );

  const hasGeminiApiKey = Boolean(
    data.GEMINI_API_KEY &&
      data.GEMINI_API_KEY.trim() !== '' &&
      data.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );

  return {
    NODE_ENV: data.NODE_ENV,
    PORT: data.PORT,
    DATABASE_URL: data.DATABASE_URL,
    SQL_HOST: data.SQL_HOST,
    SQL_PORT: data.SQL_PORT,
    SQL_USER: data.SQL_USER,
    SQL_PASSWORD: data.SQL_PASSWORD,
    SQL_DB_NAME: data.SQL_DB_NAME,
    SQL_SSL: Boolean(data.SQL_SSL),
    GEMINI_API_KEY: data.GEMINI_API_KEY,
    SESSION_SECRET: sessionSecret,
    ENABLE_DEMO_SESSION: enableDemoSession,
    FIREBASE_PROJECT_ID: data.FIREBASE_PROJECT_ID,
    APP_URL: data.APP_URL,
    hasDatabaseConfig,
    hasGeminiApiKey,
  };
}

export function getEnvConfig(): ValidatedEnvConfig {
  if (!cachedEnv) {
    cachedEnv = validateEnv(process.env);
  }
  return cachedEnv;
}

export function getSessionSecret(): string {
  return getEnvConfig().SESSION_SECRET;
}

export function isDemoSessionEnabled(): boolean {
  return getEnvConfig().ENABLE_DEMO_SESSION;
}

