import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DAY_PRESET_HOURS, computeAtmosphere } from '../atmosphere.mjs';

const HEX_RE = /^#[0-9a-f]{6}$/;

describe('atmosphere.mjs (Milestone 3 Part 4 fields)', () => {
  it('matches art bible noon values exactly', () => {
    const noon = computeAtmosphere(DAY_PRESET_HOURS.noon, false);
    assert.equal(noon.exposure, 1.08);
    assert.equal(noon.hemiSky, '#bae6fd');
    assert.equal(noon.hemiGround, '#5c7a29');
    assert.equal(noon.hemiIntensity, 0.65);
    assert.equal(noon.sunColor, '#fff4d6');
    assert.equal(noon.fogNear, 72);
    assert.equal(noon.fogFar, 165);
  });

  it('produces warm amber dusk and deep blue low-exposure night', () => {
    const noon = computeAtmosphere(DAY_PRESET_HOURS.noon, false);
    const dusk = computeAtmosphere(DAY_PRESET_HOURS.dusk, false);
    const night = computeAtmosphere(DAY_PRESET_HOURS.night, false);
    for (const a of [dusk, night]) {
      assert.match(a.hemiSky, HEX_RE);
      assert.match(a.hemiGround, HEX_RE);
      assert.match(a.sunColor, HEX_RE);
    }
    assert.ok(dusk.exposure < noon.exposure);
    assert.ok(night.exposure < dusk.exposure);
    assert.ok(night.hemiIntensity < dusk.hemiIntensity);
    assert.ok(dusk.hemiIntensity < noon.hemiIntensity);
    assert.ok(night.fogFar < noon.fogFar);
  });

  it('interpolates new fields smoothly across all 24 hours', () => {
    for (let h = 0; h < 24; h += 0.75) {
      const atm = computeAtmosphere(h, false);
      assert.match(atm.hemiSky, HEX_RE);
      assert.match(atm.hemiGround, HEX_RE);
      assert.match(atm.sunColor, HEX_RE);
      assert.ok(Number.isFinite(atm.hemiIntensity) && atm.hemiIntensity > 0);
      assert.ok(Number.isFinite(atm.exposure) && atm.exposure > 0);
      assert.ok(Number.isFinite(atm.fogNear) && atm.fogNear > 0);
      assert.ok(Number.isFinite(atm.fogFar) && atm.fogFar > atm.fogNear);
    }
  });

  it('dims, tints and tightens fog during brownout', () => {
    const nominal = computeAtmosphere(13, false);
    const brownout = computeAtmosphere(13, true);
    assert.notEqual(brownout.hemiSky, nominal.hemiSky);
    assert.notEqual(brownout.hemiGround, nominal.hemiGround);
    assert.notEqual(brownout.sunColor, nominal.sunColor);
    assert.ok(brownout.hemiIntensity < nominal.hemiIntensity);
    assert.ok(brownout.exposure < nominal.exposure);
    assert.ok(brownout.fogNear < nominal.fogNear);
    assert.ok(brownout.fogFar < nominal.fogFar);
  });

  it('is pure and deterministic', () => {
    assert.deepStrictEqual(computeAtmosphere(15.25, false), computeAtmosphere(15.25, false));
    assert.deepStrictEqual(computeAtmosphere(19.5, true), computeAtmosphere(19.5, true));
  });
});
