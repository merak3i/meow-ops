import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Atmosphere } from './atmosphere.mjs';

export interface LightingRigProps {
  atmosphere: Atmosphere;
}

export default function LightingRig({ atmosphere }: LightingRigProps) {
  const gl = useThree((state) => state.gl);

  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = atmosphere.exposure;
  }, [gl, atmosphere.exposure]);

  return (
    <>
      <fog attach="fog" args={[atmosphere.fogColor, atmosphere.fogNear, atmosphere.fogFar]} />

      <hemisphereLight
        args={[atmosphere.hemiSky, atmosphere.hemiGround, atmosphere.hemiIntensity]}
      />
      <ambientLight intensity={atmosphere.ambientIntensity * 0.45} />
      <directionalLight
        color={atmosphere.sunColor}
        position={[atmosphere.sunPosition[0], atmosphere.sunPosition[1], atmosphere.sunPosition[2]]}
        intensity={atmosphere.sunIntensity}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-66}
        shadow-camera-right={66}
        shadow-camera-top={66}
        shadow-camera-bottom={-66}
        shadow-camera-near={1}
        shadow-camera-far={160}
        shadow-bias={-0.0005}
        shadow-normalBias={0.04}
      />

      {atmosphere.nightFactor > 0.25 && (
        <pointLight
          position={[0, 6, 0]}
          intensity={atmosphere.nightFactor * 14}
          distance={26}
          color="#fde68a"
        />
      )}
    </>
  );
}
