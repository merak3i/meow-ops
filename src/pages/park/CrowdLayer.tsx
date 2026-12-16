import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { pathPoint, type PathNetwork, type PathSample } from './zoo.mjs';
import type { CrowdPlan } from './crowdSim.mjs';

export interface CrowdStatsSink {
  crowdCount: number;
  balloonCount: number;
}

export interface CrowdLayerProps {
  plan: CrowdPlan;
  network: PathNetwork;
  statsRef?: MutableRefObject<CrowdStatsSink>;
}

export default function CrowdLayer({ plan, network, statsRef }: CrowdLayerProps) {
  const torsoRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const balloonRef = useRef<THREE.InstancedMesh>(null);
  const stringRef = useRef<THREE.InstancedMesh>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);
  const sample = useMemo<PathSample>(() => ({ x: 0, z: 0, angle: 0 }), []);

  const { agents } = plan;

  const balloonIndices = useMemo(() => {
    const indices: number[] = [];
    for (let i = 0; i < agents.length; i++) {
      if (agents[i]?.hasBalloon) indices.push(i);
    }
    return indices;
  }, [agents]);

  useEffect(() => {
    if (statsRef) {
      statsRef.current.crowdCount = agents.length;
      statsRef.current.balloonCount = balloonIndices.length;
    }
  }, [agents.length, balloonIndices.length, statsRef]);

  useEffect(() => {
    const torso = torsoRef.current;
    const head = headRef.current;
    if (torso && head) {
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i];
        if (!a) continue;
        colorObj.set(a.shirtColor);
        torso.setColorAt(i, colorObj);
        colorObj.set(a.headColor);
        head.setColorAt(i, colorObj);
      }
      if (torso.instanceColor) torso.instanceColor.needsUpdate = true;
      if (head.instanceColor) head.instanceColor.needsUpdate = true;
    }

    const balloon = balloonRef.current;
    if (balloon) {
      for (let b = 0; b < balloonIndices.length; b++) {
        const idx = balloonIndices[b];
        const a = idx !== undefined ? agents[idx] : undefined;
        if (!a) continue;
        colorObj.set(a.balloonColor);
        balloon.setColorAt(b, colorObj);
      }
      if (balloon.instanceColor) balloon.instanceColor.needsUpdate = true;
    }
  }, [agents, balloonIndices, colorObj]);

  useFrame((state) => {
    const torso = torsoRef.current;
    const head = headRef.current;
    if (!torso || !head || agents.length === 0) return;

    const balloon = balloonRef.current;
    const strMesh = stringRef.current;
    const t = state.clock.elapsedTime;
    let bCursor = 0;

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a) continue;

      let x: number;
      let z: number;
      let yaw: number;
      let bob: number;

      if (a.mode === 'walk') {
        pathPoint(network, a.offset + t * a.speed, sample);
        const perpX = Math.cos(sample.angle) * a.lane;
        const perpZ = -Math.sin(sample.angle) * a.lane;
        x = sample.x + perpX;
        z = sample.z + perpZ;
        yaw = a.speed >= 0 ? sample.angle : sample.angle + Math.PI;
        bob = Math.abs(Math.sin(t * 5.6 + a.phase)) * 0.08;
      } else {
        // Queue idle sway
        x = a.queueX + Math.sin(t * 1.4 + a.phase) * 0.04;
        z = a.queueZ + Math.cos(t * 1.2 + a.phase) * 0.04;
        yaw = a.yaw;
        bob = Math.abs(Math.sin(t * 2.2 + a.phase)) * 0.03;
      }

      // Torso
      dummy.position.set(x, 0.38 + bob, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      torso.setMatrixAt(i, dummy.matrix);

      // Head
      dummy.position.set(x, 0.78 + bob, z);
      dummy.updateMatrix();
      head.setMatrixAt(i, dummy.matrix);

      // Floating balloon + string
      if (a.hasBalloon && balloon && strMesh && bCursor < balloonIndices.length) {
        const swayX = Math.sin(t * 2.4 + a.phase) * 0.09;
        const swayZ = Math.cos(t * 2.1 + a.phase) * 0.09;
        const bx = x + 0.18 + swayX;
        const bz = z + swayZ;
        const by = 1.56 + bob + Math.sin(t * 3.1 + a.phase) * 0.05;

        dummy.position.set(bx, by, bz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1.15, 1);
        dummy.updateMatrix();
        balloon.setMatrixAt(bCursor, dummy.matrix);

        dummy.position.set(x + 0.14 + swayX * 0.5, 1.12 + bob, z + swayZ * 0.5);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        strMesh.setMatrixAt(bCursor, dummy.matrix);

        bCursor += 1;
      }
    }

    torso.instanceMatrix.needsUpdate = true;
    head.instanceMatrix.needsUpdate = true;
    if (balloon && strMesh && bCursor > 0) {
      balloon.instanceMatrix.needsUpdate = true;
      strMesh.instanceMatrix.needsUpdate = true;
    }
  });

  if (agents.length === 0) return null;

  return (
    <group>
      <instancedMesh
        key={`crowd-torso-${agents.length}`}
        ref={torsoRef}
        args={[undefined, undefined, agents.length]}
        castShadow
        frustumCulled={false}
      >
        <capsuleGeometry args={[0.16, 0.28, 4, 6]} />
        <meshStandardMaterial roughness={0.68} flatShading />
      </instancedMesh>

      <instancedMesh
        key={`crowd-head-${agents.length}`}
        ref={headRef}
        args={[undefined, undefined, agents.length]}
        frustumCulled={false}
      >
        <sphereGeometry args={[0.15, 7, 7]} />
        <meshStandardMaterial roughness={0.62} flatShading />
      </instancedMesh>

      {balloonIndices.length > 0 && (
        <>
          <instancedMesh
            key={`crowd-balloon-${balloonIndices.length}`}
            ref={balloonRef}
            args={[undefined, undefined, balloonIndices.length]}
            frustumCulled={false}
          >
            <sphereGeometry args={[0.17, 8, 8]} />
            <meshStandardMaterial roughness={0.3} metalness={0.1} />
          </instancedMesh>
          <instancedMesh
            key={`crowd-string-${balloonIndices.length}`}
            ref={stringRef}
            args={[undefined, undefined, balloonIndices.length]}
            frustumCulled={false}
          >
            <cylinderGeometry args={[0.012, 0.012, 0.72, 4]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.8} />
          </instancedMesh>
        </>
      )}
    </group>
  );
}
