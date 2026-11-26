import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { antialiasFor, dprFor, shadowsFor, type Quality } from '../lib/quality';
import { PerfProbe, type PerfStats } from './PerfProbe';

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

/** 在 sRGB 空间做色相/饱和度/明度偏移，返回 CSS 颜色。 */
function shiftHex(hex: string, hueShift: number, satScale: number, lightDelta: number): string {
  const color = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl, THREE.SRGBColorSpace);
  color.setHSL(
    (hsl.h + hueShift + 1) % 1,
    Math.min(1, Math.max(0, hsl.s * satScale)),
    Math.min(0.96, Math.max(0.04, hsl.l + lightDelta)),
    THREE.SRGBColorSpace,
  );
  return `#${color.getHexString(THREE.SRGBColorSpace)}`;
}

/** 基因着色：白化走奶白配色，其余按色相/饱和/明度整体偏移。 */
function shiftPalette(palette: ShellPalette, look: GenomeLook | null): ShellPalette {
  if (!look) return palette;
  if (look.albino) {
    return {
      base: '#e6d6ba',
      plateA: '#fcf4e4',
      plateB: '#f2e5cb',
      seam: '#c7ab86',
      accent: '#ffdcb4',
      stripes: false,
      rings: true,
    };
  }
  const hue = look.hue;
  const sat = 0.82 + look.saturation * 0.55;
  const light = (look.lightness - 0.4) * 0.34;
  return {
    base: shiftHex(palette.base, hue, sat, light * 0.6),
    plateA: shiftHex(palette.plateA, hue, sat, light),
    plateB: shiftHex(palette.plateB, hue, sat, light * 0.9),
    seam: shiftHex(palette.seam, hue, 0.9, light * 0.4),
    accent: shiftHex(palette.accent, hue, sat, light * 0.8),
    stripes: palette.stripes,
    rings: palette.rings,
  };
}

function tintHex(hex: string, look: GenomeLook | null): string {
  if (!look) return hex;
  if (look.albino) return '#f0d5c4';
  return shiftHex(hex, look.hue, 0.86 + look.saturation * 0.3, (look.lightness - 0.4) * 0.16);
}

