/** Shapes returned by the Django API (see docs/openapi.yaml). Money is a decimal string. */

export type Role = "SUPER_ADMIN" | "ADMIN" | "STUDIO" | "VENUE_OWNER" | "SERVICE_PROVIDER" | "USER";

export interface Me {
  is_verified: boolean;
  id: string;
  phone_number: string;
  is_phone_verified: boolean;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  role: Role;
  profile_picture: string | null;
  address: string;
  pinfl_masked: string | null;
  permissions: string[];
  last_login: string | null;
  created_at: string;
}

export interface Paginated<T> {
  count: number;
  page: number;
  page_size: number;
  total_pages: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

// ------------------------------------------------------------------ services
export type Region =
  | "TASHKENT_CITY"
  | "TASHKENT"
  | "ANDIJAN"
  | "BUKHARA"
  | "FERGANA"
  | "JIZZAKH"
  | "KHOREZM"
  | "NAMANGAN"
  | "NAVOI"
  | "KASHKADARYA"
  | "KARAKALPAKSTAN"
  | "SAMARKAND"
  | "SIRDARYO"
  | "SURKHANDARYA";
export type ServiceCategory = "KORTEJ" | "HOME_DECOR" | "BIRTHDAY_DECOR";
export type PublicationStatus = "PRIVATE" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "SUSPENDED";
export type MembershipRole = "OWNER" | "MANAGER" | "VIEWER";
export type Capability = "VIEW" | "EDIT_PROFILE" | "MANAGE_PACKAGES" | "MANAGE_BOOKINGS" | "MANAGE_SCHEDULE" | "MANAGE_MEMBERS";
export type PriceUnit = "FIXED" | "HOURLY";

export interface ProviderImage {
  id: string;
  image: string;
  position: number;
  created_at: string;
}

export interface Provider {
  is_verified: boolean;
  id: string;
  name: string;
  category: ServiceCategory;
  description: string;
  address: string;
  region: Region;
  district: string;
  phone_number: string;
  cover_image: string | null;
  base_price: string;
  currency: "UZS";
  daily_capacity: number;
  is_active: boolean;
  publication_status: PublicationStatus;
  images: ProviderImage[];
  package_count: number;
  car_count: number;
  membership_role: MembershipRole | null;
  membership_capabilities: Capability[];
  created_at: string;
  updated_at: string;
}

export interface ServicePackage {
  id: string;
  name: string;
  description: string;
  price: string;
  price_unit: PriceUnit;
  min_hours: number;
  includes: string[];
  image: string | null;
  is_active: boolean;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface KortejCar {
  id: string;
  brand: string;
  model: string;
  color: string;
  year: number | null;
  seats: number;
  hourly_price: string;
  min_hours: number;
  with_driver: boolean;
  decoration_included: boolean;
  image: string | null;
  is_active: boolean;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface ProviderMember {
  id: string;
  user: { id: string; full_name: string; phone_number: string };
  role: MembershipRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
