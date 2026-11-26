import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { antialiasFor, dprFor, shadowsFor, type Quality } from '../lib/quality';
import { PerfProbe, type PerfStats } from './PerfProbe';

export type TurtleAction = 'idle' | 'eat' | 'walk' | 'bask';
export type TerrariumKit = 'aquatic' | 'rainforest';

interface TerrariumSceneProps {
  quality: Quality;
  onPerf: (stats: PerfStats) => void;
  onFeed?: () => void;
  species?: string;
  action?: TurtleAction;
  kit?: TerrariumKit;
  petVisible?: boolean;
}

interface TurtleStyle {
  shell: string;
  rim: string;
  skin: string;
  belly: string;
  dome: number;
  width: number;
  keels: boolean;
  margin: boolean;
  ear: string | null;
}

interface ShellPalette {
  base: string;
  plateA: string;
  plateB: string;
  seam: string;
  accent: string;
  stripes: boolean;
  rings: boolean;
}

const TURTLE_STYLES: Record<string, TurtleStyle> = {
  mauremys_reevesii: {
    shell: '#7fa05a',
    rim: '#d8c15c',
    skin: '#8aac5c',
    belly: '#f0e3b6',
    dome: 0.22,
    width: 0.34,
    keels: true,
    margin: false,
    ear: null,
  },
  cuora_flavomarginata: {
    shell: '#5b3f2b',
    rim: '#f0c75a',
    skin: '#dfb95f',
    belly: '#f6e7bb',
    dome: 0.28,
    width: 0.33,
    keels: false,
    margin: true,
    ear: null,
  },
  cuora_trifasciata: {
    shell: '#4a2f22',
    rim: '#e8c25a',
    skin: '#c99a52',
    belly: '#f2e2b0',
    dome: 0.28,
    width: 0.34,
    keels: true,
    margin: true,
    ear: null,
  },
  trachemys_scripta: {
    shell: '#4f8a46',
    rim: '#d9e06a',
    skin: '#74b45f',
    belly: '#f1ecc0',
    dome: 0.18,
    width: 0.36,
    keels: false,
    margin: false,
    ear: '#d23c2f',
  },
  chelydra_serpentina: {
    shell: '#5a4c37',
    rim: '#8f7a55',
    skin: '#6f6350',
    belly: '#d9cba6',
    dome: 0.16,
    width: 0.4,
    keels: true,
    margin: false,
    ear: null,
  },
  graptemys_geographica: {
    shell: '#5a6b3b',
    rim: '#d6cf72',
    skin: '#7c8d54',
    belly: '#eee6bd',
    dome: 0.17,
    width: 0.36,
    keels: true,
    margin: false,
    ear: null,
  },
  sternotherus_odoratus: {
    shell: '#4a3f2d',
    rim: '#a08a5e',
    skin: '#6b5a42',
    belly: '#e3d3ae',
    dome: 0.22,
    width: 0.3,
    keels: true,
    margin: false,
    ear: null,
  },
  testudo_hermanni: {
    shell: '#7a6a34',
    rim: '#cbb85e',
    skin: '#8f8a55',
    belly: '#e9dfb8',
    dome: 0.3,
    width: 0.36,
    keels: false,
    margin: false,
    ear: null,
  },
  centrochelys_sulcata: {
    shell: '#b08a4f',
    rim: '#d8bd83',
    skin: '#c9ae7c',
    belly: '#e8d8b0',
    dome: 0.34,
    width: 0.42,
    keels: false,
    margin: true,
    ear: null,
  },
  astrochelys_radiata: {
    shell: '#3f3a2a',
    rim: '#f2c94c',
    skin: '#c7a95c',
    belly: '#f4e6b8',
    dome: 0.32,
    width: 0.38,
    keels: false,
    margin: false,
    ear: null,
  },
};

