import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { validateRoster, buildParkSnapshot } from '../snapshot.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEMO_ROSTER_PATH = resolve(__dirname, '../../../../public/data/demo-park-roster.json');

const NOW_MS = Date.parse('2026-12-17T00:00:00Z');

function makeSession(overrides = {}) {
  return {
    session_id: 's-1',
    project: 'alpha',
    started_at: '2026-12-16T10:00:00Z',
    ended_at: '2026-12-16T10:30:00Z',
    total_tokens: 10000,
    estimated_cost_usd: 1.5,
    source: 'claude',
    ...overrides,
  };
}

test('validateRoster rejects malformed rosters', () => {
  assert.equal(validateRoster(null), null);
  assert.equal(validateRoster([]), null);
  assert.equal(
    validateRoster({ version: 2, budgetUsdPerWeek: 50, districts: [], shops: [] }),
    null,
  );
  assert.equal(
    validateRoster({
      version: 1,
      budgetUsdPerWeek: -10,
      districts: [{ id: 'a', name: 'A', color: '#fff' }],
      shops: [],
    }),
    null,
  );
  assert.equal(
    validateRoster({
      version: 1,
      budgetUsdPerWeek: 50,
      districts: [{ id: 'a', name: 'A', color: 'red' }],
      shops: [],
    }),
    null,
  );
  assert.equal(
    validateRoster({
      version: 1,
      budgetUsdPerWeek: 50,
      districts: [{ id: 'a', name: 'A', color: '#112233' }],
      shops: [{ id: 's1', name: 'S1', district: 'missing', tier: 1, lastTouched: '2026-12-10' }],
    }),
    null,
  );
  assert.equal(
    validateRoster({
      version: 1,
      budgetUsdPerWeek: 50,
      districts: [{ id: 'a', name: 'A', color: '#112233' }],
      shops: [{ id: 's1', name: 'S1', district: 'a', tier: 4, lastTouched: '2026-12-10' }],
    }),
    null,
  );
  assert.equal(
    validateRoster({
      version: 1,
      budgetUsdPerWeek: 50,
      districts: [{ id: 'a', name: 'A', color: '#112233' }],
      shops: [{ id: 's1', name: 'S1', district: 'a', tier: 2, lastTouched: '2026-02-30' }],
    }),
    null,
  );
});

test('demo-park-roster.json validates cleanly', () => {
  const raw = JSON.parse(readFileSync(DEMO_ROSTER_PATH, 'utf8'));
  const validated = validateRoster(raw);
  assert.ok(validated, 'demo roster must be valid');
  assert.equal(validated.districts.length, 4);
  assert.equal(validated.shops.length, 9);
  assert.equal(validated.budgetUsdPerWeek, 220);
});

test('coasters are capped at 8, ordered by most active first', () => {
  const sessions = [];
  for (let p = 0; p < 12; p++) {
    const count = p + 1;
    for (let i = 0; i < count; i++) {
      sessions.push(
        makeSession({
          session_id: `p${p}-s${i}`,
          project: `proj-${String(p).padStart(2, '0')}`,
          total_tokens: 5000,
        }),
      );
    }
  }
  const snap = buildParkSnapshot({ sessions, roster: null, now: NOW_MS });
  assert.equal(snap.coasters.length, 8);
  assert.equal(snap.coasters[0].project, 'proj-11');
  assert.equal(snap.coasters[0].cars, 6); // clamped to 6
  assert.equal(snap.coasters[7].project, 'proj-04');
});

test('inactive coaster with zero sessions in last 7 days is parked', () => {
  const sessions = [
    makeSession({
      session_id: 'old-1',
      project: 'dormant-proj',
      started_at: '2026-11-01T10:00:00Z',
      ended_at: '2026-11-01T10:20:00Z',
    }),
  ];
  const snap = buildParkSnapshot({ sessions, roster: null, now: NOW_MS });
  assert.equal(snap.coasters.length, 1);
  assert.equal(snap.coasters[0].active, false);
  assert.equal(snap.coasters[0].sessions7d, 0);
  assert.equal(snap.coasters[0].speed, 0);
  assert.equal(snap.coasters[0].cars, 1);
});

