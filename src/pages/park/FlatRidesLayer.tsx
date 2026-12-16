import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { FlatRideSpec } from './flatRides.mjs';
import type { ParkTextureSet } from './textures';

export interface FlatRidesLayerProps {
  rides: readonly FlatRideSpec[];
  hoveredId: string | null;
  lampEmissive: number;
  textures?: ParkTextureSet;
  statsRef?: MutableRefObject<Record<string, number>>;
  onHover: (id: string | null) => void;
  onSelectRide: (id: string) => void;
}

interface SingleRideProps {
  ride: FlatRideSpec;
  hovered: boolean;
  lampEmissive: number;
  textures?: ParkTextureSet;
  statsRef?: MutableRefObject<Record<string, number>>;
  onHover: (id: string | null) => void;
  onSelect: () => void;
}

const IDLE_SPEED_RATIO = 0.25;
const IDLE_BASE_SPEED = 0.85;

function effectiveRideSpeed(ride: FlatRideSpec): number {
  if (ride.active) return ride.speed;
  return Math.max(IDLE_BASE_SPEED, ride.speed) * IDLE_SPEED_RATIO;
}

function CarouselRide({
  ride,
  hovered,
  lampEmissive,
  textures,
  statsRef,
  onHover,
  onSelect,
}: SingleRideProps) {
  const rotorRef = useRef<THREE.Group>(null);
  const mountsRef = useRef<THREE.InstancedMesh>(null);
  const angleRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);
  const mountCount = 8;

  useEffect(() => {
    const mesh = mountsRef.current;
    if (!mesh) return;
    const colors = ['#f97316', '#38bdf8', '#facc15', '#ec4899'];
    for (let i = 0; i < mountCount; i++) {
      colorObj.set(colors[i % colors.length] ?? '#f97316');
      mesh.setColorAt(i, colorObj);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [colorObj]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const speed = effectiveRideSpeed(ride);
    angleRef.current = (angleRef.current + dt * speed * 0.95) % (Math.PI * 2);
    if (statsRef) statsRef.current[ride.id] = angleRef.current;

    const rotor = rotorRef.current;
    if (rotor) rotor.rotation.y = angleRef.current;

    const mesh = mountsRef.current;
    if (mesh) {
      const t = angleRef.current * 2;
      const amp = ride.active ? 0.24 : 0.1;
      for (let i = 0; i < mountCount; i++) {
        const a = (i / mountCount) * Math.PI * 2;
        const bob = Math.sin(t + i * 1.1) * amp;
        dummy.position.set(Math.cos(a) * 2.1, 1.05 + bob, Math.sin(a) * 2.1);
        dummy.rotation.set(0, -a, 0);
        dummy.scale.set(0.42, 0.42, 0.72);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  const bulbGlow = ride.active ? Math.max(0.45, lampEmissive) : 0.12;
  const emissive = hovered ? '#fbbf24' : '#000000';
  const emissiveIntensity = hovered ? 0.28 : 0;

  return (
    <group
      position={[ride.x, 0, ride.z]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(ride.id);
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
      {/* Octagonal stepped plinth */}
      <mesh position={[0, 0.16, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[3.2, 3.4, 0.32, 8]} />
        <meshStandardMaterial color="#e7dcc8" roughness={0.85} flatShading />
      </mesh>
      {/* Central brass column */}
      <mesh position={[0, 1.55, 0]} castShadow>
        <cylinderGeometry args={[0.38, 0.48, 2.5, 8]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.45} metalness={0.3} flatShading />
      </mesh>

      <group ref={rotorRef}>
        {/* Striped 12-segment canopy */}
        <mesh position={[0, 3.3, 0]} castShadow>
          <coneGeometry args={[3.15, 1.5, 12]} />
          <meshStandardMaterial
            map={textures?.stripePurple ?? null}
            color="#ffffff"
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
            roughness={0.6}
          />
        </mesh>
        {/* Crown finial */}
        <mesh position={[0, 4.18, 0]}>
          <sphereGeometry args={[0.24, 8, 8]} />
          <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={bulbGlow} />
        </mesh>
        {/* 8 bobbing mounts */}
        <instancedMesh
          ref={mountsRef}
          args={[undefined, undefined, mountCount]}
          castShadow
          frustumCulled={false}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial roughness={0.65} flatShading />
        </instancedMesh>
      </group>

      {hovered && (
        <Html className="mp-world-tag" position={[0, 4.9, 0]} center>
          <div className="mp-hover-tag">
            {ride.label} ({ride.active ? `${ride.sessions7d} runs` : 'Idle'})
          </div>
        </Html>
      )}
    </group>
  );
}

function WaveSwingerRide({
  ride,
  hovered,
  lampEmissive,
  textures,
  statsRef,
  onHover,
  onSelect,
}: SingleRideProps) {
  const topRef = useRef<THREE.Group>(null);
  const chairsRef = useRef<THREE.InstancedMesh>(null);
  const angleRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const chairCount = 12;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const speed = effectiveRideSpeed(ride);
    angleRef.current = (angleRef.current + dt * speed * 1.35) % (Math.PI * 2);
    if (statsRef) statsRef.current[ride.id] = angleRef.current;

    const top = topRef.current;
    if (top) {
      top.rotation.y = angleRef.current;
      top.rotation.z = Math.sin(angleRef.current * 0.5) * (ride.active ? 0.12 : 0.04);
    }

    const chairs = chairsRef.current;
    if (chairs) {
      const flare = ride.active ? Math.min(1.15, 0.45 + ride.speed * 0.35) : 0.22;
      const radius = 2.4 + flare;
      const dropY = ride.active ? -1.85 + flare * 0.42 : -2.22;
      for (let i = 0; i < chairCount; i++) {
        const a = (i / chairCount) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * radius, dropY, Math.sin(a) * radius);
        dummy.rotation.set(0, -a, flare * 0.45);
        dummy.scale.set(0.42, 0.32, 0.42);
        dummy.updateMatrix();
        chairs.setMatrixAt(i, dummy.matrix);
      }
      chairs.instanceMatrix.needsUpdate = true;
    }
  });

  const bulbGlow = ride.active ? Math.max(0.5, lampEmissive) : 0.12;
  const emissive = hovered ? '#fbbf24' : '#000000';
  const emissiveIntensity = hovered ? 0.28 : 0;

  return (
    <group
      position={[ride.x, 0, ride.z]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(ride.id);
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
      <mesh position={[0, 0.14, 0]} receiveShadow>
        <cylinderGeometry args={[3.3, 3.5, 0.28, 10]} />
        <meshStandardMaterial color="#d6cbb8" roughness={0.88} flatShading />
      </mesh>
      {/* Fluted central pillar */}
      <mesh position={[0, 2.35, 0]} castShadow>
        <cylinderGeometry args={[0.52, 0.72, 4.4, 8]} />
        <meshStandardMaterial color="#b91c1c" roughness={0.7} flatShading />
      </mesh>

      <group ref={topRef} position={[0, 4.55, 0]}>
        <mesh position={[0, 0.72, 0]} castShadow>
          <coneGeometry args={[3.35, 1.55, 14]} />
          <meshStandardMaterial
            map={textures?.stripeRed ?? null}
            color="#ffffff"
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
            roughness={0.58}
          />
        </mesh>
        <mesh position={[0, 1.62, 0]}>
          <sphereGeometry args={[0.26, 8, 8]} />
          <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={bulbGlow} />
        </mesh>
        <instancedMesh
          ref={chairsRef}
          args={[undefined, undefined, chairCount]}
          castShadow
          frustumCulled={false}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial color="#facc15" roughness={0.6} flatShading />
        </instancedMesh>
      </group>

      {hovered && (
        <Html className="mp-world-tag" position={[0, 6.7, 0]} center>
          <div className="mp-hover-tag">
            {ride.label} ({ride.active ? `${ride.sessions7d} runs` : 'Idle'})
          </div>
        </Html>
      )}
    </group>
  );
}

function HelterSkelterRide({
  ride,
  hovered,
  lampEmissive,
  textures,
  statsRef,
  onHover,
  onSelect,
}: SingleRideProps) {
  const slidersRef = useRef<THREE.InstancedMesh>(null);
  const progressRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const posVec = useMemo(() => new THREE.Vector3(), []);
  const sliderCount = 4;

  const { curve, slideGeo } = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const steps = 36;
    const turns = 2.4;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const a = f * Math.PI * 2 * turns;
      const r = 1.45 + f * 1.15;
      const y = 6.2 - f * 5.75;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const c = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(c, 56, 0.24, 6, false);
    return { curve: c, slideGeo: geo };
  }, []);

  useEffect(() => {
    return () => {
      slideGeo.dispose();
    };
  }, [slideGeo]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const speed = effectiveRideSpeed(ride);
    progressRef.current = (progressRef.current + dt * speed * 0.26) % 1;
    if (statsRef) statsRef.current[ride.id] = progressRef.current * Math.PI * 2;

    const mesh = slidersRef.current;
    if (mesh) {
      for (let i = 0; i < sliderCount; i++) {
        const t = (progressRef.current + i / sliderCount) % 1;
        curve.getPointAt(t, posVec);
        dummy.position.set(posVec.x, posVec.y + 0.25, posVec.z);
        dummy.rotation.set(0, t * 14, 0);
        dummy.scale.set(0.36, 0.36, 0.48);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  const bulbGlow = ride.active ? Math.max(0.5, lampEmissive) : 0.12;
  const emissive = hovered ? '#fbbf24' : '#000000';
  const emissiveIntensity = hovered ? 0.28 : 0;

  return (
    <group
      position={[ride.x, 0, ride.z]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(ride.id);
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
      <mesh position={[0, 0.14, 0]} receiveShadow>
        <cylinderGeometry args={[2.9, 3.05, 0.28, 10]} />
        <meshStandardMaterial color="#d6cbb8" roughness={0.88} flatShading />
      </mesh>
      {/* Tapered lighthouse tower */}
      <mesh position={[0, 3.25, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.15, 1.95, 6.2, 12]} />
        <meshStandardMaterial
          map={textures?.helterBand ?? null}
          color="#ffffff"
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          roughness={0.65}
        />
      </mesh>
      {/* Dome cap */}
      <mesh position={[0, 6.65, 0]} castShadow>
        <coneGeometry args={[1.35, 1.15, 10]} />
        <meshStandardMaterial color="#dc2626" roughness={0.6} flatShading />
      </mesh>
      <mesh position={[0, 7.35, 0]}>
        <sphereGeometry args={[0.26, 8, 8]} />
        <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={bulbGlow} />
      </mesh>
      {/* Helical slide */}
      <mesh geometry={slideGeo} castShadow>
        <meshStandardMaterial color="#f8fafc" roughness={0.45} flatShading />
      </mesh>
      {/* Animated sliders */}
      <instancedMesh
        ref={slidersRef}
        args={[undefined, undefined, sliderCount]}
        castShadow
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#ec4899" roughness={0.6} flatShading />
      </instancedMesh>

      {hovered && (
        <Html className="mp-world-tag" position={[0, 8.1, 0]} center>
          <div className="mp-hover-tag">
            {ride.label} ({ride.active ? `${ride.sessions7d} runs` : 'Idle'})
          </div>
        </Html>
      )}
    </group>
  );
}

function TeaCupsRide({
  ride,
  hovered,
  lampEmissive,
  statsRef,
  onHover,
  onSelect,
}: SingleRideProps) {
  const platterRef = useRef<THREE.Group>(null);
  const cupsRef = useRef<THREE.InstancedMesh>(null);
  const angleRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);
  const cupCount = 6;

  useEffect(() => {
    const mesh = cupsRef.current;
    if (!mesh) return;
    const palette = ['#ec4899', '#38bdf8', '#facc15', '#22c55e', '#a855f7', '#f97316'];
    for (let i = 0; i < cupCount; i++) {
      colorObj.set(palette[i % palette.length] ?? '#ec4899');
      mesh.setColorAt(i, colorObj);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [colorObj]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const speed = effectiveRideSpeed(ride);
    angleRef.current = (angleRef.current + dt * speed * 1.25) % (Math.PI * 2);
    if (statsRef) statsRef.current[ride.id] = angleRef.current;

    const platter = platterRef.current;
    if (platter) platter.rotation.y = angleRef.current;

    const cups = cupsRef.current;
    if (cups) {
      for (let i = 0; i < cupCount; i++) {
        const a = (i / cupCount) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * 1.95, 0.62, Math.sin(a) * 1.95);
        dummy.rotation.set(0, -angleRef.current * 2.6 + i, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cups.setMatrixAt(i, dummy.matrix);
      }
      cups.instanceMatrix.needsUpdate = true;
    }
  });

  const bulbGlow = ride.active ? Math.max(0.45, lampEmissive) : 0.12;
  const emissive = hovered ? '#fbbf24' : '#000000';
  const emissiveIntensity = hovered ? 0.28 : 0;

  return (
    <group
      position={[ride.x, 0, ride.z]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(ride.id);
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
      <mesh position={[0, 0.14, 0]} receiveShadow>
        <cylinderGeometry args={[3.1, 3.25, 0.28, 12]} />
        <meshStandardMaterial color="#f5f0e6" roughness={0.85} flatShading />
      </mesh>

      <group ref={platterRef}>
        <mesh position={[0, 0.34, 0]} receiveShadow>
          <cylinderGeometry args={[2.85, 2.85, 0.14, 12]} />
          <meshStandardMaterial
            color="#fce7f3"
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
            roughness={0.7}
            flatShading
          />
        </mesh>
        {/* Central teapot */}
        <mesh position={[0, 1.15, 0]} castShadow>
          <cylinderGeometry args={[0.55, 0.72, 1.35, 8]} />
          <meshStandardMaterial color="#ec4899" roughness={0.55} flatShading />
        </mesh>
        <mesh position={[0, 2.0, 0]}>
          <sphereGeometry args={[0.24, 8, 8]} />
          <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={bulbGlow} />
        </mesh>
        {/* 6 counter-rotating cups */}
        <instancedMesh
          ref={cupsRef}
          args={[undefined, undefined, cupCount]}
          castShadow
          frustumCulled={false}
        >
          <cylinderGeometry args={[0.52, 0.36, 0.56, 7]} />
          <meshStandardMaterial roughness={0.55} flatShading />
        </instancedMesh>
      </group>

      {hovered && (
        <Html className="mp-world-tag" position={[0, 3.0, 0]} center>
          <div className="mp-hover-tag">
            {ride.label} ({ride.active ? `${ride.sessions7d} runs` : 'Idle'})
          </div>
        </Html>
      )}
    </group>
  );
}

function FerrisWheelRide({
  ride,
  hovered,
  lampEmissive,
  statsRef,
  onHover,
  onSelect,
}: SingleRideProps) {
  const wheelRef = useRef<THREE.Group>(null);
  const gondolasRef = useRef<THREE.InstancedMesh>(null);
  const spokesRef = useRef<THREE.InstancedMesh>(null);
  const angleRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);
  const gondolaCount = 12;
  const wheelRadius = 4.4;

  useEffect(() => {
    const spokes = spokesRef.current;
    if (spokes) {
      for (let i = 0; i < gondolaCount; i++) {
        const a = (i / gondolaCount) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * (wheelRadius * 0.5), Math.sin(a) * (wheelRadius * 0.5), 0);
        dummy.rotation.set(0, 0, a + Math.PI / 2);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        spokes.setMatrixAt(i, dummy.matrix);
      }
      spokes.instanceMatrix.needsUpdate = true;
    }

    const gondolas = gondolasRef.current;
    if (gondolas) {
      const palette = ['#2563eb', '#dc2626', '#facc15', '#22c55e'];
      for (let i = 0; i < gondolaCount; i++) {
        colorObj.set(palette[i % palette.length] ?? '#2563eb');
        gondolas.setColorAt(i, colorObj);
      }
      if (gondolas.instanceColor) gondolas.instanceColor.needsUpdate = true;
    }
  }, [colorObj, dummy]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const speed = effectiveRideSpeed(ride);
    angleRef.current = (angleRef.current + dt * speed * 0.42) % (Math.PI * 2);
    if (statsRef) statsRef.current[ride.id] = angleRef.current;

    const wheel = wheelRef.current;
    if (wheel) wheel.rotation.z = angleRef.current;

    const gondolas = gondolasRef.current;
    if (gondolas) {
      for (let i = 0; i < gondolaCount; i++) {
        const a = (i / gondolaCount) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * wheelRadius, Math.sin(a) * wheelRadius, 0);
        // Counter-rotate so gondolas remain upright
        dummy.rotation.set(0, 0, -angleRef.current);
        dummy.scale.set(0.62, 0.55, 0.72);
        dummy.updateMatrix();
        gondolas.setMatrixAt(i, dummy.matrix);
      }
      gondolas.instanceMatrix.needsUpdate = true;
    }
  });

  const bulbGlow = ride.active ? Math.max(0.5, lampEmissive) : 0.12;
  const emissive = hovered ? '#fbbf24' : '#000000';
  const emissiveIntensity = hovered ? 0.28 : 0;

  return (
    <group
      position={[ride.x, 0, ride.z]}
      rotation={[0, ride.entranceAngle, 0]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(ride.id);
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
      <mesh position={[0, 0.14, 0]} receiveShadow>
        <boxGeometry args={[6.4, 0.28, 3.6]} />
        <meshStandardMaterial color="#d6cbb8" roughness={0.88} flatShading />
      </mesh>
      {/* Twin A-frame legs */}
      {([-1.15, 1.15] as const).map((zOff, idx) => (
        <group key={idx} position={[0, 0, zOff]}>
          <mesh position={[-1.25, 3.0, 0]} rotation={[0, 0, -0.34]} castShadow>
            <cylinderGeometry args={[0.14, 0.18, 6.4, 6]} />
            <meshStandardMaterial color="#475569" roughness={0.75} flatShading />
          </mesh>
          <mesh position={[1.25, 3.0, 0]} rotation={[0, 0, 0.34]} castShadow>
            <cylinderGeometry args={[0.14, 0.18, 6.4, 6]} />
            <meshStandardMaterial color="#475569" roughness={0.75} flatShading />
          </mesh>
        </group>
      ))}

      {/* Rotating wheel */}
      <group ref={wheelRef} position={[0, 5.75, 0]}>
        <mesh castShadow>
          <torusGeometry args={[wheelRadius, 0.16, 8, 24]} />
          <meshStandardMaterial
            color="#f8fafc"
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
            roughness={0.5}
          />
        </mesh>
        <mesh>
          <cylinderGeometry args={[0.45, 0.45, 2.5, 8]} />
          <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={bulbGlow} />
        </mesh>
        <instancedMesh ref={spokesRef} args={[undefined, undefined, gondolaCount]}>
          <cylinderGeometry args={[0.05, 0.05, wheelRadius, 5]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.65} />
        </instancedMesh>
        <instancedMesh
          ref={gondolasRef}
          args={[undefined, undefined, gondolaCount]}
          castShadow
          frustumCulled={false}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial roughness={0.55} flatShading />
        </instancedMesh>
      </group>

      {hovered && (
        <Html className="mp-world-tag" position={[0, 10.9, 0]} center>
          <div className="mp-hover-tag">
            {ride.label} ({ride.active ? `${ride.sessions7d} runs` : 'Idle'})
          </div>
        </Html>
      )}
    </group>
  );
}

function DropTowerRide({
  ride,
  hovered,
  lampEmissive,
  statsRef,
  onHover,
  onSelect,
}: SingleRideProps) {
  const carRef = useRef<THREE.Group>(null);
  const phaseRef = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const cycleRate = ride.active
      ? 0.11 * Math.max(0.6, ride.speed)
      : 0.11 * IDLE_BASE_SPEED * IDLE_SPEED_RATIO;
    phaseRef.current = (phaseRef.current + dt * cycleRate) % 1;
    const p = phaseRef.current;
    if (statsRef) statsRef.current[ride.id] = p * Math.PI * 2;

    let normY = 0;
    {
      if (p < 0.62) {
        // Slow winch up
        normY = p / 0.62;
      } else if (p < 0.78) {
        // Pause at peak
        normY = 1;
      } else if (p < 0.9) {
        // Fast gravity drop
        const d = (p - 0.78) / 0.12;
        normY = 1 - d * d;
      } else {
        // Bounce settle at bottom
        const b = (p - 0.9) / 0.1;
        normY = Math.sin(b * Math.PI) * 0.12;
      }
    }

    const car = carRef.current;
    if (car) {
      car.position.y = 1.15 + normY * (ride.active ? 9.8 : 6.4);
    }
  });

  const bulbGlow = ride.active ? Math.max(0.6, lampEmissive) : 0.12;
  const emissive = hovered ? '#fbbf24' : '#000000';
  const emissiveIntensity = hovered ? 0.28 : 0;

  return (
    <group
      position={[ride.x, 0, ride.z]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(ride.id);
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
      <mesh position={[0, 0.16, 0]} receiveShadow>
        <boxGeometry args={[4.4, 0.32, 4.4]} />
        <meshStandardMaterial color="#d6cbb8" roughness={0.88} flatShading />
      </mesh>
      {/* Tall truss spire */}
      <mesh position={[0, 6.2, 0]} castShadow>
        <boxGeometry args={[1.05, 12.1, 1.05]} />
        <meshStandardMaterial
          color="#334155"
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          roughness={0.7}
          flatShading
        />
      </mesh>
      {/* Accent stripe */}
      <mesh position={[0, 6.2, 0]}>
        <boxGeometry args={[1.12, 11.4, 0.32]} />
        <meshStandardMaterial color={ride.color} roughness={0.55} flatShading />
      </mesh>
      {/* Beacon crown */}
      <mesh position={[0, 12.6, 0]}>
        <sphereGeometry args={[0.42, 8, 8]} />
        <meshStandardMaterial
          color="#fef08a"
          emissive={ride.active ? '#22c55e' : '#ef4444'}
          emissiveIntensity={bulbGlow}
        />
      </mesh>
      {/* Dual drop carriages */}
      <group ref={carRef} position={[0, 1.15, 0]}>
        <mesh position={[0, 0, 0.85]} castShadow>
          <boxGeometry args={[1.45, 0.65, 0.58]} />
          <meshStandardMaterial color="#facc15" roughness={0.5} flatShading />
        </mesh>
        <mesh position={[0, 0, -0.85]} castShadow>
          <boxGeometry args={[1.45, 0.65, 0.58]} />
          <meshStandardMaterial color="#facc15" roughness={0.5} flatShading />
        </mesh>
      </group>

      {hovered && (
        <Html className="mp-world-tag" position={[0, 13.4, 0]} center>
          <div className="mp-hover-tag">
            {ride.label} ({ride.active ? `${ride.sessions7d} runs` : 'Idle'})
          </div>
        </Html>
      )}
    </group>
  );
}

export default function FlatRidesLayer({
  rides,
  hoveredId,
  lampEmissive,
  textures,
  statsRef,
  onHover,
  onSelectRide,
}: FlatRidesLayerProps) {
  return (
    <group>
      {rides.map((ride) => {
        const common: SingleRideProps = {
          ride,
          hovered: hoveredId === ride.id,
          lampEmissive,
          ...(textures ? { textures } : {}),
          ...(statsRef ? { statsRef } : {}),
          onHover,
          onSelect: () => onSelectRide(ride.id),
        };

        switch (ride.kind) {
          case 'carousel':
            return <CarouselRide key={ride.id} {...common} />;
          case 'wave_swinger':
            return <WaveSwingerRide key={ride.id} {...common} />;
          case 'helter_skelter':
            return <HelterSkelterRide key={ride.id} {...common} />;
          case 'tea_cups':
            return <TeaCupsRide key={ride.id} {...common} />;
          case 'ferris_wheel':
            return <FerrisWheelRide key={ride.id} {...common} />;
          case 'drop_tower':
            return <DropTowerRide key={ride.id} {...common} />;
        }
      })}
    </group>
  );
}
