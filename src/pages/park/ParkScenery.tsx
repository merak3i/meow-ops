import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { Session } from '@/types/session';
import type { ParkDistrict, ParkVisitorGroup } from './snapshot.mjs';
import {
  buildPathNetwork,
  pathPoint,
  type PathNetwork,
  type PathSample,
  type PropKind,
} from './zoo.mjs';

export interface PlacedProp {
  id: string;
  kind: PropKind;
  x: number;
  z: number;
  label: string;
  cost: number;
}

export interface ParkSceneryProps {
  districts: ParkDistrict[];
  visitors: ParkVisitorGroup[];
  placed: PlacedProp[];
  onRemove: (id: string) => void;
  showLabels?: boolean;
  /** Render the chunk-2 cobblestone paths and path visitors (superseded by the instanced layers). */
  legacyLayers?: boolean;
}

const SOURCE_COLORS: Readonly<Record<Session['source'], string>> = {
  claude: '#f97316',
  codex: '#22c55e',
  cursor: '#38bdf8',
  aider: '#a855f7',
  antigravity: '#ec4899',
  hermes: '#eab308',
};

function CobblestonePaths({ network }: { network: PathNetwork }) {
  return (
    <group>
      {network.segments.map((seg, idx) => {
        const cx = (seg.x1 + seg.x2) / 2;
        const cz = (seg.z1 + seg.z2) / 2;
        const angle = Math.atan2(seg.x2 - seg.x1, seg.z2 - seg.z1);
        return (
          <mesh key={idx} position={[cx, 0.03, cz]} rotation={[0, angle, 0]} receiveShadow>
            <boxGeometry args={[seg.width, 0.06, seg.length + 0.3]} />
            <meshStandardMaterial color="#d6cbb8" roughness={0.92} flatShading />
          </mesh>
        );
      })}
    </group>
  );
}

function DistrictTotem({ district, showLabels }: { district: ParkDistrict; showLabels: boolean }) {
  const tx = district.x + (district.x < 0 ? district.w / 2 - 0.6 : -district.w / 2 + 0.6);
  const tz = district.z + (district.z < 0 ? district.d / 2 - 0.5 : -district.d / 2 + 0.5);

  return (
    <group position={[tx, 0.16, tz]}>
      <mesh position={[0, 0.85, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.22, 1.7, 6]} />
        <meshStandardMaterial color="#475569" roughness={0.8} flatShading />
      </mesh>
      <mesh position={[0, 1.85, 0]} castShadow>
        <octahedronGeometry args={[0.38, 0]} />
        <meshStandardMaterial
          color={district.color}
          emissive={district.color}
          emissiveIntensity={0.25}
          roughness={0.5}
          flatShading
        />
      </mesh>
      {showLabels && (
        <Html className="mp-world-tag" position={[0, 2.55, 0]} center>
          <div className="mp-label-pill">{district.name}</div>
        </Html>
      )}
    </group>
  );
}

