import type { Language } from '../types/map';

const STRINGS = {
  bn: {
    appName: 'ম্যাপজেন',
    searchPlaceholder: 'বাংলাদেশে স্থান, জেলা, সড়ক বা ঠিকানা খুঁজুন...',
    explore: 'অন্বেষণ',
    saved: 'সংরক্ষিত',
    contribute: 'অবদান',
    offline: 'অফলাইন',
    profile: 'প্রোফাইল',
    directions: 'দিকনির্দেশনা',
    save: 'সংরক্ষণ করুন',
    savedLabel: 'সংরক্ষিত',
    share: 'শেয়ার',
    reviews: 'রিভিউ',
    writeReview: 'রিভিউ লিখুন',
    submit: 'জমা দিন',
    cancel: 'বাতিল',
    startNav: 'নেভিগেশন শুরু করুন',
    stopNav: 'নেভিগেশন বন্ধ করুন',
    driving: 'গাড়ি',
    walking: 'হাঁটা',
    cycling: 'সাইকেল',
    layers: 'ম্যাপ লেয়ার',
    standard: 'স্ট্যান্ডার্ড',
    satellite: 'স্যাটেলাইট',
    terrain: 'ভূপ্রকৃতি',
    boundaries: 'প্রশাসনিক সীমানা',
    divisionsLayer: '৮টি বিভাগ',
    districtsLayer: '৬৪টি জেলা',
    upazilasLayer: 'উপজেলা সীমানা',
    trafficLayer: 'লাইভ ট্রাফিক',
    nearbyTitle: 'কাছাকাছি স্থানসমূহ',
    divisionsTitle: 'প্রশাসনিক বিভাগ ও জেলা',
    allDivisions: 'সকল বিভাগ',
    allDistricts: 'সকল জেলা',
    upazilasList: 'উপজেলাসমূহ',
    myLocation: 'আমার অবস্থান',
    originPlaceholder: 'যাত্রা শুরুর স্থান (অথবা বর্তমান GPS)',
    destPlaceholder: 'গন্তব্য নির্বাচন করুন',
    addStop: 'বিরতি যোগ করুন',
    useGps: 'বর্তমান অবস্থান ব্যবহার করুন',
    signInGoogle: 'Google দিয়ে সাইন ইন করুন',
    signOut: 'সাইন আউট',
    adminConsole: 'অ্যাডমিন ড্যাশবোর্ড',
    offlineTitle: 'অফলাইন ম্যাপ ডাউনলোড',
    offlineSubtitle: 'ইন্টারনেট ছাড়াই ব্যবহারের জন্য বিভাগীয় প্যাকেজ সংরক্ষণ করুন।',
    download: 'ডাউনলোড',
    downloading: 'ডাউনলোড হচ্ছে...',
    downloaded: 'ডাউনলোড সম্পন্ন',
    delete: 'মুছুন',
    offlineBanner: 'অফলাইন মোড সক্রিয় — সংরক্ষিত ম্যাপ ও ডেটা দেখানো হচ্ছে',
    voiceOn: 'ভয়েস চালু',
    voiceOff: 'ভয়েস বন্ধ',
    rerouting: 'নতুন রুট খোঁজা হচ্ছে...',
    gpsDenied: 'অবস্থানের অনুমতি পাওয়া যায়নি। ব্রাউজার সেটিংস থেকে লোকেশন চালু করুন।',
    suggestEdit: 'তথ্য সংশোধন / নতুন স্থান',
    reportIssue: 'সমস্যা রিপোর্ট করুন',
    recentSearches: 'সাম্প্রতিক অনুসন্ধান',
    clearHistory: 'ইতিহাস মুছুন',
    noSavedYet: 'এখনো কোনো স্থান সংরক্ষণ করা হয়নি। ম্যাপ থেকে যেকোনো স্থান সংরক্ষণ করুন।',
    signInRequired: 'এই সুবিধাটি ব্যবহার করতে সাইন ইন করুন।',
  },
  en: {
    appName: 'MapZen',
    searchPlaceholder: 'Search places, districts, roads, or addresses in Bangladesh...',
    explore: 'Explore',
    saved: 'Saved',
    contribute: 'Contribute',
    offline: 'Offline',
    profile: 'Profile',
    directions: 'Directions',
    save: 'Save',
    savedLabel: 'Saved',
    share: 'Share',
    reviews: 'Reviews',
    writeReview: 'Write a Review',
    submit: 'Submit',
    cancel: 'Cancel',
    startNav: 'Start Navigation',
    stopNav: 'End Navigation',
    driving: 'Drive',
    walking: 'Walk',
    cycling: 'Cycle',
    layers: 'Map Layers',
    standard: 'Standard',
    satellite: 'Satellite',
    terrain: 'Terrain',
    boundaries: 'Administrative Boundaries',
    divisionsLayer: '8 Divisions',
    districtsLayer: '64 Districts',
    upazilasLayer: 'Upazilas',
    trafficLayer: 'Live Traffic',
    nearbyTitle: 'Nearby Places',
    divisionsTitle: 'Divisions & Districts',
    allDivisions: 'All Divisions',
    allDistricts: 'All Districts',
    upazilasList: 'Upazilas',
    myLocation: 'My Location',
    originPlaceholder: 'Choose starting point (or current GPS)',
    destPlaceholder: 'Choose destination',
    addStop: 'Add stop',
    useGps: 'Use current location',
    signInGoogle: 'Sign in with Google',
    signOut: 'Sign Out',
    adminConsole: 'Admin Console',
    offlineTitle: 'Offline Map Regions',
    offlineSubtitle: 'Download regional Bangladesh geographic packages and places for offline access.',
    download: 'Download',
    downloading: 'Downloading...',
    downloaded: 'Downloaded',
    delete: 'Remove',
    offlineBanner: 'Offline mode active — viewing cached geographic data & saved places',
    voiceOn: 'Voice On',
    voiceOff: 'Muted',
    rerouting: 'Recalculating route...',
    gpsDenied: 'Location permission denied. Enable GPS access in browser settings.',
    suggestEdit: 'Suggest Edit / Add Place',
    reportIssue: 'Report Issue',
    recentSearches: 'Recent Searches',
    clearHistory: 'Clear History',
    noSavedYet: 'No saved places yet. Select any place on the map to save it to a list.',
    signInRequired: 'Sign in to use this feature.',
  },
} as const;

export function t(lang: Language, key: keyof typeof STRINGS.en): string {
  return STRINGS[lang][key] || STRINGS.en[key];
}

export function formatDistance(meters: number, lang: Language): string {
  if (meters < 1000) {
    return lang === 'bn' ? `${Math.round(meters)} মি` : `${Math.round(meters)} m`;
  }
  const km = (meters / 1000).toFixed(meters < 10_000 ? 1 : 0);
  return lang === 'bn' ? `${km} কিমি` : `${km} km`;
}

export function formatDuration(seconds: number, lang: Language): string {
  const mins = Math.round(seconds / 60);
  if (mins < 60) {
    return lang === 'bn' ? `${Math.max(1, mins)} মিনিট` : `${Math.max(1, mins)} min`;
  }
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (lang === 'bn') {
    return rem > 0 ? `${hrs} ঘণ্টা ${rem} মি` : `${hrs} ঘণ্টা`;
  }
  return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}
