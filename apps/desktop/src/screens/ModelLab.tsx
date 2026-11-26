import { Canvas } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';

type ShellMode = 'smooth' | 'scutes' | 'plates' | 'voxel' | 'faceted' | 'mech';
type LimbKind = 'capsule' | 'box' | 'cylinder' | 'hopper' | 'paper';
type EyeKind = 'cute' | 'dot' | 'glow' | 'slit';

interface LabPalette {
  shell: string;
  plate: string;
  skin: string;
  belly: string;
  rim: string;
  eye: string;
  accent: string;
}

interface LabForm {
  shellW: number;
  shellH: number;
  shellL: number;
  head: number;
  eye: number;
  neck: number;
  leg: number;
  tail: number;
  segments: number;
  flat: boolean;
  metalness: number;
  roughness: number;
  emissive: string | null;
  shellMode: ShellMode;
  limb: LimbKind;
  eyes: EyeKind;
  outline: boolean;
  inkMark: boolean;
  tilt: number;
}

interface VariantSpec {
  no: string;
  name: string;
  note: string;
  palette: LabPalette;
  form: LabForm;
}

const baseForm: LabForm = {
  shellW: 0.34,
  shellH: 0.19,
  shellL: 0.37,
  head: 1,
  eye: 1.1,
  neck: 0.18,
  leg: 1,
  tail: 0.1,
  segments: 32,
  flat: false,
  metalness: 0,
  roughness: 0.45,
  emissive: null,
  shellMode: 'scutes',
  limb: 'capsule',
  eyes: 'cute',
  outline: false,
  inkMark: false,
  tilt: 0,
};

