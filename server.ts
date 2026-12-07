import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { optionalAuth, requireAdmin, requireAuth, type AuthRequest } from './src/server/auth.ts';
import { getGoogleMapsApiKey, getPort } from './src/server/config.ts';
import { dataStore } from './src/server/data-store.ts';
import { isWithinBangladesh } from './src/server/geo-utils.ts';
import { logger, requestLogger } from './src/server/logger.ts';
import {
  autocompletePlacesGoogle,
  calculateRoute,
  fetchGooglePlacePhoto,
  forwardGeocodeGoogle,
  getGooglePlaceDetails,
  getLiveTrafficIncidents,
  getNearbyPlaces,
  getPublicMapConfig,
  reverseGeocode,
  searchBangladesh,
} from './src/server/maps-service.ts';
import {
  apiRateLimiter,
  errorHandler,
  isValidPlaceId,
  parseBoundedInt,
  parseOptionalPositiveInt,
  parseValidLatLng,
  sanitizeText,
  securityHeaders,
} from './src/server/middleware.ts';

dataStore.ensureInitialized();

const PORT = getPort();
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(securityHeaders);
app.use(express.json({ limit: '1mb' }));
app.use(requestLogger);
app.use('/api/v1', apiRateLimiter(240));

// 1. Health & Map Configuration
app.get('/api/v1/health', (_req, res) => {
  dataStore.ensureInitialized();
  res.json({
    status: 'ok',
    divisions: dataStore.divisions.length,
    districts: dataStore.districts.length,
    upazilas: dataStore.upazilas.length,
  });
});

app.get('/api/v1/map/config', (_req, res) => {
  res.json(getPublicMapConfig());
});

// 2. Authentication & Profile
app.get('/api/v1/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.appUser });
});

app.patch('/api/v1/auth/me', requireAuth, (req: AuthRequest, res) => {
  const preferredLanguage = req.body?.preferredLanguage === 'en' ? 'en' : 'bn';
  const rawName = sanitizeText(req.body?.displayName, 80);
  const displayName = rawName || req.appUser!.displayName;
  const updated = dataStore.updateUserProfile(req.appUser!.uid, {
    preferredLanguage,
    displayName,
  });
  res.json({ user: updated ?? req.appUser });
});

app.delete('/api/v1/auth/me', requireAuth, (req: AuthRequest, res) => {
  dataStore.deleteUserData(req.appUser!.uid);
  res.json({ deleted: true });
});

// 3. Bangladesh Geography & Catalog
app.get('/api/v1/geography/divisions', (_req, res) => {
  dataStore.ensureInitialized();
  res.json({
    divisions: dataStore.divisions.map(({ geojson: _g, ...rest }) => rest),
  });
});

app.get('/api/v1/geography/divisions/geojson', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json(dataStore.getDivisionsGeoJson());
});

app.get('/api/v1/geography/districts', (req, res) => {
  dataStore.ensureInitialized();
  const divisionId = parseOptionalPositiveInt(req.query.divisionId);
  const filtered = divisionId
    ? dataStore.districts.filter((d) => d.divisionId === divisionId)
    : dataStore.districts;
  res.json({
    districts: filtered.map(({ geojson: _g, ...rest }) => rest),
  });
});

app.get('/api/v1/geography/districts/geojson', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json(dataStore.getDistrictsGeoJson());
});

app.get('/api/v1/geography/upazilas', (req, res) => {
  dataStore.ensureInitialized();
  const districtId = parseOptionalPositiveInt(req.query.districtId);
  const filtered = districtId
    ? dataStore.upazilas.filter((u) => u.districtId === districtId)
    : dataStore.upazilas;
  res.json({
    upazilas: filtered.map(({ geojson: _g, bboxJson: _b, ...rest }) => rest),
  });
});

app.get('/api/v1/geography/upazilas/geojson', (req, res) => {
  const districtId = parseOptionalPositiveInt(req.query.districtId);
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json(dataStore.getUpazilasGeoJson(districtId));
});

app.get('/api/v1/geography/categories', (_req, res) => {
  dataStore.ensureInitialized();
  res.json({ categories: dataStore.categories });
});

app.get('/api/v1/geography/highways', (_req, res) => {
  dataStore.ensureInitialized();
  res.json({ highways: dataStore.highways });
});

