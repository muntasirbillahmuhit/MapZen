import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import type {
  BaseMapLayer,
  BBox,
  Language,
  MapConfigResponse,
  RouteAlternative,
  SearchResultItem,
} from '../types/map';

export interface MapCanvasHandle {
  flyTo: (lat: number, lng: number, zoom?: number, pitch?: number, bearing?: number) => void;
  fitBBox: (bbox: BBox) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetNorth: () => void;
}

export interface GpsLocationState {
  lat: number;
  lng: number;
  accuracy: number;
  heading: number | null;
  speed: number | null;
}

export interface MapCanvasProps {
  lang: Language;
  mapConfig: MapConfigResponse | null;
  baseLayer: BaseMapLayer;
  showDivisions: boolean;
  showDistricts: boolean;
  showUpazilas: boolean;
  showTraffic: boolean;
  places: SearchResultItem[];
  selectedPlace: SearchResultItem | null;
  routes: RouteAlternative[];
  selectedRouteIndex: number;
  gpsLocation: GpsLocationState | null;
  isNavigating: boolean;
  onMapClick: (lat: number, lng: number) => void;
  onSelectPlace: (place: SearchResultItem) => void;
  onSelectRoute: (index: number) => void;
  onCenterChange?: (center: { lat: number; lng: number; zoom: number }) => void;
  onBearingChange?: (bearing: number) => void;
}

interface GeoFeatureCollection {
  type: 'FeatureCollection';
  features: unknown[];
}

const BANGLADESH_DEFAULT_CENTER = { lat: 23.685, lng: 90.3563 };
const BANGLADESH_RESTRICTION = {
  latLngBounds: {
    south: 18.0,
    west: 84.5,
    north: 28.8,
    east: 96.0,
  },
  strictBounds: false,
};

const GoogleMapInner = forwardRef<
  MapCanvasHandle,
  {
    showDivisions: boolean;
    showDistricts: boolean;
    showUpazilas: boolean;
    showTraffic: boolean;
    places: SearchResultItem[];
    selectedPlace: SearchResultItem | null;
    routes: RouteAlternative[];
    selectedRouteIndex: number;
    gpsLocation: GpsLocationState | null;
    isNavigating: boolean;
    onSelectPlace: (place: SearchResultItem) => void;
    onSelectRoute: (index: number) => void;
  }
