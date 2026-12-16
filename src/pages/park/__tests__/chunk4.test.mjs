import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildZoo, buildPathNetwork, PROP_CATALOG } from '../zoo.mjs';
import { buildFlatRides, FLAT_RIDE_CATALOG } from '../flatRides.mjs';
import { buildParkLayout, pointToSegmentDist } from '../parkLayout.mjs';
import { buildCrowdAgents, computeParkRating } from '../crowdSim.mjs';

const NOW = Date.UTC(2026, 11, 17, 12, 0, 0);

const SAMPLE_SESSIONS = [
  { source: 'claude', cat_type: 'claude', tokens: 65000, started_at: NOW - 3600_000, subagents: 2 },
  { source: 'claude', cat_type: 'claude', tokens: 45000, started_at: NOW - 7200_000, subagents: 1 },
  { source: 'codex', cat_type: 'codex', tokens: 90000, started_at: NOW - 5400_000, subagents: 1 },
  { source: 'cursor', cat_type: 'cursor', tokens: 55000, started_at: NOW - 86400_000, subagents: 0 },
  { source: 'aider', cat_type: 'aider', tokens: 30000, started_at: NOW - 12000_000, subagents: 1 },
  { source: 'antigravity', cat_type: 'antigravity', tokens: 40000, started_at: NOW - 9000_000, subagents: 0 },
];

const SAMPLE_DISTRICTS = [
  { id: 'd1', name: 'North', color: '#f97316', x: 0, z: -11, w: 7, d: 5 },
  { id: 'd2', name: 'East', color: '#38bdf8', x: 12, z: 0, w: 7, d: 5 },
  { id: 'd3', name: 'South', color: '#ec4899', x: 0, z: 12, w: 7, d: 5 },
  { id: 'd4', name: 'West', color: '#22c55e', x: -12, z: 0, w: 7, d: 5 },
];

const SAMPLE_COASTERS = [
  { project: 'alpha', x: -14, z: -23.1, radius: 4.5 },
  { project: 'beta', x: 0, z: -27, radius: 4.5 },
  { project: 'gamma', x: 14, z: -23.1, radius: 4.5 },
];

describe('Chunk 4 Part 1: PROP_CATALOG expansion', () => {
  it('includes hedge, flowerbed, kiosk, and balloon_stall while keeping legacy kinds', () => {
    const kinds = new Set(PROP_CATALOG.map((p) => p.kind));
    for (const required of [
      'shop', 'coaster', 'tree', 'bench', 'lamp', 'feeder', 'fountain', 'statue',
      'hedge', 'flowerbed', 'kiosk', 'balloon_stall',
    ]) {
      assert.ok(kinds.has(required), `missing PROP_CATALOG kind: ${required}`);
    }
  });
});

describe('Chunk 4 Part 1: flatRides', () => {
  it('builds 6 deterministic rides mapped to sources and collision-free', () => {
    const zoo = buildZoo(SAMPLE_SESSIONS, NOW);
    const pathNetwork = buildPathNetwork();
    const ridesA = buildFlatRides({
      sessions: SAMPLE_SESSIONS,
      now: NOW,
      districts: SAMPLE_DISTRICTS,
      coasters: SAMPLE_COASTERS,
      enclosures: zoo.enclosures,
      pathNetwork,
    });
    const ridesB = buildFlatRides({
      sessions: SAMPLE_SESSIONS,
      now: NOW,
      districts: SAMPLE_DISTRICTS,
      coasters: SAMPLE_COASTERS,
      enclosures: zoo.enclosures,
      pathNetwork,
    });

    assert.equal(ridesA.length, FLAT_RIDE_CATALOG.length);
    assert.deepEqual(ridesA, ridesB);

    const activeCount = ridesA.filter((r) => r.active).length;
    assert.equal(activeCount, 5);
    const hermesRide = ridesA.find((r) => r.source === 'hermes');
    assert.equal(hermesRide.active, false);
    assert.equal(hermesRide.speed, 0);

    // Pairwise non-overlap + power plant + path clearance
    for (let i = 0; i < ridesA.length; i++) {
      const r = ridesA[i];
      assert.ok(Math.hypot(r.x, r.z + 18) >= 4.2 + r.radius, `${r.id} overlaps power plant`);
      for (let j = i + 1; j < ridesA.length; j++) {
        const other = ridesA[j];
        assert.ok(
          Math.hypot(r.x - other.x, r.z - other.z) >= r.radius + other.radius,
          `${r.id} overlaps ${other.id}`,
        );
      }
      for (const seg of pathNetwork.segments) {
        assert.ok(
          pointToSegmentDist(r.x, r.z, seg) >= seg.width / 2 + r.radius,
          `${r.id} overlaps path segment`,
        );
      }
    }
  });
});

