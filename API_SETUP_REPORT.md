# Google Maps Platform Integration & Backend Setup Report

**Application**: MapZen (`ম্যাপজেন`, `com.bangladeshmaps.app`)  
**Date**: 2026-12-07  
**Environment**: AI Studio Build (Express `/api/v1/*` + React/Vite Web)

---

## 1. Provisioned Google Maps Platform Integration
- **Managed Key Source**: Provisioned via Google AI Studio built-in Google Maps integration as `VITE_GOOGLE_MAPS_API_KEY` (resolved server-side via `process.env.GOOGLE_MAPS_PLATFORM_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY`). No API keys are hardcoded in source code or committed to `.env.example`.
- **Attribution & Telemetry**:
  - Frontend `<Map>` uses `internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}` and `mapId="DEMO_MAP_ID"`.
  - Backend REST calls send `X-Goog-Maps-Solution-ID: gmp_mcp_codeassist_v1_aistudio`.
  - Shared mobile configuration (`apps/mobile/config/app_config.json` & `apps/mobile/README.md`) aligns Android (`com.bangladeshmaps.app`) to Google Maps SDK for Android and Places SDK for Android (New).

---

## 2. Active Google Maps Platform Services (Exclusive Provider)

| Capability | Provider | Endpoint / SDK | Status |
| :--- | :--- | :--- | :--- |
| Interactive Map & Layers | **Google Maps JavaScript API** | `@vis.gl/react-google-maps` (`roadmap`, `hybrid`, `terrain`) | Active |
| Live Traffic Visualization | **Google Maps TrafficLayer** | `google.maps.TrafficLayer` | Active |
| Place Search & Discovery | **Google Places API (New)** | `places:searchText`, `places:searchNearby` | Active |
| Autocomplete & Details | **Google Places API (New)** | `places:autocomplete`, `places/{placeId}` | Active |
| Forward & Reverse Geocoding | **Google Geocoding API** | `maps.googleapis.com/maps/api/geocode/json` | Active |
| Multi-Modal Routing | **Google Routes API v2** | `routes.googleapis.com/directions/v2:computeRoutes` (`DRIVE`, `WALK`, `BICYCLE`) | Active |

---

## 3. Clean Backend Architecture & Repository Cleanup
- **Removed Previous Backend Infrastructure**:
  - Removed Cloud SQL PostgreSQL (`pg`, `@types/pg`), Drizzle ORM (`drizzle-orm`, `drizzle-kit`, `src/db/*`), legacy seed script (`src/server/seed.ts`), `firebase-admin` (`src/lib/firebase-admin.ts`), and unused packages (`@google/genai`, `@googlemaps/markerclusterer`, `dotenv`, `bun.lock`).
  - Removed all credentials and identifiers belonging to the previous account.
- **Preserved Geographic Dataset**:
  - `src/server/data-store.ts` serves **8 Divisions**, **64 Districts**, **544 Upazilas**, **50 verified Bangladesh places**, **16 categories**, and **8 National Highways** (`N1`–`N8`) directly from `data/bangladesh/*`.

---

## 4. Google Maps Platform Security & Compliance Notes
- **Quota & Error Defense**: Implemented `window.gm_authFailure` + `console.error` interception in `src/main.tsx`, server-side non-retry latching on `429`/`403`/`400` in `src/server/maps-service.ts`, per-IP backend rate limiting, and a sticky quota-exceeded alert banner in `src/App.tsx`.
- **Data Storage & Caching**: Google Places & Geocoding details use short-lived in-memory caching (`<= 5 min`) and are never persisted to disk. Offline region downloads cache only administrative GeoJSON and verified local places metadata.
- **Routes API Rules**: `routingPreference: "TRAFFIC_AWARE"` is restricted strictly to `DRIVE`, `computeAlternativeRoutes` is disabled whenever intermediate waypoints exist, and beta notices are shown for walking and cycling routes.
