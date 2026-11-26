import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { antialiasFor, dprFor, shadowsFor, type Quality } from '../lib/quality';
import { PerfProbe, type PerfStats } from './PerfProbe';

export type TurtleAction = 'idle' | 'eat' | 'walk' | 'bask';

interface TerrariumSceneProps {
  quality: Quality;
  onPerf: (stats: PerfStats) => void;
  onFeed?: () => void;
  species?: string;
  action?: TurtleAction;
}

interface TurtleStyle {
  shell: string;
  shellTop: string;
  rim: string;
  skin: string;
  dome: number;
  width: number;
  keels: boolean;
  margin: boolean;
  ear: string | null;
}

const TURTLE_STYLES: Record<string, TurtleStyle> = {
  mauremys_reevesii: {
    shell: '#6e8b52',
    shellTop: '#6b8653',
    rim: '#425433',
    skin: '#7d945e',
    dome: 0.17,
    width: 0.34,
    keels: true,
    margin: false,
    ear: null,
  },
  cuora_flavomarginata: {
    shell: '#5a412f',
    shellTop: '#4a3425',
    rim: '#e2b64c',
    skin: '#c9a55c',
    dome: 0.23,
    width: 0.32,
    keels: false,
    margin: true,
    ear: null,
  },
  trachemys_scripta: {
    shell: '#4f7f45',
    shellTop: '#54874a',
    rim: '#395c33',
    skin: '#5c8a4a',
    dome: 0.14,
    width: 0.36,
    keels: false,
    margin: false,
    ear: '#c0392b',
  },
};

export function TerrariumScene({
  quality,
  onPerf,
  onFeed,
  species = 'mauremys_reevesii',
  action = 'idle',
}: TerrariumSceneProps) {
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
      <Turtle species={species} action={action} onFeed={onFeed} />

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

      {/* 水陆过渡斜坡 */}
      <mesh position={[0.16, -0.28, -0.42]} rotation={[0, 0, 0.42]} receiveShadow>
        <boxGeometry args={[0.34, 0.05, 0.5]} />
        <meshStandardMaterial color="#8c8064" roughness={0.95} />
      </mesh>

      <mesh position={[0.5, -0.12, 0.45]} castShadow>
        <dodecahedronGeometry args={[0.16, 0]} />
        <meshStandardMaterial color="#8c8478" roughness={0.9} />
      </mesh>

      <mesh position={[0.82, -0.15, -0.42]} castShadow>
        <icosahedronGeometry args={[0.12, 0]} />
        <meshStandardMaterial color="#7d7568" roughness={0.9} />
      </mesh>

      <Hide position={[0.95, -0.23, -0.52]} />
      <Thermometer position={[-1.14, 0.18, 0.86]} />
      <UvbTube position={[-0.72, 0.62, 0]} />

      <Plant position={[-0.9, -0.3, -0.52]} />
      <Plant position={[-0.68, -0.3, 0.54]} />
      <Plant position={[0.98, -0.18, 0.52]} />
      <Plant position={[-0.2, -0.3, 0.62]} />
    </group>
  );
}

function Hide({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.26, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.4, 0.035, 0.32]} />
        <meshStandardMaterial color="#5a4a35" roughness={1} />
      </mesh>
      <mesh position={[0.18, 0.13, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.035, 0.26, 0.32]} />
        <meshStandardMaterial color="#4d3e2c" roughness={1} />
      </mesh>
      <mesh position={[-0.18, 0.13, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.035, 0.26, 0.32]} />
        <meshStandardMaterial color="#4d3e2c" roughness={1} />
      </mesh>
    </group>
  );
}

