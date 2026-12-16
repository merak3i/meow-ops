import { buildPathNetwork } from './zoo.mjs';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const POWER_PLANT_X = 0;
const POWER_PLANT_Z = -18;
const POWER_PLANT_RADIUS = 4.2;
const PLAZA_RADIUS = 6.2;

export const FLAT_RIDE_CATALOG = Object.freeze([
  {
    id: 'ride-wave-swinger',
    kind: 'wave_swinger',
    label: 'Wave Swinger',
    source: 'claude',
    color: '#dc2626',
    accentColor: '#fffbeb',
    radius: 3.4,
    anchorX: 25.5,
    anchorZ: 10.5,
  },
  {
    id: 'ride-drop-tower',
    kind: 'drop_tower',
    label: 'Sky Drop Tower',
    source: 'codex',
    color: '#22c55e',
    accentColor: '#fef08a',
    radius: 2.8,
    anchorX: 26.5,
    anchorZ: -8.5,
  },
  {
    id: 'ride-ferris-wheel',
    kind: 'ferris_wheel',
    label: 'Grand Observation Wheel',
    source: 'cursor',
    color: '#2563eb',
    accentColor: '#fffbeb',
    radius: 3.8,
    anchorX: 16.5,
    anchorZ: 24.5,
  },
  {
    id: 'ride-carousel',
    kind: 'carousel',
    label: 'Royal Cat Carousel',
    source: 'aider',
    color: '#a855f7',
    accentColor: '#fffbeb',
    radius: 3.4,
    anchorX: 2.0,
    anchorZ: 26.5,
  },
  {
    id: 'ride-helter-skelter',
    kind: 'helter_skelter',
    label: 'Spiral Lighthouse Slide',
    source: 'antigravity',
    color: '#facc15',
    accentColor: '#2563eb',
    radius: 3.0,
    anchorX: -12.5,
    anchorZ: 26.5,
  },
  {
    id: 'ride-tea-cups',
    kind: 'tea_cups',
    label: 'Spinning Tea Cups',
    source: 'hermes',
    color: '#ec4899',
    accentColor: '#fffbeb',
    radius: 3.2,
    anchorX: -26.5,
    anchorZ: -9.5,
  },
]);

function getSessionTimeMs(session) {
  const raw = session?.started_at ?? session?.startedAt ?? session?.timestamp ?? session?.created_at;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function getSessionTokens(session) {
  const total = session?.tokens ?? session?.total_tokens ?? session?.totalTokens;
  if (typeof total === 'number' && Number.isFinite(total)) return Math.max(0, total);
  const input = typeof session?.input_tokens === 'number' ? session.input_tokens : 0;
  const output = typeof session?.output_tokens === 'number' ? session.output_tokens : 0;
  return Math.max(0, input + output);
}

function pointToSegmentDist(px, pz, seg) {
  const dx = seg.x2 - seg.x1;
  const dz = seg.z2 - seg.z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq <= 0.0001) return Math.hypot(px - seg.x1, pz - seg.z1);
  const t = Math.max(0, Math.min(1, ((px - seg.x1) * dx + (pz - seg.z1) * dz) / lenSq));
  const projX = seg.x1 + t * dx;
  const projZ = seg.z1 + t * dz;
  return Math.hypot(px - projX, pz - projZ);
}

