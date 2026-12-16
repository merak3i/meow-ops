import { buildZoo } from './zoo.mjs';

const DAY_MS = 86_400_000;
const SEVEN_DAYS_MS = 7 * DAY_MS;
const DUSTY_DAYS_MS = 14 * DAY_MS;
const MAX_COASTERS = 8;
const DEFAULT_BUDGET_USD = 220;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{5})?$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const VALID_SOURCES = ['claude', 'codex', 'cursor', 'aider', 'antigravity', 'hermes'];
const COASTER_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#38bdf8', '#a855f7'];
const COASTER_STYLES = ['figure8', 'camelback', 'spiral'];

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

function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string') return false;
  const match = DATE_RE.exec(dateStr);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function toTimestamp(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.getTime();
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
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

export function validateRoster(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.version !== 1) return null;

  let budgetUsdPerWeek = DEFAULT_BUDGET_USD;
  if (raw.budgetUsdPerWeek !== undefined) {
    if (
      typeof raw.budgetUsdPerWeek !== 'number' ||
      !Number.isFinite(raw.budgetUsdPerWeek) ||
      raw.budgetUsdPerWeek <= 0
    ) {
      return null;
    }
    budgetUsdPerWeek = raw.budgetUsdPerWeek;
  }

  if (!Array.isArray(raw.districts) || raw.districts.length === 0) return null;
  if (!Array.isArray(raw.shops)) return null;

  const districtIds = new Set();
  const districts = [];
  for (const item of raw.districts) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    if (typeof item.id !== 'string' || item.id.trim().length === 0) return null;
    if (typeof item.name !== 'string' || item.name.trim().length === 0) return null;
    if (typeof item.color !== 'string' || !HEX_COLOR_RE.test(item.color)) return null;
    if (districtIds.has(item.id)) return null;
    districtIds.add(item.id);
    districts.push({
      id: item.id.trim(),
      name: item.name.trim(),
      color: item.color,
    });
  }

  const shopIds = new Set();
  const shops = [];
  for (const item of raw.shops) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    if (typeof item.id !== 'string' || item.id.trim().length === 0) return null;
    if (typeof item.name !== 'string' || item.name.trim().length === 0) return null;
    if (typeof item.district !== 'string' || !districtIds.has(item.district)) return null;
    if (item.tier !== 1 && item.tier !== 2 && item.tier !== 3) return null;
    if (!isValidCalendarDate(item.lastTouched)) return null;
    if (shopIds.has(item.id)) return null;
    shopIds.add(item.id);
    shops.push({
      id: item.id.trim(),
      name: item.name.trim(),
      district: item.district,
      tier: item.tier,
      lastTouched: item.lastTouched,
    });
  }

  return {
    version: 1,
    budgetUsdPerWeek,
    districts,
    shops,
  };
}

function layoutDistricts(districts) {
  const count = districts.length;
  if (count === 0) return [];
  const cols = Math.max(2, Math.ceil(Math.sqrt(count)));
  const rows = Math.ceil(count / cols);
  const plotW = 10;
  const plotD = 8;
  const gapX = 5;
  const gapZ = 5;
  const plazaHalf = 4.5;

  return districts.map((district, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const centeredCol = col - (cols - 1) / 2;
    const centeredRow = row - (rows - 1) / 2;
    let x = centeredCol * (plotW + gapX);
    let z = centeredRow * (plotD + gapZ);

    // Push plots outward if they would overlap the central plaza.
    if (Math.abs(x) < plazaHalf + plotW / 2 && Math.abs(z) < plazaHalf + plotD / 2) {
      const signX = centeredCol < 0 ? -1 : 1;
      const signZ = centeredRow < 0 ? -1 : 1;
      x = signX * (plazaHalf + plotW / 2 + 1.5);
      z = signZ * (plazaHalf + plotD / 2 + 1.5);
    }

    return {
      id: district.id,
      name: district.name,
      color: district.color,
      x: Number(x.toFixed(3)),
      z: Number(z.toFixed(3)),
      w: plotW,
      d: plotD,
    };
  });
}