const SHELL_PALETTES: Record<string, ShellPalette> = {
  mauremys_reevesii: {
    base: '#527636',
    plateA: '#7fae52',
    plateB: '#6c9c45',
    seam: '#20351a',
    accent: '#e0cb63',
    stripes: false,
    rings: true,
  },
  cuora_flavomarginata: {
    base: '#3f2a1c',
    plateA: '#67492f',
    plateB: '#513722',
    seam: '#150e09',
    accent: '#f0c75a',
    stripes: false,
    rings: false,
  },
  trachemys_scripta: {
    base: '#3c7237',
    plateA: '#63a854',
    plateB: '#4f9046',
    seam: '#173a19',
    accent: '#e2e878',
    stripes: true,
    rings: false,
  },
  cuora_trifasciata: {
    base: '#33201a',
    plateA: '#553728',
    plateB: '#42291d',
    seam: '#120b08',
    accent: '#e8c25a',
    stripes: false,
    rings: false,
  },
  chelydra_serpentina: {
    base: '#3f3426',
    plateA: '#5b4c37',
    plateB: '#4b3e2c',
    seam: '#1a140d',
    accent: '#8f7a55',
    stripes: false,
    rings: false,
  },
  graptemys_geographica: {
    base: '#41522f',
    plateA: '#5d7140',
    plateB: '#4c5e35',
    seam: '#1c2615',
    accent: '#d6cf72',
    stripes: true,
    rings: false,
  },
  sternotherus_odoratus: {
    base: '#332b1e',
    plateA: '#4b3f2d',
    plateB: '#3d3324',
    seam: '#14100a',
    accent: '#a08a5e',
    stripes: false,
    rings: false,
  },
  testudo_hermanni: {
    base: '#5a4f22',
    plateA: '#7a6a34',
    plateB: '#6a5c2c',
    seam: '#241f0d',
    accent: '#cbb85e',
    stripes: false,
    rings: true,
  },
  centrochelys_sulcata: {
    base: '#8a6a35',
    plateA: '#b08a4f',
    plateB: '#9a7843',
    seam: '#3a2c15',
    accent: '#d8bd83',
    stripes: false,
    rings: true,
  },
  astrochelys_radiata: {
    base: '#2c281c',
    plateA: '#3f3a2a',
    plateB: '#353020',
    seam: '#100e08',
    accent: '#f2c94c',
    stripes: true,
    rings: false,
  },
};

const shellTextures = new Map<string, THREE.CanvasTexture>();
let shellBumpTexture: THREE.CanvasTexture | null = null;
let skinBumpTexture: THREE.CanvasTexture | null = null;

const SCUTE_RADIUS = 92;

/** 六边形甲片密铺（允许越界），保证整个甲面都被甲片覆盖，不露底色。 */
function scuteCenters(): [number, number][] {
  const centers: [number, number][] = [];
  const stepX = SCUTE_RADIUS * 1.5;
  const stepY = SCUTE_RADIUS * Math.sqrt(3);
  for (let row = -1; row <= 4; row += 1) {
    for (let col = -1; col <= 4; col += 1) {
      centers.push([
        col * stepX + (row % 2 === 0 ? 0 : stepX / 2),
        row * stepY * 0.98,
      ]);
    }
  }
  return centers;
}

/** 甲壳凹凸：甲片凸起、缝隙凹陷，配合贴图让块面有真实厚度。 */
function makeShellBump(): THREE.CanvasTexture | null {
  if (shellBumpTexture) return shellBumpTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#4a4a4a';
  ctx.fillRect(0, 0, 512, 512);

  scuteCenters().forEach(([cx, cy]) => {
    const plate = ctx.createRadialGradient(cx, cy, 6, cx, cy, SCUTE_RADIUS);
    plate.addColorStop(0, '#dcdcdc');
    plate.addColorStop(0.7, '#b0b0b0');
    plate.addColorStop(1, '#505050');
    ctx.fillStyle = plate;
    hexPath(ctx, cx, cy, SCUTE_RADIUS * 0.94);
    ctx.fill();
  });

  const texture = new THREE.CanvasTexture(canvas);
  shellBumpTexture = texture;
  return texture;
}

/** 皮肤凹凸：细碎鳞点，近看有皮革质感。 */
function makeSkinBump(): THREE.CanvasTexture | null {
  if (skinBumpTexture) return skinBumpTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#9a9a9a';
  ctx.fillRect(0, 0, 256, 256);
  for (let index = 0; index < 2600; index += 1) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const radius = 1 + Math.random() * 2.4;
    ctx.fillStyle = Math.random() > 0.45 ? 'rgba(220,220,220,0.55)' : 'rgba(90,90,90,0.45)';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  skinBumpTexture = texture;
  return texture;
}

function hexPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number) {
  ctx.beginPath();
  for (let index = 0; index < 6; index += 1) {
    const angle = (Math.PI / 3) * index + Math.PI / 6;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius * 0.9;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** 用 Canvas 画一张甲壳贴图：分块甲片 + 缝隙 + 高光，营造宝可梦 UNITE 式的风格化质感。 */
function makeShellTexture(species: string): THREE.CanvasTexture | null {
  const cached = shellTextures.get(species);
  if (cached) return cached;

  const palette = SHELL_PALETTES[species] ?? SHELL_PALETTES.mauremys_reevesii;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = palette.base;
  ctx.fillRect(0, 0, 512, 512);

  const glow = ctx.createRadialGradient(256, 190, 30, 256, 240, 330);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.12)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 512, 512);

  if (palette.stripes) {
    ctx.strokeStyle = 'rgba(217, 224, 106, 0.5)';
    ctx.lineWidth = 5;
    for (let index = 0; index < 24; index += 1) {
      const angle = (Math.PI * 2 * index) / 24;
      ctx.beginPath();
      ctx.moveTo(256, 256);
      ctx.lineTo(256 + Math.cos(angle) * 340, 256 + Math.sin(angle) * 340);
      ctx.stroke();
    }
  }

  // 密铺甲片：先全部填色，再统一描缝，避免后画的甲片盖住缝隙
  const centers = scuteCenters();

  centers.forEach(([cx, cy], index) => {
    hexPath(ctx, cx, cy, SCUTE_RADIUS);
    ctx.fillStyle = index % 2 === 0 ? palette.plateA : palette.plateB;
    ctx.fill();
  });

  centers.forEach(([cx, cy], index) => {
    // 每块甲片内侧一道柔和渐亮，读起来像鼓起的角质
    const sheen = ctx.createRadialGradient(cx - 20, cy - 24, 8, cx, cy, SCUTE_RADIUS);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    hexPath(ctx, cx, cy, SCUTE_RADIUS);
    ctx.fill();

    if (palette.rings) {
      ctx.strokeStyle = 'rgba(224, 203, 99, 0.35)';
      ctx.lineWidth = 4;
      for (let ring = 1; ring <= 2; ring += 1) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, 24 * ring, 18 * ring, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    hexPath(ctx, cx, cy, SCUTE_RADIUS);
    ctx.strokeStyle = palette.seam;
    ctx.lineWidth = index % 2 === 0 ? 7 : 6;
    ctx.stroke();
  });

  ctx.strokeStyle = palette.accent;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, 494, 494);
  ctx.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  shellTextures.set(species, texture);
  return texture;
}

export function TerrariumScene({
  quality,
  onPerf,
  onFeed,
  species = 'mauremys_reevesii',
  action = 'idle',
  kit = 'aquatic',
  petVisible = true,
}: TerrariumSceneProps) {
  const background = kit === 'rainforest' ? '#101710' : '#161a15';
  const fogNear = kit === 'rainforest' ? 6.5 : 7;
  const fogFar = kit === 'rainforest' ? 13 : 14;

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
      <BaskingLamp />

      <Table />
      <Terrarium kit={kit} />
      {petVisible ? <Turtle species={species} action={action} onFeed={onFeed} /> : null}

      <OrbitControls
        makeDefault
        target={[0.2, 0.7, 0.15]}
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

function Terrarium({ kit }: { kit: TerrariumKit }) {
  if (kit === 'rainforest') return <RainforestTerrarium />;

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

/**
 * 第 2 套生态箱套件：雨林型。更深的腐殖土、苔藓、藤蔓与大型蕨类，
 * 搭配小型水碟代替泳区，适配黄缘、三线等半水栖/陆栖物种。
 */
function RainforestTerrarium() {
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
      <mesh position={[0, -0.48, 0]} receiveShadow>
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
        <mesh key={`${x}-${z}`} position={[x, -0.34, z]} receiveShadow>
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
      <mesh position={[-0.78, -0.29, 0.42]} receiveShadow>
        <cylinderGeometry args={[0.27, 0.23, 0.1, 24]} />
        <meshStandardMaterial color="#8a7a5f" roughness={0.9} />
      </mesh>
      <mesh position={[-0.78, -0.235, 0.42]}>
        <cylinderGeometry args={[0.22, 0.22, 0.02, 24]} />
        <meshPhysicalMaterial color="#4f8296" transparent opacity={0.65} roughness={0.1} />
      </mesh>

      <Fern position={[-0.88, -0.33, -0.55]} scale={1.15} />
      <Fern position={[0.36, -0.33, 0.5]} scale={0.9} />
      <Fern position={[1.0, -0.3, 0.5]} scale={0.75} />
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
    </group>
  );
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
      <pointLight position={[0, -0.4, 0]} intensity={6} distance={4} color="#ffb45c" />
    </group>
  );
}

