import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { and, desc, eq, ilike, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  auditLogs,
  contributions,
  districts,
  divisions,
  offlineRegions,
  placeCategories,
  places,
  providerConfigurations,
  reports,
  reviews,
  roads,
  savedLocations,
  searchHistory,
  upazilas,
  users,
} from './src/db/schema.ts';
import { optionalAuth, requireAdmin, requireAuth, type AuthRequest } from './src/server/auth.ts';
import {
  autocompletePlacesGoogle,
  calculateRoute,
  forwardGeocodeGoogle,
  getActiveProviderConfigs,
  getGoogleMapsKey,
  getGooglePlaceDetails,
  getLiveTrafficIncidents,
  getNearbyPlaces,
  getPublicMapConfig,
  reverseGeocode,
  searchBangladesh,
} from './src/server/providers.ts';
import { isWithinBangladesh } from './src/server/geo-utils.ts';

const PORT = 3000;
const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '2mb' }));

// Simple per-IP in-memory rate limiter for /api/v1/*
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
app.use('/api/v1', (req, res, next) => {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return next();
  }
  if (bucket.count > 240) {
    return res.status(429).json({ error: 'Rate limit exceeded. Please try again shortly.' });
  }
  bucket.count++;
  return next();
});

// 1. Health & Map Configuration
app.get('/api/v1/health', async (_req, res) => {
  try {
    const [{ divCount }] = await db.select({ divCount: sql<number>`count(*)::int` }).from(divisions);
    const [{ distCount }] = await db.select({ distCount: sql<number>`count(*)::int` }).from(districts);
    const [{ upzCount }] = await db.select({ upzCount: sql<number>`count(*)::int` }).from(upazilas);
    res.json({
      status: 'ok',
      divisions: divCount,
      districts: distCount,
      upazilas: upzCount,
    });
  } catch (err) {
    console.error('Health check failed:', err);
    res.status(503).json({ status: 'degraded', error: 'Database unavailable' });
  }
});

app.get('/api/v1/map/config', async (_req, res) => {
  try {
    const config = await getPublicMapConfig();
    res.json(config);
  } catch (err) {
    console.error('Map config failed:', err);
    res.status(500).json({ error: 'Failed to load map configuration' });
  }
});

// 2. Authentication & Profile
app.get('/api/v1/auth/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.appUser });
});

app.patch('/api/v1/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const preferredLanguage = req.body?.preferredLanguage === 'en' ? 'en' : 'bn';
    const displayName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim().slice(0, 80)
        : req.appUser!.displayName;

    const [updated] = await db
      .update(users)
      .set({
        preferredLanguage,
        displayName,
        updatedAt: new Date(),
      })
      .where(eq(users.uid, req.appUser!.uid))
      .returning();

    res.json({ user: updated });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

app.delete('/api/v1/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db.delete(users).where(eq(users.uid, req.appUser!.uid));
    res.json({ deleted: true });
  } catch (err) {
    console.error('Delete account error:', err);
    res.status(500).json({ error: 'Failed to delete account' });
  }
});

// 3. Geography: Divisions, Districts, Upazilas, Highways, Categories
app.get('/api/v1/geography/divisions', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: divisions.id,
        code: divisions.code,
        nameEn: divisions.nameEn,
        nameBn: divisions.nameBn,
        headquartersEn: divisions.headquartersEn,
        headquartersBn: divisions.headquartersBn,
        centerLat: divisions.centerLat,
        centerLng: divisions.centerLng,
        areaSqKm: divisions.areaSqKm,
        bboxJson: divisions.bboxJson,
      })
      .from(divisions)
      .orderBy(divisions.nameEn);
    res.json({ divisions: rows });
  } catch (err) {
    console.error('Divisions query error:', err);
    res.status(500).json({ error: 'Failed to load divisions' });
  }
});

