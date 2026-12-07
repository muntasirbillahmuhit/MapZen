import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Clock,
  Download,
  HardDrive,
  LogIn,
  LogOut,
  MapPin,
  Pause,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  ContributionItem,
  Language,
  OfflineRegionItem,
  PlaceCategory,
  SavedLocationItem,
  SearchResultItem,
} from '../types/map';
import { t } from '../lib/i18n';
import { useAuth } from '../lib/auth-context';
import {
  deleteDownloadedRegion,
  downloadOfflineRegion,
  estimateStorageUsage,
  listDownloadedRegions,
  type DownloadedRegionRecord,
} from '../lib/offline-cache';

/* -------------------- SAVED & HISTORY -------------------- */
export function SavedPanel({
  lang,
  refreshToken,
  onSelectCoordinate,
}: {
  lang: Language;
  refreshToken: number;
  onSelectCoordinate: (item: SearchResultItem) => void;
}) {
  const { firebaseUser, signIn, authFetch } = useAuth();
  const [saved, setSaved] = useState<SavedLocationItem[]>([]);
  const [history, setHistory] = useState<
    Array<{ id: number; query: string; lat: number | null; lng: number | null; createdAt: string }>
  >([]);
  const [activeList, setActiveList] = useState('All');
  const [loading, setLoading] = useState(false);

  const loadData = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const [sRes, hRes] = await Promise.all([
        authFetch('/api/v1/saved'),
        authFetch('/api/v1/history'),
      ]);
      if (sRes.ok) setSaved((await sRes.json()).saved || []);
      if (hRes.ok) setHistory((await hRes.json()).history || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [firebaseUser, refreshToken]);

  if (!firebaseUser) {
    return (
      <div className="p-5 space-y-3 text-center">
        <Bookmark className="w-8 h-8 text-slate-300 mx-auto" />
        <p className="text-sm font-medium text-slate-800">{t(lang, 'saved')}</p>
        <p className="text-xs text-slate-500">{t(lang, 'signInRequired')}</p>
        <button
          onClick={signIn}
          className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-2"
        >
          <LogIn className="w-4 h-4" />
          {t(lang, 'signInGoogle')}
        </button>
      </div>
    );
  }

  const lists = ['All', ...Array.from(new Set(saved.map((s) => s.listName)))];
  const filtered = activeList === 'All' ? saved : saved.filter((s) => s.listName === activeList);

  const handleDeleteSaved = async (id: number) => {
    const res = await authFetch(`/api/v1/saved/${id}`, { method: 'DELETE' });
    if (res.ok) setSaved((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearHistory = async () => {
    const res = await authFetch('/api/v1/history', { method: 'DELETE' });
    if (res.ok) setHistory([]);
  };

  return (
    <div className="p-4 space-y-5 overflow-y-auto h-full">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">{t(lang, 'saved')}</h3>
          <span className="text-xs text-slate-500 font-mono-num">{filtered.length}</span>
        </div>

        {lists.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {lists.map((listName) => (
              <button
                key={listName}
                onClick={() => setActiveList(listName)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  activeList === listName
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                {listName}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <p className="text-xs text-slate-400">Loading saved locations...</p>
        ) : filtered.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">{t(lang, 'noSavedYet')}</p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="p-3 bg-white hover:bg-slate-50 flex items-center justify-between gap-2"
              >
                <button
                  onClick={() =>
                    onSelectCoordinate({
                      id: `saved-${item.id}`,
                      source: 'database',
                      type: 'place',
                      category: item.category,
                      nameEn: item.title,
                      nameBn: item.nameBn,
                      subtitle: item.address || item.listName,
                      lat: item.lat,
                      lng: item.lng,
                      verified: true,
                    })
                  }
                  className="text-left min-w-0 flex-1"
                >
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {lang === 'bn' && item.nameBn ? item.nameBn : item.title}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">
                    {item.listName} · {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
                  </p>
                </button>
                <button
                  onClick={() => handleDeleteSaved(item.id)}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  aria-label="Remove saved place"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Search History */}
      <div className="space-y-2 pt-2 border-t border-slate-200">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">{t(lang, 'recentSearches')}</h3>
          {history.length > 0 && (
            <button
              onClick={handleClearHistory}
              className="text-xs text-rose-600 hover:underline"
            >
              {t(lang, 'clearHistory')}
            </button>
          )}
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500">
            {lang === 'bn' ? 'কোনো সাম্প্রতিক অনুসন্ধান নেই।' : 'No recent searches recorded.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {history.map((h) => (
              <button
                key={h.id}
                onClick={() => {
                  if (h.lat !== null && h.lng !== null) {
                    onSelectCoordinate({
                      id: `hist-${h.id}`,
                      source: 'database',
                      type: 'place',
                      category: 'search',
                      nameEn: h.query,
                      nameBn: null,
                      subtitle: 'Recent search',
                      lat: h.lat,
                      lng: h.lng,
                    });
                  }
                }}
                className="w-full py-2.5 flex items-center gap-2.5 text-left hover:bg-slate-50 px-1 rounded-lg"
              >
                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="text-xs text-slate-700 truncate flex-1">{h.query}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------- COMMUNITY CONTRIBUTIONS -------------------- */
export function ContributePanel({
  lang,
  categories,
  prefillCoords,
  prefillTitle,
}: {
  lang: Language;
  categories: PlaceCategory[];
  prefillCoords: { lat: number; lng: number } | null;
  prefillTitle?: string;
}) {
  const { firebaseUser, signIn, authFetch } = useAuth();
  const [type, setType] = useState<'new_place' | 'missing_road' | 'correction' | 'closed_business'>('new_place');
  const [titleEn, setTitleEn] = useState(prefillTitle || '');
  const [titleBn, setTitleBn] = useState('');
  const [category, setCategory] = useState('landmark');
  const [address, setAddress] = useState('');
  const [lat, setLat] = useState(prefillCoords?.lat?.toFixed(6) || '23.810300');
  const [lng, setLng] = useState(prefillCoords?.lng?.toFixed(6) || '90.412500');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [mine, setMine] = useState<ContributionItem[]>([]);

  useEffect(() => {
    if (prefillCoords) {
      setLat(prefillCoords.lat.toFixed(6));
      setLng(prefillCoords.lng.toFixed(6));
    }
    if (prefillTitle) setTitleEn(prefillTitle);
  }, [prefillCoords, prefillTitle]);

  const loadMine = async () => {
    if (!firebaseUser) return;
    const res = await authFetch('/api/v1/contributions');
    if (res.ok) setMine((await res.json()).contributions || []);
  };

  useEffect(() => {
    void loadMine();
  }, [firebaseUser]);

  if (!firebaseUser) {
    return (
      <div className="p-5 space-y-3 text-center">
        <MapPin className="w-8 h-8 text-slate-300 mx-auto" />
        <p className="text-sm font-medium text-slate-800">{t(lang, 'contribute')}</p>
        <p className="text-xs text-slate-500">
          {lang === 'bn'
            ? 'নতুন স্থান যোগ বা সংশোধনী জমা দিতে সাইন ইন করুন। সমস্ত অবদান অনুমোদনের পর ম্যাপে যুক্ত হয়।'
            : 'Sign in to suggest places, report missing roads, or correct details. All submissions are moderated before publishing.'}
        </p>
        <button
          onClick={signIn}
          className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-2"
        >
          <LogIn className="w-4 h-4" />
          {t(lang, 'signInGoogle')}
        </button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/v1/contributions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          titleEn,
          titleBn: titleBn || null,
          category,
          address,
          lat: Number(lat),
          lng: Number(lng),
          description,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error || 'Failed to submit');
      } else {
        setFeedback(
          lang === 'bn'
            ? 'আপনার তথ্য যাচাইয়ের জন্য জমা হয়েছে।'
            : 'Submitted for moderator review. Thank you for improving MapZen.'
        );
        setTitleEn('');
        setTitleBn('');
        setDescription('');
        await loadMine();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-4 space-y-4 overflow-y-auto h-full">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">{t(lang, 'suggestEdit')}</h3>
        <p className="text-xs text-slate-500 mt-0.5">
          {lang === 'bn'
            ? 'ম্যাপে ক্লিক করে অথবা স্থানাঙ্ক লিখে তথ্য পাঠান।'
            : 'Tap anywhere on the map to populate coordinates, then submit for moderation.'}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
          {(
            [
              { id: 'new_place', label: 'New Place' },
              { id: 'missing_road', label: 'Missing Road' },
              { id: 'correction', label: 'Correction' },
              { id: 'closed_business', label: 'Closed Place' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setType(opt.id)}
              className={`py-1.5 px-2 rounded-lg text-xs font-medium transition-colors ${
                type === opt.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          required
          value={titleEn}
          onChange={(e) => setTitleEn(e.target.value)}
          placeholder="Place or road name (English)"
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-emerald-600"
        />

        <input
          type="text"
          value={titleBn}
          onChange={(e) => setTitleBn(e.target.value)}
          placeholder="স্থানের নাম (বাংলা - ঐচ্ছিক)"
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-emerald-600"
        />

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
        >
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.nameEn} ({c.nameBn})
            </option>
          ))}
        </select>

        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            step="0.000001"
            required
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            placeholder="Latitude"
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono-num"
          />
          <input
            type="number"
            step="0.000001"
            required
            value={lng}
            onChange={(e) => setLng(e.target.value)}
            placeholder="Longitude"
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono-num"
          />
        </div>

        <input
          type="text"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Road, Upazila, District"
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
        />

        <textarea
          required
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe the update or landmark details..."
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
        />

        {feedback && (
          <p className="text-xs px-3 py-2 rounded-lg bg-emerald-50 text-emerald-800">{feedback}</p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
        >
          {submitting ? 'Submitting...' : t(lang, 'submit')}
        </button>
      </form>

      {mine.length > 0 && (
        <div className="pt-3 border-t border-slate-200 space-y-2">
          <h4 className="text-xs font-semibold text-slate-800">My Submissions ({mine.length})</h4>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {mine.map((c) => (
              <div key={c.id} className="p-2.5 text-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 truncate">{c.titleEn}</p>
                  <p className="text-[11px] text-slate-500 capitalize">
                    {c.type.replace(/_/g, ' ')} · {c.status}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------- OFFLINE MAPS MANAGER -------------------- */
export function OfflinePanel({
  lang,
  onSelectRegion,
}: {
  lang: Language;
  onSelectRegion: (region: OfflineRegionItem) => void;
}) {
  const [regions, setRegions] = useState<OfflineRegionItem[]>([]);
  const [downloaded, setDownloaded] = useState<Map<string, DownloadedRegionRecord>>(new Map());
  const [progressMap, setProgressMap] = useState<Record<string, number>>({});
  const [storage, setStorage] = useState<{ usedMb: number; quotaMb: number } | null>(null);
  const controllersRef = useRef<Record<string, AbortController>>({});

  const refreshLocal = async () => {
    const [localList, est] = await Promise.all([
      listDownloadedRegions(),
      estimateStorageUsage(),
    ]);
    setDownloaded(new Map(localList.map((r) => [r.slug, r])));
    setStorage(est);
  };

  useEffect(() => {
    fetch('/api/v1/offline/regions')
      .then((r) => (r.ok ? r.json() : { regions: [] }))
      .then((d) => setRegions(d.regions || []));
    void refreshLocal();
  }, []);

  const handleDownload = async (reg: OfflineRegionItem) => {
    const controller = new AbortController();
    controllersRef.current[reg.slug] = controller;
    setProgressMap((prev) => ({ ...prev, [reg.slug]: 1 }));
    try {
      await downloadOfflineRegion(
        reg,
        (pct) => setProgressMap((prev) => ({ ...prev, [reg.slug]: pct })),
        controller.signal
      );
      await refreshLocal();
    } catch {
      // Aborted/paused cleanly
    } finally {
      setProgressMap((prev) => {
        const next = { ...prev };
        delete next[reg.slug];
        return next;
      });
      delete controllersRef.current[reg.slug];
    }
  };

  const handlePause = (slug: string) => {
    controllersRef.current[slug]?.abort();
  };

  const handleDelete = async (slug: string) => {
    await deleteDownloadedRegion(slug);
    await refreshLocal();
  };

  return (
    <div className="p-4 space-y-4 overflow-y-auto h-full">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">{t(lang, 'offlineTitle')}</h3>
        <p className="text-xs text-slate-500 mt-0.5">{t(lang, 'offlineSubtitle')}</p>
        {storage && (
          <p className="text-[11px] text-slate-500 font-mono-num mt-2 flex items-center gap-1.5">
            <HardDrive className="w-3.5 h-3.5 text-slate-400" />
            Browser storage used: {storage.usedMb} MB / {storage.quotaMb} MB
          </p>
        )}
      </div>

      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
        {regions.map((reg) => {
          const savedRec = downloaded.get(reg.slug);
          const pct = progressMap[reg.slug];
          const isBusy = pct !== undefined;
          return (
            <div key={reg.slug} className="p-3 bg-white space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  onClick={() => onSelectRegion(reg)}
                  className="text-left min-w-0 flex-1"
                >
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {lang === 'bn' ? reg.nameBn : reg.nameEn}
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono-num">
                    {savedRec
                      ? `${(savedRec.bytesStored / (1024 * 1024)).toFixed(2)} MB cached · ${savedRec.tileCount} records`
                      : `~${reg.estimatedMb} MB · Zoom ${reg.minZoom}-${reg.maxZoom}`}
                  </p>
                </button>

                {isBusy ? (
                  <button
                    onClick={() => handlePause(reg.slug)}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-100 text-amber-800 text-xs font-medium flex items-center gap-1 shrink-0"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    {pct}%
                  </button>
                ) : savedRec ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {t(lang, 'downloaded')}
                    </span>
                    <button
                      onClick={() => handleDelete(reg.slug)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      aria-label="Delete offline region"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => handleDownload(reg)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1.5 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t(lang, 'download')}
                  </button>
                )}
              </div>
              {isBusy && (
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------- PROFILE & ACCOUNT -------------------- */
export function ProfilePanel({
  lang,
  onChangeLang,
  onOpenAdmin,
}: {
  lang: Language;
  onChangeLang: (next: Language) => void;
  onOpenAdmin: () => void;
}) {
  const { firebaseUser, profile, signIn, logout, authFetch, refreshProfile } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleLanguageSwitch = async (next: Language) => {
    onChangeLang(next);
    if (firebaseUser) {
      await authFetch('/api/v1/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferredLanguage: next }),
      });
      await refreshProfile();
    }
  };

  const handleDeleteAccount = async () => {
    const res = await authFetch('/api/v1/auth/me', { method: 'DELETE' });
    if (res.ok) {
      await logout();
      setConfirmDelete(false);
    }
  };

  return (
    <div className="p-4 space-y-5 overflow-y-auto h-full">
      {!firebaseUser ? (
        <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">MapZen Account</h3>
          <p className="text-xs text-slate-600">
            Sign in with Google to save places across devices, sync search history, submit map edits, and access moderation tools.
          </p>
          <button
            onClick={signIn}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2"
          >
            <LogIn className="w-4 h-4" />
            {t(lang, 'signInGoogle')}
          </button>
        </div>
      ) : (
        <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
          <div className="flex items-center gap-3">
            {profile?.photoUrl ? (
              <img
                src={profile.photoUrl}
                alt={profile.displayName || 'User'}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover border border-slate-200"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center font-semibold text-sm">
                {(profile?.displayName || profile?.email || 'U')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {profile?.displayName || firebaseUser.displayName || 'User'}
              </p>
              <p className="text-xs text-slate-500 truncate">{profile?.email || firebaseUser.email}</p>
              <p className="text-[11px] text-emerald-700 font-medium capitalize mt-0.5">
                Role: {profile?.role || 'user'}
              </p>
            </div>
          </div>

          {(profile?.role === 'super_admin' || profile?.role === 'admin' || profile?.role === 'moderator') && (
            <button
              onClick={onOpenAdmin}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              {t(lang, 'adminConsole')}
            </button>
          )}

          <button
            onClick={logout}
            className="w-full py-2 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t(lang, 'signOut')}
          </button>
        </div>
      )}

      {/* Language Settings */}
      <div className="space-y-2">
        <h4 className="text-xs font-semibold text-slate-800">Interface & Voice Language</h4>
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
          <button
            onClick={() => handleLanguageSwitch('bn')}
            className={`py-2 rounded-lg text-xs font-medium transition-colors ${
              lang === 'bn' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'
            }`}
          >
            বাংলা (Bangla)
          </button>
          <button
            onClick={() => handleLanguageSwitch('en')}
            className={`py-2 rounded-lg text-xs font-medium transition-colors ${
              lang === 'en' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'
            }`}
          >
            English
          </button>
        </div>
      </div>

      {/* Account Deletion */}
      {firebaseUser && (
        <div className="pt-3 border-t border-slate-200">
          {!confirmDelete ? (
            <button
              onClick={() => setConfirmDelete(true)}
              className="text-xs text-rose-600 hover:underline"
            >
              Delete my MapZen account data
            </button>
          ) : (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
              <p className="text-xs text-rose-900">
                Permanently delete your saved locations, search history, and profile from the database?
              </p>
              <div className="flex gap-2">
                <button
                  onClick={handleDeleteAccount}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium"
                >
                  Confirm Delete
                </button>
                <button
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