/**
 * 宝可梦 UNITE 式风格化龟：头身比放大、甲片贴图 + 清漆高光、夸张大眼与高光点、
 * 粗壮四肢与爪尖，整体保持一个清晰有力的剪影。
 */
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
  const shellMap = useMemo(() => makeShellTexture(species), [species]);
  const shellBump = useMemo(() => makeShellBump(), []);
  const skinBump = useMemo(() => makeSkinBump(), []);

  useFrame(({ clock }, delta) => {
    const turtle = root.current;
    if (!turtle) return;
    const t = clock.getElapsedTime();
    const ease = Math.min(1, delta * 3.2);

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
      bob = Math.abs(Math.sin(t * 5)) * 0.012;
    } else if (action === 'eat') {
      targetYaw = Math.PI + 0.02;
      bob = Math.sin(t * 5) * 0.005;
    } else if (action === 'bask') {
      targetYaw = Math.PI - 0.3;
      bob = 0.024 + Math.sin(t * 0.8) * 0.004;
    }

    turtle.position.x += (targetX - turtle.position.x) * ease;
    turtle.position.z += (targetZ - turtle.position.z) * ease;
    turtle.position.y = 0.48 + bob;
    turtle.rotation.y += shortestAngle(targetYaw - turtle.rotation.y) * ease;

    if (body.current) {
      const targetTilt = action === 'bask' ? -0.14 : action === 'eat' ? 0.08 : 0;
      body.current.rotation.x += (targetTilt - body.current.rotation.x) * ease;
      body.current.rotation.z = Math.sin(t * 0.9) * 0.014;
    }

    if (head.current) {
      const node = head.current;
      let headZ = -0.37;
      let headY = 0.12;
      if (action === 'eat') {
        const bite = Math.max(0, Math.sin(t * 6));
        headZ = -0.37 - bite * 0.08;
        headY = 0.12 - bite * 0.05;
      } else if (action === 'bask') {
        headZ = -0.41;
        headY = 0.2;
      } else if (action === 'walk') {
        headZ = -0.37 + Math.sin(t * 4) * 0.015;
        headY = 0.125;
      }
      node.position.z += (headZ - node.position.z) * ease;
      node.position.y += (headY - node.position.y) * ease;
      node.rotation.z = Math.sin(t * 0.9) * 0.05;
      node.rotation.x = action === 'eat' ? Math.sin(t * 6) * 0.12 : 0;
    }

    legs.current.forEach((leg, index) => {
      if (!leg) return;
      const target =
        action === 'walk' ? Math.sin(t * 6 + (index % 2 === 0 ? 0 : Math.PI)) * 0.5 : 0;
      leg.rotation.x += (target - leg.rotation.x) * ease;
    });
  });

  return (
    <group
      ref={root}
      position={[0.55, 0.48, 0.18]}
      scale={1.0}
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
        {/* 腹甲 */}
        <mesh position={[0, -0.05, 0]} scale={[0.3, 0.07, 0.25]}>
          <sphereGeometry args={[1, 20, 12]} />
          <meshStandardMaterial color={style.belly} roughness={0.85} />
        </mesh>

        {/* 背甲：贴图分块 + 凹凸 + 清漆高光 */}
        <mesh position={[0, 0.06, 0]} scale={[style.width, style.dome, 0.3]} castShadow>
          <sphereGeometry args={[1, 44, 30]} />
          <meshPhysicalMaterial
            map={shellMap ?? undefined}
            bumpMap={shellBump ?? undefined}
            bumpScale={0.04}
            color={shellMap ? '#ffffff' : style.shell}
            roughness={0.5}
            clearcoat={0.45}
            clearcoatRoughness={0.3}
            metalness={0}
          />
        </mesh>

        {/* 甲缘 */}
        <mesh position={[0, 0.012, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.84, 1]}>
          <torusGeometry args={[style.width * 0.9, style.margin ? 0.036 : 0.028, 12, 48]} />
          <meshStandardMaterial color={style.rim} roughness={0.5} />
        </mesh>

        {/* 中华草龟的三条纵棱 */}
        {style.keels
          ? [-0.1, 0, 0.1].map((x) => (
              <mesh key={x} position={[x, style.dome * 0.82, 0]} scale={[0.028, 0.022, 0.27]}>
                <sphereGeometry args={[1, 14, 8]} />
                <meshStandardMaterial color={style.rim} roughness={0.6} />
              </mesh>
            ))
          : null}

        {/* 脖子：向前上方伸出，让头脱离壳沿 */}
        <mesh position={[0, 0.1, -0.29]} rotation={[0.45, 0, 0]} scale={[0.075, 0.072, 0.16]}>
          <sphereGeometry args={[1, 20, 14]} />
          <meshStandardMaterial
            color={style.skin}
            roughness={0.7}
            bumpMap={skinBump ?? undefined}
            bumpScale={0.006}
          />
        </mesh>

        {/* 颈部皱褶 */}
        {[-0.225, -0.258].map((z) => (
          <mesh key={z} position={[0, 0.093, z]} rotation={[Math.PI / 2 - 0.3, 0, 0]} scale={[1, 0.86, 1]}>
            <torusGeometry args={[0.058, 0.007, 6, 20]} />
            <meshStandardMaterial color={style.skin} roughness={0.75} />
          </mesh>
        ))}

        {/* 头 */}
        <group ref={head} position={[0, 0.12, -0.37]}>
          <mesh scale={[0.115, 0.11, 0.13]}>
            <sphereGeometry args={[1, 32, 24]} />
            <meshStandardMaterial
              color={style.skin}
              roughness={0.62}
              bumpMap={skinBump ?? undefined}
              bumpScale={0.005}
            />
          </mesh>

          {/* 吻部 */}
          <mesh position={[0, -0.025, -0.095]} scale={[0.072, 0.058, 0.062]}>
            <sphereGeometry args={[1, 22, 16]} />
            <meshStandardMaterial color={style.skin} roughness={0.6} />
          </mesh>

          {/* 鼻孔 */}
          {[0.016, -0.016].map((x) => (
            <mesh key={x} position={[x, -0.028, -0.152]}>
              <sphereGeometry args={[0.006, 8, 6]} />
              <meshStandardMaterial color="#3a2f23" roughness={0.8} />
            </mesh>
          ))}

          {/* 大眼：眼白 + 虹膜 + 双高光 */}
          {[1, -1].map((side) => (
            <group key={side} position={[side * 0.068, 0.042, -0.058]}>
              <mesh scale={[0.04, 0.047, 0.034]}>
                <sphereGeometry args={[1, 18, 14]} />
                <meshStandardMaterial color="#fdf8ea" roughness={0.3} />
              </mesh>
              <mesh position={[0, -0.002, -0.024]} scale={[0.024, 0.03, 0.019]}>
                <sphereGeometry args={[1, 16, 12]} />
                <meshStandardMaterial color="#201a14" roughness={0.15} />
              </mesh>
              <mesh position={[side * 0.008, 0.011, -0.037]}>
                <sphereGeometry args={[0.009, 10, 8]} />
                <meshStandardMaterial
                  color="#ffffff"
                  emissive="#ffffff"
                  emissiveIntensity={1.4}
                  roughness={0.1}
                />
              </mesh>
              <mesh position={[side * -0.007, -0.01, -0.038]}>
                <sphereGeometry args={[0.005, 8, 6]} />
                <meshStandardMaterial
                  color="#ffffff"
                  emissive="#ffffff"
                  emissiveIntensity={0.9}
                  roughness={0.1}
                />
              </mesh>
            </group>
          ))}

          {/* 微笑 */}
          <mesh position={[0, -0.058, -0.117]} rotation={[0.2, 0, Math.PI]}>
            <torusGeometry args={[0.028, 0.006, 8, 20, Math.PI]} />
            <meshStandardMaterial color="#3a2f23" roughness={0.6} />
          </mesh>

          {/* 下颌线 */}
          <mesh position={[0, -0.078, -0.086]} rotation={[1.35, 0, 0]} scale={[1, 0.7, 1]}>
            <torusGeometry args={[0.044, 0.005, 6, 24]} />
            <meshStandardMaterial color={style.skin} roughness={0.7} />
          </mesh>

          {/* 红耳龟的耳斑 */}
          {style.ear ? (
            <>
              <mesh position={[0.1, 0.03, 0.012]} rotation={[0, 0.2, -0.2]}>
                <sphereGeometry args={[0.028, 14, 10]} />
                <meshStandardMaterial color={style.ear} roughness={0.55} />
              </mesh>
              <mesh position={[-0.1, 0.03, 0.012]} rotation={[0, -0.2, 0.2]}>
                <sphereGeometry args={[0.028, 14, 10]} />
                <meshStandardMaterial color={style.ear} roughness={0.55} />
              </mesh>
            </>
          ) : null}

          {/* 草龟/黄缘的浅色头纹 */}
          {!style.ear ? (
            <>
              <mesh
                position={[0.088, 0.022, -0.04]}
                rotation={[0, 0.5, 0]}
                scale={[0.011, 0.019, 0.055]}
              >
                <sphereGeometry args={[1, 10, 8]} />
                <meshStandardMaterial color={style.rim} roughness={0.6} />
              </mesh>
              <mesh
                position={[-0.088, 0.022, -0.04]}
                rotation={[0, -0.5, 0]}
                scale={[0.011, 0.019, 0.055]}
              >
                <sphereGeometry args={[1, 10, 8]} />
                <meshStandardMaterial color={style.rim} roughness={0.6} />
              </mesh>
            </>
          ) : null}
        </group>

        {/* 四肢：粗壮胶囊 + 爪尖 */}
        {(
          [
            [0.29, -0.05, -0.16, 0.3],
            [-0.29, -0.05, -0.16, -0.3],
            [0.26, -0.05, 0.17, 0.15],
            [-0.26, -0.05, 0.17, -0.15],
          ] as const
        ).map(([x, y, z, splay], index) => (
          <group key={`${x}-${z}`} position={[x, y, z]} rotation={[0, splay, 0]}>
            <mesh
              ref={(node) => {
                legs.current[index] = node;
              }}
              rotation={[Math.PI / 2, 0, 0]}
              castShadow
            >
              <capsuleGeometry args={[0.062, 0.12, 8, 18]} />
              <meshStandardMaterial
                color={style.skin}
                roughness={0.7}
                bumpMap={skinBump ?? undefined}
                bumpScale={0.005}
              />
            </mesh>
            {/* 关节球 */}
            <mesh position={[0, 0.03, 0.06]} scale={[0.055, 0.05, 0.055]}>
              <sphereGeometry args={[1, 14, 10]} />
              <meshStandardMaterial color={style.skin} roughness={0.7} />
            </mesh>
            {/* 趾爪 */}
            {[-0.034, 0, 0.034].map((toe) => (
              <mesh key={toe} position={[toe, -0.075, -0.13]} rotation={[Math.PI / 2, 0, 0]}>
                <coneGeometry args={[0.011, 0.036, 8]} />
                <meshStandardMaterial color="#f3ead2" roughness={0.45} />
              </mesh>
            ))}
          </group>
        ))}

        {/* 尾：分节，末端收尖 */}
        <group position={[0, -0.02, 0.3]}>
          <mesh scale={[0.05, 0.045, 0.07]} castShadow>
            <sphereGeometry args={[1, 14, 10]} />
            <meshStandardMaterial color={style.skin} roughness={0.7} />
          </mesh>
          <mesh position={[0, 0, 0.07]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <coneGeometry args={[0.04, 0.11, 10]} />
            <meshStandardMaterial color={style.skin} roughness={0.7} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

function shortestAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