app.get('/api/v1/geography/divisions/geojson', async (_req, res) => {
  try {
    const rows = await db.select().from(divisions);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json({
      type: 'FeatureCollection',
      features: rows.map((d) => ({
        type: 'Feature',
        id: d.id,
        properties: {
          id: d.id,
          code: d.code,
          nameEn: d.nameEn,
          nameBn: d.nameBn,
          headquartersEn: d.headquartersEn,
          headquartersBn: d.headquartersBn,
          centerLat: d.centerLat,
          centerLng: d.centerLng,
          areaSqKm: d.areaSqKm,
          level: 'division',
        },
        geometry: d.geojson,
      })),
    });
  } catch (err) {
    console.error('Divisions GeoJSON error:', err);
    res.status(500).json({ error: 'Failed to load division boundaries' });
  }
});

app.get('/api/v1/geography/districts', async (req, res) => {
  try {
    const divisionId = req.query.divisionId ? Number(req.query.divisionId) : null;
    const rows = await db
      .select({
        id: districts.id,
        divisionId: districts.divisionId,
        code: districts.code,
        nameEn: districts.nameEn,
        nameBn: districts.nameBn,
        centerLat: districts.centerLat,
        centerLng: districts.centerLng,
        areaSqKm: districts.areaSqKm,
        bboxJson: districts.bboxJson,
      })
      .from(districts)
      .where(divisionId ? eq(districts.divisionId, divisionId) : sql`true`)
      .orderBy(districts.nameEn);
    res.json({ districts: rows });
  } catch (err) {
    console.error('Districts query error:', err);
    res.status(500).json({ error: 'Failed to load districts' });
  }
});

app.get('/api/v1/geography/districts/geojson', async (_req, res) => {
  try {
    const rows = await db.select().from(districts);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json({
      type: 'FeatureCollection',
      features: rows.map((d) => ({
        type: 'Feature',
        id: d.id,
        properties: {
          id: d.id,
          divisionId: d.divisionId,
          code: d.code,
          nameEn: d.nameEn,
          nameBn: d.nameBn,
          centerLat: d.centerLat,
          centerLng: d.centerLng,
          areaSqKm: d.areaSqKm,
          level: 'district',
        },
        geometry: d.geojson,
      })),
    });
  } catch (err) {
    console.error('Districts GeoJSON error:', err);
    res.status(500).json({ error: 'Failed to load district boundaries' });
  }
});

app.get('/api/v1/geography/upazilas', async (req, res) => {
  try {
    const districtId = req.query.districtId ? Number(req.query.districtId) : null;
    const rows = await db
      .select({
        id: upazilas.id,
        divisionId: upazilas.divisionId,
        districtId: upazilas.districtId,
        code: upazilas.code,
        nameEn: upazilas.nameEn,
        nameBn: upazilas.nameBn,
        type: upazilas.type,
        centerLat: upazilas.centerLat,
        centerLng: upazilas.centerLng,
      })
      .from(upazilas)
      .where(districtId ? eq(upazilas.districtId, districtId) : sql`true`)
      .orderBy(upazilas.nameEn);
    res.json({ upazilas: rows });
  } catch (err) {
    console.error('Upazilas query error:', err);
    res.status(500).json({ error: 'Failed to load upazilas' });
  }
});

app.get('/api/v1/geography/upazilas/geojson', async (req, res) => {
  try {
    const districtId = req.query.districtId ? Number(req.query.districtId) : null;
    const rows = await db
      .select()
      .from(upazilas)
      .where(districtId ? eq(upazilas.districtId, districtId) : sql`true`);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json({
      type: 'FeatureCollection',
      features: rows.map((u) => ({
        type: 'Feature',
        id: u.id,
        properties: {
          id: u.id,
          districtId: u.districtId,
          divisionId: u.divisionId,
          code: u.code,
          nameEn: u.nameEn,
          nameBn: u.nameBn,
          type: u.type,
          centerLat: u.centerLat,
          centerLng: u.centerLng,
          level: 'upazila',
        },
        geometry: u.geojson,
      })),
    });
  } catch (err) {
    console.error('Upazilas GeoJSON error:', err);
    res.status(500).json({ error: 'Failed to load upazila boundaries' });
  }
});

