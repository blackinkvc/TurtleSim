import { SPECIES, speciesSources, type Species } from '../data/species';
import { distributionText, introOf } from '../data/intros';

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

const ERA_LABELS: Record<string, string> = {
  historic: '历史物种',
  modern: '现代物种',
  prehistoric: '史前物种（化石复原）',
};

export function Codex({ selected, onSelect, discovered }: CodexProps) {
  return (
    <section className="codex" aria-label="物种图鉴">
      <header className="codex-head">
        <div>
          <h2>物种图鉴</h2>
          <p className="muted">
            收录世界古往今来的主要龟种。本作坚持动物保护：野生个体不可捕捉、不可交易，游戏内仅呈现人工繁育个体。
          </p>
        </div>
        <div className="codex-meta">
          <span className="chip chip-ok">
            已记录 {discovered.length}/{SPECIES.length} 种
          </span>
          <span className="chip">数据驱动 · packages/data</span>
        </div>
      </header>

      <div className="codex-grid">
        {SPECIES.map((item) => (
          <CodexCard
            key={item.code}
            species={item}
            active={item.code === selected}
            recorded={discovered.includes(item.code)}
            onSelect={() => onSelect(item.code)}
          />
        ))}
      </div>
    </section>
  );
}

function CodexCard({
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
  const difficulty = Math.max(0, Math.min(5, species.careDifficulty));

  return (
    <article className={`codex-card ${active ? 'active' : ''}`}>
      <div className={`shell shell-${species.code}`} aria-hidden="true">
        <span className="shell-ridge" />
        {recorded ? <span className="recorded">已记录</span> : null}
      </div>

      <div className="codex-title">
        <div>
          <h3>{species.names.zh}</h3>
          <span className="latin">{species.names.latin}</span>
        </div>
        <span className={`iucn iucn-${species.iucn.toLowerCase()}`}>
          {species.iucn} · {IUCN_LABELS[species.iucn] ?? species.iucn}
        </span>
      </div>

      <p className="codex-sub">
        {species.names.en} · {ERA_LABELS[species.era] ?? species.era}
      </p>

      <p className="codex-intro">{introOf(species)}</p>
      <p className="codex-region">分布：{distributionText(species)}</p>

      <dl className="codex-stats">
        <div>
          <dt>成体</dt>
          <dd>
            {species.adultSizeCm[0]}–{species.adultSizeCm[1]} cm
          </dd>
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

      <div className="codex-source">
        科普来源：{speciesSources(species).join(' · ')}
      </div>

      <div className="codex-foot">
        <div className="difficulty" aria-label={`饲养难度 ${difficulty}/5`}>
          难度
          {[1, 2, 3, 4, 5].map((level) => (
            <i key={level} className={level <= difficulty ? 'on' : ''} />
          ))}
        </div>
        <button type="button" onClick={onSelect}>
          {active ? '当前饲养' : '查看生态箱'}
        </button>
      </div>
    </article>
  );
}
