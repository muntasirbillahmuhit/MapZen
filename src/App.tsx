import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronRight,
  Compass,
  Crosshair,
  Download,
  Globe2,
  Layers,
  MapPin,
  MessageSquarePlus,
  Mic,
  Minus,
  Navigation,
  Plus,
  Search,
  User as UserIcon,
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
import { MapCanvas, type MapCanvasHandle } from './components/MapCanvas';
import { PlaceDetailSheet } from './components/PlaceDetailSheet';
import { DirectionsPanel, type WaypointEntry } from './components/DirectionsPanel';
import {
  ContributePanel,
  OfflinePanel,
  ProfilePanel,
  SavedPanel,
} from './components/SavedAndContributeViews';
import { AdminConsole } from './components/AdminConsole';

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

function BangladeshMapsShell() {
  const { profile, authFetch } = useAuth();
  const mapRef = useRef<MapCanvasHandle | null>(null);

  // Core UI & Language
  const [lang, setLang] = useState<Language>('bn');
  const [activeTab, setActiveTab] = useState<NavTab>('explore');
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);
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

  // Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [searchFocused, setSearchFocused] = useState(false);
  const [listeningVoice, setListeningVoice] = useState(false);

  // Selected Place & Contribute Prefill
  const [selectedPlace, setSelectedPlace] = useState<SearchResultItem | null>(null);
  const [contributeCoords, setContributeCoords] = useState<{ lat: number; lng: number } | null>(null);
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
  const [gpsLocation, setGpsLocation] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
    heading: number | null;
  } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const gpsWatchRef = useRef<number | null>(null);
  const lastSpokenStepRef = useRef<number>(-1);
  const lastRerouteAtRef = useRef<number>(0);

  // Sync user's preferred language from profile
  useEffect(() => {
    if (profile?.preferredLanguage === 'en' || profile?.preferredLanguage === 'bn') {
      setLang(profile.preferredLanguage);
    }
  }, [profile?.preferredLanguage]);

  // Network online/offline listeners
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

  // Google Maps Platform Quota Exceeded Listener (Case A Tier 2)
  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Load initial map config, 8 divisions, categories, and initial verified places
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
      if (cfg) setMapConfig(cfg);
      setDivisions(divData.divisions || []);
      setCategories(catData.categories || []);
      setMapPlaces(placeData.places || []);
    });
  }, []);

  // Load districts when division changes
  useEffect(() => {
    const url = selectedDivId
      ? `/api/v1/geography/districts?divisionId=${selectedDivId}`
      : '/api/v1/geography/districts';
    fetch(url)
      .then((r) => (r.ok ? r.json() : { districts: [] }))
      .then((d) => setDistricts(d.districts || []));
  }, [selectedDivId]);

  // Load upazilas when district is selected
  useEffect(() => {
    if (!selectedDistId) {
      setUpazilas([]);
      return;
    }
    fetch(`/api/v1/geography/upazilas?districtId=${selectedDistId}`)
      .then((r) => (r.ok ? r.json() : { upazilas: [] }))
      .then((d) => setUpazilas(d.upazilas || []));
  }, [selectedDistId]);

  // Debounced Bilingual Search
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await authFetch(
          `/api/v1/search?q=${encodeURIComponent(q)}&lang=${lang}&limit=12`
        );
        const data = await res.json().catch(() => ({}));
        if (res.status === 429 || data?.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (res.ok) {
          setSearchResults(data.results || []);
        }
      } catch {
        setSearchResults([]);
      }
    }, 260);
    return () => clearTimeout(timer);
  }, [searchQuery, lang, authFetch]);

  // Category filter nearby places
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
      setMapPlaces(data.places || []);
    }
  };

  // Voice Search via Web Speech API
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
      setSearchFocused(true);
    };
    recognition.onend = () => setListeningVoice(false);
    recognition.onerror = () => setListeningVoice(false);
    recognition.start();
  };

  // Speak instruction via Web Speech API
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

  // Locate User GPS
  const handleLocateMe = () => {
    setGpsError(null);
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          heading: pos.coords.heading,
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

  // Select Place / Boundary
  const handleSelectPlace = (place: SearchResultItem) => {
    setSelectedPlace(place);
    setDirectionsOpen(false);
    setSearchFocused(false);
    setActiveTab('explore');
    setMobileSheetExpanded(true);

    if (place.bbox) {
      mapRef.current?.fitBBox(place.bbox);
    } else {
      mapRef.current?.flyTo(
        place.lat,
        place.lng,
        place.type === 'division' ? 8 : place.type === 'district' ? 10 : 14.5
      );
    }

    if (searchQuery.trim().length >= 2) {
      void authFetch(
        `/api/v1/search?q=${encodeURIComponent(searchQuery.trim())}&lang=${lang}&record=1`
      );
    }
  };

  // Tap on map -> Reverse Geocode
  const handleMapClick = async (lat: number, lng: number) => {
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
        setMobileSheetExpanded(true);
      }
    } catch {
      // Ignore transient network errors
    }
  };

  // Request Route Calculation when waypoints & mode are ready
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
        setRoutes(data.routes || []);
        setSelectedRouteIndex(0);
        setRoutingProvider(data.provider || null);
        if ((!data.routes || data.routes.length === 0) && (data.unavailableReasonEn || data.unavailableReasonBn)) {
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

  const handleDirectionsTo = (place: SearchResultItem) => {
    setDirectionsOpen(true);
    setActiveTab('explore');
    setMobileSheetExpanded(true);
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

  // Start / Stop Live Turn-by-Turn Navigation
  const handleStartNavigation = () => {
    const activeRoute = routes[selectedRouteIndex];
    if (!activeRoute) return;
    setIsNavigating(true);
    setCurrentStepIndex(0);
    lastSpokenStepRef.current = 0;
    const first = activeRoute.steps[0];
    if (first) {
      speakInstruction(lang === 'bn' ? first.instructionBn : first.instructionEn);
    }

    if ('geolocation' in navigator) {
      if (gpsWatchRef.current !== null) navigator.geolocation.clearWatch(gpsWatchRef.current);
      gpsWatchRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const cur = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            heading: pos.coords.heading,
          };
          setGpsLocation(cur);

          // Advance nearest step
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

          // Automatic deviation detection (> 140m from route triggers rerouting)
          const dev = minDistanceToRouteMeters(
            cur.lat,
            cur.lng,
            routeNow.geometry.coordinates
          );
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

  const trafficConfig = mapConfig?.layers.find((l) => l.id === 'traffic');

  return (
    <div className="relative w-full h-full flex flex-col overflow-hidden bg-slate-100">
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
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setGmpQuotaExceeded(false)}
              className="text-amber-800 hover:text-amber-950 p-0.5"
              aria-label="Dismiss quota warning"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        {/* DESKTOP LEFT SIDEBAR */}
        <aside className="hidden md:flex flex-col w-[392px] shrink-0 h-full bg-white border-r border-slate-200 z-20 shadow-sm">
        {/* Top Brand + Language Toggle */}
        <div className="px-4 pt-3.5 pb-2.5 border-b border-slate-100 flex items-center justify-between gap-4">
          <button
            onClick={() => {
              setActiveTab('explore');
              setSelectedPlace(null);
              setDirectionsOpen(false);
              mapRef.current?.flyTo(23.685, 90.3563, 6.7);
            }}
            className="flex items-center gap-2 text-left whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-xs tracking-wider">
              MZ
            </span>
            <span className="text-base font-bold tracking-tight text-slate-900">
              {t(lang, 'appName')}
            </span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setLang((l) => (l === 'bn' ? 'en' : 'bn'))}
              className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
            >
              {lang === 'bn' ? 'EN' : 'বাংলা'}
            </button>
            <button
              onClick={() => setActiveTab('profile')}
              className="w-8 h-8 rounded-full border border-slate-200 overflow-hidden flex items-center justify-center bg-slate-50 hover:bg-slate-100"
              aria-label="Profile"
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

        {/* Search Input */}
        {!directionsOpen && (
          <div className="p-3 border-b border-slate-100 relative">
            <div className="flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 focus-within:bg-white focus-within:border-emerald-600 focus-within:shadow-sm transition-all">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(lang, 'searchPlaceholder')}
                className="flex-1 bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none min-w-0"
              />
              {searchQuery && (
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                  }}
                  className="p-1 text-slate-400 hover:text-slate-700"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                onClick={handleVoiceSearch}
                className={`p-1.5 rounded-lg transition-colors ${
                  listeningVoice ? 'bg-rose-100 text-rose-600' : 'text-slate-500 hover:bg-slate-200/70'
                }`}
                aria-label="Voice search"
              >
                <Mic className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  setDirectionsOpen(true);
                  setSelectedPlace(null);
                }}
                className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50"
                title={t(lang, 'directions')}
                aria-label="Directions"
              >
                <Navigation className="w-4 h-4" />
              </button>
            </div>

            {/* Autocomplete Dropdown */}
            {searchFocused && searchResults.length > 0 && (
              <div className="absolute left-3 right-3 top-full mt-1 z-40 bg-white border border-slate-200 rounded-2xl shadow-xl max-h-80 overflow-y-auto divide-y divide-slate-100">
                {searchResults.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => handleSelectPlace(item)}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5"
                  >
                    <MapPin className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {lang === 'bn' && item.nameBn ? item.nameBn : item.nameEn}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{item.subtitle}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Sidebar Body: Directions OR Place Detail OR Tab Views */}
        <div className="flex-1 overflow-hidden flex flex-col">
          {directionsOpen ? (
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
              isNavigating={isNavigating}
              voiceEnabled={voiceEnabled}
              currentStepIndex={currentStepIndex}
              gpsLocation={gpsLocation}
              reroutingNotice={reroutingNotice}
              onChangeWaypoints={setWaypoints}
              onChangeMode={setTravelMode}
              onSelectRoute={setSelectedRouteIndex}
              onStartNavigation={handleStartNavigation}
              onStopNavigation={handleStopNavigation}
              onToggleVoice={() => setVoiceEnabled((v) => !v)}
              onClose={() => {
                handleStopNavigation();
                setDirectionsOpen(false);
                setRoutes([]);
              }}
            />
          ) : selectedPlace && activeTab === 'explore' ? (
            <PlaceDetailSheet
              lang={lang}
              place={selectedPlace}
              onClose={() => setSelectedPlace(null)}
              onDirectionsTo={handleDirectionsTo}
              onSuggestEdit={(p) => {
                setContributeCoords({ lat: p.lat, lng: p.lng });
                setContributeTitle(p.nameEn);
                setActiveTab('contribute');
              }}
              onSavedSuccess={() => setSavedRefreshToken((n) => n + 1)}
            />
          ) : activeTab === 'saved' ? (
            <SavedPanel
              lang={lang}
              refreshToken={savedRefreshToken}
              onSelectCoordinate={handleSelectPlace}
            />
          ) : activeTab === 'contribute' ? (
            <ContributePanel
              lang={lang}
              categories={categories}
              prefillCoords={contributeCoords}
              prefillTitle={contributeTitle}
            />
          ) : activeTab === 'offline' ? (
            <OfflinePanel
              lang={lang}
              onSelectRegion={(reg) => mapRef.current?.fitBBox(reg.bboxJson)}
            />
          ) : activeTab === 'profile' ? (
            <ProfilePanel
              lang={lang}
              onChangeLang={setLang}
              onOpenAdmin={() => setAdminOpen(true)}
            />
          ) : (
            /* Explore Tab: Categories + Administrative Explorer + Nearby */
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* Category Quick Filters */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-500">{t(lang, 'nearbyTitle')}</h3>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => handleSelectCategory('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      activeCategory === 'all'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    All
                  </button>
                  {categories.slice(0, 10).map((cat) => (
                    <button
                      key={cat.slug}
                      onClick={() => handleSelectCategory(cat.slug)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        activeCategory === cat.slug
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                      }`}
                    >
                      {lang === 'bn' ? cat.nameBn : cat.nameEn}
                    </button>
                  ))}
                </div>
              </div>

              {/* Nearby / Filtered Places List */}
              {mapPlaces.length > 0 && (
                <div className="space-y-2">
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {mapPlaces.slice(0, 6).map((p) => (
                      <button
                        key={p.id}
                        onClick={() => handleSelectPlace(p)}
                        className="w-full p-3 text-left bg-white hover:bg-slate-50 flex items-center justify-between gap-2"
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
              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-800">
                    {t(lang, 'divisionsTitle')}
                  </h3>
                  {(selectedDivId || selectedDistId) && (
                    <button
                      onClick={() => {
                        setSelectedDivId(null);
                        setSelectedDistId(null);
                        mapRef.current?.flyTo(23.685, 90.3563, 6.7);
                      }}
                      className="text-xs text-emerald-700 hover:underline"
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
                        onClick={() => {
                          setSelectedDivId(div.id);
                          setSelectedDistId(null);
                          setShowDivisions(true);
                          if (div.bboxJson) mapRef.current?.fitBBox(div.bboxJson);
                        }}
                        className="p-2.5 rounded-xl border border-slate-200 hover:border-emerald-600 hover:bg-emerald-50/40 text-left transition-colors"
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
                          onClick={() => {
                            setSelectedDistId(dist.id);
                            setShowDistricts(true);
                            if (dist.bboxJson) mapRef.current?.fitBBox(dist.bboxJson);
                          }}
                          className="p-2 rounded-xl border border-slate-200 hover:border-sky-600 hover:bg-sky-50/40 text-left"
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
                        onClick={() => setSelectedDistId(null)}
                        className="text-[11px] text-emerald-700 hover:underline"
                      >
                        Back to Districts
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                      {upazilas.map((u) => (
                        <button
                          key={u.id}
                          onClick={() => {
                            setShowUpazilas(true);
                            mapRef.current?.flyTo(u.centerLat, u.centerLng, 12);
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center justify-between text-xs"
                        >
                          <span className="font-medium text-slate-900">{u.nameEn}</span>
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
          )}
        </div>

        {/* Desktop Sidebar Bottom Navigation Tabs */}
        <nav className="grid grid-cols-5 border-t border-slate-200 bg-white shrink-0">
          {(
            [
              { id: 'explore', icon: Compass, label: t(lang, 'explore') },
              { id: 'saved', icon: Bookmark, label: t(lang, 'saved') },
              { id: 'contribute', icon: MessageSquarePlus, label: t(lang, 'contribute') },
              { id: 'offline', icon: Download, label: t(lang, 'offline') },
              { id: 'profile', icon: UserIcon, label: t(lang, 'profile') },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setDirectionsOpen(false);
                }}
                className={`py-2.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  active ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate max-w-full px-1">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* MAIN INTERACTIVE MAP VIEWPORT */}
      <main className="relative flex-1 h-full">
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

        {/* Offline / GPS Status Notice */}
        {(!isOnline || gpsError) && (
          <div className="absolute top-16 md:top-4 left-1/2 -translate-x-1/2 z-30 px-3.5 py-2 rounded-xl bg-slate-900/90 text-white text-xs flex items-center gap-2 shadow-lg max-w-[90vw]">
            {!isOnline && <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
            <span>{!isOnline ? t(lang, 'offlineBanner') : gpsError}</span>
            {gpsError && (
              <button onClick={() => setGpsError(null)} className="ml-1 text-slate-300">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* MOBILE TOP FLOATING SEARCH BAR */}
        <div className="md:hidden absolute top-3 left-3 right-3 z-20">
          <div className="flex items-center gap-1.5 rounded-full bg-white/95 backdrop-blur-md border border-slate-200 px-3 py-1.5 shadow-md">
            <Search className="w-4 h-4 text-slate-400 shrink-0 ml-1" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(lang, 'searchPlaceholder')}
              className="flex-1 bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none min-w-0 py-1.5"
            />
            <button
              onClick={handleVoiceSearch}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full text-slate-500"
              aria-label="Voice search"
            >
              <Mic className="w-4 h-4" />
            </button>
            <button
              onClick={() => setLang((l) => (l === 'bn' ? 'en' : 'bn'))}
              className="px-2 py-1 rounded-full bg-slate-100 text-[11px] font-semibold text-slate-700"
            >
              {lang === 'bn' ? 'EN' : 'বাং'}
            </button>
          </div>

          {searchFocused && searchResults.length > 0 && (
            <div className="mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl max-h-64 overflow-y-auto divide-y divide-slate-100">
              {searchResults.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleSelectPlace(item)}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5"
                >
                  <MapPin className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {lang === 'bn' && item.nameBn ? item.nameBn : item.nameEn}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{item.subtitle}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* FLOATING RIGHT MAP CONTROLS (Layers, Compass, GPS, Zoom) */}
        <div className="absolute right-3 top-20 md:top-4 z-20 flex flex-col items-end gap-2">
          <div className="relative">
            <button
              onClick={() => setLayersOpen((o) => !o)}
              className="w-11 h-11 rounded-2xl bg-white border border-slate-200 shadow-md flex items-center justify-center text-slate-700 hover:bg-slate-50"
              title={t(lang, 'layers')}
              aria-label={t(lang, 'layers')}
            >
              <Layers className="w-5 h-5" />
            </button>

            {layersOpen && (
              <div className="absolute right-0 top-13 w-72 bg-white border border-slate-200 rounded-2xl shadow-xl p-3.5 space-y-3 z-30">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">{t(lang, 'layers')}</span>
                  <button
                    onClick={() => setLayersOpen(false)}
                    className="text-slate-400 hover:text-slate-700"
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
                      onClick={() => setBaseLayer(layer.id)}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-medium transition-colors ${
                        baseLayer === layer.id
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {layer.label}
                    </button>
                  ))}
                </div>

                {/* Geographic Boundary & Traffic Overlays */}
                <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
                  <p className="text-[11px] font-medium text-slate-500">
                    {t(lang, 'boundaries')}
                  </p>
                  <label className="flex items-center justify-between py-1 cursor-pointer">
                    <span className="text-slate-700">{t(lang, 'divisionsLayer')}</span>
                    <input
                      type="checkbox"
                      checked={showDivisions}
                      onChange={(e) => setShowDivisions(e.target.checked)}
                      className="accent-emerald-600"
                    />
                  </label>
                  <label className="flex items-center justify-between py-1 cursor-pointer">
                    <span className="text-slate-700">{t(lang, 'districtsLayer')}</span>
                    <input
                      type="checkbox"
                      checked={showDistricts}
                      onChange={(e) => setShowDistricts(e.target.checked)}
                      className="accent-emerald-600"
                    />
                  </label>
                  <label className="flex items-center justify-between py-1 cursor-pointer">
                    <span className="text-slate-700">{t(lang, 'upazilasLayer')}</span>
                    <input
                      type="checkbox"
                      checked={showUpazilas}
                      onChange={(e) => setShowUpazilas(e.target.checked)}
                      className="accent-emerald-600"
                    />
                  </label>
                  <label className="flex items-center justify-between py-1 cursor-pointer">
                    <span className="text-slate-700">{t(lang, 'trafficLayer')}</span>
                    <input
                      type="checkbox"
                      checked={showTraffic}
                      onChange={(e) => setShowTraffic(e.target.checked)}
                      className="accent-emerald-600"
                    />
                  </label>

                  {showTraffic && trafficConfig && !trafficConfig.available && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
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
            onClick={handleLocateMe}
            className="w-11 h-11 rounded-2xl bg-white border border-slate-200 shadow-md flex items-center justify-center text-sky-600 hover:bg-slate-50"
            title={t(lang, 'myLocation')}
            aria-label={t(lang, 'myLocation')}
          >
            <Crosshair className="w-5 h-5" />
          </button>

          {Math.abs(bearing) > 2 && (
            <button
              onClick={() => mapRef.current?.resetNorth()}
              className="w-11 h-11 rounded-2xl bg-white border border-slate-200 shadow-md flex items-center justify-center text-slate-700 hover:bg-slate-50"
              title="Reset North"
              aria-label="Reset North"
            >
              <Globe2 className="w-5 h-5" />
            </button>
          )}

          <div className="hidden md:flex flex-col rounded-2xl bg-white border border-slate-200 shadow-md overflow-hidden">
            <button
              onClick={() => mapRef.current?.zoomIn()}
              className="w-11 h-10 flex items-center justify-center text-slate-700 hover:bg-slate-50 border-b border-slate-100"
              aria-label="Zoom in"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              onClick={() => mapRef.current?.zoomOut()}
              className="w-11 h-10 flex items-center justify-center text-slate-700 hover:bg-slate-50"
              aria-label="Zoom out"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* MOBILE COLLAPSIBLE BOTTOM SHEET FOR DETAILS / DIRECTIONS / TABS */}
        {(mobileSheetExpanded || directionsOpen || activeTab !== 'explore') && (
          <div className="md:hidden fixed left-0 right-0 bottom-14 z-30 max-h-[62vh] bg-white rounded-t-3xl border-t border-slate-200 shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-center py-2 border-b border-slate-100">
              <button
                onClick={() => {
                  setMobileSheetExpanded(false);
                  if (activeTab !== 'explore') setActiveTab('explore');
                }}
                className="w-10 h-1.5 rounded-full bg-slate-300"
                aria-label="Collapse sheet"
              />
            </div>
            <div className="flex-1 overflow-y-auto">
              {directionsOpen ? (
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
                  isNavigating={isNavigating}
                  voiceEnabled={voiceEnabled}
                  currentStepIndex={currentStepIndex}
                  gpsLocation={gpsLocation}
                  reroutingNotice={reroutingNotice}
                  onChangeWaypoints={setWaypoints}
                  onChangeMode={setTravelMode}
                  onSelectRoute={setSelectedRouteIndex}
                  onStartNavigation={handleStartNavigation}
                  onStopNavigation={handleStopNavigation}
                  onToggleVoice={() => setVoiceEnabled((v) => !v)}
                  onClose={() => {
                    handleStopNavigation();
                    setDirectionsOpen(false);
                    setRoutes([]);
                  }}
                />
              ) : selectedPlace && activeTab === 'explore' ? (
                <PlaceDetailSheet
                  lang={lang}
                  place={selectedPlace}
                  onClose={() => {
                    setSelectedPlace(null);
                    setMobileSheetExpanded(false);
                  }}
                  onDirectionsTo={handleDirectionsTo}
                  onSuggestEdit={(p) => {
                    setContributeCoords({ lat: p.lat, lng: p.lng });
                    setContributeTitle(p.nameEn);
                    setActiveTab('contribute');
                  }}
                  onSavedSuccess={() => setSavedRefreshToken((n) => n + 1)}
                />
              ) : activeTab === 'saved' ? (
                <SavedPanel
                  lang={lang}
                  refreshToken={savedRefreshToken}
                  onSelectCoordinate={handleSelectPlace}
                />
              ) : activeTab === 'contribute' ? (
                <ContributePanel
                  lang={lang}
                  categories={categories}
                  prefillCoords={contributeCoords}
                  prefillTitle={contributeTitle}
                />
              ) : activeTab === 'offline' ? (
                <OfflinePanel
                  lang={lang}
                  onSelectRegion={(reg) => {
                    mapRef.current?.fitBBox(reg.bboxJson);
                    setMobileSheetExpanded(false);
                    setActiveTab('explore');
                  }}
                />
              ) : (
                <ProfilePanel
                  lang={lang}
                  onChangeLang={setLang}
                  onOpenAdmin={() => setAdminOpen(true)}
                />
              )}
            </div>
          </div>
        )}

        {/* MOBILE FIXED BOTTOM TAB BAR (14% <= 15% sticky height cap) */}
        <nav className="md:hidden fixed bottom-0 left-0 right-0 h-14 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center">
          {(
            [
              { id: 'explore', icon: Compass, label: t(lang, 'explore') },
              { id: 'saved', icon: Bookmark, label: t(lang, 'saved') },
              { id: 'contribute', icon: MessageSquarePlus, label: t(lang, 'contribute') },
              { id: 'offline', icon: Download, label: t(lang, 'offline') },
              { id: 'profile', icon: UserIcon, label: t(lang, 'profile') },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setDirectionsOpen(false);
                  if (item.id !== 'explore') setMobileSheetExpanded(true);
                }}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                  active ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate max-w-full px-1">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </main>
      </div>

      {adminOpen && <AdminConsole onClose={() => setAdminOpen(false)} />}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BangladeshMapsShell />
    </AuthProvider>
  );
}