app.get('/api/v1/geography/categories', async (_req, res) => {
  try {
    const rows = await db.select().from(placeCategories).orderBy(placeCategories.id);
    res.json({ categories: rows });
  } catch (err) {
    console.error('Categories query error:', err);
    res.status(500).json({ error: 'Failed to load categories' });
  }
});

app.get('/api/v1/geography/highways', async (_req, res) => {
  try {
    const rows = await db.select().from(roads).orderBy(roads.code);
    res.json({ highways: rows });
  } catch (err) {
    console.error('Highways query error:', err);
    res.status(500).json({ error: 'Failed to load highways' });
  }
});

// 4. Search, Geocoding & Nearby Places
app.get('/api/v1/search', optionalAuth, async (req: AuthRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const lang = req.query.lang === 'bn' ? 'bn' : 'en';
  const limit = Math.min(Number(req.query.limit) || 12, 25);

  if (!q) return res.json({ results: [], providersUsed: [] });

  try {
    const data = await searchBangladesh(q, lang, limit);

    if (req.appUser && q.length >= 2 && req.query.record === '1') {
      const top = data.results[0];
      await db.insert(searchHistory).values({
        userUid: req.appUser.uid,
        query: q.slice(0, 120),
        language: lang,
        lat: top?.lat ?? null,
        lng: top?.lng ?? null,
        resultCount: data.results.length,
      });
    }

    res.json(data);
  } catch (err) {
    console.error('Search error:', err);
    res.status(500).json({ error: 'Search service failed' });
  }
});

app.get('/api/v1/geocode/forward', async (req, res) => {
  const address = typeof req.query.address === 'string' ? req.query.address.trim() : '';
  const lang = req.query.lang === 'bn' ? 'bn' : 'en';

  if (!address) {
    return res.status(400).json({ error: 'address query parameter is required' });
  }
  try {
    const data = await forwardGeocodeGoogle(address, lang);
    res.json(data);
  } catch (err) {
    console.error('Forward geocode error:', err);
    res.status(500).json({ error: 'Forward geocoding failed' });
  }
});

app.get('/api/v1/geocode/reverse', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const lang = req.query.lang === 'bn' ? 'bn' : 'en';

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ error: 'Valid lat and lng parameters are required' });
  }
  try {
    const data = await reverseGeocode(lat, lng, lang);
    res.json(data);
  } catch (err) {
    console.error('Reverse geocode error:', err);
    res.status(500).json({ error: 'Reverse geocoding failed' });
  }
});

app.get('/api/v1/places/autocomplete', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const lang = req.query.lang === 'bn' ? 'bn' : 'en';
  const sessionToken =
    typeof req.query.sessionToken === 'string' ? req.query.sessionToken.trim() : undefined;
  const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
  const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;

  if (q.length < 2) {
    return res.json({ suggestions: [], quotaExceeded: false });
  }

  try {
    const data = await autocompletePlacesGoogle({
      input: q,
      lang,
      sessionToken,
      lat: Number.isFinite(lat) ? lat : undefined,
      lng: Number.isFinite(lng) ? lng : undefined,
    });
    res.json(data);
  } catch (err) {
    console.error('Places autocomplete error:', err);
    res.status(500).json({ error: 'Places autocomplete failed' });
  }
});

app.get('/api/v1/places/details/:placeId', async (req, res) => {
  const placeId = req.params.placeId?.trim();
  const lang = req.query.lang === 'bn' ? 'bn' : 'en';
  const sessionToken =
    typeof req.query.sessionToken === 'string' ? req.query.sessionToken.trim() : undefined;

  if (!placeId) {
    return res.status(400).json({ error: 'Valid placeId is required' });
  }

  try {
    const data = await getGooglePlaceDetails(placeId, lang, sessionToken);
    res.json(data);
  } catch (err) {
    console.error('Place details error:', err);
    res.status(500).json({ error: 'Failed to load place details' });
  }
});

