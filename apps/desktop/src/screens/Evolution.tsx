import { useMemo } from 'react';
import {
  CLADES,
  CLADE_GROUPS,
  ERA_STAGES,
  EVOLUTION_STATS,
  speciesByCode,
} from '../data/evolution';
import type { Species } from '../data/species';
import { distributionText, introOf } from '../data/intros';

interface EvolutionProps {
  onOpenSpecies: (code: string) => void;
}

const IUCN_LABELS: Record<string, string> = {
  CR: '极危',
  EN: '濒危',
  VU: '易危',
  NT: '近危',
  LC: '无危',
  EX: '灭绝',
};

function statusOf(species: Species): 'extinct' | 'threatened' | 'safe' {
  if (species.isExtinct || species.iucn === 'EX') return 'extinct';
  if (['CR', 'EN', 'VU'].includes(species.iucn)) return 'threatened';
  return 'safe';
}

export function Evolution({ onOpenSpecies }: EvolutionProps) {
  const ungrouped = useMemo(
    () => EVOLUTION_STATS.total - CLADES.reduce((sum, clade) => sum + clade.species.length, 0),
    [],
  );

  return (
    <section className="evolution" aria-label="龟类演化图谱">
      <header className="codex-head">
        <div>
          <h2>龟类演化图谱</h2>
          <p className="muted">
            从三叠纪的半甲齿龟到今天的 300 余种龟鳖：按基干类群、侧颈龟亚目与曲颈龟亚目梳理
            {EVOLUTION_STATS.total} 个收录物种的谱系位置与地质年代。虚线分支代表已灭绝类群。
          </p>
        </div>
        <div className="codex-meta">
          <span className="chip chip-ok">收录 {EVOLUTION_STATS.total} 种</span>
          <span className="chip">现存 {EVOLUTION_STATS.modern}</span>
          <span className="chip">史前 {EVOLUTION_STATS.prehistoric}</span>
          <span className="chip chip-warn">受威胁 {EVOLUTION_STATS.threatened}</span>
          <span className="chip">{EVOLUTION_STATS.clades} 个演化支</span>
        </div>
      </header>

      <div className="evo-legend">
        <span>
          <i className="dot dot-safe" /> 无危 / 近危
        </span>
        <span>
          <i className="dot dot-threat" /> 受威胁（CR / EN / VU）
        </span>
        <span>
          <i className="dot dot-extinct" /> 已灭绝（化石复原）
        </span>
        <span className="muted">点击任意物种可回到生态箱查看 3D 模型</span>
      </div>

      <div className="evo-timeline" aria-label="地质年代轴">
        {ERA_STAGES.map((stage) => (
          <div key={stage.key} className="evo-era">
            <div className="evo-era-pin" />
            <strong>{stage.label}</strong>
            <span>{stage.span}</span>
            <em>{stage.species.length} 种</em>
          </div>
        ))}
      </div>

      <div className="evo-tree" aria-label="谱系树">
        <div className="evo-root">
          <div>
            <strong>龟鳖目</strong>
            <span>Testudines</span>
          </div>
          <p>约 2.5 亿年演化史 · 壳由肋骨与腹甲共同改造而来</p>
        </div>

        {CLADE_GROUPS.map((group) => {
          const clades = CLADES.filter((clade) => clade.group === group.key);
          return (
            <div key={group.key} className={`evo-group evo-group-${group.key}`}>
              <div className="evo-group-head">
                <h3>{group.label}</h3>
                <span className="latin">{group.latin}</span>
                <p>{group.note}</p>
              </div>
              <div className="evo-clades">
                {clades.map((clade) => (
                  <article
                    key={clade.key}
                    className={`evo-clade ${clade.extinct ? 'extinct' : ''}`}
                  >
                    <header>
                      <h4>{clade.label}</h4>
                      <span className="latin">{clade.latin}</span>
                    </header>
                    <div className="evo-species">
                      {clade.species.map((code) => {
                        const species = speciesByCode(code);
                        const status = statusOf(species);
                        return (
                          <button
                            key={code}
                            type="button"
                            className={`evo-chip ${status}`}
                            title={`${species.names.latin} · ${introOf(species)} · 分布：${distributionText(species)}`}
                            onClick={() => onOpenSpecies(code)}
                          >
                            <i className="dot" />
                            <span>{species.names.zh}</span>
                            <em>{species.isExtinct ? '灭绝' : IUCN_LABELS[species.iucn] ?? species.iucn}</em>
                          </button>
                        );
                      })}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          );
        })}

        {ungrouped > 0 ? (
          <p className="muted small">另有 {ungrouped} 个物种待归入新的演化支。</p>
        ) : null}
      </div>

      <div className="evo-stages">
        <h3>按地质年代看龟类演化</h3>
        <div className="evo-stage-grid">
          {ERA_STAGES.map((stage) => (
            <article key={stage.key} className="evo-stage">
              <header>
                <strong>{stage.label}</strong>
                <span>{stage.span}</span>
              </header>
              <p className="muted small">{stage.note}</p>
              <div className="evo-species">
                {stage.species.map((code) => {
                  const species = speciesByCode(code);
                  const status = statusOf(species);
                  return (
                    <button
                      key={code}
                      type="button"
                      className={`evo-chip ${status}`}
                      title={`${species.names.latin} · ${introOf(species)} · 分布：${distributionText(species)}`}
                      onClick={() => onOpenSpecies(code)}
                    >
                      <i className="dot" />
                      <span>{species.names.zh}</span>
                      <em>{species.isExtinct ? '化石' : species.iucn}</em>
                    </button>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      </div>

      <p className="evo-source">
        谱系与年代依据：PBDB 古生物数据库、Fossilworks 化石库、TFTSG 龟类名录与 IUCN 红色名录
        2024-2。史前物种的体型与生境为化石复原推断，游戏内模型为艺术化重建。
      </p>
    </section>
  );
}
