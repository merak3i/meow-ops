import { DAY_PRESETS, type DayMode } from './atmosphere.mjs';
import { CAMERA_PRESETS, type CameraPresetId } from './camera.mjs';
import { TIMELINE_DAYS, formatDayLabel } from './timeline.mjs';

export interface ParkControlsBarProps {
  activePresetId: CameraPresetId | null;
  onSelectPreset: (id: CameraPresetId) => void;
  dayMode: DayMode;
  onSelectDayMode: (mode: DayMode) => void;
  soundOn: boolean;
  soundSupported: boolean;
  onToggleSound: () => void;
  dayOffset: number;
  targetMs: number;
  scrubberPlaying: boolean;
  onChangeDayOffset: (offset: number) => void;
  onToggleScrubberPlay: () => void;
  onJumpLive: () => void;
}

export default function ParkControlsBar({
  activePresetId,
  onSelectPreset,
  dayMode,
  onSelectDayMode,
  soundOn,
  soundSupported,
  onToggleSound,
  dayOffset,
  targetMs,
  scrubberPlaying,
  onChangeDayOffset,
  onToggleScrubberPlay,
  onJumpLive,
}: ParkControlsBarProps) {
  const dayLabel = formatDayLabel(dayOffset, targetMs);

  return (
    <div className="mp-controls-strip" role="region" aria-label="Park controls">
      <div className="mp-controls-group" aria-label="Camera presets">
        {CAMERA_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`mp-btn mp-btn--sm ${activePresetId === preset.id ? 'mp-btn--active' : ''}`}
            onClick={() => onSelectPreset(preset.id)}
            title={`Jump camera to ${preset.label} (${preset.hotkey})`}
          >
            {preset.label} ({preset.hotkey})
          </button>
        ))}
      </div>

      <div className="mp-controls-divider" aria-hidden="true" />

      <div className="mp-controls-group" aria-label="Time of day">
        {DAY_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`mp-btn mp-btn--sm ${dayMode === preset.id ? 'mp-btn--active' : ''}`}
            onClick={() => onSelectDayMode(preset.id)}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="mp-controls-divider" aria-hidden="true" />

      <div className="mp-controls-group mp-scrubber-group" aria-label="30-day timeline">
        <button
          type="button"
          className={`mp-btn mp-btn--sm ${scrubberPlaying ? 'mp-btn--active' : ''}`}
          onClick={onToggleScrubberPlay}
          title="Replay 30-day park growth (Space)"
        >
          {scrubberPlaying ? 'Pause' : 'Play'}
        </button>
        <input
          type="range"
          className="mp-scrubber-range"
          min={-TIMELINE_DAYS}
          max={0}
          step={1}
          value={dayOffset}
          aria-label="Park history day offset"
          onChange={(e) => onChangeDayOffset(Number(e.target.value))}
        />
        <span className="mp-scrubber-label">{dayLabel}</span>
        <button
          type="button"
          className={`mp-btn mp-btn--sm ${dayOffset === 0 ? 'mp-btn--active' : ''}`}
          disabled={dayOffset === 0}
          onClick={onJumpLive}
        >
          Live
        </button>
      </div>

      <div className="mp-controls-divider" aria-hidden="true" />

      <button
        type="button"
        className={`mp-btn mp-btn--sm ${soundOn ? 'mp-btn--active' : ''}`}
        disabled={!soundSupported}
        onClick={onToggleSound}
        title={soundSupported ? 'Toggle synthesized toybox audio (M)' : 'Web Audio unavailable'}
      >
        {soundOn ? 'Sound: ON' : 'Sound: OFF'}
      </button>
    </div>
  );
}
