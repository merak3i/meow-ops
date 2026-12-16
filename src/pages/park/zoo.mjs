const DAY_MS = 86_400_000;
const SEVEN_DAYS_MS = 7 * DAY_MS;
const MAX_ADULTS = 48;
const MAX_CUBS = 24;
const MAX_KEEPERS = 6;
const ENCLOSURE_W = 5.2;
const ENCLOSURE_D = 4.4;

const VALID_SOURCES = ['claude', 'codex', 'cursor', 'aider', 'antigravity', 'hermes'];

const SOURCE_COLORS = {
  claude: '#f97316',
  codex: '#22c55e',
  cursor: '#38bdf8',
  aider: '#a855f7',
  antigravity: '#ec4899',
  hermes: '#eab308',
};

export const ZOO_SPECIES = Object.freeze([
  Object.freeze({
    catType: 'builder',
    species: 'Tiger',
    label: 'Tiger Paddock',
    color: '#f97316',
    opacity: 1,
  }),
  Object.freeze({
    catType: 'detective',
    species: 'Lynx',
    label: 'Lynx Paddock',
    color: '#38bdf8',
    opacity: 1,
  }),
  Object.freeze({
    catType: 'commander',
    species: 'Lion',
    label: 'Lion Paddock',
    color: '#ef4444',
    opacity: 1,
  }),
  Object.freeze({
    catType: 'architect',
    species: 'Panther',
    label: 'Panther Paddock',
    color: '#a855f7',
    opacity: 1,
  }),
  Object.freeze({
    catType: 'guardian',
    species: 'Snow Leopard',
    label: 'Snow Leopard Paddock',
    color: '#22c55e',
    opacity: 1,
  }),
  Object.freeze({
    catType: 'storyteller',
    species: 'Cheetah',
    label: 'Cheetah Paddock',
    color: '#f472b6',
    opacity: 1,
  }),
  Object.freeze({
    catType: 'ghost',
    species: 'Ghost Kitten',
    label: 'Ghost Petting Zoo',
    color: '#cbd5e1',
    opacity: 0.65,
  }),
]);

export const PROP_CATALOG = Object.freeze([
  Object.freeze({ kind: 'shop', label: 'Planned Shop', cost: 0, color: '#38bdf8' }),
  Object.freeze({ kind: 'coaster', label: 'Planned Coaster', cost: 0, color: '#a855f7' }),
  Object.freeze({ kind: 'tree', label: 'Tree', cost: 5, color: '#22c55e' }),
  Object.freeze({ kind: 'bench', label: 'Bench', cost: 5, color: '#b45309' }),
  Object.freeze({ kind: 'lamp', label: 'Lamp', cost: 8, color: '#fbbf24' }),
  Object.freeze({ kind: 'feeder', label: 'Zoo Feeder', cost: 10, color: '#f97316' }),
  Object.freeze({ kind: 'fountain', label: 'Fountain', cost: 15, color: '#0ea5e9' }),
  Object.freeze({ kind: 'statue', label: 'Cat Statue', cost: 25, color: '#e2e8f0' }),
  Object.freeze({ kind: 'hedge', label: 'Hedge Row', cost: 3, color: '#2f6f2a' }),
  Object.freeze({ kind: 'flowerbed', label: 'Flower Bed', cost: 4, color: '#ec4899' }),
  Object.freeze({ kind: 'kiosk', label: 'Food Kiosk', cost: 10, color: '#dc2626' }),
  Object.freeze({ kind: 'balloon_stall', label: 'Balloon Stall', cost: 9, color: '#facc15' }),
]);

const SPECIES_BY_TYPE = new Map(ZOO_SPECIES.map((spec) => [spec.catType, spec]));

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function sessionTimeMs(session) {
  const raw = session?.ended_at || session?.started_at;
  if (typeof raw !== 'string') return NaN;
  return Date.parse(raw);
}

function finiteNonNegative(value) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function resolveCatType(session) {
  if (session?.is_ghost) return 'ghost';
  if (typeof session?.cat_type === 'string' && SPECIES_BY_TYPE.has(session.cat_type)) {
    return session.cat_type;
  }
  return 'builder';
}

function layoutEnclosureCoords(index, total) {
  const half = (total - 1) / 2;
  const norm = half > 0 ? (index - half) / half : 0;
  const x = Number((norm * 18.6).toFixed(3));
  const z = Number((18.5 - norm * norm * 4.5).toFixed(3));
  return { x, z };
}

