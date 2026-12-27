import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { organizations, roles, users } from '../db/schema.ts';

export interface AuthUserContext {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  organizationId: number;
  roleCode: string;
  roleName: string;
  permissions: string[];
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  userContext?: AuthUserContext;
}

const DEFAULT_ROLES = [
  {
    code: 'admin',
    name: 'System Administrator',
    description: 'Full access to all NEXORA modules, approvals, settings, and ledger reversals.',
    permissionsJson: ['*'],
  },
  {
    code: 'inventory_manager',
    name: 'Inventory Manager',
    description: 'Manage products, stock ledger, transfers, counts, adjustments, and valuation.',
    permissionsJson: ['inventory.*', 'warehouse.*', 'planning.*', 'data_hub.*'],
  },
  {
    code: 'procurement_officer',
    name: 'Procurement Officer',
    description: 'Manage suppliers, requisitions, RFQs, POs, GRNs, and 3-way invoice matching.',
    permissionsJson: ['procurement.*', 'suppliers.*', 'inventory.read', 'logistics.read'],
  },
  {
    code: 'sales_exec',
    name: 'Sales Executive',
    description: 'Manage CRM leads, quotations, sales orders, customer portal, and reservations.',
    permissionsJson: ['crm.*', 'sales.*', 'inventory.read', 'customers.*'],
  },
  {
    code: 'warehouse_op',
    name: 'Warehouse Operator',
    description: 'Execute receiving, putaway, picking waves, packing, dispatch, and cycle counts.',
    permissionsJson: ['warehouse.*', 'inventory.read', 'logistics.read'],
  },
  {
    code: 'finance_controller',
    name: 'Finance Controller',
    description: 'Manage receivables, payments, FIFO valuation reviews, approvals, and BI.',
    permissionsJson: ['finance.*', 'analytics.*', 'inventory.read', 'approvals.*'],
  },
];

let cachedBootstrap: {
  org: typeof organizations.$inferSelect;
  adminRole: typeof roles.$inferSelect;
  rolesByCode: Map<string, typeof roles.$inferSelect>;
} | null = null;
const cachedDemoUsers = new Map<string, AuthUserContext>();

async function ensureBootstrapOrgAndRoles() {
  if (cachedBootstrap) return cachedBootstrap;

  let org = (await db.select().from(organizations).limit(1))[0];
  if (!org) {
    [org] = await db
      .insert(organizations)
      .values({
        code: 'NEXORA-HQ',
        name: 'XYZ Automotive Parts LLC',
        industry: 'automotive_parts',
        baseCurrency: 'AED',
        costingMethod: 'FIFO',
        taxRatePct: '5.00',
        allowNegativeStock: false,
      })
      .onConflictDoNothing()
      .returning();
    if (!org) {
      org = (await db.select().from(organizations).limit(1))[0];
    }
  }

  let allRoles = await db.select().from(roles);
  const existingCodes = new Set(allRoles.map((r) => r.code));
  const missingRoles = DEFAULT_ROLES.filter((r) => !existingCodes.has(r.code));
  if (missingRoles.length > 0) {
    await db.insert(roles).values(missingRoles).onConflictDoNothing();
    allRoles = await db.select().from(roles);
  }

  const rolesByCode = new Map(allRoles.map((r) => [r.code, r]));
  const adminRole = rolesByCode.get('admin') ?? allRoles[0];
  cachedBootstrap = { org, adminRole, rolesByCode };
  return cachedBootstrap;
}

const DEMO_ROLE_MAP: Record<
  'admin' | 'manager' | 'staff',
  { uid: string; email: string; fullName: string; roleCode: string; fallbackRoleName: string }
