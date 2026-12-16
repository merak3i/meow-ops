import { buildPathNetwork } from './zoo.mjs';

const POWER_PLANT_X = 0;
const POWER_PLANT_Z = -18;
const POWER_PLANT_RADIUS = 4.2;
const PLAZA_RADIUS = 5.4;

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

export function pointToSegmentDist(px, pz, seg) {
  const dx = seg.x2 - seg.x1;
  const dz = seg.z2 - seg.z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq <= 0.0001) return Math.hypot(px - seg.x1, pz - seg.z1);
  const t = Math.max(0, Math.min(1, ((px - seg.x1) * dx + (pz - seg.z1) * dz) / lenSq));
  return Math.hypot(px - (seg.x1 + t * dx), pz - (seg.z1 + t * dz));
}

export function isPointClear(x, z, pad, ctx) {
  if (Math.hypot(x, z) < PLAZA_RADIUS + pad) return false;
  if (Math.hypot(x - POWER_PLANT_X, z - POWER_PLANT_Z) < POWER_PLANT_RADIUS + pad) return false;

  // North coaster arc band (r = 27, z < -10)
  const r = Math.hypot(x, z);
  if (z < -10 && Math.abs(r - 27) < 4.6 + pad) return false;

  for (const d of ctx.districts) {
    if (Math.abs(x - d.x) < d.w / 2 + pad && Math.abs(z - d.z) < d.d / 2 + pad) return false;
  }

  for (const e of ctx.enclosures) {
    if (Math.abs(x - e.x) < e.w / 2 + pad && Math.abs(z - e.z) < e.d / 2 + pad) return false;
  }

  for (const c of ctx.coasters) {
    if (Math.hypot(x - c.x, z - c.z) < c.radius + 1.2 + pad) return false;
  }

  for (const ride of ctx.flatRides) {
    if (Math.hypot(x - ride.x, z - ride.z) < ride.radius + 1.0 + pad) return false;
  }

  for (const seg of ctx.pathNetwork.segments) {
    if (pointToSegmentDist(x, z, seg) < seg.width / 2 + pad) return false;
  }

  return true;
}

