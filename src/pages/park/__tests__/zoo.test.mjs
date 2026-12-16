import test from 'node:test';
import assert from 'node:assert/strict';
import { ZOO_SPECIES, PROP_CATALOG, buildZoo, buildPathNetwork, pathPoint } from '../zoo.mjs';

const NOW_MS = Date.parse('2026-12-17T00:00:00Z');

function makeSession(overrides = {}) {
  return {
    session_id: 's-1',
    project: 'alpha',
    started_at: '2026-12-16T10:00:00Z',
    ended_at: '2026-12-16T10:30:00Z',
    total_tokens: 10000,
    estimated_cost_usd: 1.5,
    cat_type: 'builder',
    is_ghost: false,
    source: 'claude',
    ...overrides,
  };
}

test('buildZoo lays out 7 non-overlapping enclosures in south Zoo Quarter arc', () => {
  const zoo = buildZoo([], NOW_MS);
  assert.equal(zoo.enclosures.length, 7);
  assert.equal(ZOO_SPECIES.length, 7);

  for (const enc of zoo.enclosures) {
    assert.equal(enc.w, 5.2);
    assert.equal(enc.d, 4.4);
    assert.ok(enc.z >= 13 && enc.z <= 19, `z=${enc.z} should be in [13, 19]`);
  }

  for (let i = 0; i < zoo.enclosures.length; i++) {
    for (let j = i + 1; j < zoo.enclosures.length; j++) {
      const a = zoo.enclosures[i];
      const b = zoo.enclosures[j];
      const overlapX = Math.abs(a.x - b.x) < (a.w + b.w) / 2;
      const overlapZ = Math.abs(a.z - b.z) < (a.d + b.d) / 2;
      assert.ok(!(overlapX && overlapZ), `enclosures ${a.catType} and ${b.catType} overlap`);
    }
  }

  const ghost = zoo.enclosures.find((e) => e.catType === 'ghost');
  assert.ok(ghost);
  assert.equal(ghost.species, 'Ghost Kitten');
  assert.equal(ghost.label, 'Ghost Petting Zoo');
  assert.equal(ghost.opacity, 0.65);
});

test('happiness and feeding formulas match board spec', () => {
  const sessions = [
    makeSession({ session_id: 'b1', cat_type: 'builder', total_tokens: 1_000_000 }),
    makeSession({ session_id: 'b2', cat_type: 'builder', total_tokens: 0 }),
    makeSession({ session_id: 'b3', cat_type: 'builder', total_tokens: 0 }),
    makeSession({ session_id: 'g1', cat_type: 'ghost', is_ghost: true, total_tokens: 1000 }),
  ];
  const zoo = buildZoo(sessions, NOW_MS);

  const builder = zoo.enclosures.find((e) => e.catType === 'builder');
  // 3 * 18 + 20 = 74
  assert.equal(builder.happiness, 74);
  assert.equal(builder.happy, true);
  assert.equal(builder.feeding, 1);

  const ghost = zoo.enclosures.find((e) => e.catType === 'ghost');
  // 1 * 18 + 20 + 15 = 53
  assert.equal(ghost.happiness, 53);
  assert.equal(ghost.happy, false);
  assert.equal(ghost.feeding, 0.5);

  const idle = zoo.enclosures.find((e) => e.catType === 'detective');
  // clamped to 10
  assert.equal(idle.happiness, 10);
  assert.equal(idle.happy, false);
  assert.equal(idle.feeding, 0);
  assert.equal(zoo.happyEnclosures, 1);
});

test('animals respect 48 adult + 24 cub caps and link cubs to in-window parents', () => {
  const sessions = [];
  for (let i = 0; i < 60; i++) {
    sessions.push(
      makeSession({
        session_id: `adult-${i}`,
        cat_type: 'builder',
        ended_at: new Date(NOW_MS - i * 60_000).toISOString(),
      }),
    );
  }
  for (let i = 0; i < 30; i++) {
    sessions.push(
      makeSession({
        session_id: `cub-${i}`,
        cat_type: 'builder',
        is_subagent: i % 2 === 0,
        agent_depth: i % 2 === 1 ? 1 : 0,
        parent_session_id: i === 0 ? 'adult-0' : i === 1 ? 'missing-parent' : 'adult-59',
        ended_at: new Date(NOW_MS - i * 30_000).toISOString(),
      }),
    );
  }

  const zoo = buildZoo(sessions, NOW_MS);
  const adults = zoo.animals.filter((a) => !a.isCub);
  const cubs = zoo.animals.filter((a) => a.isCub);
  assert.equal(adults.length, 48);
  assert.equal(cubs.length, 24);

  const linkedCub = cubs.find((c) => c.id === 'cub-0');
  const orphanCub = cubs.find((c) => c.id === 'cub-1');
  const cappedOutParentCub = cubs.find((c) => c.id === 'cub-2');
  assert.equal(linkedCub?.parentId, 'adult-0');
  assert.equal(orphanCub?.parentId, null);
  assert.equal(cappedOutParentCub?.parentId, null);
});

test('keepers assign one per active 7d source to its most frequent enclosure', () => {
  const sessions = [
    makeSession({ session_id: 'c1', source: 'claude', cat_type: 'architect' }),
    makeSession({ session_id: 'c2', source: 'claude', cat_type: 'architect' }),
    makeSession({ session_id: 'c3', source: 'claude', cat_type: 'builder' }),
    makeSession({ session_id: 'x1', source: 'codex', cat_type: 'guardian' }),
    makeSession({
      session_id: 'old',
      source: 'cursor',
      cat_type: 'detective',
      started_at: '2026-11-01T00:00:00Z',
      ended_at: '2026-11-01T01:00:00Z',
    }),
  ];
  const zoo = buildZoo(sessions, NOW_MS);
  assert.equal(zoo.keepers.length, 2);
  const claudeKeeper = zoo.keepers.find((k) => k.source === 'claude');
  const codexKeeper = zoo.keepers.find((k) => k.source === 'codex');
  assert.equal(claudeKeeper?.catType, 'architect');
  assert.equal(claudeKeeper?.sessions7d, 3);
  assert.equal(codexKeeper?.catType, 'guardian');
});

test('PROP_CATALOG defines all 12 items with exact costs', () => {
  assert.equal(PROP_CATALOG.length, 12);
  const costs = Object.fromEntries(PROP_CATALOG.map((p) => [p.kind, p.cost]));
  assert.deepEqual(costs, {
    shop: 0,
    coaster: 0,
    tree: 5,
    bench: 5,
    lamp: 8,
    feeder: 10,
    fountain: 15,
    statue: 25,
    hedge: 3,
    flowerbed: 4,
    kiosk: 10,
    balloon_stall: 9,
  });
});

test('buildPathNetwork and pathPoint sample cleanly and reuse out object', () => {
  const net = buildPathNetwork();
  assert.ok(net.segments.length > 10);
  assert.ok(net.totalLength > 100);

  const out = { x: 0, z: 0, angle: 0 };
  for (const t of [-0.25, 0, 0.25, 0.5, 0.75, 1.25]) {
    const res = pathPoint(net, t, out);
    assert.strictEqual(res, out);
    assert.ok(Number.isFinite(out.x));
    assert.ok(Number.isFinite(out.z));
    assert.ok(Number.isFinite(out.angle));
  }
});