// 4. Search, Geocoding & Places (Google Maps Platform)
app.get('/api/v1/search', optionalAuth, async (req: AuthRequest, res) => {
  const q = sanitizeText(req.query.q, 140);
  const lang = req.query.lang === 'bn' ? 'bn' : 'en';
  const limit = parseBoundedInt(req.query.limit, 12, 1, 25);

  if (!q) return res.json({ results: [], providersUsed: [] });

  try {
    const data = await searchBangladesh(q, lang, limit);

    if (req.appUser && q.length >= 2 && req.query.record === '1') {
      const top = data.results[0];
      dataStore.addSearchHistory({
        userUid: req.appUser.uid,
        query: q.slice(0, 120),
        language: lang,
        lat: top?.lat ?? null,
        lng: top?.lng ?? null,
        resultCount: data.results.length,
      });
    }

    return res.json(data);
  } catch (err) {
    logger.error('Search error', { message: (err as Error).message });
    return res.status(500).json({ error: 'Search service failed' });
  }
});

app.get('/api/v1/geocode/forward', async (req, res) => {
  const address = sanitizeText(req.query.address, 200);
  const lang = req.query.lang === 'bn' ? 'bn' : 'en';

  if (!address) {
    return res.status(400).json({ error: 'address query parameter is required' });
  }
  try {
    const data = await forwardGeocodeGoogle(address, lang);
    return res.json(data);
  } catch (err) {
    logger.error('Forward geocode error', { message: (err as Error).message });
    return res.status(500).json({ error: 'Forward geocoding failed' });
  }
});

app.get('/api/v1/geocode/reverse', async (req, res) => {
  const coords = parseValidLatLng(req.query.lat, req.query.lng);
  const lang = req.query.lang === 'bn' ? 'bn' : 'en';

  if (!coords) {
    return res.status(400).json({ error: 'Valid lat and lng parameters are required' });
  }
  try {
    const data = await reverseGeocode(coords.lat, coords.lng, lang);
    return res.json(data);
  } catch (err) {
    logger.error('Reverse geocode error', { message: (err as Error).message });
    return res.status(500).json({ error: 'Reverse geocoding failed' });
  }
});

app.get('/api/v1/places/autocomplete', async (req, res) => {
  const q = sanitizeText(req.query.q, 140);
  const lang = req.query.lang === 'bn' ? 'bn' : 'en';
  const sessionToken = sanitizeText(req.query.sessionToken, 128) || undefined;
  const coords =
    req.query.lat !== undefined && req.query.lng !== undefined
      ? parseValidLatLng(req.query.lat, req.query.lng)
      : null;

  if (q.length < 2) {
    return res.json({ suggestions: [], quotaExceeded: false });
  }

  try {
    const data = await autocompletePlacesGoogle({
      input: q,
      lang,
      sessionToken,
      lat: coords?.lat,
      lng: coords?.lng,
    });
    return res.json(data);
  } catch (err) {
    logger.error('Places autocomplete error', { message: (err as Error).message });
    return res.status(500).json({ error: 'Places autocomplete failed' });
  }
});

app.get('/api/v1/places/details/:placeId', async (req, res) => {
  const placeId = sanitizeText(req.params.placeId, 200);
  const lang = req.query.lang === 'bn' ? 'bn' : 'en';
  const sessionToken = sanitizeText(req.query.sessionToken, 128) || undefined;

  if (!placeId || !isValidPlaceId(placeId)) {
    return res.status(400).json({ error: 'Valid placeId is required' });
  }

  try {
    const data = await getGooglePlaceDetails(placeId, lang, sessionToken);
    return res.json(data);
  } catch (err) {
    logger.error('Place details error', { message: (err as Error).message });
    return res.status(500).json({ error: 'Failed to load place details' });
  }
});

