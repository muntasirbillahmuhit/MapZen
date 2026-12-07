import { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  Clock,
  ExternalLink,
  Flag,
  Globe,
  Navigation,
  Pencil,
  Phone,
  Share2,
  Star,
  X,
} from 'lucide-react';
import type { Language, SearchResultItem } from '../types/map';
import { t } from '../lib/i18n';
import { useAuth } from '../lib/auth-context';

interface ReviewRecord {
  id: number;
  userName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

interface PlaceDetailSheetProps {
  lang: Language;
  place: SearchResultItem;
  onClose: () => void;
  onDirectionsTo: (place: SearchResultItem) => void;
  onSuggestEdit: (place: SearchResultItem) => void;
  onSavedSuccess?: () => void;
}

export function PlaceDetailSheet({
  lang,
  place,
  onClose,
  onDirectionsTo,
  onSuggestEdit,
  onSavedSuccess,
}: PlaceDetailSheetProps) {
  const { firebaseUser, signIn, authFetch } = useAuth();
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

  const mergedPlace: SearchResultItem = {
    ...place,
    ...(placeDetails || {}),
  };

  const primaryTitle = lang === 'bn' && mergedPlace.nameBn ? mergedPlace.nameBn : mergedPlace.nameEn;
  const secondaryTitle =
    lang === 'bn' && mergedPlace.nameBn && mergedPlace.nameBn !== mergedPlace.nameEn
      ? mergedPlace.nameEn
      : mergedPlace.nameBn && mergedPlace.nameBn !== mergedPlace.nameEn
      ? mergedPlace.nameBn
      : null;

  const placeKey = mergedPlace.placeId || mergedPlace.osmId || mergedPlace.id;

  useEffect(() => {
    let active = true;
    setSavedConfirmed(false);
    setStatusMessage(null);
    setPlaceDetails(null);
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
          // Non-fatal fallback to search result summary fields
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
        title: place.nameEn,
        nameBn: place.nameBn,
        category: place.category,
        address: place.subtitle,
        lat: place.lat,
        lng: place.lng,
      }),
    });
    if (res.ok) {
      setSavedConfirmed(true);
      onSavedSuccess?.();
    }
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/?lat=${place.lat.toFixed(5)}&lng=${place.lng.toFixed(5)}&q=${encodeURIComponent(primaryTitle)}`;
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
          placeName: place.nameEn,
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
        targetType: place.type,
        targetId: placeKey,
        reason: reportReason,
        details: reportDetails,
        lat: place.lat,
        lng: place.lng,
      }),
    });
    if (res.ok) {
      setReportOpen(false);
      setReportDetails('');
      setStatusMessage(lang === 'bn' ? 'রিপোর্ট জমা হয়েছে।' : 'Report submitted for review.');
    }
  };

  return (
    <div className="bg-white border-t border-slate-200 flex flex-col max-h-full overflow-y-auto">
      <div className="p-4 border-b border-slate-100 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900 leading-snug">{primaryTitle}</h2>
          {secondaryTitle && (
            <p className="text-sm text-slate-500 mt-0.5">{secondaryTitle}</p>
          )}
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mt-2">
            <span className="capitalize font-medium text-emerald-700">
              {mergedPlace.primaryTypeDisplayName || mergedPlace.category.replace(/_/g, ' ')}
            </span>
            {typeof mergedPlace.rating === 'number' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700 font-mono-num">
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
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              {mergedPlace.lat.toFixed(5)}, {mergedPlace.lng.toFixed(5)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {mergedPlace.source === 'google_places'
                ? 'Google Places'
                : mergedPlace.source === 'google_geocoding'
                ? 'Google Geocoding'
                : 'Verified'}
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1.5">{mergedPlace.subtitle}</p>
        </div>
        <button
          onClick={onClose}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-slate-100 text-slate-500 shrink-0"
          aria-label="Close place details"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary Action Strip */}
      <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2 overflow-x-auto no-scrollbar">
        <button
          onClick={() => onDirectionsTo(place)}
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Navigation className="w-3.5 h-3.5" />
          {t(lang, 'directions')}
        </button>

        <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 overflow-hidden shrink-0">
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
            onClick={handleSave}
            className="px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-200/70 flex items-center gap-1 whitespace-nowrap shrink-0 border-l border-slate-200"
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
          onClick={handleShare}
          className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          {copiedShare ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5" />}
          {copiedShare ? 'Copied' : t(lang, 'share')}
        </button>
      </div>

      {/* Verified & Google Places Metadata */}
      {(mergedPlace.phone ||
        mergedPlace.openingHours ||
        mergedPlace.regularOpeningHoursText?.length ||
        mergedPlace.website ||
        mergedPlace.googleMapsUri) && (
        <div className="px-4 py-3 border-b border-slate-100 space-y-2 text-xs text-slate-700">
          {mergedPlace.regularOpeningHoursText?.length ? (
            <div className="flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                {mergedPlace.regularOpeningHoursText.slice(0, 7).map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </div>
          ) : (
            mergedPlace.openingHours && (
              <div className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                <span>{mergedPlace.openingHours}</span>
              </div>
            )
          )}
          {mergedPlace.phone && (
            <div className="flex items-center gap-2.5">
              <Phone className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="font-mono-num">{mergedPlace.phone}</span>
            </div>
          )}
          {mergedPlace.website && /^https?:\/\//i.test(mergedPlace.website) && (
            <div className="flex items-center gap-2.5">
              <Globe className="w-4 h-4 text-slate-400 shrink-0" />
              <a
                href={mergedPlace.website}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-700 hover:underline truncate"
              >
                {mergedPlace.website}
              </a>
            </div>
          )}
          {mergedPlace.googleMapsUri && /^https?:\/\//i.test(mergedPlace.googleMapsUri) && (
            <div className="flex items-center gap-2.5">
              <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
              <a
                href={mergedPlace.googleMapsUri}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-700 hover:underline font-medium"
              >
                {lang === 'bn' ? 'Google Maps-এ দেখুন' : 'View on Google Maps'}
              </a>
            </div>
          )}
        </div>
      )}

      {/* Community Actions */}
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
        <button
          onClick={() => onSuggestEdit(place)}
          className="text-xs font-medium text-slate-700 hover:text-emerald-700 flex items-center gap-1.5 py-1"
        >
          <Pencil className="w-3.5 h-3.5" />
          {t(lang, 'suggestEdit')}
        </button>
        <button
          onClick={() => setReportOpen((v) => !v)}
          className="text-xs font-medium text-slate-600 hover:text-rose-700 flex items-center gap-1.5 py-1"
        >
          <Flag className="w-3.5 h-3.5" />
          {t(lang, 'reportIssue')}
        </button>
      </div>

      {statusMessage && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-lg bg-emerald-50 text-emerald-800 text-xs">
          {statusMessage}
        </div>
      )}

      {reportOpen && (
        <form onSubmit={handleReportSubmit} className="p-4 border-b border-slate-100 bg-slate-50 space-y-2.5">
          <label className="block text-xs font-semibold text-slate-800">
            {t(lang, 'reportIssue')}
          </label>
          <select
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
          >
            <option value="Incorrect location or coordinates">Incorrect location or coordinates</option>
            <option value="Closed or permanently moved">Closed or permanently moved</option>
            <option value="Wrong Bangla or English name">Wrong Bangla or English name</option>
            <option value="Missing road or access issue">Missing road or access issue</option>
          </select>
          <textarea
            value={reportDetails}
            onChange={(e) => setReportDetails(e.target.value)}
            placeholder="Additional details..."
            rows={2}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium"
            >
              {t(lang, 'submit')}
            </button>
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600"
            >
              {t(lang, 'cancel')}
            </button>
          </div>
        </form>
      )}

      {/* Reviews Section */}
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            {t(lang, 'reviews')} ({reviews.length})
          </h3>
        </div>

        <form onSubmit={handleSubmitReview} className="space-y-2 pb-3 border-b border-slate-100">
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
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-emerald-600"
            />
            <button
              type="submit"
              disabled={submittingReview}
              className="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium whitespace-nowrap shrink-0 hover:bg-slate-800 disabled:opacity-50"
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
                  <span className="text-amber-600 font-mono-num">{'★'.repeat(rev.rating)}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{rev.comment}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
