import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { antialiasFor, dprFor, shadowsFor, type Quality } from '../lib/quality';
import { PerfProbe, type PerfStats } from './PerfProbe';
import { Turtle } from './TurtleModel';

export type TurtleAction = 'idle' | 'eat' | 'walk' | 'bask';
export type TerrariumKit =
  | 'aquatic'
  | 'rainforest'
  | 'marsh'
  | 'desert'
  | 'stream'
  | 'nursery';
export type CameraFocus = 'wide' | 'closeup';

/** 装饰物摆放：坐标位于箱体本地空间。 */
export interface DecorItem {
  key: string;
  x: number;
  z: number;
  rot: number;
}

/** 由根代码推导出的外观参数；未连接内核时传 null 使用物种默认外观。 */
export interface GenomeLook {
  pattern: string;
  hue: number;
  saturation: number;
  lightness: number;
  extraScute: boolean;
  albino: boolean;
  sizeFactor: number;
  growthRing: number;
  shellRoundness?: number;
  seamAlignment?: number;
}

interface TerrariumSceneProps {
  quality: Quality;
  onPerf: (stats: PerfStats) => void;
  onFeed?: () => void;
  species?: string;
  action?: TurtleAction;
  kit?: TerrariumKit;
  petVisible?: boolean;
  genome?: GenomeLook | null;
  focus?: CameraFocus;
  decor?: DecorItem[];
  /** 0–100，成长度决定体长与生命阶段 */
  growth?: number;
  /** 0–100，健康度影响姿态与甲色 */
  health?: number;
  /** 玩家选择的建模风格 id */
  modelStyle?: string;
}

interface KitStyle {
  background: string;
  fogNear: number;
  fogFar: number;
  glass: string;
  glassOpacity: number;
  substrate: string;
  water: string | null;
  moss: string | null;
  rock: string;
  plant: string;
  lamp: string;
  tall: number;
}

const KIT_STYLES: Record<TerrariumKit, KitStyle> = {
  aquatic: {
    background: '#161a15',
    fogNear: 7,
    fogFar: 14,
    glass: '#a9d6e5',
    glassOpacity: 0.16,
    substrate: '#5b462e',
    water: '#3f7f93',
    moss: null,
    rock: '#7d7568',
    plant: '#3f6b3a',
    lamp: '#ffb45c',
    tall: 1.3,
  },
  rainforest: {
    background: '#101710',
    fogNear: 6.5,
    fogFar: 13,
    glass: '#b8d9c4',
    glassOpacity: 0.14,
    substrate: '#3f3122',
    water: '#4f8296',
    moss: '#4c6b34',
    rock: '#6a5238',
    plant: '#3f6b3a',
    lamp: '#ffcf8a',
    tall: 1.5,
  },
  marsh: {
    background: '#121710',
    fogNear: 6.5,
    fogFar: 13,
    glass: '#a8cbb0',
    glassOpacity: 0.16,
    substrate: '#4a4128',
    water: '#557a52',
    moss: '#5d7a3a',
    rock: '#6f6a52',
    plant: '#4f7a3c',
    lamp: '#ffe0a0',
    tall: 1.34,
  },
  desert: {
    background: '#1c1710',
    fogNear: 8,
    fogFar: 15,
    glass: '#d9c9a4',
    glassOpacity: 0.12,
    substrate: '#b08a55',
    water: null,
    moss: null,
    rock: '#9a805c',
    plant: '#8a7a3f',
    lamp: '#ffc46a',
    tall: 1.14,
  },
  stream: {
    background: '#101619',
    fogNear: 7,
    fogFar: 14,
    glass: '#a9d9e2',
    glassOpacity: 0.15,
    substrate: '#4b4a42',
    water: '#4f8fa0',
    moss: '#4a6b3c',
    rock: '#7e827c',
    plant: '#3d6b46',
    lamp: '#dbeeff',
    tall: 1.26,
  },
  nursery: {
    background: '#1a1b17',
    fogNear: 7,
    fogFar: 13,
    glass: '#cfe0cf',
    glassOpacity: 0.18,
    substrate: '#6b5a3f',
    water: '#5d8b93',
    moss: '#6b8a44',
    rock: '#8a8272',
    plant: '#4d7a44',
    lamp: '#ffe6b8',
    tall: 1.06,
  },
};