>(function GoogleMapInner(
  {
    showDivisions,
    showDistricts,
    showUpazilas,
    showTraffic,
    places,
    selectedPlace,
    routes,
    selectedRouteIndex,
    gpsLocation,
    isNavigating,
    onSelectPlace,
    onSelectRoute,
  },
  ref
) {
  const map = useMap();

  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const dataLayersRef = useRef<{
    divisions?: google.maps.Data;
    districts?: google.maps.Data;
    upazilas?: google.maps.Data;
  }>({});
  const geoCacheRef = useRef<{
    divisions?: GeoFeatureCollection;
    districts?: GeoFeatureCollection;
    upazilas?: GeoFeatureCollection;
  }>({});

  const callbacksRef = useRef({ onSelectPlace, onSelectRoute });
  callbacksRef.current = { onSelectPlace, onSelectRoute };

  useImperativeHandle(
    ref,
    () => ({
      flyTo(lat, lng, zoom = 14, pitch = 0, bearing = 0) {
        if (!map) return;
        map.panTo({ lat, lng });
        map.setZoom(zoom);
        if (typeof map.setTilt === 'function') map.setTilt(pitch);
        if (typeof map.setHeading === 'function') map.setHeading(bearing);
      },
      fitBBox(bbox) {
        if (!map) return;
        map.fitBounds(
          {
            south: bbox.minLat,
            west: bbox.minLng,
            north: bbox.maxLat,
            east: bbox.maxLng,
          },
          64
        );
      },
      zoomIn() {
        if (!map) return;
        map.setZoom((map.getZoom() ?? 7) + 1);
      },
      zoomOut() {
        if (!map) return;
        map.setZoom((map.getZoom() ?? 7) - 1);
      },
      resetNorth() {
        if (!map) return;
        if (typeof map.setHeading === 'function') map.setHeading(0);
        if (typeof map.setTilt === 'function') map.setTilt(0);
      },
    }),
    [map]
  );

  // Live Google TrafficLayer
  useEffect(() => {
    if (!map) return;
    if (showTraffic) {
      if (!trafficLayerRef.current) {
        trafficLayerRef.current = new google.maps.TrafficLayer();
      }
      trafficLayerRef.current.setMap(map);
    } else if (trafficLayerRef.current) {
      trafficLayerRef.current.setMap(null);
    }
    return () => {
      trafficLayerRef.current?.setMap(null);
    };
  }, [map, showTraffic]);

  // Administrative Boundaries (8 Divisions, 64 Districts, 544 Upazilas)
  useEffect(() => {
    if (!map) return;
    let cancelled = false;

    const syncBoundaryLayer = async (
      key: 'divisions' | 'districts' | 'upazilas',
      visible: boolean,
      url: string,
      style: google.maps.Data.StyleOptions,
      level: 'division' | 'district' | 'upazila'
    ) => {
      const existing = dataLayersRef.current[key];
      if (!visible) {
        existing?.setMap(null);
        return;
      }

      if (!geoCacheRef.current[key]) {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          geoCacheRef.current[key] = (await res.json()) as GeoFeatureCollection;
        } catch {
          return;
        }
      }
      if (cancelled || !geoCacheRef.current[key]) return;

      let layer = dataLayersRef.current[key];
      if (!layer) {
        layer = new google.maps.Data({ map });
        layer.addGeoJson(geoCacheRef.current[key] as object);
        layer.setStyle(style);
        layer.addListener('click', (event: google.maps.Data.MouseEvent) => {
          const f = event.feature;
          const id = f.getProperty('id');
          const nameEn = String(f.getProperty('nameEn') || 'Region');
          const nameBnProp = f.getProperty('nameBn');
          const headquartersEn = f.getProperty('headquartersEn');
          const areaSqKm = f.getProperty('areaSqKm');
          const centerLat = Number(f.getProperty('centerLat')) || event.latLng?.lat() || 23.685;
          const centerLng = Number(f.getProperty('centerLng')) || event.latLng?.lng() || 90.3563;

          callbacksRef.current.onSelectPlace({
            id: `${level}-${id}`,
            source: 'database',
            type: level,
            category: level,
            nameEn,
            nameBn: nameBnProp ? String(nameBnProp) : null,
            subtitle:
              level === 'division'
                ? `Division HQ: ${headquartersEn || nameEn}`
                : level === 'district'
                ? `District · ${areaSqKm || ''} sq km`
                : 'Upazila · Bangladesh',
            lat: centerLat,
            lng: centerLng,
            verified: true,
          });
        });
        dataLayersRef.current[key] = layer;
      } else {
        layer.setMap(map);
      }
    };

    void syncBoundaryLayer(
      'divisions',
      showDivisions,
      '/api/v1/geography/divisions/geojson',
      {
        fillColor: '#059669',
        fillOpacity: 0.05,
        strokeColor: '#059669',
        strokeWeight: 1.8,
        strokeOpacity: 0.75,
        zIndex: 1,
      },
      'division'
    );

    void syncBoundaryLayer(
      'districts',
      showDistricts,
      '/api/v1/geography/districts/geojson',
      {
        fillColor: '#007AFF',
        fillOpacity: 0.04,
        strokeColor: '#007AFF',
        strokeWeight: 1.25,
        strokeOpacity: 0.7,
        zIndex: 2,
      },
      'district'
    );

    void syncBoundaryLayer(
      'upazilas',
      showUpazilas,
      '/api/v1/geography/upazilas/geojson',
      {
        fillColor: '#6366F1',
        fillOpacity: 0.03,
        strokeColor: '#4F46E5',
        strokeWeight: 0.85,
        strokeOpacity: 0.6,
        zIndex: 3,
      },
      'upazila'
    );

    return () => {
      cancelled = true;
    };
  }, [map, showDivisions, showDistricts, showUpazilas]);

  useEffect(() => {
    return () => {
      dataLayersRef.current.divisions?.setMap(null);
      dataLayersRef.current.districts?.setMap(null);
      dataLayersRef.current.upazilas?.setMap(null);
    };
  }, []);

  // Route Polylines (Apple-style Blue Highlighted Active Route + Clickable Alternatives)
  useEffect(() => {
    for (const poly of polylinesRef.current) {
      poly.setMap(null);
    }
    polylinesRef.current = [];

    if (!map || routes.length === 0) return;

    routes.forEach((r, idx) => {
      const path = r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
      if (idx !== selectedRouteIndex) {
        const altPoly = new google.maps.Polyline({
          path,
          strokeColor: '#94A3B8',
          strokeOpacity: 0.78,
          strokeWeight: 5,
          zIndex: 10,
          clickable: true,
          map,
        });
        altPoly.addListener('click', () => {
          callbacksRef.current.onSelectRoute(idx);
        });
        polylinesRef.current.push(altPoly);
      }
    });

    const active = routes[selectedRouteIndex];
    if (active) {
      const path = active.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
      const casing = new google.maps.Polyline({
        path,
        strokeColor: '#1E40AF',
        strokeOpacity: 0.35,
        strokeWeight: 10,
        zIndex: 20,
        map,
      });
      const mainLine = new google.maps.Polyline({
        path,
        strokeColor: '#007AFF',
        strokeOpacity: 0.98,
        strokeWeight: 6.5,
        zIndex: 21,
        map,
      });
      polylinesRef.current.push(casing, mainLine);
    }

    return () => {
      for (const poly of polylinesRef.current) {
        poly.setMap(null);
      }
      polylinesRef.current = [];
    };
  }, [map, routes, selectedRouteIndex]);

  // Live Navigation Camera Follow
  useEffect(() => {
    if (!map || !isNavigating || !gpsLocation) return;
    map.panTo({ lat: gpsLocation.lat, lng: gpsLocation.lng });
    if ((map.getZoom() ?? 0) < 15.5) {
      map.setZoom(16.5);
    }
    if (typeof map.setTilt === 'function') map.setTilt(45);
    if (gpsLocation.heading !== null && typeof map.setHeading === 'function') {
      map.setHeading(gpsLocation.heading);
    }
  }, [map, gpsLocation, isNavigating]);

  const activeRoute = routes[selectedRouteIndex];
  const activeRouteCoords = activeRoute?.geometry.coordinates;
  const routeOrigin = activeRouteCoords?.[0];
  const routeDest = activeRouteCoords?.[activeRouteCoords.length - 1];

  return (
    <>
      {!isNavigating &&
        places.map((p) => {
          if (selectedPlace && selectedPlace.id === p.id) return null;
          return (
            <AdvancedMarker
              key={p.id}
              position={{ lat: p.lat, lng: p.lng }}
              title={p.nameEn}
              onClick={() => onSelectPlace(p)}
            >
              <Pin
                background="#059669"
                borderColor="#FFFFFF"
                glyphColor="#FFFFFF"
                scale={0.85}
              />
            </AdvancedMarker>
          );
        })}

      {selectedPlace && !activeRoute && (
        <AdvancedMarker
          key={`selected-${selectedPlace.id}`}
          position={{ lat: selectedPlace.lat, lng: selectedPlace.lng }}
          title={selectedPlace.nameEn}
          zIndex={50}
        >
          <Pin
            background="#007AFF"
            borderColor="#FFFFFF"
            glyphColor="#FFFFFF"
            scale={1.12}
          />
        </AdvancedMarker>
      )}

      {routeOrigin && !isNavigating && (
        <AdvancedMarker
          key="route-origin-pin"
          position={{ lat: routeOrigin[1], lng: routeOrigin[0] }}
          zIndex={45}
        >
          <div className="w-5 h-5 rounded-full bg-white border-2 border-[#007AFF] shadow-md flex items-center justify-center">
            <span className="w-2 h-2 rounded-full bg-[#007AFF]" />
          </div>
        </AdvancedMarker>
      )}

      {routeDest && (
        <AdvancedMarker
          key="route-destination-pin"
          position={{ lat: routeDest[1], lng: routeDest[0] }}
          zIndex={55}
        >
          <Pin
            background="#E11D48"
            borderColor="#FFFFFF"
            glyphColor="#FFFFFF"
            scale={1.12}
          />
        </AdvancedMarker>
      )}

      {gpsLocation && (
        <AdvancedMarker
          key="gps-live-location"
          position={{ lat: gpsLocation.lat, lng: gpsLocation.lng }}
          zIndex={60}
        >
          <div className="relative flex items-center justify-center w-8 h-8">
            <span className="absolute w-8 h-8 rounded-full bg-[#007AFF]/20" />
            <span className="relative w-4 h-4 rounded-full bg-[#007AFF] border-[2.5px] border-white shadow-md" />
          </div>
        </AdvancedMarker>
      )}
    </>
  );
});

