export interface DivisionMeta {
  code: string;
  shapeMatch: string;
  nameEn: string;
  nameBn: string;
  headquartersEn: string;
  headquartersBn: string;
}

export interface DistrictMeta {
  shapeMatch: string;
  nameEn: string;
  nameBn: string;
  divisionCode: string;
}

export const DIVISION_METADATA: DivisionMeta[] = [
  {
    code: 'BD-C',
    shapeMatch: 'Dhaka',
    nameEn: 'Dhaka',
    nameBn: 'ঢাকা',
    headquartersEn: 'Dhaka',
    headquartersBn: 'ঢাকা',
  },
  {
    code: 'BD-B',
    shapeMatch: 'Chittagong',
    nameEn: 'Chattogram',
    nameBn: 'চট্টগ্রাম',
    headquartersEn: 'Chattogram',
    headquartersBn: 'চট্টগ্রাম',
  },
  {
    code: 'BD-E',
    shapeMatch: 'Rajshani',
    nameEn: 'Rajshahi',
    nameBn: 'রাজশাহী',
    headquartersEn: 'Rajshahi',
    headquartersBn: 'রাজশাহী',
  },
  {
    code: 'BD-D',
    shapeMatch: 'Khulna',
    nameEn: 'Khulna',
    nameBn: 'খুলনা',
    headquartersEn: 'Khulna',
    headquartersBn: 'খুলনা',
  },
  {
    code: 'BD-A',
    shapeMatch: 'Barisal',
    nameEn: 'Barishal',
    nameBn: 'বরিশাল',
    headquartersEn: 'Barishal',
    headquartersBn: 'বরিশাল',
  },
  {
    code: 'BD-G',
    shapeMatch: 'Sylhet',
    nameEn: 'Sylhet',
    nameBn: 'সিলেট',
    headquartersEn: 'Sylhet',
    headquartersBn: 'সিলেট',
  },
  {
    code: 'BD-F',
    shapeMatch: 'Rangpur',
    nameEn: 'Rangpur',
    nameBn: 'রংপুর',
    headquartersEn: 'Rangpur',
    headquartersBn: 'রংপুর',
  },
  {
    code: 'BD-H',
    shapeMatch: 'Mymensingh',
    nameEn: 'Mymensingh',
    nameBn: 'ময়মনসিংহ',
    headquartersEn: 'Mymensingh',
    headquartersBn: 'ময়মনসিংহ',
  },
];

