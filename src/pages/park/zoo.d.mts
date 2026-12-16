import type { CatType, Session } from '@/types/session';

export interface ZooSpeciesSpec {
  readonly catType: CatType;
  readonly species: string;
  readonly label: string;
  readonly color: string;
  readonly opacity: number;
}

export type PropKind =
  | 'shop'
  | 'coaster'
  | 'tree'
  | 'bench'
  | 'lamp'
  | 'feeder'
  | 'fountain'
  | 'statue'
  | 'hedge'
  | 'flowerbed'
  | 'kiosk'
  | 'balloon_stall';

export interface PropCatalogItem {
  readonly kind: PropKind;
  readonly label: string;
  readonly cost: number;
  readonly color: string;
}

export interface ZooEnclosure {
  catType: CatType;
  species: string;
  label: string;
  color: string;
  opacity: number;
  x: number;
  z: number;
  w: number;
  d: number;
  sessions7d: number;
  tokens7d: number;
  happiness: number;
  happy: boolean;
  feeding: number;
  adults: number;
  cubs: number;
}

export interface ZooAnimal {
  id: string;
  catType: CatType;
  isCub: boolean;
  parentId: string | null;
  enclosureX: number;
  enclosureZ: number;
  color: string;
  opacity: number;
  seed: number;
  phase: number;
  speed: number;
}

export interface ZooKeeper {
  source: Session['source'];
  catType: CatType;
  enclosureX: number;
  enclosureZ: number;
  color: string;
  sessions7d: number;
  phase: number;
}

export interface ParkZoo {
  enclosures: ZooEnclosure[];
  animals: ZooAnimal[];
  keepers: ZooKeeper[];
  happyEnclosures: number;
}

export interface PathSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  length: number;
  cumStart: number;
  cumEnd: number;
}

export interface PathNetwork {
  segments: PathSegment[];
  totalLength: number;
}

export interface PathSample {
  x: number;
  z: number;
  angle: number;
}

export const ZOO_SPECIES: readonly ZooSpeciesSpec[];
export const PROP_CATALOG: readonly PropCatalogItem[];

export function buildZoo(sessions?: readonly Session[], nowMs?: number): ParkZoo;
export function buildPathNetwork(): PathNetwork;
export function pathPoint(network: PathNetwork, t: number, out?: PathSample): PathSample;
