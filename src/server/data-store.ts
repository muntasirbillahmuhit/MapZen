import fs from 'node:fs';
import path from 'node:path';
import {
  DISTRICT_METADATA,
  DIVISION_METADATA,
  NATIONAL_HIGHWAYS,
  PLACE_CATEGORIES,
} from './bangladesh-metadata.ts';
import {
  computeGeometryStats,
  haversineDistanceKm,
  pointInGeometry,
  type GeoBBox,
  type GeoGeometry,
} from './geo-utils.ts';
import { logger } from './logger.ts';

export interface DivisionRecord {
  id: number;
  code: string;
  nameEn: string;
  nameBn: string;
  headquartersEn: string;
  headquartersBn: string;
  centerLat: number;
  centerLng: number;
  areaSqKm: number;
  bboxJson: GeoBBox;
  geojson: GeoGeometry;
}

export interface DistrictRecord {
  id: number;
  divisionId: number;
  code: string;
  nameEn: string;
  nameBn: string;
  centerLat: number;
  centerLng: number;
  areaSqKm: number;
  bboxJson: GeoBBox;
  geojson: GeoGeometry;
}

export interface UpazilaRecord {
  id: number;
  divisionId: number | null;
  districtId: number | null;
  code: string;
  nameEn: string;
  nameBn: string | null;
  type: string;
  centerLat: number;
  centerLng: number;
  bboxJson: GeoBBox;
  geojson: GeoGeometry;
}

export interface CategoryRecord {
  id: number;
  slug: string;
  nameEn: string;
  nameBn: string;
  icon: string;
  color: string;
}

export interface HighwayRecord {
  id: number;
  osmId: string;
  code: string;
  nameEn: string;
  nameBn: string;
  highwayClass: string;
  surface: string;
  lengthKm: number;
}

export interface PlaceRecord {
  id: number;
  osmId: string | null;
  divisionId: number | null;
  districtId: number | null;
  categorySlug: string;
  nameEn: string;
  nameBn: string | null;
  addressEn: string;
  lat: number;
  lng: number;
  phone: string | null;
  openingHours: string | null;
  website: string | null;
  verified: boolean;
  source: string;
  createdAt: string;
}

export interface OfflineRegionRecord {
  id: number;
  slug: string;
  nameEn: string;
  nameBn: string;
  divisionCode: string;
  bboxJson: GeoBBox;
  minZoom: number;
  maxZoom: number;
  estimatedMb: number;
  tileCount: number;
  packageVersion: string;
}

export interface ProviderConfigRecord {
  providerKey: string;
  category: string;
  displayName: string;
  enabled: boolean;
  isPrimary: boolean;
  priority: number;
  endpointUrl: string;
  envKeyName: string | null;
  attribution: string;
  rateLimitPerMin: number;
  usageCount: number;
  errorCount: number;
  lastError: string | null;
  lastCheckedAt: string | null;
  updatedAt: string;
}

export interface AppUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  role: 'user' | 'moderator' | 'admin' | 'super_admin';
  preferredLanguage: 'bn' | 'en';
  createdAt: string;
  updatedAt: string;
}

export interface SavedLocationRecord {
  id: number;
  userUid: string;
  listName: string;
  title: string;
  nameBn: string | null;
  category: string;
  address: string | null;
  lat: number;
  lng: number;
  notes: string | null;
  createdAt: string;
}

export interface SearchHistoryRecord {
  id: number;
  userUid: string;
  query: string;
  language: string;
  lat: number | null;
  lng: number | null;
  resultCount: number;
  createdAt: string;
}

