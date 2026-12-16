import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { CatType } from '@/types/session';
import type { ParkZoo } from './zoo.mjs';
import { createSignTexture } from './textures';

export interface ZooLayerProps {
  zoo: ParkZoo;
  onSelectEnclosure: (catType: CatType) => void;
  onHover: (id: string | null) => void;
  hoveredId: string | null;
  showLabels: boolean;
}

const HABITAT_TURF: readonly string[] = [
  '#65a30d',
  '#5d9c31',
  '#74a63a',
  '#4d8b31',
  '#84a93c',
  '#528f42',
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function GrandZooGate({
  position,
  rotationY,
}: {
  position: readonly [number, number, number];
  rotationY: number;
}) {
  const signTex = useMemo(() => createSignTexture('MEOW ZOO', '#5c3a21', '#fffbeb'), []);

  useEffect(() => {
    return () => {
      signTex.dispose();
    };
  }, [signTex]);

  return (
    <group position={[position[0], position[1], position[2]]} rotation={[0, rotationY, 0]}>
      {([-2.2, 2.2] as const).map((px) => (
        <group key={px}>
          {/* Stone base, timber pillar, leafy cap */}
          <mesh position={[px, 0.4, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.82, 0.8, 0.82]} />
            <meshStandardMaterial color="#78716c" roughness={0.9} flatShading />
          </mesh>
          <mesh position={[px, 1.85, 0]} castShadow>
            <cylinderGeometry args={[0.24, 0.28, 2.3, 7]} />
            <meshStandardMaterial color="#78350f" roughness={0.85} flatShading />
          </mesh>
          <mesh position={[px, 3.15, 0]} castShadow>
            <coneGeometry args={[0.42, 0.45, 6]} />
            <meshStandardMaterial color="#15803d" roughness={0.75} flatShading />
          </mesh>
        </group>
      ))}

      {/* Overhead timber arch beam */}
      <mesh position={[0, 2.85, 0]} castShadow>
        <boxGeometry args={[5.1, 0.32, 0.44]} />
        <meshStandardMaterial color="#92400e" roughness={0.82} flatShading />
      </mesh>

      {/* Decorative thatched roof crest */}
      <mesh position={[0, 3.42, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[1.35, 0.72, 4]} />
        <meshStandardMaterial color="#166534" roughness={0.8} flatShading />
      </mesh>

      {/* Sign board (front and back faces) */}
      <mesh position={[0, 2.85, 0.24]}>
        <planeGeometry args={[3.4, 0.85]} />
        <meshStandardMaterial map={signTex} roughness={0.55} />
      </mesh>
      <mesh position={[0, 2.85, -0.24]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[3.4, 0.85]} />
        <meshStandardMaterial map={signTex} roughness={0.55} />
      </mesh>
    </group>
  );
}

interface HabitatPost {
  x: number;
  z: number;
  h: number;
}
interface HabitatRock {
  x: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  ry: number;
  color: string;
}
interface HabitatTree {
  x: number;
  z: number;
  scale: number;
  canopyColor: string;
}
interface HabitatPond {
  x: number;
  z: number;
  rx: number;
  rz: number;
  phase: number;
}

export default function ZooLayer({
  zoo,
  onSelectEnclosure,
  onHover,
  hoveredId,
  showLabels,
}: ZooLayerProps) {
  const curbRef = useRef<THREE.InstancedMesh>(null);
  const groundRef = useRef<THREE.InstancedMesh>(null);
  const stripRef = useRef<THREE.InstancedMesh>(null);
  const railRef = useRef<THREE.InstancedMesh>(null);
  const bowlRef = useRef<THREE.InstancedMesh>(null);
  const fillRef = useRef<THREE.InstancedMesh>(null);

  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const earsRef = useRef<THREE.InstancedMesh>(null);
  const keeperBodyRef = useRef<THREE.InstancedMesh>(null);
  const keeperHatRef = useRef<THREE.InstancedMesh>(null);

  const postRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const canopyRef = useRef<THREE.InstancedMesh>(null);
  const pondRimRef = useRef<THREE.InstancedMesh>(null);
  const pondWaterRef = useRef<THREE.InstancedMesh>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);

  const { animals, keepers, enclosures } = zoo;
  const railCount = enclosures.length * 8;

  const { parentIndices, posX, posZ } = useMemo(() => {
    const idToIdx = new Map<string, number>();
    for (let i = 0; i < animals.length; i++) {
      const a = animals[i];
      if (a && !a.isCub) idToIdx.set(a.id, i);
    }
    const parents = new Int32Array(animals.length);
    for (let i = 0; i < animals.length; i++) {
      const a = animals[i];
      if (a && a.isCub && a.parentId) {
        const pIdx = idToIdx.get(a.parentId);
        parents[i] = pIdx !== undefined ? pIdx : -1;
      } else {
        parents[i] = -1;
      }
    }
    return {
      parentIndices: parents,
      posX: new Float32Array(animals.length),
      posZ: new Float32Array(animals.length),
    };
  }, [animals]);

  const habitatProps = useMemo(() => {
    const posts: HabitatPost[] = [];
    const rocks: HabitatRock[] = [];
    const trees: HabitatTree[] = [];
    const ponds: HabitatPond[] = [];

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (let eIdx = 0; eIdx < enclosures.length; eIdx++) {
      const enc = enclosures[eIdx];
      if (!enc) continue;
      const hw = enc.w / 2;
      const hd = enc.d / 2;
      const seed = hashString(enc.catType);

      if (enc.x - hw < minX) minX = enc.x - hw;
      if (enc.x + hw > maxX) maxX = enc.x + hw;
      if (enc.z - hd < minZ) minZ = enc.z - hd;
      if (enc.z + hd > maxZ) maxZ = enc.z + hd;

      // Perimeter wooden fence posts spaced ~1.35 units apart
      const cols = Math.max(2, Math.round(enc.w / 1.35));
      const rows = Math.max(2, Math.round(enc.d / 1.35));
      for (let c = 0; c <= cols; c++) {
        const px = enc.x - hw + (c / cols) * enc.w;
        const isCorner = c === 0 || c === cols;
        posts.push({ x: px, z: enc.z - hd, h: isCorner ? 0.76 : 0.64 });
        posts.push({ x: px, z: enc.z + hd, h: isCorner ? 0.76 : 0.64 });
      }
      for (let r = 1; r < rows; r++) {
        const pz = enc.z - hd + (r / rows) * enc.d;
        posts.push({ x: enc.x - hw, z: pz, h: 0.64 });
        posts.push({ x: enc.x + hw, z: pz, h: 0.64 });
      }

      // Pond tucked in back-left quadrant
      ponds.push({
        x: enc.x - hw + 1.15,
        z: enc.z + hd - 1.05,
        rx: 0.78 + (seed % 5) * 0.06,
        rz: 0.58 + ((seed >> 3) % 5) * 0.05,
        phase: (seed % 628) / 100,
      });

      // Small rock cluster near pond and opposite corner
      const rockPalette = ['#78716c', '#94a3b8', '#a8a29e'];
      const rockOffsets: ReadonlyArray<readonly [number, number, number]> = [
        [-hw + 0.55, hd - 0.55, 0.28],
        [-hw + 1.85, hd - 0.52, 0.22],
        [hw - 0.62, hd - 0.68, 0.3],
      ];
      for (let r = 0; r < rockOffsets.length; r++) {
        const off = rockOffsets[r];
        if (!off) continue;
        const rSeed = seed + r * 31;
        rocks.push({
          x: enc.x + off[0],
          z: enc.z + off[1],
          sx: off[2] * (0.9 + (rSeed % 5) * 0.08),
          sy: off[2] * (0.65 + ((rSeed >> 2) % 4) * 0.08),
          sz: off[2] * (0.85 + ((rSeed >> 4) % 5) * 0.08),
          ry: (rSeed % 628) / 100,
          color: rockPalette[rSeed % rockPalette.length] ?? '#78716c',
        });
      }

      // 2 small habitat trees in corners away from the food bowl
      const canopyPalette = ['#22c55e', '#16a34a', '#4d7c0f', '#65a30d'];
      trees.push({
        x: enc.x - hw + 0.68,
        z: enc.z - hd + 0.72,
        scale: 0.85 + (seed % 4) * 0.08,
        canopyColor: canopyPalette[seed % canopyPalette.length] ?? '#22c55e',
      });
      trees.push({
        x: enc.x + hw - 0.72,
        z: enc.z + hd - 0.72,
        scale: 0.76 + ((seed >> 5) % 4) * 0.08,
        canopyColor: canopyPalette[(seed + 1) % canopyPalette.length] ?? '#16a34a',
      });
    }

    // Place Grand Zoo Gate on the zoo edge facing the park center (0, 0)
    let gatePos: readonly [number, number, number] = [0, 0, 14];
    let gateRotY = 0;
    if (enclosures.length > 0 && Number.isFinite(minX)) {
      const cx = (minX + maxX) / 2;
      const cz = (minZ + maxZ) / 2;
      if (Math.abs(cz) >= Math.abs(cx)) {
        const edgeZ = cz >= 0 ? minZ - 2.2 : maxZ + 2.2;
        gatePos = [cx, 0, edgeZ];
        gateRotY = cz >= 0 ? Math.PI : 0;
      } else {
        const edgeX = cx >= 0 ? minX - 2.2 : maxX + 2.2;
        gatePos = [edgeX, 0, cz];
        gateRotY = cx >= 0 ? -Math.PI / 2 : Math.PI / 2;
      }
    }

    return { posts, rocks, trees, ponds, gatePos, gateRotY };
  }, [enclosures]);

  // Populate instanced paddock curbs, grounds, strips, rails, bowls, and feeding fills
  useEffect(() => {
    const curb = curbRef.current;
    const ground = groundRef.current;
    const strip = stripRef.current;
    const rail = railRef.current;
    const bowl = bowlRef.current;
    const fill = fillRef.current;

    for (let i = 0; i < enclosures.length; i++) {
      const enc = enclosures[i];
      if (!enc) continue;
      const hw = enc.w / 2;
      const hd = enc.d / 2;
      const isGhost = enc.opacity < 1;
      const turfColor = HABITAT_TURF[i % HABITAT_TURF.length] ?? '#65a30d';

      if (curb) {
        dummy.position.set(enc.x, 0.05, enc.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(enc.w + 0.16, 0.1, enc.d + 0.16);
        dummy.updateMatrix();
        curb.setMatrixAt(i, dummy.matrix);
        colorObj.set(isGhost ? '#94a3b8' : '#a8a29e');
        curb.setColorAt(i, colorObj);
      }

      if (ground) {
        dummy.position.set(enc.x, 0.09, enc.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(enc.w - 0.12, 0.08, enc.d - 0.12);
        dummy.updateMatrix();
        ground.setMatrixAt(i, dummy.matrix);
        colorObj.set(isGhost ? '#cbd5e1' : turfColor);
        ground.setColorAt(i, colorObj);
      }

      if (strip) {
        dummy.position.set(enc.x, 0.14, enc.z - hd + 0.18);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(enc.w - 0.3, 0.04, 0.24);
        dummy.updateMatrix();
        strip.setMatrixAt(i, dummy.matrix);
        colorObj.set(enc.color);
        strip.setColorAt(i, colorObj);
      }

      if (rail) {
        const base = i * 8;
        dummy.rotation.set(0, 0, 0);
        const sides: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
          [enc.x, 0.48, enc.z - hd, enc.w, 0.09, 0.08],
          [enc.x, 0.28, enc.z - hd, enc.w, 0.07, 0.07],
          [enc.x, 0.48, enc.z + hd, enc.w, 0.09, 0.08],
          [enc.x, 0.28, enc.z + hd, enc.w, 0.07, 0.07],
          [enc.x - hw, 0.48, enc.z, 0.08, 0.09, enc.d],
          [enc.x - hw, 0.28, enc.z, 0.07, 0.07, enc.d],
          [enc.x + hw, 0.48, enc.z, 0.08, 0.09, enc.d],
          [enc.x + hw, 0.28, enc.z, 0.07, 0.07, enc.d],
        ];
        for (let k = 0; k < sides.length; k++) {
          const r = sides[k];
          if (!r) continue;
          dummy.position.set(r[0], r[1], r[2]);
          dummy.scale.set(r[3], r[4], r[5]);
          dummy.updateMatrix();
          rail.setMatrixAt(base + k, dummy.matrix);
        }
      }

      const bx = enc.x + hw - 0.78;
      const bz = enc.z - hd + 0.78;
      if (bowl) {
        dummy.position.set(bx, 0.23, bz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bowl.setMatrixAt(i, dummy.matrix);
      }

      if (fill) {
        dummy.rotation.set(0, 0, 0);
        if (enc.feeding > 0) {
          const bowlFill = Math.max(0.04, enc.feeding * 0.22);
          dummy.position.set(bx, 0.21 + bowlFill / 2, bz);
          dummy.scale.set(1, bowlFill, 1);
        } else {
          dummy.position.set(bx, -10, bz);
          dummy.scale.set(0.001, 0.001, 0.001);
        }
        dummy.updateMatrix();
        fill.setMatrixAt(i, dummy.matrix);
      }
    }

    for (const m of [curb, ground, strip, rail, bowl, fill]) {
      if (!m) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }, [colorObj, dummy, enclosures]);

  // Per-enclosure rail highlight on hover
  useEffect(() => {
    const rail = railRef.current;
    if (!rail || enclosures.length === 0) return;
    for (let i = 0; i < enclosures.length; i++) {
      const enc = enclosures[i];
      if (!enc) continue;
      colorObj.set(hoveredId === `zoo:${enc.catType}` ? '#fbbf24' : '#92400e');
      for (let k = 0; k < 8; k++) rail.setColorAt(i * 8 + k, colorObj);
    }
    if (rail.instanceColor) rail.instanceColor.needsUpdate = true;
  }, [colorObj, enclosures, hoveredId]);

  const handleEnclosurePointerOver = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      if (e.instanceId === undefined) return;
      const enc = enclosures[e.instanceId];
      if (!enc) return;
      onHover(`zoo:${enc.catType}`);
      document.body.style.cursor = 'pointer';
    },
    [enclosures, onHover],
  );

  const handleEnclosurePointerOut = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      onHover(null);
      document.body.style.cursor = 'auto';
    },
    [onHover],
  );

  const handleEnclosureClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      if (e.instanceId === undefined) return;
      const enc = enclosures[e.instanceId];
      if (!enc) return;
      onSelectEnclosure(enc.catType);
    },
    [enclosures, onSelectEnclosure],
  );

  // Populate static instanced habitat props
  useEffect(() => {
    const postMesh = postRef.current;
    if (postMesh) {
      for (let i = 0; i < habitatProps.posts.length; i++) {
        const p = habitatProps.posts[i];
        if (!p) continue;
        dummy.position.set(p.x, p.h / 2, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.11, p.h, 0.11);
        dummy.updateMatrix();
        postMesh.setMatrixAt(i, dummy.matrix);
      }
      postMesh.instanceMatrix.needsUpdate = true;
    }

    const rockMesh = rockRef.current;
    if (rockMesh) {
      for (let i = 0; i < habitatProps.rocks.length; i++) {
        const r = habitatProps.rocks[i];
        if (!r) continue;
        dummy.position.set(r.x, 0.13 + r.sy * 0.45, r.z);
        dummy.rotation.set(0.15, r.ry, 0.1);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        rockMesh.setMatrixAt(i, dummy.matrix);
        colorObj.set(r.color);
        rockMesh.setColorAt(i, colorObj);
      }
      rockMesh.instanceMatrix.needsUpdate = true;
      if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;
    }

    const trunkMesh = trunkRef.current;
    const canopyMesh = canopyRef.current;
    if (trunkMesh && canopyMesh) {
      for (let i = 0; i < habitatProps.trees.length; i++) {
        const tr = habitatProps.trees[i];
        if (!tr) continue;
        const s = tr.scale;
        dummy.position.set(tr.x, 0.13 + 0.42 * s, tr.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.12 * s, 0.84 * s, 0.12 * s);
        dummy.updateMatrix();
        trunkMesh.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tr.x, 0.13 + 1.08 * s, tr.z);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.set(0.58 * s, 0.92 * s, 0.58 * s);
        dummy.updateMatrix();
        canopyMesh.setMatrixAt(i, dummy.matrix);
        colorObj.set(tr.canopyColor);
        canopyMesh.setColorAt(i, colorObj);
      }
      trunkMesh.instanceMatrix.needsUpdate = true;
      canopyMesh.instanceMatrix.needsUpdate = true;
      if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
    }

    const rimMesh = pondRimRef.current;
    if (rimMesh) {
      for (let i = 0; i < habitatProps.ponds.length; i++) {
        const pond = habitatProps.ponds[i];
        if (!pond) continue;
        dummy.position.set(pond.x, 0.135, pond.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(pond.rx + 0.12, 0.06, pond.rz + 0.12);
        dummy.updateMatrix();
        rimMesh.setMatrixAt(i, dummy.matrix);
      }
      rimMesh.instanceMatrix.needsUpdate = true;
    }
  }, [colorObj, dummy, habitatProps]);

  useEffect(() => {
    const body = bodyRef.current;
    const head = headRef.current;
    const ears = earsRef.current;
    if (!body || !head || !ears) return;
    for (let i = 0; i < animals.length; i++) {
      const a = animals[i];
      if (!a) continue;
      colorObj.set(a.color);
      body.setColorAt(i, colorObj);
      head.setColorAt(i, colorObj);
      ears.setColorAt(i * 2, colorObj);
      ears.setColorAt(i * 2 + 1, colorObj);
    }
    if (body.instanceColor) body.instanceColor.needsUpdate = true;
    if (head.instanceColor) head.instanceColor.needsUpdate = true;
    if (ears.instanceColor) ears.instanceColor.needsUpdate = true;
  }, [animals, colorObj]);

  useEffect(() => {
    const kBody = keeperBodyRef.current;
    const kHat = keeperHatRef.current;
    if (!kBody || !kHat) return;
    for (let i = 0; i < keepers.length; i++) {
      const k = keepers[i];
      if (!k) continue;
      colorObj.set('#334155');
      kBody.setColorAt(i, colorObj);
      colorObj.set(k.color);
      kHat.setColorAt(i, colorObj);
    }
    if (kBody.instanceColor) kBody.instanceColor.needsUpdate = true;
    if (kHat.instanceColor) kHat.instanceColor.needsUpdate = true;
  }, [keepers, colorObj]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const body = bodyRef.current;
    const head = headRef.current;
    const ears = earsRef.current;

    if (body && head && ears && animals.length > 0) {
      for (let i = 0; i < animals.length; i++) {
        const a = animals[i];
        if (!a) continue;

        let x: number;
        let z: number;
        let yaw: number;

        if (!a.isCub) {
          const angle = a.phase + t * a.speed;
          const rx = 1.45 + ((a.seed % 10) / 10) * 0.45;
          const rz = 1.05 + (((a.seed >> 4) % 10) / 10) * 0.4;
          x = a.enclosureX + Math.cos(angle) * rx;
          z = a.enclosureZ + Math.sin(angle) * rz;
          yaw = Math.atan2(-Math.sin(angle) * rx, Math.cos(angle) * rz);
        } else {
          const pIdx = parentIndices[i] ?? -1;
          if (pIdx >= 0) {
            const trail = a.phase + t * 1.4;
            x = (posX[pIdx] ?? a.enclosureX) + Math.cos(trail) * 0.55;
            z = (posZ[pIdx] ?? a.enclosureZ) + Math.sin(trail) * 0.55;
            yaw = Math.atan2(-Math.sin(trail), Math.cos(trail));
          } else {
            const angle = a.phase + t * (a.speed * 1.15);
            x = a.enclosureX + Math.cos(angle) * 0.9;
            z = a.enclosureZ + Math.sin(angle) * 0.7;
            yaw = Math.atan2(-Math.sin(angle), Math.cos(angle));
          }
        }

        posX[i] = x;
        posZ[i] = z;

        const s = a.isCub ? 0.62 : 1;
        const bob = Math.abs(Math.sin(t * 4.5 + a.phase)) * 0.06 * s;
        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);

        // Body
        dummy.position.set(x, 0.28 * s + bob + 0.12, z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(0.42 * s, 0.3 * s, 0.62 * s);
        dummy.updateMatrix();
        body.setMatrixAt(i, dummy.matrix);

        // Head
        const headDist = 0.36 * s;
        const hx = x + sinY * headDist;
        const hz = z + cosY * headDist;
        const hy = 0.44 * s + bob + 0.12;
        dummy.position.set(hx, hy, hz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(0.32 * s, 0.28 * s, 0.3 * s);
        dummy.updateMatrix();
        head.setMatrixAt(i, dummy.matrix);

        // Left and right ears
        const earSpread = 0.11 * s;
        const earY = hy + 0.19 * s;
        dummy.position.set(hx + cosY * earSpread, earY, hz - sinY * earSpread);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(0.09 * s, 0.14 * s, 0.09 * s);
        dummy.updateMatrix();
        ears.setMatrixAt(i * 2, dummy.matrix);

        dummy.position.set(hx - cosY * earSpread, earY, hz + sinY * earSpread);
        dummy.updateMatrix();
        ears.setMatrixAt(i * 2 + 1, dummy.matrix);
      }

      body.instanceMatrix.needsUpdate = true;
      head.instanceMatrix.needsUpdate = true;
      ears.instanceMatrix.needsUpdate = true;
    }

    const kBody = keeperBodyRef.current;
    const kHat = keeperHatRef.current;
    if (kBody && kHat && keepers.length > 0) {
      for (let i = 0; i < keepers.length; i++) {
        const k = keepers[i];
        if (!k) continue;
        const angle = k.phase + t * 0.42;
        const kx = k.enclosureX + Math.cos(angle) * 2.95;
        const kz = k.enclosureZ + Math.sin(angle) * 2.55;
        const kyaw = Math.atan2(-Math.sin(angle) * 2.95, Math.cos(angle) * 2.55);
        const bob = Math.abs(Math.sin(t * 5 + i)) * 0.08;

        dummy.position.set(kx, 0.48 + bob, kz);
        dummy.rotation.set(0, kyaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        kBody.setMatrixAt(i, dummy.matrix);

        dummy.position.set(kx, 0.92 + bob, kz);
        dummy.updateMatrix();
        kHat.setMatrixAt(i, dummy.matrix);
      }
      kBody.instanceMatrix.needsUpdate = true;
      kHat.instanceMatrix.needsUpdate = true;
    }

    const pondWater = pondWaterRef.current;
    if (pondWater && habitatProps.ponds.length > 0) {
      for (let i = 0; i < habitatProps.ponds.length; i++) {
        const pond = habitatProps.ponds[i];
        if (!pond) continue;
        const ripple = Math.sin(t * 1.8 + pond.phase) * 0.015;
        dummy.position.set(pond.x, 0.165 + ripple, pond.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(pond.rx, pond.rz, 1);
        dummy.updateMatrix();
        pondWater.setMatrixAt(i, dummy.matrix);
      }
      pondWater.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* Instanced paddock architecture */}
      {enclosures.length > 0 && (
        <>
          <instancedMesh
            key={`zoo-curbs-${enclosures.length}`}
            ref={curbRef}
            args={[undefined, undefined, enclosures.length]}
            receiveShadow
            onPointerOver={handleEnclosurePointerOver}
            onPointerOut={handleEnclosurePointerOut}
            onClick={handleEnclosureClick}
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial roughness={0.92} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`zoo-grounds-${enclosures.length}`}
            ref={groundRef}
            args={[undefined, undefined, enclosures.length]}
            receiveShadow
            onPointerOver={handleEnclosurePointerOver}
            onPointerOut={handleEnclosurePointerOut}
            onClick={handleEnclosureClick}
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial roughness={0.9} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`zoo-strips-${enclosures.length}`}
            ref={stripRef}
            args={[undefined, undefined, enclosures.length]}
            receiveShadow
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial roughness={0.75} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`zoo-rails-${railCount}`}
            ref={railRef}
            args={[undefined, undefined, railCount]}
            castShadow
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial roughness={0.8} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`zoo-bowls-${enclosures.length}`}
            ref={bowlRef}
            args={[undefined, undefined, enclosures.length]}
            castShadow
          >
            <cylinderGeometry args={[0.34, 0.4, 0.2, 8]} />
            <meshStandardMaterial color="#475569" roughness={0.75} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`zoo-fills-${enclosures.length}`}
            ref={fillRef}
            args={[undefined, undefined, enclosures.length]}
          >
            <cylinderGeometry args={[0.26, 0.28, 1, 8]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.6} flatShading />
          </instancedMesh>
        </>
      )}

      {/* Hover tags and persistent labels */}
      {enclosures.map((enc) => {
        const isHovered = hoveredId === `zoo:${enc.catType}`;
        if (!isHovered && !showLabels) return null;
        return (
          <Html
            className="mp-world-tag"
            key={enc.catType}
            position={[enc.x, isHovered ? 1.85 : 1.45, enc.z]}
            center
          >
            {isHovered ? (
              <div className="mp-hover-tag">
                {enc.label} · {enc.happiness}% happy
              </div>
            ) : (
              <div className="mp-label-pill">{enc.label}</div>
            )}
          </Html>
        );
      })}

      {enclosures.length > 0 && (
        <GrandZooGate position={habitatProps.gatePos} rotationY={habitatProps.gateRotY} />
      )}

      {habitatProps.posts.length > 0 && (
        <instancedMesh
          key={`zoo-posts-${habitatProps.posts.length}`}
          ref={postRef}
          args={[undefined, undefined, habitatProps.posts.length]}
          castShadow
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial color="#78350f" roughness={0.88} flatShading />
        </instancedMesh>
      )}

      {habitatProps.rocks.length > 0 && (
        <instancedMesh
          key={`zoo-rocks-${habitatProps.rocks.length}`}
          ref={rockRef}
          args={[undefined, undefined, habitatProps.rocks.length]}
          castShadow
          receiveShadow
        >
          <dodecahedronGeometry args={[1, 0]} />
          <meshStandardMaterial roughness={0.92} flatShading />
        </instancedMesh>
      )}

      {habitatProps.trees.length > 0 && (
        <>
          <instancedMesh
            key={`zoo-trunks-${habitatProps.trees.length}`}
            ref={trunkRef}
            args={[undefined, undefined, habitatProps.trees.length]}
            castShadow
          >
            <cylinderGeometry args={[0.85, 1.15, 1, 6]} />
            <meshStandardMaterial color="#78350f" roughness={0.9} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`zoo-canopies-${habitatProps.trees.length}`}
            ref={canopyRef}
            args={[undefined, undefined, habitatProps.trees.length]}
            castShadow
          >
            <coneGeometry args={[1, 1.4, 7]} />
            <meshStandardMaterial roughness={0.78} flatShading />
          </instancedMesh>
        </>
      )}

      {habitatProps.ponds.length > 0 && (
        <>
          <instancedMesh
            key={`zoo-pond-rims-${habitatProps.ponds.length}`}
            ref={pondRimRef}
            args={[undefined, undefined, habitatProps.ponds.length]}
            receiveShadow
          >
            <cylinderGeometry args={[1, 1.06, 1, 12]} />
            <meshStandardMaterial color="#a8a29e" roughness={0.9} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`zoo-pond-water-${habitatProps.ponds.length}`}
            ref={pondWaterRef}
            args={[undefined, undefined, habitatProps.ponds.length]}
            frustumCulled={false}
          >
            <circleGeometry args={[1, 12]} />
            <meshStandardMaterial
              color="#38bdf8"
              roughness={0.22}
              metalness={0.12}
              transparent
              opacity={0.86}
            />
          </instancedMesh>
        </>
      )}

      {animals.length > 0 && (
        <>
          <instancedMesh
            key={`zoo-body-${animals.length}`}
            ref={bodyRef}
            args={[undefined, undefined, animals.length]}
            castShadow
            frustumCulled={false}
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial roughness={0.7} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`zoo-head-${animals.length}`}
            ref={headRef}
            args={[undefined, undefined, animals.length]}
            castShadow
            frustumCulled={false}
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial roughness={0.68} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`zoo-ears-${animals.length}`}
            ref={earsRef}
            args={[undefined, undefined, animals.length * 2]}
            frustumCulled={false}
          >
            <coneGeometry args={[0.7, 1, 4]} />
            <meshStandardMaterial roughness={0.7} flatShading />
          </instancedMesh>
        </>
      )}

      {keepers.length > 0 && (
        <>
          <instancedMesh
            key={`zoo-kbody-${keepers.length}`}
            ref={keeperBodyRef}
            args={[undefined, undefined, keepers.length]}
            castShadow
            frustumCulled={false}
          >
            <capsuleGeometry args={[0.2, 0.42, 4, 6]} />
            <meshStandardMaterial roughness={0.75} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`zoo-khat-${keepers.length}`}
            ref={keeperHatRef}
            args={[undefined, undefined, keepers.length]}
            castShadow
            frustumCulled={false}
          >
            <cylinderGeometry args={[0.26, 0.3, 0.14, 8]} />
            <meshStandardMaterial roughness={0.55} flatShading />
          </instancedMesh>
        </>
      )}
    </group>
  );
}