/** 稳定的本地伪随机，保证纹样贴图每次生成一致。 */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function speciesSeed(species: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < species.length; index += 1) {
    hash ^= species.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** 用 Canvas 画一张甲壳贴图：分块甲片 + 缝隙 + 高光 + 基因纹样。 */
function makeShellTexture(species: string, look: GenomeLook | null): THREE.CanvasTexture | null {
  const pattern = look?.pattern ?? 'species';
  const cacheKey = [
    species,
    pattern,
    look?.albino ? 'albino' : 'normal',
    Math.round((look?.hue ?? 0) * 100),
    Math.round((look?.saturation ?? 0.5) * 100),
    Math.round((look?.lightness ?? 0.4) * 100),
  ].join(':');
  const cached = shellTextures.get(cacheKey);
  if (cached) return cached;

  const basePalette = SHELL_PALETTES[species] ?? SHELL_PALETTES.mauremys_reevesii;
  const palette = shiftPalette(basePalette, look);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = palette.base;
  ctx.fillRect(0, 0, 512, 512);

  const glow = ctx.createRadialGradient(256, 180, 30, 256, 240, 340);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 512, 512);

  // 底纹：放射纹从中心发散，同心纹在甲片上画圈，其余留白给甲片本身
  const drawRadial = pattern === 'radial' || (pattern === 'species' && palette.stripes);
  if (drawRadial) {
    ctx.strokeStyle = 'rgba(255, 248, 214, 0.42)';
    ctx.lineWidth = 6;
    for (let index = 0; index < 28; index += 1) {
      const angle = (Math.PI * 2 * index) / 28;
      ctx.beginPath();
      ctx.moveTo(256, 256);
      ctx.lineTo(256 + Math.cos(angle) * 380, 256 + Math.sin(angle) * 380);
      ctx.stroke();
    }
  }

  const centers = scuteCenters();

  // 密铺甲片：先全部填色，再统一描缝，避免后画的甲片盖住缝隙
  centers.forEach(([cx, cy], index) => {
    hexPath(ctx, cx, cy, SCUTE_RADIUS);
    ctx.fillStyle = index % 2 === 0 ? palette.plateA : palette.plateB;
    ctx.fill();
  });

  // 大理石纹：在甲片上叠加不规则色块
  if (pattern === 'marbled') {
    const random = mulberry32(speciesSeed(species) ^ 0x9e3779b9);
    ctx.save();
    ctx.globalAlpha = 0.34;
    for (let index = 0; index < 46; index += 1) {
      const cx = random() * 512;
      const cy = random() * 512;
      const rx = 16 + random() * 42;
      const ry = 10 + random() * 26;
      ctx.fillStyle = index % 3 === 0 ? palette.accent : palette.plateB;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  centers.forEach(([cx, cy], index) => {
    // 每块甲片内侧一道柔和渐亮，读起来像鼓起的角质
    const sheen = ctx.createRadialGradient(cx - 20, cy - 24, 8, cx, cy, SCUTE_RADIUS);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    hexPath(ctx, cx, cy, SCUTE_RADIUS);
    ctx.fill();

    if (pattern === 'concentric' || (pattern === 'species' && palette.rings)) {
      ctx.strokeStyle = 'rgba(255, 240, 186, 0.42)';
      ctx.lineWidth = 4;
      for (let ring = 1; ring <= 2; ring += 1) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, 24 * ring, 18 * ring, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    if (pattern === 'reticulated') {
      ctx.strokeStyle = 'rgba(24, 20, 14, 0.52)';
      ctx.lineWidth = 3.4;
      for (let vertex = 0; vertex < 6; vertex += 1) {
        const angle = (Math.PI / 3) * vertex + Math.PI / 6;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(angle) * SCUTE_RADIUS, cy + Math.sin(angle) * SCUTE_RADIUS * 0.9);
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
  shellTextures.set(cacheKey, texture);
  return texture;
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

/**
 * 宝可梦 UNITE 式风格化龟：头身比放大、甲片贴图 + 清漆高光、夸张大眼与高光点、
 * 粗壮四肢与爪尖，整体保持一个清晰有力的剪影。
 */
const BASE_SCALE = 0.74;

function Turtle({
  species,
  action,
  onFeed,
  genome,
  kit,
}: {
  species: string;
  action: TurtleAction;
  onFeed?: () => void;
  genome?: GenomeLook | null;
  kit?: TerrariumKit;
}) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const tail = useRef<THREE.Group>(null);
  const legs = useRef<(THREE.Group | null)[]>([]);

  // 接触采样：场景中带 userData.contact 的地面/水面网格，向下射线取最高支撑面。
  const scene = useThree((state) => state.scene);
  const supports = useRef<THREE.Object3D[]>([]);
  const scanIn = useRef(0);
  const raycaster = useRef(new THREE.Raycaster());
  const rayOrigin = useMemo(() => new THREE.Vector3(), []);
  const rayDir = useMemo(() => new THREE.Vector3(0, -1, 0), []);
  const localBottom = useRef<number | null>(null);
  const contact = useRef<{ y: number; kind: 'ground' | 'water' }>({ y: 0.52, kind: 'ground' });

  const style = TURTLE_STYLES[species] ?? TURTLE_STYLES.mauremys_reevesii;
  const look = genome ?? null;
  const albino = look?.albino ?? false;
  const extraScute = look?.extraScute ?? false;
  const sizeFactor = look?.sizeFactor ?? 1;

  const shellMap = useMemo(() => makeShellTexture(species, look), [species, look]);
  const shellBump = useMemo(makeShellBump, []);
  const skinBump = useMemo(makeSkinBump, []);

  const palette = SHELL_PALETTES[species] ?? SHELL_PALETTES.mauremys_reevesii;
  const shifted = useMemo(() => shiftPalette(palette, look), [palette, look]);
  const colors = useMemo(
    () => ({
      skin: albino ? '#f0d4c2' : tintHex(style.skin, look),
      rim: albino ? '#ffe7c4' : tintHex(style.rim, look),
      belly: albino ? '#fff9ee' : tintHex(style.belly, look),
      plateA: shifted.plateA,
      plateB: shifted.plateB,
      seam: shifted.seam,
      accent: shifted.accent,
      ear: style.ear ? tintHex(style.ear, look) : null,
      iris: albino ? '#c0392f' : '#241d16',
      eyeWhite: albino ? '#fff0e8' : '#fdf8ea',
    }),
    [albino, look, shifted, style],
  );

  const widthScale = Math.min(1.35, Math.max(0.78, style.width / 0.34));
  const domeScale = Math.min(1.4, Math.max(0.72, style.dome / 0.22));
  const shellW = 0.27 * widthScale * (0.92 + (look?.shellRoundness ?? 0.7) * 0.16);
  const shellH = 0.19 * domeScale;
  const shellL = 0.36 * (1.08 - (look?.shellRoundness ?? 0.7) * 0.16);
  const seamJitter = (1 - (look?.seamAlignment ?? 0.7)) * 0.02;
  const groupScale = BASE_SCALE * sizeFactor;

  // 体型或套件变化后重新测量：自身包围盒最低点、支撑面列表。
  useEffect(() => {
    localBottom.current = null;
  }, [groupScale]);

  useEffect(() => {
    supports.current = [];
    scanIn.current = 0;
  }, [kit]);

  const yOnDome = (x: number, z: number) =>
    shellH * Math.sqrt(Math.max(0, 1 - (x / shellW) ** 2 - (z / shellL) ** 2)) * 0.97 + 0.012;

  const vertebral = [-0.16, -0.08, 0, 0.08, 0.16].map((z, index) => ({
    z: z + Math.sin(index * 1.7) * seamJitter,
    y: yOnDome(0, z),
    tilt: Math.atan2(z, shellL) * 0.72,
  }));

  const limbs = [
    { key: 'fl', pos: [0.225, -0.055, -0.16], yaw: 0.34, side: 1 },
    { key: 'fr', pos: [-0.225, -0.055, -0.16], yaw: -0.34, side: -1 },
    { key: 'bl', pos: [0.2, -0.055, 0.195], yaw: 0.2, side: 1 },
    { key: 'br', pos: [-0.2, -0.055, 0.195], yaw: -0.2, side: -1 },
  ] as const;

  useFrame(({ clock }, delta) => {
    const turtle = root.current;
    if (!turtle) return;
    const t = clock.getElapsedTime();
    const ease = Math.min(1, delta * 3.2);

    // 支撑面：每 0.4s 重扫一次带 contact 标记的网格，避免依赖固定高度。
    scanIn.current -= delta;
    if (scanIn.current <= 0) {
      scanIn.current = 0.4;
      const found: THREE.Object3D[] = [];
      scene.traverse((node) => {
        if (node.userData?.contact) found.push(node);
      });
      supports.current = found;
    }
    // 自身最低点：用实际包围盒测量（含体型缩放），而非写死的偏移。
    if (localBottom.current === null) {
      const box = new THREE.Box3().setFromObject(turtle);
      localBottom.current = box.min.y - turtle.position.y;
    }
    // 从当前位置正上方往下打一条射线，命中最近的顶面即为接触面。
    rayOrigin.set(turtle.position.x, 3, turtle.position.z);
    raycaster.current.set(rayOrigin, rayDir);
    raycaster.current.far = 6;
    const hits = supports.current.length
      ? raycaster.current.intersectObjects(supports.current, false)
      : [];
    if (hits.length > 0) {
      contact.current.y = hits[0].point.y;
      contact.current.kind = hits[0].object.userData.contact === 'water' ? 'water' : 'ground';
    }

    const support = contact.current;
    const swim = support.kind === 'water';
    const bottom = localBottom.current ?? -0.14;

    let targetX = 0.55;
    let targetZ = 0.18;
    let targetYaw = Math.PI + 0.18;
    let bob = swim
      ? Math.sin(t * 1.35) * 0.008 + Math.sin(t * 2.2) * 0.003
      : 0;

    if (action === 'walk') {
      const phase = t * 0.55;
      targetX = 0.55 + Math.sin(phase) * 0.2;
      targetZ = 0.18 + Math.cos(phase * 0.8) * 0.36;
      const dx = Math.cos(phase);
      const dz = -Math.sin(phase * 0.8) * 0.8;
      targetYaw = Math.atan2(-dx, -dz);
      bob = swim ? Math.sin(t * 1.35) * 0.006 : Math.abs(Math.sin(t * 5)) * 0.01;
    } else if (action === 'eat') {
      targetYaw = Math.PI + 0.02;
      bob = swim ? Math.sin(t * 5) * 0.004 : Math.max(0, Math.sin(t * 5)) * 0.004;
    } else if (action === 'bask') {
      targetYaw = Math.PI - 0.3;
      bob = swim ? 0.01 + Math.sin(t * 0.8) * 0.003 : Math.sin(t * 0.8) * 0.002;
    }

    turtle.position.x += (targetX - turtle.position.x) * ease;
    turtle.position.z += (targetZ - turtle.position.z) * ease;
    // 水中按浮力缓沉；陆地上快速贴合，并硬性禁止低于支撑面（不埋进土里）。
    const verticalEase = swim ? Math.min(1, delta * 1.8) : Math.min(1, delta * 9);
    const targetY = swim
      ? support.y - 0.012 + bob
      : support.y - bottom + Math.max(0, bob);
    turtle.position.y += (targetY - turtle.position.y) * verticalEase;
    if (!swim) {
      const minY = support.y - bottom + 0.002;
      if (turtle.position.y < minY) turtle.position.y = minY;
    }
    turtle.rotation.y += shortestAngle(targetYaw - turtle.rotation.y) * ease;

    if (body.current) {
      const targetTilt = action === 'bask' ? -0.12 : action === 'eat' ? 0.07 : swim ? 0.02 : 0;
      body.current.rotation.x += (targetTilt - body.current.rotation.x) * ease;
      body.current.rotation.z = Math.sin(t * (swim ? 1.6 : 0.9)) * (swim ? 0.03 : 0.012);
    }

    if (head.current) {
      const node = head.current;
      let headZ = -0.4;
      let headY = 0.1;
      if (action === 'eat') {
        const bite = Math.max(0, Math.sin(t * 6));
        headZ = -0.4 - bite * 0.075;
        headY = 0.1 - bite * 0.045;
      } else if (action === 'bask') {
        headZ = -0.44;
        headY = 0.17;
      } else if (action === 'walk') {
        headZ = -0.4 + Math.sin(t * 4) * 0.014;
        headY = 0.105;
      }
      node.position.z += (headZ - node.position.z) * ease;
      node.position.y += (headY - node.position.y) * ease;
      node.rotation.z = Math.sin(t * 0.9) * 0.045;
      node.rotation.x = action === 'eat' ? Math.sin(t * 6) * 0.1 : 0;
    }

    if (tail.current) {
      tail.current.rotation.y = Math.sin(t * 1.4) * 0.22;
      tail.current.rotation.x = action === 'walk' ? Math.sin(t * 3) * 0.08 : 0;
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
      position={[0.55, 0.52, 0.18]}
      scale={groupScale}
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
        <mesh position={[0, -0.05, 0.01]} scale={[shellW * 0.82, 0.036, shellL * 0.86]}>
          <sphereGeometry args={[1, 24, 16]} />
          <meshStandardMaterial color={colors.belly} roughness={0.85} />
        </mesh>
        {[-0.11, 0, 0.11].map((z, index) => (
          <mesh
            key={`seam-${z}`}
            position={[Math.sin(index * 2.1) * seamJitter, -0.082, z]}
            scale={[shellW * 0.95, 0.012, 0.005]}
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color={shifted.seam} roughness={0.9} />
          </mesh>
        ))}

        {/* 背甲：贴图分块 + 凹凸 + 清漆高光 */}
        <mesh position={[0, 0, 0]} scale={[shellW, shellH, shellL]} castShadow>
          <sphereGeometry args={[1, 44, 30]} />
          <meshPhysicalMaterial
            map={shellMap ?? undefined}
            bumpMap={shellBump ?? undefined}
            bumpScale={0.048}
            color={shellMap ? '#ffffff' : shifted.plateA}
            roughness={0.42}
            clearcoat={0.62}
            clearcoatRoughness={0.24}
            metalness={0}
          />
        </mesh>

        {/* 甲缘 */}
        <mesh position={[0, -0.012, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, shellL / shellW, 1]}>
          <torusGeometry args={[shellW * 0.99, style.margin ? 0.03 : 0.024, 10, 56]} />
          <meshStandardMaterial color={colors.rim} roughness={0.5} />
        </mesh>

        {/* 椎甲：沿背脊排布的独立甲片，微凸贴合甲面 */}
        {vertebral.map((plate) => (
          <mesh
            key={`v-${plate.z}`}
            position={[0, plate.y - 0.014, plate.z]}
            rotation={[plate.tilt * 0.35, 0, 0]}
          >
            <cylinderGeometry args={[0.052, 0.048, 0.006, 6]} />
            <meshStandardMaterial color={colors.plateB} roughness={0.55} />
          </mesh>
        ))}

        {/* 错甲：多出的不规则甲片 */}
        {extraScute
          ? [
              [0.055, -0.15, 0.05],
              [-0.05, 0.02, 0.045],
              [0.06, 0.16, 0.038],
            ].map(([x, z, radius]) => (
              <mesh
                key={`x-${z}`}
                position={[x, yOnDome(x, z) - 0.003, z]}
                rotation={[Math.atan2(z, shellL) * 0.3, 0, 0]}
              >
                <cylinderGeometry args={[radius, radius * 0.9, 0.008, 6]} />
                <meshStandardMaterial color={colors.accent} roughness={0.52} />
              </mesh>
            ))
          : null}

        {/* 纵棱：用贴图与甲片表达，避免几何棱条破坏轮廓 */}

        {/* 颈 */}
        <mesh position={[0, 0.075, -0.3]} rotation={[0.5, 0, 0]} scale={[0.08, 0.078, 0.17]} castShadow>
          <sphereGeometry args={[1, 24, 16]} />
          <meshStandardMaterial
            color={colors.skin}
            roughness={0.66}
            bumpMap={skinBump ?? undefined}
            bumpScale={0.006}
          />
        </mesh>

        {/* 颈褶 */}
        {[0, 1, 2].map((index) => (
          <mesh
            key={`wrinkle-${index}`}
            position={[0, 0.088 - index * 0.018, -0.31 - index * 0.032]}
            rotation={[Math.PI / 2 - 0.45, 0, 0]}
            scale={[1, 0.88, 1]}
          >
            <torusGeometry args={[0.06 - index * 0.003, 0.0065, 6, 22]} />
            <meshStandardMaterial color={colors.skin} roughness={0.72} />
          </mesh>
        ))}

        {/* 头 */}
        <group ref={head} position={[0, 0.1, -0.4]}>
          <mesh position={[0, 0, -0.035]} scale={[0.105, 0.098, 0.118]} castShadow>
            <sphereGeometry args={[1, 32, 24]} />
            <meshStandardMaterial
              color={colors.skin}
              roughness={0.58}
              bumpMap={skinBump ?? undefined}
              bumpScale={0.0045}
            />
          </mesh>

          {/* 吻部 */}
          <mesh position={[0, -0.034, -0.152]} scale={[0.062, 0.05, 0.06]}>
            <sphereGeometry args={[1, 22, 16]} />
            <meshStandardMaterial color={colors.skin} roughness={0.58} />
          </mesh>

          {/* 下颚 */}
          <mesh position={[0, -0.072, -0.135]} scale={[0.055, 0.026, 0.058]}>
            <sphereGeometry args={[1, 20, 14]} />
            <meshStandardMaterial color={colors.skin} roughness={0.62} />
          </mesh>

          {/* 鼻孔 */}
          {[0.014, -0.014].map((x) => (
            <mesh key={x} position={[x, -0.03, -0.207]}>
              <sphereGeometry args={[0.0055, 8, 6]} />
              <meshStandardMaterial color="#3a2f23" roughness={0.8} />
            </mesh>
          ))}

          {/* 大眼：眼白 + 虹膜 + 双高光 + 眼睑 */}
          {[1, -1].map((side) => (
            <group key={side} position={[side * 0.06, 0.026, -0.112]}>
              <mesh scale={[0.033, 0.04, 0.027]}>
                <sphereGeometry args={[1, 20, 16]} />
                <meshStandardMaterial color={colors.eyeWhite} roughness={0.28} />
              </mesh>
              <mesh position={[0, -0.002, -0.021]} scale={[0.02, 0.027, 0.016]}>
                <sphereGeometry args={[1, 18, 14]} />
                <meshStandardMaterial color={colors.iris} roughness={0.14} />
              </mesh>
              <mesh position={[side * 0.007, 0.011, -0.032]}>
                <sphereGeometry args={[0.008, 10, 8]} />
                <meshStandardMaterial
                  color="#ffffff"
                  emissive="#ffffff"
                  emissiveIntensity={1.5}
                  roughness={0.1}
                />
              </mesh>
              <mesh position={[side * -0.006, -0.01, -0.033]}>
                <sphereGeometry args={[0.0042, 8, 6]} />
                <meshStandardMaterial
                  color="#ffffff"
                  emissive="#ffffff"
                  emissiveIntensity={0.9}
                  roughness={0.1}
                />
              </mesh>
              {/* 上眼睑 + 眉脊 */}
              <mesh
                position={[0, 0.033, -0.006]}
                rotation={[0.35, 0, side * -0.18]}
                scale={[0.04, 0.016, 0.03]}
              >
                <sphereGeometry args={[1, 16, 12]} />
                <meshStandardMaterial color={colors.skin} roughness={0.6} />
              </mesh>
            </group>
          ))}

          {/* 微笑 */}
          <mesh position={[0, -0.074, -0.194]} rotation={[0.42, 0, Math.PI]}>
            <torusGeometry args={[0.025, 0.0035, 6, 20, Math.PI]} />
            <meshStandardMaterial color="#5b4632" roughness={0.6} />
          </mesh>

          {/* 红耳龟耳斑 / 草龟黄纹 */}
          {colors.ear ? (
            <>
              <mesh
                position={[0.096, 0.016, -0.075]}
                rotation={[0, 0.3, -0.2]}
                scale={[0.016, 0.024, 0.03]}
              >
                <sphereGeometry args={[1, 14, 10]} />
                <meshStandardMaterial color={colors.ear} roughness={0.55} />
              </mesh>
              <mesh
                position={[-0.096, 0.016, -0.075]}
                rotation={[0, -0.3, 0.2]}
                scale={[0.016, 0.024, 0.03]}
              >
                <sphereGeometry args={[1, 14, 10]} />
                <meshStandardMaterial color={colors.ear} roughness={0.55} />
              </mesh>
            </>
          ) : (
            <>
              <mesh
                position={[0.094, 0.028, -0.09]}
                rotation={[0, 0.45, 0]}
                scale={[0.01, 0.017, 0.045]}
              >
                <sphereGeometry args={[1, 10, 8]} />
                <meshStandardMaterial color={colors.rim} roughness={0.6} />
              </mesh>
              <mesh
                position={[-0.094, 0.028, -0.09]}
                rotation={[0, -0.45, 0]}
                scale={[0.01, 0.017, 0.045]}
              >
                <sphereGeometry args={[1, 10, 8]} />
                <meshStandardMaterial color={colors.rim} roughness={0.6} />
              </mesh>
            </>
          )}
        </group>

        {/* 四肢：上臂 + 脚掌 + 三趾爪 */}
        {limbs.map((limb, index) => (
          <group
            key={limb.key}
            ref={(node) => {
              legs.current[index] = node;
            }}
            position={[limb.pos[0], limb.pos[1], limb.pos[2]]}
            rotation={[0, limb.yaw, 0]}
          >
            <mesh position={[0, -0.035, 0]} rotation={[0, 0, limb.side * 0.2]} castShadow>
              <capsuleGeometry args={[0.052, 0.082, 6, 14]} />
              <meshStandardMaterial
                color={colors.skin}
                roughness={0.66}
                bumpMap={skinBump ?? undefined}
                bumpScale={0.005}
              />
            </mesh>
            <mesh position={[0, -0.108, -0.02]} scale={[0.066, 0.03, 0.082]} castShadow>
              <sphereGeometry args={[1, 18, 12]} />
              <meshStandardMaterial color={colors.skin} roughness={0.68} />
            </mesh>
            {[-0.036, 0, 0.036].map((toe) => (
              <mesh key={toe} position={[toe, -0.116, -0.075]} rotation={[Math.PI / 2, 0, 0]}>
                <coneGeometry args={[0.011, 0.036, 8]} />
                <meshStandardMaterial color="#f5ecd6" roughness={0.4} />
              </mesh>
            ))}
          </group>
        ))}

        {/* 尾 */}
        <group ref={tail} position={[0, -0.03, shellL * 0.96]}>
          <mesh scale={[0.045, 0.038, 0.06]} castShadow>
            <sphereGeometry args={[1, 14, 10]} />
            <meshStandardMaterial color={colors.skin} roughness={0.7} />
          </mesh>
          <mesh position={[0, -0.004, 0.072]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <coneGeometry args={[0.03, 0.09, 9]} />
            <meshStandardMaterial color={colors.skin} roughness={0.7} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

function shortestAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