test('power plant enters brownout when 7d spend exceeds weekly budget', () => {
  const roster = validateRoster({
    version: 1,
    budgetUsdPerWeek: 20,
    districts: [{ id: 'd1', name: 'D1', color: '#38bdf8' }],
    shops: [],
  });
  const okSnap = buildParkSnapshot({
    sessions: [makeSession({ estimated_cost_usd: 15 })],
    roster,
    now: NOW_MS,
  });
  assert.equal(okSnap.grid.brownout, false);
  assert.equal(okSnap.grid.load, 75);

  const brownoutSnap = buildParkSnapshot({
    sessions: [makeSession({ estimated_cost_usd: 25 })],
    roster,
    now: NOW_MS,
  });
  assert.equal(brownoutSnap.grid.brownout, true);
  assert.equal(brownoutSnap.grid.load, 125);
});

test('shop dusty threshold is strictly older than 14 days', () => {
  const roster = validateRoster({
    version: 1,
    budgetUsdPerWeek: 50,
    districts: [{ id: 'd1', name: 'D1', color: '#4ade80' }],
    shops: [
      { id: 'fresh', name: 'Fresh', district: 'd1', tier: 2, lastTouched: '2026-12-03' }, // exactly 14d
      { id: 'dusty', name: 'Dusty', district: 'd1', tier: 2, lastTouched: '2026-12-02' }, // 15d
    ],
  });
  const snap = buildParkSnapshot({ sessions: [], roster, now: NOW_MS });
  const fresh = snap.shops.find((s) => s.id === 'fresh');
  const dusty = snap.shops.find((s) => s.id === 'dusty');
  assert.equal(fresh?.dusty, false);
  assert.equal(dusty?.dusty, true);
});

test('buildParkSnapshot is completely deterministic', () => {
  const raw = JSON.parse(readFileSync(DEMO_ROSTER_PATH, 'utf8'));
  const roster = validateRoster(raw);
  const sessions = [
    makeSession({
      session_id: 'a',
      project: 'zeta',
      source: 'codex',
      total_tokens: 42000,
      estimated_cost_usd: 3.2,
    }),
    makeSession({
      session_id: 'b',
      project: 'alpha',
      source: 'claude',
      total_tokens: 18000,
      estimated_cost_usd: 1.1,
    }),
    makeSession({
      session_id: 'c',
      project: 'beta',
      source: 'cursor',
      total_tokens: 9000,
      estimated_cost_usd: 0.7,
    }),
  ];
  const first = buildParkSnapshot({ sessions, roster, now: NOW_MS });
  const second = buildParkSnapshot({ sessions, roster, now: NOW_MS });
  assert.deepEqual(first, second);
});

