import { useEffect, useRef, type MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { CrowdStatsSink } from './CrowdLayer';

export interface ParkPerfStats {
  animTick: number;
  rideAngles: Record<string, number>;
  crowdCount: number;
  balloonCount: number;
  sceneryInstances: number;
  drawCalls: number;
  triangles: number;
  fps: number;
}

declare global {
  interface Window {
    __meowParkStats?: ParkPerfStats;
  }
}

export interface ParkStatsBridgeProps {
  rideAnglesRef: MutableRefObject<Record<string, number>>;
  crowdStatsRef: MutableRefObject<CrowdStatsSink>;
  sceneryInstances: number;
  onSample?: ((stats: ParkPerfStats) => void) | undefined;
}

export default function ParkStatsBridge({
  rideAnglesRef,
  crowdStatsRef,
  sceneryInstances,
  onSample,
}: ParkStatsBridgeProps) {
  const gl = useThree((state) => state.gl);
  const animTickRef = useRef(0);
  const framesSinceSampleRef = useRef(0);
  const elapsedSinceSampleRef = useRef(0);
  const sceneryRef = useRef(sceneryInstances);
  const onSampleRef = useRef(onSample);

  const snapshotRef = useRef<ParkPerfStats>({
    animTick: 0,
    rideAngles: {},
    crowdCount: 0,
    balloonCount: 0,
    sceneryInstances,
    drawCalls: 0,
    triangles: 0,
    fps: 0,
  });

  useEffect(() => {
    sceneryRef.current = sceneryInstances;
  }, [sceneryInstances]);

  useEffect(() => {
    onSampleRef.current = onSample;
  }, [onSample]);

  useEffect(() => {
    window.__meowParkStats = snapshotRef.current;
    return () => {
      delete window.__meowParkStats;
    };
  }, []);

  useFrame((_, delta) => {
    animTickRef.current += 1;
    framesSinceSampleRef.current += 1;
    elapsedSinceSampleRef.current += delta;

    if (elapsedSinceSampleRef.current < 0.5) return;

    const elapsed = elapsedSinceSampleRef.current;
    const fps = elapsed > 0 ? Math.round(framesSinceSampleRef.current / elapsed) : 0;
    framesSinceSampleRef.current = 0;
    elapsedSinceSampleRef.current = 0;

    const snap = snapshotRef.current;
    snap.animTick = animTickRef.current;
    snap.crowdCount = crowdStatsRef.current.crowdCount;
    snap.balloonCount = crowdStatsRef.current.balloonCount;
    snap.sceneryInstances = sceneryRef.current;
    snap.drawCalls = gl.info.render.calls;
    snap.triangles = gl.info.render.triangles;
    snap.fps = fps;

    const srcAngles = rideAnglesRef.current;
    const dstAngles = snap.rideAngles;
    for (const key in srcAngles) {
      const val = srcAngles[key];
      if (val !== undefined) {
        dstAngles[key] = val;
      }
    }

    window.__meowParkStats = snap;
    if (onSampleRef.current) {
      onSampleRef.current(snap);
    }
  });

  return null;
}
