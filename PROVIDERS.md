# Mapping, Places, Geocoding & Routing Provider

MapZen uses **Google Maps Platform** exclusively across Web and Mobile via Google AI Studio's managed `VITE_GOOGLE_MAPS_API_KEY` / `GOOGLE_MAPS_PLATFORM_KEY` integration. All legacy mapping, geocoding, traffic, and routing providers have been completely removed from the codebase and database configuration.

## 1. Google Maps Platform Stack
- **Maps JavaScript API (`google_maps_js`)** — Interactive Web map (`@vis.gl/react-google-maps`) with Google Roadmap, Satellite Hybrid, Terrain, `AdvancedMarker`, `google.maps.Data` administrative overlays, and native `google.maps.TrafficLayer` (`Map data © Google`).
- **Google Maps SDK for Android** — Configured in `apps/mobile/` (`com.bangladeshmaps.app`) alongside Places SDK for Android (New) and backend `/api/v1/*` services.
- **Google Places API (New) (`google_places_new`)** — Bilingual place search (`places:searchText`), nearby category discovery (`places:searchNearby`), autocomplete (`places:autocomplete`), and live place details (`places/{placeId}`), bounded to Bangladesh (`regionCode: BD`).
- **Google Geocoding API (`google_geocoding`)** — Forward address geocoding (`components=country:BD`) and map-tap reverse geocoding (`latlng`), supporting Bangla (`bn`) and English (`en`).
- **Google Routes API v2 (`google_routes`)** — Multi-waypoint routing (`directions/v2:computeRoutes`) for `DRIVE` (`TRAFFIC_AWARE`), `WALK`, and `BICYCLE` (where supported by Google Maps Platform in Bangladesh), alternative routes, and turn-by-turn navigation steps. Unsupported travel modes in a region are reported honestly rather than simulated.

## 2. Preserved Bangladesh Administrative & Place Records
- **geoBoundaries / BBS / OCHA ROAP** — Verified ADM1 (`8 Divisions`), ADM2 (`64 Districts`), and ADM3 (`544 Upazilas`) GeoJSON boundaries rendered over Google Maps via `google.maps.Data`.
- **PostgreSQL + PostGIS Geographic Catalog** — Preserved **50 verified Bangladesh landmark/infrastructure records** and **8 National Highways** (`N1`–`N8`) stored in Cloud SQL PostgreSQL + PostGIS, plus user-generated saved places, reviews, reports, and moderated contributions.