export const DISTRICT_METADATA: DistrictMeta[] = [
  // Dhaka Division (13)
  { shapeMatch: 'Dhaka', nameEn: 'Dhaka', nameBn: 'ঢাকা', divisionCode: 'BD-C' },
  { shapeMatch: 'Faridpur', nameEn: 'Faridpur', nameBn: 'ফরিদপুর', divisionCode: 'BD-C' },
  { shapeMatch: 'Gazipur', nameEn: 'Gazipur', nameBn: 'গাজীপুর', divisionCode: 'BD-C' },
  { shapeMatch: 'Gopalganj', nameEn: 'Gopalganj', nameBn: 'গোপালগঞ্জ', divisionCode: 'BD-C' },
  { shapeMatch: 'Kishoreganj', nameEn: 'Kishoreganj', nameBn: 'কিশোরগঞ্জ', divisionCode: 'BD-C' },
  { shapeMatch: 'Madaripur', nameEn: 'Madaripur', nameBn: 'মাদারীপুর', divisionCode: 'BD-C' },
  { shapeMatch: 'Manikganj', nameEn: 'Manikganj', nameBn: 'মানিকগঞ্জ', divisionCode: 'BD-C' },
  { shapeMatch: 'Munshiganj', nameEn: 'Munshiganj', nameBn: 'মুন্সীগঞ্জ', divisionCode: 'BD-C' },
  { shapeMatch: 'Narayanganj', nameEn: 'Narayanganj', nameBn: 'নারায়ণগঞ্জ', divisionCode: 'BD-C' },
  { shapeMatch: 'Narsingdi', nameEn: 'Narsingdi', nameBn: 'নরসিংদী', divisionCode: 'BD-C' },
  { shapeMatch: 'Rajbari', nameEn: 'Rajbari', nameBn: 'রাজবাড়ী', divisionCode: 'BD-C' },
  { shapeMatch: 'Shariatpur', nameEn: 'Shariatpur', nameBn: 'শরীয়তপুর', divisionCode: 'BD-C' },
  { shapeMatch: 'Tangail', nameEn: 'Tangail', nameBn: 'টাঙ্গাইল', divisionCode: 'BD-C' },

  // Chattogram Division (11)
  { shapeMatch: 'Bandarban', nameEn: 'Bandarban', nameBn: 'বান্দরবান', divisionCode: 'BD-B' },
  { shapeMatch: 'Brahamanbaria', nameEn: 'Brahmanbaria', nameBn: 'ব্রাহ্মণবাড়িয়া', divisionCode: 'BD-B' },
  { shapeMatch: 'Chandpur', nameEn: 'Chandpur', nameBn: 'চাঁদপুর', divisionCode: 'BD-B' },
  { shapeMatch: 'Chittagong', nameEn: 'Chattogram', nameBn: 'চট্টগ্রাম', divisionCode: 'BD-B' },
  { shapeMatch: 'Comilla', nameEn: 'Cumilla', nameBn: 'কুমিল্লা', divisionCode: 'BD-B' },
  { shapeMatch: "Cox's Bazar", nameEn: "Cox's Bazar", nameBn: 'কক্সবাজার', divisionCode: 'BD-B' },
  { shapeMatch: 'Feni', nameEn: 'Feni', nameBn: 'ফেনী', divisionCode: 'BD-B' },
  { shapeMatch: 'Khagrachhari', nameEn: 'Khagrachhari', nameBn: 'খাগড়াছড়ি', divisionCode: 'BD-B' },
  { shapeMatch: 'Lakshmipur', nameEn: 'Lakshmipur', nameBn: 'লক্ষ্মীপুর', divisionCode: 'BD-B' },
  { shapeMatch: 'Noakhali', nameEn: 'Noakhali', nameBn: 'নোয়াখালী', divisionCode: 'BD-B' },
  { shapeMatch: 'Rangamati', nameEn: 'Rangamati', nameBn: 'রাঙ্গামাটি', divisionCode: 'BD-B' },

  // Rajshahi Division (8)
  { shapeMatch: 'Bogra', nameEn: 'Bogura', nameBn: 'বগুড়া', divisionCode: 'BD-E' },
  { shapeMatch: 'Joypurhat', nameEn: 'Joypurhat', nameBn: 'জয়পুরহাট', divisionCode: 'BD-E' },
  { shapeMatch: 'Naogaon', nameEn: 'Naogaon', nameBn: 'নওগাঁ', divisionCode: 'BD-E' },
  { shapeMatch: 'Natore', nameEn: 'Natore', nameBn: 'নাটোর', divisionCode: 'BD-E' },
  { shapeMatch: 'Nawabganj', nameEn: 'Chapainawabganj', nameBn: 'চাঁপাইনবাবগঞ্জ', divisionCode: 'BD-E' },
  { shapeMatch: 'Pabna', nameEn: 'Pabna', nameBn: 'পাবনা', divisionCode: 'BD-E' },
  { shapeMatch: 'Rajshahi', nameEn: 'Rajshahi', nameBn: 'রাজশাহী', divisionCode: 'BD-E' },
  { shapeMatch: 'Sirajganj', nameEn: 'Sirajganj', nameBn: 'সিরাজগঞ্জ', divisionCode: 'BD-E' },

  // Khulna Division (10)
  { shapeMatch: 'Bagerhat', nameEn: 'Bagerhat', nameBn: 'বাগেরহাট', divisionCode: 'BD-D' },
  { shapeMatch: 'Chuadanga', nameEn: 'Chuadanga', nameBn: 'চুয়াডাঙ্গা', divisionCode: 'BD-D' },
  { shapeMatch: 'Jessore', nameEn: 'Jashore', nameBn: 'যশোর', divisionCode: 'BD-D' },
  { shapeMatch: 'Jhenaidah', nameEn: 'Jhenaidah', nameBn: 'ঝিনাইদহ', divisionCode: 'BD-D' },
  { shapeMatch: 'Khulna', nameEn: 'Khulna', nameBn: 'খুলনা', divisionCode: 'BD-D' },
  { shapeMatch: 'Kushtia', nameEn: 'Kushtia', nameBn: 'কুষ্টিয়া', divisionCode: 'BD-D' },
  { shapeMatch: 'Magura', nameEn: 'Magura', nameBn: 'মাগুরা', divisionCode: 'BD-D' },
  { shapeMatch: 'Meherpur', nameEn: 'Meherpur', nameBn: 'মেহেরপুর', divisionCode: 'BD-D' },
  { shapeMatch: 'Narail', nameEn: 'Narail', nameBn: 'নড়াইল', divisionCode: 'BD-D' },
  { shapeMatch: 'Satkhira', nameEn: 'Satkhira', nameBn: 'সাতক্ষীরা', divisionCode: 'BD-D' },

  // Barishal Division (6)
  { shapeMatch: 'Barguna', nameEn: 'Barguna', nameBn: 'বরগুনা', divisionCode: 'BD-A' },
  { shapeMatch: 'Barisal', nameEn: 'Barishal', nameBn: 'বরিশাল', divisionCode: 'BD-A' },
  { shapeMatch: 'Bhola', nameEn: 'Bhola', nameBn: 'ভোলা', divisionCode: 'BD-A' },
  { shapeMatch: 'Jhalokati', nameEn: 'Jhalokati', nameBn: 'ঝালকাঠি', divisionCode: 'BD-A' },
  { shapeMatch: 'Patuakhali', nameEn: 'Patuakhali', nameBn: 'পটুয়াখালী', divisionCode: 'BD-A' },
  { shapeMatch: 'Pirojpur', nameEn: 'Pirojpur', nameBn: 'পিরোজপুর', divisionCode: 'BD-A' },

  // Sylhet Division (4)
  { shapeMatch: 'Habiganj', nameEn: 'Habiganj', nameBn: 'হবিগঞ্জ', divisionCode: 'BD-G' },
  { shapeMatch: 'Maulvibazar', nameEn: 'Moulvibazar', nameBn: 'মৌলভীবাজার', divisionCode: 'BD-G' },
  { shapeMatch: 'Sunamganj', nameEn: 'Sunamganj', nameBn: 'সুনামগঞ্জ', divisionCode: 'BD-G' },
  { shapeMatch: 'Sylhet', nameEn: 'Sylhet', nameBn: 'সিলেট', divisionCode: 'BD-G' },

  // Rangpur Division (8)
  { shapeMatch: 'Dinajpur', nameEn: 'Dinajpur', nameBn: 'দিনাজপুর', divisionCode: 'BD-F' },
  { shapeMatch: 'Gaibandha', nameEn: 'Gaibandha', nameBn: 'গাইবান্ধা', divisionCode: 'BD-F' },
  { shapeMatch: 'Kurigram', nameEn: 'Kurigram', nameBn: 'কুড়িগ্রাম', divisionCode: 'BD-F' },
  { shapeMatch: 'Lalmonirhat', nameEn: 'Lalmonirhat', nameBn: 'লালমনিরহাট', divisionCode: 'BD-F' },
  { shapeMatch: 'Nilphamari', nameEn: 'Nilphamari', nameBn: 'নীলফামারী', divisionCode: 'BD-F' },
  { shapeMatch: 'Panchagarh', nameEn: 'Panchagarh', nameBn: 'পঞ্চগড়', divisionCode: 'BD-F' },
  { shapeMatch: 'Rangpur', nameEn: 'Rangpur', nameBn: 'রংপুর', divisionCode: 'BD-F' },
  { shapeMatch: 'Thakurgaon', nameEn: 'Thakurgaon', nameBn: 'ঠাকুরগাঁও', divisionCode: 'BD-F' },

  // Mymensingh Division (4)
  { shapeMatch: 'Jamalpur', nameEn: 'Jamalpur', nameBn: 'জামালপুর', divisionCode: 'BD-H' },
  { shapeMatch: 'Mymensingh', nameEn: 'Mymensingh', nameBn: 'ময়মনসিংহ', divisionCode: 'BD-H' },
  { shapeMatch: 'Netrakona', nameEn: 'Netrokona', nameBn: 'নেত্রকোনা', divisionCode: 'BD-H' },
  { shapeMatch: 'Sherpur', nameEn: 'Sherpur', nameBn: 'শেরপুর', divisionCode: 'BD-H' },
];

