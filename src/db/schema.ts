import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  photoUrl: text('photo_url'),
  role: text('role').notNull().default('user'), // 'user' | 'moderator' | 'admin' | 'super_admin'
  preferredLanguage: text('preferred_language').notNull().default('bn'), // 'bn' | 'en'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const divisions = pgTable('divisions', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn').notNull(),
  headquartersEn: text('headquarters_en').notNull(),
  headquartersBn: text('headquarters_bn').notNull(),
  centerLat: doublePrecision('center_lat').notNull(),
  centerLng: doublePrecision('center_lng').notNull(),
  areaSqKm: doublePrecision('area_sq_km'),
  bboxJson: jsonb('bbox_json'),
  geojson: jsonb('geojson'),
});

export const districts = pgTable(
  'districts',
  {
    id: serial('id').primaryKey(),
    divisionId: integer('division_id')
      .references(() => divisions.id, { onDelete: 'cascade' })
      .notNull(),
    code: text('code').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameBn: text('name_bn').notNull(),
    centerLat: doublePrecision('center_lat').notNull(),
    centerLng: doublePrecision('center_lng').notNull(),
    areaSqKm: doublePrecision('area_sq_km'),
    bboxJson: jsonb('bbox_json'),
    geojson: jsonb('geojson'),
  },
  (table) => [index('districts_division_idx').on(table.divisionId)]
);

export const upazilas = pgTable(
  'upazilas',
  {
    id: serial('id').primaryKey(),
    divisionId: integer('division_id').references(() => divisions.id, {
      onDelete: 'set null',
    }),
    districtId: integer('district_id').references(() => districts.id, {
      onDelete: 'set null',
    }),
    code: text('code').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameBn: text('name_bn'),
    type: text('type').notNull().default('upazila'),
    centerLat: doublePrecision('center_lat').notNull(),
    centerLng: doublePrecision('center_lng').notNull(),
    bboxJson: jsonb('bbox_json'),
    geojson: jsonb('geojson'),
  },
  (table) => [
    index('upazilas_district_idx').on(table.districtId),
    index('upazilas_division_idx').on(table.divisionId),
  ]
);

export const unions = pgTable(
  'unions',
  {
    id: serial('id').primaryKey(),
    upazilaId: integer('upazila_id')
      .references(() => upazilas.id, { onDelete: 'cascade' })
      .notNull(),
    code: text('code').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameBn: text('name_bn'),
    centerLat: doublePrecision('center_lat').notNull(),
    centerLng: doublePrecision('center_lng').notNull(),
    geojson: jsonb('geojson'),
  },
  (table) => [index('unions_upazila_idx').on(table.upazilaId)]
);

export const placeCategories = pgTable('place_categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn').notNull(),
  icon: text('icon').notNull(),
  color: text('color').notNull(),
});

export const places = pgTable(
  'places',
  {
    id: serial('id').primaryKey(),
    osmId: text('osm_id').unique(),
    categoryId: integer('category_id').references(() => placeCategories.id, {
      onDelete: 'set null',
    }),
    divisionId: integer('division_id').references(() => divisions.id, {
      onDelete: 'set null',
    }),
    districtId: integer('district_id').references(() => districts.id, {
      onDelete: 'set null',
    }),
    categorySlug: text('category_slug').notNull(),
    nameEn: text('name_en').notNull(),
    nameBn: text('name_bn'),
    addressEn: text('address_en'),
    addressBn: text('address_bn'),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    phone: text('phone'),
    openingHours: text('opening_hours'),
    website: text('website'),
    verified: boolean('verified').notNull().default(true),
    source: text('source').notNull().default('openstreetmap'),
    metadataJson: jsonb('metadata_json'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('places_category_idx').on(table.categorySlug),
    index('places_district_idx').on(table.districtId),
    index('places_coords_idx').on(table.lat, table.lng),
  ]
);

export const roads = pgTable('roads', {
  id: serial('id').primaryKey(),
  osmId: text('osm_id').unique(),
  code: text('code'),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn'),
  highwayClass: text('highway_class').notNull(), // 'national' | 'regional' | 'local' | 'bridge' | 'railway'
  surface: text('surface'),
  lengthKm: doublePrecision('length_km'),
  geojson: jsonb('geojson'),
});

export const savedLocations = pgTable(
  'saved_locations',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    listName: text('list_name').notNull().default('Favorites'),
    title: text('title').notNull(),
    nameBn: text('name_bn'),
    category: text('category').notNull().default('place'),
    address: text('address'),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('saved_locations_user_idx').on(table.userUid)]
);