export function buildZoo(sessions = [], nowMs = Date.now()) {
  const safeSessions = Array.isArray(sessions) ? sessions : [];
  const weekCutoff = nowMs - SEVEN_DAYS_MS;

  const statsByType = new Map();
  for (const spec of ZOO_SPECIES) {
    statsByType.set(spec.catType, { sessions7d: 0, tokens7d: 0 });
  }

  const recentSessions = [];
  const sourceEnclosureCounts = new Map();

  for (let i = 0; i < safeSessions.length; i++) {
    const s = safeSessions[i];
    if (!s || typeof s !== 'object') continue;
    const t = sessionTimeMs(s);
    if (!Number.isFinite(t) || t < weekCutoff || t > nowMs + DAY_MS) continue;

    const catType = resolveCatType(s);
    const stats = statsByType.get(catType);
    const tokens = finiteNonNegative(s.total_tokens);
    stats.sessions7d += 1;
    stats.tokens7d += tokens;

    const src = VALID_SOURCES.includes(s.source) ? s.source : 'claude';
    let byType = sourceEnclosureCounts.get(src);
    if (!byType) {
      byType = new Map();
      sourceEnclosureCounts.set(src, byType);
    }
    byType.set(catType, (byType.get(catType) || 0) + 1);

    const id =
      typeof s.session_id === 'string' && s.session_id.trim().length > 0
        ? s.session_id.trim()
        : `anon-${i}`;
    const isCub = Boolean(s.is_subagent || Number(s.agent_depth) > 0);
    const parentRaw =
      typeof s.parent_session_id === 'string' && s.parent_session_id.trim().length > 0
        ? s.parent_session_id.trim()
        : null;

    recentSessions.push({ id, catType, isCub, parentRaw, timeMs: t });
  }

  recentSessions.sort((a, b) => b.timeMs - a.timeMs || a.id.localeCompare(b.id));

  const enclosureMap = new Map();
  const enclosures = ZOO_SPECIES.map((spec, idx) => {
    const { x, z } = layoutEnclosureCoords(idx, ZOO_SPECIES.length);
    const stats = statsByType.get(spec.catType);
    const isGhost = spec.catType === 'ghost';
    const rawHappiness = Math.round(
      stats.sessions7d * 18 + (stats.tokens7d > 0 ? 20 : 0) + (isGhost ? 15 : 0),
    );
    const happiness = clamp(rawHappiness, 10, 100);
    const happy = happiness >= 60;
    const feeding = Number(clamp(Math.log10(Math.max(1, stats.tokens7d)) / 6, 0, 1).toFixed(4));

    const entry = {
      catType: spec.catType,
      species: spec.species,
      label: spec.label,
      color: spec.color,
      opacity: spec.opacity,
      x,
      z,
      w: ENCLOSURE_W,
      d: ENCLOSURE_D,
      sessions7d: stats.sessions7d,
      tokens7d: stats.tokens7d,
      happiness,
      happy,
      feeding,
      adults: 0,
      cubs: 0,
    };
    enclosureMap.set(spec.catType, entry);
    return entry;
  });

  const selectedAdults = [];
  const selectedCubs = [];
  const adultIdSet = new Set();

  for (const item of recentSessions) {
    if (!item.isCub) {
      if (selectedAdults.length < MAX_ADULTS) {
        selectedAdults.push(item);
        adultIdSet.add(item.id);
      }
    } else if (selectedCubs.length < MAX_CUBS) {
      selectedCubs.push(item);
    }
    if (selectedAdults.length >= MAX_ADULTS && selectedCubs.length >= MAX_CUBS) break;
  }

  const animals = [];
  for (const item of [...selectedAdults, ...selectedCubs]) {
    const enc = enclosureMap.get(item.catType);
    if (!enc) continue;
    if (item.isCub) {
      enc.cubs += 1;
    } else {
      enc.adults += 1;
    }
    const seed = hashString(item.id);
    const phase = Number((((seed % 3600) / 3600) * Math.PI * 2).toFixed(4));
    const speed = Number((0.45 + ((seed % 100) / 100) * 0.45).toFixed(4));
    animals.push({
      id: item.id,
      catType: item.catType,
      isCub: item.isCub,
      parentId:
        item.isCub && item.parentRaw && adultIdSet.has(item.parentRaw) ? item.parentRaw : null,
      enclosureX: enc.x,
      enclosureZ: enc.z,
      color: enc.color,
      opacity: enc.opacity,
      seed,
      phase,
      speed,
    });
  }

  const keepers = [];
  for (const src of VALID_SOURCES) {
    if (keepers.length >= MAX_KEEPERS) break;
    const byType = sourceEnclosureCounts.get(src);
    if (!byType || byType.size === 0) continue;

    let bestType = ZOO_SPECIES[0].catType;
    let bestCount = -1;
    let totalForSource = 0;
    for (const spec of ZOO_SPECIES) {
      const count = byType.get(spec.catType) || 0;
      totalForSource += count;
      if (count > bestCount) {
        bestCount = count;
        bestType = spec.catType;
      }
    }

    const enc = enclosureMap.get(bestType);
    if (!enc) continue;
    const seed = hashString(`keeper:${src}`);
    keepers.push({
      source: src,
      catType: bestType,
      enclosureX: enc.x,
      enclosureZ: enc.z,
      color: SOURCE_COLORS[src] ?? '#f97316',
      sessions7d: totalForSource,
      phase: Number((((seed % 3600) / 3600) * Math.PI * 2).toFixed(4)),
    });
  }

  const happyEnclosures = enclosures.filter((e) => e.happy).length;

  return { enclosures, animals, keepers, happyEnclosures };
}

