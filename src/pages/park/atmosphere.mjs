export const DAY_PRESETS = Object.freeze([
  Object.freeze({ id: 'auto', label: 'Auto', hour: null }),
  Object.freeze({ id: 'dawn', label: 'Dawn', hour: 6.5 }),
  Object.freeze({ id: 'noon', label: 'Noon', hour: 13 }),
  Object.freeze({ id: 'dusk', label: 'Dusk', hour: 18.5 }),
  Object.freeze({ id: 'night', label: 'Night', hour: 22.5 }),
]);

export const DAY_PRESET_HOURS = Object.freeze({ dawn: 6.5, noon: 13, dusk: 18.5, night: 22.5 });

const KEYFRAMES = [
  {
    hour: 0,
    sky: '#0f172a',
    fog: '#1e293b',
    ambient: 0.42,
    sun: 0.38,
    night: 1,
    hemiSky: '#60a5fa',
    hemiGround: '#2d3f2e',
    hemiIntensity: 0.46,
    sunColor: '#bfdbfe',
    exposure: 0.9,
    fogNear: 56,
    fogFar: 140,
  },
  {
    hour: 5,
    sky: '#1e293b',
    fog: '#334155',
    ambient: 0.46,
    sun: 0.44,
    night: 0.9,
    hemiSky: '#60a5fa',
    hemiGround: '#334530',
    hemiIntensity: 0.48,
    sunColor: '#dbeafe',
    exposure: 0.92,
    fogNear: 58,
    fogFar: 144,
  },
  {
    hour: 6.5,
    sky: '#fdba74',
    fog: '#fed7aa',
    ambient: 0.6,
    sun: 0.9,
    night: 0.35,
    hemiSky: '#fed7aa',
    hemiGround: '#5a562d',
    hemiIntensity: 0.54,
    sunColor: '#fed7aa',
    exposure: 0.99,
    fogNear: 64,
    fogFar: 152,
  },
  {
    hour: 9,
    sky: '#93c5fd',
    fog: '#bae6fd',
    ambient: 0.72,
    sun: 1.12,
    night: 0,
    hemiSky: '#bae6fd',
    hemiGround: '#5c7a29',
    hemiIntensity: 0.6,
    sunColor: '#fff7e0',
    exposure: 1.04,
    fogNear: 68,
    fogFar: 160,
  },
  {
    hour: 13,
    sky: '#a8e0ff',
    fog: '#a8e0ff',
    ambient: 0.78,
    sun: 1.25,
    night: 0,
    hemiSky: '#bae6fd',
    hemiGround: '#5c7a29',
    hemiIntensity: 0.65,
    sunColor: '#fff4d6',
    exposure: 1.08,
    fogNear: 72,
    fogFar: 165,
  },
  {
    hour: 17,
    sky: '#93c5fd',
    fog: '#fde68a',
    ambient: 0.68,
    sun: 1.05,
    night: 0.05,
    hemiSky: '#fde68a',
    hemiGround: '#5f6c2a',
    hemiIntensity: 0.58,
    sunColor: '#fde68a',
    exposure: 1.03,
    fogNear: 66,
    fogFar: 156,
  },
  {
    hour: 18.5,
    sky: '#f97316',
    fog: '#fb923c',
    ambient: 0.62,
    sun: 0.88,
    night: 0.45,
    hemiSky: '#fde68a',
    hemiGround: '#6b5b34',
    hemiIntensity: 0.56,
    sunColor: '#fdba74',
    exposure: 1.0,
    fogNear: 64,
    fogFar: 152,
  },
  {
    hour: 20.5,
    sky: '#1e1b4b',
    fog: '#312e81',
    ambient: 0.46,
    sun: 0.44,
    night: 0.88,
    hemiSky: '#60a5fa',
    hemiGround: '#2e3c42',
    hemiIntensity: 0.48,
    sunColor: '#bfdbfe',
    exposure: 0.92,
    fogNear: 58,
    fogFar: 142,
  },
  {
    hour: 22.5,
    sky: '#0f172a',
    fog: '#1e293b',
    ambient: 0.42,
    sun: 0.38,
    night: 1,
    hemiSky: '#60a5fa',
    hemiGround: '#2d3f2e',
    hemiIntensity: 0.46,
    sunColor: '#bfdbfe',
    exposure: 0.9,
    fogNear: 56,
    fogFar: 140,
  },
  {
    hour: 24,
    sky: '#0f172a',
    fog: '#1e293b',
    ambient: 0.42,
    sun: 0.38,
    night: 1,
    hemiSky: '#60a5fa',
    hemiGround: '#2d3f2e',
    hemiIntensity: 0.46,
    sunColor: '#bfdbfe',
    exposure: 0.9,
    fogNear: 56,
    fogFar: 140,
  },
];