app.get('/api/v1/places/photo', async (req, res) => {
  const name = sanitizeText(req.query.name, 260);
  const maxWidthPx = parseBoundedInt(req.query.maxWidthPx, 900, 120, 1600);
  if (!/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(name)) {
    return res.status(400).json({ error: 'Valid photo resource name is required' });
  }
  try {
    const photo = await fetchGooglePlacePhoto(name, maxWidthPx);
    if (!photo) {
      return res.status(404).json({ error: 'Place photo unavailable' });
    }
    res.setHeader('Content-Type', photo.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(photo.buffer);
  } catch (err) {
    logger.error('Place photo proxy error', { message: (err as Error).message });
    return res.status(502).json({ error: 'Failed to fetch place photo' });
  }
});

app.get('/api/v1/places/nearby', async (req, res) => {
  const coords = parseValidLatLng(req.query.lat ?? 23.8103, req.query.lng ?? 90.4125);
  if (!coords) {
    return res.status(400).json({ error: 'Valid lat and lng coordinates are required' });
  }
  const category = sanitizeText(req.query.category, 50) || 'all';
  const radiusKm = parseBoundedInt(req.query.radiusKm, 25, 1, 120);
  const lang = req.query.lang === 'bn' ? 'bn' : 'en';

  try {
    const data = await getNearbyPlaces(coords.lat, coords.lng, category, radiusKm, lang);
    return res.json(data);
  } catch (err) {
    logger.error('Nearby places error', { message: (err as Error).message });
    return res.status(500).json({ error: 'Failed to load nearby places' });
  }
});

// 5. Routing & Live Traffic (Google Routes API & Google TrafficLayer)
app.post('/api/v1/route', async (req, res) => {
  try {
    const rawWaypoints = Array.isArray(req.body?.waypoints) ? req.body.waypoints : [];
    const waypoints = rawWaypoints
      .map((w: { lat?: unknown; lng?: unknown }) => parseValidLatLng(w?.lat, w?.lng))
      .filter((w: { lat: number; lng: number } | null): w is { lat: number; lng: number } =>
        Boolean(w)
      );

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
    return res.json(routeResult);
  } catch (err) {
    logger.error('Routing error', { message: (err as Error).message });
    return res.status(503).json({
      error: (err as Error).message || 'Routing provider is currently unavailable',
    });
  }
});

app.get('/api/v1/traffic', (_req, res) => {
  res.json(getLiveTrafficIncidents());
});

// 6. User Saved Places, Search History, Reviews, Contributions, Reports
app.get('/api/v1/saved', requireAuth, (req: AuthRequest, res) => {
  res.json({ saved: dataStore.getSavedLocations(req.appUser!.uid) });
});

app.post('/api/v1/saved', requireAuth, (req: AuthRequest, res) => {
  const coords = parseValidLatLng(req.body?.lat, req.body?.lng);
  const title = sanitizeText(req.body?.title, 140);
  if (!title || !coords) {
    return res.status(400).json({ error: 'Title and valid coordinates are required' });
  }
  const created = dataStore.addSavedLocation({
    userUid: req.appUser!.uid,
    listName: sanitizeText(req.body?.listName, 50) || 'Favorites',
    title,
    nameBn: sanitizeText(req.body?.nameBn, 140) || null,
    category: sanitizeText(req.body?.category, 40) || 'place',
    address: sanitizeText(req.body?.address, 240) || null,
    lat: coords.lat,
    lng: coords.lng,
    notes: sanitizeText(req.body?.notes, 400) || null,
  });
  return res.status(201).json({ item: created });
});

app.delete('/api/v1/saved/:id', requireAuth, (req: AuthRequest, res) => {
  const id = parseOptionalPositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID' });
  dataStore.deleteSavedLocation(id, req.appUser!.uid);
  return res.json({ deleted: true });
});

app.get('/api/v1/history', requireAuth, (req: AuthRequest, res) => {
  res.json({ history: dataStore.getSearchHistory(req.appUser!.uid, 20) });
});

app.delete('/api/v1/history', requireAuth, (req: AuthRequest, res) => {
  dataStore.clearSearchHistory(req.appUser!.uid);
  res.json({ cleared: true });
});

app.get('/api/v1/reviews', (req, res) => {
  const placeKey = sanitizeText(req.query.placeKey, 120) || undefined;
  res.json({ reviews: dataStore.getReviews(placeKey, 30) });
});

app.post('/api/v1/reviews', requireAuth, (req: AuthRequest, res) => {
  const placeKey = sanitizeText(req.body?.placeKey, 120);
  const placeName = sanitizeText(req.body?.placeName, 160);
  const comment = sanitizeText(req.body?.comment, 800);
  const rating = Number(req.body?.rating);

  if (!placeKey || !placeName || !comment || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Place, rating (1-5), and comment are required' });
  }
  const created = dataStore.addReview({
    placeKey,
    placeName,
    userUid: req.appUser!.uid,
    userName: req.appUser!.displayName || req.appUser!.email.split('@')[0] || 'User',
    rating,
    comment,
  });
  return res.status(201).json({ review: created });
});

app.get('/api/v1/contributions', requireAuth, (req: AuthRequest, res) => {
  res.json({ contributions: dataStore.getUserContributions(req.appUser!.uid, 50) });
});

app.post('/api/v1/contributions', requireAuth, (req: AuthRequest, res) => {
  const coords = parseValidLatLng(req.body?.lat, req.body?.lng);
  const titleEn = sanitizeText(req.body?.titleEn, 160);
  const description = sanitizeText(req.body?.description, 1000);
  const allowedTypes = new Set(['new_place', 'missing_road', 'correction', 'closed_business']);
  const rawType = sanitizeText(req.body?.type, 40);
  const type = allowedTypes.has(rawType) ? rawType : 'new_place';

  if (!titleEn || !description || !coords || !isWithinBangladesh(coords.lat, coords.lng)) {
    return res.status(400).json({
      error: 'Valid title, description, and coordinates within Bangladesh are required',
    });
  }

  const created = dataStore.addContribution({
    userUid: req.appUser!.uid,
    type,
    titleEn,
    titleBn: sanitizeText(req.body?.titleBn, 160) || null,
    category: sanitizeText(req.body?.category, 50) || 'landmark',
    description,
    address: sanitizeText(req.body?.address, 240) || null,
    lat: coords.lat,
    lng: coords.lng,
  });

  return res.status(201).json({ contribution: created });
});

app.post('/api/v1/reports', requireAuth, (req: AuthRequest, res) => {
  const reason = sanitizeText(req.body?.reason, 160);
  const targetType = sanitizeText(req.body?.targetType, 40) || 'place';
  const targetId = sanitizeText(req.body?.targetId, 120) || 'general';
  if (!reason) return res.status(400).json({ error: 'Report reason is required' });

  const coords =
    req.body?.lat !== undefined && req.body?.lng !== undefined
      ? parseValidLatLng(req.body.lat, req.body.lng)
      : null;

  const created = dataStore.addReport({
    userUid: req.appUser!.uid,
    targetType,
    targetId,
    reason,
    details: sanitizeText(req.body?.details, 1000) || null,
    lat: coords?.lat ?? null,
    lng: coords?.lng ?? null,
  });

  return res.status(201).json({ report: created });
});

// 7. Offline Regions Metadata
app.get('/api/v1/offline/regions', (_req, res) => {
  dataStore.ensureInitialized();
  res.json({ regions: dataStore.offlineRegions });
});

// 8. Admin Console APIs (Protected by requireAuth + requireAdmin)
app.get('/api/v1/admin/overview', requireAuth, requireAdmin, (_req: AuthRequest, res) => {
  dataStore.ensureInitialized();
  const contributions = dataStore.getAllContributions(2000);
  const reports = dataStore.getAllReports(2000);
  res.json({
    stats: {
      users: dataStore.getUsers().length,
      places: dataStore.getPlaces().length,
      divisions: dataStore.divisions.length,
      districts: dataStore.districts.length,
      upazilas: dataStore.upazilas.length,
      pendingContributions: contributions.filter((c) => c.status === 'pending').length,
      openReports: reports.filter((r) => r.status === 'open').length,
    },
    providers: dataStore.getProviders(),
  });
});

app.get('/api/v1/admin/users', requireAuth, requireAdmin, (_req, res) => {
  res.json({ users: dataStore.getUsers().slice(0, 100) });
});

app.patch('/api/v1/admin/users/:uid/role', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const callerRole = req.appUser!.role;
  if (callerRole !== 'super_admin' && callerRole !== 'admin') {
    return res.status(403).json({ error: 'Administrative privileges required' });
  }
  const targetUid = sanitizeText(req.params.uid, 128);
  const role = req.body?.role;
  if (role !== 'user' && role !== 'moderator' && role !== 'admin' && role !== 'super_admin') {
    return res.status(400).json({ error: 'Invalid role' });
  }

  const targetUser = dataStore.getUsers().find((u) => u.uid === targetUid);
  if (!targetUser) {
    return res.status(404).json({ error: 'Target user not found' });
  }

  if (targetUser.role === 'super_admin' && callerRole !== 'super_admin') {
    return res.status(403).json({ error: 'Cannot modify Super Administrator account' });
  }
  if ((role === 'super_admin' || role === 'admin') && callerRole !== 'super_admin') {
    return res.status(403).json({ error: 'Only Super Administrator can assign administrator roles' });
  }

  const previousRole = targetUser.role;
  const updated = dataStore.updateUserRole(targetUid, role);
  dataStore.addAuditLog(req.appUser!.uid, 'update_user_role', 'user', targetUid, {
    previousRole,
    newRole: role,
  });

  return res.json({ user: updated });
});

