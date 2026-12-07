import { asc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  districts,
  divisions,
  places,
  providerConfigurations,
  upazilas,
} from '../db/schema.ts';
import {
  BANGLADESH_BOUNDS,
  BANGLADESH_CENTER,
  haversineDistanceKm,
  isWithinBangladesh,
} from './geo-utils.ts';

const GMP_SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

export function getGoogleMapsKey(): string | undefined {
  return (
    process.env.GOOGLE_MAPS_PLATFORM_KEY?.trim() ||
    process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
    undefined
  );
}

export interface SearchResultItem {
  id: string;
  source: 'database' | 'google_places' | 'google_geocoding';
  type: 'division' | 'district' | 'upazila' | 'place' | 'address';
  category: string;
  nameEn: string;
  nameBn: string | null;
  subtitle: string;
  lat: number;
  lng: number;
  placeId?: string | null;
  osmId?: string | null;
  bbox?: { minLng: number; minLat: number; maxLng: number; maxLat: number } | null;
  phone?: string | null;
  openingHours?: string | null;
  regularOpeningHoursText?: string[] | null;
  website?: string | null;
  googleMapsUri?: string | null;
  rating?: number | null;
  userRatingCount?: number | null;
  primaryTypeDisplayName?: string | null;
  businessStatus?: string | null;
  verified?: boolean;
}

export interface RouteStep {
  instructionEn: string;
  instructionBn: string;
  roadName: string;
  distanceMeters: number;
  durationSeconds: number;
  maneuverType: string;
  maneuverModifier?: string;
  location: [number, number]; // [lng, lat]
}

export interface RouteAlternative {
  id: string;
  summary: string;
  distanceMeters: number;
  durationSeconds: number;
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
  steps: RouteStep[];
}

// Short-lived in-memory cache (<= 5 min, compliant with GMP caching limits & prevents duplicate bursts)
const cacheStore = new Map<string, { expiresAt: number; data: unknown }>();
function getCached<T>(key: string): T | null {
  const entry = cacheStore.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cacheStore.delete(key);
    return null;
  }
  return entry.data as T;
}
function setCached(key: string, data: unknown, ttlMs = 300_000) {
  if (cacheStore.size > 500) {
    const firstKey = cacheStore.keys().next().value;
    if (firstKey) cacheStore.delete(firstKey);
  }
  cacheStore.set(key, { expiresAt: Date.now() + ttlMs, data });
}

// Non-retryable failed request latch (429 / 403 / 400) so identical queries never spin in retry loops
const failedRequestLatch = new Map<
  string,
  { expiresAt: number; quotaExceeded: boolean; message: string }
>();
function checkFailedLatch(key: string) {
  const item = failedRequestLatch.get(key);
  if (!item) return null;
  if (Date.now() > item.expiresAt) {
    failedRequestLatch.delete(key);
    return null;
  }
  return item;
}
function setFailedLatch(key: string, quotaExceeded: boolean, message: string) {
  failedRequestLatch.set(key, {
    expiresAt: Date.now() + (quotaExceeded ? 60_000 : 30_000),
    quotaExceeded,
    message,
  });
}

function isQuotaErrorStatus(httpStatus: number, apiStatus?: string): boolean {
  return (
    httpStatus === 429 ||
    apiStatus === 'RESOURCE_EXHAUSTED' ||
    apiStatus === 'OVER_QUERY_LIMIT' ||
    apiStatus === 'OVER_DAILY_LIMIT'
  );
}

/**
 * Standard Google Encoded Polyline Algorithm Format decoder -> GeoJSON [lng, lat][]
 */
export function decodeEncodedPolyline(encoded: string): [number, number][] {
  const coords: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    coords.push([lng / 1e5, lat / 1e5]);
  }
  return coords;
}

function parseGoogleDurationSeconds(dur?: string): number {
  if (!dur) return 0;
  const match = dur.match(/^([\d.]+)s$/);
  return match ? Math.round(Number(match[1])) : 0;
}