app.get('/api/v1/places/nearby', async (req, res) => {
  const lat = Number(req.query.lat) || 23.8103;
  const lng = Number(req.query.lng) || 90.4125;
  const category = typeof req.query.category === 'string' ? req.query.category : 'all';
  const radiusKm = Math.min(Number(req.query.radiusKm) || 25, 100);
  const lang = req.query.lang === 'bn' ? 'bn' : 'en';

  try {
    const data = await getNearbyPlaces(lat, lng, category, radiusKm, lang);
    res.json(data);
  } catch (err) {
    console.error('Nearby places error:', err);
    res.status(500).json({ error: 'Failed to load nearby places' });
  }
});

// 5. Routing & Live Traffic
app.post('/api/v1/route', async (req, res) => {
  try {
    const rawWaypoints = Array.isArray(req.body?.waypoints) ? req.body.waypoints : [];
    const waypoints = rawWaypoints
      .map((w: { lat?: unknown; lng?: unknown }) => ({
        lat: Number(w?.lat),
        lng: Number(w?.lng),
      }))
      .filter((w: { lat: number; lng: number }) => Number.isFinite(w.lat) && Number.isFinite(w.lng));

    if (waypoints.length < 2 || waypoints.length > 8) {
      return res.status(400).json({ error: 'Provide between 2 and 8 valid waypoints' });
    }
    const mode =
      req.body?.mode === 'walking' || req.body?.mode === 'cycling'
        ? req.body.mode
        : 'driving';
    const lang = req.body?.lang === 'bn' ? 'bn' : 'en';

    const routeResult = await calculateRoute({
      waypoints,
      mode,
      alternatives: req.body?.alternatives !== false,
      lang,
    });
    res.json(routeResult);
  } catch (err) {
    console.error('Routing error:', err);
    res.status(503).json({
      error: (err as Error).message || 'Routing provider is currently unavailable',
    });
  }
});

app.get('/api/v1/traffic', async (req, res) => {
  const minLng = Number(req.query.minLng) || 90.28;
  const minLat = Number(req.query.minLat) || 23.66;
  const maxLng = Number(req.query.maxLng) || 90.52;
  const maxLat = Number(req.query.maxLat) || 23.92;
  try {
    const data = await getLiveTrafficIncidents({ minLng, minLat, maxLng, maxLat });
    res.json(data);
  } catch (err) {
    console.error('Traffic check error:', err);
    res.status(500).json({ error: 'Failed to check live traffic' });
  }
});

// 6. User Saved Places, Search History, Reviews, Contributions, Reports
app.get('/api/v1/saved', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(savedLocations)
      .where(eq(savedLocations.userUid, req.appUser!.uid))
      .orderBy(desc(savedLocations.createdAt));
    res.json({ saved: rows });
  } catch (err) {
    console.error('Get saved error:', err);
    res.status(500).json({ error: 'Failed to load saved locations' });
  }
});

app.post('/api/v1/saved', requireAuth, async (req: AuthRequest, res) => {
  try {
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!title || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: 'Title and valid coordinates are required' });
    }
    const [created] = await db
      .insert(savedLocations)
      .values({
        userUid: req.appUser!.uid,
        listName:
          typeof req.body?.listName === 'string' && req.body.listName.trim()
            ? req.body.listName.trim().slice(0, 50)
            : 'Favorites',
        title: title.slice(0, 140),
        nameBn: typeof req.body?.nameBn === 'string' ? req.body.nameBn.slice(0, 140) : null,
        category: typeof req.body?.category === 'string' ? req.body.category.slice(0, 40) : 'place',
        address: typeof req.body?.address === 'string' ? req.body.address.slice(0, 240) : null,
        lat,
        lng,
        notes: typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 400) : null,
      })
      .returning();
    res.status(201).json({ item: created });
  } catch (err) {
    console.error('Save location error:', err);
    res.status(500).json({ error: 'Failed to save location' });
  }
});

