const SOURCE_COLORS = Object.freeze({
  claude: '#f97316',
  codex: '#22c55e',
  cursor: '#38bdf8',
  aider: '#a855f7',
  antigravity: '#ec4899',
  hermes: '#eab308',
});

const BALLOON_COLORS = Object.freeze([
  '#ef4444',
  '#3b82f6',
  '#facc15',
  '#ec4899',
  '#22c55e',
  '#a855f7',
]);

const SKIN_TONES = Object.freeze([
  '#fde68a',
  '#fed7aa',
  '#fdba74',
  '#d6a276',
  '#a16207',
]);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function computeParkRating(input = {}) {
  const activeCoasters = input.activeCoasters ?? 0;
  const totalCoasters = Math.max(1, input.totalCoasters ?? 1);
  const freshShops = Math.max(0, (input.totalShops ?? 0) - (input.dustyShops ?? 0));
  const totalShops = Math.max(1, input.totalShops ?? 1);
  const happyEnclosures = input.happyEnclosures ?? 0;
  const totalEnclosures = Math.max(1, input.totalEnclosures ?? 6);
  const activeFlatRides = input.activeFlatRides ?? 0;
  const placedProps = input.placedProps ?? 0;
  const brownout = Boolean(input.brownout);

  const coasterScore = (activeCoasters / totalCoasters) * 28;
  const shopScore = (freshShops / totalShops) * 22;
  const zooScore = (happyEnclosures / totalEnclosures) * 25;
  const flatRideScore = Math.min(15, activeFlatRides * 2.5);
  const sceneryBonus = Math.min(10, placedProps * 1.25);
  const penalty = brownout ? 18 : 0;

  const raw = Math.round(coasterScore + shopScore + zooScore + flatRideScore + sceneryBonus - penalty);
  return Math.max(0, Math.min(100, raw));
}

export function buildCrowdAgents(input = {}) {
  const visitors = input.visitors ?? [];
  const flatRides = input.flatRides ?? [];
  const happyEnclosures = input.happyEnclosures ?? 0;
  const freshShopRatio = input.freshShopRatio ?? 0.5;
  const seed = input.seed ?? 1337;
  const rand = mulberry32(seed);

  const rawVisitorSum = visitors.reduce((acc, v) => acc + Math.max(0, v.count ?? 0), 0);
  const targetTotal = Math.max(60, Math.min(280, Math.round(60 + Math.log1p(rawVisitorSum) * 48)));

  // Build weighted source pool
  const sourcePool = [];
  for (const v of visitors) {
    const c = Math.max(1, v.count ?? 1);
    for (let i = 0; i < c; i++) sourcePool.push(v.source);
  }
  if (sourcePool.length === 0) {
    sourcePool.push('claude', 'codex', 'cursor', 'aider', 'antigravity', 'hermes');
  }

  const balloonChance = Math.min(0.35, 0.14 + happyEnclosures * 0.025 + freshShopRatio * 0.08);
  const agents = [];
  let balloonCount = 0;

  // 1. Queue agents at active flat rides
  for (const ride of flatRides) {
    if (!ride.active || ride.queueCount <= 0) continue;
    const sinA = Math.sin(ride.entranceAngle);
    const cosA = Math.cos(ride.entranceAngle);
    const perpX = cosA;
    const perpZ = -sinA;

    for (let q = 0; q < ride.queueCount && agents.length < targetTotal; q++) {
      const source = sourcePool[Math.floor(rand() * sourcePool.length)];
      const hasBalloon = rand() < balloonChance;
      if (hasBalloon) balloonCount += 1;

      const row = Math.floor(q / 2);
      const col = (q % 2 === 0 ? -1 : 1) * 0.34;
      const dist = ride.radius + 0.55 + row * 0.55;

      agents.push({
        id: `q-${ride.id}-${q}`,
        mode: 'queue',
        source,
        shirtColor: SOURCE_COLORS[source] ?? '#f97316',
        headColor: SKIN_TONES[Math.floor(rand() * SKIN_TONES.length)],
        hasBalloon,
        balloonColor: BALLOON_COLORS[Math.floor(rand() * BALLOON_COLORS.length)],
        offset: 0,
        speed: 0,
        lane: 0,
        queueX: Number((ride.x + sinA * dist + perpX * col).toFixed(2)),
        queueZ: Number((ride.z + cosA * dist + perpZ * col).toFixed(2)),
        yaw: Number((ride.entranceAngle + Math.PI).toFixed(4)),
        phase: Number((rand() * Math.PI * 2).toFixed(3)),
      });
    }
  }

  // 2. Path walkers filling the rest of targetTotal
  let walkIdx = 0;
  while (agents.length < targetTotal) {
    const source = sourcePool[Math.floor(rand() * sourcePool.length)];
    const hasBalloon = rand() < balloonChance;
    if (hasBalloon) balloonCount += 1;

    const dir = walkIdx % 2 === 0 ? 1 : -1;
    agents.push({
      id: `w-${walkIdx}`,
      mode: 'walk',
      source,
      shirtColor: SOURCE_COLORS[source] ?? '#f97316',
      headColor: SKIN_TONES[Math.floor(rand() * SKIN_TONES.length)],
      hasBalloon,
      balloonColor: BALLOON_COLORS[Math.floor(rand() * BALLOON_COLORS.length)],
      offset: Number(((walkIdx * 0.6180339887) % 1).toFixed(5)),
      speed: Number((dir * (0.0065 + rand() * 0.0055)).toFixed(5)),
      lane: Number((((walkIdx % 5) - 2) * 0.24).toFixed(3)),
      queueX: 0,
      queueZ: 0,
      yaw: 0,
      phase: Number((rand() * Math.PI * 2).toFixed(3)),
    });
    walkIdx += 1;
  }

  return {
    agents,
    totalCount: agents.length,
    walkerCount: walkIdx,
    queueCount: agents.length - walkIdx,
    balloonCount,
  };
}