const VARIANTS: VariantSpec[] = [
  {
    no: '01',
    name: '经典卡通',
    note: '现有风格：圆甲、亮缘、大眼高光，适合游戏主角。',
    palette: {
      shell: '#5d7f3c',
      plate: '#7fa356',
      skin: '#8fae5b',
      belly: '#efe3b0',
      rim: '#d8c15c',
      eye: '#241d16',
      accent: '#e6dc8c',
    },
    form: { ...baseForm },
  },
  {
    no: '02',
    name: 'Q 版大头',
    note: '壳缩小、头放大到 1.55 倍，眼睛更圆，走呆萌手办路线。',
    palette: {
      shell: '#4f8f72',
      plate: '#6fae8d',
      skin: '#7fc09c',
      belly: '#e7f2d8',
      rim: '#f0d06a',
      eye: '#1f261f',
      accent: '#d8ecae',
    },
    form: {
      ...baseForm,
      shellW: 0.29,
      shellH: 0.16,
      shellL: 0.31,
      head: 1.55,
      eye: 1.7,
      neck: 0.1,
      leg: 0.86,
      tail: 0.06,
    },
  },
  {
    no: '03',
    name: '写实比例',
    note: '小头、竖瞳、深色甲片，按真实淡水龟比例收窄头颈。',
    palette: {
      shell: '#4b4a2c',
      plate: '#6c6a3c',
      skin: '#7c7a4a',
      belly: '#d9cfa2',
      rim: '#b7a95c',
      eye: '#c9a13a',
      accent: '#8e8a55',
    },
    form: {
      ...baseForm,
      shellW: 0.37,
      shellH: 0.23,
      shellL: 0.41,
      head: 0.82,
      eye: 0.6,
      neck: 0.13,
      leg: 1.06,
      tail: 0.08,
      roughness: 0.66,
      eyes: 'slit',
      tilt: 0.04,
    },
  },
  {
    no: '04',
    name: '低多边形',
    note: '16 面以下的硬切面，扁平着色，独立游戏常见的省面风格。',
    palette: {
      shell: '#5f6b37',
      plate: '#7d8a48',
      skin: '#8b9557',
      belly: '#e3dcb4',
      rim: '#c3b45f',
      eye: '#20231a',
      accent: '#a8b06a',
    },
    form: {
      ...baseForm,
      segments: 7,
      flat: true,
      roughness: 0.82,
      eyes: 'dot',
      limb: 'capsule',
      head: 1.02,
    },
  },
  {
    no: '05',
    name: '黏土手办',
    note: '全哑光、无高光，粗脚掌与豆豆眼，像捏出来的软陶摆件。',
    palette: {
      shell: '#c98f63',
      plate: '#ddab7d',
      skin: '#e2b184',
      belly: '#f5e2bf',
      rim: '#a86c45',
      eye: '#3a2a20',
      accent: '#f0cba4',
    },
    form: {
      ...baseForm,
      shellW: 0.33,
      shellH: 0.2,
      shellL: 0.35,
      head: 1.15,
      eye: 0.85,
      leg: 1.35,
      tail: 0.07,
      roughness: 1,
      eyes: 'dot',
      limb: 'hopper',
    },
  },
  {
    no: '06',
    name: '青铜雕塑',
    note: '金属铸造质感、深铜绿锈，适合博物馆与图鉴底座展示。',
    palette: {
      shell: '#8a7038',
      plate: '#9c8044',
      skin: '#8a7038',
      belly: '#6f5a2e',
      rim: '#5f9b86',
      eye: '#2f2818',
      accent: '#5f9b86',
    },
    form: {
      ...baseForm,
      metalness: 0.4,
      roughness: 0.4,
      shellMode: 'plates',
      eyes: 'dot',
      limb: 'cylinder',
      tail: 0.07,
    },
  },
  {
    no: '07',
    name: '水墨国风',
    note: '米白甲面 + 墨线勾边，头顶一点朱砂，配描边渲染。',
    palette: {
      shell: '#e6dcc2',
      plate: '#eee5cd',
      skin: '#cfc2a4',
      belly: '#f5eedd',
      rim: '#3a342c',
      eye: '#2a241c',
      accent: '#b23a2f',
    },
    form: {
      ...baseForm,
      head: 1.05,
      eye: 0.8,
      roughness: 0.78,
      eyes: 'dot',
      outline: true,
      inkMark: true,
      shellMode: 'scutes',
    },
  },
  {
    no: '08',
    name: '体素方块',
    note: '全盒子搭建：阶梯甲、方块头、方块脚，像素游戏风。',
    palette: {
      shell: '#b08a55',
      plate: '#c9a469',
      skin: '#8aa05a',
      belly: '#e6d6ac',
      rim: '#8a6a35',
      eye: '#20211c',
      accent: '#e0c58c',
    },
    form: {
      ...baseForm,
      shellW: 0.34,
      shellH: 0.2,
      shellL: 0.36,
      head: 1.2,
      eye: 0.9,
      neck: 0.1,
      leg: 1,
      shellMode: 'voxel',
      limb: 'box',
      eyes: 'dot',
      segments: 4,
      flat: true,
      roughness: 0.9,
    },
  },
  {
    no: '09',
    name: '折纸纸艺',
    note: '二十面体折面甲壳 + 线框折痕，牛皮纸与米白配色。',
    palette: {
      shell: '#c9a36a',
      plate: '#e3c78f',
      skin: '#b98f5d',
      belly: '#f2e4c6',
      rim: '#9c6b3c',
      eye: '#2c241b',
      accent: '#7f9f6a',
    },
    form: {
      ...baseForm,
      shellW: 0.35,
      shellH: 0.17,
      shellL: 0.37,
      head: 1.02,
      eye: 0.75,
      roughness: 0.92,
      shellMode: 'faceted',
      limb: 'paper',
      eyes: 'dot',
      segments: 5,
      flat: true,
    },
  },
  {
    no: '10',
    name: '机械赛博',
    note: '枪灰装甲、发光接缝与青色电子眼，硬边机械龟。',
    palette: {
      shell: '#5a6672',
      plate: '#6b7884',
      skin: '#3a434c',
      belly: '#59636b',
      rim: '#8ee6ff',
      eye: '#39d7ff',
      accent: '#39d7ff',
    },
    form: {
      ...baseForm,
      metalness: 0.4,
      roughness: 0.34,
      emissive: '#39d7ff',
      shellMode: 'mech',
      eyes: 'glow',
      limb: 'cylinder',
      segments: 28,
      tilt: 0.02,
    },
  },
];

