import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { antialiasFor, dprFor, shadowsFor, type Quality } from '../lib/quality';
import { PerfProbe, type PerfStats } from './PerfProbe';

interface TerrariumSceneProps {
  quality: Quality;
  onPerf: (stats: PerfStats) => void;
  onFeed?: () => void;
}

/**
 * P0 占位场景：验证真 3D 主场景、相机、光照、画质档位与性能探针。
 * Blender 导出的 GLB 就绪后，用 GLTF 组件替换占位龟与生态箱 kit。
 */
export function TerrariumScene({ quality, onPerf, onFeed }: TerrariumSceneProps) {
  return (
    <Canvas
      dpr={dprFor(quality)}
      shadows={shadowsFor(quality)}
      camera={{ position: [3.1, 2.2, 3.8], fov: 42 }}
      gl={{ antialias: antialiasFor(quality), powerPreference: 'high-performance' }}
    >
      <color attach="background" args={['#161a15']} />
      <fog attach="fog" args={['#161a15', 7, 14]} />

      <ambientLight intensity={0.55} />
      <directionalLight
        position={[3.5, 5.5, 2.5]}
        intensity={1.7}
        castShadow={shadowsFor(quality)}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <BaskingLamp />

      <Table />
      <Terrarium />
      <Turtle onFeed={onFeed} />

      <OrbitControls
        makeDefault
        target={[0, 0.72, 0]}
        enablePan={false}
        minDistance={2.2}
        maxDistance={6.5}
        minPolarAngle={0.35}
        maxPolarAngle={Math.PI / 2 - 0.06}
      />

      <PerfProbe onSample={onPerf} />
    </Canvas>
  );
}

function Table() {
  return (
    <mesh position={[0, -0.06, 0]} receiveShadow>
      <cylinderGeometry args={[2.2, 2.3, 0.12, 64]} />
      <meshStandardMaterial color="#332e27" roughness={0.95} />
    </mesh>
  );
}

function Terrarium() {
  return (
    <group position={[0, 0.66, 0]}>
      {/* 玻璃缸体 */}
      <mesh>
        <boxGeometry args={[2.4, 1.3, 1.7]} />
        <meshPhysicalMaterial
          color="#a9d6e5"
          transparent
          opacity={0.16}
          roughness={0.05}
          metalness={0}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* 底材 */}
      <mesh position={[0, -0.51, 0]} receiveShadow>
        <boxGeometry args={[2.3, 0.22, 1.6]} />
        <meshStandardMaterial color="#5b462e" roughness={1} />
      </mesh>

      {/* 水区 */}
      <mesh position={[-0.55, -0.32, 0]} renderOrder={1}>
        <boxGeometry args={[1.15, 0.36, 1.56]} />
        <meshPhysicalMaterial
          color="#3f7f93"
          transparent
          opacity={0.55}
          roughness={0.15}
          depthWrite={false}
        />
      </mesh>

      {/* 陆区 */}
      <mesh position={[0.62, -0.38, 0]} receiveShadow>
        <boxGeometry args={[1.0, 0.3, 1.56]} />
        <meshStandardMaterial color="#7a5f3f" roughness={1} />
      </mesh>

      <mesh position={[0.5, -0.12, 0.45]} castShadow>
        <dodecahedronGeometry args={[0.16, 0]} />
        <meshStandardMaterial color="#8c8478" roughness={0.9} />
      </mesh>

      <mesh position={[0.82, -0.15, -0.42]} castShadow>
        <icosahedronGeometry args={[0.12, 0]} />
        <meshStandardMaterial color="#7d7568" roughness={0.9} />
      </mesh>

      <Plant position={[-0.9, -0.3, -0.52]} />
      <Plant position={[-0.68, -0.3, 0.54]} />
      <Plant position={[0.98, -0.18, 0.52]} />
    </group>
  );
}

function Plant({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh castShadow>
        <coneGeometry args={[0.13, 0.42, 8]} />
        <meshStandardMaterial color="#3f6b3a" roughness={0.9} />
      </mesh>
      <mesh position={[0.09, 0.03, 0.04]} rotation={[0, 0, -0.3]} castShadow>
        <coneGeometry args={[0.08, 0.3, 8]} />
        <meshStandardMaterial color="#4d7a44" roughness={0.9} />
      </mesh>
    </group>
  );
}