test('coasters sit on radius 21 with a palette color and a track style', () => {
  const sessions = [];
  for (let p = 0; p < 12; p++) {
    for (let i = 0; i < p + 1; i++) {
      sessions.push(
        makeSession({
          session_id: `p${p}-s${i}`,
          project: `proj-${String(p).padStart(2, '0')}`,
          total_tokens: 5000,
        }),
      );
    }
  }
  const snap = buildParkSnapshot({ sessions, roster: null, now: NOW_MS });
  const validStyles = new Set(['figure8', 'camelback', 'spiral']);
  for (const c of snap.coasters) {
    const dist = Math.hypot(c.x, c.z);
    assert.ok(Math.abs(dist - 27) < 0.05, `expected ring radius 27, got ${dist}`);
    assert.ok(validStyles.has(c.style), `unexpected style ${c.style}`);
    assert.match(c.color, /^#[0-9a-f]{6}$/);
  }
});

test('visitors fall back to 7d sessions when 24h is sparse and clamp to 8..40', () => {
  const sparseSessions = [];
  for (let i = 0; i < 12; i++) {
    sparseSessions.push(
      makeSession({
        session_id: `w-${i}`,
        source: i % 2 === 0 ? 'claude' : 'codex',
        started_at: '2026-12-13T10:00:00Z',
        ended_at: '2026-12-13T10:30:00Z',
      }),
    );
  }
  const snap = buildParkSnapshot({ sessions: sparseSessions, roster: null, now: NOW_MS });
  assert.equal(snap.totals.visitors, 12);

  const emptySnap = buildParkSnapshot({ sessions: [], roster: null, now: NOW_MS });
  assert.equal(emptySnap.totals.visitors, 8);
});

test('coins include happyEnclosures * 8 bonus', () => {
  const sessions = [
    makeSession({ session_id: 'b1', cat_type: 'builder', total_tokens: 5000 }),
    makeSession({ session_id: 'b2', cat_type: 'builder', total_tokens: 5000 }),
    makeSession({ session_id: 'b3', cat_type: 'builder', total_tokens: 5000 }),
  ];
  const snap = buildParkSnapshot({ sessions, roster: null, now: NOW_MS });
  // 1 active coaster (10) + 0 shops (0) + 1 happy enclosure (8) = 18
  assert.equal(snap.totals.happyEnclosures, 1);
  assert.equal(snap.totals.coins, 18);
});

test('MP-010: coaster footprints never intersect any zoo enclosure or district rect (1..8 coasters)', () => {
  const raw = JSON.parse(readFileSync(DEMO_ROSTER_PATH, 'utf8'));
  const roster = validateRoster(raw);
  assert.ok(roster);

  function circleIntersectsRect(cx, cz, cr, rx, rz, rw, rd) {
    const nearestX = Math.max(rx - rw / 2, Math.min(cx, rx + rw / 2));
    const nearestZ = Math.max(rz - rd / 2, Math.min(cz, rz + rd / 2));
    return Math.hypot(cx - nearestX, cz - nearestZ) < cr;
  }

  for (let count = 1; count <= 8; count++) {
    const sessions = [];
    for (let i = 0; i < count; i++) {
      sessions.push(
        makeSession({
          session_id: `c-${count}-${i}`,
          project: `coaster-proj-${i}`,
          total_tokens: 15000 + i * 1000,
        }),
      );
    }
    const snap = buildParkSnapshot({ sessions, roster, now: NOW_MS });
    assert.equal(snap.coasters.length, count);

    for (const c of snap.coasters) {
      const footprintR = c.radius + 0.5;
      for (const d of snap.districts) {
        assert.equal(
          circleIntersectsRect(c.x, c.z, footprintR, d.x, d.z, d.w, d.d),
          false,
          `count=${count} coaster ${c.project} overlaps district ${d.id}`,
        );
      }
      for (const enc of snap.zoo.enclosures) {
        assert.equal(
          circleIntersectsRect(c.x, c.z, footprintR, enc.x, enc.z, enc.w, enc.d),
          false,
          `count=${count} coaster ${c.project} overlaps zoo enclosure ${enc.catType}`,
        );
      }
    }
  }
});

test('MP-014: shops touched after historical nowMs are marked dusty and excluded from fresh coins', () => {
  const historicalNow = NOW_MS - 20 * 86_400_000;
  const futureDate = new Date(NOW_MS - 2 * 86_400_000).toISOString().slice(0, 10);
  const pastFreshDate = new Date(historicalNow - 2 * 86_400_000).toISOString().slice(0, 10);

  const roster = validateRoster({
    version: 1,
    budgetUsdPerWeek: 200,
    districts: [{ id: 'd1', name: 'Demo Plaza', color: '#38bdf8' }],
    shops: [
      { id: 'future-shop', name: 'Future Shop', district: 'd1', tier: 1, lastTouched: futureDate },
      { id: 'fresh-shop', name: 'Fresh Shop', district: 'd1', tier: 1, lastTouched: pastFreshDate },
    ],
  });

  assert.ok(roster);
  const snap = buildParkSnapshot({ sessions: [], roster, now: historicalNow });
  const futureShop = snap.shops.find((s) => s.id === 'future-shop');
  const freshShop = snap.shops.find((s) => s.id === 'fresh-shop');

  assert.equal(futureShop?.dusty, true);
  assert.equal(freshShop?.dusty, false);
  assert.equal(snap.totals.dustyShops, 1);
  assert.equal(snap.totals.coins, 5);
});