export const PLACE_CATEGORIES = [
  { slug: 'restaurant', nameEn: 'Restaurants', nameBn: 'রেস্তোরাঁ', icon: 'Utensils', color: '#D97706' },
  { slug: 'hospital', nameEn: 'Hospitals', nameBn: 'হাসপাতাল', icon: 'Hospital', color: '#DC2626' },
  { slug: 'pharmacy', nameEn: 'Pharmacies', nameBn: 'ফার্মেসি', icon: 'Pill', color: '#059669' },
  { slug: 'school', nameEn: 'Schools', nameBn: 'স্কুল', icon: 'School', color: '#2563EB' },
  { slug: 'university', nameEn: 'Universities', nameBn: 'বিশ্ববিদ্যালয়', icon: 'GraduationCap', color: '#4F46E5' },
  { slug: 'bank', nameEn: 'Banks', nameBn: 'ব্যাংক', icon: 'Landmark', color: '#0F766E' },
  { slug: 'atm', nameEn: 'ATMs', nameBn: 'এটিএম', icon: 'CreditCard', color: '#0284C7' },
  { slug: 'hotel', nameEn: 'Hotels', nameBn: 'হোটেল', icon: 'BedDouble', color: '#7C3AED' },
  { slug: 'shopping_center', nameEn: 'Shopping', nameBn: 'শপিং সেন্টার', icon: 'ShoppingBag', color: '#DB2777' },
  { slug: 'fuel_station', nameEn: 'Fuel', nameBn: 'ফুয়েল স্টেশন', icon: 'Fuel', color: '#EA580C' },
  { slug: 'bus_terminal', nameEn: 'Bus Terminals', nameBn: 'বাস টার্মিনাল', icon: 'Bus', color: '#0369A1' },
  { slug: 'railway_station', nameEn: 'Railway Stations', nameBn: 'রেলওয়ে স্টেশন', icon: 'Train', color: '#1D4ED8' },
  { slug: 'airport', nameEn: 'Airports', nameBn: 'বিমানবন্দর', icon: 'Plane', color: '#0F172A' },
  { slug: 'tourist_attraction', nameEn: 'Attractions', nameBn: 'দর্শনীয় স্থান', icon: 'Camera', color: '#16A34A' },
  { slug: 'government_office', nameEn: 'Gov Offices', nameBn: 'সরকারি অফিস', icon: 'Building2', color: '#475569' },
  { slug: 'landmark', nameEn: 'Landmarks', nameBn: 'ল্যান্ডমার্ক', icon: 'MapPin', color: '#0D9488' },
];

