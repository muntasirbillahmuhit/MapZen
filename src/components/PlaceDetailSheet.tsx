import { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  Clock,
  ExternalLink,
  Flag,
  Globe,
  MapPin,
  Navigation,
  Pencil,
  Phone,
  Share2,
  Star,
  X,
} from 'lucide-react';
import type { Language, SearchResultItem } from '../types/map';
import { formatDistance, t } from '../lib/i18n';
import { useAuth } from '../lib/auth-context';
import dhakaCover from '../assets/images/dhaka_city_cover_1796666808436.jpg';
import riverCover from '../assets/images/bangladesh_river_cover_1796666807979.jpg';

interface ReviewRecord {
  id: number;
  userName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

type PlaceTab = 'overview' | 'photos' | 'reviews' | 'about';

interface PlaceDetailSheetProps {
  lang: Language;
  place: SearchResultItem;
  referencePoint?: { lat: number; lng: number } | null;
  onClose: () => void;
  onDirectionsTo: (place: SearchResultItem) => void;
  onViewOnMap: (place: SearchResultItem) => void;
  onSuggestEdit: (place: SearchResultItem) => void;
  onSavedSuccess?: () => void;
}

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

export function PlaceDetailSheet({
  lang,
  place,
  referencePoint,
  onClose,
  onDirectionsTo,
  onViewOnMap,
  onSuggestEdit,
  onSavedSuccess,
}: PlaceDetailSheetProps) {
  const { firebaseUser, signIn, authFetch } = useAuth();
  const [activeTab, setActiveTab] = useState<PlaceTab>('overview');
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [savingList, setSavingList] = useState('Favorites');
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Incorrect location or coordinates');
  const [reportDetails, setReportDetails] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [placeDetails, setPlaceDetails] = useState<Partial<SearchResultItem> | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);

  const mergedPlace: SearchResultItem = {
    ...place,
    ...(placeDetails || {}),
  };

  const primaryTitle =
    lang === 'bn' && mergedPlace.nameBn ? mergedPlace.nameBn : mergedPlace.nameEn;
  const secondaryTitle =
    lang === 'bn' && mergedPlace.nameBn && mergedPlace.nameBn !== mergedPlace.nameEn
      ? mergedPlace.nameEn
      : mergedPlace.nameBn && mergedPlace.nameBn !== mergedPlace.nameEn
      ? mergedPlace.nameBn
      : null;

  const placeKey = mergedPlace.placeId || mergedPlace.osmId || mergedPlace.id;

  const fallbackCover =
    mergedPlace.type === 'division' ||
    mergedPlace.type === 'district' ||
    mergedPlace.type === 'upazila' ||
    mergedPlace.category.includes('tourist')
      ? riverCover
      : dhakaCover;

  const photosList =
    Array.isArray(mergedPlace.photos) && mergedPlace.photos.length > 0 && !coverFailed
      ? mergedPlace.photos
      : [];
  const heroPhoto = photosList[0] || fallbackCover;

  const distanceMeters = referencePoint
    ? haversineMeters(referencePoint.lat, referencePoint.lng, mergedPlace.lat, mergedPlace.lng)
    : null;