export function TerrariumScene({
  quality,
  onPerf,
  onFeed,
  species = 'mauremys_reevesii',
  action = 'idle',
  kit = 'aquatic',
  petVisible = true,
  genome = null,
  focus = 'wide',
  decor = [],
  growth = 100,
  health = 100,
  modelStyle = 'classic',
}: TerrariumSceneProps) {
  const style = KIT_STYLES[kit] ?? KIT_STYLES.aquatic;
  const background = style.background;
  const fogNear = style.fogNear;
  const fogFar = style.fogFar;

  return (
    <Canvas
      dpr={dprFor(quality)}
      shadows={shadowsFor(quality)}
      camera={{ position: [2.9, 2.0, 3.45], fov: 40 }}
      gl={{ antialias: antialiasFor(quality), powerPreference: 'high-performance' }}
    >
      <color attach="background" args={[background]} />
      <fog attach="fog" args={[background, fogNear, fogFar]} />

      <ambientLight intensity={0.68} />
      <hemisphereLight args={['#dfe9ff', '#4a3a28', 0.45]} />
      <directionalLight
        position={[3.5, 5.5, 2.5]}
        intensity={1.35}
        castShadow={shadowsFor(quality)}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <directionalLight position={[-3.2, 2.4, -2.6]} intensity={0.55} color="#cfe6ff" />
      {/* 正面补光：避免头颈陷入死角，保持角色可读 */}
      <pointLight position={[2.4, 1.9, 3.4]} intensity={2.6} distance={7} color="#fff1d6" />
      <BaskingLamp color={style.lamp} />

      <Table />
      <Terrarium kit={kit} decor={decor} />
      {petVisible ? (
        <Turtle
          species={species}
          action={action}
          onFeed={onFeed}
          genome={genome}
          kit={kit}
          growth={growth}
          health={health}
          modelStyle={modelStyle}
        />
      ) : null}

      <OrbitControls
        makeDefault
        target={[0.2, 0.7, 0.15]}
        enablePan={false}
        minDistance={1.2}
        maxDistance={6.5}
        minPolarAngle={0.35}
        maxPolarAngle={Math.PI / 2 - 0.06}
      />
      <CameraRig focus={focus} />

      <PerfProbe onSample={onPerf} />
    </Canvas>
  );
}

/** 全景 / 微距两档机位，切换时平滑过渡，之后交还给环绕控制。 */
function CameraRig({ focus }: { focus: CameraFocus }) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as unknown as {
    target: THREE.Vector3;
    update: () => void;
  } | null;

  const preset = useMemo(
    () =>
      focus === 'closeup'
        ? {
            position: new THREE.Vector3(1.42, 1.02, 1.62),
            target: new THREE.Vector3(0.55, 0.62, 0.18),
          }
        : {
            position: new THREE.Vector3(2.9, 2.0, 3.45),
            target: new THREE.Vector3(0.2, 0.7, 0.15),
          },
    [focus],
  );

  const from = useRef(new THREE.Vector3());
  const fromTarget = useRef(new THREE.Vector3());
  const progress = useRef(1);
  const lastFocus = useRef(focus);

  useFrame((_, delta) => {
    if (!controls) return;
    if (lastFocus.current !== focus) {
      lastFocus.current = focus;
      from.current.copy(camera.position);
      fromTarget.current.copy(controls.target);
      progress.current = 0;
    }
    if (progress.current >= 1) return;

    progress.current = Math.min(1, progress.current + delta / 0.85);
    const t = progress.current;
    const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    camera.position.lerpVectors(from.current, preset.position, eased);
    controls.target.lerpVectors(fromTarget.current, preset.target, eased);
    controls.update();
  });

  return null;
}

function Table() {
  return (
    <mesh position={[0, -0.06, 0]} receiveShadow>
      <cylinderGeometry args={[2.2, 2.3, 0.12, 64]} />
      <meshStandardMaterial color="#332e27" roughness={0.95} />
    </mesh>
  );
}