function layoutShops(shops, districtLayouts, nowMs) {
  const byDistrict = new Map();
  for (const d of districtLayouts) {
    byDistrict.set(d.id, { plot: d, items: [] });
  }
  for (const shop of shops) {
    const entry = byDistrict.get(shop.district);
    if (entry) entry.items.push(shop);
  }

  const out = [];
  for (const { plot, items } of byDistrict.values()) {
    const sorted = [...items].sort((a, b) => a.id.localeCompare(b.id));
    const cols = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(sorted.length))));
    const rows = Math.max(1, Math.ceil(sorted.length / cols));
    const stepX = (plot.w - 2.4) / Math.max(1, cols);
    const stepZ = (plot.d - 2.2) / Math.max(1, rows);

    sorted.forEach((shop, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = plot.x + (col - (cols - 1) / 2) * stepX;
      const z = plot.z + (row - (rows - 1) / 2) * stepZ;
      const touchedMs = Date.parse(`${shop.lastTouched}T00:00:00Z`);
      // MP-014: a shop not yet touched at the historical `now` does not count as fresh.
      const dusty = Number.isFinite(touchedMs)
        ? nowMs < touchedMs || nowMs - touchedMs > DUSTY_DAYS_MS
        : false;

      out.push({
        id: shop.id,
        name: shop.name,
        districtId: shop.district,
        tier: shop.tier,
        dusty,
        lastTouched: shop.lastTouched,
        x: Number(x.toFixed(3)),
        z: Number(z.toFixed(3)),
      });
    });
  }

  return out;
}

function buildCoasters(sessions, nowMs) {
  const byProject = new Map();
  const weekCutoff = nowMs - SEVEN_DAYS_MS;

  for (const s of sessions) {
    if (!s || typeof s !== 'object') continue;
    const project =
      typeof s.project === 'string' && s.project.trim().length > 0
        ? s.project.trim()
        : 'unassigned';
    let entry = byProject.get(project);
    if (!entry) {
      entry = { project, sessions7d: 0, tokens7d: 0, cost7d: 0, totalSessions: 0 };
      byProject.set(project, entry);
    }
    entry.totalSessions += 1;
    const t = sessionTimeMs(s);
    if (Number.isFinite(t) && t >= weekCutoff && t <= nowMs + DAY_MS) {
      entry.sessions7d += 1;
      entry.tokens7d += finiteNonNegative(s.total_tokens);
      entry.cost7d += finiteNonNegative(s.estimated_cost_usd);
    }
  }

  const ranked = [...byProject.values()]
    .sort(
      (a, b) =>
        b.sessions7d - a.sessions7d ||
        b.tokens7d - a.tokens7d ||
        b.totalSessions - a.totalSessions ||
        a.project.localeCompare(b.project),
    )
    .slice(0, MAX_COASTERS);

  // North, east and west arc only: the south sector belongs to the Zoo Quarter (MP-010).
  const ringRadius = 27;
  const startAngle = -Math.PI * 0.96;
  const endAngle = -Math.PI * 0.04;
  const count = ranked.length;

  return ranked.map((item, idx) => {
    const t = count <= 1 ? 0.5 : idx / (count - 1);
    const angle = startAngle + t * (endAngle - startAngle);
    const x = Math.cos(angle) * ringRadius;
    const z = Math.sin(angle) * ringRadius;
    const active = item.sessions7d > 0;
    const cars = clamp(item.sessions7d, 1, 6);
    const speed = active
      ? Number(clamp(0.14 + Math.log10(Math.max(10, item.tokens7d)) * 0.06, 0.16, 0.65).toFixed(4))
      : 0;
    const seed = hashString(item.project);
    const radius = Number((3.6 + ((seed % 100) / 100) * 1.0).toFixed(3));
    const color = COASTER_COLORS[seed % COASTER_COLORS.length];
    const style = COASTER_STYLES[Math.floor(seed / COASTER_COLORS.length) % COASTER_STYLES.length];

    return {
      project: item.project,
      sessions7d: item.sessions7d,
      tokens7d: item.tokens7d,
      cost7d: Number(item.cost7d.toFixed(4)),
      cars,
      speed,
      active,
      x: Number(x.toFixed(3)),
      z: Number(z.toFixed(3)),
      radius,
      seed,
      color,
      style,
    };
  });
}

function collectVisitorCounts(sessions, cutoffMs, nowMs) {
  const counts = new Map();
  let rawTotal = 0;
  for (const s of sessions) {
    if (!s || typeof s !== 'object') continue;
    const t = sessionTimeMs(s);
    if (!Number.isFinite(t) || t < cutoffMs || t > nowMs + DAY_MS) continue;
    const src = VALID_SOURCES.includes(s.source) ? s.source : 'claude';
    counts.set(src, (counts.get(src) || 0) + 1);
    rawTotal += 1;
  }
  return { counts, rawTotal };
}

