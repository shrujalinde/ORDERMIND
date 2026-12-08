import fs from 'node:fs';
import path from 'node:path';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

function resolveFirebaseProjectId(): string | undefined {
  if (process.env.FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID;
  }
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (parsed && typeof parsed.projectId === 'string' && parsed.projectId.trim() !== '') {
        return parsed.projectId.trim();
      }
    }
  } catch {
    // Fall back gracefully when config file is unavailable
  }
  return undefined;
}

let cachedAdminAuth: Auth | null = null;

function initAdminAuth(): Auth | null {
  if (cachedAdminAuth) return cachedAdminAuth;
  try {
    const projectId = resolveFirebaseProjectId();
    if (!getApps().length) {
      initializeApp(projectId ? { projectId } : undefined);
    }
    cachedAdminAuth = getAuth();
    return cachedAdminAuth;
  } catch (err: any) {
    console.warn('Firebase Admin SDK initialization deferred:', err?.message || 'not configured');
    return null;
  }
}

export const adminAuth = initAdminAuth();
export function isFirebaseAdminConfigured(): boolean {
  return Boolean(resolveFirebaseProjectId() && adminAuth);
}
