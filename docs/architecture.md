# MapZen — System Architecture & API Contract

## Shared Architecture (`Web + Mobile -> /api/v1`)
- **Geographic Catalog Engine (`src/server/data-store.ts`)**: Loads verified Bangladesh GeoJSON datasets (`data/bangladesh/*`) for 8 Divisions, 64 Districts, 544 Upazilas, 50 verified places, and 8 National Highways (`N1`–`N8`), with bounded local operational storage (`.data/mapzen-store.json`) for saved lists, reviews, contributions, reports, and audit logs.
- **Auth (`src/server/auth.ts`)**: Dependency-free RS256 Firebase ID token verification using Google public signing certificates when `firebase-applet-config.json` is configured, with RBAC (`user`, `moderator`, `admin`, `super_admin`) and `ADMIN_EMAILS` elevation.
- **Google Maps Platform Adapter (`src/server/maps-service.ts`)**: Server-side adapter for Google Places API (New), Google Geocoding API, and Google Routes API v2, with non-retry quota latching (`429`/`403`/`400`), short-lived TTL caching, and `X-Goog-Maps-Solution-ID` attribution.
- **Backend Server (`server.ts`)**: Express server on port `3000` with security headers, rate limiting, structured logging, input validation, centralized error handling, and Vite SPA serving.

## Core REST Endpoints
- `GET /api/v1/health` — Geographic dataset counts (`divisions`, `districts`, `upazilas`)
- `GET /api/v1/map/config` — Active Google Maps Platform layers, attributions, and routing capabilities
- `GET /api/v1/geography/divisions` & `/divisions/geojson` — 8 Divisions
- `GET /api/v1/geography/districts` & `/districts/geojson` — 64 Districts
- `GET /api/v1/geography/upazilas` & `/upazilas/geojson` — 544 Upazilas
- `GET /api/v1/search?q=...&lang=bn|en` — Bilingual search via Bangladesh catalog + Google Places API (New)
- `GET /api/v1/places/autocomplete` & `/places/details/:placeId` — Google Places API (New) autocomplete & details
- `GET /api/v1/geocode/forward` & `/geocode/reverse` — Google Geocoding API (bounded to Bangladesh)
- `GET /api/v1/places/nearby?lat=...&lng=...&category=...` — Spatial nearby discovery via Haversine filtering + Google Places API (New)
- `POST /api/v1/route` — Multi-stop `driving` / `walking` / `cycling` routing + alternatives via Google Routes API v2
- `GET /api/v1/traffic` — Live traffic availability check (Google Maps `TrafficLayer`)
- `GET/POST/DELETE /api/v1/saved` — Authenticated saved lists
- `GET/DELETE /api/v1/history` — Authenticated search history
- `GET/POST /api/v1/contributions` — Moderated community map contributions
- `GET /api/v1/offline/regions` — Downloadable regional bounding boxes & geographic metadata
- `GET/POST/PATCH/DELETE /api/v1/admin/*` — Role-protected admin moderation & Google Maps service console
