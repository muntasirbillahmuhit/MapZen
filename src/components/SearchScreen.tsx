import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Clock,
  Compass,
  Hotel,
  Landmark,
  Loader2,
  MapPin,
  Mic,
  Search,
  ShoppingBag,
  Sparkles,
  Stethoscope,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import type { Language, SearchResultItem } from '../types/map';
import { formatDistance, t } from '../lib/i18n';
import { useAuth } from '../lib/auth-context';

interface AutocompletePrediction {
  placeId: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
  types: string[];
  distanceMeters: number | null;
}

interface SearchHistoryEntry {
  id: string | number;
  query: string;
  lat: number | null;
  lng: number | null;
  createdAt?: string;
}

const LOCAL_HISTORY_KEY = 'mapzen_recent_searches_v1';

function loadLocalHistory(): SearchHistoryEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function saveLocalSearchHistory(entry: { query: string; lat: number | null; lng: number | null }) {
  try {
    const existing = loadLocalHistory().filter(
      (item) => item.query.toLowerCase() !== entry.query.toLowerCase()
    );
    const next: SearchHistoryEntry[] = [
      { id: `local-${Date.now()}`, query: entry.query, lat: entry.lat, lng: entry.lng },
      ...existing,
    ].slice(0, 8);
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

interface SearchScreenProps {
  lang: Language;
  query: string;
  popularPlaces: SearchResultItem[];
  centerPoint: { lat: number; lng: number };
  listeningVoice: boolean;
  onChangeQuery: (next: string) => void;
  onVoiceSearch: () => void;
  onSelectPlace: (place: SearchResultItem) => void;
  onSelectCategory: (slug: string) => void;
  onClose: () => void;
}

export function SearchScreen({
  lang,
  query,
  popularPlaces,
  centerPoint,
  listeningVoice,
  onChangeQuery,
  onVoiceSearch,
  onSelectPlace,
  onSelectCategory,
  onClose,
}: SearchScreenProps) {
  const { firebaseUser, authFetch } = useAuth();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sessionTokenRef = useRef<string>(
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const [loading, setLoading] = useState(false);
  const [resolvingPlaceId, setResolvingPlaceId] = useState<string | null>(null);
  const [predictions, setPredictions] = useState<AutocompletePrediction[]>([]);
  const [catalogResults, setCatalogResults] = useState<SearchResultItem[]>([]);
  const [recentSearches, setRecentSearches] = useState<SearchHistoryEntry[]>([]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Load recent search history (authenticated server history + local recents)
  useEffect(() => {
    let active = true;
    const local = loadLocalHistory();
    setRecentSearches(local);

    if (firebaseUser) {
      void authFetch('/api/v1/history')
        .then((r) => (r.ok ? r.json() : { history: [] }))
        .then((data) => {
          if (!active) return;
          const serverItems: SearchHistoryEntry[] = Array.isArray(data?.history)
            ? data.history
            : [];
          const merged = [...serverItems];
          for (const item of local) {
            if (!merged.some((m) => m.query.toLowerCase() === item.query.toLowerCase())) {
              merged.push(item);
            }
          }
          setRecentSearches(merged.slice(0, 10));
        })
        .catch(() => {
          // Keep local recents
        });
    }

    return () => {
      active = false;
    };
  }, [firebaseUser, authFetch]);

  // Debounced Places Autocomplete + Bangladesh Catalog Search
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setPredictions([]);
      setCatalogResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const [acRes, searchRes] = await Promise.all([
          fetch(
            `/api/v1/places/autocomplete?q=${encodeURIComponent(q)}&lang=${lang}&lat=${centerPoint.lat}&lng=${centerPoint.lng}&sessionToken=${encodeURIComponent(sessionTokenRef.current)}`,
            { signal: controller.signal }
          ),
          authFetch(
            `/api/v1/search?q=${encodeURIComponent(q)}&lang=${lang}&limit=8`,
            { signal: controller.signal }
          ),
        ]);

        const acData = await acRes.json().catch(() => ({}));
        const searchData = await searchRes.json().catch(() => ({}));

        if (
          acRes.status === 429 ||
          searchRes.status === 429 ||
          acData?.quotaExceeded ||
          searchData?.quotaExceeded
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }

        setPredictions(Array.isArray(acData?.suggestions) ? acData.suggestions : []);
        setCatalogResults(Array.isArray(searchData?.results) ? searchData.results : []);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setPredictions([]);
          setCatalogResults([]);
        }
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, lang, centerPoint.lat, centerPoint.lng, authFetch]);

  const handleSelectPrediction = async (pred: AutocompletePrediction) => {
    setResolvingPlaceId(pred.placeId);
    try {
      const res = await fetch(
        `/api/v1/places/details/${encodeURIComponent(pred.placeId)}?lang=${lang}&sessionToken=${encodeURIComponent(sessionTokenRef.current)}`
      );
      const data = await res.json().catch(() => ({}));
      if (res.status === 429 || data?.quotaExceeded) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      if (res.ok && data?.place) {
        const place = data.place as SearchResultItem;
        saveLocalSearchHistory({
          query: pred.mainText || place.nameEn,
          lat: place.lat,
          lng: place.lng,
        });
        if (firebaseUser) {
          void authFetch(
            `/api/v1/search?q=${encodeURIComponent(pred.mainText || place.nameEn)}&lang=${lang}&record=1`
          );
        }
        sessionTokenRef.current =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        onSelectPlace(place);
      }
    } finally {
      setResolvingPlaceId(null);
    }
  };

  const handleSelectCatalog = (item: SearchResultItem) => {
    const label = lang === 'bn' && item.nameBn ? item.nameBn : item.nameEn;
    saveLocalSearchHistory({ query: label, lat: item.lat, lng: item.lng });
    if (firebaseUser) {
      void authFetch(`/api/v1/search?q=${encodeURIComponent(label)}&lang=${lang}&record=1`);
    }
    onSelectPlace(item);
  };

  const handleClearRecent = async () => {
    try {
      localStorage.removeItem(LOCAL_HISTORY_KEY);
    } catch {
      // Ignore
    }
    setRecentSearches([]);
    if (firebaseUser) {
      await authFetch('/api/v1/history', { method: 'DELETE' });
    }
  };

  const quickCategories = useMemo(
    () => [
      { slug: 'all', label: t(lang, 'catNearby'), icon: Compass, tint: 'text-[#007AFF] bg-blue-50' },
      { slug: 'restaurant', label: t(lang, 'catRestaurants'), icon: Utensils, tint: 'text-orange-600 bg-orange-50' },
      { slug: 'hotel', label: t(lang, 'catHotels'), icon: Hotel, tint: 'text-indigo-600 bg-indigo-50' },
      { slug: 'shopping_center', label: t(lang, 'catShopping'), icon: ShoppingBag, tint: 'text-pink-600 bg-pink-50' },
      { slug: 'hospital', label: t(lang, 'catHospitals'), icon: Stethoscope, tint: 'text-rose-600 bg-rose-50' },
      { slug: 'atm', label: t(lang, 'catAtms'), icon: Building2, tint: 'text-emerald-700 bg-emerald-50' },
    ],
    [lang]
  );

  const hasQuery = query.trim().length >= 2;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#F5F6F8] flex flex-col"
      role="dialog"
      aria-label="Search Bangladesh places and addresses"
    >
      {/* Top Search Bar */}
      <header className="bg-white border-b border-slate-200/80 px-3 sm:px-6 py-3 pt-safe">
        <div className="max-w-3xl mx-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
            aria-label="Back to map"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="flex-1 flex items-center gap-2 rounded-2xl bg-[#F5F6F8] border border-slate-200/80 px-3.5 py-2 focus-within:bg-white focus-within:border-[#007AFF] focus-within:shadow-sm transition-all">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => onChangeQuery(e.target.value)}
              placeholder={t(lang, 'searchPlaceholder')}
              className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none min-w-0 py-1"
            />
            {loading && <Loader2 className="w-4 h-4 text-[#007AFF] animate-spin shrink-0" />}
            {query && (
              <button
                type="button"
                onClick={() => onChangeQuery('')}
                className="min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
                aria-label={t(lang, 'clear')}
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onVoiceSearch}
              className={`min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center transition-colors ${
                listeningVoice
                  ? 'bg-rose-100 text-rose-600'
                  : 'text-slate-500 hover:bg-slate-200/70'
              }`}
              aria-label="Voice search"
            >
              <Mic className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
        <div className="max-w-3xl mx-auto space-y-6">
          {hasQuery ? (
            <>
              {/* Live Places Autocomplete Suggestions */}
              {predictions.length > 0 && (
                <section className="space-y-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 px-1">
                    {t(lang, 'searchSuggestions')}
                  </h2>
                  <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs divide-y divide-slate-100 overflow-hidden">
                    {predictions.map((pred) => {
                      const busy = resolvingPlaceId === pred.placeId;
                      return (
                        <button
                          key={pred.placeId}
                          type="button"
                          onClick={() => handleSelectPrediction(pred)}
                          className="w-full px-4 py-3.5 text-left hover:bg-slate-50 flex items-center gap-3 transition-colors min-h-[56px]"
                        >
                          <div className="w-9 h-9 rounded-full bg-blue-50 text-[#007AFF] flex items-center justify-center shrink-0">
                            {busy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <MapPin className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {pred.mainText}
                            </p>
                            <p className="text-xs text-slate-500 truncate mt-0.5">
                              {pred.secondaryText}
                            </p>
                          </div>
                          {pred.distanceMeters !== null && (
                            <span className="text-xs font-medium text-slate-500 font-mono-num shrink-0">
                              {formatDistance(pred.distanceMeters, lang)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Verified Bangladesh Catalog & Place Matches */}
              {catalogResults.length > 0 && (
                <section className="space-y-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 px-1">
                    {t(lang, 'appName')} · Bangladesh
                  </h2>
                  <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs divide-y divide-slate-100 overflow-hidden">
                    {catalogResults.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectCatalog(item)}
                        className="w-full px-4 py-3.5 text-left hover:bg-slate-50 flex items-center gap-3 transition-colors min-h-[56px]"
                      >
                        <div className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                          <Landmark className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {lang === 'bn' && item.nameBn ? item.nameBn : item.nameEn}
                          </p>
                          <p className="text-xs text-slate-500 truncate mt-0.5">{item.subtitle}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {!loading && predictions.length === 0 && catalogResults.length === 0 && (
                <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center space-y-1.5">
                  <p className="text-sm font-medium text-slate-800">
                    {lang === 'bn' ? 'কোনো ফলাফল পাওয়া যায়নি' : 'No matching places found'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {lang === 'bn'
                      ? 'অন্য কোনো স্থান, জেলা বা ঠিকানা লিখে চেষ্টা করুন।'
                      : 'Try searching a landmark, road, district, or upazila in Bangladesh.'}
                  </p>
                </div>
              )}
            </>
          ) : (
            <>
              {/* Nearby Categories Grid */}
              <section className="space-y-2.5">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 px-1">
                  {t(lang, 'nearbyTitle')}
                </h2>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                  {quickCategories.map((cat) => {
                    const Icon = cat.icon;
                    return (
                      <button
                        key={cat.slug}
                        type="button"
                        onClick={() => {
                          onSelectCategory(cat.slug);
                          onClose();
                        }}
                        className="bg-white hover:bg-slate-50 border border-slate-200/80 rounded-2xl p-3 flex flex-col items-center justify-center gap-2 text-center shadow-xs transition-all active:scale-[0.98] min-h-[82px]"
                      >
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center ${cat.tint}`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <span className="text-xs font-medium text-slate-800 truncate max-w-full">
                          {cat.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Recent Searches */}
              {recentSearches.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      {t(lang, 'recentSearches')}
                    </h2>
                    <button
                      type="button"
                      onClick={handleClearRecent}
                      className="text-xs font-medium text-[#007AFF] hover:underline flex items-center gap-1 py-1 px-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t(lang, 'clearHistory')}
                    </button>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs divide-y divide-slate-100 overflow-hidden">
                    {recentSearches.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (item.lat !== null && item.lng !== null) {
                            onSelectPlace({
                              id: `recent-${item.id}`,
                              source: 'database',
                              type: 'place',
                              category: 'search',
                              nameEn: item.query,
                              nameBn: null,
                              subtitle: lang === 'bn' ? 'সাম্প্রতিক অনুসন্ধান' : 'Recent search',
                              lat: item.lat,
                              lng: item.lng,
                            });
                          } else {
                            onChangeQuery(item.query);
                          }
                        }}
                        className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center gap-3 min-h-[52px]"
                      >
                        <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                        <span className="text-sm font-medium text-slate-800 truncate flex-1">
                          {item.query}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Popular Destinations */}
              {popularPlaces.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 px-1">
                    {t(lang, 'popularDestinations')}
                  </h2>
                  <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs divide-y divide-slate-100 overflow-hidden">
                    {popularPlaces.slice(0, 8).map((place) => (
                      <button
                        key={place.id}
                        type="button"
                        onClick={() => handleSelectCatalog(place)}
                        className="w-full px-4 py-3.5 text-left hover:bg-slate-50 flex items-center gap-3 min-h-[58px]"
                      >
                        <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                          <Sparkles className="w-4 h-4 text-emerald-600" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {lang === 'bn' && place.nameBn ? place.nameBn : place.nameEn}
                          </p>
                          <p className="text-xs text-slate-500 truncate mt-0.5">{place.subtitle}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