app.delete('/api/v1/saved/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid ID' });
    await db
      .delete(savedLocations)
      .where(and(eq(savedLocations.id, id), eq(savedLocations.userUid, req.appUser!.uid)));
    res.json({ deleted: true });
  } catch (err) {
    console.error('Delete saved error:', err);
    res.status(500).json({ error: 'Failed to remove saved location' });
  }
});

app.get('/api/v1/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(searchHistory)
      .where(eq(searchHistory.userUid, req.appUser!.uid))
      .orderBy(desc(searchHistory.createdAt))
      .limit(20);
    res.json({ history: rows });
  } catch (err) {
    console.error('Search history error:', err);
    res.status(500).json({ error: 'Failed to load search history' });
  }
});

app.delete('/api/v1/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db.delete(searchHistory).where(eq(searchHistory.userUid, req.appUser!.uid));
    res.json({ cleared: true });
  } catch (err) {
    console.error('Clear history error:', err);
    res.status(500).json({ error: 'Failed to clear search history' });
  }
});

app.get('/api/v1/reviews', async (req, res) => {
  try {
    const placeKey = typeof req.query.placeKey === 'string' ? req.query.placeKey.trim() : '';
    const rows = placeKey
      ? await db
          .select()
          .from(reviews)
          .where(eq(reviews.placeKey, placeKey))
          .orderBy(desc(reviews.createdAt))
          .limit(30)
      : await db.select().from(reviews).orderBy(desc(reviews.createdAt)).limit(30);
    res.json({ reviews: rows });
  } catch (err) {
    console.error('Get reviews error:', err);
    res.status(500).json({ error: 'Failed to load reviews' });
  }
});

app.post('/api/v1/reviews', requireAuth, async (req: AuthRequest, res) => {
  try {
    const placeKey = typeof req.body?.placeKey === 'string' ? req.body.placeKey.trim() : '';
    const placeName = typeof req.body?.placeName === 'string' ? req.body.placeName.trim() : '';
    const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
    const rating = Number(req.body?.rating);

    if (!placeKey || !placeName || !comment || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Place, rating (1-5), and comment are required' });
    }
    const [created] = await db
      .insert(reviews)
      .values({
        placeKey: placeKey.slice(0, 120),
        placeName: placeName.slice(0, 160),
        userUid: req.appUser!.uid,
        userName: req.appUser!.displayName || req.appUser!.email.split('@')[0],
        rating,
        comment: comment.slice(0, 800),
      })
      .returning();
    res.status(201).json({ review: created });
  } catch (err) {
    console.error('Post review error:', err);
    res.status(500).json({ error: 'Failed to submit review' });
  }
});

app.get('/api/v1/contributions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(contributions)
      .where(eq(contributions.userUid, req.appUser!.uid))
      .orderBy(desc(contributions.createdAt))
      .limit(50);
    res.json({ contributions: rows });
  } catch (err) {
    console.error('Get contributions error:', err);
    res.status(500).json({ error: 'Failed to load contributions' });
  }
});

app.post('/api/v1/contributions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const titleEn = typeof req.body?.titleEn === 'string' ? req.body.titleEn.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const type = typeof req.body?.type === 'string' ? req.body.type : 'new_place';

    if (!titleEn || !description || !isWithinBangladesh(lat, lng)) {
      return res.status(400).json({
        error: 'Valid title, description, and coordinates within Bangladesh are required',
      });
    }

    const [created] = await db
      .insert(contributions)
      .values({
        userUid: req.appUser!.uid,
        type,
        titleEn: titleEn.slice(0, 160),
        titleBn: typeof req.body?.titleBn === 'string' ? req.body.titleBn.trim().slice(0, 160) : null,
        category: typeof req.body?.category === 'string' ? req.body.category.slice(0, 50) : 'landmark',
        description: description.slice(0, 1000),
        address: typeof req.body?.address === 'string' ? req.body.address.slice(0, 240) : null,
        lat,
        lng,
        status: 'pending', // Always moderated before publishing
      })
      .returning();

    res.status(201).json({ contribution: created });
  } catch (err) {
    console.error('Create contribution error:', err);
    res.status(500).json({ error: 'Failed to submit contribution' });
  }
});

