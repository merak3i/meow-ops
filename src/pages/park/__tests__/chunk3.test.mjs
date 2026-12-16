import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DAY_PRESETS, DAY_PRESET_HOURS, advanceHour, computeAtmosphere } from '../atmosphere.mjs';
import {
  DAY_MS,
  TIMELINE_DAYS,
  clampDayOffset,
  computeTimelineBounds,
  dayOffsetToMs,
  formatDayLabel,
} from '../timeline.mjs';
import { CAMERA_PRESETS, getCameraPreset, getCameraPresetByHotkey } from '../camera.mjs';
import { createParkAudio } from '../audio.mjs';

const HEX_RE = /^#[0-9a-f]{6}$/;

describe('atmosphere.mjs', () => {
  it('returns valid noon and night atmospheres with expected lighting contrast', () => {
    const noon = computeAtmosphere(DAY_PRESET_HOURS.noon, false);
    const night = computeAtmosphere(DAY_PRESET_HOURS.night, false);
    assert.match(noon.skyColor, HEX_RE);
    assert.match(noon.fogColor, HEX_RE);
    assert.match(night.skyColor, HEX_RE);
    assert.match(night.fogColor, HEX_RE);
    assert.equal(noon.skyColor, '#a8e0ff');
    assert.equal(noon.nightFactor, 0);
    assert.equal(night.nightFactor, 1);
    assert.ok(noon.ambientIntensity > night.ambientIntensity);
    assert.ok(noon.sunIntensity > night.sunIntensity);
    assert.ok(night.lampEmissive > noon.lampEmissive);
  });

  it('dims lighting and tints sky during brownout', () => {
    const nominal = computeAtmosphere(13, false);
    const brownout = computeAtmosphere(13, true);
    assert.notEqual(brownout.skyColor, nominal.skyColor);
    assert.ok(brownout.ambientIntensity < nominal.ambientIntensity);
    assert.ok(brownout.sunIntensity < nominal.sunIntensity);
  });

  it('keeps sunPosition finite and above ground across all 24 hours', () => {
    for (let h = 0; h < 24; h += 1.5) {
      const atm = computeAtmosphere(h, false);
      assert.equal(atm.sunPosition.length, 3);
      for (const coord of atm.sunPosition) assert.ok(Number.isFinite(coord));
      assert.ok(atm.sunPosition[1] >= 8, `expected sun y >= 8 at hour ${h}`);
    }
  });

  it('wraps advanceHour across midnight and ignores non-positive delta', () => {
    assert.equal(advanceHour(23, 10, 120), 1);
    assert.equal(advanceHour(12, 0, 120), 12);
    assert.equal(advanceHour(12, -5, 120), 12);
    assert.equal(DAY_PRESETS.length, 5);
  });
});

describe('timeline.mjs', () => {
  const fixedNow = Date.UTC(2026, 11, 17, 12, 0, 0);

  it('computes a 30-day window and scans session timestamps', () => {
    const sessions = [
      { started_at: '2026-12-01T08:00:00Z', ended_at: '2026-12-01T09:00:00Z' },
      { started_at: '2026-12-16T10:00:00Z', ended_at: '2026-12-16T11:30:00Z' },
    ];
    const bounds = computeTimelineBounds(sessions, fixedNow);
    assert.equal(bounds.days, TIMELINE_DAYS);
    assert.equal(bounds.maxMs, fixedNow);
    assert.equal(bounds.minMs, fixedNow - 30 * DAY_MS);
    assert.equal(bounds.earliestSessionMs, Date.UTC(2026, 11, 1, 8, 0, 0));
    assert.equal(bounds.latestSessionMs, Date.UTC(2026, 11, 16, 11, 30, 0));
  });

  it('clamps day offsets cleanly and avoids -0', () => {
    assert.equal(clampDayOffset(-50), -30);
    assert.equal(clampDayOffset(10), 0);
    assert.ok(Object.is(clampDayOffset(-0.2), 0));
    assert.equal(dayOffsetToMs(fixedNow, 0), fixedNow);
    assert.equal(dayOffsetToMs(fixedNow, -30), fixedNow - 30 * DAY_MS);
    assert.equal(dayOffsetToMs(fixedNow, -99), fixedNow - 30 * DAY_MS);
  });

  it('formats day labels deterministically in UTC', () => {
    assert.equal(formatDayLabel(0, fixedNow), 'Live');
    assert.equal(formatDayLabel(-15, dayOffsetToMs(fixedNow, -15)), 'Dec 2 (-15d)');
    assert.equal(formatDayLabel(-30, dayOffsetToMs(fixedNow, -30)), 'Nov 17 (-30d)');
  });
});

