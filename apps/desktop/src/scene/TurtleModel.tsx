import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { findSpecies } from '../data/species';
import {
  carapaceLengthCm,
  lookOf,
  stageForGrowth,
  STAGE_PROFILES,
  worldScaleFor,
  type LifeStage,
  type Palette,
  type SpeciesLook,
} from './speciesAppearance';
import { DEFAULT_MODEL_STYLE, modelStyleOf } from './modelStyles';
import type { GenomeLook, TerrariumKit, TurtleAction } from './TerrariumScene';

export interface TurtleProps {
  species: string;
  action: TurtleAction;
  onFeed?: () => void;
  genome?: GenomeLook | null;
  kit?: TerrariumKit;
  /** 0–100，成长度决定体长与生命阶段 */
  growth?: number;
  /** 0–100，健康度影响姿态与甲色 */
  health?: number;
  stage?: LifeStage;
  /** 指定甲长（cm），图鉴阶段展示用 */
  sizeCm?: number;
  /** 1cm 对应的世界单位，图鉴按比例归一化时传入 */
  unitPerCm?: number;
  staticMode?: boolean;
  position?: [number, number, number];
  rotationY?: number;
  /** 玩家选择的建模风格 id（01–10） */
  modelStyle?: string;
}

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
      centers.push([col * stepX + (row % 2 === 0 ? 0 : stepX / 2), row * stepY * 0.98]);
    }
  }
  return centers;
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

/** 基因 + 生命阶段 + 健康状态统一作用在颜色上。 */
function styled(hex: string, genome: GenomeLook | null, fade: number, dull: number): string {
  const color = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl, THREE.SRGBColorSpace);
  const hue = hsl.h + (genome?.hue ?? 0);
  let sat = hsl.s * (0.86 + (genome?.saturation ?? 0.5) * 0.3);
  let light = hsl.l + ((genome?.lightness ?? 0.4) - 0.4) * 0.16;
  if (genome?.albino) {
    sat *= 0.18;
    light = light * 0.4 + 0.72;
  }
  sat *= 1 - fade * 0.5;
  light += fade * 0.12;
  light *= 1 - dull * 0.2;
  color.setHSL(
    (hue + 1) % 1,
    Math.min(1, Math.max(0, sat)),
    Math.min(0.97, Math.max(0.03, light)),
    THREE.SRGBColorSpace,
  );
  return `#${color.getHexString(THREE.SRGBColorSpace)}`;
}

interface StagePalette extends Palette {
  marking: string;
}

function stagePalette(look: SpeciesLook, genome: GenomeLook | null, fade: number, dull: number): StagePalette {
  const shade = (hex: string) => styled(hex, genome, fade, dull);
  const palette = look.palette;
  return {
    ...palette,
    base: shade(palette.base),
    plateA: shade(palette.plateA),
    plateB: shade(palette.plateB),
    seam: shade(palette.seam),
    accent: shade(palette.accent),
    skin: shade(palette.skin),
    belly: shade(palette.belly),
    rim: shade(palette.rim),
    ear: palette.ear ? shade(palette.ear) : null,
    marking: shade(palette.marking ?? palette.accent),
  };
}