function Terrarium({ kit, decor }: { kit: TerrariumKit; decor: DecorItem[] }) {
  if (kit === 'rainforest') return <RainforestTerrarium decor={decor} />;
  if (kit !== 'aquatic') return <VariantTerrarium kit={kit} decor={decor} />;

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

      {/* 底材：contact 标记供龟的接触射线采样 */}
      <mesh position={[0, -0.51, 0]} receiveShadow userData={{ contact: 'ground' }}>
        <boxGeometry args={[2.3, 0.22, 1.6]} />
        <meshStandardMaterial color="#5b462e" roughness={1} />
      </mesh>

      {/* 水区：水面略低于陆区，模拟真实水岸高差 */}
      <mesh position={[-0.55, -0.42, 0]} renderOrder={1} userData={{ contact: 'water' }}>
        <boxGeometry args={[1.15, 0.34, 1.56]} />
        <meshPhysicalMaterial
          color="#3f7f93"
          transparent
          opacity={0.55}
          roughness={0.15}
          depthWrite={false}
        />
      </mesh>

      {/* 陆区 */}
      <mesh position={[0.62, -0.38, 0]} receiveShadow userData={{ contact: 'ground' }}>
        <boxGeometry args={[1.0, 0.3, 1.56]} />
        <meshStandardMaterial color="#7a5f3f" roughness={1} />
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
      <Plant position={[-0.58, -0.3, 0.68]} />

      <DecorLayer items={decor} baseY={-0.27} />
    </group>
  );
}

/**
 * 第 2 套生态箱套件：雨林型。更深的腐殖土、苔藓、藤蔓与大型蕨类，
 * 搭配小型水碟代替泳区，适配黄缘、三线等半水栖/陆栖物种。
 */
function RainforestTerrarium({ decor }: { decor: DecorItem[] }) {
  return (
    <group position={[0, 0.66, 0]}>
      {/* 玻璃缸体：更高、更方正，顶部留出灯架空间 */}
      <mesh>
        <boxGeometry args={[2.3, 1.5, 1.7]} />
        <meshPhysicalMaterial
          color="#b8d9c4"
          transparent
          opacity={0.14}
          roughness={0.06}
          metalness={0}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* 排水层 */}
      <mesh position={[0, -0.6, 0]} receiveShadow>
        <boxGeometry args={[2.22, 0.1, 1.62]} />
        <meshStandardMaterial color="#5d5346" roughness={1} />
      </mesh>

      {/* 腐殖土 */}
      <mesh position={[0, -0.48, 0]} receiveShadow userData={{ contact: 'ground' }}>
        <boxGeometry args={[2.2, 0.24, 1.6]} />
        <meshStandardMaterial color="#3f3122" roughness={1} />
      </mesh>

      {/* 苔藓层：分块铺，避免整片纯色 */}
      {[
        [-0.7, 0.22],
        [-0.1, -0.28],
        [0.55, 0.35],
        [0.9, -0.1],
      ].map(([x, z]) => (
        <mesh
          key={`${x}-${z}`}
          position={[x, -0.34, z]}
          receiveShadow
          userData={{ contact: 'ground' }}
        >
          <boxGeometry args={[0.52, 0.05, 0.42]} />
          <meshStandardMaterial color="#4c6b34" roughness={1} />
        </mesh>
      ))}

      {/* 沉木：两段交错的圆柱 */}
      <group position={[-0.32, -0.18, -0.2]} rotation={[0, 0.5, 0.35]}>
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[0.09, 0.12, 1.35, 12]} />
          <meshStandardMaterial color="#5a4632" roughness={0.95} />
        </mesh>
        <mesh position={[0.28, 0.16, 0.12]} rotation={[0, 0, 1.1]} castShadow>
          <cylinderGeometry args={[0.06, 0.075, 0.7, 10]} />
          <meshStandardMaterial color="#4d3c2b" roughness={1} />
        </mesh>
      </group>

      {/* 树皮躲避 */}
      <group position={[0.78, -0.28, -0.5]} rotation={[0, -0.35, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.19, 0.2, 0.5, 14, 1, true, 0, Math.PI]} />
          <meshStandardMaterial color="#6a5238" roughness={1} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* 水碟 */}
      <mesh position={[-0.78, -0.29, 0.42]} receiveShadow userData={{ contact: 'ground' }}>
        <cylinderGeometry args={[0.27, 0.23, 0.1, 24]} />
        <meshStandardMaterial color="#8a7a5f" roughness={0.9} />
      </mesh>
      <mesh position={[-0.78, -0.235, 0.42]} userData={{ contact: 'water' }}>
        <cylinderGeometry args={[0.22, 0.22, 0.02, 24]} />
        <meshPhysicalMaterial color="#4f8296" transparent opacity={0.65} roughness={0.1} />
      </mesh>

      <Fern position={[-0.88, -0.33, -0.55]} scale={1.15} />
      <Fern position={[-0.9, -0.33, 0.16]} scale={0.9} />
      <Fern position={[1.05, -0.3, -0.35]} scale={0.75} />
      <Plant position={[-1.02, -0.33, 0.2]} />
      <Plant position={[0.02, -0.33, -0.62]} />

      {/* 背景藤蔓 */}
      <mesh position={[-1.06, 0.32, -0.2]} rotation={[0, 0, 0.12]}>
        <cylinderGeometry args={[0.012, 0.012, 1.5, 6]} />
        <meshStandardMaterial color="#3f5a30" roughness={0.9} />
      </mesh>
      <mesh position={[-0.96, 0.42, 0.28]} rotation={[0.2, 0, -0.08]}>
        <cylinderGeometry args={[0.01, 0.01, 1.2, 6]} />
        <meshStandardMaterial color="#456334" roughness={0.9} />
      </mesh>

      <Thermometer position={[-1.1, 0.34, 0.8]} />
      <UvbTube position={[-0.5, 0.78, 0]} />

      <DecorLayer items={decor} baseY={-0.34} />
    </group>
  );
}

