export type DayMode = 'auto' | 'dawn' | 'noon' | 'dusk' | 'night';

export interface DayPresetSpec {
  readonly id: DayMode;
  readonly label: string;
  readonly hour: number | null;
}

export interface Atmosphere {
  readonly hour: number;
  readonly skyColor: string;
  readonly fogColor: string;
  readonly ambientIntensity: number;
  readonly sunIntensity: number;
  readonly sunPosition: readonly [number, number, number];
  readonly nightFactor: number;
  readonly lampEmissive: number;
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly sunColor: string;
  readonly exposure: number;
  readonly fogNear: number;
  readonly fogFar: number;
}

export const DAY_PRESETS: readonly DayPresetSpec[];
export const DAY_PRESET_HOURS: Readonly<Record<Exclude<DayMode, 'auto'>, number>>;

export function advanceHour(hour: number, deltaSec: number, dayLengthSec?: number): number;
export function computeAtmosphere(hour: number, brownout?: boolean): Atmosphere;