describe('camera.mjs', () => {
  it('defines 4 valid camera presets with unique ids and hotkeys 1-4', () => {
    assert.equal(CAMERA_PRESETS.length, 4);
    const ids = new Set();
    const keys = new Set();
    for (const preset of CAMERA_PRESETS) {
      ids.add(preset.id);
      keys.add(preset.hotkey);
      assert.equal(preset.position.length, 3);
      assert.equal(preset.target.length, 3);
      for (const n of [...preset.position, ...preset.target]) assert.ok(Number.isFinite(n));
    }
    assert.equal(ids.size, 4);
    assert.deepEqual([...keys].sort(), ['1', '2', '3', '4']);
    assert.equal(getCameraPreset('zoo')?.id, 'zoo');
    assert.equal(getCameraPreset('missing'), null);
    assert.equal(getCameraPresetByHotkey('3')?.id, 'coasters');
    assert.equal(getCameraPresetByHotkey('9'), null);
  });
});

describe('audio.mjs', () => {
  it('stays muted by default and is a safe no-op when AudioContext is undefined', () => {
    const audio = createParkAudio();
    assert.equal(audio.isEnabled(), false);
    assert.equal(audio.isSupported(), false);
    assert.equal(audio.setEnabled(true), false);
    assert.equal(audio.isEnabled(), false);
    assert.doesNotThrow(() => {
      audio.playPlace();
      audio.playRefund();
      audio.playSelect();
      audio.playPreset();
      audio.suspend();
      audio.resume();
      audio.dispose();
    });
  });

  it('only constructs AudioContext on setEnabled(true) and schedules cues cleanly', () => {
    let ctorCalls = 0;
    let oscStarts = 0;
    let suspendedCalls = 0;
    let resumedCalls = 0;
    let closedCalls = 0;

    class MockAudioContext {
      constructor() {
        ctorCalls += 1;
        this.state = 'running';
        this.currentTime = 1;
        this.destination = {};
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
          connect() {},
          start() {
            oscStarts += 1;
          },
          stop() {},
        };
      }
      createGain() {
        return {
          gain: {
            setValueAtTime() {},
            linearRampToValueAtTime() {},
            exponentialRampToValueAtTime() {},
          },
          connect() {},
        };
      }
      suspend() {
        suspendedCalls += 1;
        this.state = 'suspended';
        return Promise.resolve();
      }
      resume() {
        resumedCalls += 1;
        this.state = 'running';
        return Promise.resolve();
      }
      close() {
        closedCalls += 1;
        this.state = 'closed';
        return Promise.resolve();
      }
    }

    const prev = globalThis.AudioContext;
    globalThis.AudioContext = MockAudioContext;
    try {
      const audio = createParkAudio();
      assert.equal(ctorCalls, 0);
      assert.equal(audio.isSupported(), true);
      audio.playPlace();
      assert.equal(ctorCalls, 0);
      assert.equal(oscStarts, 0);
      assert.equal(audio.setEnabled(true), true);
      assert.equal(ctorCalls, 1);
      assert.equal(audio.isEnabled(), true);
      audio.playPlace();
      audio.playRefund();
      audio.playSelect();
      audio.playPreset();
      assert.equal(oscStarts, 6);
      audio.suspend();
      assert.equal(suspendedCalls, 1);
      audio.resume();
      assert.equal(resumedCalls, 1);
      assert.equal(audio.setEnabled(false), false);
      assert.equal(audio.isEnabled(), false);
      const countBeforeMuted = oscStarts;
      audio.playSelect();
      assert.equal(oscStarts, countBeforeMuted);
      audio.dispose();
      assert.equal(closedCalls, 1);
    } finally {
      if (prev === undefined) delete globalThis.AudioContext;
      else globalThis.AudioContext = prev;
    }
  });
});
