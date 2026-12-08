import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { db } from '../../db/index.ts';
import { organizations, users, organizationMembers } from '../../db/schema.ts';
import { ensureOrganizationSeeded } from '../database/seed.ts';
import { getSessionSecret, isDemoSessionEnabled } from '../config/env.ts';

export type WorkspaceRole = 'admin' | 'planner' | 'finance' | 'viewer';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    uid: string;
    email: string;
    fullName: string;
    role: WorkspaceRole;
    isDemoSession: boolean;
  };
  organization?: {
    id: string;
    name: string;
    slug: string;
    currency: string;
    isSyntheticDemo: boolean;
  };
}

export interface DemoTokenPayload {
  sub: string;
  uid: string;
  email: string;
  fullName: string;
  iat: number;
  exp: number;
}

const DEFAULT_DEMO_TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export function issueDemoEvaluatorToken(ttlMs = DEFAULT_DEMO_TOKEN_TTL_MS): string {
  const now = Date.now();
  const payload: DemoTokenPayload = {
    sub: 'demo-evaluator-uid',
    uid: 'demo-evaluator-uid',
    email: 'evaluator@ordermind-demo.in',
    fullName: 'Aarav Mehta (Demo Evaluator)',
    iat: now,
    exp: now + ttlMs,
  };
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(b64)
    .digest('base64url');
  return `demo.${b64}.${sig}`;
}

