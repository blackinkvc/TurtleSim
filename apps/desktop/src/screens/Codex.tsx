import { OrbitControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import { distributionText, introOf } from '../data/intros';
import { findSpecies, SPECIES, speciesSources, type Species } from '../data/species';
import {
  averageAdultCm,
  lookOf,
  STAGES,
  STAGE_PROFILES,
  stageCarapaceCm,
  type LifeStage,
} from '../scene/speciesAppearance';
import { TurtleFigure } from '../scene/TurtleModel';

interface CodexProps {
  onSelect: (code: string) => void;
  selected: string;
  discovered: string[];
}

const IUCN_LABELS: Record<string, string> = {
  CR: '极危',
  EN: '濒危',
  VU: '易危',
  NT: '近危',
  LC: '无危',
  DD: '数据缺乏',
  EX: '灭绝',
  EW: '野外灭绝',
};

const HABITAT_LABELS: Record<string, string> = {
  pond: '池塘',
  lake: '湖泊',
  marsh: '沼泽',
  paddy: '稻田',
  river: '河流',
  forest: '林地',
  savanna: '草原',
  desert: '荒漠',
  ocean: '海洋',
  reef: '珊瑚礁',
  stream: '溪流',
  estuary: '河口',
  island: '岛屿',
};

const DIET_LABELS: Record<string, string> = {
  omnivore: '杂食',
  herbivore: '植食',
  carnivore: '肉食',
};

const TRADE_LABELS: Record<string, string> = {
  restricted: '限制交易',
  free: '可合法交易',
  banned: '禁止交易',
  prohibited: '禁止交易',
};

const ERA_GROUPS: { era: string; label: string; note: string }[] = [
  { era: 'modern', label: '现代物种', note: '现存龟类' },
  { era: 'historic', label: '历史物种', note: '近现代记录' },
  { era: 'prehistoric', label: '史前物种', note: '化石复原' },
];

const STAGE_ORDER: LifeStage[] = STAGES;

const RIG_LABELS: Record<string, string> = {
  aquatic: '水栖型',
  semi: '半水栖型',
  terrestrial: '陆栖型',
  sea: '海生型',
  softshell: '软壳型',
  box: '箱龟型',
  mud: '泥龟型',
  tortoise: '陆龟型',
  fossil: '化石型',
};

function sizeText(species: Species): string {
  return `${species.adultSizeCm[0]}–${species.adultSizeCm[1]} cm`;
}

export function Codex({ selected, onSelect, discovered }: CodexProps) {
  const [activeCode, setActiveCode] = useState(selected);
  const active = findSpecies(activeCode);

  useEffect(() => {
    const row = document.querySelector<HTMLElement>('.codex-row.active');
    row?.scrollIntoView({ block: 'nearest' });
  }, [activeCode]);

  return (
    <section className="codex" aria-label="物种图鉴">
      <header className="codex-head">
        <div>
          <h2>物种图鉴</h2>
          <p className="muted">
            收录世界古往今来的主要龟种。每只龟按品种单独建模，并按真实成体体长换算尺寸；
            标本台同屏对比幼体、亚成、成体、老年四个生命阶段。
          </p>
        </div>
        <div className="codex-meta">
          <span className="chip chip-ok">
            已记录 {discovered.length}/{SPECIES.length} 种
          </span>
          <span className="chip">数据驱动 · packages/data</span>
        </div>
      </header>

      <div className="codex-body">
        <aside className="codex-list" aria-label="物种列表">
          {ERA_GROUPS.map((group) => {
            const items = SPECIES.filter((item) => item.era === group.era);
            if (items.length === 0) return null;
            return (
              <div key={group.era} className="codex-group">
                <h3>
                  {group.label}
                  <span>{group.note}</span>
                </h3>
                {items.map((item) => (
                  <CodexRow
                    key={item.code}
                    species={item}
                    active={item.code === activeCode}
                    recorded={discovered.includes(item.code)}
                    onSelect={() => setActiveCode(item.code)}
                  />
                ))}
              </div>
            );
          })}
        </aside>

        <div className="codex-detail">
          <CodexStage species={active} />

          <div className="codex-stage-chips">
            {STAGE_ORDER.map((stage) => {
              const profile = STAGE_PROFILES[stage];
              const cm = stageCarapaceCm(active.adultSizeCm, stage);
              return (
                <div key={stage} className="codex-stage-chip" title={profile.note}>
                  <span className="stage-name">{profile.label}</span>
                  <strong>{cm.toFixed(1)} cm</strong>
                  <span className="stage-ratio">≈ {Math.round(profile.lengthRatio * 100)}% 成体</span>
                </div>
              );
            })}
          </div>

          <CodexSheet
            species={active}
            recorded={discovered.includes(active.code)}
            current={active.code === selected}
            onSelect={() => onSelect(active.code)}
          />
        </div>
      </div>
    </section>
  );
}

function CodexRow({
  species,
  active,
  recorded,
  onSelect,
}: {
  species: Species;
  active: boolean;
  recorded: boolean;
  onSelect: () => void;
}) {
  const look = lookOf(species.code, species.model.rig);
  return (
    <button
      type="button"
      className={`codex-row ${active ? 'active' : ''}`}
      onClick={onSelect}
      aria-pressed={active}
    >
      <span
        className="codex-swatch"
        aria-hidden="true"
        style={{
          background: `radial-gradient(ellipse at 50% 38%, ${look.palette.plateA} 0 38%, ${look.palette.plateB} 39% 72%, ${look.palette.seam} 73% 100%)`,
        }}
      />
      <span className="codex-row-text">
        <strong>
          {species.names.zh}
          {recorded ? <i className="codex-recorded" title="已记录" /> : null}
        </strong>
        <span>{species.names.latin}</span>
      </span>
      <span className="codex-row-size">{sizeText(species)}</span>
    </button>
  );
}

function CodexStage({ species }: { species: Species }) {
  const look = lookOf(species.code, species.model.rig);
  const adultCm = averageAdultCm(species.adultSizeCm);
  const unitPerCm = 0.86 / Math.max(6, adultCm);

  const placed = useMemo(() => {
    const gap = 0.22;
    const items = STAGE_ORDER.map((stage) => {
      const cm = stageCarapaceCm(species.adultSizeCm, stage);
      const width = cm * unitPerCm;
      return { stage, cm, width, footprint: width * 1.6 + 0.06 };
    });
    const total = items.reduce((sum, item) => sum + item.footprint, 0) + gap * (items.length - 1);
    let cursor = -total / 2;
    const rows = items.map((item) => {
      const x = cursor + item.footprint / 2;
      cursor += item.footprint + gap;
      return { ...item, x };
    });
    return { rows, total };
  }, [species, unitPerCm]);

  return (
    <div className="codex-stage" aria-label={`${species.names.zh} 四阶段标本台`}>
      <Canvas
        dpr={[1, 2]}
        shadows
        camera={{ position: [0, 1.35, 3.5], fov: 38 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <color attach="background" args={['#171a15']} />
        <fog attach="fog" args={['#171a15', 6.2, 10]} />

        <ambientLight intensity={0.72} />
        <hemisphereLight args={['#e9f2ff', '#3a3226', 0.5]} />
        <directionalLight position={[2.6, 3.6, 2.4]} intensity={1.5} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
        <directionalLight position={[-2.8, 1.8, -1.6]} intensity={0.55} color="#cfe6ff" />
        <pointLight position={[0, 1.6, 2.6]} intensity={2.2} distance={8} color="#fff1d6" />

        {/* 标本台底座 */}
        <mesh position={[0, -0.035, 0]} receiveShadow>
          <boxGeometry args={[placed.total + 0.36, 0.06, 0.92]} />
          <meshStandardMaterial color="#2c2b24" roughness={0.9} />
        </mesh>
        <mesh position={[0, -0.075, 0]} receiveShadow>
          <boxGeometry args={[placed.total + 0.5, 0.03, 1.02]} />
          <meshStandardMaterial color="#232219" roughness={1} />
        </mesh>
        <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[placed.total + 0.3, 0.86]} />
          <meshStandardMaterial color="#3b3a30" roughness={0.95} />
        </mesh>

        {placed.rows.map((row) => (
          <TurtleFigure
            key={row.stage}
            species={species.code}
            stage={row.stage}
            sizeCm={row.cm}
            unitPerCm={unitPerCm}
            action="idle"
            position={[row.x, 0.02, 0]}
            rotationY={Math.PI - 0.5}
          />
        ))}

        <OrbitControls
          makeDefault
          target={[0, 0.3, 0]}
          enablePan={false}
          minDistance={2}
          maxDistance={8}
          minPolarAngle={0.3}
          maxPolarAngle={Math.PI / 2 - 0.08}
          enableZoom
        />
      </Canvas>
      <span className="codex-stage-hint">
        同屏四阶段 · 按{RIG_LABELS[look.rig] ?? look.rig}体型比例摆放
      </span>
    </div>
  );
}

function CodexSheet({
  species,
  recorded,
  current,
  onSelect,
}: {
  species: Species;
  recorded: boolean;
  current: boolean;
  onSelect: () => void;
}) {
  const difficulty = Math.max(0, Math.min(5, species.careDifficulty));

  return (
    <article className="codex-sheet">
      <div className="codex-sheet-head">
        <div>
          <h3>{species.names.zh}</h3>
          <span className="latin">{species.names.latin}</span>
          <span className="codex-sheet-en">{species.names.en}</span>
        </div>
        <div className="codex-sheet-badges">
          {recorded ? <span className="chip chip-ok">已记录</span> : null}
          <span className={`iucn iucn-${species.iucn.toLowerCase()}`}>
            {species.iucn} · {IUCN_LABELS[species.iucn] ?? species.iucn}
          </span>
        </div>
      </div>

      <p className="codex-intro">{introOf(species)}</p>
      <p className="codex-region">分布：{distributionText(species)}</p>

      <dl className="codex-stats">
        <div>
          <dt>成体体长</dt>
          <dd>{sizeText(species)}</dd>
        </div>
        <div>
          <dt>寿命</dt>
          <dd>
            {species.lifespanYears[0]}–{species.lifespanYears[1]} 年
          </dd>
        </div>
        <div>
          <dt>食性</dt>
          <dd>{DIET_LABELS[species.dietType] ?? species.dietType}</dd>
        </div>
        <div>
          <dt>交易</dt>
          <dd>{TRADE_LABELS[species.tradePolicy] ?? species.tradePolicy}</dd>
        </div>
        <div>
          <dt>饲养难度</dt>
          <dd className="difficulty" aria-label={`饲养难度 ${difficulty}/5`}>
            {[1, 2, 3, 4, 5].map((level) => (
              <i key={level} className={level <= difficulty ? 'on' : ''} />
            ))}
          </dd>
        </div>
        <div>
          <dt>基准价值</dt>
          <dd>{species.baseValue.toLocaleString('zh-CN')} 币</dd>
        </div>
      </dl>

      <div className="codex-tags">
        {species.habitat.map((tag) => (
          <span key={tag} className="tag">
            {HABITAT_LABELS[tag] ?? tag}
          </span>
        ))}
      </div>

      <div className="codex-env">
        舒适区：热区 {species.envProfile.tempHot[0]}–{species.envProfile.tempHot[1]}℃ · 冷区{' '}
        {species.envProfile.tempCool[0]}–{species.envProfile.tempCool[1]}℃ · 湿度{' '}
        {species.envProfile.humidity[0]}–{species.envProfile.humidity[1]}% · UVB{' '}
        {species.envProfile.uvbIndex[0]}–{species.envProfile.uvbIndex[1]}
      </div>

      <div className="codex-source">科普来源：{speciesSources(species).join(' · ')}</div>

      <div className="codex-sheet-foot">
        <span className="muted">
          外形：{RIG_LABELS[lookOf(species.code, species.model.rig).rig] ?? ''} · 甲形与配色按该品种生成
        </span>
        <button type="button" onClick={onSelect}>
          {current ? '当前饲养' : '查看生态箱'}
        </button>
      </div>
    </article>
  );
}