app.post('/api/v1/reports', requireAuth, async (req: AuthRequest, res) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    const targetType = typeof req.body?.targetType === 'string' ? req.body.targetType : 'place';
    const targetId = typeof req.body?.targetId === 'string' ? req.body.targetId : 'general';
    if (!reason) return res.status(400).json({ error: 'Report reason is required' });

    const [created] = await db
      .insert(reports)
      .values({
        userUid: req.appUser!.uid,
        targetType: targetType.slice(0, 40),
        targetId: targetId.slice(0, 120),
        reason: reason.slice(0, 160),
        details: typeof req.body?.details === 'string' ? req.body.details.slice(0, 1000) : null,
        lat: Number.isFinite(Number(req.body?.lat)) ? Number(req.body.lat) : null,
        lng: Number.isFinite(Number(req.body?.lng)) ? Number(req.body.lng) : null,
      })
      .returning();

    res.status(201).json({ report: created });
  } catch (err) {
    console.error('Create report error:', err);
    res.status(500).json({ error: 'Failed to submit report' });
  }
});

// 7. Offline Regions Metadata
app.get('/api/v1/offline/regions', async (_req, res) => {
  try {
    const rows = await db.select().from(offlineRegions).orderBy(offlineRegions.id);
    res.json({ regions: rows });
  } catch (err) {
    console.error('Offline regions error:', err);
    res.status(500).json({ error: 'Failed to load offline regions' });
  }
});

// 8. Admin Console APIs (Protected by requireAuth + requireAdmin)
app.get('/api/v1/admin/overview', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const [
      [{ userCount }],
      [{ placeCount }],
      [{ divisionCount }],
      [{ districtCount }],
      [{ upazilaCount }],
      [{ pendingContributions }],
      [{ openReports }],
      providers,
    ] = await Promise.all([
      db.select({ userCount: sql<number>`count(*)::int` }).from(users),
      db.select({ placeCount: sql<number>`count(*)::int` }).from(places),
      db.select({ divisionCount: sql<number>`count(*)::int` }).from(divisions),
      db.select({ districtCount: sql<number>`count(*)::int` }).from(districts),
      db.select({ upazilaCount: sql<number>`count(*)::int` }).from(upazilas),
      db
        .select({ pendingContributions: sql<number>`count(*)::int` })
        .from(contributions)
        .where(eq(contributions.status, 'pending')),
      db
        .select({ openReports: sql<number>`count(*)::int` })
        .from(reports)
        .where(eq(reports.status, 'open')),
      getActiveProviderConfigs(),
    ]);

    res.json({
      stats: {
        users: userCount,
        places: placeCount,
        divisions: divisionCount,
        districts: districtCount,
        upazilas: upazilaCount,
        pendingContributions,
        openReports,
      },
      providers,
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load admin overview' });
  }
});

app.get('/api/v1/admin/users', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const rows = await db.select().from(users).orderBy(desc(users.createdAt)).limit(100);
    res.json({ users: rows });
  } catch (err) {
    console.error('Admin users error:', err);
    res.status(500).json({ error: 'Failed to load users' });
  }
});

