import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Building2,
  ChevronRight,
  Compass,
  Crosshair,
  Heart,
  Home as HomeIcon,
  Hotel,
  Layers,
  Menu,
  Mic,
  Minus,
  Navigation,
  Plus,
  Search,
  ShoppingBag,
  Stethoscope,
  User as UserIcon,
  Utensils,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  BaseMapLayer,
  DistrictItem,
  DivisionItem,
  Language,
  MapConfigResponse,
  NavTab,
  PlaceCategory,
  RouteAlternative,
  SearchResultItem,
  TravelMode,
  UpazilaItem,
} from './types/map';
import { AuthProvider, useAuth } from './lib/auth-context';
import { t } from './lib/i18n';
import { MapCanvas, type GpsLocationState, type MapCanvasHandle } from './components/MapCanvas';
import { PlaceDetailSheet } from './components/PlaceDetailSheet';
import { DirectionsPanel, type WaypointEntry } from './components/DirectionsPanel';
import { SavedPanel } from './components/SavedAndContributeViews';
import { AdminConsole } from './components/AdminConsole';
import { QuickAccessSheet } from './components/QuickAccessSheet';
import { SearchScreen } from './components/SearchScreen';
import { NavigationOverlay } from './components/NavigationOverlay';
import { MoreView } from './components/MoreView';

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function minDistanceToRouteMeters(
  lat: number,
  lng: number,
  coords: [number, number][]
): number {
  let min = Infinity;
  const step = Math.max(1, Math.floor(coords.length / 160));
  for (let i = 0; i < coords.length; i += step) {
    const [cLng, cLat] = coords[i];
    const d = haversineMeters(lat, lng, cLat, cLng);
    if (d < min) min = d;
  }
  return min;
}

