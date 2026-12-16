import type { ParkCoaster, ParkDistrict } from './snapshot.mjs';
import type { PathNetwork, PathSegment, ZooEnclosure } from './zoo.mjs';
import type { FlatRideSpec } from './flatRides.mjs';

export type TreeKind = 'deciduous' | 'conifer' | 'palm';
export type KioskKind = 'food' | 'drink' | 'balloon';

export interface LayoutTree {
  kind: TreeKind;
  x: number;
  z: number;
  scale: number;
  yaw: number;
}

export interface LayoutHedge {
  x: number;
  z: number;
  angle: number;
  scale: number;
}

export interface LayoutFlowerbed {
  x: number;
  z: number;
  color: string;
  scale: number;
}

export interface LayoutLamp {
  x: number;
  z: number;
  angle: number;
}

export interface LayoutBench {
  x: number;
  z: number;
  angle: number;
}

export interface LayoutBin {
  x: number;
  z: number;
}

export interface LayoutKiosk {
  id: string;
  districtId: string;
  kind: KioskKind;
  color: string;
  x: number;
  z: number;
  angle: number;
}

export interface LayoutKerb {
  x: number;
  z: number;
  angle: number;
  length: number;
}

export interface LayoutQueueFence {
  x: number;
  z: number;
  angle: number;
  length: number;
}

export interface SceneryLayout {
  trees: LayoutTree[];
  hedges: LayoutHedge[];
  flowerbeds: LayoutFlowerbed[];
  lamps: LayoutLamp[];
  benches: LayoutBench[];
  bins: LayoutBin[];
  kiosks: LayoutKiosk[];
  kerbs: LayoutKerb[];
  queueFences: LayoutQueueFence[];
  totalInstances: number;
}

export interface BuildParkLayoutInput {
  districts?: readonly ParkDistrict[];
  coasters?: readonly ParkCoaster[];
  enclosures?: readonly ZooEnclosure[];
  flatRides?: readonly FlatRideSpec[];
  pathNetwork?: PathNetwork;
  seed?: number;
}

export function pointToSegmentDist(px: number, pz: number, seg: PathSegment): number;
export function buildParkLayout(input?: BuildParkLayoutInput): SceneryLayout;
