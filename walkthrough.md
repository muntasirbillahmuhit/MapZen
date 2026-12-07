# MapZen — Migration & Verification Walkthrough

## Architecture Overview
MapZen has been reset to a clean, AI Studio-compatible architecture running a modular Express backend (`server.ts` + `src/server/*`) on port `3000` with a preserved React/Vite bilingual (`bn`/`en`) frontend (`src/*`).

---

# Security Summary

1. **Zero Hardcoded Credentials & Legacy Account Removal**:
   - Removed all credentials, project IDs, and legacy email references tied to the previous account across `firebase-applet-config.json`, `src/server/auth.ts`, `API_SETUP_REPORT.md`, `DEVELOPMENT_STATUS.md`, `PROVIDERS.md`, `docs/architecture.md`, and `apps/mobile/README.md`.
   - Server-side API credentials (`GOOGLE_MAPS_PLATFORM_KEY` / `VITE_GOOGLE_MAPS_API_KEY`, `ADMIN_EMAILS`) are read strictly from environment variables via `src/server/config.ts`.
   - Local runtime state (`.data/mapzen-store.json`) is excluded from source control in `.gitignore` and never persists API keys or Google Places/Geocoding responses.
2. **Authentication & Least-Privilege RBAC (`src/server/auth.ts`)**:
   - Replaced `firebase-admin` with dependency-free RS256 JWT verification (`node:crypto`) against Google's official public signing certificates (`aud`, `iss`, `sub`, `exp`, and `iat` validated).
   - Removed legacy hardcoded email checks; administrative elevation uses `process.env.ADMIN_EMAILS` strictly, while all other verified users default to the `user` role.
   - Protected `/api/v1/auth/me`, `/api/v1/saved/*`, `/api/v1/history/*`, `/api/v1/contributions`, `/api/v1/reports`, and `/api/v1/admin/*` with `requireAuth` and `requireAdmin`.
3. **Input Validation, Rate Limiting & HTTP Hardening (`src/server/middleware.ts`, `src/server/logger.ts`)**:
   - Disabled `X-Powered-By`, enforced `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`, and capped JSON payloads at `1mb`.
   - Added strict parameter validators (`parseBoundedInt`, `parseOptionalPositiveInt`, `parseValidLatLng`, `sanitizeText`, `isValidPlaceId`, and `isWithinBangladesh`).
   - Added a sliding-window per-IP rate limiter (`240 req/min` on `/api/v1/*`), structured JSON request logging with automatic secret/key redaction, and centralized error handling that strips upstream URL query keys before logging or returning responses.
4. **Google Maps Platform Quota & Cache Controls (`src/server/maps-service.ts`)**:
   - Enforced `X-Goog-Maps-Solution-ID: gmp_mcp_codeassist_v1_aistudio` and explicit `X-Goog-FieldMask` headers on Places API (New) and Routes API v2 requests.
   - Implemented non-retry failure latching (`429`, `403`, `400`) and short-lived (`<= 5 min`) in-memory caching.
5. **Frontend Null/Array Defenses (`src/lib/firebase.ts`, `src/lib/auth-context.tsx`, `src/App.tsx`)**:
   - Guarded Firebase client initialization when `firebase-applet-config.json` is unconfigured, preventing startup crashes.
   - Added `Array.isArray(...)` guards across geography, category, place, search, and route state setters to prevent runtime errors such as `categories.slice is not a function`.

---

## PoC Verification

All checks were executed after rebuilding (`vite build` + `tsc --noEmit`) and restarting the live Express/Vite server on `http://127.0.0.1:3000`:

1. **Build & Typecheck**:
   - `npm run build` (`vite build`): Passed (`dist/` generated).
   - `npm run lint` (`tsc --noEmit`): Passed with exit code `0`.
   - Native Node `v22.23.5` `.ts` module loading verified cleanly (`server.ts` + `src/server/*.ts`).
2. **Core Geography & Map Endpoints**:
   - `GET /api/v1/health` -> `HTTP 200` (`{ status: 'ok', divisions: 8, districts: 64, upazilas: 544 }`).
   - `GET /api/v1/map/config` -> `HTTP 200` (`primaryMapProvider: "google_maps"`, `googleMapsConfigured: true`, 4 layers).
   - `GET /api/v1/geography/categories` -> `HTTP 200` (16 categories returned as JSON array).
   - `GET /api/v1/geography/divisions`, `/districts`, `/upazilas`, `/highways`, `/offline/regions`, `/divisions/geojson` -> `HTTP 200` (8 divisions, 64 districts, 544 upazilas, 8 highways, 9 offline regions).
3. **Google Maps Platform Live Checks**:
   - `GET /api/v1/search?q=Dhaka&lang=en&limit=5` -> `HTTP 200` (5 results from `bangladesh_catalog` + `google_places`).
   - `GET /api/v1/search?q=ঢাকা&lang=bn&limit=5` -> `HTTP 200` (4 bilingual results).
   - `GET /api/v1/places/nearby?lat=23.685&lng=90.3563&category=all&radiusKm=120` -> `HTTP 200` (27 places).
   - `GET /api/v1/places/autocomplete?q=Gulshan+Dhaka&lang=en` -> `HTTP 200` (5 suggestions).
   - `GET /api/v1/places/details/ChIJc-sN96DHVTcRI_6Qj0k2DAM?lang=en` -> `HTTP 200` (Gulshan Place Details + `googleMapsUri`).
   - `POST /api/v1/route` (`driving`) -> `HTTP 200` (`Google Routes API`, 3 routes returned).
   - `GET /api/v1/traffic` -> `HTTP 200` (`available: true`, `Google Maps TrafficLayer`).
4. **Input Validation & Access Control Negative Checks**:
   - `GET /api/v1/geocode/reverse?lat=999&lng=999` -> `HTTP 400` (`Valid lat and lng parameters are required`).
   - `GET /api/v1/places/details/..%2Fetc%2Fpasswd` -> `HTTP 400` (`Valid placeId is required`).
   - `GET /api/v1/saved` & `GET /api/v1/admin/overview` (unauthenticated) -> `HTTP 503` (clean rejection while Firebase Auth awaits project provisioning; no user or admin data exposed).
   - `GET /api/v1/nonexistent-route` -> `HTTP 404` JSON (`API endpoint not found`).
   - `GET /` -> `HTTP 200` (`text/html`).