function MapZenShell() {
  const { profile } = useAuth();
  const mapRef = useRef<MapCanvasHandle | null>(null);

  // Core UI & Language
  const [lang, setLang] = useState<Language>('en');
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [adminOpen, setAdminOpen] = useState(false);

  // Map Configuration & Layers
  const [mapConfig, setMapConfig] = useState<MapConfigResponse | null>(null);
  const [baseLayer, setBaseLayer] = useState<BaseMapLayer>('standard');
  const [showDivisions, setShowDivisions] = useState(true);
  const [showDistricts, setShowDistricts] = useState(false);
  const [showUpazilas, setShowUpazilas] = useState(false);
  const [showTraffic, setShowTraffic] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [bearing, setBearing] = useState(0);
  const [mapCenter, setMapCenter] = useState({ lat: 23.685, lng: 90.3563, zoom: 6.7 });

  // Geography & Discovery Data
  const [divisions, setDivisions] = useState<DivisionItem[]>([]);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [upazilas, setUpazilas] = useState<UpazilaItem[]>([]);
  const [selectedDivId, setSelectedDivId] = useState<number | null>(null);
  const [selectedDistId, setSelectedDistId] = useState<number | null>(null);
  const [categories, setCategories] = useState<PlaceCategory[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [mapPlaces, setMapPlaces] = useState<SearchResultItem[]>([]);

  // Search Screen State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [listeningVoice, setListeningVoice] = useState(false);

  // Selected Place & Contribute Prefill
  const [selectedPlace, setSelectedPlace] = useState<SearchResultItem | null>(null);
  const [contributeCoords, setContributeCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [contributeTitle, setContributeTitle] = useState<string | undefined>(undefined);
  const [savedRefreshToken, setSavedRefreshToken] = useState(0);

  // Directions & Live Navigation
  const [directionsOpen, setDirectionsOpen] = useState(false);
  const [waypoints, setWaypoints] = useState<WaypointEntry[]>([
    { id: 'origin', label: '', lat: null, lng: null },
    { id: 'dest', label: '', lat: null, lng: null },
  ]);
  const [travelMode, setTravelMode] = useState<TravelMode>('driving');
  const [routes, setRoutes] = useState<RouteAlternative[]>([]);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  const [routingProvider, setRoutingProvider] = useState<string | null>(null);
  const [routingError, setRoutingError] = useState<string | null>(null);
  const [routeWarning, setRouteWarning] = useState<{ en?: string; bn?: string } | null>(null);
  const [loadingRoute, setLoadingRoute] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [reroutingNotice, setReroutingNotice] = useState(false);

  // GPS State
  const [gpsLocation, setGpsLocation] = useState<GpsLocationState | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const gpsWatchRef = useRef<number | null>(null);
  const lastSpokenStepRef = useRef<number>(-1);
  const lastRerouteAtRef = useRef<number>(0);

  useEffect(() => {
    if (profile?.preferredLanguage === 'en' || profile?.preferredLanguage === 'bn') {
      setLang(profile.preferredLanguage);
    }
  }, [profile?.preferredLanguage]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Load initial map config, divisions, categories, and initial places
  useEffect(() => {
    Promise.all([
      fetch('/api/v1/map/config').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/v1/geography/divisions').then((r) => (r.ok ? r.json() : { divisions: [] })),
      fetch('/api/v1/geography/categories').then((r) => (r.ok ? r.json() : { categories: [] })),
      fetch('/api/v1/places/nearby?lat=23.685&lng=90.3563&category=all&radiusKm=120').then(
        async (r) => {
          const data = await r.json().catch(() => ({ places: [] }));
          if (r.status === 429 || data?.quotaExceeded) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          return r.ok ? data : { places: [] };
        }
      ),
    ]).then(([cfg, divData, catData, placeData]) => {
      if (cfg && typeof cfg === 'object') setMapConfig(cfg);
      setDivisions(Array.isArray(divData?.divisions) ? divData.divisions : []);
      setCategories(Array.isArray(catData?.categories) ? catData.categories : []);
      setMapPlaces(Array.isArray(placeData?.places) ? placeData.places : []);
    });
  }, []);

  useEffect(() => {
    const url = selectedDivId
      ? `/api/v1/geography/districts?divisionId=${selectedDivId}`
      : '/api/v1/geography/districts';
    fetch(url)
      .then((r) => (r.ok ? r.json() : { districts: [] }))
      .then((d) => setDistricts(Array.isArray(d?.districts) ? d.districts : []))
      .catch(() => setDistricts([]));
  }, [selectedDivId]);

  useEffect(() => {
    if (!selectedDistId) {
      setUpazilas([]);
      return;
    }
    fetch(`/api/v1/geography/upazilas?districtId=${selectedDistId}`)
      .then((r) => (r.ok ? r.json() : { upazilas: [] }))
      .then((d) => setUpazilas(Array.isArray(d?.upazilas) ? d.upazilas : []))
      .catch(() => setUpazilas([]));
  }, [selectedDistId]);

  const handleSelectCategory = async (slug: string) => {
    setActiveCategory(slug);
    const targetLat = gpsLocation?.lat ?? mapCenter.lat;
    const targetLng = gpsLocation?.lng ?? mapCenter.lng;
    const res = await fetch(
      `/api/v1/places/nearby?lat=${targetLat}&lng=${targetLng}&category=${encodeURIComponent(
        slug
      )}&radiusKm=35&lang=${lang}`
    );
    const data = await res.json().catch(() => ({}));
    if (res.status === 429 || data?.quotaExceeded) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
    if (res.ok) {
      setMapPlaces(Array.isArray(data?.places) ? data.places : []);
    }
  };

  const handleVoiceSearch = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
      };
    };
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) {
      setGpsError(
        lang === 'bn'
          ? 'এই ব্রাউজারে ভয়েস সার্চ সমর্থিত নয়।'
          : 'Voice search is not supported in this browser.'
      );
      return;
    }
    const recognition = new Rec();
    recognition.lang = lang === 'bn' ? 'bn-BD' : 'en-US';
    setListeningVoice(true);
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || '';
      setSearchQuery(transcript);
      setSearchOpen(true);
    };
    recognition.onend = () => setListeningVoice(false);
    recognition.onerror = () => setListeningVoice(false);
    recognition.start();
  };

  const speakInstruction = useCallback(
    (text: string) => {
      if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang === 'bn' ? 'bn-BD' : 'en-US';
      window.speechSynthesis.speak(utter);
    },
    [voiceEnabled, lang]
  );

  const handleLocateMe = () => {
    setGpsError(null);
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next: GpsLocationState = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          heading: pos.coords.heading,
          speed: pos.coords.speed,
        };
        setGpsLocation(next);
        mapRef.current?.flyTo(next.lat, next.lng, 15);
      },
      () => {
        setGpsError(t(lang, 'gpsDenied'));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSelectPlace = (place: SearchResultItem) => {
    setSelectedPlace(place);
    setDirectionsOpen(false);
    setSearchOpen(false);
    setActiveTab('home');
    setMobileSheetOpen(true);

    if (place.bbox) {
      mapRef.current?.fitBBox(place.bbox);
    } else {
      mapRef.current?.flyTo(
        place.lat,
        place.lng,
        place.type === 'division' ? 8 : place.type === 'district' ? 10 : 15
      );
    }
  };

  const handleMapClick = async (lat: number, lng: number) => {
    if (isNavigating) return;
    setContributeCoords({ lat, lng });
    try {
      const res = await fetch(`/api/v1/geocode/reverse?lat=${lat}&lng=${lng}&lang=${lang}`);
      const data = await res.json().catch(() => ({}));
      if (res.status === 429 || data?.quotaExceeded) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      if (res.ok) {
        const item: SearchResultItem = {
          id: `pin-${lat.toFixed(5)}-${lng.toFixed(5)}`,
          placeId: data.placeId || null,
          source: data.source || 'google_geocoding',
          type: 'address',
          category: 'address',
          nameEn: data.nameEn || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          nameBn: data.nameBn || null,
          subtitle: data.address || 'Bangladesh',
          lat,
          lng,
          osmId: data.osmId || null,
        };
        setSelectedPlace(item);
        setDirectionsOpen(false);
        setActiveTab('home');
        setMobileSheetOpen(true);
      }
    } catch {
      // Ignore transient reverse-geocode errors
    }
  };

  const fetchRoute = useCallback(
    async (wps: WaypointEntry[], m: TravelMode) => {
      const valid = wps.filter((w) => w.lat !== null && w.lng !== null) as Array<{
        lat: number;
        lng: number;
      }>;
      if (valid.length < 2) {
        setRoutes([]);
        setRouteWarning(null);
        return;
      }
      setLoadingRoute(true);
      setRoutingError(null);
      setRouteWarning(null);
      try {
        const res = await fetch('/api/v1/route', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ waypoints: valid, mode: m, alternatives: true, lang }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 429 || data?.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setRoutingError(
            lang === 'bn'
              ? 'Google Routes API কোটা সাময়িকভাবে পূর্ণ হয়েছে।'
              : 'Google Routes API quota temporarily exceeded.'
          );
          setRoutes([]);
          return;
        }
        if (!res.ok) {
          setRoutingError(data.error || 'Routing unavailable');
          setRoutes([]);
          return;
        }
        const nextRoutes = Array.isArray(data?.routes) ? data.routes : [];
        setRoutes(nextRoutes);
        setSelectedRouteIndex(0);
        setRoutingProvider(data.provider || null);
        if (nextRoutes.length === 0 && (data.unavailableReasonEn || data.unavailableReasonBn)) {
          setRoutingError(
            lang === 'bn'
              ? data.unavailableReasonBn || data.unavailableReasonEn
              : data.unavailableReasonEn || data.unavailableReasonBn
          );
        }
        if (data.warningEn || data.warningBn) {
          setRouteWarning({ en: data.warningEn, bn: data.warningBn });
        }
        const coords = data.routes?.[0]?.geometry?.coordinates as [number, number][] | undefined;
        if (coords?.length) {
          let minLng = Infinity,
            minLat = Infinity,
            maxLng = -Infinity,
            maxLat = -Infinity;
          for (const [lng, lat] of coords) {
            if (lng < minLng) minLng = lng;
            if (lat < minLat) minLat = lat;
            if (lng > maxLng) maxLng = lng;
            if (lat > maxLat) maxLat = lat;
          }
          mapRef.current?.fitBBox({ minLng, minLat, maxLng, maxLat });
        }
      } catch {
        setRoutingError('Failed to connect to routing service.');
      } finally {
        setLoadingRoute(false);
      }
    },
    [lang]
  );

  useEffect(() => {
    if (directionsOpen) {
      void fetchRoute(waypoints, travelMode);
    }
  }, [directionsOpen, waypoints, travelMode, fetchRoute]);

  const handleOpenDirectionsBlank = () => {
    setDirectionsOpen(true);
    setSelectedPlace(null);
    setActiveTab('home');
    setMobileSheetOpen(true);
    if (waypoints[0].lat === null && gpsLocation) {
      setWaypoints([
        {
          id: 'origin',
          label: t(lang, 'myLocation'),
          lat: gpsLocation.lat,
          lng: gpsLocation.lng,
        },
        waypoints[1] || { id: 'dest', label: '', lat: null, lng: null },
      ]);
    }
  };

  const handleDirectionsTo = (place: SearchResultItem) => {
    setDirectionsOpen(true);
    setActiveTab('home');
    setMobileSheetOpen(true);
    const originEntry: WaypointEntry = gpsLocation
      ? {
          id: 'origin',
          label: t(lang, 'myLocation'),
          lat: gpsLocation.lat,
          lng: gpsLocation.lng,
        }
      : {
          id: 'origin',
          label: 'Dhaka',
          lat: 23.8103,
          lng: 90.4125,
        };
    setWaypoints([
      originEntry,
      {
        id: 'dest',
        label: lang === 'bn' && place.nameBn ? place.nameBn : place.nameEn,
        lat: place.lat,
        lng: place.lng,
      },
    ]);
  };

  const handleStartNavigation = () => {
    const activeRoute = routes[selectedRouteIndex];
    if (!activeRoute) return;
    setIsNavigating(true);
    setCurrentStepIndex(0);
    setLayersOpen(false);
    lastSpokenStepRef.current = 0;
    const first = activeRoute.steps[0];
    if (first) {
      speakInstruction(lang === 'bn' ? first.instructionBn : first.instructionEn);
    }

    if ('geolocation' in navigator) {
      if (gpsWatchRef.current !== null) navigator.geolocation.clearWatch(gpsWatchRef.current);
      gpsWatchRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const cur: GpsLocationState = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            heading: pos.coords.heading,
            speed: pos.coords.speed,
          };
          setGpsLocation(cur);

          const routeNow = routes[selectedRouteIndex];
          if (!routeNow) return;
          let closestIdx = 0;
          let closestDist = Infinity;
          routeNow.steps.forEach((st, idx) => {
            const d = haversineMeters(cur.lat, cur.lng, st.location[1], st.location[0]);
            if (d < closestDist) {
              closestDist = d;
              closestIdx = idx;
            }
          });
          setCurrentStepIndex(closestIdx);
          if (closestIdx !== lastSpokenStepRef.current) {
            lastSpokenStepRef.current = closestIdx;
            const stepObj = routeNow.steps[closestIdx];
            if (stepObj) {
              speakInstruction(lang === 'bn' ? stepObj.instructionBn : stepObj.instructionEn);
            }
          }

          const dev = minDistanceToRouteMeters(cur.lat, cur.lng, routeNow.geometry.coordinates);
          if (dev > 140 && Date.now() - lastRerouteAtRef.current > 15_000) {
            lastRerouteAtRef.current = Date.now();
            setReroutingNotice(true);
            const dest = waypoints[waypoints.length - 1];
            if (dest.lat !== null && dest.lng !== null) {
              const reroutedWps: WaypointEntry[] = [
                { id: 'origin', label: t(lang, 'myLocation'), lat: cur.lat, lng: cur.lng },
                ...waypoints.slice(1),
              ];
              setWaypoints(reroutedWps);
              void fetchRoute(reroutedWps, travelMode).finally(() =>
                setReroutingNotice(false)
              );
            }
          }
        },
        () => setGpsError(t(lang, 'gpsDenied')),
        { enableHighAccuracy: true, maximumAge: 2000 }
      );
    }
  };

  const handleStopNavigation = () => {
    setIsNavigating(false);
    if (gpsWatchRef.current !== null) {
      navigator.geolocation.clearWatch(gpsWatchRef.current);
      gpsWatchRef.current = null;
    }
    window.speechSynthesis?.cancel();
    mapRef.current?.resetNorth();
  };

  useEffect(() => {
    return () => {
      if (gpsWatchRef.current !== null) navigator.geolocation.clearWatch(gpsWatchRef.current);
    };
  }, []);

  const quickCategories = useMemo(
    () => [
      { slug: 'all', label: t(lang, 'catNearby'), icon: Compass },
      { slug: 'restaurant', label: t(lang, 'catRestaurants'), icon: Utensils },
      { slug: 'hotel', label: t(lang, 'catHotels'), icon: Hotel },
      { slug: 'shopping_center', label: t(lang, 'catShopping'), icon: ShoppingBag },
      { slug: 'hospital', label: t(lang, 'catHospitals'), icon: Stethoscope },
      { slug: 'atm', label: t(lang, 'catAtms'), icon: Building2 },
    ],
    [lang]
  );

  const trafficConfig = Array.isArray(mapConfig?.layers)
    ? mapConfig.layers.find((l) => l.id === 'traffic')
    : undefined;

  const activeRoute = routes[selectedRouteIndex];
  const destWaypointLabel =
    waypoints[waypoints.length - 1]?.label ||
    (selectedPlace
      ? lang === 'bn' && selectedPlace.nameBn
        ? selectedPlace.nameBn
        : selectedPlace.nameEn
      : t(lang, 'directions'));

  const referencePoint = gpsLocation
    ? { lat: gpsLocation.lat, lng: gpsLocation.lng }
    : { lat: mapCenter.lat, lng: mapCenter.lng };

  // Reusable Explore Panel (Categories + Nearby Places + 8 Divisions -> 64 Districts -> 544 Upazilas)
  const renderExploreContent = () => (
    <div className="flex-1 overflow-y-auto p-4 space-y-5">
      {mapPlaces.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {t(lang, 'nearbyPlaces')}
            </h3>
            <span className="text-xs text-slate-400 font-mono-num">{mapPlaces.length}</span>
          </div>
          <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden bg-white">
            {mapPlaces.slice(0, 8).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectPlace(p)}
                className="w-full px-3.5 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-2 min-h-[54px]"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {lang === 'bn' && p.nameBn ? p.nameBn : p.nameEn}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">{p.subtitle}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 8 Divisions -> 64 Districts -> 544 Upazilas Navigator */}
      <div className="space-y-2.5 pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {t(lang, 'divisionsTitle')}
          </h3>
          {(selectedDivId || selectedDistId) && (
            <button
              type="button"
              onClick={() => {
                setSelectedDivId(null);
                setSelectedDistId(null);
                mapRef.current?.flyTo(23.685, 90.3563, 6.7);
              }}
              className="text-xs font-semibold text-[#007AFF] hover:underline"
            >
              {t(lang, 'allDivisions')}
            </button>
          )}
        </div>

        {!selectedDivId ? (
          <div className="grid grid-cols-2 gap-2">
            {divisions.map((div) => (
              <button
                key={div.id}
                type="button"
                onClick={() => {
                  setSelectedDivId(div.id);
                  setSelectedDistId(null);
                  setShowDivisions(true);
                  if (div.bboxJson) mapRef.current?.fitBBox(div.bboxJson);
                }}
                className="p-3 rounded-2xl border border-slate-200/80 bg-[#F8FAFC] hover:border-[#007AFF] hover:bg-blue-50/40 text-left transition-colors"
              >
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {lang === 'bn' ? div.nameBn : div.nameEn}
                </p>
                <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                  {div.areaSqKm ? `${Math.round(div.areaSqKm)} km²` : div.code}
                </p>
              </button>
            ))}
          </div>
        ) : !selectedDistId ? (
          <div className="space-y-2">
            <p className="text-[11px] text-slate-500">
              {t(lang, 'allDistricts')} ({districts.length})
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {districts.map((dist) => (
                <button
                  key={dist.id}
                  type="button"
                  onClick={() => {
                    setSelectedDistId(dist.id);
                    setShowDistricts(true);
                    if (dist.bboxJson) mapRef.current?.fitBBox(dist.bboxJson);
                  }}
                  className="p-2.5 rounded-xl border border-slate-200/80 hover:border-[#007AFF] hover:bg-blue-50/40 text-left"
                >
                  <p className="text-xs font-medium text-slate-900 truncate">
                    {lang === 'bn' ? dist.nameBn : dist.nameEn}
                  </p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] text-slate-500">
                {t(lang, 'upazilasList')} ({upazilas.length})
              </p>
              <button
                type="button"
                onClick={() => setSelectedDistId(null)}
                className="text-[11px] font-semibold text-[#007AFF] hover:underline"
              >
                {lang === 'bn' ? 'জেলায় ফিরুন' : 'Back to Districts'}
              </button>
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden bg-white">
              {upazilas.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    setShowUpazilas(true);
                    mapRef.current?.flyTo(u.centerLat, u.centerLng, 12);
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between text-xs min-h-[44px]"
                >
                  <span className="font-medium text-slate-900">
                    {lang === 'bn' && u.nameBn ? u.nameBn : u.nameEn}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono-num">
                    {u.centerLat.toFixed(2)}, {u.centerLng.toFixed(2)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  // Reusable Contextual Panel Body (Directions / Place Detail / Tab)
  const renderPanelBody = () => {
    if (directionsOpen) {
      return (
        <DirectionsPanel
          lang={lang}
          waypoints={waypoints}
          mode={travelMode}
          routes={routes}
          selectedRouteIndex={selectedRouteIndex}
          routingProvider={routingProvider}
          routingError={routingError}
          routeWarning={lang === 'bn' ? routeWarning?.bn : routeWarning?.en}
          loadingRoute={loadingRoute}
          voiceEnabled={voiceEnabled}
          gpsLocation={gpsLocation}
          onChangeWaypoints={setWaypoints}
          onChangeMode={setTravelMode}
          onSelectRoute={setSelectedRouteIndex}
          onStartNavigation={handleStartNavigation}
          onToggleVoice={() => setVoiceEnabled((v) => !v)}
          onClose={() => {
            handleStopNavigation();
            setDirectionsOpen(false);
            setRoutes([]);
            setMobileSheetOpen(false);
          }}
        />
      );
    }

    if (selectedPlace && activeTab === 'home') {
      return (
        <PlaceDetailSheet
          lang={lang}
          place={selectedPlace}
          referencePoint={referencePoint}
          onClose={() => {
            setSelectedPlace(null);
            setMobileSheetOpen(false);
          }}
          onDirectionsTo={handleDirectionsTo}
          onViewOnMap={(p) => {
            mapRef.current?.flyTo(p.lat, p.lng, 16);
            setMobileSheetOpen(false);
          }}
          onSuggestEdit={(p) => {
            setContributeCoords({ lat: p.lat, lng: p.lng });
            setContributeTitle(p.nameEn);
            setSelectedPlace(null);
            setActiveTab('more');
          }}
          onSavedSuccess={() => setSavedRefreshToken((n) => n + 1)}
        />
      );
    }

    if (activeTab === 'explore') return renderExploreContent();

    if (activeTab === 'saved') {
      return (
        <SavedPanel
          lang={lang}
          refreshToken={savedRefreshToken}
          onSelectCoordinate={handleSelectPlace}
        />
      );
    }

    if (activeTab === 'more') {
      return (
        <MoreView
          lang={lang}
          categories={categories}
          prefillCoords={contributeCoords}
          prefillTitle={contributeTitle}
          savedRefreshToken={savedRefreshToken}
          showDivisions={showDivisions}
          showDistricts={showDistricts}
          showTraffic={showTraffic}
          onToggleDivisions={setShowDivisions}
          onToggleDistricts={setShowDistricts}
          onToggleTraffic={setShowTraffic}
          onChangeLang={setLang}
          onSelectPlace={handleSelectPlace}
          onSelectOfflineRegion={(reg) => {
            mapRef.current?.fitBBox(reg.bboxJson);
            setMobileSheetOpen(false);
            setActiveTab('home');
          }}
          onOpenAdmin={() => setAdminOpen(true)}
        />
      );
    }

    return (
      <QuickAccessSheet
        lang={lang}
        trafficEnabled={showTraffic}
        nearbyPlaces={mapPlaces}
        onOpenDirections={handleOpenDirectionsBlank}
        onOpenNearby={() => {
          setActiveTab('explore');
          setMobileSheetOpen(true);
        }}
        onToggleTraffic={() => setShowTraffic((v) => !v)}
        onOpenSaved={() => {
          setActiveTab('saved');
          setMobileSheetOpen(true);
        }}
        onSelectPlace={handleSelectPlace}
      />
    );
  };

  const bottomNavButtonClick = (target: NavTab) => {
    setDirectionsOpen(false);
    setSelectedPlace(null);
    setActiveTab(target);
    if (target === 'home') {
      setMobileSheetOpen(false);
    } else {
      setMobileSheetOpen(true);
    }
  };

  return (
    <div className="relative w-full h-full flex flex-col overflow-hidden bg-[#F5F6F8]">
      {gmpQuotaExceeded && (
        <div
          role="alert"
          className="bg-amber-50 border-b border-amber-300 px-4 py-2 text-amber-900 text-xs flex flex-wrap items-center justify-between gap-2 z-50 shrink-0"
        >
          <span>
            The Google Maps Platform free tier quota for this app has been temporarily exceeded.{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold"
            >
              Learn more about quota limits and billing
            </a>
            .
          </span>
          <button
            type="button"
            onClick={() => setGmpQuotaExceeded(false)}
            className="text-amber-800 hover:text-amber-950 p-1"
            aria-label="Dismiss quota warning"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* FULL-SCREEN INTERACTIVE MAP SHELL */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden">
        <MapCanvas
          ref={mapRef}
          lang={lang}
          mapConfig={mapConfig}
          baseLayer={baseLayer}
          showDivisions={showDivisions}
          showDistricts={showDistricts}
          showUpazilas={showUpazilas}
          showTraffic={showTraffic}
          places={mapPlaces}
          selectedPlace={selectedPlace}
          routes={routes}
          selectedRouteIndex={selectedRouteIndex}
          gpsLocation={gpsLocation}
          isNavigating={isNavigating}
          onMapClick={handleMapClick}
          onSelectPlace={handleSelectPlace}
          onSelectRoute={setSelectedRouteIndex}
          onCenterChange={setMapCenter}
          onBearingChange={setBearing}
        />

        {/* OFFLINE / GPS STATUS NOTICE */}
        {(!isOnline || gpsError) && (
          <div className="absolute top-24 md:top-5 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-2xl bg-slate-900/90 text-white text-xs flex items-center gap-2 shadow-lg max-w-[90vw]">
            {!isOnline && <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
            <span>{!isOnline ? t(lang, 'offlineBanner') : gpsError}</span>
            {gpsError && (
              <button
                type="button"
                onClick={() => setGpsError(null)}
                className="ml-1 text-slate-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* DESKTOP FLOATING NAVIGATION & DISCOVERY CARD */}
        {!isNavigating && (
          <aside className="hidden md:flex flex-col absolute top-4 left-4 bottom-4 w-[400px] z-20 rounded-3xl bg-white/95 backdrop-blur-xl border border-slate-200/80 shadow-2xl shadow-slate-900/10 overflow-hidden">
            {/* Brand + Search Trigger + Quick Actions */}
            <div className="px-4 pt-3.5 pb-3 border-b border-slate-100 space-y-3 shrink-0">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('home');
                    setSelectedPlace(null);
                    setDirectionsOpen(false);
                    setRoutes([]);
                    mapRef.current?.flyTo(23.685, 90.3563, 6.7);
                  }}
                  className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
                >
                  <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#007AFF] to-[#059669] text-white flex items-center justify-center font-bold text-xs tracking-wider shadow-xs">
                    MZ
                  </span>
                  <span className="text-base font-bold tracking-tight text-slate-900">
                    {t(lang, 'appName')}
                  </span>
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLang((l) => (l === 'bn' ? 'en' : 'bn'))}
                    className="min-h-[34px] px-2.5 py-1 rounded-xl border border-slate-200/80 bg-[#F8FAFC] hover:bg-white text-xs font-semibold text-slate-700 whitespace-nowrap"
                  >
                    {lang === 'bn' ? 'EN' : 'বাংলা'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDirectionsOpen(false);
                      setActiveTab('more');
                    }}
                    className="w-8 h-8 rounded-full border border-slate-200/80 overflow-hidden flex items-center justify-center bg-[#F8FAFC] hover:bg-slate-100"
                    aria-label="Account and Settings"
                  >
                    {profile?.photoUrl ? (
                      <img
                        src={profile.photoUrl}
                        alt={profile.displayName || 'User'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UserIcon className="w-4 h-4 text-slate-600" />
                    )}
                  </button>
                </div>
              </div>

              {/* Floating Search Input Trigger */}
              <div className="flex items-center gap-1.5 rounded-2xl bg-[#F5F6F8] border border-slate-200/70 px-3 py-1.5 hover:bg-white hover:border-slate-300 transition-all">
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="flex-1 flex items-center gap-2 text-left min-h-[36px] min-w-0"
                >
                  <Search className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="text-xs text-slate-500 truncate">
                    {searchQuery || t(lang, 'searchPlaceholder')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleVoiceSearch}
                  className={`min-h-[34px] min-w-[34px] rounded-xl flex items-center justify-center transition-colors ${
                    listeningVoice
                      ? 'bg-rose-100 text-rose-600'
                      : 'text-slate-500 hover:bg-slate-200/60'
                  }`}
                  aria-label="Voice search"
                >
                  <Mic className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setLayersOpen((v) => !v)}
                  className={`min-h-[34px] min-w-[34px] rounded-xl flex items-center justify-center transition-colors ${
                    layersOpen
                      ? 'bg-blue-50 text-[#007AFF]'
                      : 'text-slate-500 hover:bg-slate-200/60'
                  }`}
                  aria-label={t(lang, 'layers')}
                >
                  <Layers className="w-4 h-4" />
                </button>
              </div>

              {/* Quick Categories Strip */}
              {!directionsOpen && !selectedPlace && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {quickCategories.map((cat) => {
                    const Icon = cat.icon;
                    const active = activeCategory === cat.slug;
                    return (
                      <button
                        key={cat.slug}
                        type="button"
                        onClick={() => void handleSelectCategory(cat.slug)}
                        className={`min-h-[34px] px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                          active
                            ? 'border-[#007AFF] bg-[#007AFF] text-white shadow-xs'
                            : 'border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Dynamic Panel Body */}
            <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
              {renderPanelBody()}
            </div>

            {/* Desktop Card 5-Item Navigation Bar */}
            <nav
              aria-label="Primary navigation"
              className="grid grid-cols-5 items-center border-t border-slate-100 bg-white/95 px-2 py-1.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => bottomNavButtonClick('home')}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                  activeTab === 'home' && !directionsOpen ? 'text-[#007AFF]' : 'text-slate-500'
                }`}
              >
                <HomeIcon className="w-4 h-4" />
                <span>{t(lang, 'home')}</span>
              </button>
              <button
                type="button"
                onClick={() => bottomNavButtonClick('explore')}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                  activeTab === 'explore' && !directionsOpen ? 'text-[#007AFF]' : 'text-slate-500'
                }`}
              >
                <Compass className="w-4 h-4" />
                <span>{t(lang, 'explore')}</span>
              </button>
              <button
                type="button"
                onClick={handleOpenDirectionsBlank}
                className="flex flex-col items-center justify-center gap-0.5"
              >
                <span className="w-10 h-10 rounded-full bg-[#007AFF] hover:bg-[#0062D1] text-white shadow-md shadow-blue-500/25 flex items-center justify-center transition-transform active:scale-95">
                  <Navigation className="w-4 h-4" />
                </span>
                <span className="text-[10px] font-semibold text-[#007AFF]">
                  {t(lang, 'navigate')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => bottomNavButtonClick('saved')}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                  activeTab === 'saved' && !directionsOpen ? 'text-[#007AFF]' : 'text-slate-500'
                }`}
              >
                <Heart className="w-4 h-4" />
                <span>{t(lang, 'favorites')}</span>
              </button>
              <button
                type="button"
                onClick={() => bottomNavButtonClick('more')}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                  activeTab === 'more' && !directionsOpen ? 'text-[#007AFF]' : 'text-slate-500'
                }`}
              >
                <Menu className="w-4 h-4" />
                <span>{t(lang, 'more')}</span>
              </button>
            </nav>
          </aside>
        )}

        {/* MOBILE TOP FLOATING HEADER + QUICK CATEGORIES */}
        {!isNavigating && (
          <div className="md:hidden fixed top-0 left-0 right-0 z-20 px-3 pt-3 pt-safe space-y-2 pointer-events-none">
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-2xl bg-white/95 backdrop-blur-xl border border-slate-200/80 px-2.5 py-1.5 shadow-lg shadow-slate-900/8">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('home');
                  setSelectedPlace(null);
                  setDirectionsOpen(false);
                  setMobileSheetOpen(false);
                  mapRef.current?.flyTo(23.685, 90.3563, 6.7);
                }}
                className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#007AFF] to-[#059669] text-white flex items-center justify-center font-bold text-[11px] shrink-0"
                aria-label={t(lang, 'appName')}
              >
                MZ
              </button>

              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="flex-1 min-h-[38px] flex items-center gap-2 text-left min-w-0 px-1"
              >
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="text-xs text-slate-500 truncate">
                  {searchQuery || t(lang, 'searchPlaceholder')}
                </span>
              </button>

              <button
                type="button"
                onClick={handleVoiceSearch}
                className={`min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center transition-colors ${
                  listeningVoice ? 'bg-rose-100 text-rose-600' : 'text-slate-600'
                }`}
                aria-label="Voice search"
              >
                <Mic className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setLayersOpen((o) => !o)}
                className={`min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center transition-colors ${
                  layersOpen ? 'bg-blue-50 text-[#007AFF]' : 'text-slate-600'
                }`}
                aria-label={t(lang, 'layers')}
              >
                <Layers className="w-4 h-4" />
              </button>
            </div>

            {/* Mobile Quick Category Strip */}
            <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {quickCategories.map((cat) => {
                const Icon = cat.icon;
                const active = activeCategory === cat.slug;
                return (
                  <button
                    key={cat.slug}
                    type="button"
                    onClick={() => {
                      void handleSelectCategory(cat.slug);
                      if (cat.slug !== 'all') {
                        setActiveTab('explore');
                        setMobileSheetOpen(true);
                      }
                    }}
                    className={`min-h-[34px] px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm transition-all ${
                      active
                        ? 'border-[#007AFF] bg-[#007AFF] text-white'
                        : 'border-slate-200/80 bg-white/95 backdrop-blur-md text-slate-700'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* FLOATING RIGHT MAP CONTROLS: Layers, Compass, Current Location, Zoom In/Out */}
        <div
          className={`absolute right-3 z-20 flex flex-col items-end gap-2 ${
            isNavigating ? 'top-40 md:top-36' : 'top-28 md:top-4'
          }`}
        >
          <div className="relative">
            <button
              type="button"
              onClick={() => setLayersOpen((o) => !o)}
              className={`w-11 h-11 rounded-2xl border shadow-md flex items-center justify-center transition-colors ${
                layersOpen
                  ? 'bg-[#007AFF] border-[#007AFF] text-white'
                  : 'bg-white/95 backdrop-blur-md border-slate-200/80 text-slate-700 hover:bg-white'
              }`}
              title={t(lang, 'layers')}
              aria-label={t(lang, 'layers')}
            >
              <Layers className="w-5 h-5" />
            </button>

            {layersOpen && (
              <div className="absolute right-0 top-13 w-72 bg-white/95 backdrop-blur-xl border border-slate-200/80 rounded-3xl shadow-2xl p-4 space-y-3 z-30">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">{t(lang, 'layers')}</span>
                  <button
                    type="button"
                    onClick={() => setLayersOpen(false)}
                    className="min-h-[32px] min-w-[32px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-700"
                    aria-label="Close layers"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Base Layers */}
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'standard', label: t(lang, 'standard') },
                      { id: 'satellite', label: t(lang, 'satellite') },
                      { id: 'terrain', label: t(lang, 'terrain') },
                    ] as const
                  ).map((layer) => (
                    <button
                      key={layer.id}
                      type="button"
                      onClick={() => setBaseLayer(layer.id)}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-semibold transition-all ${
                        baseLayer === layer.id
                          ? 'border-[#007AFF] bg-blue-50 text-[#007AFF]'
                          : 'border-slate-200/80 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {layer.label}
                    </button>
                  ))}
                </div>

                {/* Administrative Boundaries & Live Traffic */}
                <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
                  <p className="text-[11px] font-semibold text-slate-500">
                    {t(lang, 'boundaries')}
                  </p>
                  <label className="flex items-center justify-between py-1 cursor-pointer">
                    <span className="text-slate-700">{t(lang, 'divisionsLayer')}</span>
                    <input
                      type="checkbox"
                      checked={showDivisions}
                      onChange={(e) => setShowDivisions(e.target.checked)}
                      className="accent-[#007AFF]"
                    />
                  </label>
                  <label className="flex items-center justify-between py-1 cursor-pointer">
                    <span className="text-slate-700">{t(lang, 'districtsLayer')}</span>
                    <input
                      type="checkbox"
                      checked={showDistricts}
                      onChange={(e) => setShowDistricts(e.target.checked)}
                      className="accent-[#007AFF]"
                    />
                  </label>
                  <label className="flex items-center justify-between py-1 cursor-pointer">
                    <span className="text-slate-700">{t(lang, 'upazilasLayer')}</span>
                    <input
                      type="checkbox"
                      checked={showUpazilas}
                      onChange={(e) => setShowUpazilas(e.target.checked)}
                      className="accent-[#007AFF]"
                    />
                  </label>
                  <label className="flex items-center justify-between py-1 cursor-pointer">
                    <span className="text-slate-700">{t(lang, 'trafficLayer')}</span>
                    <input
                      type="checkbox"
                      checked={showTraffic}
                      onChange={(e) => setShowTraffic(e.target.checked)}
                      className="accent-[#007AFF]"
                    />
                  </label>

                  {showTraffic && trafficConfig && !trafficConfig.available && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2">
                      {lang === 'bn'
                        ? trafficConfig.unavailableReasonBn
                        : trafficConfig.unavailableReasonEn}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => mapRef.current?.resetNorth()}
            className="w-11 h-11 rounded-2xl bg-white/95 backdrop-blur-md border border-slate-200/80 shadow-md flex items-center justify-center text-slate-700 hover:bg-white transition-colors"
            title="Reset North"
            aria-label="Compass reset north"
          >
            <Compass
              className="w-5 h-5 transition-transform"
              style={{ transform: `rotate(${-bearing}deg)` }}
            />
          </button>

          <button
            type="button"
            onClick={handleLocateMe}
            className="w-11 h-11 rounded-2xl bg-white/95 backdrop-blur-md border border-slate-200/80 shadow-md flex items-center justify-center text-[#007AFF] hover:bg-white transition-colors"
            title={t(lang, 'myLocation')}
            aria-label={t(lang, 'myLocation')}
          >
            <Crosshair className="w-5 h-5" />
          </button>

          <div className="flex flex-col rounded-2xl bg-white/95 backdrop-blur-md border border-slate-200/80 shadow-md overflow-hidden">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn()}
              className="w-11 h-10 flex items-center justify-center text-slate-700 hover:bg-slate-50 border-b border-slate-100"
              aria-label="Zoom in"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut()}
              className="w-11 h-10 flex items-center justify-center text-slate-700 hover:bg-slate-50"
              aria-label="Zoom out"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* MOBILE QUICK ACCESS SHEET (Home default) */}
        {!isNavigating && activeTab === 'home' && !selectedPlace && !directionsOpen && (
          <div className="md:hidden fixed left-0 right-0 bottom-[66px] z-20">
            <QuickAccessSheet
              lang={lang}
              trafficEnabled={showTraffic}
              nearbyPlaces={mapPlaces}
              onOpenDirections={handleOpenDirectionsBlank}
              onOpenNearby={() => {
                setActiveTab('explore');
                setMobileSheetOpen(true);
              }}
              onToggleTraffic={() => setShowTraffic((v) => !v)}
              onOpenSaved={() => {
                setActiveTab('saved');
                setMobileSheetOpen(true);
              }}
              onSelectPlace={handleSelectPlace}
            />
          </div>
        )}

        {/* MOBILE MODAL/DRAWER SHEET (Place Detail / Directions / Explore / Favorites / More) */}
        {!isNavigating &&
          (mobileSheetOpen || directionsOpen || selectedPlace !== null || activeTab !== 'home') && (
            <div className="md:hidden fixed left-0 right-0 bottom-[66px] z-30 max-h-[68vh] bg-white rounded-t-3xl border-t border-slate-200/80 shadow-2xl flex flex-col overflow-hidden">
              {!selectedPlace && (
                <div className="flex items-center justify-between px-4 py-2 border-b border-slate-100 shrink-0">
                  <span className="w-8" />
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSheetOpen(false);
                      setDirectionsOpen(false);
                      setActiveTab('home');
                    }}
                    className="w-10 h-1.5 rounded-full bg-slate-300"
                    aria-label="Collapse panel"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSheetOpen(false);
                      setDirectionsOpen(false);
                      setActiveTab('home');
                    }}
                    className="min-h-[32px] min-w-[32px] rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700"
                    aria-label="Close panel"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
              <div className="flex-1 overflow-y-auto">{renderPanelBody()}</div>
            </div>
          )}

        {/* MOBILE 5-ITEM BOTTOM NAVIGATION BAR */}
        {!isNavigating && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden fixed bottom-0 left-0 right-0 h-[66px] pb-safe z-40 bg-white/95 backdrop-blur-xl border-t border-slate-200/80 grid grid-cols-5 items-center px-1"
          >
            <button
              type="button"
              onClick={() => bottomNavButtonClick('home')}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                activeTab === 'home' && !directionsOpen ? 'text-[#007AFF]' : 'text-slate-500'
              }`}
            >
              <HomeIcon className="w-5 h-5" />
              <span>{t(lang, 'home')}</span>
            </button>

            <button
              type="button"
              onClick={() => bottomNavButtonClick('explore')}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                activeTab === 'explore' && !directionsOpen ? 'text-[#007AFF]' : 'text-slate-500'
              }`}
            >
              <Compass className="w-5 h-5" />
              <span>{t(lang, 'explore')}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenDirectionsBlank}
              className="flex flex-col items-center justify-center gap-0.5 -mt-4"
            >
              <span className="w-12 h-12 rounded-full bg-[#007AFF] text-white shadow-lg shadow-blue-500/35 border-[3px] border-white flex items-center justify-center active:scale-95 transition-transform">
                <Navigation className="w-5 h-5" />
              </span>
              <span className="text-[10px] font-semibold text-[#007AFF]">
                {t(lang, 'navigate')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => bottomNavButtonClick('saved')}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                activeTab === 'saved' && !directionsOpen ? 'text-[#007AFF]' : 'text-slate-500'
              }`}
            >
              <Bookmark className="w-5 h-5" />
              <span>{t(lang, 'favorites')}</span>
            </button>

            <button
              type="button"
              onClick={() => bottomNavButtonClick('more')}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                activeTab === 'more' && !directionsOpen ? 'text-[#007AFF]' : 'text-slate-500'
              }`}
            >
              <Menu className="w-5 h-5" />
              <span>{t(lang, 'more')}</span>
            </button>
          </nav>
        )}

        {/* DEDICATED NAVIGATION HUD OVERLAY */}
        {isNavigating && activeRoute && (
          <NavigationOverlay
            lang={lang}
            route={activeRoute}
            mode={travelMode}
            destinationLabel={destWaypointLabel}
            currentStepIndex={currentStepIndex}
            voiceEnabled={voiceEnabled}
            reroutingNotice={reroutingNotice}
            gpsLocation={gpsLocation}
            onToggleVoice={() => setVoiceEnabled((v) => !v)}
            onExitNavigation={handleStopNavigation}
          />
        )}
      </div>

      {/* DEDICATED SEARCH SCREEN */}
      {searchOpen && (
        <SearchScreen
          lang={lang}
          query={searchQuery}
          popularPlaces={mapPlaces}
          centerPoint={referencePoint}
          listeningVoice={listeningVoice}
          onChangeQuery={setSearchQuery}
          onVoiceSearch={handleVoiceSearch}
          onSelectPlace={handleSelectPlace}
          onSelectCategory={(slug) => {
            void handleSelectCategory(slug);
            setActiveTab('explore');
            setMobileSheetOpen(true);
          }}
          onClose={() => setSearchOpen(false)}
        />
      )}

      {adminOpen && <AdminConsole onClose={() => setAdminOpen(false)} />}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MapZenShell />
    </AuthProvider>
  );
}