export function ModelLab() {
  useEffect(() => {
    document.body.classList.add('lab-mode');
    return () => {
      document.body.classList.remove('lab-mode');
    };
  }, []);

  return (
    <div className="model-lab">
      <header className="lab-head">
        <div>
          <h1>乌龟建模选型 · 10 套候选</h1>
          <p>
            每套都是独立生成的 3D 模型，比例、甲壳结构、眼睛与材质各不相同。
            看完在对话里回复编号即可（例如「选 07」），我再把选中方案接回生态箱与图鉴。
          </p>
        </div>
        <span className="lab-count">10 / 10</span>
      </header>

      <div className="lab-grid">
        {VARIANTS.map((spec) => (
          <article key={spec.no} className="lab-card">
            <div className="lab-canvas">
              <Canvas
                dpr={[1, 1.5]}
                frameloop="demand"
                camera={{ position: [1.05, 0.86, 1.95], fov: 34 }}
                gl={{ antialias: true, alpha: true }}
              >
                <VariantLight />
                <VariantTurtle spec={spec} />
              </Canvas>
              <span className="lab-no">{spec.no}</span>
            </div>
            <div className="lab-text">
              <strong>{spec.name}</strong>
              <p>{spec.note}</p>
            </div>
          </article>
        ))}
      </div>

      <footer className="lab-foot">
        预览地址：<code>http://localhost:5173/#model-lab</code>
      </footer>
    </div>
  );
}

function VariantLight() {
  return (
    <>
      <ambientLight intensity={0.85} />
      <hemisphereLight args={['#eaf2ff', '#3d3428', 0.55]} />
      <directionalLight position={[2.4, 3.2, 2.6]} intensity={1.55} />
      <directionalLight position={[-2.2, 1.4, -1.8]} intensity={0.5} color="#cfe6ff" />
      <pointLight position={[0.6, 1.2, 2.2]} intensity={1.1} color="#fff1d6" />
    </>
  );
}

