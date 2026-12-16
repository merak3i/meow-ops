export type CameraPresetId = 'plaza' | 'zoo' | 'coasters' | 'power';

export interface CameraPreset {
  readonly id: CameraPresetId;
  readonly label: string;
  readonly hotkey: '1' | '2' | '3' | '4';
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
}

export const CAMERA_PRESETS: readonly CameraPreset[];

export function getCameraPreset(id: CameraPresetId | string): CameraPreset | null;
export function getCameraPresetByHotkey(key: string): CameraPreset | null;
