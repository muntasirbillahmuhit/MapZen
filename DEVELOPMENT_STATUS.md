# MapZen — Development Status

Last updated: 2026-12-07

## Completed & Verified

### Phase 1: Clean AI Studio Backend Architecture
- Replaced legacy external SQL/ORM and admin SDK dependencies with a standalone, modular Express backend (`server.ts`, `src/server/config.ts`, `src/server/logger.ts`, `src/server/middleware.ts`, `src/server/data-store.ts`, `src/server/auth.ts`, `src/server/maps-service.ts`).
- Implemented dependency-free RS256 token verification (`node:crypto`), per-IP sliding-window rate limiting, structured JSON logging with secret redaction, security headers, and centralized error handling.

### Phase 2: Verified Bangladesh Geographic Data (Preserved)
- Loaded and validated **8 Divisions** (`geoBoundaries BGD ADM1`), **64 Districts** (`geoBoundaries BGD ADM2`), and **544 Upazilas** (`geoBoundaries BGD ADM3`) with parent-child point-in-polygon mapping.
- Preserved **50 verified Bangladesh places** across all 8 divisions plus **8 National Highways** (`N1`–`N8`) and **16 place categories**.

### Phase 3: Bilingual Search, Places & Geocoding (Google Maps Platform Only)
- Powered by the verified Bangladesh geographic catalog + **Google Places API (New)** (`places:searchText`, `places:searchNearby`, `places:autocomplete`, `places/{placeId}`) and **Google Geocoding API** (forward + reverse), restricted to Bangladesh (`regionCode: BD`, `components=country:BD`).

### Phase 4 & 5: GPS, Google Routes & Turn-by-Turn Navigation
- Browser GPS tracking (`navigator.geolocation`), accuracy reporting, and follow-location mode.
- Powered by **Google Routes API v2** (`directions/v2:computeRoutes`) for `DRIVE` (`TRAFFIC_AWARE`), `WALK`, and `BICYCLE`, with multi-stop waypoints, alternative routes, bilingual instructions, automatic deviation rerouting, and Web Speech API voice guidance (`bn-BD` / `en-US`).

### Phase 6: Google Maps Rendering, Layers, Traffic & Offline Data
- Powered by **Google Maps JavaScript API** (`@vis.gl/react-google-maps`, `AdvancedMarker`, native `TrafficLayer`, Roadmap/Satellite Hybrid/Terrain) plus `google.maps.Data` overlays for `8 Divisions`, `64 Districts`, and `544 Upazilas`.
- Offline regional geographic metadata caching (`IndexedDB` + `Cache Storage`) for Dhaka Metro and all 8 divisions.

### Phase 7 & 8: Accounts, Community & Admin Console
- Guarded client Firebase Auth (`src/lib/firebase.ts`, `src/lib/auth-context.tsx`) ready for project-specific Firebase Auth provisioning, with role-based access control (`user`, `moderator`, `admin`, `super_admin`).
- Saved places lists, search history, place reviews, reports, moderated community contributions, and Admin Console.

## Environment Scope & Native Android Build Status
- This AI Studio runtime provides Node.js, Vite, React, and Express, and does not include Android SDK, Gradle, or Flutter binaries.
- Mobile/Android configuration (`apps/mobile/README.md`, `apps/mobile/config/app_config.json`) targets **Google Maps SDK for Android** and **Places SDK for Android (New)** against this backend's `/api/v1/*` APIs.
