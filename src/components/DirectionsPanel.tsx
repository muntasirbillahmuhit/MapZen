import { useEffect, useState } from 'react';
import {
  ArrowUpDown,
  Bike,
  Car,
  Crosshair,
  Footprints,
  Navigation,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  Language,
  RouteAlternative,
  SearchResultItem,
  TravelMode,
} from '../types/map';
import { formatDistance, formatDuration, t } from '../lib/i18n';

export interface WaypointEntry {
  id: string;
  label: string;
  lat: number | null;
  lng: number | null;
}

interface DirectionsPanelProps {
  lang: Language;
  waypoints: WaypointEntry[];
  mode: TravelMode;
  routes: RouteAlternative[];
  selectedRouteIndex: number;
  routingProvider: string | null;
  routingError: string | null;
  routeWarning?: string | null;
  loadingRoute: boolean;
  isNavigating: boolean;
  voiceEnabled: boolean;
  currentStepIndex: number;
  gpsLocation: { lat: number; lng: number } | null;
  reroutingNotice: boolean;
  onChangeWaypoints: (next: WaypointEntry[]) => void;
  onChangeMode: (mode: TravelMode) => void;
  onSelectRoute: (idx: number) => void;
  onStartNavigation: () => void;
  onStopNavigation: () => void;
  onToggleVoice: () => void;
  onClose: () => void;
}