  useEffect(() => {
    let active = true;
    setSavedConfirmed(false);
    setStatusMessage(null);
    setPlaceDetails(null);
    setCoverFailed(false);
    setActiveTab('overview');
    setLoadingReviews(true);

    const reviewsReq = fetch(`/api/v1/reviews?placeKey=${encodeURIComponent(placeKey)}`)
      .then((r) => (r.ok ? r.json() : { reviews: [] }))
      .then((data) => {
        if (active) setReviews(data.reviews || []);
      })
      .finally(() => {
        if (active) setLoadingReviews(false);
      });

    if (place.source === 'google_places' && place.placeId) {
      void fetch(`/api/v1/places/details/${encodeURIComponent(place.placeId)}?lang=${lang}`)
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (res.status === 429 || data?.quotaExceeded) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            return;
          }
          if (active && res.ok && data?.place) {
            setPlaceDetails(data.place);
          }
        })
        .catch(() => {
          // Non-fatal fallback
        });
    }

    void reviewsReq;
    return () => {
      active = false;
    };
  }, [placeKey, place.source, place.placeId, lang]);

  const handleSave = async () => {
    if (!firebaseUser) {
      await signIn();
      return;
    }
    const res = await authFetch('/api/v1/saved', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        listName: savingList,
        title: mergedPlace.nameEn,
        nameBn: mergedPlace.nameBn,
        category: mergedPlace.category,
        address: mergedPlace.subtitle,
        lat: mergedPlace.lat,
        lng: mergedPlace.lng,
      }),
    });
    if (res.ok) {
      setSavedConfirmed(true);
      onSavedSuccess?.();
    }
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/?lat=${mergedPlace.lat.toFixed(5)}&lng=${mergedPlace.lng.toFixed(5)}&q=${encodeURIComponent(primaryTitle)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      setStatusMessage(shareUrl);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      await signIn();
      return;
    }
    if (!comment.trim()) return;
    setSubmittingReview(true);
    try {
      const res = await authFetch('/api/v1/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          placeKey,
          placeName: mergedPlace.nameEn,
          rating,
          comment: comment.trim(),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setReviews((prev) => [data.review, ...prev]);
        setComment('');
      }
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      await signIn();
      return;
    }
    const res = await authFetch('/api/v1/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetType: mergedPlace.type,
        targetId: placeKey,
        reason: reportReason,
        details: reportDetails,
        lat: mergedPlace.lat,
        lng: mergedPlace.lng,
      }),
    });
    if (res.ok) {
      setReportOpen(false);
      setReportDetails('');
      setStatusMessage(lang === 'bn' ? 'রিপোর্ট জমা হয়েছে।' : 'Report submitted for review.');
    }
  };

  return (
    <div className="bg-white flex flex-col max-h-full overflow-y-auto">
      {/* Cover Image Hero */}
      <div className="relative h-40 sm:h-44 w-full bg-slate-100 shrink-0 overflow-hidden">
        <img
          src={heroPhoto}
          alt={primaryTitle}
          onError={() => setCoverFailed(true)}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/35 via-transparent to-slate-950/15" />
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 min-h-[40px] min-w-[40px] rounded-full bg-white/95 backdrop-blur-md shadow-md flex items-center justify-center text-slate-700 hover:bg-white transition-colors"
          aria-label="Close place details"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Title & Metadata Header */}
      <div className="px-4 pt-4 pb-3 border-b border-slate-100 space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 leading-snug">{primaryTitle}</h2>
            {secondaryTitle && (
              <p className="text-xs text-slate-500 mt-0.5">{secondaryTitle}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
          <span className="capitalize font-semibold text-emerald-700">
            {mergedPlace.primaryTypeDisplayName || mergedPlace.category.replace(/_/g, ' ')}
          </span>
          {typeof mergedPlace.rating === 'number' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-semibold text-slate-900 font-mono-num">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                {mergedPlace.rating.toFixed(1)}
                {typeof mergedPlace.userRatingCount === 'number' && (
                  <span className="text-slate-500 font-normal">
                    ({mergedPlace.userRatingCount})
                  </span>
                )}
              </span>
            </>
          )}
          {distanceMeters !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num text-slate-700">
                {formatDistance(distanceMeters, lang)}
              </span>
            </>
          )}
          {typeof mergedPlace.openNow === 'boolean' && (
            <>
              <span aria-hidden="true">·</span>
              <span
                className={`font-semibold ${
                  mergedPlace.openNow ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {mergedPlace.openNow ? t(lang, 'openNow') : t(lang, 'closedNow')}
              </span>
            </>
          )}
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">{mergedPlace.subtitle}</p>
      </div>

      {/* Primary Action Strip: Directions, Call (if available), Save, View on Map, Share */}
      <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => onDirectionsTo(mergedPlace)}
          className="min-h-[40px] px-4 py-2 rounded-2xl bg-[#007AFF] hover:bg-[#0062D1] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs transition-all active:scale-[0.98]"
        >
          <Navigation className="w-3.5 h-3.5" />
          {t(lang, 'directions')}
        </button>

        {mergedPlace.phone && (
          <a
            href={`tel:${mergedPlace.phone.replace(/[^\d+]/g, '')}`}
            className="min-h-[40px] px-3.5 py-2 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Phone className="w-3.5 h-3.5 text-emerald-700" />
            {t(lang, 'call')}
          </a>
        )}

        <div className="flex items-center rounded-2xl border border-slate-200 bg-[#F8FAFC] overflow-hidden shrink-0 min-h-[40px]">
          <select
            value={savingList}
            onChange={(e) => setSavingList(e.target.value)}
            aria-label="Select list"
            className="bg-transparent text-xs text-slate-700 pl-2.5 pr-1 py-2 focus:outline-none"
          >
            <option value="Favorites">Favorites</option>
            <option value="Want to go">Want to go</option>
            <option value="Home">Home</option>
            <option value="Work">Work</option>
          </select>
          <button
            type="button"
            onClick={handleSave}
            className="px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-200/70 flex items-center gap-1 whitespace-nowrap shrink-0 border-l border-slate-200 min-h-[40px]"
          >
            {savedConfirmed ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                {t(lang, 'savedLabel')}
              </>
            ) : (
              <>
                <Bookmark className="w-3.5 h-3.5" />
                {t(lang, 'save')}
              </>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => onViewOnMap(mergedPlace)}
          className="min-h-[40px] px-3.5 py-2 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <MapPin className="w-3.5 h-3.5 text-[#007AFF]" />
          {t(lang, 'viewOnMap')}
        </button>

        <button
          type="button"
          onClick={handleShare}
          className="min-h-[40px] px-3.5 py-2 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          {copiedShare ? (
            <Check className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <Share2 className="w-3.5 h-3.5" />
          )}
          {copiedShare ? 'Copied' : t(lang, 'share')}
        </button>
      </div>

      {/* Section Tabs: Overview | Photos | Reviews | About */}
      <div
        role="tablist"
        aria-label="Place detail sections"
        className="px-4 border-b border-slate-100 grid grid-cols-4 bg-white shrink-0"
      >
        {(
          [
            { id: 'overview', label: t(lang, 'overview') },
            { id: 'photos', label: t(lang, 'photos') },
            { id: 'reviews', label: t(lang, 'reviews') },
            { id: 'about', label: t(lang, 'about') },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-[#007AFF] text-[#007AFF]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {statusMessage && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-xl bg-emerald-50 text-emerald-800 text-xs">
          {statusMessage}
        </div>
      )}

      {/* TAB CONTENT */}
      {activeTab === 'overview' && (
        <div className="p-4 space-y-4">
          {mergedPlace.editorialSummary && (
            <p className="text-xs text-slate-700 leading-relaxed bg-[#F8FAFC] p-3.5 rounded-2xl border border-slate-100">
              {mergedPlace.editorialSummary}
            </p>
          )}

          <div className="space-y-3 text-xs text-slate-700">
            {mergedPlace.regularOpeningHoursText?.length ? (
              <div className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  {mergedPlace.regularOpeningHoursText.slice(0, 7).map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </div>
              </div>
            ) : (
              mergedPlace.openingHours && (
                <div className="flex items-center gap-3">
                  <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>{mergedPlace.openingHours}</span>
                </div>
              )
            )}

            {mergedPlace.phone && (
              <div className="flex items-center gap-3">
                <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                <a
                  href={`tel:${mergedPlace.phone.replace(/[^\d+]/g, '')}`}
                  className="font-mono-num text-[#007AFF] hover:underline"
                >
                  {mergedPlace.phone}
                </a>
              </div>
            )}

            {mergedPlace.website && /^https?:\/\//i.test(mergedPlace.website) && (
              <div className="flex items-center gap-3">
                <Globe className="w-4 h-4 text-slate-400 shrink-0" />
                <a
                  href={mergedPlace.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#007AFF] hover:underline truncate"
                >
                  {mergedPlace.website}
                </a>
              </div>
            )}

            <div className="flex items-center gap-3">
              <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="font-mono-num text-slate-600">
                {mergedPlace.lat.toFixed(5)}, {mergedPlace.lng.toFixed(5)}
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onSuggestEdit(mergedPlace)}
              className="text-xs font-semibold text-slate-700 hover:text-[#007AFF] flex items-center gap-1.5 py-1.5"
            >
              <Pencil className="w-3.5 h-3.5" />
              {t(lang, 'suggestEdit')}
            </button>
            <button
              type="button"
              onClick={() => setReportOpen((v) => !v)}
              className="text-xs font-semibold text-slate-600 hover:text-rose-600 flex items-center gap-1.5 py-1.5"
            >
              <Flag className="w-3.5 h-3.5" />
              {t(lang, 'reportIssue')}
            </button>
          </div>

          {reportOpen && (
            <form
              onSubmit={handleReportSubmit}
              className="p-3.5 rounded-2xl border border-slate-200 bg-[#F8FAFC] space-y-2.5"
            >
              <label className="block text-xs font-semibold text-slate-800">
                {t(lang, 'reportIssue')}
              </label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="Incorrect location or coordinates">
                  Incorrect location or coordinates
                </option>
                <option value="Closed or permanently moved">Closed or permanently moved</option>
                <option value="Wrong Bangla or English name">Wrong Bangla or English name</option>
                <option value="Missing road or access issue">Missing road or access issue</option>
              </select>
              <textarea
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Additional details..."
                rows={2}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold"
                >
                  {t(lang, 'submit')}
                </button>
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-600"
                >
                  {t(lang, 'cancel')}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {activeTab === 'photos' && (
        <div className="p-4 space-y-3">
          {photosList.length > 0 ? (
            <div className="grid grid-cols-2 gap-2.5">
              {photosList.map((src, i) => (
                <div
                  key={src}
                  className={`rounded-2xl overflow-hidden bg-slate-100 border border-slate-200/60 ${
                    i === 0 ? 'col-span-2 h-44' : 'h-28'
                  }`}
                >
                  <img
                    src={src}
                    alt={`${primaryTitle} ${i + 1}`}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="rounded-2xl overflow-hidden bg-slate-100 h-44 border border-slate-200/60">
                <img
                  src={fallbackCover}
                  alt={primaryTitle}
                  className="w-full h-full object-cover"
                />
              </div>
              <p className="text-xs text-slate-500 text-center">
                {lang === 'bn'
                  ? 'এই স্থানের জন্য অতিরিক্ত গ্যালারি ছবি পাওয়া যায়নি।'
                  : 'Verified regional cover view shown; no additional user gallery photos available.'}
              </p>
            </div>
          )}
        </div>
      )}

      {activeTab === 'reviews' && (
        <div className="p-4 space-y-4">
          <form onSubmit={handleSubmitReview} className="space-y-2.5 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRating(n)}
                  className="p-1"
                  aria-label={`Rate ${n} stars`}
                >
                  <Star
                    className={`w-4 h-4 ${
                      n <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                    }`}
                  />
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={firebaseUser ? t(lang, 'writeReview') : t(lang, 'signInRequired')}
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#007AFF]"
              />
              <button
                type="submit"
                disabled={submittingReview}
                className="px-3.5 py-2 rounded-xl bg-[#007AFF] text-white text-xs font-semibold whitespace-nowrap shrink-0 hover:bg-[#0062D1] disabled:opacity-50"
              >
                {firebaseUser ? t(lang, 'submit') : 'Sign In'}
              </button>
            </div>
          </form>

          {loadingReviews ? (
            <p className="text-xs text-slate-400">Loading reviews...</p>
          ) : reviews.length === 0 ? (
            <p className="text-xs text-slate-500">
              {lang === 'bn'
                ? 'এখনো কোনো রিভিউ নেই। প্রথম রিভিউ দিন।'
                : 'No reviews yet. Be the first to share feedback.'}
            </p>
          ) : (
            <div className="space-y-3">
              {reviews.map((rev) => (
                <div key={rev.id} className="pb-2.5 border-b border-slate-100 last:border-0">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">{rev.userName}</span>
                    <span className="text-amber-500 font-mono-num">{'★'.repeat(rev.rating)}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{rev.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'about' && (
        <div className="p-4 space-y-3 text-xs text-slate-700">
          <div className="rounded-2xl border border-slate-200/80 bg-[#F8FAFC] divide-y divide-slate-200/60">
            <div className="px-3.5 py-3 flex items-center justify-between gap-2">
              <span className="text-slate-500">{lang === 'bn' ? 'উৎস' : 'Data Source'}</span>
              <span className="font-semibold text-slate-900">
                {mergedPlace.source === 'google_places'
                  ? 'Google Places'
                  : mergedPlace.source === 'google_geocoding'
                  ? 'Google Geocoding'
                  : 'MapZen Verified Bangladesh'}
              </span>
            </div>
            <div className="px-3.5 py-3 flex items-center justify-between gap-2">
              <span className="text-slate-500">{lang === 'bn' ? 'ধরন' : 'Category'}</span>
              <span className="font-semibold text-slate-900 capitalize">
                {mergedPlace.primaryTypeDisplayName || mergedPlace.category.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="px-3.5 py-3 flex items-center justify-between gap-2">
              <span className="text-slate-500">{lang === 'bn' ? 'স্থানাঙ্ক' : 'Coordinates'}</span>
              <span className="font-mono-num text-slate-900">
                {mergedPlace.lat.toFixed(5)}, {mergedPlace.lng.toFixed(5)}
              </span>
            </div>
            {mergedPlace.businessStatus && (
              <div className="px-3.5 py-3 flex items-center justify-between gap-2">
                <span className="text-slate-500">{lang === 'bn' ? 'অবস্থা' : 'Status'}</span>
                <span className="font-semibold text-slate-900 capitalize">
                  {mergedPlace.businessStatus.toLowerCase().replace(/_/g, ' ')}
                </span>
              </div>
            )}
          </div>

          {mergedPlace.googleMapsUri && /^https?:\/\//i.test(mergedPlace.googleMapsUri) && (
            <a
              href={mergedPlace.googleMapsUri}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#007AFF] flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              {lang === 'bn' ? 'Google Maps-এ খুলুন' : 'Open in Google Maps'}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
