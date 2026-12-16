import { useEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { PathNetwork } from './zoo.mjs';
import type { LayoutTree, SceneryLayout } from './parkLayout.mjs';
import { createParkTextures, disposeParkTextures, type ParkTextureSet } from './textures';

export interface ParkSceneryInstancedProps {
  layout: SceneryLayout;
  network: PathNetwork;
  lampEmissive: number;
  textures?: ParkTextureSet;
  onGroundClick?: (e: ThreeEvent<MouseEvent>) => void;
}

const TOPIARY_COLORS: readonly string[] = ['#4d9a32', '#5cb83c', '#65a30d', '#3f8c2a'];

export default function ParkSceneryInstanced({
  layout,
  network,
  lampEmissive,
  textures: externalTextures,
  onGroundClick,
}: ParkSceneryInstancedProps) {
  const ownedTextures = useMemo(
    () => (externalTextures ? null : createParkTextures()),
    [externalTextures],
  );
  const textures = externalTextures ?? ownedTextures;

  useEffect(() => {
    return () => {
      if (ownedTextures) disposeParkTextures(ownedTextures);
    };
  }, [ownedTextures]);

  const { deciduous, conifers, palms } = useMemo(() => {
    const dec: LayoutTree[] = [];
    const con: LayoutTree[] = [];
    const pal: LayoutTree[] = [];
    for (const t of layout.trees) {
      if (t.kind === 'conifer') con.push(t);
      else if (t.kind === 'palm') pal.push(t);
      else dec.push(t);
    }
    return { deciduous: dec, conifers: con, palms: pal };
  }, [layout.trees]);

  // Refs for all static instanced meshes
  const pathsRef = useRef<THREE.InstancedMesh>(null);
  const kerbsRef = useRef<THREE.InstancedMesh>(null);
  const queuePostsRef = useRef<THREE.InstancedMesh>(null);
  const queueRailsRef = useRef<THREE.InstancedMesh>(null);

  const decTrunkRef = useRef<THREE.InstancedMesh>(null);
  const decCrownRef = useRef<THREE.InstancedMesh>(null);
  const conTrunkRef = useRef<THREE.InstancedMesh>(null);
  const conCrownRef = useRef<THREE.InstancedMesh>(null);
  const palmTrunkRef = useRef<THREE.InstancedMesh>(null);
  const palmCrownRef = useRef<THREE.InstancedMesh>(null);

  const hedgesRef = useRef<THREE.InstancedMesh>(null);
  const flowerBaseRef = useRef<THREE.InstancedMesh>(null);
  const flowerBloomRef = useRef<THREE.InstancedMesh>(null);

  const lampPostRef = useRef<THREE.InstancedMesh>(null);
  const lampBulbRef = useRef<THREE.InstancedMesh>(null);
  const benchSeatRef = useRef<THREE.InstancedMesh>(null);
  const benchBackRef = useRef<THREE.InstancedMesh>(null);
  const binsRef = useRef<THREE.InstancedMesh>(null);

  const kioskBodyRef = useRef<THREE.InstancedMesh>(null);
  const kioskRoofRef = useRef<THREE.InstancedMesh>(null);
  const kioskCounterRef = useRef<THREE.InstancedMesh>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);

  // Populate paths and kerbs
  useEffect(() => {
    const paths = pathsRef.current;
    if (paths && network.segments.length > 0) {
      network.segments.forEach((seg, i) => {
        const cx = (seg.x1 + seg.x2) / 2;
        const cz = (seg.z1 + seg.z2) / 2;
        const angle = Math.atan2(seg.x2 - seg.x1, seg.z2 - seg.z1);
        dummy.position.set(cx, 0.03, cz);
        dummy.rotation.set(0, angle, 0);
        dummy.scale.set(seg.width, 0.06, seg.length + 0.35);
        dummy.updateMatrix();
        paths.setMatrixAt(i, dummy.matrix);
      });
      paths.instanceMatrix.needsUpdate = true;
      paths.computeBoundingSphere();
    }

    const kerbs = kerbsRef.current;
    if (kerbs && layout.kerbs.length > 0) {
      layout.kerbs.forEach((k, i) => {
        dummy.position.set(k.x, 0.07, k.z);
        dummy.rotation.set(0, k.angle, 0);
        dummy.scale.set(0.18, 0.14, k.length + 0.2);
        dummy.updateMatrix();
        kerbs.setMatrixAt(i, dummy.matrix);
      });
      kerbs.instanceMatrix.needsUpdate = true;
      kerbs.computeBoundingSphere();
    }

    const qPosts = queuePostsRef.current;
    const qRails = queueRailsRef.current;
    if (qPosts && qRails && layout.queueFences.length > 0) {
      layout.queueFences.forEach((f, i) => {
        const sinA = Math.sin(f.angle);
        const cosA = Math.cos(f.angle);
        const halfL = f.length * 0.46;

        // 3 slim metal posts: start, mid, end
        const postOffsets = [-halfL, 0, halfL];
        for (let p = 0; p < 3; p++) {
          const off = postOffsets[p] ?? 0;
          dummy.position.set(f.x + sinA * off, 0.28, f.z + cosA * off);
          dummy.rotation.set(0, f.angle, 0);
          dummy.scale.set(0.06, 0.56, 0.06);
          dummy.updateMatrix();
          qPosts.setMatrixAt(i * 3 + p, dummy.matrix);
        }

        // 2 thin horizontal rails: upper and lower
        dummy.position.set(f.x, 0.48, f.z);
        dummy.rotation.set(0, f.angle, 0);
        dummy.scale.set(0.045, 0.045, f.length);
        dummy.updateMatrix();
        qRails.setMatrixAt(i * 2, dummy.matrix);

        dummy.position.set(f.x, 0.27, f.z);
        dummy.scale.set(0.04, 0.04, f.length);
        dummy.updateMatrix();
        qRails.setMatrixAt(i * 2 + 1, dummy.matrix);
      });
      qPosts.instanceMatrix.needsUpdate = true;
      qRails.instanceMatrix.needsUpdate = true;
      qPosts.computeBoundingSphere();
      qRails.computeBoundingSphere();
    }
  }, [dummy, layout.kerbs, layout.queueFences, network.segments]);

  // Populate trees
  useEffect(() => {
    const dt = decTrunkRef.current;
    const dc = decCrownRef.current;
    if (dt && dc && deciduous.length > 0) {
      deciduous.forEach((t, i) => {
        dummy.position.set(t.x, 0.65 * t.scale, t.z);
        dummy.rotation.set(0, t.yaw, 0);
        dummy.scale.set(t.scale, t.scale, t.scale);
        dummy.updateMatrix();
        dt.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.x, 1.95 * t.scale, t.z);
        dummy.scale.set(t.scale * 1.15, t.scale * 1.05, t.scale * 1.15);
        dummy.updateMatrix();
        dc.setMatrixAt(i, dummy.matrix);

        colorObj.set(i % 2 === 0 ? '#4d8b31' : '#76a938');
        dc.setColorAt(i, colorObj);
      });
      dt.instanceMatrix.needsUpdate = true;
      dc.instanceMatrix.needsUpdate = true;
      if (dc.instanceColor) dc.instanceColor.needsUpdate = true;
      dt.computeBoundingSphere();
      dc.computeBoundingSphere();
    }

    const ct = conTrunkRef.current;
    const cc = conCrownRef.current;
    if (ct && cc && conifers.length > 0) {
      conifers.forEach((t, i) => {
        dummy.position.set(t.x, 0.55 * t.scale, t.z);
        dummy.rotation.set(0, t.yaw, 0);
        dummy.scale.set(t.scale, t.scale, t.scale);
        dummy.updateMatrix();
        ct.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.x, 2.05 * t.scale, t.z);
        dummy.scale.set(t.scale, t.scale * 1.25, t.scale);
        dummy.updateMatrix();
        cc.setMatrixAt(i, dummy.matrix);
      });
      ct.instanceMatrix.needsUpdate = true;
      cc.instanceMatrix.needsUpdate = true;
      ct.computeBoundingSphere();
      cc.computeBoundingSphere();
    }

    const pt = palmTrunkRef.current;
    const pc = palmCrownRef.current;
    if (pt && pc && palms.length > 0) {
      palms.forEach((t, i) => {
        dummy.position.set(t.x, 1.1 * t.scale, t.z);
        dummy.rotation.set(0.08, t.yaw, 0.06);
        dummy.scale.set(t.scale, t.scale * 1.2, t.scale);
        dummy.updateMatrix();
        pt.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.x, 2.35 * t.scale, t.z);
        dummy.rotation.set(0, t.yaw, 0);
        dummy.scale.set(t.scale * 1.3, t.scale * 0.45, t.scale * 1.3);
        dummy.updateMatrix();
        pc.setMatrixAt(i, dummy.matrix);
      });
      pt.instanceMatrix.needsUpdate = true;
      pc.instanceMatrix.needsUpdate = true;
      pt.computeBoundingSphere();
      pc.computeBoundingSphere();
    }
  }, [colorObj, conifers, deciduous, dummy, palms]);

  // Populate hedges, flowerbeds, lamps, benches, bins, kiosks
  useEffect(() => {
    const hedges = hedgesRef.current;
    if (hedges && layout.hedges.length > 0) {
      layout.hedges.forEach((h, i) => {
        dummy.position.set(h.x, 0.34 * h.scale, h.z);
        dummy.rotation.set(0, h.angle, 0);
        dummy.scale.set(0.82 * h.scale, 0.56 * h.scale, 0.52 * h.scale);
        dummy.updateMatrix();
        hedges.setMatrixAt(i, dummy.matrix);
        colorObj.set(TOPIARY_COLORS[i % TOPIARY_COLORS.length] ?? '#4d9a32');
        hedges.setColorAt(i, colorObj);
      });
      hedges.instanceMatrix.needsUpdate = true;
      if (hedges.instanceColor) hedges.instanceColor.needsUpdate = true;
      hedges.computeBoundingSphere();
    }

    const fBase = flowerBaseRef.current;
    const fBloom = flowerBloomRef.current;
    if (fBase && fBloom && layout.flowerbeds.length > 0) {
      layout.flowerbeds.forEach((f, i) => {
        dummy.position.set(f.x, 0.09, f.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1.25 * f.scale, 0.18, 1.25 * f.scale);
        dummy.updateMatrix();
        fBase.setMatrixAt(i, dummy.matrix);

        dummy.position.set(f.x, 0.24, f.z);
        dummy.scale.set(0.95 * f.scale, 0.22, 0.95 * f.scale);
        dummy.updateMatrix();
        fBloom.setMatrixAt(i, dummy.matrix);

        colorObj.set(f.color);
        fBloom.setColorAt(i, colorObj);
      });
      fBase.instanceMatrix.needsUpdate = true;
      fBloom.instanceMatrix.needsUpdate = true;
      if (fBloom.instanceColor) fBloom.instanceColor.needsUpdate = true;
      fBase.computeBoundingSphere();
      fBloom.computeBoundingSphere();
    }

    const lPost = lampPostRef.current;
    const lBulb = lampBulbRef.current;
    if (lPost && lBulb && layout.lamps.length > 0) {
      layout.lamps.forEach((l, i) => {
        dummy.position.set(l.x, 1.05, l.z);
        dummy.rotation.set(0, l.angle, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lPost.setMatrixAt(i, dummy.matrix);

        dummy.position.set(l.x, 2.18, l.z);
        dummy.updateMatrix();
        lBulb.setMatrixAt(i, dummy.matrix);
      });
      lPost.instanceMatrix.needsUpdate = true;
      lBulb.instanceMatrix.needsUpdate = true;
      lPost.computeBoundingSphere();
      lBulb.computeBoundingSphere();
    }

    const bSeat = benchSeatRef.current;
    const bBack = benchBackRef.current;
    if (bSeat && bBack && layout.benches.length > 0) {
      layout.benches.forEach((b, i) => {
        dummy.position.set(b.x, 0.3, b.z);
        dummy.rotation.set(0, b.angle, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bSeat.setMatrixAt(i, dummy.matrix);

        const sinA = Math.sin(b.angle);
        const cosA = Math.cos(b.angle);
        dummy.position.set(b.x - sinA * 0.16, 0.52, b.z - cosA * 0.16);
        dummy.updateMatrix();
        bBack.setMatrixAt(i, dummy.matrix);
      });
      bSeat.instanceMatrix.needsUpdate = true;
      bBack.instanceMatrix.needsUpdate = true;
      bSeat.computeBoundingSphere();
      bBack.computeBoundingSphere();
    }

    const bins = binsRef.current;
    if (bins && layout.bins.length > 0) {
      layout.bins.forEach((b, i) => {
        dummy.position.set(b.x, 0.28, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bins.setMatrixAt(i, dummy.matrix);
      });
      bins.instanceMatrix.needsUpdate = true;
      bins.computeBoundingSphere();
    }

    const kBody = kioskBodyRef.current;
    const kRoof = kioskRoofRef.current;
    const kCounter = kioskCounterRef.current;
    if (kBody && kRoof && kCounter && layout.kiosks.length > 0) {
      layout.kiosks.forEach((k, i) => {
        dummy.position.set(k.x, 0.72, k.z);
        dummy.rotation.set(0, k.angle, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        kBody.setMatrixAt(i, dummy.matrix);

        dummy.position.set(k.x, 1.78, k.z);
        dummy.rotation.set(0, k.angle + Math.PI / 4, 0);
        dummy.updateMatrix();
        kRoof.setMatrixAt(i, dummy.matrix);

        const sinA = Math.sin(k.angle);
        const cosA = Math.cos(k.angle);
        dummy.position.set(k.x + sinA * 0.76, 0.56, k.z + cosA * 0.76);
        dummy.rotation.set(0, k.angle, 0);
        dummy.updateMatrix();
        kCounter.setMatrixAt(i, dummy.matrix);

        colorObj.set(k.color);
        kBody.setColorAt(i, colorObj);
      });
      kBody.instanceMatrix.needsUpdate = true;
      kRoof.instanceMatrix.needsUpdate = true;
      kCounter.instanceMatrix.needsUpdate = true;
      if (kBody.instanceColor) kBody.instanceColor.needsUpdate = true;
      kBody.computeBoundingSphere();
      kRoof.computeBoundingSphere();
      kCounter.computeBoundingSphere();
    }
  }, [
    colorObj,
    dummy,
    layout.benches,
    layout.bins,
    layout.flowerbeds,
    layout.hedges,
    layout.kiosks,
    layout.lamps,
  ]);

  return (
    <group>
      {/* Procedural terrain splat ground */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow
        {...(onGroundClick ? { onClick: onGroundClick } : {})}
      >
        <planeGeometry args={[128, 128]} />
        <meshStandardMaterial
          map={textures?.terrain ?? null}
          color="#ffffff"
          roughness={0.94}
          metalness={0}
        />
      </mesh>

      {/* Cobblestone path network */}
      {network.segments.length > 0 && (
        <instancedMesh
          key={`sc-paths-${network.segments.length}`}
          ref={pathsRef}
          args={[undefined, undefined, network.segments.length]}
          receiveShadow
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial map={textures?.cobble ?? null} color="#e7dcc8" roughness={0.92} />
        </instancedMesh>
      )}

      {/* Raised path kerbs */}
      {layout.kerbs.length > 0 && (
        <instancedMesh
          key={`sc-kerbs-${layout.kerbs.length}`}
          ref={kerbsRef}
          args={[undefined, undefined, layout.kerbs.length]}
          receiveShadow
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial color="#78716c" roughness={0.9} flatShading />
        </instancedMesh>
      )}

      {/* Queue fences */}
      {layout.queueFences.length > 0 && (
        <>
          <instancedMesh
            key={`sc-qposts-${layout.queueFences.length * 3}`}
            ref={queuePostsRef}
            args={[undefined, undefined, layout.queueFences.length * 3]}
            castShadow
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.55} metalness={0.25} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`sc-qrails-${layout.queueFences.length * 2}`}
            ref={queueRailsRef}
            args={[undefined, undefined, layout.queueFences.length * 2]}
            castShadow
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.45} metalness={0.2} flatShading />
          </instancedMesh>
        </>
      )}

      {/* Deciduous trees */}
      {deciduous.length > 0 && (
        <>
          <instancedMesh
            key={`sc-dectrunk-${deciduous.length}`}
            ref={decTrunkRef}
            args={[undefined, undefined, deciduous.length]}
            castShadow
          >
            <cylinderGeometry args={[0.16, 0.24, 1.3, 6]} />
            <meshStandardMaterial color="#78350f" roughness={0.92} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`sc-deccrown-${deciduous.length}`}
            ref={decCrownRef}
            args={[undefined, undefined, deciduous.length]}
            castShadow
            receiveShadow
          >
            <dodecahedronGeometry args={[0.92, 0]} />
            <meshStandardMaterial roughness={0.84} flatShading />
          </instancedMesh>
        </>
      )}

      {/* Conifer trees */}
      {conifers.length > 0 && (
        <>
          <instancedMesh
            key={`sc-contrunk-${conifers.length}`}
            ref={conTrunkRef}
            args={[undefined, undefined, conifers.length]}
            castShadow
          >
            <cylinderGeometry args={[0.14, 0.22, 1.1, 6]} />
            <meshStandardMaterial color="#5c2d0c" roughness={0.92} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`sc-concrown-${conifers.length}`}
            ref={conCrownRef}
            args={[undefined, undefined, conifers.length]}
            castShadow
            receiveShadow
          >
            <coneGeometry args={[0.92, 2.2, 7]} />
            <meshStandardMaterial color="#2f6f2a" roughness={0.84} flatShading />
          </instancedMesh>
        </>
      )}

      {/* Palm trees */}
      {palms.length > 0 && (
        <>
          <instancedMesh
            key={`sc-palmtrunk-${palms.length}`}
            ref={palmTrunkRef}
            args={[undefined, undefined, palms.length]}
            castShadow
          >
            <cylinderGeometry args={[0.12, 0.2, 2.2, 6]} />
            <meshStandardMaterial color="#92400e" roughness={0.9} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`sc-palmcrown-${palms.length}`}
            ref={palmCrownRef}
            args={[undefined, undefined, palms.length]}
            castShadow
          >
            <dodecahedronGeometry args={[0.85, 0]} />
            <meshStandardMaterial color="#65a30d" roughness={0.8} flatShading />
          </instancedMesh>
        </>
      )}

      {/* Hedges */}
      {layout.hedges.length > 0 && (
        <instancedMesh
          key={`sc-hedges-${layout.hedges.length}`}
          ref={hedgesRef}
          args={[undefined, undefined, layout.hedges.length]}
          castShadow
          receiveShadow
        >
          <dodecahedronGeometry args={[0.95, 1]} />
          <meshStandardMaterial roughness={0.82} flatShading />
        </instancedMesh>
      )}

      {/* Flowerbeds */}
      {layout.flowerbeds.length > 0 && (
        <>
          <instancedMesh
            key={`sc-fbase-${layout.flowerbeds.length}`}
            ref={flowerBaseRef}
            args={[undefined, undefined, layout.flowerbeds.length]}
            receiveShadow
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="#713f12" roughness={0.95} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`sc-fbloom-${layout.flowerbeds.length}`}
            ref={flowerBloomRef}
            args={[undefined, undefined, layout.flowerbeds.length]}
          >
            <dodecahedronGeometry args={[0.62, 0]} />
            <meshStandardMaterial roughness={0.75} flatShading />
          </instancedMesh>
        </>
      )}

      {/* Path lamps with night glow */}
      {layout.lamps.length > 0 && (
        <>
          <instancedMesh
            key={`sc-lpost-${layout.lamps.length}`}
            ref={lampPostRef}
            args={[undefined, undefined, layout.lamps.length]}
            castShadow
          >
            <cylinderGeometry args={[0.06, 0.09, 2.1, 6]} />
            <meshStandardMaterial color="#1e293b" roughness={0.7} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`sc-lbulb-${layout.lamps.length}`}
            ref={lampBulbRef}
            args={[undefined, undefined, layout.lamps.length]}
          >
            <sphereGeometry args={[0.2, 8, 8]} />
            <meshStandardMaterial
              color="#fef08a"
              emissive="#f59e0b"
              emissiveIntensity={lampEmissive}
              roughness={0.35}
            />
          </instancedMesh>
        </>
      )}

      {/* Benches */}
      {layout.benches.length > 0 && (
        <>
          <instancedMesh
            key={`sc-bseat-${layout.benches.length}`}
            ref={benchSeatRef}
            args={[undefined, undefined, layout.benches.length]}
            castShadow
          >
            <boxGeometry args={[1.15, 0.12, 0.42]} />
            <meshStandardMaterial color="#b45309" roughness={0.85} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`sc-bback-${layout.benches.length}`}
            ref={benchBackRef}
            args={[undefined, undefined, layout.benches.length]}
          >
            <boxGeometry args={[1.15, 0.34, 0.1]} />
            <meshStandardMaterial color="#92400e" roughness={0.85} flatShading />
          </instancedMesh>
        </>
      )}

      {/* Litter bins */}
      {layout.bins.length > 0 && (
        <instancedMesh
          key={`sc-bins-${layout.bins.length}`}
          ref={binsRef}
          args={[undefined, undefined, layout.bins.length]}
        >
          <cylinderGeometry args={[0.2, 0.16, 0.54, 6]} />
          <meshStandardMaterial color="#334155" roughness={0.75} flatShading />
        </instancedMesh>
      )}

      {/* Striped kiosks */}
      {layout.kiosks.length > 0 && (
        <>
          <instancedMesh
            key={`sc-kbody-${layout.kiosks.length}`}
            ref={kioskBodyRef}
            args={[undefined, undefined, layout.kiosks.length]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[1.45, 1.44, 1.45]} />
            <meshStandardMaterial roughness={0.78} flatShading />
          </instancedMesh>
          <instancedMesh
            key={`sc-kroof-${layout.kiosks.length}`}
            ref={kioskRoofRef}
            args={[undefined, undefined, layout.kiosks.length]}
            castShadow
          >
            <coneGeometry args={[1.28, 0.72, 4]} />
            <meshStandardMaterial
              map={textures?.stripeRed ?? null}
              color="#ffffff"
              roughness={0.65}
            />
          </instancedMesh>
          <instancedMesh
            key={`sc-kcounter-${layout.kiosks.length}`}
            ref={kioskCounterRef}
            args={[undefined, undefined, layout.kiosks.length]}
          >
            <boxGeometry args={[1.2, 0.14, 0.34]} />
            <meshStandardMaterial color="#fffbeb" roughness={0.7} flatShading />
          </instancedMesh>
        </>
      )}
    </group>
  );
}
