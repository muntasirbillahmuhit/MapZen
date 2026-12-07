import fs from 'node:fs';
import path from 'node:path';
import { eq, notInArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  districts,
  divisions,
  offlineRegions,
  placeCategories,
  places,
  providerConfigurations,
  roads,
  upazilas,
  users,
} from '../db/schema.ts';
import {
  DISTRICT_METADATA,
  DIVISION_METADATA,
  NATIONAL_HIGHWAYS,
  PLACE_CATEGORIES,
} from './bangladesh-metadata.ts';
import { computeGeometryStats, pointInGeometry } from './geo-utils.ts';

interface GeoFeature {
  type: 'Feature';
  properties: Record<string, string>;
  geometry: {
    type: string;
    coordinates: unknown;
  };
}

interface GeoCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

function readJson<T>(relPath: string): T {
  const fullPath = path.resolve(process.cwd(), relPath);
  return JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as T;
}

export async function seedBangladeshDatabase() {
  console.log('Seeding MapZen PostgreSQL database...');

  // 1. Place categories
  for (const cat of PLACE_CATEGORIES) {
    await db
      .insert(placeCategories)
      .values(cat)
      .onConflictDoUpdate({
        target: placeCategories.slug,
        set: {
          nameEn: cat.nameEn,
          nameBn: cat.nameBn,
          icon: cat.icon,
          color: cat.color,
        },
      });
  }
  const catRows = await db.select().from(placeCategories);
  const catMap = new Map(catRows.map((c) => [c.slug, c.id]));

  // 2. Divisions (8 verified divisions from geoBoundaries ADM1)
  const divGj = readJson<GeoCollection>('data/bangladesh/divisions/bd-divisions.geojson');
  const divisionByCode = new Map<string, { id: number; bbox: ReturnType<typeof computeGeometryStats>['bbox']; geometry: GeoFeature['geometry'] }>();

  for (const feat of divGj.features) {
    const shapeName = feat.properties.shapeName;
    const meta = DIVISION_METADATA.find(
      (m) => m.shapeMatch.toLowerCase() === shapeName.toLowerCase() || m.nameEn.toLowerCase() === shapeName.toLowerCase()
    );
    if (!meta) {
      throw new Error(`Unmatched division in GeoJSON: ${shapeName}`);
    }
    const stats = computeGeometryStats(feat.geometry);
    const [row] = await db
      .insert(divisions)
      .values({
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
      })
      .onConflictDoUpdate({
        target: divisions.code,
        set: {
          nameEn: meta.nameEn,
          nameBn: meta.nameBn,
          headquartersEn: meta.headquartersEn,
          headquartersBn: meta.headquartersBn,
          centerLat: stats.centerLat,
          centerLng: stats.centerLng,
          areaSqKm: stats.approxAreaSqKm,
          bboxJson: stats.bbox,
          geojson: feat.geometry,
        },
      })
      .returning();

    divisionByCode.set(meta.code, {
      id: row.id,
      bbox: stats.bbox,
      geometry: feat.geometry,
    });
  }
  console.log(`Seeded ${divisionByCode.size} divisions.`);

  // 3. Districts (64 verified districts from geoBoundaries ADM2 / BBS)
  const distGj = readJson<GeoCollection>('data/bangladesh/districts/bd-districts.geojson');
  const districtList: Array<{ id: number; divisionId: number; nameEn: string; bbox: ReturnType<typeof computeGeometryStats>['bbox']; geometry: GeoFeature['geometry'] }> = [];

  for (const feat of distGj.features) {
    const shapeName = feat.properties.shapeName;
    const meta = DISTRICT_METADATA.find(
      (m) => m.shapeMatch.toLowerCase() === shapeName.toLowerCase()
    );
    if (!meta) {
      throw new Error(`Unmatched district in GeoJSON: ${shapeName}`);
    }
    const divInfo = divisionByCode.get(meta.divisionCode);
    if (!divInfo) {
      throw new Error(`Missing division for district: ${shapeName}`);
    }
    const stats = computeGeometryStats(feat.geometry);
    const code = feat.properties.shapeID || `BGD-DIST-${meta.nameEn.toUpperCase().replace(/[^A-Z]/g, '')}`;
    const [row] = await db
      .insert(districts)
      .values({
        divisionId: divInfo.id,
        code,
        nameEn: meta.nameEn,
        nameBn: meta.nameBn,
        centerLat: stats.centerLat,
        centerLng: stats.centerLng,
        areaSqKm: stats.approxAreaSqKm,
        bboxJson: stats.bbox,
        geojson: feat.geometry,
      })
      .onConflictDoUpdate({
        target: districts.code,
        set: {
          divisionId: divInfo.id,
          nameEn: meta.nameEn,
          nameBn: meta.nameBn,
          centerLat: stats.centerLat,
          centerLng: stats.centerLng,
          areaSqKm: stats.approxAreaSqKm,
          bboxJson: stats.bbox,
          geojson: feat.geometry,
        },
      })
      .returning();

    districtList.push({
      id: row.id,
      divisionId: divInfo.id,
      nameEn: meta.nameEn,
      bbox: stats.bbox,
      geometry: feat.geometry,
    });
  }
  console.log(`Seeded ${districtList.length} districts.`);

  // 4. Upazilas (544 verified subdistricts from geoBoundaries ADM3 / BBS)
  const upzGj = readJson<GeoCollection>('data/bangladesh/upazilas/bd-upazilas.geojson');
  let upzCount = 0;
  for (const feat of upzGj.features) {
    const shapeName = feat.properties.shapeName;
    const code = feat.properties.shapeID || `BGD-UPZ-${upzCount}`;
    const stats = computeGeometryStats(feat.geometry);
    let matchedDistrictId: number | null = null;
    let matchedDivisionId: number | null = null;

    for (const d of districtList) {
      if (
        stats.centerLng >= d.bbox.minLng &&
        stats.centerLng <= d.bbox.maxLng &&
        stats.centerLat >= d.bbox.minLat &&
        stats.centerLat <= d.bbox.maxLat &&
        pointInGeometry(stats.centerLng, stats.centerLat, d.geometry)
      ) {
        matchedDistrictId = d.id;
        matchedDivisionId = d.divisionId;
        break;
      }
    }

    if (!matchedDivisionId) {
      for (const div of divisionByCode.values()) {
        if (pointInGeometry(stats.centerLng, stats.centerLat, div.geometry)) {
          matchedDivisionId = div.id;
          break;
        }
      }
    }

    await db
      .insert(upazilas)
      .values({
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
      })
      .onConflictDoUpdate({
        target: upazilas.code,
        set: {
          divisionId: matchedDivisionId,
          districtId: matchedDistrictId,
          nameEn: shapeName,
          centerLat: stats.centerLat,
          centerLng: stats.centerLng,
          bboxJson: stats.bbox,
          geojson: feat.geometry,
        },
      });
    upzCount++;
  }
  console.log(`Seeded ${upzCount} upazilas.`);

  // 5. Verified OSM places
  const rawPlaces = readJson<
    Array<{
      osmId: string;
      categorySlug: string;
      nameEn: string;
      nameBn?: string;
      addressEn?: string;
      lat: number;
      lng: number;
    }>
  >('data/bangladesh/places.json');

  for (const p of rawPlaces) {
    let matchedDistrictId: number | null = null;
    let matchedDivisionId: number | null = null;
    for (const d of districtList) {
      if (
        p.lng >= d.bbox.minLng &&
        p.lng <= d.bbox.maxLng &&
        p.lat >= d.bbox.minLat &&
        p.lat <= d.bbox.maxLat &&
        pointInGeometry(p.lng, p.lat, d.geometry)
      ) {
        matchedDistrictId = d.id;
        matchedDivisionId = d.divisionId;
        break;
      }
    }
    await db
      .insert(places)
      .values({
        osmId: p.osmId,
        categoryId: catMap.get(p.categorySlug) ?? null,
        divisionId: matchedDivisionId,
        districtId: matchedDistrictId,
        categorySlug: p.categorySlug,
        nameEn: p.nameEn,
        nameBn: p.nameBn ?? null,
        addressEn: p.addressEn ?? 'Bangladesh',
        lat: p.lat,
        lng: p.lng,
        verified: true,
        source: 'openstreetmap',
      })
      .onConflictDoUpdate({
        target: places.osmId,
        set: {
          categoryId: catMap.get(p.categorySlug) ?? null,
          divisionId: matchedDivisionId,
          districtId: matchedDistrictId,
          categorySlug: p.categorySlug,
          nameEn: p.nameEn,
          nameBn: p.nameBn ?? null,
          addressEn: p.addressEn ?? 'Bangladesh',
          lat: p.lat,
          lng: p.lng,
        },
      });
  }
  console.log(`Seeded ${rawPlaces.length} verified OpenStreetMap places.`);

  // 6. National Highways
  for (const hw of NATIONAL_HIGHWAYS) {
    await db
      .insert(roads)
      .values({
        osmId: `BD-HW-${hw.code}`,
        code: hw.code,
        nameEn: hw.nameEn,
        nameBn: hw.nameBn,
        highwayClass: hw.highwayClass,
        surface: hw.surface,
        lengthKm: hw.lengthKm,
      })
      .onConflictDoUpdate({
        target: roads.osmId,
        set: {
          nameEn: hw.nameEn,
          nameBn: hw.nameBn,
          lengthKm: hw.lengthKm,
        },
      });
  }

  // 7. Offline Regions (Dhaka Metro + all 8 Divisions)
  const regionConfigs = [
    {
      slug: 'dhaka-metro',
      nameEn: 'Dhaka Metropolitan Area',
      nameBn: 'ঢাকা মহানগর এলাকা',
      divisionCode: 'BD-C',
      bboxJson: { minLng: 90.28, minLat: 23.66, maxLng: 90.52, maxLat: 23.92 },
      minZoom: 9,
      maxZoom: 14,
      estimatedMb: 18.4,
      tileCount: 412,
    },
    ...DIVISION_METADATA.map((d) => {
      const divInfo = divisionByCode.get(d.code)!;
      return {
        slug: `division-${d.nameEn.toLowerCase()}`,
        nameEn: `${d.nameEn} Division`,
        nameBn: `${d.nameBn} বিভাগ`,
        divisionCode: d.code,
        bboxJson: divInfo.bbox,
        minZoom: 7,
        maxZoom: 12,
        estimatedMb: 28.5,
        tileCount: 640,
      };
    }),
  ];

  for (const reg of regionConfigs) {
    await db
      .insert(offlineRegions)
      .values(reg)
      .onConflictDoUpdate({
        target: offlineRegions.slug,
        set: {
          nameEn: reg.nameEn,
          nameBn: reg.nameBn,
          bboxJson: reg.bboxJson,
          estimatedMb: reg.estimatedMb,
          tileCount: reg.tileCount,
        },
      });
  }

  // 8. Provider configurations (Google Maps Platform Only)
  const providers = [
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
    },
  ];

  const activeKeys = providers.map((p) => p.providerKey);
  await db
    .delete(providerConfigurations)
    .where(notInArray(providerConfigurations.providerKey, activeKeys));

  for (const prov of providers) {
    await db
      .insert(providerConfigurations)
      .values(prov)
      .onConflictDoUpdate({
        target: providerConfigurations.providerKey,
        set: {
          displayName: prov.displayName,
          enabled: prov.enabled,
          isPrimary: prov.isPrimary,
          priority: prov.priority,
          endpointUrl: prov.endpointUrl,
          envKeyName: prov.envKeyName,
          attribution: prov.attribution,
        },
      });
  }

  // 6. MapZen Owner Account Configuration
  const ownerEmail = 'muntasirmuhit00@gmail.com';
  const existingOwner = await db.select().from(users).where(eq(users.email, ownerEmail)).limit(1);
  if (existingOwner.length === 0) {
    await db.insert(users).values({
      uid: 'owner-muntasirmuhit00',
      email: ownerEmail,
      displayName: 'MapZen Owner',
      role: 'super_admin',
      preferredLanguage: 'bn',
    });
    console.log(`Pre-provisioned MapZen owner ${ownerEmail} with role SUPER_ADMIN.`);
  } else if (existingOwner[0].role !== 'super_admin') {
    await db.update(users).set({ role: 'super_admin', updatedAt: new Date() }).where(eq(users.id, existingOwner[0].id));
    console.log(`Updated MapZen owner ${ownerEmail} to SUPER_ADMIN.`);
  }

  console.log('MapZen database seed complete.');
}

// Run when executed directly via tsx
if (import.meta.url === `file://${process.argv[1]}`) {
  seedBangladeshDatabase()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed error:', err);
      process.exit(1);
    });
}
