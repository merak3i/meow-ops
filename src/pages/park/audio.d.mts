export interface ParkAudio {
  isEnabled(): boolean;
  isSupported(): boolean;
  setEnabled(enabled: boolean): boolean;
  playPlace(): void;
  playRefund(): void;
  playSelect(): void;
  playPreset(): void;
  suspend(): void;
  resume(): void;
  dispose(): void;
}

export function createParkAudio(): ParkAudio;
