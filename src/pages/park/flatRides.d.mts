import type { Session } from '@/types/session';
import type { ParkCoaster, ParkDistrict } from './snapshot.mjs';
import type { PathNetwork, ZooEnclosure } from './zoo.mjs';

export type FlatRideKind =
  | 'wave_swinger'
  | 'drop_tower'
  | 'ferris_wheel'
  | 'carousel'
  | 'helter_skelter'
  | 'tea_cups';

export interface FlatRideCatalogItem {
  readonly id: string;
  readonly kind: FlatRideKind;
  readonly label: string;
  readonly source: Session['source'];
  readonly color: string;
  readonly accentColor: string;
  readonly radius: number;
  readonly anchorX: number;
  readonly anchorZ: number;
}

export interface FlatRideSpec {
  id: string;
  kind: FlatRideKind;
  label: string;
  source: Session['source'];
  color: string;
  accentColor: string;
  x: number;
  z: number;
  radius: number;
  entranceAngle: number;
  sessions7d: number;
  tokens7d: number;
  active: boolean;
  speed: number;
  queueCount: number;
}

export interface BuildFlatRidesInput {
  sessions?: readonly Session[];
  now?: number;
  districts?: readonly ParkDistrict[];
  coasters?: readonly ParkCoaster[];
  enclosures?: readonly ZooEnclosure[];
  pathNetwork?: PathNetwork;
}

export const FLAT_RIDE_CATALOG: readonly FlatRideCatalogItem[];

export function buildFlatRides(input?: BuildFlatRidesInput): FlatRideSpec[];
