import { useRef, useState } from 'react';
import {
  Activity,
  Bookmark,
  ChevronRight,
  Compass,
  Navigation,
} from 'lucide-react';
import type { Language, SearchResultItem } from '../types/map';
import { t } from '../lib/i18n';

interface QuickAccessSheetProps {
  lang: Language;
  trafficEnabled: boolean;
  nearbyPlaces: SearchResultItem[];
  onOpenDirections: () => void;
  onOpenNearby: () => void;
  onToggleTraffic: () => void;
  onOpenSaved: () => void;
  onSelectPlace: (place: SearchResultItem) => void;
}

export function QuickAccessSheet({
  lang,
  trafficEnabled,
  nearbyPlaces,
  onOpenDirections,
  onOpenNearby,
  onToggleTraffic,
  onOpenSaved,
  onSelectPlace,
}: QuickAccessSheetProps) {
  const [expanded, setExpanded] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const dragStartYRef = useRef<number | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    dragStartYRef.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragStartYRef.current === null) return;
    const dy = e.clientY - dragStartYRef.current;
    // Clamp drag preview feedback
    setDragOffset(Math.max(-90, Math.min(90, dy)));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragStartYRef.current === null) return;
    const dy = e.clientY - dragStartYRef.current;
    dragStartYRef.current = null;
    setDragOffset(0);
    if (dy < -24) {
      setExpanded(true);
    } else if (dy > 24) {
      setExpanded(false);
    } else {
      setExpanded((prev) => !prev);
    }
  };

  const shortcuts = [
    {
      id: 'directions',
      label: t(lang, 'directions'),
      icon: Navigation,
      iconClass: 'bg-blue-50 text-[#007AFF]',
      active: false,
      onClick: onOpenDirections,
    },
    {
      id: 'nearby',
      label: t(lang, 'nearbyPlaces'),
      icon: Compass,
      iconClass: 'bg-emerald-50 text-emerald-700',
      active: false,
      onClick: onOpenNearby,
    },
    {
      id: 'traffic',
      label: t(lang, 'traffic'),
      icon: Activity,
      iconClass: trafficEnabled ? 'bg-[#007AFF] text-white' : 'bg-amber-50 text-amber-600',
      active: trafficEnabled,
      onClick: onToggleTraffic,
    },
    {
      id: 'saved',
      label: t(lang, 'saved'),
      icon: Bookmark,
      iconClass: 'bg-indigo-50 text-indigo-600',
      active: false,
      onClick: onOpenSaved,
    },
  ];

  return (
    <section
      aria-label={t(lang, 'quickAccess')}
      style={
        dragOffset !== 0
          ? { transform: `translateY(${dragOffset * 0.25}px)` }
          : undefined
      }
      className={`bg-white/95 backdrop-blur-xl border-t md:border border-slate-200/80 shadow-[0_-8px_30px_rgba(15,23,42,0.08)] md:shadow-xl rounded-t-3xl md:rounded-3xl transition-all duration-300 ease-out flex flex-col overflow-hidden ${
        expanded ? 'max-h-[62vh]' : 'max-h-[210px] md:max-h-none'
      }`}
    >
      {/* Drag Handle + Title Row */}
      <div className="px-4 pt-2 pb-2.5 flex flex-col items-center border-b border-slate-100/80 shrink-0">
        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="w-full py-1.5 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing md:cursor-pointer"
          aria-label={expanded ? 'Collapse Quick Access sheet' : 'Expand Quick Access sheet'}
        >
          <span className="w-10 h-1.5 rounded-full bg-slate-300" />
        </button>
        <div className="w-full flex items-center justify-between pt-0.5">
          <h2 className="text-sm font-semibold text-slate-900 tracking-tight">
            {t(lang, 'quickAccess')}
          </h2>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-xs font-medium text-[#007AFF] hover:underline px-1.5 py-0.5 md:hidden"
          >
            {expanded
              ? lang === 'bn'
                ? 'সংক্ষিপ্ত'
                : 'Less'
              : lang === 'bn'
              ? 'আরও দেখুন'
              : 'More'}
          </button>
        </div>
      </div>

      {/* 4 Shortcut Cards */}
      <div className="p-3.5 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-2 gap-2.5 shrink-0">
        {shortcuts.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={card.onClick}
              className={`min-h-[58px] px-3 py-2.5 rounded-2xl border text-left flex items-center gap-2.5 transition-all active:scale-[0.98] ${
                card.active
                  ? 'border-[#007AFF] bg-blue-50/70'
                  : 'border-slate-200/80 bg-[#F8FAFC] hover:bg-white hover:border-slate-300'
              }`}
            >
              <span
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${card.iconClass}`}
              >
                <Icon className="w-4 h-4" />
              </span>
              <span className="text-xs font-semibold text-slate-900 truncate">
                {card.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Expanded Nearby Places Quick List */}
      {(expanded || nearbyPlaces.length > 0) && (
        <div
          className={`px-3.5 pb-4 overflow-y-auto space-y-2 ${
            expanded ? 'block' : 'hidden md:block'
          }`}
        >
          <div className="flex items-center justify-between px-0.5 pt-1">
            <span className="text-xs font-semibold text-slate-500">
              {t(lang, 'nearbyPlaces')}
            </span>
            <button
              type="button"
              onClick={onOpenNearby}
              className="text-xs font-medium text-[#007AFF] hover:underline"
            >
              {lang === 'bn' ? 'সব দেখুন' : 'See all'}
            </button>
          </div>
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white overflow-hidden">
            {nearbyPlaces.slice(0, 5).map((place) => (
              <button
                key={place.id}
                type="button"
                onClick={() => onSelectPlace(place)}
                className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-2 min-h-[52px]"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {lang === 'bn' && place.nameBn ? place.nameBn : place.nameEn}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">{place.subtitle}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