function PlacedPropMesh({ item, onRemove }: { item: PlacedProp; onRemove: (id: string) => void }) {
  const [hovered, setHovered] = useState(false);

  return (
    <group
      position={[item.x, 0.05, item.z]}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
      onContextMenu={(e) => {
        e.stopPropagation();
        e.nativeEvent.preventDefault();
        onRemove(item.id);
      }}
    >
      {item.kind === 'shop' && (
        <mesh position={[0, 0.75, 0]}>
          <boxGeometry args={[1.6, 1.5, 1.4]} />
          <meshStandardMaterial color="#38bdf8" transparent opacity={0.48} flatShading />
        </mesh>
      )}

      {item.kind === 'coaster' && (
        <mesh position={[0, 1.4, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[2.2, 0.18, 6, 18]} />
          <meshStandardMaterial color="#a855f7" transparent opacity={0.48} flatShading />
        </mesh>
      )}

      {item.kind === 'tree' && (
        <group>
          <mesh position={[0, 0.55, 0]} castShadow>
            <cylinderGeometry args={[0.16, 0.22, 1.1, 6]} />
            <meshStandardMaterial color="#78350f" roughness={0.9} flatShading />
          </mesh>
          <mesh position={[0, 1.55, 0]} castShadow>
            <coneGeometry args={[0.85, 1.6, 7]} />
            <meshStandardMaterial color="#22c55e" roughness={0.8} flatShading />
          </mesh>
        </group>
      )}

      {item.kind === 'bench' && (
        <group>
          <mesh position={[0, 0.32, 0]} castShadow>
            <boxGeometry args={[1.2, 0.12, 0.45]} />
            <meshStandardMaterial color="#b45309" roughness={0.85} flatShading />
          </mesh>
          <mesh position={[0, 0.56, -0.18]} castShadow>
            <boxGeometry args={[1.2, 0.36, 0.1]} />
            <meshStandardMaterial color="#92400e" roughness={0.85} flatShading />
          </mesh>
        </group>
      )}

      {item.kind === 'lamp' && (
        <group>
          <mesh position={[0, 1.05, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.1, 2.1, 6]} />
            <meshStandardMaterial color="#334155" roughness={0.7} flatShading />
          </mesh>
          <mesh position={[0, 2.2, 0]}>
            <sphereGeometry args={[0.24, 8, 8]} />
            <meshStandardMaterial
              color="#fef08a"
              emissive="#fbbf24"
              emissiveIntensity={0.8}
              flatShading
            />
          </mesh>
        </group>
      )}

      {item.kind === 'feeder' && (
        <group>
          <mesh position={[0, 0.25, 0]} castShadow>
            <cylinderGeometry args={[0.45, 0.52, 0.35, 8]} />
            <meshStandardMaterial color="#f97316" roughness={0.75} flatShading />
          </mesh>
          <mesh position={[0, 0.45, 0]}>
            <cylinderGeometry args={[0.35, 0.35, 0.12, 8]} />
            <meshStandardMaterial color="#fbbf24" roughness={0.65} flatShading />
          </mesh>
        </group>
      )}

      {item.kind === 'fountain' && (
        <group>
          <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[1.15, 1.25, 0.44, 10]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.8} flatShading />
          </mesh>
          <mesh position={[0, 0.42, 0]}>
            <cylinderGeometry args={[0.96, 0.96, 0.08, 10]} />
            <meshStandardMaterial color="#38bdf8" roughness={0.25} flatShading />
          </mesh>
          <mesh position={[0, 0.78, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.28, 0.85, 8]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.75} flatShading />
          </mesh>
        </group>
      )}

      {item.kind === 'statue' && (
        <group>
          <mesh position={[0, 0.35, 0]} castShadow>
            <boxGeometry args={[1.0, 0.7, 1.0]} />
            <meshStandardMaterial color="#64748b" roughness={0.85} flatShading />
          </mesh>
          <mesh position={[0, 1.05, 0]} castShadow>
            <boxGeometry args={[0.55, 0.72, 0.62]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.5} flatShading />
          </mesh>
          <mesh position={[-0.18, 1.54, 0.08]} castShadow>
            <coneGeometry args={[0.12, 0.26, 4]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.5} flatShading />
          </mesh>
          <mesh position={[0.18, 1.54, 0.08]} castShadow>
            <coneGeometry args={[0.12, 0.26, 4]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.5} flatShading />
          </mesh>
        </group>
      )}

      {hovered && (
        <Html className="mp-world-tag" position={[0, 2.35, 0]} center>
          <div className="mp-hover-tag">
            {item.label}
            {item.cost > 0 ? ` (${item.cost}c)` : ''} · Right-click to refund
          </div>
        </Html>
      )}
    </group>
  );
}

function PathVisitors({
  visitors,
  network,
}: {
  visitors: ParkVisitorGroup[];
  network: PathNetwork;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);
  const sample = useMemo<PathSample>(() => ({ x: 0, z: 0, angle: 0 }), []);

  const agents = useMemo(() => {
    const list: Array<{ color: string; offset: number; speed: number; lane: number }> = [];
    let idx = 0;
    for (const group of visitors) {
      const hex = SOURCE_COLORS[group.source] ?? '#f97316';
      for (let i = 0; i < group.count; i++) {
        list.push({
          color: hex,
          offset: (idx * 0.6180339) % 1,
          speed: 0.008 + (idx % 5) * 0.0022,
          lane: ((idx % 3) - 1) * 0.28,
        });
        idx += 1;
      }
    }
    return list;
  }, [visitors]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a) continue;
      colorObj.set(a.color);
      mesh.setColorAt(i, colorObj);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [agents, colorObj]);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh || agents.length === 0) return;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a) continue;
      pathPoint(network, a.offset + t * a.speed, sample);
      const perpX = Math.cos(sample.angle) * a.lane;
      const perpZ = -Math.sin(sample.angle) * a.lane;
      const bob = Math.abs(Math.sin(t * 5.2 + i)) * 0.1;
      dummy.position.set(sample.x + perpX, 0.44 + bob, sample.z + perpZ);
      dummy.rotation.set(0, sample.angle, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (agents.length === 0) return null;

  return (
    <instancedMesh
      key={`path-visitors-${agents.length}`}
      ref={meshRef}
      args={[undefined, undefined, agents.length]}
      castShadow
    >
      <capsuleGeometry args={[0.19, 0.34, 4, 6]} />
      <meshStandardMaterial roughness={0.65} flatShading />
    </instancedMesh>
  );
}

export default function ParkScenery({
  districts,
  visitors,
  placed,
  onRemove,
  showLabels = false,
  legacyLayers = true,
}: ParkSceneryProps) {
  const network = useMemo(() => buildPathNetwork(), []);

  return (
    <group>
      {legacyLayers && <CobblestonePaths network={network} />}

      {districts.map((district) => (
        <DistrictTotem key={district.id} district={district} showLabels={showLabels} />
      ))}

      {legacyLayers && <PathVisitors visitors={visitors} network={network} />}

      {placed.map((item) => (
        <PlacedPropMesh key={item.id} item={item} onRemove={onRemove} />
      ))}
    </group>
  );
}
