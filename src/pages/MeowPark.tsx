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
import './park/park.css';

const SAVE_KEY = 'meow-park-save-v1';
const POWER_PLANT_POS: readonly [number, number, number] = [0, 0, -18];

const SOURCE_COLORS: Readonly<Record<Session['source'], string>> = {
  claude: '#f97316',
  codex: '#22c55e',
  cursor: '#38bdf8',
  aider: '#a855f7',
  antigravity: '#ec4899',
  hermes: '#eab308',
};

type PlannedKind = 'shop' | 'coaster';

interface PlannedItem {
  id: string;
  kind: PlannedKind;
  x: number;
  z: number;
  label: string;
}

interface ParkSave {
  version: 1;
  placed: PlannedItem[];
}

type SelectedEntity =
  | { kind: 'shop'; data: ParkShop; districtName: string }
  | { kind: 'coaster'; data: ParkCoaster }
  | { kind: 'power' };

function loadPlannedItems(): PlannedItem[] {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return [];
    const candidate = parsed as Partial<ParkSave>;
    if (candidate.version !== 1 || !Array.isArray(candidate.placed)) return [];
    return candidate.placed.filter(
      (item): item is PlannedItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        (item.kind === 'shop' || item.kind === 'coaster') &&
        typeof item.x === 'number' &&
        Number.isFinite(item.x) &&
        typeof item.z === 'number' &&
        Number.isFinite(item.z) &&
        typeof item.label === 'string',
    );
  } catch {
    return [];
  }
}

function savePlannedItems(placed: PlannedItem[]): void {
  try {
    const payload: ParkSave = { version: 1, placed };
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

function ParkCameraRig() {
  const controlsRef = useRef<ComponentRef<typeof MapControls>>(null);
  const { camera } = useThree();
  const keysRef = useRef<Set<string>>(new Set());
  const forward = useMemo(() => new THREE.Vector3(), []);
  const right = useMemo(() => new THREE.Vector3(), []);
  const offset = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      keysRef.current.add(e.key.toLowerCase());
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
  }, []);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const keys = keysRef.current;
    if (keys.size === 0) return;

    const dt = Math.min(delta, 0.05);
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
      const nextLen = THREE.MathUtils.clamp(offset.length() * (1 + zoom * 1.2 * dt), 12, 85);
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
      maxDistance={85}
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
        <Html position={[0, 2.55, 0]} center>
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
  onHover,
  onSelect,
}: {
  coaster: ParkCoaster;
  hovered: boolean;
  onHover: (id: string | null) => void;
  onSelect: () => void;
}) {
  const carRefs = useRef<(THREE.Mesh | null)[]>([]);
  const supportsRef = useRef<THREE.InstancedMesh>(null);
  const progressRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const posVec = useMemo(() => new THREE.Vector3(), []);
  const lookVec = useMemo(() => new THREE.Vector3(), []);

  const { curve, tubeGeometry, supportPoints } = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const segments = 12;
    const hillPhase = (coaster.seed % 360) * (Math.PI / 180);
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const r = coaster.radius * (1 + 0.14 * Math.sin(a * 2 + hillPhase));
      const y = 1.6 + Math.abs(Math.sin(a * 2 + hillPhase)) * 3.2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const c = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
    const tube = new THREE.TubeGeometry(c, 64, 0.16, 6, true);
    const supports: THREE.Vector3[] = [];
    for (let i = 0; i < 8; i++) {
      supports.push(c.getPointAt(i / 8));
    }
    return { curve: c, tubeGeometry: tube, supportPoints: supports };
  }, [coaster.radius, coaster.seed]);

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

  useFrame((_, delta) => {
    if (coaster.active) {
      progressRef.current = (progressRef.current + delta * coaster.speed * 0.28) % 1;
    }
    for (let i = 0; i < coaster.cars; i++) {
      const mesh = carRefs.current[i];
      if (!mesh) continue;
      const t = (progressRef.current - i * 0.032 + 1) % 1;
      const ahead = (t + 0.01) % 1;
      curve.getPointAt(t, posVec);
      curve.getPointAt(ahead, lookVec);
      mesh.position.copy(posVec);
      mesh.position.y += 0.24;
      mesh.lookAt(lookVec.x, lookVec.y + 0.24, lookVec.z);
    }
  });

  const lightColor = coaster.active ? '#22c55e' : '#ef4444';
  const trackColor = hovered ? '#fde047' : coaster.active ? '#38bdf8' : '#64748b';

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
          emissiveIntensity={0.75}
          flatShading
        />
      </mesh>
      {/* Cars */}
      {Array.from({ length: coaster.cars }, (_, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            carRefs.current[idx] = el;
          }}
          castShadow
        >
          <boxGeometry args={[0.52, 0.36, 0.85]} />
          <meshStandardMaterial
            color={idx === 0 ? '#f97316' : '#fbbf24'}
            roughness={0.55}
            flatShading
          />
        </mesh>
      ))}
      {hovered && (
        <Html position={[0, 5.4, 0]} center>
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
        <Html position={[0, 5.2, 0]} center>
          <div className="mp-hover-tag">Power Plant ({load.toFixed(0)}%)</div>
        </Html>
      )}
    </group>
  );
}

