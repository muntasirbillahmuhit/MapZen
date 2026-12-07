import type { NextFunction, Request, Response } from 'express';
import { logger } from './logger.ts';

export class AppError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self), microphone=(self)');
  next();
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function apiRateLimiter(maxPerMinute = 240) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || 'unknown';
    const now = Date.now();

    if (rateBuckets.size > 2000) {
      for (const [bucketKey, entry] of rateBuckets.entries()) {
        if (now > entry.resetAt) rateBuckets.delete(bucketKey);
      }
    }

    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      return next();
    }
    if (bucket.count >= maxPerMinute) {
      return res.status(429).json({ error: 'Rate limit exceeded. Please try again shortly.' });
    }
    bucket.count += 1;
    return next();
  };
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  logger.error('Unhandled API error', { path: req.path, message });
  return res.status(500).json({ error: 'Internal server error' });
}

export function parseBoundedInt(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(Math.max(Math.trunc(num), min), max);
}

export function parseOptionalPositiveInt(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

export function parseValidLatLng(
  latInput: unknown,
  lngInput: unknown
): { lat: number; lng: number } | null {
  const lat = Number(latInput);
  const lng = Number(lngInput);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { lat, lng };
}

export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function isValidPlaceId(placeId: string): boolean {
  return /^[A-Za-z0-9_-]{4,200}$/.test(placeId);
}
