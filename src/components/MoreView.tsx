import { useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  ChevronRight,
  Download,
  HelpCircle,
  Info,
  LogIn,
  LogOut,
  MapPin,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import type {
  Language,
  OfflineRegionItem,
  PlaceCategory,
  SearchResultItem,
} from '../types/map';
import { t } from '../lib/i18n';
import { useAuth } from '../lib/auth-context';
import {
  ContributePanel,
  OfflinePanel,
  SavedPanel,
} from './SavedAndContributeViews';

type MoreSection =
  | 'menu'
  | 'my_places'
  | 'saved_locations'
  | 'offline_maps'
  | 'settings'
  | 'help'
  | 'about';

interface MoreViewProps {
  lang: Language;
  categories: PlaceCategory[];
  prefillCoords: { lat: number; lng: number } | null;
  prefillTitle?: string;
  savedRefreshToken: number;
  showDivisions: boolean;
  showDistricts: boolean;
  showTraffic: boolean;
  onToggleDivisions: (v: boolean) => void;
  onToggleDistricts: (v: boolean) => void;
  onToggleTraffic: (v: boolean) => void;
  onChangeLang: (next: Language) => void;
  onSelectPlace: (item: SearchResultItem) => void;
  onSelectOfflineRegion: (reg: OfflineRegionItem) => void;
  onOpenAdmin: () => void;
}

export function MoreView({
  lang,
  categories,
  prefillCoords,
  prefillTitle,
  savedRefreshToken,
  showDivisions,
  showDistricts,
  showTraffic,
  onToggleDivisions,
  onToggleDistricts,
  onToggleTraffic,
  onChangeLang,
  onSelectPlace,
  onSelectOfflineRegion,
  onOpenAdmin,
}: MoreViewProps) {
  const { firebaseUser, profile, signIn, logout, authFetch, refreshProfile } = useAuth();
  const [section, setSection] = useState<MoreSection>('menu');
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

  const sectionTitleMap: Record<MoreSection, string> = {
    menu: t(lang, 'more'),
    my_places: t(lang, 'myPlaces'),
    saved_locations: t(lang, 'savedLocations'),
    offline_maps: t(lang, 'offlineTitle'),
    settings: t(lang, 'settings'),
    help: t(lang, 'helpSupport'),
    about: t(lang, 'aboutMapZen'),
  };

  if (section !== 'menu') {
    return (
      <div className="flex flex-col h-full bg-white">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSection('menu')}
            className="min-h-[38px] min-w-[38px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-700"
            aria-label="Back to More"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h3 className="text-sm font-semibold text-slate-900 truncate">
            {sectionTitleMap[section]}
          </h3>
        </div>

        <div className="flex-1 overflow-y-auto">
          {section === 'my_places' && (
            <ContributePanel
              lang={lang}
              categories={categories}
              prefillCoords={prefillCoords}
              prefillTitle={prefillTitle}
            />
          )}

          {section === 'saved_locations' && (
            <SavedPanel
              lang={lang}
              refreshToken={savedRefreshToken}
              onSelectCoordinate={onSelectPlace}
            />
          )}

          {section === 'offline_maps' && (
            <OfflinePanel lang={lang} onSelectRegion={onSelectOfflineRegion} />
          )}

          {section === 'settings' && (
            <div className="p-4 space-y-5">
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-700">
                  {lang === 'bn' ? 'ভাষা ও ভয়েস নির্দেশনা' : 'Interface & Voice Language'}
                </h4>
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#F5F6F8] rounded-2xl">
                  <button
                    type="button"
                    onClick={() => handleLanguageSwitch('bn')}
                    className={`py-2.5 rounded-xl text-xs font-semibold transition-all ${
                      lang === 'bn' ? 'bg-white text-[#007AFF] shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    বাংলা (Bangla)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLanguageSwitch('en')}
                    className={`py-2.5 rounded-xl text-xs font-semibold transition-all ${
                      lang === 'en' ? 'bg-white text-[#007AFF] shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-700">
                  {t(lang, 'layers')}
                </h4>
                <div className="rounded-2xl border border-slate-200/80 divide-y divide-slate-100 bg-white overflow-hidden">
                  <label className="px-4 py-3 flex items-center justify-between text-xs cursor-pointer">
                    <span className="text-slate-800 font-medium">{t(lang, 'divisionsLayer')}</span>
                    <input
                      type="checkbox"
                      checked={showDivisions}
                      onChange={(e) => onToggleDivisions(e.target.checked)}
                      className="accent-[#007AFF]"
                    />
                  </label>
                  <label className="px-4 py-3 flex items-center justify-between text-xs cursor-pointer">
                    <span className="text-slate-800 font-medium">{t(lang, 'districtsLayer')}</span>
                    <input
                      type="checkbox"
                      checked={showDistricts}
                      onChange={(e) => onToggleDistricts(e.target.checked)}
                      className="accent-[#007AFF]"
                    />
                  </label>
                  <label className="px-4 py-3 flex items-center justify-between text-xs cursor-pointer">
                    <span className="text-slate-800 font-medium">{t(lang, 'trafficLayer')}</span>
                    <input
                      type="checkbox"
                      checked={showTraffic}
                      onChange={(e) => onToggleTraffic(e.target.checked)}
                      className="accent-[#007AFF]"
                    />
                  </label>
                </div>
              </div>

              {firebaseUser && (
                <div className="pt-3 border-t border-slate-200">
                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="text-xs font-medium text-rose-600 hover:underline"
                    >
                      {lang === 'bn'
                        ? 'আমার ম্যাপজেন অ্যাকাউন্ট ডেটা মুছুন'
                        : 'Delete my MapZen account data'}
                    </button>
                  ) : (
                    <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 space-y-2.5">
                      <p className="text-xs text-rose-900">
                        Permanently delete your saved locations, search history, and profile data?
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleDeleteAccount}
                          className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs"
                        >
                          {t(lang, 'cancel')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {section === 'help' && (
            <div className="p-4 space-y-3 text-xs text-slate-700">
              <div className="rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-1.5">
                <p className="font-semibold text-slate-900">
                  {lang === 'bn' ? 'টার্ন-বাই-টার্ন নেভিগেশন' : 'Turn-by-Turn Navigation'}
                </p>
                <p className="text-slate-600 leading-relaxed">
                  {lang === 'bn'
                    ? 'যেকোনো স্থান নির্বাচন করে দিকনির্দেশনা বোতামে চাপ দিন, তারপর "নেভিগেশন শুরু" চাপুন।'
                    : 'Select any destination, tap Directions to preview Google Routes options, then tap Start Navigation for voice-guided live routing.'}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-1.5">
                <p className="font-semibold text-slate-900">
                  {lang === 'bn' ? 'অফলাইন ম্যাপ' : 'Offline Regional Packages'}
                </p>
                <p className="text-slate-600 leading-relaxed">
                  {lang === 'bn'
                    ? 'ইন্টারনেট না থাকলেও ব্যবহার করতে বিভাগীয় ম্যাপ প্যাকেজ আগে থেকে ডাউনলোড করে রাখুন।'
                    : 'Download Bangladesh division packages inside Offline Maps to access boundaries and key locations without internet connectivity.'}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-1.5">
                <p className="font-semibold text-slate-900">
                  {lang === 'bn' ? 'তথ্য সংশোধন ও নতুন স্থান' : 'Contribute & Suggest Edits'}
                </p>
                <p className="text-slate-600 leading-relaxed">
                  {lang === 'bn'
                    ? 'ম্যাপে ট্যাপ করে স্থানাঙ্ক নির্ধারণ করুন এবং "আমার স্থান" থেকে নতুন স্থান বা সংশোধনী পাঠান।'
                    : 'Tap anywhere on the map to prefill coordinates, then submit a new place or road correction under My Places.'}
                </p>
              </div>
            </div>
          )}

          {section === 'about' && (
            <div className="p-4 space-y-4 text-xs text-slate-700">
              <div className="rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-4 space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#007AFF] to-[#059669] text-white flex items-center justify-center font-bold text-sm">
                    MZ
                  </span>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">MapZen Bangladesh</h4>
                    <p className="text-[11px] text-slate-500">
                      Bilingual Navigation & Geographic Discovery
                    </p>
                  </div>
                </div>
                <p className="text-slate-600 leading-relaxed pt-1">
                  Built on Google Maps Platform with verified administrative boundaries for 8 Divisions, 64 Districts, and 544 Upazilas across Bangladesh.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 divide-y divide-slate-100 bg-white">
                <div className="px-4 py-3 flex items-center justify-between">
                  <span className="text-slate-500">Coverage</span>
                  <span className="font-semibold text-slate-900 font-mono-num">
                    8 Div · 64 Dist · 544 Upz
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between">
                  <span className="text-slate-500">Mapping & Routing</span>
                  <span className="font-semibold text-slate-900">Google Maps Platform</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between">
                  <span className="text-slate-500">Languages</span>
                  <span className="font-semibold text-slate-900">বাংলা & English</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const menuRows = [
    {
      id: 'my_places' as const,
      label: t(lang, 'myPlaces'),
      subtitle: lang === 'bn' ? 'অবদান ও নতুন স্থান যোগ করুন' : 'Contributions & suggest places',
      icon: MapPin,
      tint: 'bg-blue-50 text-[#007AFF]',
    },
    {
      id: 'saved_locations' as const,
      label: t(lang, 'savedLocations'),
      subtitle: lang === 'bn' ? 'সংরক্ষিত তালিকা ও সাম্প্রতিক খোঁজ' : 'Lists, favorites & history',
      icon: Bookmark,
      tint: 'bg-emerald-50 text-emerald-700',
    },
    {
      id: 'offline_maps' as const,
      label: t(lang, 'offlineTitle'),
      subtitle: lang === 'bn' ? 'অফলাইন বিভাগীয় প্যাকেজ' : 'Download regions for offline use',
      icon: Download,
      tint: 'bg-indigo-50 text-indigo-600',
    },
    {
      id: 'settings' as const,
      label: t(lang, 'settings'),
      subtitle: lang === 'bn' ? 'ভাষা, ভয়েস এবং ম্যাপ লেয়ার' : 'Language, voice & map layers',
      icon: Settings,
      tint: 'bg-slate-100 text-slate-700',
    },
    {
      id: 'help' as const,
      label: t(lang, 'helpSupport'),
      subtitle: lang === 'bn' ? 'ব্যবহার নির্দেশিকা ও সহায়তা' : 'Guides & troubleshooting',
      icon: HelpCircle,
      tint: 'bg-amber-50 text-amber-600',
    },
    {
      id: 'about' as const,
      label: t(lang, 'aboutMapZen'),
      subtitle: lang === 'bn' ? 'বাংলাদেশ ডেটাসেট ও অ্যাট্রিবিউশন' : 'Bangladesh dataset & attribution',
      icon: Info,
      tint: 'bg-cyan-50 text-cyan-700',
    },
  ];

  return (
    <div className="p-4 space-y-4 overflow-y-auto h-full bg-[#F8FAFC]">
      {/* Account Card */}
      {!firebaseUser ? (
        <div className="p-4 rounded-2xl border border-slate-200/80 bg-white shadow-xs space-y-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-full bg-gradient-to-br from-[#007AFF] to-[#059669] text-white flex items-center justify-center font-bold text-sm">
              MZ
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">MapZen Account</h3>
              <p className="text-xs text-slate-500">
                {lang === 'bn'
                  ? 'স্থান সংরক্ষণ ও অবদান রাখতে সাইন ইন করুন'
                  : 'Sign in to sync saved places & contributions'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={signIn}
            className="w-full min-h-[44px] py-2.5 px-4 rounded-2xl bg-[#007AFF] hover:bg-[#0062D1] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <LogIn className="w-4 h-4" />
            {t(lang, 'signInGoogle')}
          </button>
        </div>
      ) : (
        <div className="p-4 rounded-2xl border border-slate-200/80 bg-white shadow-xs space-y-3">
          <div className="flex items-center gap-3">
            {profile?.photoUrl ? (
              <img
                src={profile.photoUrl}
                alt={profile.displayName || 'User'}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover border border-slate-200"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-blue-50 text-[#007AFF] flex items-center justify-center font-bold text-sm">
                {(profile?.displayName || profile?.email || 'U')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {profile?.displayName || firebaseUser.displayName || 'User'}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {profile?.email || firebaseUser.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {(profile?.role === 'super_admin' ||
              profile?.role === 'admin' ||
              profile?.role === 'moderator') && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="flex-1 min-h-[40px] py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <ShieldCheck className="w-4 h-4" />
                {t(lang, 'adminConsole')}
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              className="min-h-[40px] py-2 px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t(lang, 'signOut')}
            </button>
          </div>
        </div>
      )}

      {/* Navigation List */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs divide-y divide-slate-100 overflow-hidden">
        {menuRows.map((row) => {
          const Icon = row.icon;
          return (
            <button
              key={row.id}
              type="button"
              onClick={() => setSection(row.id)}
              className="w-full px-4 py-3.5 flex items-center gap-3 text-left hover:bg-slate-50 transition-colors min-h-[60px]"
            >
              <span
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${row.tint}`}
              >
                <Icon className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 truncate">{row.label}</p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">{row.subtitle}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