/**
 * 其余四套箱：沼泽 / 沙漠 / 溪流 / 保育。共用结构与材质，只替换底床、
 * 水区、植被和灯具色调，保证 6 套件在低配下也能稳定 60 帧。
 */
function VariantTerrarium({ kit, decor }: { kit: TerrariumKit; decor: DecorItem[] }) {
  const style = KIT_STYLES[kit];
  const desert = kit === 'desert';
  const shallow = kit !== 'aquatic' && kit !== 'rainforest';
  const floor = -style.tall / 2;

  return (
    <group position={[0, 0.66, 0]}>
      <mesh>
        <boxGeometry args={[2.4, style.tall, 1.7]} />
        <meshPhysicalMaterial
          color={style.glass}
          transparent
          opacity={style.glassOpacity}
          roughness={0.06}
          metalness={0}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      <mesh position={[0, floor + 0.09, 0]} receiveShadow userData={{ contact: 'ground' }}>
        <boxGeometry args={[2.3, 0.18, 1.6]} />
        <meshStandardMaterial color={style.substrate} roughness={1} />
      </mesh>

      {style.water ? (
        <mesh
          position={[-0.58, floor + (shallow ? 0.12 : 0.05), 0]}
          renderOrder={1}
          userData={{ contact: 'water' }}
        >
          <boxGeometry args={[1.18, shallow ? 0.18 : 0.32, 1.56]} />
          <meshPhysicalMaterial
            color={style.water}
            transparent
            opacity={0.55}
            roughness={0.12}
            depthWrite={false}
          />
        </mesh>
      ) : null}

      <mesh position={[0.62, floor + 0.16, 0]} receiveShadow userData={{ contact: 'ground' }}>
        <boxGeometry args={[1.0, 0.14, 1.56]} />
        <meshStandardMaterial color={desert ? '#c9a66a' : style.substrate} roughness={1} />
      </mesh>

      {(
        [
          [-0.88, 0.52, 0.16],
          [0.96, -0.44, 0.13],
          [0.3, 0.6, 0.1],
        ] as const
      ).map(([x, z, radius], index) => (
        <mesh key={`rock-${index}`} position={[x, floor + 0.16, z]} castShadow>
          <icosahedronGeometry args={[radius, 0]} />
          <meshStandardMaterial color={style.rock} roughness={0.95} />
        </mesh>
      ))}

      {!desert
        ? [0, 1, 2, 3].map((index) => (
            <mesh
              key={`reed-${index}`}
              position={[
                -0.95 + index * 0.09,
                floor + 0.42,
                -0.52 + index * 0.07,
              ]}
              rotation={[0.08, index * 0.4, 0.06 - index * 0.03]}
              castShadow
            >
              <cylinderGeometry args={[0.012, 0.016, 0.72 + index * 0.06, 6]} />
              <meshStandardMaterial color={style.plant} roughness={0.9} />
            </mesh>
          ))
        : null}

      <Hide position={[0.82, floor + 0.17, -0.48]} />

      {style.water ? (
        <>
          <mesh position={[-0.82, floor + 0.16, 0.42]} receiveShadow userData={{ contact: 'ground' }}>
            <cylinderGeometry args={[0.24, 0.2, 0.08, 20]} />
            <meshStandardMaterial color={style.rock} roughness={0.9} />
          </mesh>
          <mesh position={[-0.82, floor + 0.205, 0.42]} userData={{ contact: 'water' }}>
            <cylinderGeometry args={[0.2, 0.2, 0.015, 20]} />
            <meshPhysicalMaterial
              color={style.water}
              transparent
              opacity={0.7}
              roughness={0.1}
            />
          </mesh>
        </>
      ) : null}

      <Fern position={[-0.9, floor + 0.2, 0.06]} scale={desert ? 0.5 : 0.8} />
      <Plant position={[1.0, floor + 0.2, 0.46]} />
      <Thermometer position={[-1.12, 0.18, 0.82]} />
      <UvbTube position={[-0.5, style.tall / 2 - 0.12, 0]} />

      <DecorLayer items={decor} baseY={floor + 0.24} />
    </group>
  );
}