export function DirectionsPanel({
  lang,
  waypoints,
  mode,
  routes,
  selectedRouteIndex,
  routingProvider,
  routingError,
  routeWarning,
  loadingRoute,
  isNavigating,
  voiceEnabled,
  currentStepIndex,
  gpsLocation,
  reroutingNotice,
  onChangeWaypoints,
  onChangeMode,
  onSelectRoute,
  onStartNavigation,
  onStopNavigation,
  onToggleVoice,
  onClose,
}: DirectionsPanelProps) {
  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<SearchResultItem[]>([]);

  const activeWaypoint = waypoints.find((w) => w.id === activeFieldId);
  const queryText = activeWaypoint?.label || '';

  useEffect(() => {
    if (!activeFieldId || queryText.trim().length < 2 || activeWaypoint?.lat !== null) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/v1/search?q=${encodeURIComponent(queryText)}&lang=${lang}&limit=6`
        );
        const data = await res.json().catch(() => ({}));
        if (res.status === 429 || data?.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (res.ok) {
          setSuggestions(data.results || []);
        }
      } catch {
        setSuggestions([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [activeFieldId, queryText, activeWaypoint?.lat, lang]);

  const updateWaypoint = (id: string, patch: Partial<WaypointEntry>) => {
    onChangeWaypoints(
      waypoints.map((w) => (w.id === id ? { ...w, ...patch } : w))
    );
  };

  const handleUseGps = (id: string) => {
    if (gpsLocation) {
      updateWaypoint(id, {
        label: t(lang, 'myLocation'),
        lat: gpsLocation.lat,
        lng: gpsLocation.lng,
      });
      setActiveFieldId(null);
      return;
    }
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition((pos) => {
        updateWaypoint(id, {
          label: t(lang, 'myLocation'),
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setActiveFieldId(null);
      });
    }
  };

  const handleSwapEndpoints = () => {
    if (waypoints.length < 2) return;
    const copy = [...waypoints];
    const first = copy[0];
    copy[0] = copy[copy.length - 1];
    copy[copy.length - 1] = first;
    onChangeWaypoints(copy);
  };

  const handleAddStop = () => {
    if (waypoints.length >= 5) return;
    const newStop: WaypointEntry = {
      id: `stop-${Date.now()}`,
      label: '',
      lat: null,
      lng: null,
    };
    const next = [...waypoints];
    next.splice(next.length - 1, 0, newStop);
    onChangeWaypoints(next);
  };

  const activeRoute = routes[selectedRouteIndex];

  // Active Turn-by-Turn Navigation Banner
  if (isNavigating && activeRoute) {
    const step = activeRoute.steps[currentStepIndex] || activeRoute.steps[0];
    const remainingMeters = activeRoute.steps
      .slice(currentStepIndex)
      .reduce((acc, s) => acc + s.distanceMeters, 0);
    const remainingSeconds = activeRoute.steps
      .slice(currentStepIndex)
      .reduce((acc, s) => acc + s.durationSeconds, 0);

    return (
      <div className="bg-white flex flex-col h-full">
        <div className="p-4 bg-emerald-700 text-white space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-emerald-100">
              {reroutingNotice ? t(lang, 'rerouting') : routingProvider}
            </span>
            <button
              onClick={onToggleVoice}
              className="px-2.5 py-1 rounded-lg bg-emerald-800/80 hover:bg-emerald-900 text-xs flex items-center gap-1"
            >
              {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              {voiceEnabled ? t(lang, 'voiceOn') : t(lang, 'voiceOff')}
            </button>
          </div>
          <p className="text-base font-semibold leading-snug">
            {lang === 'bn' ? step?.instructionBn : step?.instructionEn}
          </p>
          {step && (
            <p className="text-xs text-emerald-100 font-mono-num">
              {formatDistance(step.distanceMeters, lang)} · {step.roadName || 'Route'}
            </p>
          )}
        </div>

        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <p className="text-lg font-bold text-slate-900 font-mono-num">
              {formatDuration(remainingSeconds, lang)}
            </p>
            <p className="text-xs text-slate-500 font-mono-num">
              {formatDistance(remainingMeters, lang)} remaining
            </p>
          </div>
          <button
            onClick={onStopNavigation}
            className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
          >
            {t(lang, 'stopNav')}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {activeRoute.steps.map((s, idx) => (
            <div
              key={`${idx}-${s.roadName}`}
              className={`px-4 py-3 text-xs ${
                idx === currentStepIndex ? 'bg-emerald-50 font-semibold text-emerald-950' : 'text-slate-700'
              }`}
            >
              <p>{lang === 'bn' ? s.instructionBn : s.instructionEn}</p>
              <p className="text-slate-400 font-mono-num mt-0.5">
                {formatDistance(s.distanceMeters, lang)} · {formatDuration(s.durationSeconds, lang)}
              </p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white flex flex-col h-full overflow-hidden">
      {/* Header + Mode Selector */}
      <div className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'driving', icon: Car, label: t(lang, 'driving') },
                { id: 'walking', icon: Footprints, label: t(lang, 'walking') },
                { id: 'cycling', icon: Bike, label: t(lang, 'cycling') },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onChangeMode(item.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-emerald-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
          <button
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full hover:bg-slate-100 text-slate-500"
            aria-label="Close directions"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Waypoint Inputs */}
        <div className="space-y-2 relative">
          {waypoints.map((wp, idx) => (
            <div key={wp.id} className="flex items-center gap-1.5">
              <span className="w-5 text-center text-[11px] font-semibold text-slate-400 font-mono-num shrink-0">
                {idx === 0 ? 'A' : idx === waypoints.length - 1 ? 'B' : idx}
              </span>
              <input
                type="text"
                value={wp.label}
                onFocus={() => setActiveFieldId(wp.id)}
                onChange={(e) =>
                  updateWaypoint(wp.id, { label: e.target.value, lat: null, lng: null })
                }
                placeholder={
                  idx === 0 ? t(lang, 'originPlaceholder') : t(lang, 'destPlaceholder')
                }
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-600"
              />
              {idx === 0 && (
                <button
                  type="button"
                  onClick={() => handleUseGps(wp.id)}
                  title={t(lang, 'useGps')}
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-100 text-sky-600"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                </button>
              )}
              {waypoints.length > 2 && idx > 0 && idx < waypoints.length - 1 && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeWaypoints(waypoints.filter((item) => item.id !== wp.id))
                  }
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600"
                  aria-label="Remove stop"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={handleAddStop}
              disabled={waypoints.length >= 5}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800 flex items-center gap-1 disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(lang, 'addStop')}
            </button>
            <button
              type="button"
              onClick={handleSwapEndpoints}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              Swap
            </button>
          </div>

          {/* Autocomplete dropdown for active waypoint */}
          {activeFieldId && suggestions.length > 0 && (
            <div className="absolute left-5 right-0 top-full mt-1 z-30 bg-white border border-slate-200 rounded-xl shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-100">
              {suggestions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    updateWaypoint(activeFieldId, {
                      label: lang === 'bn' && item.nameBn ? item.nameBn : item.nameEn,
                      lat: item.lat,
                      lng: item.lng,
                    });
                    setActiveFieldId(null);
                    setSuggestions([]);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50"
                >
                  <p className="text-xs font-medium text-slate-900 truncate">
                    {lang === 'bn' && item.nameBn ? item.nameBn : item.nameEn}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">{item.subtitle}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Route Results & Turn-by-Turn */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {loadingRoute && (
          <p className="text-xs text-slate-500">
            {lang === 'bn' ? 'রুট হিসাব করা হচ্ছে...' : 'Calculating route...'}
          </p>
        )}

        {routingError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {routingError}
          </div>
        )}

        {routes.length > 0 && (
          <>
            <div className="space-y-2">
              {routes.map((route, idx) => {
                const selected = idx === selectedRouteIndex;
                return (
                  <button
                    key={route.id}
                    onClick={() => onSelectRoute(idx)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      selected
                        ? 'border-emerald-600 bg-emerald-50/70'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 font-mono-num">
                        {formatDuration(route.durationSeconds, lang)}
                      </span>
                      <span className="text-xs font-medium text-slate-600 font-mono-num">
                        {formatDistance(route.distanceMeters, lang)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 truncate">
                      {route.summary || `Route ${idx + 1}`}
                    </p>
                  </button>
                );
              })}
            </div>

            {activeRoute && (
              <div className="pt-1 space-y-3">
                <div className="flex items-center gap-2">
                  <button
                    onClick={onStartNavigation}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    {t(lang, 'startNav')}
                  </button>
                  <button
                    onClick={onToggleVoice}
                    className="py-2.5 px-3 rounded-xl border border-slate-200 text-xs text-slate-700 flex items-center gap-1"
                  >
                    {voiceEnabled ? (
                      <Volume2 className="w-4 h-4 text-emerald-700" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-slate-400" />
                    )}
                  </button>
                </div>

                {routingProvider && (
                  <p className="text-[11px] text-slate-400">
                    Routing engine: {routingProvider}
                  </p>
                )}

                {routeWarning && (
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                    {routeWarning}
                  </div>
                )}

                <div className="divide-y divide-slate-100 border-t border-slate-100">
                  {activeRoute.steps.map((step, i) => (
                    <div key={`${i}-${step.roadName}`} className="py-2.5 text-xs">
                      <p className="text-slate-800 font-medium">
                        {lang === 'bn' ? step.instructionBn : step.instructionEn}
                      </p>
                      <p className="text-slate-400 font-mono-num mt-0.5">
                        {formatDistance(step.distanceMeters, lang)} ·{' '}
                        {formatDuration(step.durationSeconds, lang)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
