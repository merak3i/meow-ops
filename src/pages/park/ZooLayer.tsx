import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { CatType } from '@/types/session';
import type { ParkZoo, ZooEnclosure } from './zoo.mjs';

export interface ZooLayerProps {
  zoo: ParkZoo;
  onSelectEnclosure: (catType: CatType) => void;
  onHover: (id: string | null) => void;
  hoveredId: string | null;
  showLabels: boolean;
}

function EnclosurePaddock({
  enclosure,
  hovered,
  showLabels,
  onHover,
  onSelect,
}: {
  enclosure: ZooEnclosure;
  hovered: boolean;
  showLabels: boolean;
  onHover: (id: string | null) => void;
  onSelect: () => void;
}) {
  const halfW = enclosure.w / 2;
  const halfD = enclosure.d / 2;
  const isGhost = enclosure.opacity < 1;
  const fenceColor = hovered ? '#fbbf24' : enclosure.color;
  const bowlFill = Math.max(0.04, enclosure.feeding * 0.22);
  const fade = { transparent: isGhost, opacity: isGhost ? enclosure.opacity : 1 };

  return (
    <group
      position={[enclosure.x, 0, enclosure.z]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(`zoo:${enclosure.catType}`);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        onHover(null);
        document.body.style.cursor = 'auto';
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* Paddock floor */}
      <mesh position={[0, 0.06, 0]} receiveShadow>
        <boxGeometry args={[enclosure.w, 0.12, enclosure.d]} />
        <meshStandardMaterial
          color={isGhost ? '#cbd5e1' : '#d6d3c4'}
          {...fade}
          roughness={0.9}
          flatShading
        />
      </mesh>

      {/* Species accent border strip */}
      <mesh position={[0, 0.13, -halfD + 0.14]} receiveShadow>
        <boxGeometry args={[enclosure.w - 0.2, 0.04, 0.22]} />
        <meshStandardMaterial color={enclosure.color} {...fade} roughness={0.75} flatShading />
      </mesh>

      {/* Perimeter fence rails */}
      <mesh position={[0, 0.38, -halfD]} castShadow>
        <boxGeometry args={[enclosure.w, 0.12, 0.1]} />
        <meshStandardMaterial color={fenceColor} {...fade} roughness={0.7} flatShading />
      </mesh>
      <mesh position={[0, 0.38, halfD]} castShadow>
        <boxGeometry args={[enclosure.w, 0.12, 0.1]} />
        <meshStandardMaterial color={fenceColor} {...fade} roughness={0.7} flatShading />
      </mesh>
      <mesh position={[-halfW, 0.38, 0]} castShadow>
        <boxGeometry args={[0.1, 0.12, enclosure.d]} />
        <meshStandardMaterial color={fenceColor} {...fade} roughness={0.7} flatShading />
      </mesh>
      <mesh position={[halfW, 0.38, 0]} castShadow>
        <boxGeometry args={[0.1, 0.12, enclosure.d]} />
        <meshStandardMaterial color={fenceColor} {...fade} roughness={0.7} flatShading />
      </mesh>

      {/* Corner posts */}
      {(
        [
          [-halfW, -halfD],
          [halfW, -halfD],
          [-halfW, halfD],
          [halfW, halfD],
        ] as const
      ).map(([px, pz], idx) => (
        <mesh key={idx} position={[px, 0.34, pz]} castShadow>
          <boxGeometry args={[0.16, 0.68, 0.16]} />
          <meshStandardMaterial color="#64748b" {...fade} roughness={0.85} flatShading />
        </mesh>
      ))}

      {/* Food bowl and feeding fill */}
      <group position={[halfW - 0.75, 0.12, -halfD + 0.75]}>
        <mesh position={[0, 0.1, 0]} castShadow>
          <cylinderGeometry args={[0.34, 0.4, 0.2, 8]} />
          <meshStandardMaterial color="#475569" roughness={0.75} flatShading />
        </mesh>
        {enclosure.feeding > 0 && (
          <mesh position={[0, 0.08 + bowlFill / 2, 0]}>
            <cylinderGeometry args={[0.26, 0.28, bowlFill, 8]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.6} flatShading />
          </mesh>
        )}
      </group>

      {/* Hover tag or persistent label */}
      {hovered ? (
        <Html position={[0, 1.85, 0]} center>
          <div className="mp-hover-tag">
            {enclosure.label} · {enclosure.happiness}% happy
          </div>
        </Html>
      ) : (
        showLabels && (
          <Html position={[0, 1.45, 0]} center>
            <div className="mp-label-pill">{enclosure.label}</div>
          </Html>
        )
      )}
    </group>
  );
}

export default function ZooLayer({
  zoo,
  onSelectEnclosure,
  onHover,
  hoveredId,
  showLabels,
}: ZooLayerProps) {
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const earsRef = useRef<THREE.InstancedMesh>(null);
  const keeperBodyRef = useRef<THREE.InstancedMesh>(null);
  const keeperHatRef = useRef<THREE.InstancedMesh>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);

  const { animals, keepers } = zoo;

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
  });

  return (
    <group>
      {zoo.enclosures.map((enc) => (
        <EnclosurePaddock
          key={enc.catType}
          enclosure={enc}
          hovered={hoveredId === `zoo:${enc.catType}`}
          showLabels={showLabels}
          onHover={onHover}
          onSelect={() => onSelectEnclosure(enc.catType)}
        />
      ))}

      {animals.length > 0 && (
        <>
          <instancedMesh
            key={`zoo-body-${animals.length}`}
            ref={bodyRef}
            args={[undefined, undefined, animals.length]}
            castShadow
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial roughness={0.7} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`zoo-head-${animals.length}`}
            ref={headRef}
            args={[undefined, undefined, animals.length]}
            castShadow
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial roughness={0.68} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`zoo-ears-${animals.length}`}
            ref={earsRef}
            args={[undefined, undefined, animals.length * 2]}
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
          >
            <capsuleGeometry args={[0.2, 0.42, 4, 6]} />
            <meshStandardMaterial roughness={0.75} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`zoo-khat-${keepers.length}`}
            ref={keeperHatRef}
            args={[undefined, undefined, keepers.length]}
            castShadow
          >
            <cylinderGeometry args={[0.26, 0.3, 0.14, 8]} />
            <meshStandardMaterial roughness={0.55} flatShading />
          </instancedMesh>
        </>
      )}
    </group>
  );
}