app.patch('/api/v1/admin/users/:uid/role', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const callerRole = req.appUser!.role;
    if (callerRole !== 'super_admin' && callerRole !== 'admin') {
      return res.status(403).json({ error: 'Administrative privileges required' });
    }
    const targetUid = req.params.uid;
    const role = req.body?.role;
    if (role !== 'user' && role !== 'moderator' && role !== 'admin' && role !== 'super_admin') {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const [targetUser] = await db.select().from(users).where(eq(users.uid, targetUid)).limit(1);
    if (!targetUser) {
      return res.status(404).json({ error: 'Target user not found' });
    }

    // Protection: only super_admin can modify another super_admin or promote someone to super_admin/admin
    if (targetUser.role === 'super_admin' && callerRole !== 'super_admin') {
      return res.status(403).json({ error: 'Cannot modify Super Administrator account' });
    }
    if ((role === 'super_admin' || role === 'admin') && callerRole !== 'super_admin') {
      return res.status(403).json({ error: 'Only Super Administrator can assign administrator roles' });
    }

    const [updated] = await db
      .update(users)
      .set({ role, updatedAt: new Date() })
      .where(eq(users.uid, targetUid))
      .returning();

    await db.insert(auditLogs).values({
      actorUid: req.appUser!.uid,
      action: 'update_user_role',
      targetType: 'user',
      targetId: targetUid,
      detailsJson: { previousRole: targetUser.role, newRole: role },
    });

    res.json({ user: updated });
  } catch (err) {
    console.error('Update role error:', err);
    res.status(500).json({ error: 'Failed to update user role' });
  }
});

app.get('/api/v1/admin/places', requireAuth, requireAdmin, async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const rows = await db
      .select()
      .from(places)
      .where(q ? ilike(places.nameEn, `%${q}%`) : sql`true`)
      .orderBy(desc(places.createdAt))
      .limit(100);
    res.json({ places: rows });
  } catch (err) {
    console.error('Admin places error:', err);
    res.status(500).json({ error: 'Failed to load places' });
  }
});

app.post('/api/v1/admin/places', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const nameEn = typeof req.body?.nameEn === 'string' ? req.body.nameEn.trim() : '';
    const categorySlug = typeof req.body?.categorySlug === 'string' ? req.body.categorySlug.trim() : 'landmark';

    if (!nameEn || !isWithinBangladesh(lat, lng)) {
      return res.status(400).json({ error: 'Valid name and Bangladesh coordinates required' });
    }

    const [created] = await db
      .insert(places)
      .values({
        nameEn,
        nameBn: typeof req.body?.nameBn === 'string' ? req.body.nameBn.trim() : null,
        categorySlug,
        addressEn: typeof req.body?.addressEn === 'string' ? req.body.addressEn.trim() : 'Bangladesh',
        lat,
        lng,
        phone: typeof req.body?.phone === 'string' ? req.body.phone.trim() : null,
        openingHours: typeof req.body?.openingHours === 'string' ? req.body.openingHours.trim() : null,
        verified: true,
        source: 'admin',
      })
      .returning();

    await db.insert(auditLogs).values({
      actorUid: req.appUser!.uid,
      action: 'create_place',
      targetType: 'place',
      targetId: String(created.id),
      detailsJson: { nameEn, lat, lng },
    });

    res.status(201).json({ place: created });
  } catch (err) {
    console.error('Admin create place error:', err);
    res.status(500).json({ error: 'Failed to create place' });
  }
});

app.delete('/api/v1/admin/places/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid place ID' });
    await db.delete(places).where(eq(places.id, id));
    await db.insert(auditLogs).values({
      actorUid: req.appUser!.uid,
      action: 'delete_place',
      targetType: 'place',
      targetId: String(id),
    });
    res.json({ deleted: true });
  } catch (err) {
    console.error('Admin delete place error:', err);
    res.status(500).json({ error: 'Failed to delete place' });
  }
});

app.get('/api/v1/admin/contributions', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(contributions)
      .orderBy(desc(contributions.createdAt))
      .limit(100);
    res.json({ contributions: rows });
  } catch (err) {
    console.error('Admin contributions error:', err);
    res.status(500).json({ error: 'Failed to load contributions' });
  }
});