export function verifyDemoEvaluatorToken(token: string): DemoTokenPayload | null {
  if (!token || !token.startsWith('demo.')) return null;
  if (!isDemoSessionEnabled()) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, b64, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(b64)
    .digest('base64url');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as DemoTokenPayload;
    if (!parsed.uid || !parsed.email || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return {
      sub: parsed.sub || parsed.uid,
      uid: parsed.uid,
      email: parsed.email,
      fullName: parsed.fullName || 'Demo Evaluator',
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

/**
 * Generates a collision-resistant organization slug using a sanitized prefix
 * and a deterministic cryptographic hash of the authenticated UID.
 */
export function buildIsolatedOrgSlug(email: string, uid: string): string {
  const localPrefix = (email.split('@')[0] || 'tenant')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 14);
  const uidHash = crypto.createHash('sha256').update(uid).digest('hex').slice(0, 12);
  return `org-${localPrefix || 'workspace'}-${uidHash}`;
}

function normalizeRole(role: string | null | undefined): WorkspaceRole {
  if (role === 'admin' || role === 'planner' || role === 'finance' || role === 'viewer') {
    return role;
  }
  return 'admin';
}

/**
 * Synchronizes the authenticated user and resolves their isolated organization
 * strictly from server-side PostgreSQL records inside an atomic transaction
 * (never trusting client org headers/params).
 */
export async function syncUserAndResolveOrganization(
  uid: string,
  email: string,
  fullName: string,
  isDemoSession: boolean
) {
  try {
    const resolved = await db.transaction(async (tx) => {
      // 1. Upsert user safely
      const upsertedUsers = await tx
        .insert(users)
        .values({
          uid,
          email,
          fullName: fullName || email.split('@')[0] || 'Operations Lead',
          roleTitle: isDemoSession ? 'Evaluator · VP Manufacturing' : 'Manufacturing Director',
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email,
            updatedAt: new Date(),
          },
        })
        .returning();

      const userRow = upsertedUsers[0];

      // 2. Check existing organization membership
      const memberships = await tx
        .select({
          memberRole: organizationMembers.role,
          orgId: organizations.id,
          orgName: organizations.name,
          orgSlug: organizations.slug,
          orgCurrency: organizations.currency,
          orgIsDemo: organizations.isSyntheticDemo,
        })
        .from(organizationMembers)
        .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
        .where(eq(organizationMembers.userId, userRow.id));

      if (memberships.length > 0) {
        const m = memberships[0];
        const effectiveRole = normalizeRole(m.memberRole);
        return {
          user: {
            id: userRow.id,
            uid: userRow.uid,
            email: userRow.email,
            fullName: userRow.fullName,
            role: effectiveRole,
            isDemoSession,
          },
          organization: {
            id: m.orgId,
            name: m.orgName,
            slug: m.orgSlug,
            currency: m.orgCurrency,
            isSyntheticDemo: m.orgIsDemo,
          },
        };
      }

      // 3. Create or bind to collision-resistant organization
      const slug = isDemoSession
        ? 'ordermind-synthetic-demo'
        : buildIsolatedOrgSlug(email, uid);
      const orgName = isDemoSession
        ? 'Apex Apparel & Textiles Pvt Ltd (Synthetic Demo Workspace)'
        : `${userRow.fullName}'s Manufacturing Workspace (Synthetic Demo Seeded)`;

      const orgRows = await tx
        .insert(organizations)
        .values({
          name: orgName,
          slug,
          currency: 'INR',
          isSyntheticDemo: true,
        })
        .onConflictDoUpdate({
          target: organizations.slug,
          set: { updatedAt: new Date() },
        })
        .returning();

      const org = orgRows[0];

      await tx
        .insert(organizationMembers)
        .values({
          organizationId: org.id,
          userId: userRow.id,
          role: 'admin',
        })
        .onConflictDoNothing();

      return {
        user: {
          id: userRow.id,
          uid: userRow.uid,
          email: userRow.email,
          fullName: userRow.fullName,
          role: 'admin' as WorkspaceRole,
          isDemoSession,
        },
        organization: {
          id: org.id,
          name: org.name,
          slug: org.slug,
          currency: org.currency,
          isSyntheticDemo: org.isSyntheticDemo,
        },
      };
    });

    await ensureOrganizationSeeded(resolved.organization.id);
    return resolved;
  } catch (error) {
    console.error('Database error during user/organization resolution:', error);
    throw new Error('Failed to verify user workspace membership.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing authentication token.' });
  }

  const token = authHeader.split('Bearer ')[1].trim();
  try {
    if (token.startsWith('demo.')) {
      const demoIdentity = verifyDemoEvaluatorToken(token);
      if (!demoIdentity) {
        return res
          .status(401)
          .json({ error: 'Unauthorized: Invalid, disabled, or expired demo session token.' });
      }
      const resolved = await syncUserAndResolveOrganization(
        demoIdentity.uid,
        demoIdentity.email,
        demoIdentity.fullName,
        true
      );
      req.user = resolved.user;
      req.organization = resolved.organization;
      return next();
    }

    // Otherwise verify Firebase ID Token via Firebase Admin SDK
    if (!adminAuth) {
      return res.status(401).json({ error: 'Unauthorized: Firebase Admin Auth is not configured.' });
    }
    const decoded = await adminAuth.verifyIdToken(token);
    const resolved = await syncUserAndResolveOrganization(
      decoded.uid,
      decoded.email || `${decoded.uid}@firebase.user`,
      decoded.name || decoded.email?.split('@')[0] || 'Manufacturing User',
      false
    );
    req.user = resolved.user;
    req.organization = resolved.organization;
    return next();
  } catch {
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token.' });
  }
};

/**
 * Role-based access control middleware.
 * Supported roles: 'admin', 'planner', 'finance', 'viewer'.
 */
export function requireRole(allowedRoles: WorkspaceRole[]) {
  const allowedSet = new Set<WorkspaceRole>(allowedRoles);
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const userRole = req.user?.role;
    if (!userRole || !allowedSet.has(userRole)) {
      return res.status(403).json({
        error: `Forbidden: Role "${userRole || 'unknown'}" does not have permission for this operation. Required: ${allowedRoles.join(', ')}.`,
      });
    }
    return next();
  };
}

/**
 * Lightweight in-memory sliding-window rate limiter per IP + endpoint.
 */
export function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const ip = req.ip || req.socket.remoteAddress || 'local';
    const key = `${ip}:${req.baseUrl}${req.path}`;
    const existing = buckets.get(key);

    if (!existing || now > existing.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }

    if (existing.count >= options.maxRequests) {
      return res.status(429).json({
        error: 'Rate limit exceeded. Please wait before retrying.',
      });
    }

    existing.count += 1;
    return next();
  };
}
