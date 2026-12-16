import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html, MapControls } from '@react-three/drei';
import * as THREE from 'three';
import type { Session } from '@/types/session';
import {
  buildParkSnapshot,
  validateRoster,
  type ParkCoaster,
  type ParkDistrict,
  type ParkShop,
  type ParkSnapshot,
  type Roster,
} from './park/snapshot.mjs';
import { PROP_CATALOG, buildPathNetwork, type PropKind, type ZooEnclosure } from './park/zoo.mjs';
import {
  DAY_PRESET_HOURS,
  advanceHour,
  computeAtmosphere,
  type DayMode,
} from './park/atmosphere.mjs';
import { TIMELINE_DAYS, clampDayOffset, dayOffsetToMs } from './park/timeline.mjs';
import {
  getCameraPreset,
  getCameraPresetByHotkey,
  type CameraPreset,
  type CameraPresetId,
} from './park/camera.mjs';
import { createParkAudio, type ParkAudio } from './park/audio.mjs';
import { buildFlatRides, type FlatRideSpec } from './park/flatRides.mjs';
import { buildParkLayout } from './park/parkLayout.mjs';
import { buildCrowdAgents, computeParkRating } from './park/crowdSim.mjs';
import { createParkTextures, disposeParkTextures } from './park/textures';
import LightingRig from './park/LightingRig';
import ZooLayer from './park/ZooLayer';
import ParkSceneryInstanced from './park/ParkSceneryInstanced';
import FlatRidesLayer from './park/FlatRidesLayer';
import CrowdLayer, { type CrowdStatsSink } from './park/CrowdLayer';
import ParkStatsBridge, { type ParkPerfStats } from './park/ParkStatsBridge';
import ParkScenery, { type PlacedProp } from './park/ParkScenery';
import ParkControlsBar from './park/ParkControlsBar';
import './park/park.css';

const SAVE_KEY = 'meow-park-save-v1';
const POWER_PLANT_POS: readonly [number, number, number] = [0, 0, -18];

interface ParkSave {
  version: 2;
  placed: PlacedProp[];
}

type SelectedEntity =
  | { kind: 'shop'; data: ParkShop; districtName: string }
  | { kind: 'coaster'; data: ParkCoaster }
  | { kind: 'ride'; data: FlatRideSpec }
  | { kind: 'enclosure'; data: ZooEnclosure }
  | { kind: 'power' };

function loadPlannedItems(): PlacedProp[] {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return [];
    const candidate = parsed as { version?: unknown; placed?: unknown };
    if ((candidate.version !== 1 && candidate.version !== 2) || !Array.isArray(candidate.placed)) {
      return [];
    }
    const validKinds = new Set<string>(PROP_CATALOG.map((item) => item.kind));
    const out: PlacedProp[] = [];
    for (const entry of candidate.placed) {
      if (!entry || typeof entry !== 'object') continue;
      const item = entry as Partial<PlacedProp>;
      if (
        typeof item.id !== 'string' ||
        typeof item.kind !== 'string' ||
        !validKinds.has(item.kind) ||
        typeof item.x !== 'number' ||
        !Number.isFinite(item.x) ||
        typeof item.z !== 'number' ||
        !Number.isFinite(item.z) ||
        typeof item.label !== 'string'
      ) {
        continue;
      }
      const cost =
        candidate.version === 2 &&
        typeof item.cost === 'number' &&
        Number.isFinite(item.cost) &&
        item.cost >= 0
          ? item.cost
          : 0;
      out.push({
        id: item.id,
        kind: item.kind as PropKind,
        x: item.x,
        z: item.z,
        label: item.label,
        cost,
      });
    }
    return out;
  } catch {
    return [];
  }
}

function savePlannedItems(placed: PlacedProp[]): void {
  try {
    const payload: ParkSave = { version: 2, placed };
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
  } catch {
    // localStorage unavailable or quota exceeded
  }
}

function detectWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

class ParkCanvasBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasError: boolean }
> {
  override state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  override render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function ParkSummaryFallback({ snapshot, reason }: { snapshot: ParkSnapshot; reason: string }) {
  return (
    <div className="mp-fallback">
      <h2>Meow Park</h2>
      <p>{reason}</p>
      <dl className="mp-inspector-dl">
        <dt>Coins</dt>
        <dd>{snapshot.totals.coins}</dd>
        <dt>Districts</dt>
        <dd>{snapshot.totals.districts}</dd>
        <dt>Shops (Dusty)</dt>
        <dd>
          {snapshot.totals.shops} ({snapshot.totals.dustyShops})
        </dd>
        <dt>Active Coasters</dt>
        <dd>
          {snapshot.totals.activeCoasters} / {snapshot.totals.totalCoasters}
        </dd>
        <dt>Grid Load</dt>
        <dd>
          {snapshot.grid.load.toFixed(0)}% {snapshot.grid.brownout ? '(Brownout)' : ''}
        </dd>
        <dt>Visitors</dt>
        <dd>{snapshot.totals.visitors}</dd>
      </dl>
    </div>
  );
}

// ─── Camera & Keyboard Controller ────────────────────────────────────────────

function ParkCameraRig({
  presetTarget,
  onPresetSettled,
}: {
  presetTarget: CameraPreset | null;
  onPresetSettled: () => void;
}) {
  const controlsRef = useRef<ComponentRef<typeof MapControls>>(null);
  const { camera } = useThree();
  const keysRef = useRef<Set<string>>(new Set());
  const forward = useMemo(() => new THREE.Vector3(), []);
  const right = useMemo(() => new THREE.Vector3(), []);
  const offset = useMemo(() => new THREE.Vector3(), []);
  const desiredPos = useMemo(() => new THREE.Vector3(), []);
  const desiredTarget = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const key = e.key.toLowerCase();
      keysRef.current.add(key);
      if (
        presetTarget &&
        (key === 'w' ||
          key === 'a' ||
          key === 's' ||
          key === 'd' ||
          key === 'q' ||
          key === 'e' ||
          key === '-' ||
          key === '_' ||
          key === '=' ||
          key === '+' ||
          key.startsWith('arrow'))
      ) {
        onPresetSettled();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onPresetSettled, presetTarget]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const dt = Math.min(delta, 0.05);

    if (presetTarget) {
      desiredPos.set(presetTarget.position[0], presetTarget.position[1], presetTarget.position[2]);
      desiredTarget.set(presetTarget.target[0], presetTarget.target[1], presetTarget.target[2]);
      const alpha = 1 - Math.exp(-6.5 * dt);
      camera.position.lerp(desiredPos, alpha);
      controls.target.lerp(desiredTarget, alpha);
      controls.update();

      if (
        camera.position.distanceTo(desiredPos) < 0.12 &&
        controls.target.distanceTo(desiredTarget) < 0.12
      ) {
        camera.position.copy(desiredPos);
        controls.target.copy(desiredTarget);
        controls.update();
        onPresetSettled();
      }
      return;
    }

    const keys = keysRef.current;
    if (keys.size === 0) return;

    const panSpeed = 24 * dt;

    camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() > 0.0001) forward.normalize();
    right.set(-forward.z, 0, forward.x);

    const moveX =
      (keys.has('d') || keys.has('arrowright') ? 1 : 0) -
      (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    const moveZ =
      (keys.has('w') || keys.has('arrowup') ? 1 : 0) -
      (keys.has('s') || keys.has('arrowdown') ? 1 : 0);

    if (moveX !== 0 || moveZ !== 0) {
      offset
        .set(0, 0, 0)
        .addScaledVector(right, moveX * panSpeed)
        .addScaledVector(forward, moveZ * panSpeed);
      camera.position.add(offset);
      controls.target.add(offset);
    }

    const rot = (keys.has('e') ? 1 : 0) - (keys.has('q') ? 1 : 0);
    if (rot !== 0) {
      const angle = rot * 1.4 * dt;
      offset.copy(camera.position).sub(controls.target);
      offset.applyAxisAngle(THREE.Object3D.DEFAULT_UP, angle);
      camera.position.copy(controls.target).add(offset);
    }

    const zoom =
      (keys.has('-') || keys.has('_') ? 1 : 0) - (keys.has('=') || keys.has('+') ? 1 : 0);
    if (zoom !== 0) {
      offset.copy(camera.position).sub(controls.target);
      const nextLen = THREE.MathUtils.clamp(offset.length() * (1 + zoom * 1.2 * dt), 12, 105);
      offset.setLength(nextLen);
      camera.position.copy(controls.target).add(offset);
    }

    controls.update();
  });

  return (
    <MapControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minPolarAngle={0.5}
      maxPolarAngle={1.2}
      minDistance={12}
      maxDistance={105}
      onStart={() => {
        if (presetTarget) onPresetSettled();
      }}
    />
  );
}

// ─── District Plots & Shops ──────────────────────────────────────────────────

function DistrictPlot({ district }: { district: ParkDistrict }) {
  return (
    <group position={[district.x, 0.08, district.z]}>
      <mesh receiveShadow>
        <boxGeometry args={[district.w, 0.16, district.d]} />
        <meshStandardMaterial color={district.color} roughness={0.85} flatShading />
      </mesh>
      <mesh position={[0, 0.09, 0]} receiveShadow>
        <boxGeometry args={[district.w - 0.5, 0.04, district.d - 0.5]} />
        <meshStandardMaterial color="#f5f0e6" roughness={0.9} flatShading />
      </mesh>
    </group>
  );
}