export function buildPathNetwork() {
  const rawSegments = [
    // Main cobblestone cross (north-south and east-west)
    { x1: 0, z1: -18, x2: 0, z2: 18.5, width: 1.8 },
    { x1: -21, z1: 0, x2: 21, z2: 0, width: 1.8 },
    // District ring connecting the 4 districts and central plaza approaches
    { x1: -11, z1: -10, x2: 11, z2: -10, width: 1.4 },
    { x1: 11, z1: -10, x2: 11, z2: 10, width: 1.4 },
    { x1: 11, z1: 10, x2: -11, z2: 10, width: 1.4 },
    { x1: -11, z1: 10, x2: -11, z2: -10, width: 1.4 },
  ];

  // Outer coaster ring at radius 21 (16 segments)
  const ringSteps = 16;
  const ringRadius = 21;
  for (let i = 0; i < ringSteps; i++) {
    const a1 = (i / ringSteps) * Math.PI * 2;
    const a2 = ((i + 1) / ringSteps) * Math.PI * 2;
    rawSegments.push({
      x1: Number((Math.cos(a1) * ringRadius).toFixed(3)),
      z1: Number((Math.sin(a1) * ringRadius).toFixed(3)),
      x2: Number((Math.cos(a2) * ringRadius).toFixed(3)),
      z2: Number((Math.sin(a2) * ringRadius).toFixed(3)),
      width: 1.35,
    });
  }

  // Zoo Quarter promenade arc connecting the 7 enclosures
  for (let i = 0; i < ZOO_SPECIES.length - 1; i++) {
    const p1 = layoutEnclosureCoords(i, ZOO_SPECIES.length);
    const p2 = layoutEnclosureCoords(i + 1, ZOO_SPECIES.length);
    rawSegments.push({
      x1: p1.x,
      z1: Number((p1.z - 2.8).toFixed(3)),
      x2: p2.x,
      z2: Number((p2.z - 2.8).toFixed(3)),
      width: 1.3,
    });
  }

  const segments = [];
  let totalLength = 0;
  for (const seg of rawSegments) {
    const dx = seg.x2 - seg.x1;
    const dz = seg.z2 - seg.z1;
    const length = Math.hypot(dx, dz);
    if (length <= 0.0001) continue;
    const cumStart = totalLength;
    totalLength += length;
    segments.push({
      x1: seg.x1,
      z1: seg.z1,
      x2: seg.x2,
      z2: seg.z2,
      width: seg.width,
      length: Number(length.toFixed(4)),
      cumStart: Number(cumStart.toFixed(4)),
      cumEnd: Number(totalLength.toFixed(4)),
    });
  }

  return { segments, totalLength: Number(totalLength.toFixed(4)) };
}

export function pathPoint(network, t, out = { x: 0, z: 0, angle: 0 }) {
  const segs = network?.segments;
  const total = network?.totalLength || 0;
  if (!Array.isArray(segs) || segs.length === 0 || total <= 0) {
    out.x = 0;
    out.z = 0;
    out.angle = 0;
    return out;
  }

  const normT = ((t % 1) + 1) % 1;
  const dist = normT * total;

  let lo = 0;
  let hi = segs.length - 1;
  let chosen = segs[hi];
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const seg = segs[mid];
    if (dist < seg.cumStart) {
      hi = mid - 1;
    } else if (dist > seg.cumEnd) {
      lo = mid + 1;
    } else {
      chosen = seg;
      break;
    }
  }

  const localT = chosen.length > 0 ? clamp((dist - chosen.cumStart) / chosen.length, 0, 1) : 0;
  const dx = chosen.x2 - chosen.x1;
  const dz = chosen.z2 - chosen.z1;
  out.x = chosen.x1 + dx * localT;
  out.z = chosen.z1 + dz * localT;
  out.angle = Math.atan2(dx, dz);
  return out;
}