function normalizeHour(hour) {
  if (typeof hour !== 'number' || !Number.isFinite(hour)) return 13;
  const wrapped = ((hour % 24) + 24) % 24;
  return wrapped === 0 ? 0 : wrapped;
}

function hexToRgb(hex) {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const num = Number.parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r, g, b) {
  const toByte = (v) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpHex(hexA, hexB, t) {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return rgbToHex(lerp(r1, r2, t), lerp(g1, g2, t), lerp(b1, b2, t));
}

function computeSunPosition(h) {
  const solarAngle = ((h - 6) / 12) * Math.PI;
  const sinVal = Math.sin(solarAngle);
  if (sinVal >= 0) {
    const x = Math.round(Math.cos(solarAngle) * 34 * 100) / 100;
    const y = Math.round(Math.max(8, sinVal * 38) * 100) / 100;
    return [x, y, 18];
  }
  const moonAngle = ((h >= 18 ? h - 18 : h + 6) / 12) * Math.PI;
  const x = Math.round(Math.cos(moonAngle) * -26 * 100) / 100;
  const y = Math.round(Math.max(12, Math.sin(moonAngle) * 28) * 100) / 100;
  return [x, y, -14];
}

export function advanceHour(hour, deltaSec, dayLengthSec = 120) {
  const base = normalizeHour(hour);
  if (
    typeof deltaSec !== 'number' ||
    !Number.isFinite(deltaSec) ||
    deltaSec <= 0 ||
    typeof dayLengthSec !== 'number' ||
    !Number.isFinite(dayLengthSec) ||
    dayLengthSec <= 0
  ) {
    return base;
  }
  return normalizeHour(base + (deltaSec / dayLengthSec) * 24);
}

export function computeAtmosphere(hour, brownout = false) {
  const h = normalizeHour(hour);
  let low = KEYFRAMES[0];
  let high = KEYFRAMES[KEYFRAMES.length - 1];

  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    const a = KEYFRAMES[i];
    const b = KEYFRAMES[i + 1];
    if (h >= a.hour && h <= b.hour) {
      low = a;
      high = b;
      break;
    }
  }

  const span = high.hour - low.hour;
  const t = span > 0 ? (h - low.hour) / span : 0;

  let skyColor = lerpHex(low.sky, high.sky, t);
  let fogColor = lerpHex(low.fog, high.fog, t);
  let ambientIntensity = lerp(low.ambient, high.ambient, t);
  let sunIntensity = lerp(low.sun, high.sun, t);
  const nightFactor = Math.max(0, Math.min(1, lerp(low.night, high.night, t)));

  let hemiSky = lerpHex(low.hemiSky, high.hemiSky, t);
  let hemiGround = lerpHex(low.hemiGround, high.hemiGround, t);
  let hemiIntensity = lerp(low.hemiIntensity, high.hemiIntensity, t);
  let sunColor = lerpHex(low.sunColor, high.sunColor, t);
  let exposure = lerp(low.exposure, high.exposure, t);
  let fogNear = lerp(low.fogNear, high.fogNear, t);
  let fogFar = lerp(low.fogFar, high.fogFar, t);

  if (brownout) {
    const brownoutTint = lerpHex('#8e9bae', '#334155', nightFactor);
    skyColor = lerpHex(skyColor, brownoutTint, 0.45);
    fogColor = lerpHex(fogColor, brownoutTint, 0.45);
    ambientIntensity *= 0.78;
    sunIntensity *= 0.76;
    hemiSky = lerpHex(hemiSky, brownoutTint, 0.42);
    hemiGround = lerpHex(hemiGround, '#334155', 0.35);
    sunColor = lerpHex(sunColor, '#cbd5e1', 0.42);
    hemiIntensity *= 0.82;
    exposure *= 0.92;
    fogNear *= 0.9;
    fogFar *= 0.9;
  }

  return {
    hour: h,
    skyColor,
    fogColor,
    ambientIntensity: Math.round(ambientIntensity * 1000) / 1000,
    sunIntensity: Math.round(sunIntensity * 1000) / 1000,
    sunPosition: computeSunPosition(h),
    nightFactor: Math.round(nightFactor * 1000) / 1000,
    lampEmissive: Math.round((0.35 + nightFactor * 1.45) * 1000) / 1000,
    hemiSky,
    hemiGround,
    hemiIntensity: Math.round(hemiIntensity * 1000) / 1000,
    sunColor,
    exposure: Math.round(exposure * 1000) / 1000,
    fogNear: Math.round(fogNear * 100) / 100,
    fogFar: Math.round(fogFar * 100) / 100,
  };
}