function buildVisitors(sessions, nowMs) {
  const dayRes = collectVisitorCounts(sessions, nowMs - DAY_MS, nowMs);
  const { counts, rawTotal } =
    dayRes.rawTotal >= 8 ? dayRes : collectVisitorCounts(sessions, nowMs - SEVEN_DAYS_MS, nowMs);

  const targetTotal = clamp(rawTotal, 8, 40);

  if (rawTotal === 0) {
    return [{ source: 'claude', count: targetTotal }];
  }

  const entries = VALID_SOURCES.filter((src) => (counts.get(src) || 0) > 0).map((src) => ({
    source: src,
    raw: counts.get(src) || 0,
  }));

  if (rawTotal <= 40 && rawTotal >= 8) {
    return entries.map((e) => ({ source: e.source, count: e.raw }));
  }

  // Scale deterministically to targetTotal while keeping at least 1 per active source.
  const scaled = entries.map((e) => {
    const exact = (e.raw / rawTotal) * targetTotal;
    const floor = Math.max(1, Math.floor(exact));
    return { source: e.source, count: floor, frac: exact - floor };
  });

  let sum = scaled.reduce((acc, item) => acc + item.count, 0);
  if (sum < targetTotal) {
    const order = [...scaled].sort((a, b) => b.frac - a.frac || a.source.localeCompare(b.source));
    let i = 0;
    while (sum < targetTotal && order.length > 0) {
      order[i % order.length].count += 1;
      sum += 1;
      i += 1;
    }
  } else if (sum > targetTotal) {
    const order = [...scaled].sort((a, b) => a.frac - b.frac || a.source.localeCompare(b.source));
    let i = 0;
    while (sum > targetTotal && i < order.length * 2) {
      const item = order[i % order.length];
      if (item.count > 1) {
        item.count -= 1;
        sum -= 1;
      }
      i += 1;
    }
  }

  return scaled.map((item) => ({ source: item.source, count: item.count }));
}

export function buildParkSnapshot({ sessions = [], roster = null, now = Date.now() } = {}) {
  const nowMs = toTimestamp(now);
  const safeSessions = Array.isArray(sessions) ? sessions : [];
  const validRoster = roster ? validateRoster(roster) : null;

  const districts = validRoster ? layoutDistricts(validRoster.districts) : [];
  const shops = validRoster ? layoutShops(validRoster.shops, districts, nowMs) : [];
  const coasters = buildCoasters(safeSessions, nowMs);
  const zoo = buildZoo(safeSessions, nowMs);

  const weekCutoff = nowMs - SEVEN_DAYS_MS;
  let spend7d = 0;
  for (const s of safeSessions) {
    if (!s || typeof s !== 'object') continue;
    const t = sessionTimeMs(s);
    if (Number.isFinite(t) && t >= weekCutoff && t <= nowMs + DAY_MS) {
      spend7d += finiteNonNegative(s.estimated_cost_usd);
    }
  }
  spend7d = Number(spend7d.toFixed(4));
  const budget = validRoster?.budgetUsdPerWeek ?? DEFAULT_BUDGET_USD;
  const load = budget > 0 ? Number(((spend7d / budget) * 100).toFixed(2)) : 0;
  const brownout = spend7d > budget;

  const visitors = buildVisitors(safeSessions, nowMs);
  const visitorCount = visitors.reduce((acc, v) => acc + v.count, 0);
  const dustyShops = shops.filter((s) => s.dusty).length;
  const activeCoasters = coasters.filter((c) => c.active).length;
  const coins = activeCoasters * 10 + (shops.length - dustyShops) * 5 + zoo.happyEnclosures * 8;

  return {
    districts,
    shops,
    coasters,
    zoo,
    grid: {
      spend7d,
      budget,
      load,
      brownout,
    },
    visitors,
    totals: {
      districts: districts.length,
      shops: shops.length,
      dustyShops,
      activeCoasters,
      totalCoasters: coasters.length,
      happyEnclosures: zoo.happyEnclosures,
      visitors: visitorCount,
      coins,
    },
  };
}
