# MapZen — Development Status

Last updated: 2026-12-07

## Completed & Verified

### Phase 1: Foundation & Database
- Provisioned Cloud SQL PostgreSQL (`ai-studio-bc2eb817` in `asia-south1`) with PostGIS (`3.6`) and `pg_trgm` (`1.6`) extensions.
- Applied Drizzle ORM schema (`src/db/schema.ts`) across 16 relational and spatial tables (`users`, `divisions`, `districts`, `upazilas`, `unions`, `place_categories`, `places`, `roads`, `saved_locations`, `search_history`, `contributions`, `reviews`, `reports`, `offline_regions`, `provider_configurations`, `audit_logs`).
- Built shared Express backend API (`/api/v1/*`) with Firebase Admin token verification, rate limiting, and Google Maps Platform server adapters.

### Phase 2: Verified Bangladesh Geographic Data (Preserved)
- Imported and validated **8 Divisions** (`geoBoundaries BGD ADM1`).
- Imported and validated **64 Districts** (`geoBoundaries BGD ADM2` / BBS / OCHA ROAP) with bilingual Bangla and English names.
- Imported and validated **544 Upazilas** (`geoBoundaries BGD ADM3` / BBS / OCHA ROAP) mapped via point-in-polygon to their parent districts and divisions.
- Preserved **50 verified Bangladesh places** across all 8 divisions (airports, railway stations, hospitals, universities, landmarks, bus terminals, shopping centers, government offices) plus **8 National Highways** (`N1`–`N8`) in PostgreSQL + PostGIS.

### Phase 3: Bilingual Search, Places & Geocoding (Google Maps Platform Only)
- Powered exclusively by PostgreSQL spatial records + **Google Places API (New)** (`places:searchText`, `places:searchNearby`, `places:autocomplete`, `places/{placeId}`) and **Google Geocoding API** (forward + reverse), restricted to Bangladesh (`regionCode: BD`, `components=country:BD`).

### Phase 4 & 5: GPS, Google Routes & Turn-by-Turn Navigation
- Browser GPS tracking (`navigator.geolocation`), accuracy reporting, and follow-location mode with graceful permission-denied handling.
- Powered exclusively by **Google Routes API v2** (`directions/v2:computeRoutes`) for `DRIVE` (`TRAFFIC_AWARE`), `WALK`, and `BICYCLE` (reporting regional unavailability transparently if Google Routes returns no routes for a mode), including multi-stop waypoints, alternative routes, bilingual instructions, automatic deviation rerouting, and Web Speech API voice guidance (`bn-BD` / `en-US`).

### Phase 6: Google Maps Rendering, Layers, Traffic & Offline Data
- Powered exclusively by **Google Maps JavaScript API** (`@vis.gl/react-google-maps`, `AdvancedMarker`, native `TrafficLayer`, Roadmap/Satellite Hybrid/Terrain) plus `google.maps.Data` overlays for `8 Divisions`, `64 Districts`, and `544 Upazilas`.
- Offline regional geographic metadata caching (`IndexedDB` + `Cache Storage`) for Dhaka Metro and all 8 divisions with progress, pause/abort, storage estimation, and offline banner (no external non-Google tile scraping).

### Phase 7 & 8: Accounts, Community & Admin Console
- Firebase Google Sign-In (`signInWithPopup`) synchronized to PostgreSQL `users` with role-based access control (`user`, `moderator`, `admin`).
- Saved places lists, search history, place reviews, reports, and moderated community contributions.
- Protected Admin Console for KPI overview, contribution approval (publishes approved places directly to `places`), report resolution, verified place management, user role management, Google Maps service monitoring, and audit logs.

### Phase 9: Complete Transition to Google Maps Platform Only
- Completely removed all legacy mapping, geocoding, routing, and traffic providers, dependencies, tile proxies, fallback canvases, environment variables, and database provider rows.
- Verified clean TypeScript/Vite build and live Google Maps, Places, Geocoding, and Routes API responses.

## Environment Scope & Native Android Build Status
- This AI Studio runtime provides Node.js, Vite, React, Express, and Cloud SQL PostgreSQL, and does not include Android SDK, Gradle, or Flutter binaries (`NO_ANDROID_SDK`).
- Mobile/Android configuration (`apps/mobile/README.md`, `apps/mobile/config/app_config.json`) targets **Google Maps SDK for Android** and **Places SDK for Android (New)** against this backend's `/api/v1/*` APIs; native `.apk` compilation must be run on a workstation or CI environment with the Android SDK installed.
