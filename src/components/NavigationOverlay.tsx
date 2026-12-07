import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  CornerUpLeft,
  CornerUpRight,
  MapPin,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Language, RouteAlternative, TravelMode } from '../types/map';
import { formatArrivalTime, formatDistance, formatDuration, t } from '../lib/i18n';
import type { GpsLocationState } from './MapCanvas';

interface NavigationOverlayProps {
  lang: Language;
  route: RouteAlternative;
  mode: TravelMode;
  destinationLabel: string;
  currentStepIndex: number;
  voiceEnabled: boolean;
  reroutingNotice: boolean;
  gpsLocation: GpsLocationState | null;
  onToggleVoice: () => void;
  onExitNavigation: () => void;
}

function getManeuverIcon(maneuverType?: string) {
  const m = (maneuverType || '').toUpperCase();
  if (m.includes('LEFT') || m.includes('UTURN_LEFT')) return CornerUpLeft;
  if (m.includes('RIGHT') || m.includes('UTURN_RIGHT')) return CornerUpRight;
  if (m.includes('ARRIVE') || m.includes('DESTINATION')) return MapPin;
  if (m.includes('TURN')) return ArrowRight;
  if (m.includes('FORK') || m.includes('MERGE')) return ArrowLeft;
  return ArrowUp;
}

export function NavigationOverlay({
  lang,
  route,
  mode,
  destinationLabel,
  currentStepIndex,
  voiceEnabled,
  reroutingNotice,
  gpsLocation,
  onToggleVoice,
  onExitNavigation,
}: NavigationOverlayProps) {
  const [stepsExpanded, setStepsExpanded] = useState(false);

  const step = route.steps[currentStepIndex] || route.steps[0];
  const nextStep = route.steps[currentStepIndex + 1];
  const remainingMeters = route.steps
    .slice(currentStepIndex)
    .reduce((acc, s) => acc + s.distanceMeters, 0);
  const remainingSeconds = route.steps
    .slice(currentStepIndex)
    .reduce((acc, s) => acc + s.durationSeconds, 0);

  const ManeuverIcon = getManeuverIcon(step?.maneuverType);
  const liveSpeedKmh =
    typeof gpsLocation?.speed === 'number' && gpsLocation.speed >= 0
      ? Math.round(gpsLocation.speed * 3.6)
      : null;

  // Derived Bangladesh road speed limit guidance only during driving mode
  const speedLimitKmh =
    mode === 'driving'
      ? (step?.roadName || '').match(/\bN\d+|Highway|Expressway|মহাসড়ক/i)
        ? 80
        : 50
      : null;

  return (
    <>
      {/* TOP TURN-BY-TURN BANNER */}
      <div className="fixed top-3 left-3 right-3 md:left-1/2 md:-translate-x-1/2 md:max-w-xl z-40 pt-safe space-y-2 pointer-events-none">
        <div className="pointer-events-auto rounded-3xl bg-[#007AFF] text-white shadow-2xl shadow-blue-900/20 overflow-hidden">
          <div className="p-4 flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              <ManeuverIcon className="w-7 h-7 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              {reroutingNotice ? (
                <p className="text-xs font-semibold text-blue-100">{t(lang, 'rerouting')}</p>
              ) : (
                step && (
                  <p className="text-xs font-semibold text-blue-100 font-mono-num">
                    {formatDistance(step.distanceMeters, lang)}
                    {step.roadName ? ` · ${step.roadName}` : ''}
                  </p>
                )
              )}
              <h2 className="text-base sm:text-lg font-bold leading-snug mt-0.5 line-clamp-2">
                {lang === 'bn'
                  ? step?.instructionBn || destinationLabel
                  : step?.instructionEn || destinationLabel}
              </h2>
            </div>
            <button
              type="button"
              onClick={onToggleVoice}
              className="min-h-[44px] min-w-[44px] rounded-2xl bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0 transition-colors"
              aria-label={voiceEnabled ? t(lang, 'voiceOn') : t(lang, 'voiceOff')}
            >
              {voiceEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>
          </div>

          {nextStep && (
            <div className="bg-[#0062D1] px-4 py-2 text-xs text-blue-50 flex items-center justify-between gap-2">
              <span className="truncate">
                {lang === 'bn' ? 'পরবর্তী: ' : 'Then: '}
                {lang === 'bn' ? nextStep.instructionBn : nextStep.instructionEn}
              </span>
              <span className="font-mono-num shrink-0">
                {formatDistance(nextStep.distanceMeters, lang)}
              </span>
            </div>
          )}
        </div>

        {/* Speed Limit & Live Speed Indicator (only when available) */}
        {(liveSpeedKmh !== null || speedLimitKmh !== null) && (
          <div className="pointer-events-auto inline-flex items-center gap-2 bg-white/95 backdrop-blur-md border border-slate-200/80 rounded-2xl px-3 py-1.5 shadow-md">
            {speedLimitKmh !== null && (
              <div className="w-9 h-9 rounded-full border-[3px] border-rose-600 bg-white flex flex-col items-center justify-center leading-none">
                <span className="text-xs font-bold text-slate-900 font-mono-num">
                  {speedLimitKmh}
                </span>
              </div>
            )}
            {liveSpeedKmh !== null && (
              <div className="pr-1">
                <p className="text-sm font-bold text-slate-900 font-mono-num leading-none">
                  {liveSpeedKmh}
                </p>
                <p className="text-[10px] font-medium text-slate-500 uppercase">km/h</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM NAVIGATION SUMMARY & EXIT BAR */}
      <div className="fixed bottom-3 left-3 right-3 md:left-1/2 md:-translate-x-1/2 md:max-w-xl z-40 pb-safe space-y-2">
        {stepsExpanded && (
          <div className="bg-white/95 backdrop-blur-xl border border-slate-200/80 rounded-3xl shadow-xl max-h-60 overflow-y-auto divide-y divide-slate-100">
            {route.steps.map((s, idx) => (
              <div
                key={`${idx}-${s.roadName}`}
                className={`px-4 py-3 text-xs flex items-center justify-between gap-3 ${
                  idx === currentStepIndex
                    ? 'bg-blue-50/80 font-semibold text-slate-900'
                    : 'text-slate-600'
                }`}
              >
                <p className="min-w-0 flex-1">
                  {lang === 'bn' ? s.instructionBn : s.instructionEn}
                </p>
                <span className="text-[11px] text-slate-500 font-mono-num shrink-0">
                  {formatDistance(s.distanceMeters, lang)}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="bg-white/95 backdrop-blur-xl border border-slate-200/80 rounded-3xl shadow-2xl px-4 py-3.5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setStepsExpanded((v) => !v)}
            className="min-w-0 flex-1 text-left flex items-center gap-2.5"
          >
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <span className="text-xl font-bold text-slate-900 font-mono-num">
                  {formatDuration(remainingSeconds, lang)}
                </span>
                <span className="text-xs font-medium text-slate-500 font-mono-num">
                  {formatDistance(remainingMeters, lang)}
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {t(lang, 'arrival')}:{' '}
                <span className="font-semibold text-slate-800 font-mono-num">
                  {formatArrivalTime(remainingSeconds, lang)}
                </span>
                {' · '}
                {destinationLabel}
              </p>
            </div>
            {stepsExpanded ? (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          <button
            type="button"
            onClick={onExitNavigation}
            className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 shadow-sm transition-colors active:scale-[0.98]"
          >
            <X className="w-4 h-4" />
            {t(lang, 'stopNav')}
          </button>
        </div>
      </div>
    </>
  );
}