function isBlocked(x, z, radius, obstacles) {
  if (Math.hypot(x, z) < PLAZA_RADIUS + radius) return true;
  if (Math.hypot(x - POWER_PLANT_X, z - POWER_PLANT_Z) < POWER_PLANT_RADIUS + radius) return true;

  // Avoid north coaster arc band (r ~ 27, z < -10)
  const rFromOrigin = Math.hypot(x, z);
  if (z < -10 && Math.abs(rFromOrigin - 27) < 5.5 + radius) return true;

  for (const d of obstacles.districts) {
    const halfW = (d.w ?? 6) / 2 + radius + 1.0;
    const halfD = (d.d ?? 6) / 2 + radius + 1.0;
    if (Math.abs(x - d.x) < halfW && Math.abs(z - d.z) < halfD) return true;
  }

  for (const e of obstacles.enclosures) {
    const halfW = (e.w ?? 5.6) / 2 + radius + 1.2;
    const halfD = (e.d ?? 4.6) / 2 + radius + 1.2;
    if (Math.abs(x - e.x) < halfW && Math.abs(z - e.z) < halfD) return true;
  }

  for (const c of obstacles.coasters) {
    const cRad = (c.radius ?? 4.5) + radius + 1.5;
    if (Math.hypot(x - c.x, z - c.z) < cRad) return true;
  }

  for (const placed of obstacles.placedRides) {
    if (Math.hypot(x - placed.x, z - placed.z) < placed.radius + radius + 1.8) return true;
  }

  for (const seg of obstacles.pathNetwork.segments) {
    if (pointToSegmentDist(x, z, seg) < seg.width / 2 + radius + 0.6) return true;
  }

  return false;
}

function resolveRidePosition(spec, obstacles) {
  if (!isBlocked(spec.anchorX, spec.anchorZ, spec.radius, obstacles)) {
    return { x: spec.anchorX, z: spec.anchorZ };
  }

  // Deterministic spiral search around anchor if an obstacle overlaps
  for (let ring = 1; ring <= 8; ring++) {
    const dist = ring * 2.5;
    for (let step = 0; step < 12; step++) {
      const a = (step / 12) * Math.PI * 2;
      const cx = Number((spec.anchorX + Math.cos(a) * dist).toFixed(2));
      const cz = Number((spec.anchorZ + Math.sin(a) * dist).toFixed(2));
      if (Math.abs(cx) > 44 || Math.abs(cz) > 44) continue;
      if (!isBlocked(cx, cz, spec.radius, obstacles)) {
        return { x: cx, z: cz };
      }
    }
  }

  return { x: spec.anchorX, z: spec.anchorZ };
}

export function buildFlatRides(input = {}) {
  const sessions = input.sessions ?? [];
  const nowMs = typeof input.now === 'number' ? input.now : Date.now();
  const cutoff = nowMs - SEVEN_DAYS_MS;

  const districts = input.districts ?? [];
  const coasters = input.coasters ?? [];
  const enclosures = input.enclosures ?? [];
  const pathNetwork = input.pathNetwork ?? buildPathNetwork();

  const bySource = new Map();
  for (const spec of FLAT_RIDE_CATALOG) {
    bySource.set(spec.source, { sessions7d: 0, tokens7d: 0 });
  }

  for (const s of sessions) {
    if (!s || typeof s !== 'object') continue;
    const t = getSessionTimeMs(s);
    if (t > 0 && (t < cutoff || t > nowMs)) continue;
    const bucket = bySource.get(s.source);
    if (!bucket) continue;
    bucket.sessions7d += 1;
    bucket.tokens7d += getSessionTokens(s);
  }

  const placedRides = [];
  const obstacles = { districts, coasters, enclosures, pathNetwork, placedRides };

  for (let i = 0; i < FLAT_RIDE_CATALOG.length; i++) {
    const spec = FLAT_RIDE_CATALOG[i];
    const bucket = bySource.get(spec.source);
    const pos = resolveRidePosition(spec, obstacles);
    const active = bucket.sessions7d > 0;
    const speed = active
      ? Number(Math.min(2.2, 0.45 + Math.log1p(bucket.sessions7d) * 0.48).toFixed(3))
      : 0;
    const queueCount = active
      ? Math.min(18, 4 + Math.floor(Math.log1p(bucket.sessions7d) * 5))
      : 0;

    // Entrance faces toward central plaza
    const entranceAngle = Math.atan2(-pos.x, -pos.z);

    const ride = {
      id: spec.id,
      kind: spec.kind,
      label: spec.label,
      source: spec.source,
      color: spec.color,
      accentColor: spec.accentColor,
      x: pos.x,
      z: pos.z,
      radius: spec.radius,
      entranceAngle: Number(entranceAngle.toFixed(4)),
      sessions7d: bucket.sessions7d,
      tokens7d: bucket.tokens7d,
      active,
      speed,
      queueCount,
    };
    placedRides.push(ride);
  }

  return placedRides;
}
