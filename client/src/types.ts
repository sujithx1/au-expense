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
  createdAt: string;
  updatedAt: string;
}

// What the form sends. screenshot: omitted = keep, null = remove, data URL = new image
export interface RideInput {
  date: string;
  slot: Slot;
  ride: RideType;
  app: AppName;
  amount: number;
  note: string;
  screenshot?: string | null;
}