function VariantTurtle({ spec }: { spec: VariantSpec }) {
  const f = spec.form;
  const p = spec.palette;
  const w = f.shellW;
  const h = f.shellH;
  const l = f.shellL;
  const headScale = f.head;
  const neckZ = -(l * 0.8 + f.neck * 0.25);
  const headZ = -(l * 0.95 + f.neck * 0.6);
  const headY = h * 0.2 + 0.02;
  const feetY = -h - 0.12;

  const yOnDome = (x: number, z: number) =>
    h * Math.sqrt(Math.max(0, 1 - (x / w) ** 2 - (z / l) ** 2)) * 0.96 + 0.012;

  const scuteRows = [-0.1, 0, 0.1];
  const scuteCols = [-0.42, 0, 0.42];

  const limbs = [
    { pos: [w * 0.72, -h * 0.55, -l * 0.42], yaw: 0.35, side: 1, front: true },
    { pos: [-w * 0.72, -h * 0.55, -l * 0.42], yaw: -0.35, side: -1, front: true },
    { pos: [w * 0.68, -h * 0.55, l * 0.48], yaw: 0.2, side: 1, front: false },
    { pos: [-w * 0.68, -h * 0.55, l * 0.48], yaw: -0.2, side: -1, front: false },
  ] as const;

  return (
    <group rotation={[f.tilt, Math.PI - 0.25, 0]} position={[0, 0.02, 0]}>
      <Pedestal spec={spec} y={feetY - 0.02} />

      {/* 腹甲 */}
      <mesh position={[0, -h * 0.55, 0.01]} scale={[w * 0.84, 0.045, l * 0.84]}>
        <sphereGeometry args={[1, 20, 12]} />
        <Surface color={p.belly} form={f} />
      </mesh>

      {/* 背甲 */}
      {f.shellMode === 'voxel' ? (
        <VoxelShell spec={spec} />
      ) : f.shellMode === 'faceted' ? (
        <mesh scale={[w, h, l]}>
          <icosahedronGeometry args={[1, 1]} />
          <Surface color={p.plate} form={f} />
        </mesh>
      ) : (
        <mesh scale={[w, h, l]}>
          <sphereGeometry args={[1, f.segments, Math.max(8, Math.round(f.segments * 0.7))]} />
          <Surface color={p.plate} form={f} />
        </mesh>
      )}

      {/* 甲缝 / 甲缘 */}
      {f.shellMode !== 'voxel' ? (
        <mesh position={[0, -h * 0.02, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, l / w, 1]}>
          <torusGeometry args={[w * 0.985, f.shellMode === 'plates' ? 0.03 : 0.024, 8, 40]} />
          <Surface color={p.rim} form={f} glow={f.shellMode === 'mech'} />
        </mesh>
      ) : null}

      {/* 甲片 */}
      {f.shellMode === 'scutes'
        ? scuteRows.map((zr) =>
            scuteCols.map((xr) => {
              const x = xr * w;
              const z = zr * l * 1.9;
              const radius = xr === 0 ? 0.055 : 0.045;
              return (
                <mesh
                  key={`scute-${zr}-${xr}`}
                  position={[x, yOnDome(x, z), z]}
                  rotation={[Math.atan2(z, l) * 0.42, 0, -Math.atan2(x, w) * 0.3]}
                >
                  <cylinderGeometry args={[radius, radius * 0.94, 0.018, 6]} />
                  <Surface color={p.shell} form={f} />
                </mesh>
              );
            }),
          )
        : null}

      {f.shellMode === 'plates'
        ? scuteCols.map((xr) => (
            <mesh
              key={`plate-${xr}`}
              position={[xr * w * 0.9, h * 0.42, 0]}
              rotation={[0, 0, xr * 0.2]}
              scale={[w * 0.62, h * 0.66, l * 1.04]}
            >
              <sphereGeometry args={[1, 10, 8]} />
              <Surface color={p.shell} form={f} />
            </mesh>
          ))
        : null}

      {f.shellMode === 'mech' ? <MechDetails spec={spec} /> : null}
      {f.shellMode === 'faceted' ? (
        <mesh scale={[w * 1.002, h * 1.002, l * 1.002]}>
          <icosahedronGeometry args={[1, 1]} />
          <meshBasicMaterial color={p.rim} wireframe transparent opacity={0.32} />
        </mesh>
      ) : null}

      {f.outline ? <Outline scale={[w * 1.05, h * 1.06, l * 1.04]} /> : null}

      {/* 颈 */}
      <mesh
        position={[0, headY - 0.03, neckZ]}
        rotation={[0.45, 0, 0]}
        scale={[0.078, 0.076, f.neck * 0.65]}
      >
        <sphereGeometry args={[1, 18, 12]} />
        <Surface color={p.skin} form={f} />
      </mesh>

      {/* 头 */}
      <group position={[0, headY, headZ]}>
        {f.shellMode === 'voxel' ? (
          <mesh position={[0, -0.005, -0.02]} scale={[0.19 * headScale, 0.155 * headScale, 0.2 * headScale]}>
            <boxGeometry args={[1, 1, 1]} />
            <Surface color={p.skin} form={f} />
          </mesh>
        ) : (
          <mesh scale={[0.105 * headScale, 0.098 * headScale, 0.118 * headScale]}>
            <sphereGeometry args={[1, f.segments, Math.max(8, Math.round(f.segments * 0.75))]} />
            <Surface color={p.skin} form={f} />
          </mesh>
        )}
        {f.head > 1.3 ? (
          <mesh position={[0, -0.02, -0.11 * headScale]} scale={[0.06, 0.05, 0.05]}>
            <sphereGeometry args={[1, 12, 10]} />
            <Surface color={p.skin} form={f} />
          </mesh>
        ) : null}

        {f.inkMark ? (
          <mesh position={[0, 0.085 * headScale, 0.03]} scale={[0.018, 0.012, 0.055]}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshStandardMaterial color={p.accent} roughness={0.6} />
          </mesh>
        ) : null}

        <Eyes spec={spec} headScale={headScale} />

        {f.outline ? <Outline scale={[0.118 * headScale, 0.11 * headScale, 0.132 * headScale]} y={0} /> : null}
      </group>

      {/* 四肢 */}
      {limbs.map((limb) => (
        <Limb key={`${limb.pos[0]}-${limb.pos[2]}`} spec={spec} limb={limb} />
      ))}

      {/* 尾 */}
      <mesh position={[0, -h * 0.18, l * 0.95]} rotation={[Math.PI / 2 + 0.14, 0, 0]}>
        <coneGeometry args={[0.03, f.tail, 8]} />
        <Surface color={p.skin} form={f} />
      </mesh>
    </group>
  );
}