function Thermometer({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh>
        <boxGeometry args={[0.16, 0.24, 0.02]} />
        <meshStandardMaterial color="#f4f1e8" roughness={0.6} />
      </mesh>
      <mesh position={[-0.045, -0.02, 0.012]}>
        <boxGeometry args={[0.012, 0.14, 0.006]} />
        <meshStandardMaterial color="#b9433a" emissive="#8d2f28" emissiveIntensity={0.5} />
      </mesh>
      <mesh position={[0.02, 0.05, 0.012]}>
        <boxGeometry args={[0.05, 0.012, 0.006]} />
        <meshStandardMaterial color="#3f6b4f" />
      </mesh>
      <mesh position={[0.02, 0.015, 0.012]}>
        <boxGeometry args={[0.05, 0.012, 0.006]} />
        <meshStandardMaterial color="#7d7263" />
      </mesh>
    </group>
  );
}

function UvbTube({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.035, 0.035, 1.2, 12]} />
        <meshStandardMaterial
          color="#e7dcff"
          emissive="#b9a6ff"
          emissiveIntensity={1.4}
          roughness={0.4}
        />
      </mesh>
      <pointLight position={[0, -0.3, 0]} intensity={2.4} distance={3.2} color="#cdc0ff" />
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

function Turtle({
  species,
  action,
  onFeed,
}: {
  species: string;
  action: TurtleAction;
  onFeed?: () => void;
}) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const legs = useRef<(THREE.Mesh | null)[]>([]);

  const style = TURTLE_STYLES[species] ?? TURTLE_STYLES.mauremys_reevesii;

  useFrame(({ clock }, delta) => {
    const turtle = root.current;
    if (!turtle) return;
    const t = clock.getElapsedTime();
    const ease = Math.min(1, delta * 3.2);

    // 站在陆区表面（陆区顶面 y≈0.43），避免陷进底材看不见
    let targetX = 0.55;
    let targetZ = 0.18;
    let targetYaw = Math.PI + 0.18;
    let bob = Math.sin(t * 1.15) * 0.006;

    if (action === 'walk') {
      const phase = t * 0.55;
      targetX = 0.55 + Math.sin(phase) * 0.2;
      targetZ = 0.18 + Math.cos(phase * 0.8) * 0.36;
      const dx = Math.cos(phase);
      const dz = -Math.sin(phase * 0.8) * 0.8;
      targetYaw = Math.atan2(-dx, -dz);
      bob = Math.abs(Math.sin(t * 5)) * 0.01;
    } else if (action === 'eat') {
      targetYaw = Math.PI + 0.02;
      bob = Math.sin(t * 5) * 0.005;
    } else if (action === 'bask') {
      targetYaw = Math.PI - 0.3;
      bob = 0.024 + Math.sin(t * 0.8) * 0.004;
    }

    turtle.position.x += (targetX - turtle.position.x) * ease;
    turtle.position.z += (targetZ - turtle.position.z) * ease;
    turtle.position.y = 0.5 + bob;
    turtle.rotation.y += shortestAngle(targetYaw - turtle.rotation.y) * ease;

    if (body.current) {
      const targetTilt = action === 'bask' ? -0.14 : action === 'eat' ? 0.07 : 0;
      body.current.rotation.x += (targetTilt - body.current.rotation.x) * ease;
      body.current.rotation.z = Math.sin(t * 0.9) * 0.012;
    }

    if (head.current) {
      const h = head.current;
      let headZ = -0.3;
      let headY = 0.01;
      if (action === 'eat') {
        const bite = Math.max(0, Math.sin(t * 6));
        headZ = -0.3 - bite * 0.075;
        headY = 0.01 - bite * 0.03;
      } else if (action === 'bask') {
        headZ = -0.34;
        headY = 0.075;
      } else if (action === 'walk') {
        headZ = -0.3 + Math.sin(t * 4) * 0.012;
        headY = 0.012;
      }
      h.position.z += (headZ - h.position.z) * ease;
      h.position.y += (headY - h.position.y) * ease;
    }

    legs.current.forEach((leg, index) => {
      if (!leg) return;
      const target =
        action === 'walk' ? Math.sin(t * 6 + (index % 2 === 0 ? 0 : Math.PI)) * 0.55 : 0;
      leg.rotation.x += (target - leg.rotation.x) * ease;
    });
  });

  const legPositions: [number, number, number][] = [
    [0.2, -0.02, -0.14],
    [-0.2, -0.02, -0.14],
    [0.2, -0.02, 0.14],
    [-0.2, -0.02, 0.14],
  ];

  return (
    <group
      ref={root}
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
      <group ref={body}>
        {/* 龟壳 */}
        <mesh castShadow scale={[style.width, style.dome, 0.26]}>
          <sphereGeometry args={[1, 24, 16]} />
          <meshStandardMaterial color={style.shell} roughness={0.72} />
        </mesh>

        {/* 背甲顶面 */}
        <mesh position={[0, style.dome * 0.28, 0]} scale={[0.26, 0.05, 0.19]}>
          <sphereGeometry args={[1, 24, 12]} />
          <meshStandardMaterial color={style.shellTop} roughness={0.7} />
        </mesh>

        {/* 甲片分隔环 */}
        <mesh position={[0, 0.03, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.76, 1]}>
          <torusGeometry args={[style.margin ? 0.205 : 0.19, style.margin ? 0.02 : 0.012, 8, 40]} />
          <meshStandardMaterial color={style.rim} roughness={0.8} />
        </mesh>

        {/* 中华草龟的三条纵棱 */}
        {style.keels
          ? [-0.1, 0, 0.1].map((x) => (
              <mesh key={x} position={[x, style.dome * 0.86, 0]} scale={[0.025, 0.02, 0.26]}>
                <sphereGeometry args={[1, 12, 8]} />
                <meshStandardMaterial color={style.rim} roughness={0.85} />
              </mesh>
            ))
          : null}

        {/* 头 */}
        <group ref={head} position={[0, 0.01, -0.3]}>
          <mesh scale={[0.09, 0.075, 0.11]} castShadow>
            <sphereGeometry args={[1, 20, 14]} />
            <meshStandardMaterial color={style.skin} roughness={0.8} />
          </mesh>

          {/* 眼睛 */}
          <mesh position={[0.045, 0.035, -0.06]}>
            <sphereGeometry args={[0.014, 10, 8]} />
            <meshStandardMaterial color="#1e1b16" roughness={0.4} />
          </mesh>
          <mesh position={[-0.045, 0.035, -0.06]}>
            <sphereGeometry args={[0.014, 10, 8]} />
            <meshStandardMaterial color="#1e1b16" roughness={0.4} />
          </mesh>

          {/* 红耳龟的耳斑 */}
          {style.ear ? (
            <>
              <mesh position={[0.075, 0.045, -0.02]} rotation={[0, 0.3, 0]}>
                <sphereGeometry args={[0.022, 12, 8]} />
                <meshStandardMaterial color={style.ear} roughness={0.6} />
              </mesh>
              <mesh position={[-0.075, 0.045, -0.02]} rotation={[0, -0.3, 0]}>
                <sphereGeometry args={[0.022, 12, 8]} />
                <meshStandardMaterial color={style.ear} roughness={0.6} />
              </mesh>
            </>
          ) : null}
        </group>

        {/* 四肢 */}
        {legPositions.map((position, index) => (
          <mesh
            key={position.join(',')}
            ref={(node) => {
              legs.current[index] = node;
            }}
            position={position}
            scale={[0.07, 0.04, 0.09]}
            castShadow
          >
            <sphereGeometry args={[1, 14, 10]} />
            <meshStandardMaterial color={style.skin} roughness={0.85} />
          </mesh>
        ))}

        {/* 尾 */}
        <mesh position={[0, 0, 0.3]} rotation={[Math.PI / 2, 0, 0]} scale={[0.5, 0.5, 0.5]}>
          <coneGeometry args={[0.035, 0.1, 8]} />
          <meshStandardMaterial color={style.skin} roughness={0.85} />
        </mesh>
      </group>
    </group>
  );
}

function shortestAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