function DecorLayer({ items, baseY }: { items: DecorItem[]; baseY: number }) {
  return (
    <>
      {items.map((item) => (
        <DecorPiece key={`${item.key}-${item.x}-${item.z}`} item={item} baseY={baseY} />
      ))}
    </>
  );
}

function DecorPiece({ item, baseY }: { item: DecorItem; baseY: number }) {
  switch (item.key) {
    case 'rock':
      return (
        <mesh position={[item.x, baseY + 0.09, item.z]} rotation={[0, item.rot, 0]} castShadow>
          <icosahedronGeometry args={[0.14, 0]} />
          <meshStandardMaterial color="#8b8478" roughness={0.95} />
        </mesh>
      );
    case 'driftwood':
      return (
        <mesh
          position={[item.x, baseY + 0.08, item.z]}
          rotation={[0.12, item.rot, Math.PI / 2.4]}
          castShadow
        >
          <cylinderGeometry args={[0.055, 0.075, 0.62, 10]} />
          <meshStandardMaterial color="#5a4632" roughness={0.95} />
        </mesh>
      );
    case 'plant':
      return <Plant position={[item.x, baseY, item.z]} />;
    case 'hide':
      return <Hide position={[item.x, baseY, item.z]} />;
    case 'dish':
      return (
        <group position={[item.x, baseY, item.z]}>
          <mesh receiveShadow>
            <cylinderGeometry args={[0.2, 0.17, 0.07, 18]} />
            <meshStandardMaterial color="#8a7a5f" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.045, 0]}>
            <cylinderGeometry args={[0.16, 0.16, 0.012, 18]} />
            <meshPhysicalMaterial color="#4f8296" transparent opacity={0.7} roughness={0.1} />
          </mesh>
        </group>
      );
    default:
      return null;
  }
}

function Fern({
  position,
  scale = 1,
}: {
  position: [number, number, number];
  scale?: number;
}) {
  return (
    <group position={position} scale={scale}>
      {Array.from({ length: 7 }, (_, index) => {
        const angle = (Math.PI * 2 * index) / 7;
        return (
          <mesh
            key={angle}
            position={[Math.cos(angle) * 0.06, 0.2, Math.sin(angle) * 0.06]}
            rotation={[Math.cos(angle) * 0.6, angle, Math.sin(angle) * 0.6]}
            castShadow
          >
            <coneGeometry args={[0.05, 0.46, 5]} />
            <meshStandardMaterial color={index % 2 === 0 ? '#3f6b3a' : '#56854a'} roughness={0.9} />
          </mesh>
        );
      })}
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
      {[0, 1.4, 2.8, 4.2].map((angle, index) => (
        <mesh
          key={angle}
          position={[Math.cos(angle) * 0.07, 0, Math.sin(angle) * 0.07]}
          rotation={[Math.cos(angle) * 0.28, angle, Math.sin(angle) * 0.28]}
          castShadow
        >
          <coneGeometry args={[0.045, 0.34 + index * 0.03, 6]} />
          <meshStandardMaterial color={index % 2 === 0 ? '#3f6b3a' : '#4d7a44'} roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

function BaskingLamp({ color = '#ffb45c' }: { color?: string }) {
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
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={2.2} />
      </mesh>
      <pointLight position={[0, -0.4, 0]} intensity={6} distance={4} color={color} />
    </group>
  );
}

