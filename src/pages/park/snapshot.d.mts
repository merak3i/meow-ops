import type { Session } from '@/types/session';
import type { ParkZoo } from './zoo.mjs';

export interface RosterDistrict {
  id: string;
  name: string;
  color: string;
}

export interface RosterShop {
  id: string;
  name: string;
  district: string;
  tier: 1 | 2 | 3;
  lastTouched: string;
}

export interface Roster {
  version: 1;
  budgetUsdPerWeek: number;
  districts: RosterDistrict[];
  shops: RosterShop[];
}

export interface ParkDistrict {
  id: string;
  name: string;
  color: string;
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface ParkShop {
  id: string;
  name: string;
  districtId: string;
  tier: 1 | 2 | 3;
  dusty: boolean;
  lastTouched: string;
  x: number;
  z: number;
}

export type CoasterStyle = 'figure8' | 'camelback' | 'spiral';

export interface ParkCoaster {
  project: string;
  sessions7d: number;
  tokens7d: number;
  cost7d: number;
  cars: number;
  speed: number;
  active: boolean;
  x: number;
  z: number;
  radius: number;
  seed: number;
  color: string;
  style: CoasterStyle;
}

export interface ParkGrid {
  spend7d: number;
  budget: number;
  load: number;
  brownout: boolean;
}

export interface ParkVisitorGroup {
  source: Session['source'];
  count: number;
}

export interface ParkTotals {
  districts: number;
  shops: number;
  dustyShops: number;
  activeCoasters: number;
  totalCoasters: number;
  happyEnclosures: number;
  visitors: number;
  coins: number;
}

export interface ParkSnapshot {
  districts: ParkDistrict[];
  shops: ParkShop[];
  coasters: ParkCoaster[];
  zoo: ParkZoo;
  grid: ParkGrid;
  visitors: ParkVisitorGroup[];
  totals: ParkTotals;
}

export function validateRoster(raw: unknown): Roster | null;

export function buildParkSnapshot(input: {
  sessions?: readonly Session[];
  roster?: Roster | null;
  now?: number | Date | string;
}): ParkSnapshot;