function Surface({
  color,
  form,
  glow = false,
}: {
  color: string;
  form: LabForm;
  glow?: boolean;
}) {
  return (
    <meshStandardMaterial
      color={color}
      metalness={form.metalness}
      roughness={form.roughness}
      flatShading={form.flat}
      emissive={glow && form.emissive ? form.emissive : '#000000'}
      emissiveIntensity={glow ? 1.4 : 0}
    />
  );
}

function Outline({
  scale,
  y = 0,
}: {
  scale: [number, number, number];
  y?: number;
}) {
  return (
    <mesh position={[0, y, 0]} scale={scale}>
      <sphereGeometry args={[1, 20, 14]} />
      <meshBasicMaterial color="#2c241b" side={THREE.BackSide} />
    </mesh>
  );
}

function Eyes({ spec, headScale }: { spec: VariantSpec; headScale: number }) {
  const f = spec.form;
  const p = spec.palette;
  const voxel = f.shellMode === 'voxel';
  return (
    <>
      {[1, -1].map((side) => {
        const x = side * (voxel ? 0.06 : 0.045) * headScale;
        const y = (voxel ? 0.032 : 0.03) * headScale;
        const z = (voxel ? -0.122 : -0.086) * headScale;
        if (f.eyes === 'glow') {
          return (
            <group key={side} position={[x, y, z]}>
              <mesh scale={[0.022, 0.022, 0.018]}>
                <sphereGeometry args={[1, 14, 12]} />
                <meshStandardMaterial
                  color={p.eye}
                  emissive={p.eye}
                  emissiveIntensity={3}
                  metalness={0.3}
                  roughness={0.25}
                />
              </mesh>
              <mesh position={[0, 0, -0.012]} scale={[0.008, 0.008, 0.006]}>
                <sphereGeometry args={[1, 10, 8]} />
                <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={2.4} />
              </mesh>
            </group>
          );
        }
        if (f.eyes === 'dot') {
          if (voxel) {
            return (
              <mesh key={side} position={[x, y, z]} scale={[0.028, 0.03, 0.014]}>
                <boxGeometry args={[1, 1, 1]} />
                <meshStandardMaterial color={p.eye} roughness={0.6} />
              </mesh>
            );
          }
          return (
            <group key={side} position={[x, y, z]} scale={f.eye}>
              <mesh scale={[0.022, 0.028, 0.016]}>
                <sphereGeometry args={[1, 12, 10]} />
                <meshStandardMaterial color={p.eye} roughness={0.35} />
              </mesh>
              <mesh position={[side * 0.006, 0.008, -0.013]}>
                <sphereGeometry args={[0.006, 8, 6]} />
                <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={1.2} />
              </mesh>
            </group>
          );
        }
        if (f.eyes === 'slit') {
          return (
            <group key={side} position={[x, y, z]} scale={f.eye}>
              <mesh scale={[0.024, 0.024, 0.016]}>
                <sphereGeometry args={[1, 14, 10]} />
                <meshStandardMaterial color={p.eye} roughness={0.25} />
              </mesh>
              <mesh position={[0, 0, -0.015]} scale={[0.005, 0.018, 0.004]}>
                <boxGeometry args={[1, 1, 1]} />
                <meshStandardMaterial color="#16130e" roughness={0.3} />
              </mesh>
            </group>
          );
        }
        return (
          <group key={side} position={[x, y, z]} scale={f.eye}>
            <mesh scale={[0.026, 0.034, 0.02]}>
              <sphereGeometry args={[1, 18, 14]} />
              <meshStandardMaterial color="#faf3e2" roughness={0.28} />
            </mesh>
            <mesh position={[0, -0.002, -0.017]} scale={[0.015, 0.021, 0.012]}>
              <sphereGeometry args={[1, 16, 12]} />
              <meshStandardMaterial color={p.eye} roughness={0.15} />
            </mesh>
            <mesh position={[side * 0.006, 0.01, -0.025]}>
              <sphereGeometry args={[0.006, 10, 8]} />
              <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={1.7} />
            </mesh>
          </group>
        );
      })}
    </>
  );
}

