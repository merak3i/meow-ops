import type { Session } from '@/types/session';
import type { ParkVisitorGroup } from './snapshot.mjs';
import type { FlatRideSpec } from './flatRides.mjs';

export type CrowdAgentMode = 'walk' | 'queue';

export interface CrowdAgent {
  id: string;
  mode: CrowdAgentMode;
  source: Session['source'];
  shirtColor: string;
  headColor: string;
  hasBalloon: boolean;
  balloonColor: string;
  offset: number;
  speed: number;
  lane: number;
  queueX: number;
  queueZ: number;
  yaw: number;
  phase: number;
}

export interface CrowdPlan {
  agents: CrowdAgent[];
  totalCount: number;
  walkerCount: number;
  queueCount: number;
  balloonCount: number;
}

export interface BuildCrowdInput {
  visitors?: readonly ParkVisitorGroup[];
  flatRides?: readonly FlatRideSpec[];
  happyEnclosures?: number;
  freshShopRatio?: number;
  seed?: number;
}

export interface ParkRatingInput {
  activeCoasters?: number;
  totalCoasters?: number;
  totalShops?: number;
  dustyShops?: number;
  happyEnclosures?: number;
  totalEnclosures?: number;
  activeFlatRides?: number;
  placedProps?: number;
  brownout?: boolean;
}

export function computeParkRating(input?: ParkRatingInput): number;
export function buildCrowdAgents(input?: BuildCrowdInput): CrowdPlan;