export function buildParkLayout(input = {}) {
  const districts = input.districts ?? [];
  const coasters = input.coasters ?? [];
  const enclosures = input.enclosures ?? [];
  const flatRides = input.flatRides ?? [];
  const pathNetwork = input.pathNetwork ?? buildPathNetwork();
  const seed = input.seed ?? 42069;
  const rand = mulberry32(seed);

  const ctx = { districts, coasters, enclosures, flatRides, pathNetwork };

  const trees = [];
  const hedges = [];
  const flowerbeds = [];
  const lamps = [];
  const benches = [];
  const bins = [];
  const kiosks = [];
  const kerbs = [];
  const queueFences = [];

  const flowerColors = ['#ec4899', '#facc15', '#fb923c', '#c084fc', '#f43f5e'];
  const kioskKinds = ['food', 'drink', 'balloon'];
  const kioskColors = ['#dc2626', '#2563eb', '#facc15'];

  const isFarFromKiosks = (x, z, minDist) => {
    for (const k of kiosks) {
      if (Math.hypot(x - k.x, z - k.z) < minDist) return false;
    }
    return true;
  };

  // 1. Path kerbs, lamps, benches, bins, and path-side hedges/flowerbeds lining every path segment
  for (let sIdx = 0; sIdx < pathNetwork.segments.length; sIdx++) {
    const seg = pathNetwork.segments[sIdx];
    const angle = Math.atan2(seg.x2 - seg.x1, seg.z2 - seg.z1);
    const nx = Math.cos(angle);
    const nz = -Math.sin(angle);
    const kerbOffset = seg.width / 2 + 0.14;
    const cx = (seg.x1 + seg.x2) / 2;
    const cz = (seg.z1 + seg.z2) / 2;

    kerbs.push(
      {
        x: Number((cx + nx * kerbOffset).toFixed(2)),
        z: Number((cz + nz * kerbOffset).toFixed(2)),
        angle: Number(angle.toFixed(4)),
        length: Number(seg.length.toFixed(2)),
      },
      {
        x: Number((cx - nx * kerbOffset).toFixed(2)),
        z: Number((cz - nz * kerbOffset).toFixed(2)),
        angle: Number(angle.toFixed(4)),
        length: Number(seg.length.toFixed(2)),
      },
    );

    const lampSteps = Math.max(1, Math.floor(seg.length / 7.5));
    for (let k = 1; k <= lampSteps; k++) {
      const frac = k / (lampSteps + 1);
      const px = seg.x1 + (seg.x2 - seg.x1) * frac;
      const pz = seg.z1 + (seg.z2 - seg.z1) * frac;
      const side = (sIdx + k) % 2 === 0 ? 1 : -1;
      const lx = Number((px + nx * side * (seg.width / 2 + 0.55)).toFixed(2));
      const lz = Number((pz + nz * side * (seg.width / 2 + 0.55)).toFixed(2));
      if (isPointClear(lx, lz, 0.25, ctx)) {
        lamps.push({ x: lx, z: lz, angle: Number(angle.toFixed(4)) });
      }

      const bx = Number((px - nx * side * (seg.width / 2 + 0.65)).toFixed(2));
      const bz = Number((pz - nz * side * (seg.width / 2 + 0.65)).toFixed(2));
      if (isPointClear(bx, bz, 0.3, ctx)) {
        if (k % 2 === 1) {
          benches.push({
            x: bx,
            z: bz,
            angle: Number((angle + (side > 0 ? Math.PI / 2 : -Math.PI / 2)).toFixed(4)),
          });
        } else {
          bins.push({ x: bx, z: bz });
        }
      }
    }

    // Path-side hedges & flowerbeds for an RCT3 manicured promenade feel
    const decoSteps = Math.max(2, Math.floor(seg.length / 4.2));
    for (let d = 1; d <= decoSteps; d++) {
      const frac = d / (decoSteps + 1);
      const px = seg.x1 + (seg.x2 - seg.x1) * frac;
      const pz = seg.z1 + (seg.z2 - seg.z1) * frac;
      for (const side of [-1, 1]) {
        const dx = Number((px + nx * side * (seg.width / 2 + 1.35)).toFixed(2));
        const dz = Number((pz + nz * side * (seg.width / 2 + 1.35)).toFixed(2));
        if (!isPointClear(dx, dz, 0.55, ctx)) continue;
        if ((sIdx + d + (side > 0 ? 1 : 0)) % 2 === 0) {
          hedges.push({
            x: dx,
            z: dz,
            angle: Number(angle.toFixed(4)),
            scale: Number((0.92 + rand() * 0.28).toFixed(2)),
          });
        } else {
          flowerbeds.push({
            x: dx,
            z: dz,
            color: flowerColors[Math.floor(rand() * flowerColors.length)],
            scale: Number((0.88 + rand() * 0.3).toFixed(2)),
          });
        }
      }
    }
  }

  // 2. Kiosks near district corners (up to 2 per district)
  for (let i = 0; i < districts.length; i++) {
    const d = districts[i];
    const offsets = [
      [d.w / 2 + 1.6, d.d / 2 + 1.1],
      [-d.w / 2 - 1.6, -d.d / 2 - 1.1],
      [d.w / 2 + 1.6, -d.d / 2 - 1.1],
      [-d.w / 2 - 1.6, d.d / 2 + 1.1],
    ];
    let placedForDistrict = 0;
    for (let j = 0; j < offsets.length && placedForDistrict < 2; j++) {
      const kx = Number((d.x + offsets[j][0]).toFixed(2));
      const kz = Number((d.z + offsets[j][1]).toFixed(2));
      if (isPointClear(kx, kz, 0.9, ctx) && isFarFromKiosks(kx, kz, 5.0)) {
        const kIdx = (i + placedForDistrict) % kioskKinds.length;
        kiosks.push({
          id: `kiosk-${d.id}-${j}`,
          districtId: d.id,
          kind: kioskKinds[kIdx],
          color: kioskColors[kIdx],
          x: kx,
          z: kz,
          angle: Number(Math.atan2(-kx, -kz).toFixed(4)),
        });
        placedForDistrict += 1;
      }
    }
  }

  // Promenade kiosks along path segments so busy thoroughfares always have stalls
  for (let sIdx = 0; sIdx < pathNetwork.segments.length && kiosks.length < 12; sIdx++) {
    const seg = pathNetwork.segments[sIdx];
    const angle = Math.atan2(seg.x2 - seg.x1, seg.z2 - seg.z1);
    const nx = Math.cos(angle);
    const nz = -Math.sin(angle);
    for (const frac of [0.32, 0.68]) {
      if (kiosks.length >= 12) break;
      const px = seg.x1 + (seg.x2 - seg.x1) * frac;
      const pz = seg.z1 + (seg.z2 - seg.z1) * frac;
      for (const side of [1, -1]) {
        const kx = Number((px + nx * side * (seg.width / 2 + 1.85)).toFixed(2));
        const kz = Number((pz + nz * side * (seg.width / 2 + 1.85)).toFixed(2));
        if (isPointClear(kx, kz, 0.95, ctx) && isFarFromKiosks(kx, kz, 6.2)) {
          const kIdx = kiosks.length % kioskKinds.length;
          kiosks.push({
            id: `kiosk-path-${sIdx}-${kiosks.length}`,
            districtId: 'promenade',
            kind: kioskKinds[kIdx],
            color: kioskColors[kIdx],
            x: kx,
            z: kz,
            angle: Number((angle + (side > 0 ? -Math.PI / 2 : Math.PI / 2)).toFixed(4)),
          });
          break;
        }
      }
    }
  }

  // 3. Queue fences flanking each flat ride entrance
  for (const ride of flatRides) {
    const sinA = Math.sin(ride.entranceAngle);
    const cosA = Math.cos(ride.entranceAngle);
    const perpX = cosA;
    const perpZ = -sinA;
    const baseDist = ride.radius + 0.95;
    for (const side of [-1, 1]) {
      const fx = Number((ride.x + sinA * baseDist + perpX * side * 0.95).toFixed(2));
      const fz = Number((ride.z + cosA * baseDist + perpZ * side * 0.95).toFixed(2));
      queueFences.push({ x: fx, z: fz, angle: ride.entranceAngle, length: 2.2 });
    }
  }

  // 4. Deterministic tile-grid scan for trees, hedges, and flowerbeds filling open park space
  const treeKinds = ['deciduous', 'conifer', 'palm'];

  for (let gx = -46; gx <= 46; gx += 3.5) {
    for (let gz = -46; gz <= 46; gz += 3.5) {
      const jitterX = (rand() - 0.5) * 1.4;
      const jitterZ = (rand() - 0.5) * 1.4;
      const x = Number((gx + jitterX).toFixed(2));
      const z = Number((gz + jitterZ).toFixed(2));
      const distFromCenter = Math.hypot(x, z);
      if (distFromCenter > 52) continue;

      if (!isPointClear(x, z, 1.25, ctx)) continue;
      if (!isFarFromKiosks(x, z, 2.2)) continue;

      const roll = rand();
      if (distFromCenter > 34) {
        // Outer lush forest ring
        if (roll < 0.72) {
          const kind = treeKinds[Math.floor(rand() * 2)];
          trees.push({
            kind,
            x,
            z,
            scale: Number((0.85 + rand() * 0.55).toFixed(2)),
            yaw: Number((rand() * Math.PI * 2).toFixed(3)),
          });
        }
      } else if (roll < 0.28) {
        const kind = treeKinds[Math.floor(rand() * treeKinds.length)];
        trees.push({
          kind,
          x,
          z,
          scale: Number((0.78 + rand() * 0.42).toFixed(2)),
          yaw: Number((rand() * Math.PI * 2).toFixed(3)),
        });
      } else if (roll < 0.52) {
        hedges.push({
          x,
          z,
          angle: Number((Math.floor(rand() * 4) * (Math.PI / 2)).toFixed(4)),
          scale: Number((0.9 + rand() * 0.35).toFixed(2)),
        });
      } else if (roll < 0.76) {
        flowerbeds.push({
          x,
          z,
          color: flowerColors[Math.floor(rand() * flowerColors.length)],
          scale: Number((0.85 + rand() * 0.35).toFixed(2)),
        });
      }
    }
  }

  const totalInstances =
    trees.length +
    hedges.length +
    flowerbeds.length +
    lamps.length +
    benches.length +
    bins.length +
    kiosks.length +
    kerbs.length +
    queueFences.length;

  return {
    trees,
    hedges,
    flowerbeds,
    lamps,
    benches,
    bins,
    kiosks,
    kerbs,
    queueFences,
    totalInstances,
  };
}
