# MapZen Mobile Client (`com.bangladeshmaps.app`)

The Android and cross-platform mobile client shares the exact `/api/v1/*` backend API, Cloud SQL PostgreSQL/PostGIS geographic database, Firebase Authentication project (`model-pentameter-vcf5x`), and Google Maps Platform ecosystem used by the Web application.

## Mobile Configuration
- **Package Name**: `com.bangladeshmaps.app`
- **Default Center**: `23.6850° N, 90.3563° E` (Geographic center of Bangladesh)
- **Default Language**: Bangla (`bn`), Secondary: English (`en`)
- **Map Engine**: **Google Maps SDK for Android** (`com.google.android.gms:play-services-maps`) with `MapsApiSettings.addInternalUsageAttributionId(context, "gmp_mcp_codeassist_v1_aistudio")`
- **Places, Geocoding & Routing**: **Places SDK for Android (New)** + backend `/api/v1/*` endpoints powered by **Google Places API (New)**, **Google Geocoding API**, and **Google Routes API**
- **Location & TTS**: Android `FusedLocationProviderClient` + Android `TextToSpeech` (`Locale("bn", "BD")` and `Locale.US`)

See `apps/mobile/config/app_config.json` for shared client endpoint and Google Maps Platform configuration.