// ─── Visitors (InstancedMesh) ────────────────────────────────────────────────

function ParkVisitors({ visitors }: { visitors: ParkSnapshot['visitors'] }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);

  const agents = useMemo(() => {
    const list: Array<{ color: string; radius: number; speed: number; phase: number }> = [];
    let idx = 0;
    for (const group of visitors) {
      const hex = SOURCE_COLORS[group.source] ?? '#f97316';
      for (let i = 0; i < group.count; i++) {
        list.push({
          color: hex,
          radius: 3.2 + (idx % 5) * 2.1,
          speed: 0.25 + (idx % 4) * 0.08,
          phase: (idx * 1.6180339) % (Math.PI * 2),
        });
        idx += 1;
      }
    }
    return list;
  }, [visitors]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    agents.forEach((agent, idx) => {
      colorObj.set(agent.color);
      mesh.setColorAt(idx, colorObj);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [agents, colorObj]);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < agents.length; i++) {
      const agent = agents[i];
      if (!agent) continue;
      const a = agent.phase + t * agent.speed;
      const x = Math.cos(a) * agent.radius;
      const z = Math.sin(a) * agent.radius;
      const bob = Math.abs(Math.sin(t * 5 + i)) * 0.12;
      dummy.position.set(x, 0.45 + bob, z);
      dummy.rotation.set(0, -a, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (agents.length === 0) return null;

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, agents.length]} castShadow>
      <capsuleGeometry args={[0.2, 0.35, 4, 6]} />
      <meshStandardMaterial roughness={0.65} flatShading />
    </instancedMesh>
  );
}

// ─── Planned Placeholder Objects ─────────────────────────────────────────────