app.get('/api/v1/admin/places', requireAuth, requireAdmin, (req, res) => {
  const q = sanitizeText(req.query.q, 100).toLowerCase();
  const list = dataStore.getPlaces();
  const filtered = q ? list.filter((p) => p.nameEn.toLowerCase().includes(q)) : list;
  res.json({ places: filtered.slice(0, 100) });
});

app.post('/api/v1/admin/places', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const coords = parseValidLatLng(req.body?.lat, req.body?.lng);
  const nameEn = sanitizeText(req.body?.nameEn, 160);
  const categorySlug = sanitizeText(req.body?.categorySlug, 50) || 'landmark';

  if (!nameEn || !coords || !isWithinBangladesh(coords.lat, coords.lng)) {
    return res.status(400).json({ error: 'Valid name and Bangladesh coordinates required' });
  }

  const created = dataStore.addPlace({
    nameEn,
    nameBn: sanitizeText(req.body?.nameBn, 160) || null,
    categorySlug,
    addressEn: sanitizeText(req.body?.addressEn, 240) || 'Bangladesh',
    lat: coords.lat,
    lng: coords.lng,
    phone: sanitizeText(req.body?.phone, 40) || null,
    openingHours: sanitizeText(req.body?.openingHours, 160) || null,
    source: 'admin',
  });

  dataStore.addAuditLog(req.appUser!.uid, 'create_place', 'place', String(created.id), {
    nameEn,
    lat: coords.lat,
    lng: coords.lng,
  });

  return res.status(201).json({ place: created });
});

