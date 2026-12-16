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