export const NATIONAL_HIGHWAYS = [
  { code: 'N1', nameEn: 'Dhaka–Chattogram–Cox’s Bazar Highway', nameBn: 'ঢাকা–চট্টগ্রাম–কক্সবাজার মহাসড়ক (এন১)', highwayClass: 'national', surface: 'asphalt', lengthKm: 455 },
  { code: 'N2', nameEn: 'Dhaka–Sylhet–Tamabil Highway', nameBn: 'ঢাকা–সিলেট–তামাবিল মহাসড়ক (এন২)', highwayClass: 'national', surface: 'asphalt', lengthKm: 286 },
  { code: 'N3', nameEn: 'Dhaka–Mymensingh Highway', nameBn: 'ঢাকা–ময়মনসিংহ মহাসড়ক (এন৩)', highwayClass: 'national', surface: 'asphalt', lengthKm: 112 },
  { code: 'N4', nameEn: 'Joydebpur–Tangail–Jamalpur Highway', nameBn: 'জয়দেবপুর–টাঙ্গাইল–জামালপুর মহাসড়ক (এন৪)', highwayClass: 'national', surface: 'asphalt', lengthKm: 146 },
  { code: 'N5', nameEn: 'Dhaka–Bogura–Rangpur–Banglabandha Highway', nameBn: 'ঢাকা–বগুড়া–রংপুর–বাংলাবান্ধা মহাসড়ক (এন৫)', highwayClass: 'national', surface: 'asphalt', lengthKm: 507 },
  { code: 'N6', nameEn: 'Kashinathpur–Rajshahi Highway', nameBn: 'কাশীনাথপুর–রাজশাহী মহাসড়ক (এন৬)', highwayClass: 'national', surface: 'asphalt', lengthKm: 150 },
  { code: 'N7', nameEn: 'Daulatdia–Jashore–Khulna–Mongla Highway', nameBn: 'দৌলতদিয়া–যশোর–খুলনা–মোংলা মহাসড়ক (এন৭)', highwayClass: 'national', surface: 'asphalt', lengthKm: 252 },
  { code: 'N8', nameEn: 'Dhaka–Mawa–Padma Bridge–Barishal–Patuakhali Expressway', nameBn: 'ঢাকা–মাওয়া–পদ্মা সেতু–বরিশাল–পটুয়াখালী মহাসড়ক (এন৮)', highwayClass: 'national', surface: 'asphalt', lengthKm: 191 },
];