/** 画甲片底色与纹样；fossil 时叠加裂纹，plastron 时只留大片腹甲。 */
function drawScuteField(
  ctx: CanvasRenderingContext2D,
  palette: StagePalette,
  look: SpeciesLook,
  seed: number,
) {
  const centers = scuteCenters();
  centers.forEach(([cx, cy], index) => {
    hexPath(ctx, cx, cy, SCUTE_RADIUS);
    ctx.fillStyle = index % 2 === 0 ? palette.plateA : palette.plateB;
    ctx.fill();
  });

  const random = mulberry32(seed);
  if (look.pattern === 'marbled') {
    ctx.save();
    ctx.globalAlpha = 0.34;
    for (let index = 0; index < 46; index += 1) {
      ctx.fillStyle = index % 3 === 0 ? palette.marking : palette.plateB;
      ctx.beginPath();
      ctx.ellipse(
        random() * 512,
        random() * 512,
        16 + random() * 42,
        10 + random() * 26,
        random() * Math.PI,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.restore();
  }

  centers.forEach(([cx, cy], index) => {
    const sheen = ctx.createRadialGradient(cx - 20, cy - 24, 8, cx, cy, SCUTE_RADIUS);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    hexPath(ctx, cx, cy, SCUTE_RADIUS);
    ctx.fill();

    if (look.pattern === 'concentric') {
      ctx.strokeStyle = 'rgba(255, 240, 186, 0.42)';
      ctx.lineWidth = 4;
      for (let ring = 1; ring <= 2; ring += 1) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, 24 * ring, 18 * ring, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (look.pattern === 'starburst') {
      ctx.strokeStyle = palette.marking;
      ctx.lineWidth = 6;
      for (let vertex = 0; vertex < 6; vertex += 1) {
        const angle = (Math.PI / 3) * vertex + Math.PI / 6;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(angle) * SCUTE_RADIUS, cy + Math.sin(angle) * SCUTE_RADIUS * 0.9);
        ctx.stroke();
      }
    } else if (look.pattern === 'reticulated') {
      ctx.strokeStyle = 'rgba(24, 20, 14, 0.52)';
      ctx.lineWidth = 3.4;
      for (let vertex = 0; vertex < 6; vertex += 1) {
        const angle = (Math.PI / 3) * vertex + Math.PI / 6;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(angle) * SCUTE_RADIUS, cy + Math.sin(angle) * SCUTE_RADIUS * 0.9);
        ctx.stroke();
      }
    } else if (look.pattern === 'spots') {
      ctx.fillStyle = palette.marking;
      ctx.globalAlpha = 0.85;
      for (let dot = 0; dot < 3; dot += 1) {
        ctx.beginPath();
        ctx.ellipse(
          cx + (random() - 0.5) * 90,
          cy + (random() - 0.5) * 80,
          7 + random() * 8,
          6 + random() * 7,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (look.pattern === 'lines') {
      ctx.strokeStyle = palette.marking;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 4;
      for (let line = -1; line <= 1; line += 1) {
        ctx.beginPath();
        ctx.moveTo(cx - 50, cy + line * 20);
        ctx.lineTo(cx + 50, cy + line * 20 + 8);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    hexPath(ctx, cx, cy, SCUTE_RADIUS);
    ctx.strokeStyle = palette.seam;
    ctx.lineWidth = index % 2 === 0 ? 7 : 6;
    ctx.stroke();
  });

  if (look.pattern === 'radial') {
    ctx.strokeStyle = 'rgba(255, 248, 214, 0.36)';
    ctx.lineWidth = 6;
    for (let index = 0; index < 28; index += 1) {
      const angle = (Math.PI * 2 * index) / 28;
      ctx.beginPath();
      ctx.moveTo(256, 256);
      ctx.lineTo(256 + Math.cos(angle) * 380, 256 + Math.sin(angle) * 380);
      ctx.stroke();
    }
  }

  if (look.texture === 'fossil') {
    ctx.strokeStyle = 'rgba(28, 24, 18, 0.42)';
    ctx.lineWidth = 2.4;
    for (let index = 0; index < 22; index += 1) {
      const x = random() * 512;
      const y = random() * 512;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (random() - 0.5) * 130, y + (random() - 0.5) * 130);
      ctx.stroke();
    }
  }
}

/** 革质甲：鳖与棱皮龟没有角质甲片，用斑驳皮革与纵棱表达。 */
function drawLeatherField(
  ctx: CanvasRenderingContext2D,
  palette: StagePalette,
  look: SpeciesLook,
  seed: number,
) {
  const random = mulberry32(seed);
  ctx.fillStyle = palette.plateA;
  ctx.fillRect(0, 0, 512, 512);

  ctx.globalAlpha = 0.3;
  for (let index = 0; index < 320; index += 1) {
    ctx.fillStyle = random() > 0.5 ? palette.plateB : palette.base;
    ctx.beginPath();
    ctx.ellipse(
      random() * 512,
      random() * 512,
      6 + random() * 22,
      4 + random() * 14,
      random() * Math.PI,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (look.pattern === 'spots') {
    ctx.fillStyle = palette.marking;
    for (let index = 0; index < 26; index += 1) {
      ctx.globalAlpha = 0.5 + random() * 0.3;
      ctx.beginPath();
      ctx.ellipse(random() * 512, random() * 512, 4 + random() * 8, 4 + random() * 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  const ridges = look.keel > 0 ? look.keel : 5;
  ctx.strokeStyle = palette.seam;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 9;
  for (let index = 1; index <= ridges; index += 1) {
    const y = (512 / (ridges + 1)) * index;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** 肋纹：真齿龟等早期近亲没有完整甲壳，背脊是一排宽肋。 */
function drawRibField(ctx: CanvasRenderingContext2D, palette: StagePalette) {
  ctx.fillStyle = palette.plateA;
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = palette.seam;
  ctx.lineWidth = 14;
  for (let index = 1; index <= 7; index += 1) {
    const y = (512 / 8) * index;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y + 10);
    ctx.stroke();
  }
  ctx.strokeStyle = palette.marking;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(256, 20);
  ctx.lineTo(256, 492);
  ctx.stroke();
}

/** 用 Canvas 画一张甲壳贴图：按物种的甲质与纹样分支。 */
function makeShellTexture(
  look: SpeciesLook,
  genome: GenomeLook | null,
  fade: number,
  dull: number,
  stageKey: string,
): THREE.CanvasTexture | null {
  const cacheKey = [
    look.code,
    look.palette.base,
    look.palette.plateA,
    look.palette.plateB,
    look.palette.seam,
    look.palette.accent,
    stageKey,
    Math.round(fade * 100),
    Math.round(dull * 100),
    genome?.albino ? 'albino' : 'normal',
    Math.round((genome?.hue ?? 0) * 100),
    Math.round((genome?.saturation ?? 0.5) * 100),
    Math.round((genome?.lightness ?? 0.4) * 100),
  ].join(':');
  const cached = shellTextures.get(cacheKey);
  if (cached) return cached;

  const palette = stagePalette(look, genome, fade, dull);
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

  const seed = speciesSeed(look.code) ^ 0x9e3779b9;

  if (look.texture === 'leather') {
    drawLeatherField(ctx, palette, look, seed);
  } else if (look.texture === 'ribs') {
    drawRibField(ctx, palette);
  } else {
    drawScuteField(ctx, palette, look, seed);
  }

  ctx.strokeStyle = palette.accent;
  ctx.globalAlpha = 0.66;
  ctx.lineWidth = look.margin ? 22 : 14;
  ctx.strokeRect(9, 9, 494, 494);
  ctx.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  shellTextures.set(cacheKey, texture);
  return texture;
}

function shortestAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/**
 * 按物种外观与生命阶段建模的龟。
 * 生态箱里由 growth 决定体长并做地面接触；图鉴用 staticMode 只做静态展示。
 */
export function Turtle({
  species,
  action,
  onFeed,
  genome = null,
  kit,
  growth = 100,
  health = 100,
  stage: stageOverride,
  sizeCm,
  unitPerCm = 0.014,
  staticMode = false,
  position = [0.55, 0.52, 0.18],
  rotationY,
  modelStyle = DEFAULT_MODEL_STYLE,
}: TurtleProps) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const tail = useRef<THREE.Group>(null);
  const legs = useRef<(THREE.Group | null)[]>([]);

  const scene = useThree((state) => state.scene);
  const supports = useRef<THREE.Object3D[]>([]);
  const scanIn = useRef(0);
  const raycaster = useRef(new THREE.Raycaster());
  const rayOrigin = useMemo(() => new THREE.Vector3(), []);
  const rayDir = useMemo(() => new THREE.Vector3(0, -1, 0), []);
  const localBottom = useRef<number | null>(null);
  const contact = useRef<{ y: number; kind: 'ground' | 'water' }>({ y: 0.52, kind: 'ground' });

  const info = useMemo(() => findSpecies(species), [species]);
  const look = useMemo(() => lookOf(species, info.model.rig), [species, info]);
  const modelStyleCfg = useMemo(() => modelStyleOf(modelStyle), [modelStyle]);
  const activeLook = useMemo(
    () => ({
      ...look,
      palette: { ...look.palette, ...(modelStyleCfg.palette ?? {}) },
      headSize: look.headSize * modelStyleCfg.headScale,
      limbScale: look.limbScale * modelStyleCfg.legScale,
    }),
    [look, modelStyleCfg],
  );
  const stage = stageOverride ?? stageForGrowth(growth);
  const stageProfile = STAGE_PROFILES[stage];
  const carapaceCm = sizeCm ?? carapaceLengthCm(info.adultSizeCm, growth);
  const condition = Math.min(1, Math.max(0, (health - 20) / 80));
  const dull = 1 - condition;
  const speed = 0.55 + condition * 0.45;

  const worldScale = useMemo(
    () => worldScaleFor(carapaceCm, look.shellLength, unitPerCm) * (genome?.sizeFactor ?? 1),
    [carapaceCm, look.shellLength, unitPerCm, genome],
  );

  const shellMap = useMemo(
    () => makeShellTexture(activeLook, genome, stageProfile.fade, dull, stage),
    [activeLook, genome, stageProfile.fade, dull, stage],
  );
  const shellBump = useMemo(makeShellBump, []);
  const skinBump = useMemo(makeSkinBump, []);

  const colors = useMemo(() => {
    const palette = stagePalette(activeLook, genome, stageProfile.fade, dull);
    const albino = genome?.albino ?? false;
    return {
      ...palette,
      plateA: palette.plateA,
      plateB: palette.plateB,
      eye: albino ? '#c0392f' : palette.eye,
      eyeWhite: albino ? '#fff0e8' : '#fdf8ea',
      ear: palette.ear,
      marking: palette.marking,
    };
  }, [activeLook, genome, stageProfile.fade, dull]);

  const shellW = look.shellWidth * stageProfile.shellScale;
  const shellH = look.shellHeight * stageProfile.shellScale;
  const shellL = look.shellLength * stageProfile.shellScale;
  const headScale = activeLook.headSize * stageProfile.headScale;
  const eyeScale = stageProfile.eyeScale * modelStyleCfg.eyeScale;
  const neckZ = -(shellL * 0.72 + look.neckLength * 0.2);
  const headZ = -(shellL * 0.9 + look.neckLength * 0.55);
  const headY = shellH * 0.2 + 0.02;

  useEffect(() => {
    localBottom.current = null;
  }, [worldScale]);

  useEffect(() => {
    supports.current = [];
    scanIn.current = 0;
  }, [kit]);

  // 静态展示：把脚底精确落到 y = 0，方便摆在标本台上。
  useEffect(() => {
    if (!staticMode) return;
    const node = root.current;
    if (!node) return;
    node.position.y = 0;
    const box = new THREE.Box3().setFromObject(node);
    node.position.y -= box.min.y;
  }, [staticMode, worldScale, species, stage]);

  // 建模风格统一作用到所有材质：金属度、粗糙度、硬边着色。
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    node.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      list.forEach((item) => {
        const mat = item as THREE.MeshStandardMaterial & { clearcoat?: number };
        mat.metalness = modelStyleCfg.metalness;
        if (modelStyleCfg.roughness > 0) mat.roughness = modelStyleCfg.roughness;
        mat.flatShading = modelStyleCfg.flat;
        if (typeof mat.clearcoat === 'number') {
          mat.clearcoat = modelStyleCfg.metalness > 0.2 ? 0.08 : modelStyleCfg.flat ? 0.2 : 0.5;
        }
        mat.needsUpdate = true;
      });
    });
  }, [modelStyleCfg, species, stage, worldScale]);

  const yOnDome = (x: number, z: number) =>
    shellH * Math.sqrt(Math.max(0, 1 - (x / shellW) ** 2 - (z / shellL) ** 2)) * 0.97 + 0.012;

  const vertebral = [-0.16, -0.08, 0, 0.08, 0.16].map((fraction, index) => {
    const z = fraction * (shellL / 0.36);
    return { z, y: yOnDome(0, z), tilt: Math.atan2(z, shellL) * 0.72, index };
  });

  const limbs = [
    { key: 'fl', pos: [shellW * 0.7, -shellH * 0.32, -shellL * 0.42], yaw: 0.38, side: 1, front: true },
    { key: 'fr', pos: [-shellW * 0.7, -shellH * 0.32, -shellL * 0.42], yaw: -0.38, side: -1, front: true },
    { key: 'bl', pos: [shellW * 0.66, -shellH * 0.32, shellL * 0.5], yaw: 0.22, side: 1, front: false },
    { key: 'br', pos: [-shellW * 0.66, -shellH * 0.32, shellL * 0.5], yaw: -0.22, side: -1, front: false },
  ] as const;

  useFrame(({ clock }, delta) => {
    const turtle = root.current;
    if (!turtle || staticMode) return;
    const t = clock.getElapsedTime() * speed;
    const ease = Math.min(1, delta * 3.2);

    scanIn.current -= delta;
    if (scanIn.current <= 0) {
      scanIn.current = 0.4;
      const found: THREE.Object3D[] = [];
      scene.traverse((node) => {
        if (node.userData?.contact) found.push(node);
      });
      supports.current = found;
    }
    if (localBottom.current === null) {
      const box = new THREE.Box3().setFromObject(turtle);
      localBottom.current = box.min.y - turtle.position.y;
    }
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
    let bob = swim ? Math.sin(t * 1.35) * 0.008 + Math.sin(t * 2.2) * 0.003 : 0;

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
      const sickTilt = dull * 0.06;
      const targetTilt =
        action === 'bask' ? -0.12 : action === 'eat' ? 0.07 : swim ? 0.02 : 0;
      body.current.rotation.x += (targetTilt + sickTilt - body.current.rotation.x) * ease;
      body.current.rotation.z = Math.sin(t * (swim ? 1.6 : 0.9)) * (swim ? 0.03 : 0.012);
    }

    if (head.current) {
      const node = head.current;
      let nextZ = headZ;
      let nextY = headY - dull * 0.035;
      if (action === 'eat') {
        const bite = Math.max(0, Math.sin(t * 6));
        nextZ = headZ - bite * 0.075;
        nextY = headY - dull * 0.035 - bite * 0.045;
      } else if (action === 'bask') {
        nextZ = headZ - 0.04;
        nextY = headY + 0.07;
      } else if (action === 'walk') {
        nextZ = headZ + Math.sin(t * 4) * 0.014;
        nextY = headY;
      }
      node.position.z += (nextZ - node.position.z) * ease;
      node.position.y += (nextY - node.position.y) * ease;
      node.rotation.z = Math.sin(t * 0.9) * 0.045;
      node.rotation.x = action === 'eat' ? Math.sin(t * 6) * 0.1 : dull * 0.08;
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

  const plastronLength = look.plastron === 'small' ? shellL * 0.58 : shellL * 0.86;

  return (
    <group
      ref={root}
      position={position}
      scale={worldScale}
      rotation={[0, rotationY ?? 0, 0]}
      onClick={
        staticMode
          ? undefined
          : (event) => {
              event.stopPropagation();
              onFeed?.();
            }
      }
      onPointerOver={
        staticMode
          ? undefined
          : () => {
              document.body.style.cursor = 'pointer';
            }
      }
      onPointerOut={
        staticMode
          ? undefined
          : () => {
              document.body.style.cursor = '';
            }
      }
    >
      <group ref={body}>
        {/* 腹甲 */}
        <mesh position={[0, -shellH * 0.5, 0.01]} scale={[shellW * 0.82, 0.036, plastronLength]}>
          <sphereGeometry args={[1, 24, 16]} />
          <meshStandardMaterial color={colors.belly} roughness={0.85} />
        </mesh>
        {[-0.11, 0, 0.11].map((fraction, index) => (
          <mesh
            key={`seam-${fraction}`}
            position={[Math.sin(index * 2.1) * 0.004, -shellH * 0.72, fraction * shellL]}
            scale={[shellW * 0.95, 0.012, 0.005]}
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color={colors.seam} roughness={0.9} />
          </mesh>
        ))}
        {look.hinge ? (
          <mesh position={[0, -shellH * 0.76, -shellL * 0.16]} scale={[shellW * 0.9, 0.01, 0.02]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color={colors.rim} roughness={0.7} />
          </mesh>
        ) : null}

        {/* 背甲：体素风用阶梯盒子，折纸风用二十面体，其余用椭球 */}
        {modelStyleCfg.shell === 'voxel' ? (
          <group>
            {[
              { y: -0.45, s: 0.94 },
              { y: 0.05, s: 1 },
              { y: 0.55, s: 0.74 },
              { y: 0.95, s: 0.42 },
            ].map((layer) => (
              <mesh
                key={`voxel-${layer.y}`}
                position={[0, layer.y * shellH, 0]}
                scale={[shellW * 2 * layer.s, shellH * 0.62, shellL * 2 * layer.s]}
                castShadow
              >
                <boxGeometry args={[1, 1, 1]} />
                <meshStandardMaterial color={layer.s === 1 ? colors.plateB : colors.plateA} />
              </mesh>
            ))}
          </group>
        ) : (
          <mesh position={[0, 0, 0]} scale={[shellW, shellH, shellL]} castShadow>
            {modelStyleCfg.shell === 'faceted' ? (
              <icosahedronGeometry args={[1, 1]} />
            ) : (
              <sphereGeometry args={[1, 44, 30]} />
            )}
            <meshPhysicalMaterial
              map={shellMap ?? undefined}
              bumpMap={shellBump ?? undefined}
              bumpScale={look.texture === 'scutes' ? 0.048 : 0.026}
              color={shellMap ? '#ffffff' : colors.plateA}
              roughness={0.42 + stageProfile.rough}
              clearcoat={look.texture === 'fossil' ? 0.18 : 0.62}
              clearcoatRoughness={0.24}
              metalness={0}
            />
          </mesh>
        )}

        {modelStyleCfg.shell === 'faceted' ? (
          <mesh scale={[shellW * 1.003, shellH * 1.003, shellL * 1.003]}>
            <icosahedronGeometry args={[1, 1]} />
            <meshBasicMaterial color={colors.rim} wireframe transparent opacity={0.32} />
          </mesh>
        ) : null}

        {modelStyleCfg.shell === 'mech' ? (
          <group>
            <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1, shellL / shellW, 1]}>
              <torusGeometry args={[shellW * 0.995, 0.014, 8, 48]} />
              <meshStandardMaterial
                color={colors.accent}
                emissive={colors.accent}
                emissiveIntensity={2.2}
                metalness={0.5}
                roughness={0.3}
              />
            </mesh>
            {[-0.55, 0, 0.55].map((zr) => (
              <mesh key={`panel-${zr}`} position={[0, shellH * 0.96, zr * shellL]}>
                <boxGeometry args={[shellW * 1.1, 0.012, 0.018]} />
                <meshStandardMaterial
                  color={colors.accent}
                  emissive={colors.accent}
                  emissiveIntensity={2.4}
                />
              </mesh>
            ))}
          </group>
        ) : null}

        {modelStyleCfg.outline ? (
          <mesh scale={[shellW * 1.055, shellH * 1.06, shellL * 1.05]}>
            <sphereGeometry args={[1, 24, 16]} />
            <meshBasicMaterial color="#2c241b" side={THREE.BackSide} />
          </mesh>
        ) : null}

        {/* 甲缘：革质甲与肋纹近亲没有明显缘盾 */}
        {modelStyleCfg.shell === 'species' && (look.texture === 'scutes' || look.texture === 'fossil') ? (
          <mesh
            position={[0, -shellH * 0.05, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[1, shellL / shellW, 1]}
          >
            <torusGeometry args={[shellW * 0.99, look.margin ? 0.03 : 0.022, 10, 56]} />
            <meshStandardMaterial color={colors.rim} roughness={0.5 + stageProfile.rough} />
          </mesh>
        ) : null}

        {/* 椎甲与纵棱 */}
        {modelStyleCfg.shell === 'species' && look.texture === 'scutes' && look.keel > 0
          ? vertebral.map((plate) => (
              <mesh
                key={`v-${plate.index}`}
                position={[0, plate.y - 0.01, plate.z]}
                rotation={[plate.tilt * 0.35, 0, 0]}
              >
                <cylinderGeometry args={[0.052, 0.048, 0.008, 6]} />
                <meshStandardMaterial color={colors.plateB} roughness={0.55 + stageProfile.rough} />
              </mesh>
            ))
          : null}
        {modelStyleCfg.shell === 'species' && look.texture === 'scutes' && look.keel >= 3
          ? [-1, 1].map((side) => (
              <mesh
                key={`lateral-${side}`}
                position={[side * shellW * 0.42, shellH * 0.72, 0]}
                rotation={[0, 0, side * 0.1]}
                scale={[0.045, 0.016, shellL * 1.5]}
              >
                <boxGeometry args={[1, 1, 1]} />
                <meshStandardMaterial color={colors.plateB} roughness={0.6} />
              </mesh>
            ))
          : null}

        {/* 背脊棘刺（鳄龟、原颚龟等） */}
        {modelStyleCfg.shell === 'species' && look.spikes
          ? vertebral.map((plate) => (
              <mesh
                key={`spike-${plate.index}`}
                position={[0, plate.y + 0.02, plate.z]}
                rotation={[plate.tilt, 0, 0]}
              >
                <coneGeometry args={[0.022, 0.055, 6]} />
                <meshStandardMaterial color={colors.plateB} roughness={0.7} />
              </mesh>
            ))
          : null}

        {/* 后缘锯齿（拟鳄龟、中国龟等） */}
        {modelStyleCfg.shell === 'species' && look.serrated
          ? [-0.55, 0, 0.55].map((fraction) => (
              <mesh
                key={`serrated-${fraction}`}
                position={[fraction * shellW, -shellH * 0.05, shellL * 0.96]}
                rotation={[Math.PI / 2, 0, 0]}
              >
                <coneGeometry args={[0.03, 0.07, 5]} />
                <meshStandardMaterial color={colors.rim} roughness={0.7} />
              </mesh>
            ))
          : null}

        {/* 甲面磨损：老年体加几块浅色斑 */}
        {stageProfile.fade > 0
          ? [
              [-0.45, 0.55],
              [0.3, -0.2],
            ].map(([x, z]) => (
              <mesh
                key={`wear-${x}`}
                position={[x * shellW, yOnDome(x * shellW, z * shellL * 0.5), z * shellL * 0.5]}
                rotation={[0, 0, x]}
                scale={[shellW * 0.16, 0.004, shellL * 0.12]}
              >
                <sphereGeometry args={[1, 12, 8]} />
                <meshStandardMaterial color={colors.belly} transparent opacity={0.4} roughness={1} />
              </mesh>
            ))
          : null}

        {/* 颈 */}
        <mesh
          position={[0, headY - 0.02, neckZ]}
          rotation={[0.5, 0, 0]}
          scale={[0.08, 0.078, look.neckLength * 0.55]}
          castShadow
        >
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
            position={[0, headY - 0.01 - index * 0.018, neckZ - index * 0.032]}
            rotation={[Math.PI / 2 - 0.45, 0, 0]}
            scale={[1, 0.88, 1]}
          >
            <torusGeometry args={[0.06 - index * 0.003, 0.0065, 6, 22]} />
            <meshStandardMaterial color={colors.skin} roughness={0.72} />
          </mesh>
        ))}

        {/* 头 */}
        <group ref={head} position={[0, headY, headZ]}>
          {modelStyleCfg.shell === 'voxel' ? (
            <mesh position={[0, -0.005, -0.02]} scale={[0.19 * headScale, 0.155 * headScale, 0.2 * headScale]} castShadow>
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial color={colors.skin} />
            </mesh>
          ) : (
            <mesh
              position={[0, 0, -0.035]}
              scale={[0.105 * headScale, 0.098 * headScale, 0.118 * headScale]}
              castShadow
            >
              <sphereGeometry args={[1, 32, 24]} />
              <meshStandardMaterial
                color={colors.skin}
                roughness={0.58}
                bumpMap={skinBump ?? undefined}
                bumpScale={0.0045}
              />
            </mesh>
          )}

          {modelStyleCfg.outline ? (
            <mesh position={[0, 0, -0.035]} scale={[0.112 * headScale, 0.105 * headScale, 0.126 * headScale]}>
              <sphereGeometry args={[1, 20, 14]} />
              <meshBasicMaterial color="#2c241b" side={THREE.BackSide} />
            </mesh>
          ) : null}

          {modelStyleCfg.inkMark ? (
            <mesh position={[0, 0.088 * headScale, 0.012]} scale={[0.019, 0.012, 0.05]}>
              <sphereGeometry args={[1, 10, 8]} />
              <meshStandardMaterial color={colors.accent} roughness={0.6} />
            </mesh>
          ) : null}

          {look.snout === 'tube' ? (
            <mesh position={[0, -0.02, -0.17 * headScale]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.026, 0.03, 0.09, 12]} />
              <meshStandardMaterial color={colors.skin} roughness={0.6} />
            </mesh>
          ) : (
            <>
              {/* 吻部 */}
              <mesh
                position={[0, -0.034, -0.152 * headScale]}
                scale={[
                  0.062 * headScale,
                  0.05 * headScale,
                  (look.snout === 'long' ? 0.08 : look.snout === 'beak' ? 0.075 : 0.06) * headScale,
                ]}
              >
                <sphereGeometry args={[1, 22, 16]} />
                <meshStandardMaterial color={colors.skin} roughness={0.58} />
              </mesh>
              {look.snout === 'beak' ? (
                <mesh position={[0, -0.03, -0.21 * headScale]} rotation={[Math.PI / 2, 0, 0]}>
                  <coneGeometry args={[0.022, 0.055, 6]} />
                  <meshStandardMaterial color={colors.rim} roughness={0.45} />
                </mesh>
              ) : null}
            </>
          )}

          {/* 下颚 */}
          <mesh position={[0, -0.072 * headScale, -0.135 * headScale]} scale={[0.055, 0.026, 0.058]}>
            <sphereGeometry args={[1, 20, 14]} />
            <meshStandardMaterial color={colors.skin} roughness={0.62} />
          </mesh>

          {/* 鼻孔 */}
          {[0.014, -0.014].map((x) => (
            <mesh key={x} position={[x * headScale, -0.03, -0.207 * headScale]}>
              <sphereGeometry args={[0.0055, 8, 6]} />
              <meshStandardMaterial color="#3a2f23" roughness={0.8} />
            </mesh>
          ))}

          {/* 眼睛：风格决定眼型，幼体更大、老年略小 */}
          {modelStyleCfg.eyes === 'dot'
            ? [1, -1].map((side) => (
                <group
                  key={`dot-${side}`}
                  position={[side * 0.052 * headScale, 0.03 * headScale, -0.098 * headScale]}
                  scale={eyeScale}
                >
                  <mesh scale={[0.023, 0.029, 0.017]}>
                    <sphereGeometry args={[1, 14, 12]} />
                    <meshStandardMaterial color={colors.eye} roughness={0.35} />
                  </mesh>
                  <mesh position={[side * 0.006, 0.008, -0.014]}>
                    <sphereGeometry args={[0.006, 8, 6]} />
                    <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={1.2} />
                  </mesh>
                </group>
              ))
            : modelStyleCfg.eyes === 'slit'
              ? [1, -1].map((side) => (
                  <group
                    key={`slit-${side}`}
                    position={[side * 0.052 * headScale, 0.03 * headScale, -0.098 * headScale]}
                    scale={eyeScale}
                  >
                    <mesh scale={[0.021, 0.024, 0.015]}>
                      <sphereGeometry args={[1, 14, 12]} />
                      <meshStandardMaterial color={colors.eye} roughness={0.25} />
                    </mesh>
                    <mesh position={[0, 0, -0.014]} scale={[0.004, 0.016, 0.003]}>
                      <boxGeometry args={[1, 1, 1]} />
                      <meshStandardMaterial color="#16130e" roughness={0.3} />
                    </mesh>
                  </group>
                ))
              : modelStyleCfg.eyes === 'glow'
                ? [1, -1].map((side) => (
                    <group
                      key={`glow-${side}`}
                      position={[side * 0.052 * headScale, 0.032 * headScale, -0.1 * headScale]}
                      scale={eyeScale}
                    >
                      <mesh scale={[0.021, 0.021, 0.017]}>
                        <sphereGeometry args={[1, 14, 12]} />
                        <meshStandardMaterial
                          color={colors.eye}
                          emissive={modelStyleCfg.emissive ?? colors.eye}
                          emissiveIntensity={2.6}
                          metalness={0.3}
                          roughness={0.25}
                        />
                      </mesh>
                      <mesh position={[0, 0, -0.011]} scale={[0.007, 0.007, 0.005]}>
                        <sphereGeometry args={[1, 10, 8]} />
                        <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={2.2} />
                      </mesh>
                    </group>
                  ))
                : [1, -1].map((side) => (
                    <group
                      key={side}
                      position={[side * 0.06 * headScale, 0.026 * headScale, -0.112 * headScale]}
                      scale={eyeScale}
                    >
                      <mesh scale={[0.033, 0.04, 0.027]}>
                        <sphereGeometry args={[1, 20, 16]} />
                        <meshStandardMaterial color={colors.eyeWhite} roughness={0.28} />
                      </mesh>
                      <mesh position={[0, -0.002, -0.021]} scale={[0.02, 0.027, 0.016]}>
                        <sphereGeometry args={[1, 18, 14]} />
                        <meshStandardMaterial color={colors.eye} roughness={0.14} />
                      </mesh>
                      <mesh position={[side * 0.007, 0.011, -0.032]}>
                        <sphereGeometry args={[0.008, 10, 8]} />
                        <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={1.5} roughness={0.1} />
                      </mesh>
                      <mesh position={[side * -0.006, -0.01, -0.033]}>
                        <sphereGeometry args={[0.0042, 8, 6]} />
                        <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.9} roughness={0.1} />
                      </mesh>
                      <mesh position={[0, 0.033, -0.006]} rotation={[0.35, 0, side * -0.18]} scale={[0.04, 0.016, 0.03]}>
                        <sphereGeometry args={[1, 16, 12]} />
                        <meshStandardMaterial color={colors.skin} roughness={0.6} />
                      </mesh>
                    </group>
                  ))}

          {/* 微笑 */}
          <mesh position={[0, -0.074 * headScale, -0.194 * headScale]} rotation={[0.42, 0, Math.PI]}>
            <torusGeometry args={[0.025 * headScale, 0.0035, 6, 20, Math.PI]} />
            <meshStandardMaterial color="#5b4632" roughness={0.6} />
          </mesh>

          {/* 红耳斑 */}
          {look.headMark === 'ear' && colors.ear
            ? [1, -1].map((side) => (
                <mesh
                  key={`ear-${side}`}
                  position={[side * 0.096 * headScale, 0.016 * headScale, -0.075 * headScale]}
                  rotation={[0, side * 0.3, side * -0.2]}
                  scale={[0.016, 0.024, 0.03]}
                >
                  <sphereGeometry args={[1, 14, 10]} />
                  <meshStandardMaterial color={colors.ear ?? '#d8382b'} roughness={0.55} />
                </mesh>
              ))
            : null}

          {/* 四眼斑（四眼斑水龟） */}
          {look.headMark === 'eyes'
            ? [
                [0.045, 0.05, -0.05],
                [-0.045, 0.05, -0.05],
                [0.05, 0.03, 0.02],
                [-0.05, 0.03, 0.02],
              ].map(([x, y, z]) => (
                <mesh key={`eye-spot-${x}`} position={[x * headScale, y * headScale, z * headScale]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[0.013, 0.005, 6, 16]} />
                  <meshStandardMaterial color={colors.marking} roughness={0.5} />
                </mesh>
              ))
            : null}

          {/* 头部条纹（草龟、黄缘等） */}
          {look.headMark === 'stripe'
            ? [1, -1].map((side) => (
                <mesh
                  key={`stripe-${side}`}
                  position={[side * 0.07 * headScale, 0.02 * headScale, -0.1 * headScale]}
                  rotation={[0, side * 0.25, side * 0.1]}
                  scale={[0.008, 0.012, 0.075]}
                >
                  <boxGeometry args={[1, 1, 1]} />
                  <meshStandardMaterial color={colors.marking} roughness={0.55} />
                </mesh>
              ))
            : null}

          {/* 头部斑点（斑点池龟） */}
          {look.headMark === 'spots'
            ? [
                [0.03, 0.05, -0.08],
                [-0.04, 0.04, -0.06],
                [0.01, 0.02, -0.14],
              ].map(([x, y, z]) => (
                <mesh key={`head-spot-${x}-${z}`} position={[x * headScale, y * headScale, z * headScale]}>
                  <sphereGeometry args={[0.009, 8, 6]} />
                  <meshStandardMaterial color={colors.marking} roughness={0.5} />
                </mesh>
              ))
            : null}

          {/* 角（卷角龟） */}
          {look.horns
            ? [1, -1].map((side) => (
                <mesh
                  key={`horn-${side}`}
                  position={[side * 0.1 * headScale, 0.06 * headScale, 0.02]}
                  rotation={[0.3, 0, side * -0.9]}
                >
                  <coneGeometry args={[0.02, 0.11, 6]} />
                  <meshStandardMaterial color={colors.rim} roughness={0.7} />
                </mesh>
              ))
            : null}
        </group>

        {/* 四肢 */}
        {limbs.map((limb, index) => {
          const scale = activeLook.limbScale;
          const isFlipper = look.limb === 'flipper';
          const frontLength = isFlipper ? 0.3 : 0;
          return (
            <group
              key={limb.key}
              ref={(node) => {
                legs.current[index] = node;
              }}
              position={[limb.pos[0], limb.pos[1], limb.pos[2]]}
              rotation={[0, limb.yaw, 0]}
            >
              {isFlipper ? (
                <mesh
                  position={[limb.side * 0.04, -0.01, limb.front ? -frontLength * 0.45 : 0.04]}
                  rotation={[0, limb.front ? 0.1 : 0, limb.side * 0.08]}
                  scale={[
                    (limb.front ? 0.085 : 0.06) * scale,
                    0.02 * scale,
                    (limb.front ? frontLength : 0.15) * scale,
                  ]}
                  castShadow
                >
                  <sphereGeometry args={[1, 20, 14]} />
                  <meshStandardMaterial color={colors.skin} roughness={0.55} />
                </mesh>
              ) : look.limb === 'columnar' ? (
                <>
                  <mesh position={[0, -0.05, 0]} scale={[0.075 * scale, 0.11 * scale, 0.08 * scale]} castShadow>
                    <cylinderGeometry args={[1, 1.1, 1, 14]} />
                    <meshStandardMaterial
                      color={colors.skin}
                      roughness={0.8}
                      bumpMap={skinBump ?? undefined}
                      bumpScale={0.008}
                    />
                  </mesh>
                  <mesh position={[0, -0.118, -0.008]} scale={[0.075 * scale, 0.035 * scale, 0.085 * scale]}>
                    <cylinderGeometry args={[1, 1, 1, 16]} />
                    <meshStandardMaterial color={colors.skin} roughness={0.82} />
                  </mesh>
                  {[-0.025, 0, 0.025].map((toe) => (
                    <mesh key={toe} position={[toe * scale, -0.13, -0.07]} rotation={[Math.PI / 2, 0, 0]}>
                      <coneGeometry args={[0.008, 0.022, 6]} />
                      <meshStandardMaterial color="#e8dcc0" roughness={0.5} />
                    </mesh>
                  ))}
                </>
              ) : look.limb === 'paddle' ? (
                <>
                  <mesh position={[0, -0.055, -0.01]} scale={[0.07 * scale, 0.03 * scale, 0.1 * scale]} castShadow>
                    <sphereGeometry args={[1, 18, 12]} />
                    <meshStandardMaterial color={colors.skin} roughness={0.62} />
                  </mesh>
                  {[-0.03, 0, 0.03].map((toe) => (
                    <mesh key={toe} position={[toe * scale, -0.085, -0.098]} rotation={[Math.PI / 2, 0, 0]}>
                      <coneGeometry args={[0.009, 0.03, 7]} />
                      <meshStandardMaterial color="#efe4cc" roughness={0.45} />
                    </mesh>
                  ))}
                </>
              ) : (
                <>
                  <mesh position={[0, -0.035, 0]} rotation={[0, 0, limb.side * 0.2]} castShadow>
                    <capsuleGeometry args={[0.052 * scale, 0.082 * scale, 6, 14]} />
                    <meshStandardMaterial
                      color={colors.skin}
                      roughness={0.66}
                      bumpMap={skinBump ?? undefined}
                      bumpScale={0.005}
                    />
                  </mesh>
                  <mesh position={[0, -0.108, -0.02]} scale={[0.066 * scale, 0.03 * scale, 0.082 * scale]} castShadow>
                    <sphereGeometry args={[1, 18, 12]} />
                    <meshStandardMaterial color={colors.skin} roughness={0.68} />
                  </mesh>
                  {look.limb === 'webbed' ? (
                    <mesh position={[0, -0.1, -0.06]} scale={[0.055 * scale, 0.006, 0.05 * scale]}>
                      <sphereGeometry args={[1, 12, 8]} />
                      <meshStandardMaterial color={colors.skin} transparent opacity={0.85} roughness={0.7} />
                    </mesh>
                  ) : null}
                  {[-0.036, 0, 0.036].map((toe) => (
                    <mesh
                      key={toe}
                      position={[toe * scale, -0.116, -0.075]}
                      rotation={[Math.PI / 2, 0, 0]}
                    >
                      <coneGeometry args={[0.011, (look.limb === 'clawed' ? 0.048 : 0.036) * scale, 8]} />
                      <meshStandardMaterial color="#f5ecd6" roughness={0.4} />
                    </mesh>
                  ))}
                </>
              )}
            </group>
          );
        })}

        {/* 尾 */}
        <group ref={tail} position={[0, -shellH * 0.18, shellL * 0.94]}>
          <mesh scale={[0.045, 0.038, 0.06]} castShadow>
            <sphereGeometry args={[1, 14, 10]} />
            <meshStandardMaterial color={colors.skin} roughness={0.7} />
          </mesh>
          <mesh
            position={[0, -0.004, look.tailLength * 0.6]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[1, 1, 1]}
            castShadow
          >
            <coneGeometry args={[0.03, look.tailLength * 1.2, 9]} />
            <meshStandardMaterial color={colors.skin} roughness={0.7} />
          </mesh>
          {look.tailSerrated
            ? [0.25, 0.45, 0.65].map((fraction) => (
                <mesh
                  key={`tail-spike-${fraction}`}
                  position={[0, 0.02, look.tailLength * fraction]}
                  rotation={[0, 0, 0]}
                >
                  <coneGeometry args={[0.008, 0.025, 5]} />
                  <meshStandardMaterial color={colors.skin} roughness={0.72} />
                </mesh>
              ))
            : null}
        </group>
      </group>
    </group>
  );
}

/** 图鉴标本台使用的静态展示龟：不跑接触射线、不响应点击。 */
export function TurtleFigure(props: TurtleProps) {
  return <Turtle {...props} staticMode />;
}