async function recordProviderTelemetry(
  providerKey: string,
  ok: boolean,
  errorMessage?: string
) {
  try {
    if (ok) {
      await db
        .update(providerConfigurations)
        .set({
          usageCount: sql`${providerConfigurations.usageCount} + 1`,
          lastCheckedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(providerConfigurations.providerKey, providerKey));
    } else {
      await db
        .update(providerConfigurations)
        .set({
          usageCount: sql`${providerConfigurations.usageCount} + 1`,
          errorCount: sql`${providerConfigurations.errorCount} + 1`,
          lastError: (errorMessage || 'Provider request failed').slice(0, 300),
          lastCheckedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(providerConfigurations.providerKey, providerKey));
    }
  } catch {
    // Telemetry updates should never block requests
  }
}

export async function getActiveProviderConfigs() {
  return db
    .select()
    .from(providerConfigurations)
    .orderBy(asc(providerConfigurations.category), asc(providerConfigurations.priority));
}

export async function getPublicMapConfig() {
  const providers = await getActiveProviderConfigs();
  const googleKey = getGoogleMapsKey();
  const googleEnabled =
    Boolean(googleKey) &&
    (providers.find((p) => p.providerKey === 'google_maps_js')?.enabled ?? true);

  return {
    primaryMapProvider: googleEnabled ? ('google_maps' as const) : ('unconfigured' as const),
    googleMapsConfigured: googleEnabled,
    defaultCenter: BANGLADESH_CENTER,
    bounds: BANGLADESH_BOUNDS,
    layers: [
      {
        id: 'standard',
        nameEn: 'Google Maps',
        nameBn: 'গুগল ম্যাপস',
        available: googleEnabled,
        provider: 'Google Maps JavaScript API',
        attribution: 'Map data © Google',
        ...(!googleEnabled
          ? {
              unavailableReasonEn: 'Google Maps Platform API key is not configured.',
              unavailableReasonBn: 'Google Maps Platform API কী কনফিগার করা নেই।',
            }
          : {}),
      },
      {
        id: 'satellite',
        nameEn: 'Satellite',
        nameBn: 'স্যাটেলাইট',
        available: googleEnabled,
        provider: 'Google Maps Satellite Hybrid',
        attribution: 'Imagery © Google',
      },
      {
        id: 'terrain',
        nameEn: 'Terrain',
        nameBn: 'ভূপ্রকৃতি',
        available: googleEnabled,
        provider: 'Google Maps Terrain',
        attribution: 'Map data © Google',
      },
      {
        id: 'traffic',
        nameEn: 'Live Traffic',
        nameBn: 'লাইভ ট্রাফিক',
        available: googleEnabled,
        provider: 'Google Maps TrafficLayer',
        attribution: 'Traffic data © Google',
        ...(!googleEnabled
          ? {
              unavailableReasonEn: 'Google Maps Platform API key is not configured.',
              unavailableReasonBn: 'Google Maps Platform API কী কনফিগার করা নেই।',
            }
          : {}),
      },
    ],
    routing: {
      provider: 'Google Routes API (v2)',
      modes: ['driving', 'walking', 'cycling'] as const,
      attribution: 'Routing © Google Maps Platform',
    },
  };
}

interface GooglePlaceNode {
  id?: string;
  displayName?: { text?: string; languageCode?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  types?: string[];
  primaryTypeDisplayName?: { text?: string };
  googleMapsUri?: string;
  rating?: number;
  userRatingCount?: number;
  businessStatus?: string;
  nationalPhoneNumber?: string;
  websiteUri?: string;
  regularOpeningHours?: { weekdayDescriptions?: string[]; openNow?: boolean };
}

function mapGooglePlaceToSearchItem(
  p: GooglePlaceNode,
  lang: 'bn' | 'en',
  centerPoint?: { lat: number; lng: number }
): SearchResultItem | null {
  const lat = p.location?.latitude;
  const lng = p.location?.longitude;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;

  const title = p.displayName?.text || p.formattedAddress || 'Place in Bangladesh';
  const distSuffix = centerPoint
    ? `${haversineDistanceKm(centerPoint.lat, centerPoint.lng, lat, lng).toFixed(1)} km · `
    : '';
  const isBnText = /[\u0980-\u09FF]/.test(title);

  return {
    id: p.id ? `gplace-${p.id}` : `gplace-${lat.toFixed(5)}-${lng.toFixed(5)}`,
    placeId: p.id || null,
    source: 'google_places',
    type: 'place',
    category: p.types?.[0] || 'point_of_interest',
    nameEn: title,
    nameBn: lang === 'bn' || isBnText ? title : null,
    subtitle: `${distSuffix}${p.formattedAddress || 'Bangladesh'}`,
    lat,
    lng,
    rating: typeof p.rating === 'number' ? p.rating : null,
    userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
    googleMapsUri: p.googleMapsUri || null,
    primaryTypeDisplayName: p.primaryTypeDisplayName?.text || null,
    businessStatus: p.businessStatus || null,
    phone: p.nationalPhoneNumber || null,
    website: p.websiteUri || null,
    regularOpeningHoursText: p.regularOpeningHours?.weekdayDescriptions || null,
    openingHours: p.regularOpeningHours?.weekdayDescriptions?.[0] || null,
  };
}

/**
 * Forward Geocoding via Google Geocoding API (restricted to Bangladesh)
 */
export async function forwardGeocodeGoogle(
  address: string,
  lang: 'bn' | 'en' = 'en'
): Promise<{ results: SearchResultItem[]; quotaExceeded: boolean; error?: string }> {
  const key = getGoogleMapsKey();
  if (!key) return { results: [], quotaExceeded: false, error: 'Google Maps key not configured' };

  const latchKey = `ggeo:${lang}:${address.toLowerCase()}`;
  const latched = checkFailedLatch(latchKey);
  if (latched) return { results: [], quotaExceeded: latched.quotaExceeded, error: latched.message };

  try {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('address', address);
    url.searchParams.set('components', 'country:BD');
    url.searchParams.set('region', 'bd');
    url.searchParams.set('language', lang);
    url.searchParams.set('key', key);

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(5000) });
    const data = (await res.json()) as {
      status?: string;
      error_message?: string;
      results?: Array<{
        place_id?: string;
        formatted_address?: string;
        types?: string[];
        geometry?: {
          location?: { lat: number; lng: number };
          viewport?: {
            southwest?: { lat: number; lng: number };
            northeast?: { lat: number; lng: number };
          };
        };
      }>;
    };

    if (!res.ok || isQuotaErrorStatus(res.status, data.status)) {
      const quota = isQuotaErrorStatus(res.status, data.status);
      const msg = data.error_message || `Google Geocoding HTTP ${res.status} (${data.status})`;
      await recordProviderTelemetry('google_geocoding', false, msg);
      if (quota || res.status === 403 || res.status === 400) {
        setFailedLatch(latchKey, quota, msg);
      }
      return { results: [], quotaExceeded: quota, error: msg };
    }

    if (data.status === 'REQUEST_DENIED' || data.status === 'INVALID_REQUEST') {
      const msg = data.error_message || `Google Geocoding ${data.status}`;
      await recordProviderTelemetry('google_geocoding', false, msg);
      setFailedLatch(latchKey, false, msg);
      return { results: [], quotaExceeded: false, error: msg };
    }

    await recordProviderTelemetry('google_geocoding', true);

    const mapped: SearchResultItem[] = [];
    for (const r of data.results || []) {
      const loc = r.geometry?.location;
      if (!loc || !isWithinBangladesh(loc.lat, loc.lng)) continue;
      const vp = r.geometry?.viewport;
      const formatted = r.formatted_address || address;
      const shortName = formatted.split(',')[0] || address;
      mapped.push({
        id: `ggeo-${r.place_id || `${loc.lat}-${loc.lng}`}`,
        placeId: r.place_id || null,
        source: 'google_geocoding',
        type: 'address',
        category: r.types?.[0] || 'address',
        nameEn: shortName,
        nameBn: lang === 'bn' && /[\u0980-\u09FF]/.test(shortName) ? shortName : null,
        subtitle: formatted,
        lat: loc.lat,
        lng: loc.lng,
        bbox:
          vp?.southwest && vp?.northeast
            ? {
                minLat: vp.southwest.lat,
                minLng: vp.southwest.lng,
                maxLat: vp.northeast.lat,
                maxLng: vp.northeast.lng,
              }
            : null,
      });
    }

    return { results: mapped, quotaExceeded: false };
  } catch (err) {
    const msg = (err as Error).message;
    await recordProviderTelemetry('google_geocoding', false, msg);
    return { results: [], quotaExceeded: false, error: msg };
  }
}

/**
 * Google Places API (New) Autocomplete (places:autocomplete)
 */
export async function autocompletePlacesGoogle(params: {
  input: string;
  lang: 'bn' | 'en';
  sessionToken?: string;
  lat?: number;
  lng?: number;
}) {
  const key = getGoogleMapsKey();
  const q = params.input.trim();
  if (!key || q.length < 2) {
    return { suggestions: [], quotaExceeded: false };
  }

  const latchKey = `gac:${params.lang}:${q.toLowerCase()}`;
  const latched = checkFailedLatch(latchKey);
  if (latched) {
    return { suggestions: [], quotaExceeded: latched.quotaExceeded, error: latched.message };
  }

  try {
    const body: Record<string, unknown> = {
      input: q,
      includedRegionCodes: ['bd'],
      languageCode: params.lang,
      regionCode: 'bd',
      locationBias:
        params.lat !== undefined && params.lng !== undefined
          ? {
              circle: {
                center: { latitude: params.lat, longitude: params.lng },
                radius: 30000,
              },
            }
          : {
              rectangle: {
                low: { latitude: BANGLADESH_BOUNDS.minLat, longitude: BANGLADESH_BOUNDS.minLng },
                high: { latitude: BANGLADESH_BOUNDS.maxLat, longitude: BANGLADESH_BOUNDS.maxLng },
              },
            },
    };
    if (params.sessionToken) body.sessionToken = params.sessionToken;

    const res = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
        'X-Goog-FieldMask':
          'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat,suggestions.placePrediction.types,suggestions.placePrediction.distanceMeters',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(4500),
    });

    const data = (await res.json()) as {
      error?: { status?: string; message?: string };
      suggestions?: Array<{
        placePrediction?: {
          placeId?: string;
          text?: { text?: string };
          structuredFormat?: {
            mainText?: { text?: string };
            secondaryText?: { text?: string };
          };
          types?: string[];
          distanceMeters?: number;
        };
      }>;
    };

    if (!res.ok) {
      const quota = isQuotaErrorStatus(res.status, data.error?.status);
      const msg = data.error?.message || `Places Autocomplete HTTP ${res.status}`;
      await recordProviderTelemetry('google_places_new', false, msg);
      if (quota || res.status === 403 || res.status === 400) {
        setFailedLatch(latchKey, quota, msg);
      }
      return { suggestions: [], quotaExceeded: quota, error: msg };
    }

    await recordProviderTelemetry('google_places_new', true);
    return {
      suggestions: (data.suggestions || [])
        .map((s) => s.placePrediction)
        .filter((p): p is NonNullable<typeof p> => Boolean(p?.placeId))
        .map((p) => ({
          placeId: p.placeId!,
          mainText: p.structuredFormat?.mainText?.text || p.text?.text || '',
          secondaryText: p.structuredFormat?.secondaryText?.text || 'Bangladesh',
          fullText: p.text?.text || '',
          types: p.types || [],
          distanceMeters:
            typeof p.distanceMeters === 'number' && p.distanceMeters > 0 ? p.distanceMeters : null,
        })),
      quotaExceeded: false,
    };
  } catch (err) {
    const msg = (err as Error).message;
    await recordProviderTelemetry('google_places_new', false, msg);
    return { suggestions: [], quotaExceeded: false, error: msg };
  }
}