export interface ContributionRecord {
  id: number;
  userUid: string;
  type: string;
  titleEn: string;
  titleBn: string | null;
  category: string;
  description: string;
  address: string | null;
  lat: number;
  lng: number;
  status: 'pending' | 'approved' | 'rejected';
  moderatorNote: string | null;
  reviewedByUid: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface ReviewRecord {
  id: number;
  placeKey: string;
  placeName: string;
  userUid: string;
  userName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface ReportRecord {
  id: number;
  userUid: string;
  targetType: string;
  targetId: string;
  reason: string;
  details: string | null;
  lat: number | null;
  lng: number | null;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface AuditLogRecord {
  id: number;
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  detailsJson: Record<string, unknown> | null;
  createdAt: string;
}

interface PersistedState {
  nextId: number;
  placesAdded: PlaceRecord[];
  deletedPlaceIds: number[];
  users: AppUserRecord[];
  savedLocations: SavedLocationRecord[];
  searchHistory: SearchHistoryRecord[];
  contributions: ContributionRecord[];
  reviews: ReviewRecord[];
  reports: ReportRecord[];
  auditLogs: AuditLogRecord[];
  providers: ProviderConfigRecord[];
}

interface RawGeoFeature {
  type: 'Feature';
  properties: Record<string, string>;
  geometry: GeoGeometry;
}

interface RawGeoCollection {
  type: 'FeatureCollection';
  features: RawGeoFeature[];
}

interface RawPlaceEntry {
  osmId: string;
  categorySlug: string;
  nameEn: string;
  nameBn?: string;
  addressEn?: string;
  lat: number;
  lng: number;
  phone?: string;
  openingHours?: string;
  website?: string;
}

function readJsonFile<T>(relPath: string): T {
  const fullPath = path.resolve(process.cwd(), relPath);
  return JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as T;
}

function defaultProviders(): ProviderConfigRecord[] {
  const now = new Date().toISOString();
  return [
    {
      providerKey: 'google_maps_js',
      category: 'tiles',
      displayName: 'Google Maps JavaScript API (Map, Satellite, Terrain & Traffic)',
      enabled: true,
      isPrimary: true,
      priority: 0,
      endpointUrl: 'https://maps.googleapis.com/maps/api/js',
      envKeyName: 'VITE_GOOGLE_MAPS_API_KEY',
      attribution: 'Map data © Google',
      rateLimitPerMin: 120,
      usageCount: 0,
      errorCount: 0,
      lastError: null,
      lastCheckedAt: null,
      updatedAt: now,
    },
    {
      providerKey: 'google_places_new',
      category: 'geocoding',
      displayName: 'Google Places API (New) — Search, Nearby, Autocomplete & Details',
      enabled: true,
      isPrimary: true,
      priority: 0,
      endpointUrl: 'https://places.googleapis.com/v1/places',
      envKeyName: 'VITE_GOOGLE_MAPS_API_KEY',
      attribution: 'Places data © Google',
      rateLimitPerMin: 90,
      usageCount: 0,
      errorCount: 0,
      lastError: null,
      lastCheckedAt: null,
      updatedAt: now,
    },
    {
      providerKey: 'google_geocoding',
      category: 'geocoding',
      displayName: 'Google Geocoding API (Forward & Reverse)',
      enabled: true,
      isPrimary: true,
      priority: 0,
      endpointUrl: 'https://maps.googleapis.com/maps/api/geocode/json',
      envKeyName: 'VITE_GOOGLE_MAPS_API_KEY',
      attribution: 'Geocoding © Google',
      rateLimitPerMin: 90,
      usageCount: 0,
      errorCount: 0,
      lastError: null,
      lastCheckedAt: null,
      updatedAt: now,
    },
    {
      providerKey: 'google_routes',
      category: 'routing',
      displayName: 'Google Routes API (v2:computeRoutes)',
      enabled: true,
      isPrimary: true,
      priority: 0,
      endpointUrl: 'https://routes.googleapis.com/directions/v2:computeRoutes',
      envKeyName: 'VITE_GOOGLE_MAPS_API_KEY',
      attribution: 'Routing © Google Maps Platform',
      rateLimitPerMin: 90,
      usageCount: 0,
      errorCount: 0,
      lastError: null,
      lastCheckedAt: null,
      updatedAt: now,
    },
  ];
}

class MapZenDataStore {
  private initialized = false;
  private persistPath = path.resolve(process.cwd(), '.data', 'mapzen-store.json');

  divisions: DivisionRecord[] = [];
  districts: DistrictRecord[] = [];
  upazilas: UpazilaRecord[] = [];
  categories: CategoryRecord[] = [];
  highways: HighwayRecord[] = [];
  offlineRegions: OfflineRegionRecord[] = [];

  private basePlaces: PlaceRecord[] = [];
  private divisionsGeoJsonCache: { type: 'FeatureCollection'; features: unknown[] } | null = null;
  private districtsGeoJsonCache: { type: 'FeatureCollection'; features: unknown[] } | null = null;

  private state: PersistedState = {
    nextId: 1000,
    placesAdded: [],
    deletedPlaceIds: [],
    users: [],
    savedLocations: [],
    searchHistory: [],
    contributions: [],
    reviews: [],
    reports: [],
    auditLogs: [],
    providers: defaultProviders(),
  };

  ensureInitialized() {
    if (this.initialized) return;

    // 1. Categories
    this.categories = PLACE_CATEGORIES.map((c, idx) => ({
      id: idx + 1,
      ...c,
    }));

    // 2. Divisions (8 verified divisions from geoBoundaries ADM1)
    const divGj = readJsonFile<RawGeoCollection>('data/bangladesh/divisions/bd-divisions.geojson');
    const divisionByCode = new Map<string, DivisionRecord>();
    const rawDivisions: DivisionRecord[] = [];

    divGj.features.forEach((feat, idx) => {
      const shapeName = feat.properties.shapeName || '';
      const meta = DIVISION_METADATA.find(
        (m) =>
          m.shapeMatch.toLowerCase() === shapeName.toLowerCase() ||
          m.nameEn.toLowerCase() === shapeName.toLowerCase()
      );
      if (!meta) return;
      const stats = computeGeometryStats(feat.geometry);
      const record: DivisionRecord = {
        id: idx + 1,
        code: meta.code,
        nameEn: meta.nameEn,
        nameBn: meta.nameBn,
        headquartersEn: meta.headquartersEn,
        headquartersBn: meta.headquartersBn,
        centerLat: stats.centerLat,
        centerLng: stats.centerLng,
        areaSqKm: stats.approxAreaSqKm,
        bboxJson: stats.bbox,
        geojson: feat.geometry,
      };
      rawDivisions.push(record);
      divisionByCode.set(meta.code, record);
    });
    this.divisions = rawDivisions.sort((a, b) => a.nameEn.localeCompare(b.nameEn));

    // 3. Districts (64 verified districts from geoBoundaries ADM2)
    const distGj = readJsonFile<RawGeoCollection>('data/bangladesh/districts/bd-districts.geojson');
    const rawDistricts: DistrictRecord[] = [];

    distGj.features.forEach((feat, idx) => {
      const shapeName = feat.properties.shapeName || '';
      const meta = DISTRICT_METADATA.find(
        (m) => m.shapeMatch.toLowerCase() === shapeName.toLowerCase()
      );
      if (!meta) return;
      const divInfo = divisionByCode.get(meta.divisionCode);
      if (!divInfo) return;
      const stats = computeGeometryStats(feat.geometry);
      const code =
        feat.properties.shapeID || `BGD-DIST-${meta.nameEn.toUpperCase().replace(/[^A-Z]/g, '')}`;
      rawDistricts.push({
        id: idx + 1,
        divisionId: divInfo.id,
        code,
        nameEn: meta.nameEn,
        nameBn: meta.nameBn,
        centerLat: stats.centerLat,
        centerLng: stats.centerLng,
        areaSqKm: stats.approxAreaSqKm,
        bboxJson: stats.bbox,
        geojson: feat.geometry,
      });
    });
    this.districts = rawDistricts.sort((a, b) => a.nameEn.localeCompare(b.nameEn));

    // 4. Upazilas (544 verified subdistricts from geoBoundaries ADM3)
    const upzGj = readJsonFile<RawGeoCollection>('data/bangladesh/upazilas/bd-upazilas.geojson');
    const rawUpazilas: UpazilaRecord[] = [];

    upzGj.features.forEach((feat, idx) => {
      const shapeName = feat.properties.shapeName || `Upazila ${idx + 1}`;
      const code = feat.properties.shapeID || `BGD-UPZ-${idx + 1}`;
      const stats = computeGeometryStats(feat.geometry);
      let matchedDistrictId: number | null = null;
      let matchedDivisionId: number | null = null;

      for (const d of this.districts) {
        if (
          stats.centerLng >= d.bboxJson.minLng &&
          stats.centerLng <= d.bboxJson.maxLng &&
          stats.centerLat >= d.bboxJson.minLat &&
          stats.centerLat <= d.bboxJson.maxLat &&
          pointInGeometry(stats.centerLng, stats.centerLat, d.geojson)
        ) {
          matchedDistrictId = d.id;
          matchedDivisionId = d.divisionId;
          break;
        }
      }

      if (!matchedDivisionId) {
        for (const div of this.divisions) {
          if (pointInGeometry(stats.centerLng, stats.centerLat, div.geojson)) {
            matchedDivisionId = div.id;
            break;
          }
        }
      }

      rawUpazilas.push({
        id: idx + 1,
        divisionId: matchedDivisionId,
        districtId: matchedDistrictId,
        code,
        nameEn: shapeName,
        nameBn: null,
        type: shapeName.toLowerCase().includes('city') ? 'city_corporation' : 'upazila',
        centerLat: stats.centerLat,
        centerLng: stats.centerLng,
        bboxJson: stats.bbox,
        geojson: feat.geometry,
      });
    });
    this.upazilas = rawUpazilas.sort((a, b) => a.nameEn.localeCompare(b.nameEn));

    // 5. Verified Bangladesh Places (50 records)
    const rawPlaces = readJsonFile<RawPlaceEntry[]>('data/bangladesh/places.json');
    const nowIso = new Date().toISOString();
    this.basePlaces = rawPlaces.map((p, idx) => {
      let matchedDistrictId: number | null = null;
      let matchedDivisionId: number | null = null;
      for (const d of this.districts) {
        if (
          p.lng >= d.bboxJson.minLng &&
          p.lng <= d.bboxJson.maxLng &&
          p.lat >= d.bboxJson.minLat &&
          p.lat <= d.bboxJson.maxLat &&
          pointInGeometry(p.lng, p.lat, d.geojson)
        ) {
          matchedDistrictId = d.id;
          matchedDivisionId = d.divisionId;
          break;
        }
      }
      return {
        id: idx + 1,
        osmId: p.osmId,
        divisionId: matchedDivisionId,
        districtId: matchedDistrictId,
        categorySlug: p.categorySlug,
        nameEn: p.nameEn,
        nameBn: p.nameBn ?? null,
        addressEn: p.addressEn ?? 'Bangladesh',
        lat: p.lat,
        lng: p.lng,
        phone: p.phone ?? null,
        openingHours: p.openingHours ?? null,
        website: p.website ?? null,
        verified: true,
        source: 'verified_bangladesh',
        createdAt: nowIso,
      };
    });

    // 6. National Highways
    this.highways = NATIONAL_HIGHWAYS.map((hw, idx) => ({
      id: idx + 1,
      osmId: `BD-HW-${hw.code}`,
      ...hw,
    }));

    // 7. Offline Regions (Dhaka Metro + all 8 Divisions)
    this.offlineRegions = [
      {
        id: 1,
        slug: 'dhaka-metro',
        nameEn: 'Dhaka Metropolitan Area',
        nameBn: 'ঢাকা মহানগর এলাকা',
        divisionCode: 'BD-C',
        bboxJson: { minLng: 90.28, minLat: 23.66, maxLng: 90.52, maxLat: 23.92 },
        minZoom: 9,
        maxZoom: 14,
        estimatedMb: 18.4,
        tileCount: 412,
        packageVersion: '2026.1',
      },
      ...DIVISION_METADATA.map((d, idx) => {
        const divInfo = divisionByCode.get(d.code);
        return {
          id: idx + 2,
          slug: `division-${d.nameEn.toLowerCase()}`,
          nameEn: `${d.nameEn} Division`,
          nameBn: `${d.nameBn} বিভাগ`,
          divisionCode: d.code,
          bboxJson: divInfo?.bboxJson ?? {
            minLng: 87.95,
            minLat: 20.45,
            maxLng: 92.75,
            maxLat: 26.75,
          },
          minZoom: 7,
          maxZoom: 12,
          estimatedMb: 28.5,
          tileCount: 640,
          packageVersion: '2026.1',
        };
      }),
    ];

    // Prebuild Division & District GeoJSON FeatureCollections
    this.divisionsGeoJsonCache = {
      type: 'FeatureCollection',
      features: this.divisions.map((d) => ({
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
    };

    this.districtsGeoJsonCache = {
      type: 'FeatureCollection',
      features: this.districts.map((d) => ({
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
    };

    this.loadPersistedState();
    this.initialized = true;
    logger.info('MapZen geographic engine initialized', {
      divisions: this.divisions.length,
      districts: this.districts.length,
      upazilas: this.upazilas.length,
      places: this.getPlaces().length,
    });
  }

  private loadPersistedState() {
    try {
      if (!fs.existsSync(this.persistPath)) return;
      const raw = JSON.parse(fs.readFileSync(this.persistPath, 'utf-8')) as Partial<PersistedState>;
      if (typeof raw.nextId === 'number' && raw.nextId >= 1000) {
        this.state.nextId = raw.nextId;
      }
      if (Array.isArray(raw.placesAdded)) this.state.placesAdded = raw.placesAdded;
      if (Array.isArray(raw.deletedPlaceIds)) this.state.deletedPlaceIds = raw.deletedPlaceIds;
      if (Array.isArray(raw.users)) this.state.users = raw.users;
      if (Array.isArray(raw.savedLocations)) this.state.savedLocations = raw.savedLocations;
      if (Array.isArray(raw.searchHistory)) this.state.searchHistory = raw.searchHistory;
      if (Array.isArray(raw.contributions)) this.state.contributions = raw.contributions;
      if (Array.isArray(raw.reviews)) this.state.reviews = raw.reviews;
      if (Array.isArray(raw.reports)) this.state.reports = raw.reports;
      if (Array.isArray(raw.auditLogs)) this.state.auditLogs = raw.auditLogs;
      if (Array.isArray(raw.providers) && raw.providers.length > 0) {
        const defaultMap = new Map(defaultProviders().map((p) => [p.providerKey, p]));
        for (const savedProv of raw.providers) {
          const base = defaultMap.get(savedProv.providerKey);
          if (base) {
            defaultMap.set(savedProv.providerKey, {
              ...base,
              enabled: typeof savedProv.enabled === 'boolean' ? savedProv.enabled : base.enabled,
              isPrimary: typeof savedProv.isPrimary === 'boolean' ? savedProv.isPrimary : base.isPrimary,
              usageCount: typeof savedProv.usageCount === 'number' ? savedProv.usageCount : 0,
              errorCount: typeof savedProv.errorCount === 'number' ? savedProv.errorCount : 0,
              lastError: typeof savedProv.lastError === 'string' ? savedProv.lastError : null,
              lastCheckedAt: savedProv.lastCheckedAt ?? null,
              updatedAt: savedProv.updatedAt ?? base.updatedAt,
            });
          }
        }
        this.state.providers = Array.from(defaultMap.values());
      }
    } catch (err) {
      logger.warn('Could not load local store file; starting fresh', {
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private persist() {
    try {
      const dir = path.dirname(this.persistPath);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${this.persistPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state), 'utf-8');
      fs.renameSync(tmp, this.persistPath);
    } catch (err) {
      logger.warn('Failed to persist local state', {
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private allocateId(): number {
    this.ensureInitialized();
    this.state.nextId += 1;
    return this.state.nextId;
  }

  // ---- Static GeoJSON & Lists ----
  getDivisionsGeoJson() {
    this.ensureInitialized();
    return this.divisionsGeoJsonCache!;
  }

  getDistrictsGeoJson() {
    this.ensureInitialized();
    return this.districtsGeoJsonCache!;
  }

  getUpazilasGeoJson(districtId: number | null) {
    this.ensureInitialized();
    const filtered = districtId
      ? this.upazilas.filter((u) => u.districtId === districtId)
      : this.upazilas;
    return {
      type: 'FeatureCollection' as const,
      features: filtered.map((u) => ({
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
    };
  }

  // ---- Places ----
  getPlaces(): PlaceRecord[] {
    this.ensureInitialized();
    const deleted = new Set(this.state.deletedPlaceIds);
    return [
      ...this.state.placesAdded.filter((p) => !deleted.has(p.id)),
      ...this.basePlaces.filter((p) => !deleted.has(p.id)),
    ];
  }

  addPlace(input: {
    nameEn: string;
    nameBn: string | null;
    categorySlug: string;
    addressEn: string;
    lat: number;
    lng: number;
    phone?: string | null;
    openingHours?: string | null;
    source: string;
  }): PlaceRecord {
    this.ensureInitialized();
    let matchedDistrictId: number | null = null;
    let matchedDivisionId: number | null = null;
    for (const d of this.districts) {
      if (
        input.lng >= d.bboxJson.minLng &&
        input.lng <= d.bboxJson.maxLng &&
        input.lat >= d.bboxJson.minLat &&
        input.lat <= d.bboxJson.maxLat &&
        pointInGeometry(input.lng, input.lat, d.geojson)
      ) {
        matchedDistrictId = d.id;
        matchedDivisionId = d.divisionId;
        break;
      }
    }
    const created: PlaceRecord = {
      id: this.allocateId(),
      osmId: null,
      divisionId: matchedDivisionId,
      districtId: matchedDistrictId,
      categorySlug: input.categorySlug,
      nameEn: input.nameEn,
      nameBn: input.nameBn,
      addressEn: input.addressEn || 'Bangladesh',
      lat: input.lat,
      lng: input.lng,
      phone: input.phone ?? null,
      openingHours: input.openingHours ?? null,
      website: null,
      verified: true,
      source: input.source,
      createdAt: new Date().toISOString(),
    };
    this.state.placesAdded.unshift(created);
    if (this.state.placesAdded.length > 2000) {
      this.state.placesAdded = this.state.placesAdded.slice(0, 2000);
    }
    this.persist();
    return created;
  }

  deletePlace(id: number): boolean {
    this.ensureInitialized();
    const exists = this.getPlaces().some((p) => p.id === id);
    if (!exists) return false;
    this.state.placesAdded = this.state.placesAdded.filter((p) => p.id !== id);
    if (!this.state.deletedPlaceIds.includes(id)) {
      this.state.deletedPlaceIds.push(id);
    }
    this.persist();
    return true;
  }

  findNearestPlaces(lat: number, lng: number, categorySlug: string, limit = 12) {
    return this.getPlaces()
      .filter((p) => categorySlug === 'all' || p.categorySlug === categorySlug)
      .map((p) => ({
        ...p,
        distKm: haversineDistanceKm(lat, lng, p.lat, p.lng),
      }))
      .sort((a, b) => a.distKm - b.distKm)
      .slice(0, limit);
  }

  // ---- Users ----
  getUsers(): AppUserRecord[] {
    this.ensureInitialized();
    return [...this.state.users].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  findUserByUidOrEmail(uid: string, email: string): AppUserRecord | undefined {
    this.ensureInitialized();
    const lowerEmail = email.toLowerCase();
    return this.state.users.find(
      (u) => u.uid === uid || (lowerEmail !== '' && u.email.toLowerCase() === lowerEmail)
    );
  }

  upsertUser(record: Omit<AppUserRecord, 'id' | 'createdAt' | 'updatedAt'>): AppUserRecord {
    this.ensureInitialized();
    const existing = this.findUserByUidOrEmail(record.uid, record.email);
    const now = new Date().toISOString();
    if (existing) {
      existing.uid = record.uid;
      existing.email = record.email || existing.email;
      existing.displayName = record.displayName ?? existing.displayName;
      existing.photoUrl = record.photoUrl ?? existing.photoUrl;
      existing.role = record.role;
      existing.preferredLanguage = record.preferredLanguage;
      existing.updatedAt = now;
      this.persist();
      return existing;
    }
    const created: AppUserRecord = {
      id: this.allocateId(),
      ...record,
      createdAt: now,
      updatedAt: now,
    };
    this.state.users.push(created);
    this.persist();
    return created;
  }

  updateUserProfile(
    uid: string,
    patch: { preferredLanguage?: 'bn' | 'en'; displayName?: string | null }
  ): AppUserRecord | null {
    this.ensureInitialized();
    const user = this.state.users.find((u) => u.uid === uid);
    if (!user) return null;
    if (patch.preferredLanguage) user.preferredLanguage = patch.preferredLanguage;
    if (patch.displayName !== undefined) user.displayName = patch.displayName;
    user.updatedAt = new Date().toISOString();
    this.persist();
    return user;
  }

  updateUserRole(uid: string, role: AppUserRecord['role']): AppUserRecord | null {
    this.ensureInitialized();
    const user = this.state.users.find((u) => u.uid === uid);
    if (!user) return null;
    user.role = role;
    user.updatedAt = new Date().toISOString();
    this.persist();
    return user;
  }

  deleteUserData(uid: string) {
    this.ensureInitialized();
    this.state.users = this.state.users.filter((u) => u.uid !== uid);
    this.state.savedLocations = this.state.savedLocations.filter((s) => s.userUid !== uid);
    this.state.searchHistory = this.state.searchHistory.filter((h) => h.userUid !== uid);
    this.persist();
  }

  // ---- Saved Locations ----
  getSavedLocations(userUid: string): SavedLocationRecord[] {
    this.ensureInitialized();
    return this.state.savedLocations
      .filter((s) => s.userUid === userUid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  addSavedLocation(input: Omit<SavedLocationRecord, 'id' | 'createdAt'>): SavedLocationRecord {
    this.ensureInitialized();
    const created: SavedLocationRecord = {
      id: this.allocateId(),
      ...input,
      createdAt: new Date().toISOString(),
    };
    this.state.savedLocations.unshift(created);
    if (this.state.savedLocations.length > 5000) {
      this.state.savedLocations = this.state.savedLocations.slice(0, 5000);
    }
    this.persist();
    return created;
  }

  deleteSavedLocation(id: number, userUid: string): boolean {
    this.ensureInitialized();
    const before = this.state.savedLocations.length;
    this.state.savedLocations = this.state.savedLocations.filter(
      (s) => !(s.id === id && s.userUid === userUid)
    );
    const changed = this.state.savedLocations.length !== before;
    if (changed) this.persist();
    return changed;
  }

  // ---- Search History ----
  getSearchHistory(userUid: string, limit = 20): SearchHistoryRecord[] {
    this.ensureInitialized();
    return this.state.searchHistory
      .filter((h) => h.userUid === userUid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  addSearchHistory(input: Omit<SearchHistoryRecord, 'id' | 'createdAt'>): SearchHistoryRecord {
    this.ensureInitialized();
    const created: SearchHistoryRecord = {
      id: this.allocateId(),
      ...input,
      createdAt: new Date().toISOString(),
    };
    this.state.searchHistory.unshift(created);
    if (this.state.searchHistory.length > 3000) {
      this.state.searchHistory = this.state.searchHistory.slice(0, 3000);
    }
    this.persist();
    return created;
  }

  clearSearchHistory(userUid: string) {
    this.ensureInitialized();
    this.state.searchHistory = this.state.searchHistory.filter((h) => h.userUid !== userUid);
    this.persist();
  }

  // ---- Reviews ----
  getReviews(placeKey?: string, limit = 30): ReviewRecord[] {
    this.ensureInitialized();
    const list = placeKey
      ? this.state.reviews.filter((r) => r.placeKey === placeKey)
      : this.state.reviews;
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }

  addReview(input: Omit<ReviewRecord, 'id' | 'createdAt'>): ReviewRecord {
    this.ensureInitialized();
    const created: ReviewRecord = {
      id: this.allocateId(),
      ...input,
      createdAt: new Date().toISOString(),
    };
    this.state.reviews.unshift(created);
    if (this.state.reviews.length > 5000) {
      this.state.reviews = this.state.reviews.slice(0, 5000);
    }
    this.persist();
    return created;
  }

  // ---- Contributions ----
  getUserContributions(userUid: string, limit = 50): ContributionRecord[] {
    this.ensureInitialized();
    return this.state.contributions
      .filter((c) => c.userUid === userUid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  getAllContributions(limit = 100): ContributionRecord[] {
    this.ensureInitialized();
    return [...this.state.contributions]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  addContribution(
    input: Omit<ContributionRecord, 'id' | 'status' | 'moderatorNote' | 'reviewedByUid' | 'reviewedAt' | 'createdAt'>
  ): ContributionRecord {
    this.ensureInitialized();
    const created: ContributionRecord = {
      id: this.allocateId(),
      ...input,
      status: 'pending',
      moderatorNote: null,
      reviewedByUid: null,
      reviewedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.state.contributions.unshift(created);
    if (this.state.contributions.length > 3000) {
      this.state.contributions = this.state.contributions.slice(0, 3000);
    }
    this.persist();
    return created;
  }

  moderateContribution(
    id: number,
    status: 'approved' | 'rejected',
    moderatorNote: string | null,
    reviewerUid: string
  ): ContributionRecord | null {
    this.ensureInitialized();
    const target = this.state.contributions.find((c) => c.id === id);
    if (!target) return null;
    target.status = status;
    target.moderatorNote = moderatorNote;
    target.reviewedByUid = reviewerUid;
    target.reviewedAt = new Date().toISOString();

    if (status === 'approved' && target.type === 'new_place') {
      this.addPlace({
        nameEn: target.titleEn,
        nameBn: target.titleBn,
        categorySlug: target.category,
        addressEn: target.address || 'Bangladesh',
        lat: target.lat,
        lng: target.lng,
        source: 'community_verified',
      });
    } else {
      this.persist();
    }
    return target;
  }

  // ---- Reports ----
  getAllReports(limit = 100): ReportRecord[] {
    this.ensureInitialized();
    return [...this.state.reports]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  addReport(input: Omit<ReportRecord, 'id' | 'status' | 'createdAt'>): ReportRecord {
    this.ensureInitialized();
    const created: ReportRecord = {
      id: this.allocateId(),
      ...input,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    this.state.reports.unshift(created);
    if (this.state.reports.length > 3000) {
      this.state.reports = this.state.reports.slice(0, 3000);
    }
    this.persist();
    return created;
  }

  updateReportStatus(id: number, status: ReportRecord['status']): ReportRecord | null {
    this.ensureInitialized();
    const target = this.state.reports.find((r) => r.id === id);
    if (!target) return null;
    target.status = status;
    this.persist();
    return target;
  }

  // ---- Providers & Audit Logs ----
  getProviders(): ProviderConfigRecord[] {
    this.ensureInitialized();
    return [...this.state.providers].sort((a, b) =>
      a.category === b.category ? a.priority - b.priority : a.category.localeCompare(b.category)
    );
  }

  isProviderEnabled(providerKey: string): boolean {
    this.ensureInitialized();
    return this.state.providers.find((p) => p.providerKey === providerKey)?.enabled ?? true;
  }

  updateProvider(
    providerKey: string,
    patch: { enabled?: boolean; isPrimary?: boolean }
  ): ProviderConfigRecord | null {
    this.ensureInitialized();
    const target = this.state.providers.find((p) => p.providerKey === providerKey);
    if (!target) return null;
    if (patch.enabled !== undefined) target.enabled = patch.enabled;
    if (patch.isPrimary !== undefined) target.isPrimary = patch.isPrimary;
    target.updatedAt = new Date().toISOString();
    this.persist();
    return target;
  }

  recordProviderUsage(providerKey: string, ok: boolean, errorMessage?: string) {
    this.ensureInitialized();
    const target = this.state.providers.find((p) => p.providerKey === providerKey);
    if (!target) return;
    target.usageCount += 1;
    target.lastCheckedAt = new Date().toISOString();
    target.updatedAt = target.lastCheckedAt;
    if (!ok) {
      target.errorCount += 1;
      target.lastError = (errorMessage || 'Provider request failed')
        .replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]')
        .slice(0, 300);
    }
  }

  getAuditLogs(limit = 50): AuditLogRecord[] {
    this.ensureInitialized();
    return [...this.state.auditLogs]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  addAuditLog(
    actorUid: string,
    action: string,
    targetType: string,
    targetId: string,
    detailsJson: Record<string, unknown> | null = null
  ) {
    this.ensureInitialized();
    this.state.auditLogs.unshift({
      id: this.allocateId(),
      actorUid,
      action,
      targetType,
      targetId,
      detailsJson,
      createdAt: new Date().toISOString(),
    });
    if (this.state.auditLogs.length > 2000) {
      this.state.auditLogs = this.state.auditLogs.slice(0, 2000);
    }
    this.persist();
  }
}

export const dataStore = new MapZenDataStore();
