import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, or } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export const DESIGNATED_OWNER_EMAIL = 'muntasirmuhit00@gmail.com';

export interface AppUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  role: string;
  preferredLanguage: string;
}

export interface AuthRequest extends Request {
  authToken?: DecodedIdToken;
  appUser?: AppUserRecord;
}

function getConfiguredAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS || '';
  const list = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (!list.includes(DESIGNATED_OWNER_EMAIL)) {
    list.unshift(DESIGNATED_OWNER_EMAIL);
  }
  return list;
}

export async function syncFirebaseUser(decoded: DecodedIdToken): Promise<AppUserRecord> {
  const email = (decoded.email || '').toLowerCase();
  const displayName = (decoded.name as string | undefined) || null;
  const photoUrl = (decoded.picture as string | undefined) || null;

  const isOwner = email === DESIGNATED_OWNER_EMAIL;
  const configuredAdmins = getConfiguredAdminEmails();
  const isAdminConfigured = configuredAdmins.includes(email);

  // Match by Firebase UID or verified Google email
  const existing = await db
    .select()
    .from(users)
    .where(or(eq(users.uid, decoded.uid), eq(users.email, email)))
    .limit(1);

  if (existing.length > 0) {
    const current = existing[0];
    let nextRole = current.role;
    if (isOwner) {
      nextRole = 'super_admin';
    } else if (isAdminConfigured && current.role !== 'admin' && current.role !== 'super_admin') {
      nextRole = 'admin';
    }

    const [updated] = await db
      .update(users)
      .set({
        uid: decoded.uid,
        email: email || current.email,
        displayName: displayName ?? current.displayName,
        photoUrl: photoUrl ?? current.photoUrl,
        role: nextRole,
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id))
      .returning();

    return updated;
  }

  // Initial role assignment: owner gets super_admin; ADMIN_EMAILS gets admin; others get user
  const initialRole = isOwner ? 'super_admin' : isAdminConfigured ? 'admin' : 'user';

  const [created] = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email: email || `${decoded.uid}@firebase.local`,
      displayName,
      photoUrl,
      role: initialRole,
      preferredLanguage: 'bn',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: email || `${decoded.uid}@firebase.local`,
        displayName,
        photoUrl,
        role: initialRole,
        updatedAt: new Date(),
      },
    })
    .returning();

  return created;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication token missing' });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.authToken = decoded;
    req.appUser = await syncFirebaseUser(decoded);
    return next();
  } catch (err) {
    console.error('Token verification failed:', err);
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return next();
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.authToken = decoded;
    req.appUser = await syncFirebaseUser(decoded);
  } catch {
    // Optional auth proceeds unauthenticated if token is stale
  }
  return next();
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.appUser) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const role = req.appUser.role;
  if (role !== 'super_admin' && role !== 'admin' && role !== 'moderator') {
    return res.status(403).json({ error: 'Administrator or moderator role required' });
  }
  return next();
};

export const requireSuperAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.appUser) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (req.appUser.role !== 'super_admin') {
    return res.status(403).json({ error: 'Super Administrator permission required' });
  }
  return next();
};