/**
 * Google Places API (New) Place Details (GET /v1/places/{placeId})
 */
export async function getGooglePlaceDetails(
  placeId: string,
  lang: 'bn' | 'en' = 'en',
  sessionToken?: string
) {
  const key = getGoogleMapsKey();
  if (!key) {
    return { place: null, quotaExceeded: false, error: 'Google Maps key not configured' };
  }

  const cacheKey = `gdetails:${lang}:${placeId}`;
  const cached = getCached<{ place: SearchResultItem }>(cacheKey);
  if (cached) return { ...cached, quotaExceeded: false };

  const latchKey = `gdetails:${placeId}`;
  const latched = checkFailedLatch(latchKey);
  if (latched) return { place: null, quotaExceeded: latched.quotaExceeded, error: latched.message };

  try {
    const url = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`);
    url.searchParams.set('languageCode', lang);
    url.searchParams.set('regionCode', 'bd');
    if (sessionToken) url.searchParams.set('sessionToken', sessionToken);

    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
        'X-Goog-FieldMask':
          'id,displayName,formattedAddress,location,types,primaryTypeDisplayName,googleMapsUri,rating,userRatingCount,nationalPhoneNumber,regularOpeningHours,websiteUri,businessStatus',
      },
      signal: AbortSignal.timeout(5000),
    });

    const data = (await res.json()) as GooglePlaceNode & {
      error?: { status?: string; message?: string };
    };

    if (!res.ok) {
      const quota = isQuotaErrorStatus(res.status, data.error?.status);
      const msg = data.error?.message || `Place Details HTTP ${res.status}`;
      await recordProviderTelemetry('google_places_new', false, msg);
      if (quota || res.status === 403 || res.status === 400) {
        setFailedLatch(latchKey, quota, msg);
      }
      return { place: null, quotaExceeded: quota, error: msg };
    }

    await recordProviderTelemetry('google_places_new', true);
    const mapped = mapGooglePlaceToSearchItem(data, lang);
    if (mapped) {
      setCached(cacheKey, { place: mapped }, 300_000);
    }
    return { place: mapped, quotaExceeded: false };
  } catch (err) {
    const msg = (err as Error).message;
    await recordProviderTelemetry('google_places_new', false, msg);
    return { place: null, quotaExceeded: false, error: msg };
  }
}

export async function searchBangladesh(
  rawQuery: string,
  lang: 'bn' | 'en' = 'en',
  limit = 12
): Promise<{ results: SearchResultItem[]; providersUsed: string[]; quotaExceeded?: boolean }> {
  const query = rawQuery.trim();
  if (!query) return { results: [], providersUsed: [] };

  const cacheKey = `search:${lang}:${query.toLowerCase()}:${limit}`;
  const cached = getCached<{
    results: SearchResultItem[];
    providersUsed: string[];
    quotaExceeded?: boolean;
  }>(cacheKey);
  if (cached) return cached;

  const pattern = `%${query}%`;
  const results: SearchResultItem[] = [];
  const providersUsed: string[] = ['postgresql'];

  // 1. Verified Bangladesh Divisions (8), Districts (64), Upazilas (544), and Database Places
  const [divMatches, distMatches, upzMatches, placeMatches] = await Promise.all([
    db
      .select({
        id: divisions.id,
        code: divisions.code,
        nameEn: divisions.nameEn,
        nameBn: divisions.nameBn,
        centerLat: divisions.centerLat,
        centerLng: divisions.centerLng,
        bboxJson: divisions.bboxJson,
      })
      .from(divisions)
      .where(or(ilike(divisions.nameEn, pattern), ilike(divisions.nameBn, pattern)))
      .limit(3),
    db
      .select({
        id: districts.id,
        code: districts.code,
        nameEn: districts.nameEn,
        nameBn: districts.nameBn,
        centerLat: districts.centerLat,
        centerLng: districts.centerLng,
        bboxJson: districts.bboxJson,
      })
      .from(districts)
      .where(or(ilike(districts.nameEn, pattern), ilike(districts.nameBn, pattern)))
      .limit(4),
    db
      .select({
        id: upazilas.id,
        code: upazilas.code,
        nameEn: upazilas.nameEn,
        nameBn: upazilas.nameBn,
        centerLat: upazilas.centerLat,
        centerLng: upazilas.centerLng,
        bboxJson: upazilas.bboxJson,
      })
      .from(upazilas)
      .where(ilike(upazilas.nameEn, pattern))
      .limit(4),
    db
      .select()
      .from(places)
      .where(
        or(
          ilike(places.nameEn, pattern),
          ilike(places.nameBn, pattern),
          ilike(places.addressEn, pattern),
          ilike(places.categorySlug, pattern)
        )
      )
      .limit(6),
  ]);

  for (const d of divMatches) {
    results.push({
      id: `div-${d.id}`,
      source: 'database',
      type: 'division',
      category: 'division',
      nameEn: `${d.nameEn} Division`,
      nameBn: `${d.nameBn} বিভাগ`,
      subtitle: lang === 'bn' ? 'প্রশাসনিক বিভাগ · বাংলাদেশ' : 'Administrative Division · Bangladesh',
      lat: d.centerLat,
      lng: d.centerLng,
      bbox: d.bboxJson as SearchResultItem['bbox'],
      verified: true,
    });
  }

  for (const d of distMatches) {
    results.push({
      id: `dist-${d.id}`,
      source: 'database',
      type: 'district',
      category: 'district',
      nameEn: `${d.nameEn} District`,
      nameBn: `${d.nameBn} জেলা`,
      subtitle: lang === 'bn' ? 'জেলা · বাংলাদেশ' : 'District · Bangladesh',
      lat: d.centerLat,
      lng: d.centerLng,
      bbox: d.bboxJson as SearchResultItem['bbox'],
      verified: true,
    });
  }

  for (const u of upzMatches) {
    results.push({
      id: `upz-${u.id}`,
      source: 'database',
      type: 'upazila',
      category: 'upazila',
      nameEn: `${u.nameEn} Upazila`,
      nameBn: u.nameBn ? `${u.nameBn} উপজেলা` : null,
      subtitle: lang === 'bn' ? 'উপজেলা · বাংলাদেশ' : 'Upazila · Bangladesh',
      lat: u.centerLat,
      lng: u.centerLng,
      bbox: u.bboxJson as SearchResultItem['bbox'],
      verified: true,
    });
  }

  for (const p of placeMatches) {
    results.push({
      id: `place-${p.id}`,
      source: 'database',
      type: 'place',
      category: p.categorySlug,
      nameEn: p.nameEn,
      nameBn: p.nameBn,
      subtitle: p.addressEn || 'Bangladesh',
      lat: p.lat,
      lng: p.lng,
      osmId: p.osmId,
      phone: p.phone,
      openingHours: p.openingHours,
      website: p.website,
      verified: p.verified,
    });
  }

  // 2. Google Places API (New) Text Search + Google Geocoding API
  let externalFetched = false;
  let quotaExceeded = false;
  const googleKey = getGoogleMapsKey();

  if (googleKey) {
    const latchKey = `gsearch:${lang}:${query.toLowerCase()}`;
    const latched = checkFailedLatch(latchKey);
    if (latched) {
      quotaExceeded = latched.quotaExceeded;
    } else {
      try {
        const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': googleKey,
            'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
            'X-Goog-FieldMask':
              'places.id,places.displayName,places.formattedAddress,places.location,places.types,places.primaryTypeDisplayName,places.googleMapsUri,places.rating,places.userRatingCount,places.businessStatus',
          },
          body: JSON.stringify({
            textQuery: query,
            languageCode: lang,
            regionCode: 'BD',
            pageSize: Math.min(limit, 10),
            locationBias: {
              rectangle: {
                low: { latitude: BANGLADESH_BOUNDS.minLat, longitude: BANGLADESH_BOUNDS.minLng },
                high: { latitude: BANGLADESH_BOUNDS.maxLat, longitude: BANGLADESH_BOUNDS.maxLng },
              },
            },
          }),
          signal: AbortSignal.timeout(5000),
        });

        const data = (await res.json()) as {
          error?: { status?: string; message?: string };
          places?: GooglePlaceNode[];
        };

        if (!res.ok) {
          const isQuota = isQuotaErrorStatus(res.status, data.error?.status);
          const msg = data.error?.message || `Google Places Text Search HTTP ${res.status}`;
          await recordProviderTelemetry('google_places_new', false, msg);
          if (isQuota) quotaExceeded = true;
          if (isQuota || res.status === 403 || res.status === 400) {
            setFailedLatch(latchKey, isQuota, msg);
          }
        } else {
          await recordProviderTelemetry('google_places_new', true);
          providersUsed.push('google_places');
          let addedCount = 0;
          for (const gp of data.places || []) {
            const item = mapGooglePlaceToSearchItem(gp, lang);
            if (!item || !isWithinBangladesh(item.lat, item.lng)) continue;
            results.push(item);
            addedCount++;
          }
          if (addedCount > 0) externalFetched = true;
        }
      } catch (err) {
        await recordProviderTelemetry('google_places_new', false, (err as Error).message);
      }

      if (!externalFetched && !quotaExceeded) {
        const geo = await forwardGeocodeGoogle(query, lang);
        if (geo.quotaExceeded) quotaExceeded = true;
        if (geo.results.length > 0) {
          providersUsed.push('google_geocoding');
          results.push(...geo.results);
        }
      }
    }
  }

  // Deduplicate by proximity (< 80m) + same name & type
  const deduped: SearchResultItem[] = [];
  for (const item of results) {
    const duplicate = deduped.some(
      (existing) =>
        existing.type === item.type &&
        haversineDistanceKm(existing.lat, existing.lng, item.lat, item.lng) < 0.08 &&
        existing.nameEn.toLowerCase() === item.nameEn.toLowerCase()
    );
    if (!duplicate) deduped.push(item);
    if (deduped.length >= limit) break;
  }

  const payload = {
    results: deduped,
    providersUsed,
    ...(quotaExceeded ? { quotaExceeded: true } : {}),
  };
  if (!quotaExceeded) setCached(cacheKey, payload, 300_000);
  return payload;
}

export async function reverseGeocode(
  lat: number,
  lng: number,
  lang: 'bn' | 'en' = 'en'
) {
  const cacheKey = `rev:${lang}:${lat.toFixed(4)}:${lng.toFixed(4)}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) return cached;

  // Find nearest verified place in PostgreSQL
  const nearestDb = await db
    .select({
      id: places.id,
      nameEn: places.nameEn,
      nameBn: places.nameBn,
      categorySlug: places.categorySlug,
      addressEn: places.addressEn,
      lat: places.lat,
      lng: places.lng,
      distMeters: sql<number>`ST_DistanceSphere(ST_MakePoint(${places.lng}, ${places.lat}), ST_MakePoint(${lng}, ${lat}))`,
    })
    .from(places)
    .orderBy(
      sql`ST_DistanceSphere(ST_MakePoint(${places.lng}, ${places.lat}), ST_MakePoint(${lng}, ${lat}))`
    )
    .limit(1);

  const googleKey = getGoogleMapsKey();
  let quotaExceeded = false;

  if (googleKey) {
    const latchKey = `grev:${lang}:${lat.toFixed(4)}:${lng.toFixed(4)}`;
    const latched = checkFailedLatch(latchKey);
    if (latched) {
      quotaExceeded = latched.quotaExceeded;
    } else {
      try {
        const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
        url.searchParams.set('latlng', `${lat},${lng}`);
        url.searchParams.set('language', lang);
        url.searchParams.set('key', googleKey);

        const res = await fetch(url.toString(), { signal: AbortSignal.timeout(4500) });
        const data = (await res.json()) as {
          status?: string;
          error_message?: string;
          results?: Array<{
            place_id?: string;
            formatted_address?: string;
            address_components?: Array<{
              long_name: string;
              short_name: string;
              types: string[];
            }>;
          }>;
        };

        if (!res.ok || isQuotaErrorStatus(res.status, data.status)) {
          const isQuota = isQuotaErrorStatus(res.status, data.status);
          const msg =
            data.error_message || `Google Reverse Geocode HTTP ${res.status} (${data.status})`;
          await recordProviderTelemetry('google_geocoding', false, msg);
          if (isQuota) quotaExceeded = true;
          if (isQuota || res.status === 403 || res.status === 400) {
            setFailedLatch(latchKey, isQuota, msg);
          }
        } else if (data.results && data.results.length > 0) {
          await recordProviderTelemetry('google_geocoding', true);
          const top = data.results[0];
          const comps = top.address_components || [];
          const findComp = (type: string) =>
            comps.find((c) => c.types.includes(type))?.long_name || null;

          const locality =
            findComp('sublocality_level_1') ||
            findComp('sublocality') ||
            findComp('route') ||
            findComp('locality') ||
            findComp('administrative_area_level_2') ||
            top.formatted_address?.split(',')[0] ||
            `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

          const result = {
            lat,
            lng,
            placeId: top.place_id || null,
            nameEn: locality,
            nameBn: lang === 'bn' && /[\u0980-\u09FF]/.test(locality) ? locality : null,
            address: top.formatted_address || 'Bangladesh',
            district: findComp('administrative_area_level_2'),
            division: findComp('administrative_area_level_1'),
            postcode: findComp('postal_code'),
            nearestPlace: nearestDb[0] ?? null,
            source: 'google_geocoding',
            quotaExceeded: false,
          };
          setCached(cacheKey, result, 300_000);
          return result;
        }
      } catch (err) {
        await recordProviderTelemetry('google_geocoding', false, (err as Error).message);
      }
    }
  }

  return {
    lat,
    lng,
    nameEn: nearestDb[0]?.nameEn || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    nameBn: nearestDb[0]?.nameBn || null,
    address: nearestDb[0]?.addressEn || 'Bangladesh',
    nearestPlace: nearestDb[0] ?? null,
    source: 'database',
    ...(quotaExceeded ? { quotaExceeded: true } : {}),
  };
}

const CATEGORY_GOOGLE_TYPES: Record<string, string[]> = {
  all: ['tourist_attraction', 'hospital', 'university', 'restaurant', 'train_station', 'shopping_mall'],
  restaurant: ['restaurant'],
  hospital: ['hospital'],
  pharmacy: ['pharmacy'],
  school: ['school'],
  university: ['university'],
  bank: ['bank'],
  atm: ['atm'],
  hotel: ['lodging'],
  shopping_center: ['shopping_mall'],
  fuel_station: ['gas_station'],
  bus_terminal: ['bus_station'],
  railway_station: ['train_station'],
  airport: ['airport'],
  tourist_attraction: ['tourist_attraction'],
  government_office: ['local_government_office', 'city_hall'],
  landmark: ['tourist_attraction', 'historical_landmark'],
};

export async function getNearbyPlaces(
  lat: number,
  lng: number,
  categorySlug: string,
  radiusKm = 25,
  lang: 'bn' | 'en' = 'en'
): Promise<{ places: SearchResultItem[]; quotaExceeded?: boolean }> {
  const cacheKey = `nearby:${categorySlug}:${lat.toFixed(2)}:${lng.toFixed(2)}:${lang}`;
  const cached = getCached<{ places: SearchResultItem[]; quotaExceeded?: boolean }>(cacheKey);
  if (cached) return cached;

  const results: SearchResultItem[] = [];
  let quotaExceeded = false;

  // 1. Spatial query in PostgreSQL/PostGIS for verified Bangladesh places
  const dbRows = await db
    .select({
      id: places.id,
      osmId: places.osmId,
      nameEn: places.nameEn,
      nameBn: places.nameBn,
      categorySlug: places.categorySlug,
      addressEn: places.addressEn,
      lat: places.lat,
      lng: places.lng,
      phone: places.phone,
      openingHours: places.openingHours,
      website: places.website,
      verified: places.verified,
      distKm: sql<number>`ST_DistanceSphere(ST_MakePoint(${places.lng}, ${places.lat}), ST_MakePoint(${lng}, ${lat})) / 1000.0`,
    })
    .from(places)
    .where(categorySlug === 'all' ? sql`true` : eq(places.categorySlug, categorySlug))
    .orderBy(
      sql`ST_DistanceSphere(ST_MakePoint(${places.lng}, ${places.lat}), ST_MakePoint(${lng}, ${lat}))`
    )
    .limit(12);

  for (const row of dbRows) {
    if (row.distKm <= radiusKm * 4 || dbRows.length <= 6) {
      results.push({
        id: `place-${row.id}`,
        source: 'database',
        type: 'place',
        category: row.categorySlug,
        nameEn: row.nameEn,
        nameBn: row.nameBn,
        subtitle: `${row.distKm.toFixed(1)} km · ${row.addressEn || 'Bangladesh'}`,
        lat: row.lat,
        lng: row.lng,
        osmId: row.osmId,
        phone: row.phone,
        openingHours: row.openingHours,
        website: row.website,
        verified: row.verified,
      });
    }
  }

  // 2. Google Places API (New) Nearby Search
  const googleKey = getGoogleMapsKey();
  const includedTypes = CATEGORY_GOOGLE_TYPES[categorySlug];

  if (googleKey && includedTypes) {
    const latchKey = `gnearby:${categorySlug}:${lat.toFixed(2)}:${lng.toFixed(2)}:${lang}`;
    const latched = checkFailedLatch(latchKey);
    if (latched) {
      quotaExceeded = latched.quotaExceeded;
    } else {
      try {
        const res = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': googleKey,
            'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
            'X-Goog-FieldMask':
              'places.id,places.displayName,places.formattedAddress,places.location,places.types,places.primaryTypeDisplayName,places.googleMapsUri,places.rating,places.userRatingCount,places.businessStatus',
          },
          body: JSON.stringify({
            includedTypes,
            maxResultCount: 12,
            rankPreference: categorySlug === 'all' ? 'POPULARITY' : 'DISTANCE',
            languageCode: lang,
            regionCode: 'BD',
            locationRestriction: {
              circle: {
                center: { latitude: lat, longitude: lng },
                radius: Math.min(Math.max(radiusKm * 1000, 1000), 50_000),
              },
            },
          }),
          signal: AbortSignal.timeout(4500),
        });

        const data = (await res.json()) as {
          error?: { status?: string; message?: string };
          places?: GooglePlaceNode[];
        };

        if (!res.ok) {
          const isQuota = isQuotaErrorStatus(res.status, data.error?.status);
          const msg = data.error?.message || `Google Places Nearby HTTP ${res.status}`;
          await recordProviderTelemetry('google_places_new', false, msg);
          if (isQuota) quotaExceeded = true;
          if (isQuota || res.status === 403 || res.status === 400) {
            setFailedLatch(latchKey, isQuota, msg);
          }
        } else {
          await recordProviderTelemetry('google_places_new', true);
          for (const gp of data.places || []) {
            const item = mapGooglePlaceToSearchItem(gp, lang, { lat, lng });
            if (!item || !isWithinBangladesh(item.lat, item.lng)) continue;
            const duplicate = results.some(
              (r) => haversineDistanceKm(r.lat, r.lng, item.lat, item.lng) < 0.08
            );
            if (!duplicate) {
              results.push({
                ...item,
                category: categorySlug === 'all' ? item.category : categorySlug,
              });
            }
          }
        }
      } catch (err) {
        await recordProviderTelemetry('google_places_new', false, (err as Error).message);
      }
    }
  }

  const payload = { places: results, ...(quotaExceeded ? { quotaExceeded: true } : {}) };
  if (!quotaExceeded) setCached(cacheKey, payload, 180_000);
  return payload;
}

export async function calculateRoute(params: {
  waypoints: Array<{ lat: number; lng: number }>;
  mode: 'driving' | 'walking' | 'cycling';
  alternatives?: boolean;
  lang?: 'bn' | 'en';
}): Promise<{
  provider: string;
  mode: 'driving' | 'walking' | 'cycling';
  routes: RouteAlternative[];
  quotaExceeded?: boolean;
  warningEn?: string;
  warningBn?: string;
  unavailableReasonEn?: string;
  unavailableReasonBn?: string;
}> {
  const { waypoints, mode, alternatives = true, lang = 'en' } = params;
  if (waypoints.length < 2) {
    throw new Error('At least two waypoints (origin and destination) are required');
  }

  const googleModeMap: Record<'driving' | 'walking' | 'cycling', 'DRIVE' | 'WALK' | 'BICYCLE'> = {
    driving: 'DRIVE',
    walking: 'WALK',
    cycling: 'BICYCLE',
  };

  const betaWarning =
    mode === 'walking' || mode === 'cycling'
      ? {
          warningEn:
            'Walking and bicycling routes are in beta and might sometimes lack dedicated sidewalks or bike lanes.',
          warningBn:
            'হাঁটা ও সাইকেল রুট বর্তমানে বেটা পর্যায়ে রয়েছে; কিছু স্থানে আলাদা ফুটপাত বা সাইকেল লেন নাও থাকতে পারে।',
        }
      : {};

  const googleKey = getGoogleMapsKey();
  if (!googleKey) {
    throw new Error('Google Maps Platform API key is not configured.');
  }

  const wpKey = waypoints.map((w) => `${w.lat.toFixed(5)},${w.lng.toFixed(5)}`).join('->');
  const latchKey = `groute:${wpKey}:${mode}:${lang}`;
  const latched = checkFailedLatch(latchKey);

  if (latched) {
    return {
      provider: 'Google Routes API',
      mode,
      routes: [],
      quotaExceeded: latched.quotaExceeded,
      ...(!latched.quotaExceeded
        ? {
            unavailableReasonEn: latched.message,
            unavailableReasonBn: 'রুট পরিষেবা সাময়িকভাবে অনুপলব্ধ।',
          }
        : {}),
    };
  }

  const travelMode = googleModeMap[mode];
  const intermediates = waypoints.slice(1, -1).map((w) => ({
    location: {
      latLng: { latitude: w.lat, longitude: w.lng },
    },
  }));

  const body: Record<string, unknown> = {
    origin: {
      location: {
        latLng: { latitude: waypoints[0].lat, longitude: waypoints[0].lng },
      },
    },
    destination: {
      location: {
        latLng: {
          latitude: waypoints[waypoints.length - 1].lat,
          longitude: waypoints[waypoints.length - 1].lng,
        },
      },
    },
    travelMode,
    computeAlternativeRoutes: alternatives && intermediates.length === 0,
    languageCode: lang === 'bn' ? 'bn' : 'en-US',
    units: 'METRIC',
  };

  if (intermediates.length > 0) {
    body.intermediates = intermediates;
  }
  // routingPreference is ONLY supported for DRIVE / TWO_WHEELER (not WALK or BICYCLE)
  if (travelMode === 'DRIVE') {
    body.routingPreference = 'TRAFFIC_AWARE';
  }

  try {
    const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': googleKey,
        'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
        'X-Goog-FieldMask':
          'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.description,routes.routeLabels,routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters,routes.legs.steps.staticDuration,routes.legs.steps.startLocation,routes.legs.steps.endLocation',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });

    const data = (await res.json()) as {
      error?: { status?: string; message?: string };
      routes?: Array<{
        distanceMeters?: number;
        duration?: string;
        description?: string;
        polyline?: { encodedPolyline?: string };
        legs?: Array<{
          steps?: Array<{
            distanceMeters?: number;
            staticDuration?: string;
            startLocation?: { latLng?: { latitude: number; longitude: number } };
            navigationInstruction?: {
              maneuver?: string;
              instructions?: string;
            };
          }>;
        }>;
      }>;
    };

    if (!res.ok) {
      const isQuota = isQuotaErrorStatus(res.status, data.error?.status);
      const msg = data.error?.message || `Google Routes HTTP ${res.status}`;
      await recordProviderTelemetry('google_routes', false, msg);
      if (isQuota || res.status === 403 || res.status === 400) {
        setFailedLatch(latchKey, isQuota, msg);
      }
      return {
        provider: 'Google Routes API',
        mode,
        routes: [],
        quotaExceeded: isQuota,
        unavailableReasonEn: msg,
        unavailableReasonBn: 'Google Routes API থেকে এই রুটটি পাওয়া যায়নি।',
      };
    }

    await recordProviderTelemetry('google_routes', true);

    if (!data.routes || data.routes.length === 0) {
      return {
        provider: 'Google Routes API',
        mode,
        routes: [],
        ...betaWarning,
        unavailableReasonEn: `Google Routes API does not currently support ${mode} routing between these points in Bangladesh.`,
        unavailableReasonBn: `বাংলাদেশের এই স্থানে Google Routes API-তে ${
          mode === 'cycling' ? 'সাইকেল' : mode === 'walking' ? 'হাঁটা' : 'গাড়ি'
        } রুট বর্তমানে উপলব্ধ নয়।`,
      };
    }

    const mappedRoutes: RouteAlternative[] = data.routes.map((r, idx) => {
      const coordinates = r.polyline?.encodedPolyline
        ? decodeEncodedPolyline(r.polyline.encodedPolyline)
        : waypoints.map((w): [number, number] => [w.lng, w.lat]);

      const steps: RouteStep[] = [];
      for (const leg of r.legs || []) {
        for (const st of leg.steps || []) {
          const text = st.navigationInstruction?.instructions || 'Continue';
          const start = st.startLocation?.latLng;
          steps.push({
            instructionEn: text,
            instructionBn: text,
            roadName: '',
            distanceMeters: Math.round(st.distanceMeters || 0),
            durationSeconds: parseGoogleDurationSeconds(st.staticDuration),
            maneuverType: st.navigationInstruction?.maneuver || 'STRAIGHT',
            location: start
              ? [start.longitude, start.latitude]
              : [waypoints[0].lng, waypoints[0].lat],
          });
        }
      }

      return {
        id: `groute-${idx}`,
        summary:
          r.description ||
          `${((r.distanceMeters || 0) / 1000).toFixed(1)} km · Google Routes`,
        distanceMeters: Math.round(r.distanceMeters || 0),
        durationSeconds: parseGoogleDurationSeconds(r.duration),
        geometry: {
          type: 'LineString',
          coordinates,
        },
        steps,
      };
    });

    return {
      provider: 'Google Routes API',
      mode,
      routes: mappedRoutes,
      ...betaWarning,
    };
  } catch (err) {
    const msg = (err as Error).message;
    await recordProviderTelemetry('google_routes', false, msg);
    throw new Error(msg || 'Google Routes API unavailable');
  }
}

export async function getLiveTrafficIncidents(_bbox: {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}) {
  if (getGoogleMapsKey()) {
    return {
      available: true,
      provider: 'Google Maps TrafficLayer',
      incidents: [],
    };
  }

  return {
    available: false,
    provider: null,
    reasonEn: 'Google Maps Platform API key is not configured.',
    reasonBn: 'Google Maps Platform API কী কনফিগার করা নেই।',
    incidents: [],
  };
}