> = {
  admin: {
    uid: 'demo-nexora-admin',
    email: 'admin@nexora.local',
    fullName: 'Administrator',
    roleCode: 'admin',
    fallbackRoleName: 'System Administrator',
  },
  manager: {
    uid: 'demo-nexora-manager',
    email: 'manager@nexora.local',
    fullName: 'Operations Manager',
    roleCode: 'inventory_manager',
    fallbackRoleName: 'Operations Manager',
  },
  staff: {
    uid: 'demo-nexora-staff',
    email: 'staff@nexora.local',
    fullName: 'Operations Staff',
    roleCode: 'warehouse_op',
    fallbackRoleName: 'Operations Staff',
  },
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  const demoRoleHeader = String(req.headers['x-nexora-role'] ?? '').trim().toLowerCase();

  // Temporary direct role entry (Admin / Manager / Staff) backed by real DB records
  if (
    (!authHeader || !authHeader.startsWith('Bearer ')) &&
    (demoRoleHeader === 'admin' || demoRoleHeader === 'manager' || demoRoleHeader === 'staff')
  ) {
    const cachedCtx = cachedDemoUsers.get(demoRoleHeader);
    if (cachedCtx) {
      req.userContext = cachedCtx;
      next();
      return;
    }

    try {
      const cfg = DEMO_ROLE_MAP[demoRoleHeader];
      const { org, adminRole, rolesByCode } = await ensureBootstrapOrgAndRoles();
      const targetRole = rolesByCode.get(cfg.roleCode) ?? adminRole;

      const existingUsers = await db.select().from(users).where(eq(users.uid, cfg.uid)).limit(1);
      let userRow = existingUsers[0];
      if (!userRow) {
        const inserted = await db
          .insert(users)
          .values({
            uid: cfg.uid,
            email: cfg.email,
            fullName: cfg.fullName,
            organizationId: org.id,
            roleId: targetRole.id,
            isActive: true,
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: { roleId: targetRole.id, lastLoginAt: new Date() },
          })
          .returning();
        userRow = inserted[0];
      } else if (userRow.roleId !== targetRole.id) {
        await db
          .update(users)
          .set({ roleId: targetRole.id, lastLoginAt: new Date() })
          .where(eq(users.id, userRow.id));
      }

      const ctx: AuthUserContext = {
        id: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        fullName: userRow.fullName,
        organizationId: userRow.organizationId ?? org.id,
        roleCode: targetRole?.code ?? cfg.roleCode,
        roleName: targetRole?.name ?? cfg.fallbackRoleName,
        permissions: targetRole?.permissionsJson ?? ['*'],
      };
      cachedDemoUsers.set(demoRoleHeader, ctx);
      req.userContext = ctx;
      next();
      return;
    } catch (error) {
      cachedBootstrap = null;
      console.error('Role session error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unable to initialize role session.' });
      return;
    }
  }

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authentication token' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;

    const { org, adminRole } = await ensureBootstrapOrgAndRoles();
    const email = decoded.email ?? 'user@nexora.local';
    const fullName = decoded.name ?? email.split('@')[0];

    const existingUsers = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
    let userRow = existingUsers[0];

    if (!userRow) {
      const inserted = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          email,
          fullName,
          organizationId: org.id,
          roleId: adminRole.id,
          isActive: true,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email, lastLoginAt: new Date() },
        })
        .returning();
      userRow = inserted[0];
    } else {
      await db
        .update(users)
        .set({ lastLoginAt: new Date(), email })
        .where(eq(users.id, userRow.id));
    }

    const roleRow = userRow.roleId
      ? (await db.select().from(roles).where(eq(roles.id, userRow.roleId)).limit(1))[0]
      : adminRole;

    req.userContext = {
      id: userRow.id,
      uid: userRow.uid,
      email: userRow.email,
      fullName: userRow.fullName,
      organizationId: userRow.organizationId ?? org.id,
      roleCode: roleRow?.code ?? 'admin',
      roleName: roleRow?.name ?? 'System Administrator',
      permissions: roleRow?.permissionsJson ?? ['*'],
    };

    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
  }
};

export function hasPermission(ctx: AuthUserContext, perm: string): boolean {
  if (ctx.permissions.includes('*') || ctx.roleCode === 'admin') return true;
  if (ctx.permissions.includes(perm)) return true;
  const domain = perm.split('.')[0];
  return ctx.permissions.includes(`${domain}.*`);
}