function ShopStall({
  shop,
  districtColor,
  hovered,
  onHover,
  onSelect,
}: {
  shop: ParkShop;
  districtColor: string;
  hovered: boolean;
  onHover: (id: string | null) => void;
  onSelect: () => void;
}) {
  const scale = 0.78 + shop.tier * 0.22;
  const bodyColor = shop.dusty ? '#94a3b8' : '#fff7ed';
  const awningColor = shop.dusty ? '#64748b' : districtColor;
  const emissive = hovered ? '#fbbf24' : '#000000';
  const emissiveIntensity = hovered ? 0.32 : 0;

  return (
    <group
      position={[shop.x, 0.18, shop.z]}
      scale={[scale, scale, scale]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(shop.id);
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
      {/* Stall body */}
      <mesh position={[0, 0.65, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.6, 1.3, 1.4]} />
        <meshStandardMaterial
          color={bodyColor}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          roughness={0.8}
          flatShading
        />
      </mesh>
      {/* Striped awning */}
      <mesh position={[0, 1.15, 0.85]} rotation={[0.35, 0, 0]} castShadow>
        <boxGeometry args={[1.7, 0.12, 0.6]} />
        <meshStandardMaterial
          color={awningColor}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          roughness={0.7}
          flatShading
        />
      </mesh>
      {/* Pitched roof */}
      <mesh position={[0, 1.65, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[1.3, 0.75, 4]} />
        <meshStandardMaterial
          color={awningColor}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          roughness={0.75}
          flatShading
        />
      </mesh>
      {/* Dusty indicator specks */}
      {shop.dusty && (
        <group position={[0, 2.15, 0]}>
          <mesh position={[-0.3, 0, 0.2]}>
            <dodecahedronGeometry args={[0.12, 0]} />
            <meshStandardMaterial color="#cbd5e1" flatShading />
          </mesh>
          <mesh position={[0.35, 0.15, -0.15]}>
            <dodecahedronGeometry args={[0.1, 0]} />
            <meshStandardMaterial color="#94a3b8" flatShading />
          </mesh>
        </group>
      )}
      {hovered && (
        <Html className="mp-world-tag" position={[0, 2.55, 0]} center>
          <div className="mp-hover-tag">
            {shop.name}
            {shop.dusty ? ' (Dusty)' : ''}
          </div>
        </Html>
      )}
    </group>
  );
}

// ─── Rollercoasters ──────────────────────────────────────────────────────────

function CoasterRide({
  coaster,
  hovered,
  beaconIntensity = 0.75,
  onHover,
  onSelect,
}: {
  coaster: ParkCoaster;
  hovered: boolean;
  beaconIntensity?: number;
  onHover: (id: string | null) => void;
  onSelect: () => void;
}) {
  const carsRef = useRef<THREE.InstancedMesh>(null);
  const carColor = useMemo(() => new THREE.Color(), []);
  const supportsRef = useRef<THREE.InstancedMesh>(null);
  const progressRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const posVec = useMemo(() => new THREE.Vector3(), []);
  const lookVec = useMemo(() => new THREE.Vector3(), []);

  const { curve, tubeGeometry, supportPoints } = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const segments = 16;
    const hillPhase = (coaster.seed % 360) * (Math.PI / 180);

    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      let px: number;
      let py: number;
      let pz: number;

      if (coaster.style === 'figure8') {
        const r = coaster.radius * 1.05;
        px = Math.sin(a) * r;
        pz = Math.sin(a) * Math.cos(a) * r * 1.35;
        py = 2.4 + Math.cos(a) * 1.45 + Math.abs(Math.sin(a * 2 + hillPhase)) * 0.7;
      } else if (coaster.style === 'spiral') {
        const r = coaster.radius * (0.72 + 0.34 * Math.sin(a + hillPhase));
        px = Math.cos(a) * r;
        pz = Math.sin(a) * r;
        py = 1.35 + (0.5 + 0.5 * Math.sin(a * 2 + hillPhase)) * 3.85;
      } else {
        // camelback
        const r = coaster.radius * (1 + 0.12 * Math.cos(a * 2 + hillPhase));
        px = Math.cos(a) * r;
        pz = Math.sin(a) * r;
        py = 1.4 + (0.5 + 0.5 * Math.sin(a * 3 + hillPhase)) * 3.6;
      }

      pts.push(new THREE.Vector3(px, py, pz));
    }

    const c = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
    const tube = new THREE.TubeGeometry(c, 72, 0.16, 6, true);
    const supports: THREE.Vector3[] = [];
    for (let i = 0; i < 8; i++) {
      supports.push(c.getPointAt(i / 8));
    }
    return { curve: c, tubeGeometry: tube, supportPoints: supports };
  }, [coaster.radius, coaster.seed, coaster.style]);

  useEffect(() => {
    return () => {
      tubeGeometry.dispose();
    };
  }, [tubeGeometry]);

  useEffect(() => {
    const mesh = supportsRef.current;
    if (!mesh) return;
    supportPoints.forEach((pt, idx) => {
      dummy.position.set(pt.x, pt.y / 2, pt.z);
      dummy.scale.set(1, pt.y, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [dummy, supportPoints]);

  useEffect(() => {
    const mesh = carsRef.current;
    if (!mesh) return;
    for (let i = 0; i < coaster.cars; i++) {
      carColor.set(i === 0 ? coaster.color : '#fbbf24');
      mesh.setColorAt(i, carColor);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [carColor, coaster.cars, coaster.color]);

  useFrame((_, delta) => {
    if (coaster.active) {
      progressRef.current = (progressRef.current + delta * coaster.speed * 0.28) % 1;
    }
    const mesh = carsRef.current;
    if (!mesh || coaster.cars <= 0) return;
    for (let i = 0; i < coaster.cars; i++) {
      const t = (progressRef.current - i * 0.032 + 1) % 1;
      const ahead = (t + 0.01) % 1;
      curve.getPointAt(t, posVec);
      curve.getPointAt(ahead, lookVec);
      dummy.position.set(posVec.x, posVec.y + 0.24, posVec.z);
      dummy.scale.set(0.52, 0.36, 0.85);
      dummy.lookAt(lookVec.x, lookVec.y + 0.24, lookVec.z);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  const lightColor = coaster.active ? '#22c55e' : '#ef4444';
  const trackColor = hovered ? '#fde047' : coaster.active ? coaster.color : '#64748b';

  return (
    <group
      position={[coaster.x, 0, coaster.z]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(`coaster:${coaster.project}`);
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
      <mesh geometry={tubeGeometry} castShadow>
        <meshStandardMaterial
          color={trackColor}
          emissive={hovered ? '#f59e0b' : '#000000'}
          emissiveIntensity={hovered ? 0.35 : 0}
          roughness={0.5}
          flatShading
        />
      </mesh>
      <instancedMesh ref={supportsRef} args={[undefined, undefined, supportPoints.length]}>
        <cylinderGeometry args={[0.1, 0.14, 1, 5]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.85} flatShading />
      </instancedMesh>
      {/* Status beacon */}
      <mesh position={[0, 1.3, 0]}>
        <sphereGeometry args={[0.35, 8, 8]} />
        <meshStandardMaterial
          color={lightColor}
          emissive={lightColor}
          emissiveIntensity={beaconIntensity}
          flatShading
        />
      </mesh>
      {/* Cars */}
      {coaster.cars > 0 && (
        <instancedMesh
          key={`coaster-cars-${coaster.cars}`}
          ref={carsRef}
          args={[undefined, undefined, coaster.cars]}
          castShadow
          frustumCulled={false}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial roughness={0.55} flatShading />
        </instancedMesh>
      )}
      {hovered && (
        <Html className="mp-world-tag" position={[0, 5.4, 0]} center>
          <div className="mp-hover-tag">
            {coaster.project} ({coaster.active ? `${coaster.sessions7d} runs` : 'Parked'})
          </div>
        </Html>
      )}
    </group>
  );
}

// ─── Power Plant ─────────────────────────────────────────────────────────────

function PowerPlant({
  load,
  brownout,
  hovered,
  onHover,
  onSelect,
}: {
  load: number;
  brownout: boolean;
  hovered: boolean;
  onHover: (id: string | null) => void;
  onSelect: () => void;
}) {
  const puffsRef = useRef<(THREE.Mesh | null)[]>([]);
  const smokeSpeed = Math.min(2.4, 0.4 + (load / 100) * 1.1);

  useFrame((state) => {
    const t = state.clock.elapsedTime * smokeSpeed;
    for (let i = 0; i < 4; i++) {
      const puff = puffsRef.current[i];
      if (!puff) continue;
      const phase = (t + i * 0.25) % 1;
      puff.position.set(1.1 + Math.sin(phase * 4) * 0.25, 4.4 + phase * 3.2, 0);
      const s = 0.35 + phase * (brownout ? 0.9 : 0.55);
      puff.scale.setScalar(s);
    }
  });

  const emissive = hovered ? '#fbbf24' : brownout ? '#ef4444' : '#000000';
  const emissiveIntensity = hovered ? 0.35 : brownout ? 0.22 : 0;

  return (
    <group
      position={POWER_PLANT_POS}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover('power-plant');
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
      <mesh position={[-0.4, 1.2, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.2, 2.4, 2.4]} />
        <meshStandardMaterial
          color="#475569"
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          roughness={0.8}
          flatShading
        />
      </mesh>
      <mesh position={[1.1, 2.2, 0]} castShadow>
        <cylinderGeometry args={[0.45, 0.65, 4.2, 7]} />
        <meshStandardMaterial
          color="#334155"
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          roughness={0.75}
          flatShading
        />
      </mesh>
      {Array.from({ length: 4 }, (_, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            puffsRef.current[idx] = el;
          }}
        >
          <dodecahedronGeometry args={[0.5, 0]} />
          <meshStandardMaterial
            color={brownout ? '#475569' : '#e2e8f0'}
            transparent
            opacity={0.75}
            flatShading
          />
        </mesh>
      ))}
      {hovered && (
        <Html className="mp-world-tag" position={[0, 5.2, 0]} center>
          <div className="mp-hover-tag">Power Plant ({load.toFixed(0)}%)</div>
        </Html>
      )}
    </group>
  );
}

// ─── Main Page Component ─────────────────────────────────────────────────────

export default function MeowPark({ sessions }: { sessions: Session[] }) {
  const [roster, setRoster] = useState<Roster | null>(null);
  const [selected, setSelected] = useState<SelectedEntity | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [buildMode, setBuildMode] = useState(false);
  const [buildKind, setBuildKind] = useState<PropKind>('shop');
  const [showLabels, setShowLabels] = useState(false);
  const [showPerf, setShowPerf] = useState(false);
  const [perfStats, setPerfStats] = useState<ParkPerfStats | null>(null);
  const [planned, setPlanned] = useState<PlacedProp[]>(() => loadPlannedItems());
  const [visible, setVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible',
  );
  const [webglReady] = useState(() => detectWebGL());

  const [activePresetId, setActivePresetId] = useState<CameraPresetId | null>('plaza');
  const [presetTarget, setPresetTarget] = useState<CameraPreset | null>(null);
  const [dayMode, setDayMode] = useState<DayMode>('noon');
  const [hour, setHour] = useState<number>(DAY_PRESET_HOURS.noon);
  const [dayOffset, setDayOffset] = useState<number>(0);
  const [scrubberPlaying, setScrubberPlaying] = useState<boolean>(false);
  const [nowAnchorMs] = useState<number>(() => Date.now());
  const [soundOn, setSoundOn] = useState<boolean>(false);

  const rideAnglesRef = useRef<Record<string, number>>({});
  const crowdStatsRef = useRef<CrowdStatsSink>({ crowdCount: 0, balloonCount: 0 });
  const textures = useMemo(() => createParkTextures(), []);
  const pathNetwork = useMemo(() => buildPathNetwork(), []);

  useEffect(() => {
    return () => {
      disposeParkTextures(textures);
    };
  }, [textures]);

  const audioRef = useRef<ParkAudio | null>(null);
  if (!audioRef.current) {
    audioRef.current = createParkAudio();
  }
  const soundSupported = audioRef.current.isSupported();

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      document.body.style.cursor = 'auto';
      audio?.dispose();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadRoster() {
      for (const url of ['/data/park-roster.json', '/data/demo-park-roster.json']) {
        try {
          const res = await fetch(url);
          if (!res.ok) continue;
          if (!res.headers.get('content-type')?.includes('json')) continue;
          const json: unknown = await res.json();
          const valid = validateRoster(json);
          if (valid && !cancelled) {
            setRoster(valid);
            return;
          }
        } catch {
          // fall through to demo roster
        }
      }
    }
    void loadRoster();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      const nextVisible = document.visibilityState === 'visible';
      setVisible(nextVisible);
      if (nextVisible) {
        audioRef.current?.resume();
      } else {
        audioRef.current?.suspend();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (dayMode !== 'auto' || !visible) return;
    const id = window.setInterval(() => {
      setHour((prev) => advanceHour(prev, 0.1, 120));
    }, 100);
    return () => window.clearInterval(id);
  }, [dayMode, visible]);

  useEffect(() => {
    if (!scrubberPlaying || !visible) return;
    const id = window.setInterval(() => {
      setDayOffset((prev) => {
        if (prev >= 0) {
          setScrubberPlaying(false);
          return 0;
        }
        const next = clampDayOffset(prev + 1);
        if (next >= 0) setScrubberPlaying(false);
        return next;
      });
    }, 600);
    return () => window.clearInterval(id);
  }, [scrubberPlaying, visible]);

  const handleSelectPreset = useCallback((id: CameraPresetId) => {
    const preset = getCameraPreset(id);
    if (!preset) return;
    setActivePresetId(preset.id);
    setPresetTarget(preset);
    audioRef.current?.playPreset();
  }, []);

  const handlePresetSettled = useCallback(() => {
    setPresetTarget(null);
  }, []);

  const handleSelectDayMode = useCallback((mode: DayMode) => {
    setDayMode(mode);
    if (mode !== 'auto') {
      setHour(DAY_PRESET_HOURS[mode]);
    }
  }, []);

  const handleToggleSound = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const next = audio.setEnabled(!audio.isEnabled());
    setSoundOn(next);
    if (next) audio.playSelect();
  }, []);

  const handleChangeDayOffset = useCallback((nextOffset: number) => {
    setScrubberPlaying(false);
    setDayOffset(clampDayOffset(nextOffset));
  }, []);

  const handleToggleScrubberPlay = useCallback(() => {
    setScrubberPlaying((playing) => {
      if (playing) return false;
      setDayOffset((prev) => (prev >= 0 ? -TIMELINE_DAYS : prev));
      return true;
    });
  }, []);

  const handleJumpLive = useCallback(() => {
    setScrubberPlaying(false);
    setDayOffset(0);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'Escape') {
        setSelected(null);
        setBuildMode(false);
      } else if (e.key.toLowerCase() === 'b' && !e.metaKey && !e.ctrlKey) {
        setBuildMode((prev) => !prev);
      } else if (e.key.toLowerCase() === 'l' && !e.metaKey && !e.ctrlKey) {
        setShowLabels((prev) => !prev);
      } else if (e.key.toLowerCase() === 'm' && !e.metaKey && !e.ctrlKey) {
        handleToggleSound();
      } else if (e.key.toLowerCase() === 'p' && !e.metaKey && !e.ctrlKey) {
        setShowPerf((prev) => !prev);
      } else if (e.key === ' ' && target?.tagName !== 'BUTTON') {
        e.preventDefault();
        handleToggleScrubberPlay();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const preset = getCameraPresetByHotkey(e.key);
        if (preset) handleSelectPreset(preset.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSelectPreset, handleToggleScrubberPlay, handleToggleSound]);

  const targetMs = useMemo(() => dayOffsetToMs(nowAnchorMs, dayOffset), [dayOffset, nowAnchorMs]);

  const snapshot = useMemo(
    () =>
      dayOffset === 0
        ? buildParkSnapshot({ sessions, roster })
        : buildParkSnapshot({ sessions, roster, now: targetMs }),
    [dayOffset, roster, sessions, targetMs],
  );

  const atmosphere = useMemo(
    () => computeAtmosphere(hour, snapshot.grid.brownout),
    [hour, snapshot.grid.brownout],
  );

  const flatRides = useMemo(
    () =>
      buildFlatRides({
        sessions,
        now: dayOffset === 0 ? nowAnchorMs : targetMs,
        districts: snapshot.districts,
        coasters: snapshot.coasters,
        enclosures: snapshot.zoo.enclosures,
        pathNetwork,
      }),
    [
      dayOffset,
      nowAnchorMs,
      pathNetwork,
      sessions,
      snapshot.coasters,
      snapshot.districts,
      snapshot.zoo.enclosures,
      targetMs,
    ],
  );

  const parkLayout = useMemo(
    () =>
      buildParkLayout({
        districts: snapshot.districts,
        coasters: snapshot.coasters,
        enclosures: snapshot.zoo.enclosures,
        flatRides,
        pathNetwork,
      }),
    [flatRides, pathNetwork, snapshot.coasters, snapshot.districts, snapshot.zoo.enclosures],
  );

  const crowdPlan = useMemo(() => {
    const freshShopRatio =
      snapshot.totals.shops > 0
        ? (snapshot.totals.shops - snapshot.totals.dustyShops) / snapshot.totals.shops
        : 1;
    return buildCrowdAgents({
      visitors: snapshot.visitors,
      flatRides,
      happyEnclosures: snapshot.zoo.happyEnclosures,
      freshShopRatio,
    });
  }, [
    flatRides,
    snapshot.totals.dustyShops,
    snapshot.totals.shops,
    snapshot.visitors,
    snapshot.zoo.happyEnclosures,
  ]);

  const parkRating = useMemo(
    () =>
      computeParkRating({
        activeCoasters: snapshot.totals.activeCoasters,
        totalCoasters: snapshot.totals.totalCoasters,
        totalShops: snapshot.totals.shops,
        dustyShops: snapshot.totals.dustyShops,
        happyEnclosures: snapshot.zoo.happyEnclosures,
        totalEnclosures: snapshot.zoo.enclosures.length,
        activeFlatRides: flatRides.filter((r) => r.active).length,
        placedProps: planned.length,
        brownout: snapshot.grid.brownout,
      }),
    [
      flatRides,
      planned.length,
      snapshot.grid.brownout,
      snapshot.totals.activeCoasters,
      snapshot.totals.dustyShops,
      snapshot.totals.shops,
      snapshot.totals.totalCoasters,
      snapshot.zoo.enclosures.length,
      snapshot.zoo.happyEnclosures,
    ],
  );

  const districtMap = useMemo(() => {
    const map = new Map<string, ParkDistrict>();
    for (const d of snapshot.districts) map.set(d.id, d);
    return map;
  }, [snapshot.districts]);

  const spentCoins = useMemo(() => planned.reduce((acc, item) => acc + item.cost, 0), [planned]);
  const availableCoins = Math.max(0, snapshot.totals.coins - spentCoins);

  const handleGroundClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      if (!buildMode) {
        setSelected(null);
        return;
      }
      e.stopPropagation();
      const spec = PROP_CATALOG.find((item) => item.kind === buildKind);
      if (!spec || availableCoins < spec.cost) return;

      const snapX = Math.round(e.point.x / 2) * 2;
      const snapZ = Math.round(e.point.z / 2) * 2;
      setPlanned((prev) => {
        const next: PlacedProp[] = [
          ...prev,
          {
            id: `prop-${Date.now()}-${prev.length}`,
            kind: spec.kind,
            x: snapX,
            z: snapZ,
            label: `${spec.label} #${prev.length + 1}`,
            cost: spec.cost,
          },
        ];
        savePlannedItems(next);
        return next;
      });
      audioRef.current?.playPlace();
    },
    [availableCoins, buildKind, buildMode],
  );

  const handleRemovePlanned = useCallback((id: string) => {
    setPlanned((prev) => {
      const next = prev.filter((item) => item.id !== id);
      savePlannedItems(next);
      return next;
    });
    audioRef.current?.playRefund();
  }, []);

  const handleSelectEntity = useCallback((entity: SelectedEntity) => {
    setSelected(entity);
    audioRef.current?.playSelect();
  }, []);

  const handleSelectEnclosure = useCallback(
    (catType: ZooEnclosure['catType']) => {
      const enc = snapshot.zoo.enclosures.find((e) => e.catType === catType);
      if (enc) handleSelectEntity({ kind: 'enclosure', data: enc });
    },
    [handleSelectEntity, snapshot.zoo.enclosures],
  );

  const handleSelectRide = useCallback(
    (rideId: string) => {
      const ride = flatRides.find((r) => r.id === rideId);
      if (ride) handleSelectEntity({ kind: 'ride', data: ride });
    },
    [flatRides, handleSelectEntity],
  );

  const handlePerfSample = useCallback((stats: ParkPerfStats) => {
    setPerfStats({ ...stats });
  }, []);

  const loadClass = snapshot.grid.brownout
    ? 'mp-grid-bar-fill--brownout'
    : snapshot.grid.load >= 80
      ? 'mp-grid-bar-fill--warn'
      : 'mp-grid-bar-fill--ok';

  if (!webglReady) {
    return (
      <div className="mp-root">
        <ParkSummaryFallback
          snapshot={snapshot}
          reason="WebGL is unavailable in this browser. Showing park summary."
        />
      </div>
    );
  }

  return (
    <div className="mp-root" style={{ background: atmosphere.skyColor }}>
      {/* Top-left HUD */}
      <div className="mp-hud-top-left">
        <span className="mp-title">Meow Park</span>
        <span
          className="mp-coins"
          title={`Earned: ${snapshot.totals.coins} · Spent: ${spentCoins} (Active coasters × 10 + fresh shops × 5 + happy enclosures × 8)`}
        >
          ● {availableCoins} coins
        </span>
        <span
          className="mp-rating-chip"
          title="Park Rating (0-999): coasters, fresh shops, happy zoo, active flat rides, scenery"
        >
          ★ {parkRating}
        </span>
      </div>

      {/* Perf pill (toggle with P) */}
      {showPerf && perfStats && (
        <div className="mp-perf-pill">
          <span>{perfStats.fps} fps</span>
          <span>{perfStats.drawCalls} calls</span>
          <span>{(perfStats.triangles / 1000).toFixed(1)}k tris</span>
          <span>{perfStats.crowdCount} guests</span>
        </div>
      )}

      {/* Top-right Grid Load HUD */}
      <div className="mp-hud-top-right">
        <div className="mp-grid-row">
          <span>Grid Load</span>
          <strong>
            ${snapshot.grid.spend7d.toFixed(2)} / ${snapshot.grid.budget.toFixed(0)} (
            {snapshot.grid.load.toFixed(0)}%)
          </strong>
        </div>
        <div className="mp-grid-bar-track">
          <div
            className={`mp-grid-bar-fill ${loadClass}`}
            style={{ width: `${Math.min(100, snapshot.grid.load)}%` }}
          />
        </div>
        {snapshot.grid.brownout && (
          <div className="mp-brownout-badge">Brownout: weekly budget exceeded</div>
        )}
      </div>

      {/* Inspector Card */}
      {selected && (
        <div className="mp-inspector">
          <div className="mp-inspector-head">
            <div>
              <div className="mp-inspector-kind">{selected.kind}</div>
              <h3 className="mp-inspector-title">
                {selected.kind === 'shop'
                  ? selected.data.name
                  : selected.kind === 'coaster'
                    ? selected.data.project
                    : selected.kind === 'ride'
                      ? selected.data.label
                      : selected.kind === 'enclosure'
                        ? selected.data.label
                        : 'Token Power Plant'}
              </h3>
            </div>
            <button className="mp-btn" type="button" onClick={() => setSelected(null)}>
              ×
            </button>
          </div>
          {selected.kind === 'shop' && (
            <dl className="mp-inspector-dl">
              <dt>District</dt>
              <dd>{selected.districtName}</dd>
              <dt>Tier</dt>
              <dd>Tier {selected.data.tier}</dd>
              <dt>Last Touched</dt>
              <dd>{selected.data.lastTouched}</dd>
              <dt>Status</dt>
              <dd>{selected.data.dusty ? 'Dusty (>14d)' : 'Fresh'}</dd>
            </dl>
          )}
          {selected.kind === 'coaster' && (
            <dl className="mp-inspector-dl">
              <dt>Status</dt>
              <dd>{selected.data.active ? 'Running' : 'Parked'}</dd>
              <dt>Style</dt>
              <dd>{selected.data.style}</dd>
              <dt>Sessions (7d)</dt>
              <dd>{selected.data.sessions7d}</dd>
              <dt>Tokens (7d)</dt>
              <dd>{selected.data.tokens7d.toLocaleString()}</dd>
              <dt>Cost (7d)</dt>
              <dd>${selected.data.cost7d.toFixed(2)}</dd>
              <dt>Cars</dt>
              <dd>{selected.data.cars}</dd>
            </dl>
          )}
          {selected.kind === 'ride' && (
            <dl className="mp-inspector-dl mp-inspector-ride">
              <dt>Source Tool</dt>
              <dd>{selected.data.source}</dd>
              <dt>Sessions (7d)</dt>
              <dd>{selected.data.sessions7d}</dd>
              <dt>Tokens (7d)</dt>
              <dd>{selected.data.tokens7d.toLocaleString()}</dd>
              <dt>Queue</dt>
              <dd>{selected.data.queueCount}</dd>
              <dt>Status</dt>
              <dd
                className={
                  selected.data.active ? 'mp-inspector-status--active' : 'mp-inspector-status--idle'
                }
              >
                {selected.data.active ? 'Running' : 'Idle'}
              </dd>
            </dl>
          )}
          {selected.kind === 'enclosure' && (
            <dl className="mp-inspector-dl">
              <dt>Breed</dt>
              <dd>{selected.data.species}</dd>
              <dt>Happiness</dt>
              <dd>{selected.data.happiness}%</dd>
              <dt>Feeding</dt>
              <dd>{Math.round(selected.data.feeding * 100)}%</dd>
              <dt>Adults / Cubs</dt>
              <dd>
                {selected.data.adults} / {selected.data.cubs}
              </dd>
              <dt>7d Tokens</dt>
              <dd>{selected.data.tokens7d.toLocaleString()}</dd>
            </dl>
          )}
          {selected.kind === 'power' && (
            <dl className="mp-inspector-dl">
              <dt>7d Spend</dt>
              <dd>${snapshot.grid.spend7d.toFixed(2)}</dd>
              <dt>Weekly Budget</dt>
              <dd>${snapshot.grid.budget.toFixed(2)}</dd>
              <dt>Grid Load</dt>
              <dd>{snapshot.grid.load.toFixed(1)}%</dd>
              <dt>State</dt>
              <dd>{snapshot.grid.brownout ? 'Brownout' : 'Nominal'}</dd>
            </dl>
          )}
        </div>
      )}

      {/* Bottom HUD */}
      <div className="mp-hud-bottom">
        <ParkControlsBar
          activePresetId={activePresetId}
          onSelectPreset={handleSelectPreset}
          dayMode={dayMode}
          onSelectDayMode={handleSelectDayMode}
          soundOn={soundOn}
          soundSupported={soundSupported}
          onToggleSound={handleToggleSound}
          dayOffset={dayOffset}
          targetMs={targetMs}
          scrubberPlaying={scrubberPlaying}
          onChangeDayOffset={handleChangeDayOffset}
          onToggleScrubberPlay={handleToggleScrubberPlay}
          onJumpLive={handleJumpLive}
        />

        <div className={`mp-hud-bottom-row ${buildMode ? 'mp-hud-bottom-row--building' : ''}`}>
          <div className="mp-toolbar">
            <button
              type="button"
              className={`mp-btn ${buildMode ? 'mp-btn--active' : ''}`}
              onClick={() => setBuildMode((v) => !v)}
            >
              {buildMode ? 'Build: ON (B)' : 'Build (B)'}
            </button>
            <button
              type="button"
              className={`mp-btn ${showLabels ? 'mp-btn--active' : ''}`}
              onClick={() => setShowLabels((v) => !v)}
            >
              {showLabels ? 'Labels: ON (L)' : 'Labels (L)'}
            </button>
            {buildMode &&
              PROP_CATALOG.map((item) => {
                const disabled = availableCoins < item.cost;
                return (
                  <button
                    key={item.kind}
                    type="button"
                    disabled={disabled}
                    className={`mp-btn ${buildKind === item.kind ? 'mp-btn--active' : ''}`}
                    onClick={() => setBuildKind(item.kind)}
                  >
                    {item.label} ({item.cost})
                  </button>
                );
              })}
          </div>
          <div className="mp-hints">
            WASD pan · Q/E rotate · 1-4 views · B build · L labels · M sound · P perf · Right-click
            refund
          </div>
        </div>
      </div>

      {/* 3D Canvas */}
      <ParkCanvasBoundary
        fallback={
          <ParkSummaryFallback
            snapshot={snapshot}
            reason="3D view hit an error. Showing park summary."
          />
        }
      >
        <Canvas
          shadows
          frameloop={visible ? 'always' : 'never'}
          camera={{ position: [37, 33, 37], fov: 40, near: 0.5, far: 240 }}
        >
          <color attach="background" args={[atmosphere.skyColor]} />
          <LightingRig atmosphere={atmosphere} />

          <ParkCameraRig presetTarget={presetTarget} onPresetSettled={handlePresetSettled} />

          {/* Textured terrain, cobble paths, kerbs, trees, hedges, flowerbeds, lamps, benches, bins, kiosks */}
          <ParkSceneryInstanced
            layout={parkLayout}
            network={pathNetwork}
            lampEmissive={atmosphere.lampEmissive}
            textures={textures}
            onGroundClick={handleGroundClick}
          />

          {/* Central Plaza */}
          <mesh position={[0, 0.05, 0]} receiveShadow>
            <cylinderGeometry args={[4.4, 4.6, 0.1, 12]} />
            <meshStandardMaterial color="#e8dcc8" roughness={0.9} flatShading />
          </mesh>
          <mesh position={[0, 0.65, 0]} castShadow>
            <coneGeometry args={[0.9, 1.3, 6]} />
            <meshStandardMaterial
              color="#fbbf24"
              emissive="#fbbf24"
              emissiveIntensity={atmosphere.nightFactor * 0.65}
              roughness={0.6}
              flatShading
            />
          </mesh>

          {/* Build Mode Grid */}
          {buildMode && (
            <gridHelper args={[80, 40, '#0284c7', '#38bdf8']} position={[0, 0.12, 0]} />
          )}

          {/* Districts */}
          {snapshot.districts.map((district) => (
            <DistrictPlot key={district.id} district={district} />
          ))}

          {/* Shops */}
          {snapshot.shops.map((shop) => {
            const dist = districtMap.get(shop.districtId);
            return (
              <ShopStall
                key={shop.id}
                shop={shop}
                districtColor={dist?.color ?? '#38bdf8'}
                hovered={hoveredId === shop.id}
                onHover={setHoveredId}
                onSelect={() =>
                  handleSelectEntity({
                    kind: 'shop',
                    data: shop,
                    districtName: dist?.name ?? shop.districtId,
                  })
                }
              />
            );
          })}

          {/* Flat rides */}
          <FlatRidesLayer
            rides={flatRides}
            hoveredId={hoveredId}
            lampEmissive={atmosphere.lampEmissive}
            textures={textures}
            statsRef={rideAnglesRef}
            onHover={setHoveredId}
            onSelectRide={handleSelectRide}
          />

          {/* Rollercoasters */}
          {snapshot.coasters.map((coaster) => (
            <CoasterRide
              key={coaster.project}
              coaster={coaster}
              hovered={hoveredId === `coaster:${coaster.project}`}
              onHover={setHoveredId}
              beaconIntensity={atmosphere.lampEmissive}
              onSelect={() => handleSelectEntity({ kind: 'coaster', data: coaster })}
            />
          ))}

          {/* Power Plant */}
          <PowerPlant
            load={snapshot.grid.load}
            brownout={snapshot.grid.brownout}
            hovered={hoveredId === 'power-plant'}
            onHover={setHoveredId}
            onSelect={() => handleSelectEntity({ kind: 'power' })}
          />

          {/* Meow Zoo Quarter */}
          <ZooLayer
            zoo={snapshot.zoo}
            onSelectEnclosure={handleSelectEnclosure}
            onHover={setHoveredId}
            hoveredId={hoveredId}
            showLabels={showLabels}
          />

          {/* Cobblestone paths, totems, path visitors and placed props */}
          <ParkScenery
            districts={snapshot.districts}
            visitors={snapshot.visitors}
            placed={planned}
            onRemove={handleRemovePlanned}
            showLabels={showLabels}
            legacyLayers={false}
          />

          {/* Instanced crowd and balloons */}
          <CrowdLayer plan={crowdPlan} network={pathNetwork} statsRef={crowdStatsRef} />

          {/* QA and perf stats bridge */}
          <ParkStatsBridge
            rideAnglesRef={rideAnglesRef}
            crowdStatsRef={crowdStatsRef}
            sceneryInstances={parkLayout.totalInstances}
            onSample={showPerf ? handlePerfSample : undefined}
          />
        </Canvas>
      </ParkCanvasBoundary>
    </div>
  );
}