function BaskingLamp() {
  return (
    <group position={[1.02, 1.9, 0.35]}>
      <mesh position={[0, 0.6, 0]}>
        <cylinderGeometry args={[0.02, 0.02, 0.9, 8]} />
        <meshStandardMaterial color="#2b2a27" />
      </mesh>
      <mesh castShadow>
        <cylinderGeometry args={[0.16, 0.22, 0.18, 20]} />
        <meshStandardMaterial color="#3c3a35" metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position={[0, -0.16, 0]}>
        <sphereGeometry args={[0.1, 16, 12]} />
        <meshStandardMaterial color="#ffd9a0" emissive="#ffb45c" emissiveIntensity={2.2} />
      </mesh>
      <pointLight position={[0, -0.4, 0]} intensity={8} distance={4} color="#ffb45c" />
    </group>
  );
}

function Turtle({ onFeed }: { onFeed?: () => void }) {
  const group = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const turtle = group.current;
    if (!turtle) return;
    const t = clock.getElapsedTime();
    // 站在陆区表面（陆区顶面 y≈0.43），避免陷进底材看不见
    turtle.position.y = 0.5 + Math.sin(t * 1.15) * 0.006;
    turtle.rotation.y = Math.PI + 0.18 + Math.sin(t * 0.22) * 0.14;
    turtle.rotation.z = Math.sin(t * 0.9) * 0.012;
  });

  return (
    <group
      ref={group}
      position={[0.55, 0.5, 0.18]}
      scale={1.25}
      onClick={(event) => {
        event.stopPropagation();
        onFeed?.();
      }}
      onPointerOver={() => {
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = '';
      }}
    >
      {/* 龟壳 */}
      <mesh castShadow scale={[0.34, 0.17, 0.26]}>
        <sphereGeometry args={[1, 24, 16]} />
        <meshStandardMaterial color="#6e8b52" roughness={0.72} />
      </mesh>

      {/* 背甲顶面 */}
      <mesh position={[0, 0.05, 0]} scale={[0.26, 0.05, 0.19]}>
        <sphereGeometry args={[1, 24, 12]} />
        <meshStandardMaterial color="#6b8653" roughness={0.7} />
      </mesh>

      {/* 甲片分隔环 */}
      <mesh position={[0, 0.03, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.76, 1]}>
        <torusGeometry args={[0.19, 0.012, 8, 40]} />
        <meshStandardMaterial color="#425433" roughness={0.8} />
      </mesh>

      {/* 头 */}
      <mesh position={[0, 0.01, -0.3]} scale={[0.09, 0.075, 0.11]} castShadow>
        <sphereGeometry args={[1, 20, 14]} />
        <meshStandardMaterial color="#7d945e" roughness={0.8} />
      </mesh>

      {/* 眼睛 */}
      <mesh position={[0.045, 0.035, -0.37]}>
        <sphereGeometry args={[0.014, 10, 8]} />
        <meshStandardMaterial color="#1e1b16" roughness={0.4} />
      </mesh>
      <mesh position={[-0.045, 0.035, -0.37]}>
        <sphereGeometry args={[0.014, 10, 8]} />
        <meshStandardMaterial color="#1e1b16" roughness={0.4} />
      </mesh>

      {/* 四肢 */}
      <mesh position={[0.2, -0.02, -0.14]} scale={[0.07, 0.04, 0.09]} castShadow>
        <sphereGeometry args={[1, 14, 10]} />
        <meshStandardMaterial color="#7d945e" roughness={0.85} />
      </mesh>
      <mesh position={[-0.2, -0.02, -0.14]} scale={[0.07, 0.04, 0.09]} castShadow>
        <sphereGeometry args={[1, 14, 10]} />
        <meshStandardMaterial color="#7d945e" roughness={0.85} />
      </mesh>
      <mesh position={[0.2, -0.02, 0.14]} scale={[0.07, 0.04, 0.09]} castShadow>
        <sphereGeometry args={[1, 14, 10]} />
        <meshStandardMaterial color="#7d945e" roughness={0.85} />
      </mesh>
      <mesh position={[-0.2, -0.02, 0.14]} scale={[0.07, 0.04, 0.09]} castShadow>
        <sphereGeometry args={[1, 14, 10]} />
        <meshStandardMaterial color="#7d945e" roughness={0.85} />
      </mesh>

      {/* 尾 */}
      <mesh position={[0, 0, 0.3]} rotation={[Math.PI / 2, 0, 0]} scale={[0.5, 0.5, 0.5]}>
        <coneGeometry args={[0.035, 0.1, 8]} />
        <meshStandardMaterial color="#7d945e" roughness={0.85} />
      </mesh>
    </group>
  );
}