export const MapCanvas = forwardRef<MapCanvasHandle, MapCanvasProps>(function MapCanvas(
  props,
  ref
) {
  const googleApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  if (!googleApiKey) {
    return (
      <div
        className="w-full h-full bg-[#F5F6F8] flex items-center justify-center p-6 text-center"
        aria-label="Google Maps configuration required"
      >
        <div className="max-w-md rounded-2xl bg-white border border-slate-200/80 p-6 shadow-sm space-y-2">
          <p className="text-sm font-semibold text-slate-900">
            {props.lang === 'bn'
              ? 'Google Maps Platform API কী প্রয়োজন'
              : 'Google Maps Platform API Key Required'}
          </p>
          <p className="text-xs text-slate-600">
            {props.lang === 'bn'
              ? 'মানচিত্র প্রদর্শনের জন্য অনুগ্রহ করে VITE_GOOGLE_MAPS_API_KEY কনফিগার করুন।'
              : 'Configure VITE_GOOGLE_MAPS_API_KEY in the AI Studio environment to load Google Maps for Bangladesh.'}
          </p>
        </div>
      </div>
    );
  }

  const mapTypeId =
    props.baseLayer === 'satellite'
      ? 'hybrid'
      : props.baseLayer === 'terrain'
      ? 'terrain'
      : 'roadmap';

  return (
    <div className="w-full h-full bg-[#F5F6F8]" aria-label="Interactive Bangladesh Google Map">
      <APIProvider
        apiKey={googleApiKey}
        language={props.lang}
        region="BD"
        libraries={['marker', 'geometry']}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={BANGLADESH_DEFAULT_CENTER}
          defaultZoom={6.7}
          minZoom={5.5}
          maxZoom={20}
          mapTypeId={mapTypeId}
          gestureHandling="greedy"
          disableDefaultUI={true}
          restriction={BANGLADESH_RESTRICTION}
          onClick={(ev) => {
            if (ev.detail?.latLng) {
              props.onMapClick(ev.detail.latLng.lat, ev.detail.latLng.lng);
            }
          }}
          onCameraChanged={(ev) => {
            if (ev.detail?.center) {
              props.onCenterChange?.({
                lat: ev.detail.center.lat,
                lng: ev.detail.center.lng,
                zoom: ev.detail.zoom ?? 7,
              });
            }
            if (typeof ev.detail?.heading === 'number') {
              props.onBearingChange?.(ev.detail.heading);
            }
          }}
          className="w-full h-full"
        >
          <GoogleMapInner
            ref={ref}
            showDivisions={props.showDivisions}
            showDistricts={props.showDistricts}
            showUpazilas={props.showUpazilas}
            showTraffic={props.showTraffic}
            places={props.places}
            selectedPlace={props.selectedPlace}
            routes={props.routes}
            selectedRouteIndex={props.selectedRouteIndex}
            gpsLocation={props.gpsLocation}
            isNavigating={props.isNavigating}
            onSelectPlace={props.onSelectPlace}
            onSelectRoute={props.onSelectRoute}
          />
        </GoogleMap>
      </APIProvider>
    </div>
  );
});