function Limb({
  spec,
  limb,
}: {
  spec: VariantSpec;
  limb: { pos: readonly [number, number, number]; yaw: number; side: number; front: boolean };
}) {
  const f = spec.form;
  const p = spec.palette;
  const s = f.leg;
  const kind = f.limb;

  if (kind === 'box') {
    return (
      <group position={[limb.pos[0], limb.pos[1], limb.pos[2]]} rotation={[0, limb.yaw, 0]}>
        <mesh position={[0, -0.06 * s, 0]} scale={[0.075 * s, 0.11 * s, 0.08 * s]}>
          <boxGeometry args={[1, 1, 1]} />
          <Surface color={p.skin} form={f} />
        </mesh>
        {[-0.03, 0.03].map((toe) => (
          <mesh key={toe} position={[toe * s, -0.125 * s, -0.065]}>
            <boxGeometry args={[0.018 * s, 0.018 * s, 0.05 * s]} />
            <Surface color={p.accent} form={f} />
          </mesh>
        ))}
      </group>
    );
  }

  if (kind === 'cylinder') {
    return (
      <group position={[limb.pos[0], limb.pos[1], limb.pos[2]]} rotation={[0, limb.yaw, 0]}>
        <mesh position={[0, -0.055 * s, 0]} scale={[0.072 * s, 0.1 * s, 0.078 * s]}>
          <cylinderGeometry args={[1, 1.1, 1, 16]} />
          <Surface color={p.skin} form={f} />
        </mesh>
        <mesh position={[0, -0.118 * s, -0.01]} scale={[0.072 * s, 0.03 * s, 0.082 * s]}>
          <cylinderGeometry args={[1, 1, 1, 16]} />
          <Surface color={p.belly} form={f} />
        </mesh>
      </group>
    );
  }

  if (kind === 'hopper') {
    return (
      <group position={[limb.pos[0], limb.pos[1], limb.pos[2]]} rotation={[0, limb.yaw, 0]}>
        <mesh position={[0, -0.05 * s, 0]} scale={[0.062 * s, 0.075 * s, 0.062 * s]}>
          <sphereGeometry args={[1, 16, 12]} />
          <Surface color={p.skin} form={f} />
        </mesh>
        <mesh position={[0, -0.115 * s, -0.015]} scale={[0.085 * s, 0.045 * s, 0.1 * s]}>
          <sphereGeometry args={[1, 16, 12]} />
          <Surface color={p.skin} form={f} />
        </mesh>
        {[-0.035, 0, 0.035].map((toe) => (
          <mesh key={toe} position={[toe * s, -0.14 * s, -0.08]} rotation={[Math.PI / 2, 0, 0]}>
            <sphereGeometry args={[0.014 * s, 10, 8]} />
            <Surface color={p.skin} form={f} />
          </mesh>
        ))}
      </group>
    );
  }

  if (kind === 'paper') {
    return (
      <group position={[limb.pos[0], limb.pos[1], limb.pos[2]]} rotation={[0, limb.yaw, limb.side * 0.12]}>
        <mesh position={[0, -0.06 * s, 0]} scale={[0.07 * s, 0.12 * s, 0.075 * s]}>
          <coneGeometry args={[1, 1, 3]} />
          <Surface color={p.shell} form={f} />
        </mesh>
        <mesh position={[0, -0.12 * s, -0.02]} rotation={[Math.PI / 2, 0, 0]} scale={[0.055 * s, 0.075 * s, 0.018]}>
          <tetrahedronGeometry args={[1, 0]} />
          <Surface color={p.plate} form={f} />
        </mesh>
      </group>
    );
  }

  return (
    <group position={[limb.pos[0], limb.pos[1], limb.pos[2]]} rotation={[0, limb.yaw, limb.side * 0.18]}>
      <mesh position={[0, -0.04 * s, 0]}>
        <capsuleGeometry args={[0.052 * s, 0.082 * s, 4, 12]} />
        <Surface color={p.skin} form={f} />
      </mesh>
      <mesh position={[0, -0.11 * s, -0.02]} scale={[0.066 * s, 0.03 * s, 0.082 * s]}>
        <sphereGeometry args={[1, 14, 10]} />
        <Surface color={p.skin} form={f} />
      </mesh>
      {[-0.036, 0, 0.036].map((toe) => (
        <mesh key={toe} position={[toe * s, -0.118 * s, -0.075]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.011 * s, 0.036 * s, 7]} />
          <Surface color={p.accent} form={f} />
        </mesh>
      ))}
    </group>
  );
}