app.delete('/api/v1/admin/places/:id', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const id = parseOptionalPositiveInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid place ID' });
  dataStore.deletePlace(id);
  dataStore.addAuditLog(req.appUser!.uid, 'delete_place', 'place', String(id));
  return res.json({ deleted: true });
});

app.get('/api/v1/admin/contributions', requireAuth, requireAdmin, (_req, res) => {
  res.json({ contributions: dataStore.getAllContributions(100) });
});

app.post(
  '/api/v1/admin/contributions/:id/moderate',
  requireAuth,
  requireAdmin,
  (req: AuthRequest, res) => {
    const id = parseOptionalPositiveInt(req.params.id);
    const status = req.body?.status;
    if (!id || (status !== 'approved' && status !== 'rejected')) {
      return res.status(400).json({ error: 'Valid contribution ID and status required' });
    }
    const note = sanitizeText(req.body?.note, 400) || null;
    const updated = dataStore.moderateContribution(id, status, note, req.appUser!.uid);
    if (!updated) return res.status(404).json({ error: 'Contribution not found' });

    dataStore.addAuditLog(
      req.appUser!.uid,
      `moderate_contribution_${status}`,
      'contribution',
      String(id),
      { titleEn: updated.titleEn }
    );

    return res.json({ contribution: updated });
  }
);

app.get('/api/v1/admin/reports', requireAuth, requireAdmin, (_req, res) => {
  res.json({ reports: dataStore.getAllReports(100) });
});

app.patch('/api/v1/admin/reports/:id', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const id = parseOptionalPositiveInt(req.params.id);
  const status = req.body?.status;
  if (!id || (status !== 'resolved' && status !== 'dismissed' && status !== 'open')) {
    return res.status(400).json({ error: 'Valid report ID and status required' });
  }
  const updated = dataStore.updateReportStatus(id, status);
  if (!updated) return res.status(404).json({ error: 'Report not found' });
  return res.json({ report: updated });
});

app.get('/api/v1/admin/providers', requireAuth, requireAdmin, (_req, res) => {
  const hasGoogleKey = Boolean(getGoogleMapsApiKey());
  res.json({
    providers: dataStore.getProviders().map((p) => ({
      ...p,
      secretConfigured: p.envKeyName
        ? p.envKeyName === 'VITE_GOOGLE_MAPS_API_KEY'
          ? hasGoogleKey
          : Boolean(process.env[p.envKeyName])
        : true,
    })),
  });
});

app.patch('/api/v1/admin/providers/:key', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  if (req.appUser!.role !== 'super_admin' && req.appUser!.role !== 'admin') {
    return res.status(403).json({ error: 'Administrative role required to modify provider settings' });
  }
  const key = sanitizeText(req.params.key, 60);
  const enabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined;
  const isPrimary = typeof req.body?.isPrimary === 'boolean' ? req.body.isPrimary : undefined;

  const updated = dataStore.updateProvider(key, { enabled, isPrimary });
  if (!updated) return res.status(404).json({ error: 'Provider not found' });

  dataStore.addAuditLog(req.appUser!.uid, 'update_provider', 'provider', key, {
    enabled,
    isPrimary,
  });

  return res.json({ provider: updated });
});

app.get('/api/v1/admin/audit-logs', requireAuth, requireAdmin, (_req, res) => {
  res.json({ logs: dataStore.getAuditLogs(50) });
});

// Unknown /api/* routes return JSON 404 instead of SPA HTML
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

app.use(errorHandler);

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
    logger.info(`MapZen server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  logger.error('Fatal server startup error', { message: (err as Error).message });
  process.exit(1);
});