describe('Chunk 4 Part 1: parkLayout', () => {
  it('generates dense, deterministic scenery avoiding all park obstacles', () => {
    const zoo = buildZoo(SAMPLE_SESSIONS, NOW);
    const pathNetwork = buildPathNetwork();
    const flatRides = buildFlatRides({
      sessions: SAMPLE_SESSIONS,
      now: NOW,
      districts: SAMPLE_DISTRICTS,
      coasters: SAMPLE_COASTERS,
      enclosures: zoo.enclosures,
      pathNetwork,
    });

    const layoutA = buildParkLayout({
      districts: SAMPLE_DISTRICTS,
      coasters: SAMPLE_COASTERS,
      enclosures: zoo.enclosures,
      flatRides,
      pathNetwork,
      seed: 9001,
    });
    const layoutB = buildParkLayout({
      districts: SAMPLE_DISTRICTS,
      coasters: SAMPLE_COASTERS,
      enclosures: zoo.enclosures,
      flatRides,
      pathNetwork,
      seed: 9001,
    });

    assert.deepEqual(layoutA, layoutB);
    assert.ok(layoutA.totalInstances >= 250, `expected >=250 instances, got ${layoutA.totalInstances}`);
    assert.ok(layoutA.trees.length >= 60, `expected >=60 trees, got ${layoutA.trees.length}`);
    assert.ok(layoutA.kerbs.length === pathNetwork.segments.length * 2);
    assert.ok(layoutA.queueFences.length === flatRides.length * 2);

    for (const tree of layoutA.trees) {
      assert.ok(Math.hypot(tree.x, tree.z) >= 5.4, 'tree inside central plaza');
      assert.ok(Math.hypot(tree.x, tree.z + 18) >= 4.2, 'tree inside power plant');
      for (const ride of flatRides) {
        assert.ok(Math.hypot(tree.x - ride.x, tree.z - ride.z) >= ride.radius, 'tree inside flat ride');
      }
      for (const enc of zoo.enclosures) {
        const inside = Math.abs(tree.x - enc.x) < enc.w / 2 && Math.abs(tree.z - enc.z) < enc.d / 2;
        assert.equal(inside, false, 'tree inside zoo enclosure');
      }
    }
  });
});

describe('Chunk 4 Part 1: crowdSim & parkRating', () => {
  it('generates 60..280 deterministic agents with queues and balloons', () => {
    const flatRides = buildFlatRides({ sessions: SAMPLE_SESSIONS, now: NOW });
    const plan = buildCrowdAgents({
      visitors: [
        { source: 'claude', count: 12 },
        { source: 'codex', count: 8 },
        { source: 'cursor', count: 6 },
      ],
      flatRides,
      happyEnclosures: 4,
      freshShopRatio: 0.8,
      seed: 777,
    });

    assert.ok(plan.totalCount >= 60 && plan.totalCount <= 280);
    assert.equal(plan.walkerCount + plan.queueCount, plan.totalCount);
    assert.ok(plan.queueCount > 0, 'expected queue agents at active flat rides');
    assert.ok(plan.balloonCount > 0, 'expected balloons in happy park');
  });

  it('computes bounded 0..100 park rating with brownout penalty', () => {
    const nominal = computeParkRating({
      activeCoasters: 3,
      totalCoasters: 4,
      totalShops: 8,
      dustyShops: 1,
      happyEnclosures: 5,
      totalEnclosures: 6,
      activeFlatRides: 5,
      placedProps: 4,
      brownout: false,
    });
    const brownout = computeParkRating({
      activeCoasters: 3,
      totalCoasters: 4,
      totalShops: 8,
      dustyShops: 1,
      happyEnclosures: 5,
      totalEnclosures: 6,
      activeFlatRides: 5,
      placedProps: 4,
      brownout: true,
    });

    assert.ok(nominal >= 0 && nominal <= 100);
    assert.ok(brownout < nominal);
  });
});