function VoxelShell({ spec }: { spec: VariantSpec }) {
  const { shellW: w, shellH: h, shellL: l } = spec.form;
  const layers = [
    { y: -0.45, s: 0.94 },
    { y: 0.05, s: 1 },
    { y: 0.55, s: 0.74 },
    { y: 0.95, s: 0.42 },
  ];
  return (
    <>
      {layers.map((layer) => (
        <mesh key={layer.y} position={[0, layer.y * h, 0]} scale={[w * 2 * layer.s, h * 0.6, l * 2 * layer.s]}>
          <boxGeometry args={[1, 1, 1]} />
          <Surface color={layer.s === 1 ? spec.palette.plate : spec.palette.shell} form={spec.form} />
        </mesh>
      ))}
    </>
  );
}

function MechDetails({ spec }: { spec: VariantSpec }) {
  const { shellW: w, shellH: h, shellL: l } = spec.form;
  const p = spec.palette;
  return (
    <>
      <mesh position={[0, 0, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, l / w, 1]}>
        <torusGeometry args={[w * 0.99, 0.016, 6, 40]} />
        <meshStandardMaterial color={p.rim} emissive={p.rim} emissiveIntensity={1.2} metalness={0.6} roughness={0.3} />
      </mesh>
      {[-0.55, 0, 0.55].map((zr) => (
        <mesh key={zr} position={[0, h * 0.95, zr * l]} rotation={[0, 0, 0]}>
          <boxGeometry args={[w * 1.1, 0.012, 0.018]} />
          <meshStandardMaterial color={p.rim} emissive={p.rim} emissiveIntensity={1.4} />
        </mesh>
      ))}
      {[-0.5, 0.5].map((xr) => (
        <mesh key={xr} position={[xr * w, h * 0.35, 0]} rotation={[0, 0, 0]}>
          <boxGeometry args={[0.012, h * 0.9, l * 1.5]} />
          <meshStandardMaterial color={p.shell} metalness={0.9} roughness={0.4} />
        </mesh>
      ))}
      <mesh position={[0, h * 0.62, -l * 0.18]}>
        <boxGeometry args={[w * 0.6, 0.014, 0.04]} />
        <meshStandardMaterial color={p.accent} emissive={p.accent} emissiveIntensity={1.8} />
      </mesh>
    </>
  );
}

function Pedestal({ spec, y }: { spec: VariantSpec; y: number }) {
  const dark = spec.form.metalness > 0.5;
  return (
    <group position={[0, y, 0]}>
      <mesh>
        <cylinderGeometry args={[0.56, 0.6, 0.05, 48]} />
        <meshStandardMaterial color={dark ? '#2a2c2b' : '#332f28'} roughness={0.9} metalness={0.1} />
      </mesh>
      <mesh position={[0, -0.035, 0]}>
        <cylinderGeometry args={[0.6, 0.64, 0.03, 48]} />
        <meshStandardMaterial color="#211f1a" roughness={1} />
      </mesh>
    </group>
  );
}