export const searchHistory = pgTable(
  'search_history',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    query: text('query').notNull(),
    language: text('language').notNull().default('en'),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    resultCount: integer('result_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('search_history_user_idx').on(table.userUid)]
);

export const contributions = pgTable(
  'contributions',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(), // 'new_place' | 'missing_road' | 'correction' | 'closed_business' | 'photo'
    titleEn: text('title_en').notNull(),
    titleBn: text('title_bn'),
    category: text('category').notNull(),
    description: text('description').notNull(),
    address: text('address'),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    photoUrl: text('photo_url'),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
    moderatorNote: text('moderator_note'),
    reviewedByUid: text('reviewed_by_uid'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    reviewedAt: timestamp('reviewed_at'),
  },
  (table) => [
    index('contributions_status_idx').on(table.status),
    index('contributions_user_idx').on(table.userUid),
  ]
);

export const reviews = pgTable(
  'reviews',
  {
    id: serial('id').primaryKey(),
    placeKey: text('place_key').notNull(),
    placeName: text('place_name').notNull(),
    userUid: text('user_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    userName: text('user_name').notNull(),
    rating: integer('rating').notNull(),
    comment: text('comment').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('reviews_place_idx').on(table.placeKey)]
);

export const reports = pgTable(
  'reports',
  {
    id: serial('id').primaryKey(),
    userUid: text('user_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    reason: text('reason').notNull(),
    details: text('details'),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    status: text('status').notNull().default('open'), // 'open' | 'resolved' | 'dismissed'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('reports_status_idx').on(table.status)]
);

export const offlineRegions = pgTable('offline_regions', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn').notNull(),
  divisionCode: text('division_code').notNull(),
  bboxJson: jsonb('bbox_json').notNull(),
  minZoom: integer('min_zoom').notNull().default(7),
  maxZoom: integer('max_zoom').notNull().default(13),
  estimatedMb: doublePrecision('estimated_mb').notNull(),
  tileCount: integer('tile_count').notNull(),
  packageVersion: text('package_version').notNull().default('2026.12'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const providerConfigurations = pgTable('provider_configurations', {
  id: serial('id').primaryKey(),
  providerKey: text('provider_key').notNull().unique(),
  category: text('category').notNull(), // 'tiles' | 'geocoding' | 'routing' | 'traffic' | 'satellite'
  displayName: text('display_name').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  isPrimary: boolean('is_primary').notNull().default(false),
  priority: integer('priority').notNull().default(10),
  endpointUrl: text('endpoint_url').notNull(),
  envKeyName: text('env_key_name'),
  attribution: text('attribution').notNull(),
  rateLimitPerMin: integer('rate_limit_per_min').notNull().default(60),
  usageCount: integer('usage_count').notNull().default(0),
  errorCount: integer('error_count').notNull().default(0),
  lastError: text('last_error'),
  lastCheckedAt: timestamp('last_checked_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUid: text('actor_uid').notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  detailsJson: jsonb('details_json'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const divisionsRelations = relations(divisions, ({ many }) => ({
  districts: many(districts),
  upazilas: many(upazilas),
  places: many(places),
}));

export const districtsRelations = relations(districts, ({ one, many }) => ({
  division: one(divisions, {
    fields: [districts.divisionId],
    references: [divisions.id],
  }),
  upazilas: many(upazilas),
  places: many(places),
}));

export const upazilasRelations = relations(upazilas, ({ one, many }) => ({
  division: one(divisions, {
    fields: [upazilas.divisionId],
    references: [divisions.id],
  }),
  district: one(districts, {
    fields: [upazilas.districtId],
    references: [districts.id],
  }),
  unions: many(unions),
}));

export const usersRelations = relations(users, ({ many }) => ({
  savedLocations: many(savedLocations),
  searchHistory: many(searchHistory),
  contributions: many(contributions),
  reviews: many(reviews),
  reports: many(reports),
}));