app.post('/api/v1/admin/contributions/:id/moderate', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const status = req.body?.status;
    if (!Number.isInteger(id) || (status !== 'approved' && status !== 'rejected')) {
      return res.status(400).json({ error: 'Valid contribution ID and status required' });
    }

    const [updated] = await db
      .update(contributions)
      .set({
        status,
        moderatorNote: typeof req.body?.note === 'string' ? req.body.note.slice(0, 400) : null,
        reviewedByUid: req.appUser!.uid,
        reviewedAt: new Date(),
      })
      .where(eq(contributions.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Contribution not found' });

    if (status === 'approved' && updated.type === 'new_place') {
      await db.insert(places).values({
        nameEn: updated.titleEn,
        nameBn: updated.titleBn,
        categorySlug: updated.category,
        addressEn: updated.address || 'Bangladesh',
        lat: updated.lat,
        lng: updated.lng,
        verified: true,
        source: 'community_verified',
      });
    }

    await db.insert(auditLogs).values({
      actorUid: req.appUser!.uid,
      action: `moderate_contribution_${status}`,
      targetType: 'contribution',
      targetId: String(id),
      detailsJson: { titleEn: updated.titleEn },
    });

    res.json({ contribution: updated });
  } catch (err) {
    console.error('Moderate contribution error:', err);
    res.status(500).json({ error: 'Failed to moderate contribution' });
  }
});

app.get('/api/v1/admin/reports', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const rows = await db.select().from(reports).orderBy(desc(reports.createdAt)).limit(100);
    res.json({ reports: rows });
  } catch (err) {
    console.error('Admin reports error:', err);
    res.status(500).json({ error: 'Failed to load reports' });
  }
});

app.patch('/api/v1/admin/reports/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const status = req.body?.status;
    if (!Number.isInteger(id) || (status !== 'resolved' && status !== 'dismissed' && status !== 'open')) {
      return res.status(400).json({ error: 'Valid report ID and status required' });
    }
    const [updated] = await db
      .update(reports)
      .set({ status })
      .where(eq(reports.id, id))
      .returning();
    res.json({ report: updated });
  } catch (err) {
    console.error('Update report error:', err);
    res.status(500).json({ error: 'Failed to update report' });
  }
});

app.get('/api/v1/admin/providers', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const rows = await getActiveProviderConfigs();
    res.json({
      providers: rows.map((p) => ({
        ...p,
        secretConfigured: p.envKeyName
          ? p.envKeyName === 'VITE_GOOGLE_MAPS_API_KEY'
            ? Boolean(getGoogleMapsKey())
            : Boolean(process.env[p.envKeyName])
          : true,
      })),
    });
  } catch (err) {
    console.error('Admin providers error:', err);
    res.status(500).json({ error: 'Failed to load provider configurations' });
  }
});

app.patch('/api/v1/admin/providers/:key', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    if (req.appUser!.role !== 'super_admin' && req.appUser!.role !== 'admin') {
      return res.status(403).json({ error: 'Administrative role required to modify provider settings' });
    }
    const key = req.params.key;
    const enabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined;
    const isPrimary = typeof req.body?.isPrimary === 'boolean' ? req.body.isPrimary : undefined;

    const [updated] = await db
      .update(providerConfigurations)
      .set({
        ...(enabled !== undefined ? { enabled } : {}),
        ...(isPrimary !== undefined ? { isPrimary } : {}),
        updatedAt: new Date(),
      })
      .where(eq(providerConfigurations.providerKey, key))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Provider not found' });

    await db.insert(auditLogs).values({
      actorUid: req.appUser!.uid,
      action: 'update_provider',
      targetType: 'provider',
      targetId: key,
      detailsJson: { enabled, isPrimary },
    });

    res.json({ provider: updated });
  } catch (err) {
    console.error('Update provider error:', err);
    res.status(500).json({ error: 'Failed to update provider' });
  }
});

app.get('/api/v1/admin/audit-logs', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(50);
    res.json({ logs: rows });
  } catch (err) {
    console.error('Audit logs error:', err);
    res.status(500).json({ error: 'Failed to load audit logs' });
  }
});

// Mount Vite dev server or production static bundle
async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.use('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api')) return next();
      try {
        const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (e) {
        next(e);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MapZen server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
