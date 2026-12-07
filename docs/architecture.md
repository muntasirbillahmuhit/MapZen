# MapZen — System Architecture & API Contract

## Shared Architecture (`Web + Mobile -> /api/v1`)
- **Database**: Cloud SQL PostgreSQL with PostGIS `3.6` spatial distance queries (`ST_DistanceSphere`) and `pg_trgm` text search.
- **Auth**: Firebase Authentication (`Bearer <ID Token>`), synced to PostgreSQL `users` table with RBAC (`user`, `moderator`, `admin`).
- **Backend Server**: Express (`server.ts`) exposing versioned REST endpoints under `/api/v1/*` with per-IP rate limiting, TTL search caching, and Google Maps Platform adapters.

## Core REST Endpoints
- `GET /api/v1/health` — Database & administrative dataset counts
- `GET /api/v1/map/config` — Active Google Maps Platform layers, attributions, and routing capabilities
- `GET /api/v1/geography/divisions` & `/divisions/geojson` — 8 Divisions
- `GET /api/v1/geography/districts` & `/districts/geojson` — 64 Districts
- `GET /api/v1/geography/upazilas` & `/upazilas/geojson` — 544 Upazilas
- `GET /api/v1/search?q=...&lang=bn|en` — Bilingual search via PostgreSQL + Google Places API (New)
- `GET /api/v1/places/autocomplete` & `/places/details/:placeId` — Google Places API (New) autocomplete & details
- `GET /api/v1/geocode/forward` & `/geocode/reverse` — Google Geocoding API (bounded to Bangladesh)
- `GET /api/v1/places/nearby?lat=...&lng=...&category=...` — Spatial nearby discovery via PostGIS + Google Places API (New)
- `POST /api/v1/route` — Multi-stop `driving` / `walking` / `cycling` routing + alternatives via Google Routes API v2
- `GET /api/v1/traffic` — Live traffic availability check (Google Maps `TrafficLayer`)
- `GET/POST/DELETE /api/v1/saved` — Authenticated saved lists
- `GET/POST/DELETE /api/v1/history` — Authenticated search history
- `GET/POST /api/v1/contributions` — Moderated community map contributions
- `GET /api/v1/offline/regions` — Downloadable regional bounding boxes & geographic metadata
- `GET/POST/PATCH/DELETE /api/v1/admin/*` — Role-protected admin moderation & Google Maps service console
