import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';

export interface PerfStats {
  fps: number;
  drawCalls: number;
  triangles: number;
}

interface PerfProbeProps {
  onSample: (stats: PerfStats) => void;
}

/** 每 0.5s 采样一次帧率、Draw Call 与三角面数，供 HUD 展示。 */
export function PerfProbe({ onSample }: PerfProbeProps) {
  const frames = useRef(0);
  const last = useRef(0);

  useFrame(({ gl, clock }) => {
    frames.current += 1;
    const now = clock.getElapsedTime();
    if (last.current === 0) {
      last.current = now;
      return;
    }

    const elapsed = now - last.current;
    if (elapsed < 0.5) return;

    const info = gl.info.render;
    onSample({
      fps: Math.round(frames.current / elapsed),
      drawCalls: info.calls,
      triangles: info.triangles,
    });
    frames.current = 0;
    last.current = now;
  });

  return null;
}
