import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getConfiguredAdminEmails, getFirebaseProjectId } from './config.ts';
import { dataStore, type AppUserRecord } from './data-store.ts';
import { logger } from './logger.ts';

export interface VerifiedIdToken {
  uid: string;
  email?: string;
  name?: string;
  picture?: string;
  iss: string;
  aud: string;
  sub: string;
  iat: number;
  exp: number;
}

export interface AuthRequest extends Request {
  authToken?: VerifiedIdToken;
  appUser?: AppUserRecord;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && now < cachedCerts.expiresAt) {
    return cachedCerts.certs;
  }

  const res = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    throw new Error(`Failed to fetch public signing certificates (HTTP ${res.status})`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000;
  cachedCerts = {
    certs,
    expiresAt: now + Math.max(60_000, Math.min(ttlMs, 24 * 3600_000)),
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const raw = Buffer.from(normalized + pad, 'base64').toString('utf-8');
  return JSON.parse(raw) as T;
}

async function verifyFirebaseIdToken(token: string, projectId: string): Promise<VerifiedIdToken> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed bearer token');
  }
  const [headerB64, payloadB64, signatureB64] = parts;

  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm or missing key id');
  }

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Token signing certificate not found');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const sigNorm = signatureB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigPad = sigNorm.length % 4 === 0 ? '' : '='.repeat(4 - (sigNorm.length % 4));
  const sigBuf = Buffer.from(sigNorm + sigPad, 'base64');

  if (!verifier.verify(certPem, sigBuf)) {
    throw new Error('Invalid token signature');
  }

  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    name?: string;
    picture?: string;
  }>(payloadB64);

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) {
    throw new Error('Token audience mismatch');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Token issuer mismatch');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Invalid token subject');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 60) {
    throw new Error('Authentication token expired');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Invalid token issued-at timestamp');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
    iss: payload.iss,
    aud: payload.aud,
    sub: payload.sub,
    iat: payload.iat,
    exp: payload.exp,
  };
}

export function syncVerifiedUser(decoded: VerifiedIdToken): AppUserRecord {
  const email = (decoded.email || '').toLowerCase();
  const displayName = decoded.name || null;
  const photoUrl = decoded.picture || null;

  const configuredAdmins = getConfiguredAdminEmails();
  const isConfiguredAdmin = email !== '' && configuredAdmins.includes(email);
  const existing = dataStore.findUserByUidOrEmail(decoded.uid, email);

  if (existing) {
    let nextRole = existing.role;
    if (isConfiguredAdmin && existing.role !== 'admin' && existing.role !== 'super_admin') {
      nextRole = configuredAdmins[0] === email ? 'super_admin' : 'admin';
    }
    return dataStore.upsertUser({
      uid: decoded.uid,
      email: email || existing.email,
      displayName: displayName ?? existing.displayName,
      photoUrl: photoUrl ?? existing.photoUrl,
      role: nextRole,
      preferredLanguage: existing.preferredLanguage,
    });
  }

  const initialRole: AppUserRecord['role'] = isConfiguredAdmin
    ? configuredAdmins[0] === email
      ? 'super_admin'
      : 'admin'
    : 'user';

  return dataStore.upsertUser({
    uid: decoded.uid,
    email: email || `${decoded.uid}@user.local`,
    displayName,
    photoUrl,
    role: initialRole,
    preferredLanguage: 'bn',
  });
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    return res.status(503).json({
      error: 'Authentication is not yet configured for this project.',
    });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication token missing' });
  }

  try {
    const decoded = await verifyFirebaseIdToken(token, projectId);
    req.authToken = decoded;
    req.appUser = syncVerifiedUser(decoded);
    return next();
  } catch (err) {
    logger.warn('Token verification failed', {
      message: err instanceof Error ? err.message : 'Invalid token',
    });
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
};

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction) => {
  const projectId = getFirebaseProjectId();
  if (!projectId) return next();

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return next();

  try {
    const decoded = await verifyFirebaseIdToken(token, projectId);
    req.authToken = decoded;
    req.appUser = syncVerifiedUser(decoded);
  } catch {
    // Optional auth proceeds unauthenticated when bearer token is stale
  }
  return next();
};

export const requireAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.appUser) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const role = req.appUser.role;
  if (role !== 'super_admin' && role !== 'admin' && role !== 'moderator') {
    return res.status(403).json({ error: 'Administrator or moderator role required' });
  }
  return next();
};
