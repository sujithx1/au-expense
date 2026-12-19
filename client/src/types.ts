export const SLOTS = ['Morning', 'Evening', 'Other'] as const;
export const RIDES = ['Auto', 'Cab', 'Bike'] as const;
export const APPS = ['Rapido', 'Uber', 'Ola', 'Namma Yatri', 'Cash', 'Other'] as const;

export type Slot = (typeof SLOTS)[number];
export type RideType = (typeof RIDES)[number];
export type AppName = (typeof APPS)[number];

export interface User {
  id: number;
  name: string;
  email: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

// A ride as the API returns it
export interface Ride {
  id: number;
  date: string; // YYYY-MM-DD
  slot: Slot;
  ride: RideType;
  app: AppName;
  amount: number;
  note: string;
  hasShot: boolean;
  screenshotUrl: string | null; // signed Cloudinary link
  thumbUrl: string | null; // small signed Cloudinary thumbnail
  createdAt: string;
  updatedAt: string;
}

// Result of a direct browser → Cloudinary upload, checked by the API before it is saved
export interface CloudinaryUpload {
  publicId: string;
  version: number;
  signature: string;
}

// What the form sends. screenshot: omitted = keep, null = remove, upload result = new image
export interface RideInput {
  date: string;
  slot: Slot;
  ride: RideType;
  app: AppName;
  amount: number;
  note: string;
  screenshot?: CloudinaryUpload | null;
}
