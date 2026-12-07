import type { RouteAlternative, RouteStep, SearchResultItem } from '../types/map.ts';
import { GMP_SOLUTION_ID, getGoogleMapsApiKey } from './config.ts';
import { dataStore } from './data-store.ts';
import {
  BANGLADESH_BOUNDS,
  BANGLADESH_CENTER,
  haversineDistanceKm,
  isWithinBangladesh,
} from './geo-utils.ts';

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const memCache = new Map<string, CacheEntry<unknown>>();
const failedRequestLatch = new Map<
  string,
  { expiresAt: number; quotaExceeded: boolean; message: string }
>();

const MAX_CACHE_ENTRIES = 600;

function getCached<T>(key: string): T | null {
  const hit = memCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    memCache.delete(key);
    return null;
  }
  return hit.data as T;
}

function setCached<T>(key: string, data: T, ttlMs: number) {
  if (memCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = memCache.keys().next().value;
    if (firstKey) memCache.delete(firstKey);
  }
  memCache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

function checkFailedLatch(key: string): { quotaExceeded: boolean; message: string } | null {
  const hit = failedRequestLatch.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    failedRequestLatch.delete(key);
    return null;
  }
  return { quotaExceeded: hit.quotaExceeded, message: hit.message };
}

function setFailedLatch(key: string, quotaExceeded: boolean, message: string, ttlMs = 60_000) {
  if (failedRequestLatch.size > 400) {
    const firstKey = failedRequestLatch.keys().next().value;
    if (firstKey) failedRequestLatch.delete(firstKey);
  }
  failedRequestLatch.set(key, {
    quotaExceeded,
    message: sanitizeErrorMessage(message),
    expiresAt: Date.now() + ttlMs,
  });
}

function sanitizeErrorMessage(msg: string): string {
  return msg.replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]').slice(0, 260);
}

function isQuotaErrorStatus(httpStatus: number, apiStatus?: string): boolean {
  return (
    httpStatus === 429 ||
    apiStatus === 'RESOURCE_EXHAUSTED' ||
    apiStatus === 'OVER_QUERY_LIMIT' ||
    apiStatus === 'OVER_DAILY_LIMIT'
  );
}

function decodeEncodedPolyline(encoded: string): [number, number][] {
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

export function getPublicMapConfig() {
  const googleKey = getGoogleMapsApiKey();
  const googleEnabled = Boolean(googleKey) && dataStore.isProviderEnabled('google_maps_js');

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
  editorialSummary?: { text?: string };
  photos?: Array<{ name?: string; widthPx?: number; heightPx?: number }>;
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
  const photoUrls = Array.isArray(p.photos)
    ? p.photos
        .map((ph) => ph?.name)
        .filter((name): name is string => Boolean(name && /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(name)))
        .slice(0, 6)
        .map((name) => `/api/v1/places/photo?name=${encodeURIComponent(name)}&maxWidthPx=900`)
    : null;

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
    editorialSummary: p.editorialSummary?.text || null,
    photos: photoUrls && photoUrls.length > 0 ? photoUrls : null,
    regularOpeningHoursText: p.regularOpeningHours?.weekdayDescriptions || null,
    openingHours: p.regularOpeningHours?.weekdayDescriptions?.[0] || null,
    openNow:
      typeof p.regularOpeningHours?.openNow === 'boolean'
        ? p.regularOpeningHours.openNow
        : null,
  };
}

export async function forwardGeocodeGoogle(
  address: string,
  lang: 'bn' | 'en' = 'en'
): Promise<{ results: SearchResultItem[]; quotaExceeded: boolean; error?: string }> {
  const key = getGoogleMapsApiKey();
  if (!key || !dataStore.isProviderEnabled('google_geocoding')) {
    return { results: [], quotaExceeded: false, error: 'Google Geocoding API is disabled or unconfigured' };
  }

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
      const msg = sanitizeErrorMessage(
        data.error_message || `Google Geocoding HTTP ${res.status} (${data.status || 'ERROR'})`
      );
      dataStore.recordProviderUsage('google_geocoding', false, msg);
      if (quota || res.status === 403 || res.status === 400) {
        setFailedLatch(latchKey, quota, msg);
      }
      return { results: [], quotaExceeded: quota, error: msg };
    }

    if (data.status === 'REQUEST_DENIED' || data.status === 'INVALID_REQUEST') {
      const msg = sanitizeErrorMessage(data.error_message || `Google Geocoding ${data.status}`);
      dataStore.recordProviderUsage('google_geocoding', false, msg);
      setFailedLatch(latchKey, false, msg);
      return { results: [], quotaExceeded: false, error: msg };
    }

    dataStore.recordProviderUsage('google_geocoding', true);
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
    const msg = sanitizeErrorMessage((err as Error).message);
    dataStore.recordProviderUsage('google_geocoding', false, msg);
    return { results: [], quotaExceeded: false, error: msg };
  }
}

