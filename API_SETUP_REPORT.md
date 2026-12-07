# Google Maps Platform Integration & API Setup Report

**Application**: MapZen (`ম্যাপজেন`, `com.bangladeshmaps.app`)  
**Date**: 2026-12-07  
**Environment**: AI Studio Build (Express `/api/v1/*` + React/Vite Web + Cloud SQL PostgreSQL/PostGIS `asia-south1`)

---

## 1. Provisioned Google Maps Platform Integration
- **Managed Key Source**: Provisioned via Google AI Studio built-in Google Maps integration as `VITE_GOOGLE_MAPS_API_KEY` (resolved server-side via `process.env.GOOGLE_MAPS_PLATFORM_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY`). No API keys are hardcoded in source code or committed to `.env.example`.
- **Attribution & Telemetry**:
  - Frontend `<Map>` uses `internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}` and `mapId="DEMO_MAP_ID"`.
  - Backend REST calls send `X-Goog-Maps-Solution-ID: gmp_mcp_codeassist_v1_aistudio`.
  - Shared mobile configuration (`apps/mobile/config/app_config.json` & `apps/mobile/README.md`) aligns Android (`com.bangladeshmaps.app`) to Google Maps SDK for Android and Places SDK for Android (New) with the same attribution ID.

---

## 2. Active Google Maps Platform Services (Exclusive Provider)
All previous non-Google mapping, geocoding, routing, traffic, and tile providers, dependencies, proxy routes, UI fallback switches, and database rows have been completely removed.

| Capability | Provider | Endpoint / SDK | Status |
| :--- | :--- | :--- | :--- |
| Interactive Map & Layers | **Google Maps JavaScript API** | `@vis.gl/react-google-maps` (`roadmap`, `hybrid`, `terrain`) | Active |
| Live Traffic Visualization | **Google Maps TrafficLayer** | `google.maps.TrafficLayer` | Active |
| Place Search & Discovery | **Google Places API (New)** | `places:searchText`, `places:searchNearby` | Active |
| Autocomplete & Details | **Google Places API (New)** | `places:autocomplete`, `places/{placeId}` | Active |
| Forward & Reverse Geocoding | **Google Geocoding API** | `maps.googleapis.com/maps/api/geocode/json` | Active |
| Multi-Modal Routing | **Google Routes API v2** | `routes.googleapis.com/directions/v2:computeRoutes` (`DRIVE`, `WALK`, `BICYCLE`) | Active (`DRIVE`/`WALK` live; `BICYCLE` reports regional unavailability) |

---

## 3. Preserved Bangladesh Geography & Database Cleanup
- **Bangladesh Administrative & Place Records (Preserved)**: Cloud SQL PostgreSQL + PostGIS retains **8 Divisions**, **64 Districts**, **544 Upazilas**, **50 verified Bangladesh places**, and **8 National Highways** (`N1`–`N8`), rendered over Google Maps via `google.maps.Data` GeoJSON overlays.
- **Database & Repository Cleanup**:
  - `src/server/seed.ts` purges all legacy non-Google rows from `provider_configurations`, leaving only the 4 Google Maps Platform service records (`google_maps_js`, `google_places_new`, `google_geocoding`, `google_routes`).
  - Removed obsolete API key placeholders from `.env.example`, removed legacy tile proxy endpoints from `server.ts`, removed legacy fallback UI from `src/App.tsx`, `src/components/MapCanvas.tsx`, and `src/lib/offline-cache.ts`, and removed the `maplibre-gl` dependency from `package.json`.

---

## 4. Live API Verification Results (`http://127.0.0.1:3000`)
Executed after database re-seed and dev server restart:

1. **`GET /api/v1/health`** -> `HTTP 200` (`divisions: 8, districts: 64, upazilas: 544`).
2. **`GET /api/v1/map/config`** -> `HTTP 200` (`primaryMapProvider: "google_maps"`, `googleMapsConfigured: true`, 4 active Google Maps layers + `Google Routes API (v2)`).
3. **`GET /api/v1/traffic`** -> `HTTP 200` (`available: true, provider: "Google Maps TrafficLayer"`).
4. **`GET /api/v1/search?q=Dhaka+Medical+College&lang=en`** -> `HTTP 200` (3 results, `providersUsed: ["postgresql", "google_places"]`).
5. **`GET /api/v1/search?q=কমলাপুর রেলওয়ে স্টেশন&lang=bn`** -> `HTTP 200` (9 bilingual results, `providersUsed: ["postgresql", "google_places"]`).
6. **`GET /api/v1/places/autocomplete?q=Gulshan+Dhaka&lang=en`** -> `HTTP 200` (5 Bangladesh suggestions).
7. **`GET /api/v1/places/details/ChIJc-sN96DHVTcRI_6Qj0k2DAM?lang=en`** -> `HTTP 200` (Returned Place Details for Gulshan with `googleMapsUri`).
8. **`GET /api/v1/geocode/forward?address=Dhanmondi+32+Dhaka&lang=en`** -> `HTTP 200` (`source: "google_geocoding"`, `"Dhanmondi, Dhaka 1205, Bangladesh"`).
9. **`GET /api/v1/geocode/reverse?lat=23.8103&lng=90.4125&lang=en`** -> `HTTP 200` (`source: "google_geocoding"`, `"Eastern Road"`, `"37 Eastern Rd, Dhaka 1212, Bangladesh"`).
10. **`GET /api/v1/places/nearby?lat=23.8103&lng=90.4125&category=hospital&lang=en`** -> `HTTP 200` (7 places from `database` + `google_places`).
11. **`POST /api/v1/route`** (Dhaka University `23.734, 90.3928` -> Gulshan 2 `23.7947, 90.4143`):
    - `driving`: `HTTP 200`, `Google Routes API` (3 traffic-aware routes, 9,504 m, 1,532 s)
    - `walking`: `HTTP 200`, `Google Routes API` (2 routes, 8,611 m, 7,236 s + beta notice)
    - `cycling`: `HTTP 200`, `Google Routes API` (0 routes; honestly reports that cycling routing is currently unavailable in this Bangladesh area rather than simulating routes).
12. **Web Build & Typecheck**: `compile_applet` (`vite build`) and `lint_applet` (`tsc --noEmit`) passed with zero errors.
13. **Android Target Status**: `apps/mobile/` is aligned to Google Maps SDK for Android; native `.apk` compilation requires an environment with the Android SDK/Flutter toolchain (`NO_ANDROID_SDK` in this Node/Vite container).

---

## 5. Google Maps Platform Security & Compliance Notes
- **Quota & Error Defense**: Implemented `window.gm_authFailure` + `console.error` interception in `src/main.tsx`, server-side non-retry latching on `429`/`403`/`400` in `src/server/providers.ts`, per-IP backend rate limiting, and a sticky quota-exceeded alert banner in `src/App.tsx`.
- **Data Storage & Caching**: Google Places & Geocoding details use short-lived in-memory caching (`<= 5 min`) and are not permanently copied into PostgreSQL tables. Offline region downloads cache only PostgreSQL administrative GeoJSON and verified local places metadata.
- **Routes API Rules**: `routingPreference: "TRAFFIC_AWARE"` is restricted strictly to `DRIVE`, `computeAlternativeRoutes` is disabled whenever intermediate waypoints exist, and beta notices are shown for walking and cycling routes.