function PlannedObject({ item, onRemove }: { item: PlannedItem; onRemove: (id: string) => void }) {
  const [hovered, setHovered] = useState(false);

  return (
    <group
      position={[item.x, 0.1, item.z]}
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
      {item.kind === 'shop' ? (
        <mesh position={[0, 0.75, 0]}>
          <boxGeometry args={[1.6, 1.5, 1.4]} />
          <meshStandardMaterial color="#38bdf8" transparent opacity={0.48} flatShading />
        </mesh>
      ) : (
        <mesh position={[0, 1.4, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[2.2, 0.18, 6, 18]} />
          <meshStandardMaterial color="#a855f7" transparent opacity={0.48} flatShading />
        </mesh>
      )}
      {hovered && (
        <Html position={[0, 2.4, 0]} center>
          <div className="mp-hover-tag">{item.label} (Planned · Right-click to remove)</div>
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
  const [buildKind, setBuildKind] = useState<PlannedKind>('shop');
  const [planned, setPlanned] = useState<PlannedItem[]>(() => loadPlannedItems());
  const [visible, setVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible',
  );
  const [webglReady] = useState(() => detectWebGL());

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
    const onVisibility = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const snapshot = useMemo(() => buildParkSnapshot({ sessions, roster }), [sessions, roster]);

  const districtMap = useMemo(() => {
    const map = new Map<string, ParkDistrict>();
    for (const d of snapshot.districts) map.set(d.id, d);
    return map;
  }, [snapshot.districts]);

  const handleGroundClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      if (!buildMode) {
        setSelected(null);
        return;
      }
      e.stopPropagation();
      const snapX = Math.round(e.point.x / 2) * 2;
      const snapZ = Math.round(e.point.z / 2) * 2;
      setPlanned((prev) => {
        const next: PlannedItem[] = [
          ...prev,
          {
            id: `plan-${Date.now()}-${prev.length}`,
            kind: buildKind,
            x: snapX,
            z: snapZ,
            label:
              buildKind === 'shop'
                ? `Planned Shop #${prev.length + 1}`
                : `Planned Coaster #${prev.length + 1}`,
          },
        ];
        savePlannedItems(next);
        return next;
      });
    },
    [buildKind, buildMode],
  );

  const handleRemovePlanned = useCallback((id: string) => {
    setPlanned((prev) => {
      const next = prev.filter((item) => item.id !== id);
      savePlannedItems(next);
      return next;
    });
  }, []);

  const skyColor = snapshot.grid.brownout ? '#9aa8b8' : '#bfe6ff';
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
    <div className="mp-root">
      {/* Top-left HUD */}
      <div className="mp-hud-top-left">
        <span className="mp-title">Meow Park</span>
        <span className="mp-coins" title="Active coasters × 10 + fresh shops × 5">
          ● {snapshot.totals.coins} coins
        </span>
      </div>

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
          <div className="mp-brownout-badge">Brownout — weekly budget exceeded</div>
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
        <div className="mp-toolbar">
          <button
            type="button"
            className={`mp-btn ${buildMode ? 'mp-btn--active' : ''}`}
            onClick={() => setBuildMode((v) => !v)}
          >
            {buildMode ? 'Build Mode: ON (B)' : 'Build Mode (B)'}
          </button>
          {buildMode && (
            <>
              <button
                type="button"
                className={`mp-btn ${buildKind === 'shop' ? 'mp-btn--active' : ''}`}
                onClick={() => setBuildKind('shop')}
              >
                Shop
              </button>
              <button
                type="button"
                className={`mp-btn ${buildKind === 'coaster' ? 'mp-btn--active' : ''}`}
                onClick={() => setBuildKind('coaster')}
              >
                Coaster
              </button>
            </>
          )}
        </div>
        <div className="mp-hints">
          WASD/Arrows pan · Q/E rotate · +/- zoom · B build · Esc close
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
          camera={{ position: [28, 24, 28], fov: 42, near: 0.5, far: 240 }}
        >
          <color attach="background" args={[skyColor]} />
          <fog attach="fog" args={[skyColor, 55, 155]} />

          <ambientLight intensity={snapshot.grid.brownout ? 0.42 : 0.7} />
          <directionalLight
            position={[24, 36, 18]}
            intensity={snapshot.grid.brownout ? 0.75 : 1.15}
            castShadow
            shadow-mapSize={[1024, 1024]}
            shadow-camera-left={-40}
            shadow-camera-right={40}
            shadow-camera-top={40}
            shadow-camera-bottom={-40}
          />

          <ParkCameraRig />

          {/* Ground */}
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0, 0]}
            receiveShadow
            onClick={handleGroundClick}
          >
            <planeGeometry args={[120, 120]} />
            <meshStandardMaterial color="#7ec850" roughness={0.95} flatShading />
          </mesh>

          {/* Central Plaza */}
          <mesh position={[0, 0.05, 0]} receiveShadow>
            <cylinderGeometry args={[4.4, 4.6, 0.1, 12]} />
            <meshStandardMaterial color="#e8dcc8" roughness={0.9} flatShading />
          </mesh>
          <mesh position={[0, 0.65, 0]} castShadow>
            <coneGeometry args={[0.9, 1.3, 6]} />
            <meshStandardMaterial color="#fbbf24" roughness={0.6} flatShading />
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
                  setSelected({
                    kind: 'shop',
                    data: shop,
                    districtName: dist?.name ?? shop.districtId,
                  })
                }
              />
            );
          })}

          {/* Rollercoasters */}
          {snapshot.coasters.map((coaster) => (
            <CoasterRide
              key={coaster.project}
              coaster={coaster}
              hovered={hoveredId === `coaster:${coaster.project}`}
              onHover={setHoveredId}
              onSelect={() => setSelected({ kind: 'coaster', data: coaster })}
            />
          ))}

          {/* Power Plant */}
          <PowerPlant
            load={snapshot.grid.load}
            brownout={snapshot.grid.brownout}
            hovered={hoveredId === 'power-plant'}
            onHover={setHoveredId}
            onSelect={() => setSelected({ kind: 'power' })}
          />

          {/* Visitors */}
          <ParkVisitors visitors={snapshot.visitors} />

          {/* Planned Placeholders */}
          {planned.map((item) => (
            <PlannedObject key={item.id} item={item} onRemove={handleRemovePlanned} />
          ))}
        </Canvas>
      </ParkCanvasBoundary>
    </div>
  );
}