export async function searchBangladesh(
  rawQuery: string,
  lang: 'bn' | 'en' = 'en',
  limit = 12
): Promise<{ results: SearchResultItem[]; providersUsed: string[]; quotaExceeded?: boolean }> {
  dataStore.ensureInitialized();
  const query = rawQuery.trim();
  if (!query) return { results: [], providersUsed: [] };

  const cacheKey = `search:${lang}:${limit}:${query.toLowerCase()}`;
  const cached = getCached<{
    results: SearchResultItem[];
    providersUsed: string[];
    quotaExceeded?: boolean;
  }>(cacheKey);
  if (cached) return cached;

  const qLower = query.toLowerCase();
  const results: SearchResultItem[] = [];
  const providersUsed: string[] = ['bangladesh_catalog'];

  for (const d of dataStore.divisions) {
    if (d.nameEn.toLowerCase().includes(qLower) || d.nameBn.includes(query)) {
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
        bbox: d.bboxJson,
        verified: true,
      });
      if (results.length >= 4) break;
    }
  }

  let distCount = 0;
  for (const d of dataStore.districts) {
    if (d.nameEn.toLowerCase().includes(qLower) || d.nameBn.includes(query)) {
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
        bbox: d.bboxJson,
        verified: true,
      });
      distCount++;
      if (distCount >= 4) break;
    }
  }

  let upzCount = 0;
  for (const u of dataStore.upazilas) {
    if (u.nameEn.toLowerCase().includes(qLower) || (u.nameBn && u.nameBn.includes(query))) {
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
        bbox: u.bboxJson,
        verified: true,
      });
      upzCount++;
      if (upzCount >= 4) break;
    }
  }

  let placeCount = 0;
  for (const p of dataStore.getPlaces()) {
    if (
      p.nameEn.toLowerCase().includes(qLower) ||
      (p.nameBn && p.nameBn.includes(query)) ||
      p.addressEn.toLowerCase().includes(qLower) ||
      p.categorySlug.toLowerCase().includes(qLower)
    ) {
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
      placeCount++;
      if (placeCount >= 6) break;
    }
  }

  let externalFetched = false;
  let quotaExceeded = false;
  const googleKey = getGoogleMapsApiKey();
  if (googleKey && dataStore.isProviderEnabled('google_places_new')) {
    const latchKey = `gsearch:${lang}:${qLower}`;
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
              'places.id,places.displayName,places.formattedAddress,places.location,places.types,places.primaryTypeDisplayName,places.googleMapsUri,places.rating,places.userRatingCount,places.businessStatus,places.photos',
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
          const msg = sanitizeErrorMessage(
            data.error?.message || `Google Places Text Search HTTP ${res.status}`
          );
          dataStore.recordProviderUsage('google_places_new', false, msg);
          if (isQuota) quotaExceeded = true;
          if (isQuota || res.status === 403 || res.status === 400) {
            setFailedLatch(latchKey, isQuota, msg);
          }
        } else {
          dataStore.recordProviderUsage('google_places_new', true);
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
        dataStore.recordProviderUsage(
          'google_places_new',
          false,
          sanitizeErrorMessage((err as Error).message)
        );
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

export async function reverseGeocode(lat: number, lng: number, lang: 'bn' | 'en' = 'en') {
  const cacheKey = `rev:${lang}:${lat.toFixed(4)}:${lng.toFixed(4)}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) return cached;

  const nearest = dataStore.findNearestPlaces(lat, lng, 'all', 1);
  const nearestDb = nearest.map((p) => ({
    id: p.id,
    nameEn: p.nameEn,
    nameBn: p.nameBn,
    categorySlug: p.categorySlug,
    addressEn: p.addressEn,
    lat: p.lat,
    lng: p.lng,
    distMeters: p.distKm * 1000,
  }));

  const googleKey = getGoogleMapsApiKey();
  let quotaExceeded = false;
  if (googleKey && dataStore.isProviderEnabled('google_geocoding')) {
    const latchKey = `grev:${lang}:${lat.toFixed(4)}:${lng.toFixed(4)}`;
    const latched = checkFailedLatch(latchKey);
    if (latched) {
      quotaExceeded = latched.quotaExceeded;
    } else {
      try {
        const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
        url.searchParams.set('latlng', `${lat},${lng}`);
        url.searchParams.set('language', lang);
        url.searchParams.set('key', keyOrThrow(googleKey));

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
          const msg = sanitizeErrorMessage(
            data.error_message || `Google Reverse Geocode HTTP ${res.status} (${data.status || 'ERROR'})`
          );
          dataStore.recordProviderUsage('google_geocoding', false, msg);
          if (isQuota) quotaExceeded = true;
          if (isQuota || res.status === 403 || res.status === 400) {
            setFailedLatch(latchKey, isQuota, msg);
          }
        } else if (data.results && data.results.length > 0) {
          dataStore.recordProviderUsage('google_geocoding', true);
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
        dataStore.recordProviderUsage(
          'google_geocoding',
          false,
          sanitizeErrorMessage((err as Error).message)
        );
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

function keyOrThrow(k: string): string {
  return k;
}

export async function autocompletePlacesGoogle(params: {
  input: string;
  lang: 'bn' | 'en';
  sessionToken?: string;
  lat?: number;
  lng?: number;
}) {
  const key = getGoogleMapsApiKey();
  const q = params.input.trim();
  if (!key || q.length < 2 || !dataStore.isProviderEnabled('google_places_new')) {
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
      const msg = sanitizeErrorMessage(
        data.error?.message || `Places Autocomplete HTTP ${res.status}`
      );
      dataStore.recordProviderUsage('google_places_new', false, msg);
      if (quota || res.status === 403 || res.status === 400) {
        setFailedLatch(latchKey, quota, msg);
      }
      return { suggestions: [], quotaExceeded: quota, error: msg };
    }

    dataStore.recordProviderUsage('google_places_new', true);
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
    const msg = sanitizeErrorMessage((err as Error).message);
    dataStore.recordProviderUsage('google_places_new', false, msg);
    return { suggestions: [], quotaExceeded: false, error: msg };
  }
}

export async function getGooglePlaceDetails(
  placeId: string,
  lang: 'bn' | 'en' = 'en',
  sessionToken?: string
) {
  const key = getGoogleMapsApiKey();
  if (!key || !dataStore.isProviderEnabled('google_places_new')) {
    return { place: null, quotaExceeded: false, error: 'Google Places API disabled or unconfigured' };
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
          'id,displayName,formattedAddress,location,types,primaryTypeDisplayName,googleMapsUri,rating,userRatingCount,businessStatus,nationalPhoneNumber,websiteUri,regularOpeningHours,editorialSummary,photos',
      },
      signal: AbortSignal.timeout(5000),
    });

    const data = (await res.json()) as GooglePlaceNode & {
      error?: { status?: string; message?: string };
    };

    if (!res.ok) {
      const quota = isQuotaErrorStatus(res.status, data.error?.status);
      const msg = sanitizeErrorMessage(
        data.error?.message || `Google Place Details HTTP ${res.status}`
      );
      dataStore.recordProviderUsage('google_places_new', false, msg);
      if (quota || res.status === 403 || res.status === 400) {
        setFailedLatch(latchKey, quota, msg);
      }
      return { place: null, quotaExceeded: quota, error: msg };
    }

    dataStore.recordProviderUsage('google_places_new', true);
    const mapped = mapGooglePlaceToSearchItem(data, lang);
    if (!mapped) return { place: null, quotaExceeded: false };
    setCached(cacheKey, { place: mapped }, 300_000);
    return { place: mapped, quotaExceeded: false };
  } catch (err) {
    const msg = sanitizeErrorMessage((err as Error).message);
    dataStore.recordProviderUsage('google_places_new', false, msg);
    return { place: null, quotaExceeded: false, error: msg };
  }
}

export async function fetchGooglePlacePhoto(
  photoName: string,
  maxWidthPx = 900
): Promise<{ buffer: Buffer; contentType: string } | null> {
  if (!/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(photoName)) {
    return null;
  }
  const key = getGoogleMapsApiKey();
  if (!key || !dataStore.isProviderEnabled('google_places_new')) {
    return null;
  }

  const cacheKey = `gphoto:${photoName}:${maxWidthPx}`;
  const cached = getCached<{ buffer: Buffer; contentType: string }>(cacheKey);
  if (cached) return cached;

  const url = new URL(`https://places.googleapis.com/v1/${photoName}/media`);
  url.searchParams.set('maxWidthPx', String(maxWidthPx));

  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      'X-Goog-Api-Key': key,
      'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(6000),
  });

  if (!res.ok) {
    return null;
  }

  const contentType = res.headers.get('content-type') || 'image/jpeg';
  if (!contentType.startsWith('image/')) {
    return null;
  }
  const arr = await res.arrayBuffer();
  const payload = { buffer: Buffer.from(arr), contentType };
  setCached(cacheKey, payload, 600_000);
  return payload;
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

  const dbRows = dataStore.findNearestPlaces(lat, lng, categorySlug, 12);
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

  const googleKey = getGoogleMapsApiKey();
  const includedTypes = CATEGORY_GOOGLE_TYPES[categorySlug];
  if (googleKey && includedTypes && dataStore.isProviderEnabled('google_places_new')) {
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
              'places.id,places.displayName,places.formattedAddress,places.location,places.types,places.primaryTypeDisplayName,places.googleMapsUri,places.rating,places.userRatingCount,places.businessStatus,places.photos',
          },
          body: JSON.stringify({
            includedTypes,
            maxResultCount: 15,
            languageCode: lang,
            regionCode: 'BD',
            locationRestriction: {
              circle: {
                center: { latitude: lat, longitude: lng },
                radius: Math.min(Math.max(radiusKm * 1000, 1000), 50000),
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
          const msg = sanitizeErrorMessage(
            data.error?.message || `Google Nearby Search HTTP ${res.status}`
          );
          dataStore.recordProviderUsage('google_places_new', false, msg);
          if (isQuota) quotaExceeded = true;
          if (isQuota || res.status === 403 || res.status === 400) {
            setFailedLatch(latchKey, isQuota, msg);
          }
        } else {
          dataStore.recordProviderUsage('google_places_new', true);
          for (const gp of data.places || []) {
            const item = mapGooglePlaceToSearchItem(gp, lang, { lat, lng });
            if (!item || !isWithinBangladesh(item.lat, item.lng)) continue;
            const duplicate = results.some(
              (existing) =>
                haversineDistanceKm(existing.lat, existing.lng, item.lat, item.lng) < 0.08 &&
                existing.nameEn.toLowerCase() === item.nameEn.toLowerCase()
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
        dataStore.recordProviderUsage(
          'google_places_new',
          false,
          sanitizeErrorMessage((err as Error).message)
        );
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

  const googleKey = getGoogleMapsApiKey();
  if (!googleKey || !dataStore.isProviderEnabled('google_routes')) {
    throw new Error('Google Routes API is disabled or unconfigured.');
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

  // routingPreference is ONLY supported for DRIVE / TWO_WHEELER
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
      const msg = sanitizeErrorMessage(data.error?.message || `Google Routes HTTP ${res.status}`);
      dataStore.recordProviderUsage('google_routes', false, msg);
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

    dataStore.recordProviderUsage('google_routes', true);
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
    const msg = sanitizeErrorMessage((err as Error).message);
    dataStore.recordProviderUsage('google_routes', false, msg);
    throw new Error(msg || 'Google Routes API unavailable');
  }
}

export function getLiveTrafficIncidents() {
  if (getGoogleMapsApiKey() && dataStore.isProviderEnabled('google_maps_js')) {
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
