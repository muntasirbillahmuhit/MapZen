export type Language = 'bn' | 'en';
export type BaseMapLayer = 'standard' | 'satellite' | 'terrain';
export type TravelMode = 'driving' | 'walking' | 'cycling';
export type NavTab = 'home' | 'explore' | 'saved' | 'more';

export interface BBox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

export interface SearchResultItem {
  id: string;
  source:
    | 'database'
    | 'google_places'
    | 'google_geocoding';
  type: 'division' | 'district' | 'upazila' | 'place' | 'address';
  category: string;
  nameEn: string;
  nameBn: string | null;
  subtitle: string;
  lat: number;
  lng: number;
  placeId?: string | null;
  osmId?: string | null;
  bbox?: BBox | null;
  phone?: string | null;
  openingHours?: string | null;
  regularOpeningHoursText?: string[] | null;
  openNow?: boolean | null;
  website?: string | null;
  googleMapsUri?: string | null;
  rating?: number | null;
  userRatingCount?: number | null;
  primaryTypeDisplayName?: string | null;
  businessStatus?: string | null;
  editorialSummary?: string | null;
  photos?: string[] | null;
  verified?: boolean;
}

export interface DivisionItem {
  id: number;
  code: string;
  nameEn: string;
  nameBn: string;
  headquartersEn: string;
  headquartersBn: string;
  centerLat: number;
  centerLng: number;
  areaSqKm: number | null;
  bboxJson: BBox | null;
}

export interface DistrictItem {
  id: number;
  divisionId: number;
  code: string;
  nameEn: string;
  nameBn: string;
  centerLat: number;
  centerLng: number;
  areaSqKm: number | null;
  bboxJson: BBox | null;
}

export interface UpazilaItem {
  id: number;
  divisionId: number | null;
  districtId: number | null;
  code: string;
  nameEn: string;
  nameBn: string | null;
  type: string;
  centerLat: number;
  centerLng: number;
}

export interface PlaceCategory {
  id: number;
  slug: string;
  nameEn: string;
  nameBn: string;
  icon: string;
  color: string;
}

export interface RouteStep {
  instructionEn: string;
  instructionBn: string;
  roadName: string;
  distanceMeters: number;
  durationSeconds: number;
  maneuverType: string;
  maneuverModifier?: string;
  location: [number, number];
}

export interface RouteAlternative {
  id: string;
  summary: string;
  distanceMeters: number;
  durationSeconds: number;
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
  steps: RouteStep[];
}

export interface MapLayerConfig {
  id: string;
  nameEn: string;
  nameBn: string;
  available: boolean;
  provider: string;
  styleUrl?: string;
  tileUrl?: string | null;
  attribution: string;
  unavailableReasonEn?: string;
  unavailableReasonBn?: string;
}

export interface MapConfigResponse {
  primaryMapProvider?: 'google_maps' | 'unconfigured';
  googleMapsConfigured?: boolean;
  defaultCenter: { lat: number; lng: number; zoom: number };
  bounds: BBox;
  layers: MapLayerConfig[];
  routing: {
    provider: string;
    modes: TravelMode[];
    attribution: string;
  };
}

export interface SavedLocationItem {
  id: number;
  listName: string;
  title: string;
  nameBn: string | null;
  category: string;
  address: string | null;
  lat: number;
  lng: number;
  notes: string | null;
  createdAt: string;
}

export interface ContributionItem {
  id: number;
  userUid: string;
  type: string;
  titleEn: string;
  titleBn: string | null;
  category: string;
  description: string;
  address: string | null;
  lat: number;
  lng: number;
  status: 'pending' | 'approved' | 'rejected';
  moderatorNote: string | null;
  createdAt: string;
}

export interface OfflineRegionItem {
  id: number;
  slug: string;
  nameEn: string;
  nameBn: string;
  divisionCode: string;
  bboxJson: BBox;
  minZoom: number;
  maxZoom: number;
  estimatedMb: number;
  tileCount: number;
  packageVersion: string;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  role: 'user' | 'moderator' | 'admin' | 'super_admin';
  preferredLanguage: Language;
}
