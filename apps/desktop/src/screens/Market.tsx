import { formatCoins, type Appraisal, type EconomyView, type RecipeItem } from '../lib/economy';
import { gateMissing, type KeeperView, type LicenseGate } from '../lib/keeper';

interface MarketProps {
  econ: EconomyView | null;
  appraisal: Appraisal | null;
  speciesName: string;
  keeper: KeeperView | null;
  licenseGate: LicenseGate | null;
  busy: boolean;
  note: string;
  onBuy: (key: string, qty: number) => void;
  onCraft: (key: string) => void;
  onUpgrade: () => void;
  onSell: () => void;
  onAdopt: () => void;
}

const INPUT_LABELS: Record<string, string> = {
  leafy: '菜叶',
  insect: '昆虫',
  pellet: '龟粮',
};

function inputsText(recipe: RecipeItem): string {
  return (['leafy', 'insect', 'pellet'] as const)
    .filter((key) => recipe.inputs[key] > 0)
    .map((key) => `${INPUT_LABELS[key]}×${recipe.inputs[key]}`)
    .join(' + ');
}

export function Market({
  econ,
  appraisal,
  speciesName,
  keeper,
  licenseGate,
  busy,
  note,
  onBuy,
  onCraft,
  onUpgrade,
  onSell,
  onAdopt,
}: MarketProps) {
  if (!econ) {
    return (
      <section className="market" aria-label="经营面板">
        <article className="card">
          <h2>经营面板</h2>
          <p className="muted">正在连接内核…浏览器预览下不可用，请运行 npm run tauri dev。</p>
        </article>
      </section>
    );
  }

  const adoptCost = appraisal
    ? Math.round((appraisal.adoptCost * (licenseGate?.costPercent ?? 100)) / 100)
    : 0;
  const missing = gateMissing(licenseGate, keeper, econ.cash, adoptCost);

  return (
    <section className="market" aria-label="经营面板">
      <header className="market-head">
        <div>
          <h2>经营 · 第 {econ.day} 天</h2>
          <p className="muted">
            买料 → 加工 → 投喂 → 出售 → 升级，形成自循环。价格每天随行情浮动，冰柜超容会腐坏。
          </p>
        </div>
        <div className="market-pills">
          <span className="pill">金币 {formatCoins(econ.cash)}</span>
          <span className="pill">口碑 {econ.reputation.toFixed(1)}</span>
          <span className="pill">销量 {econ.sales}</span>
        </div>
      </header>

      {note ? <p className="note">{note}</p> : null}

      <div className="market-grid">
        <article className="card">
          <h3>市场 · 食材</h3>
          <p className="muted">当天行情，买入后进入冰柜。</p>
          <ul className="market-list">
            {econ.market.map((item) => (
              <li key={item.key}>
                <div className="market-line">
                  <strong>{item.label}</strong>
                  <span className="price">
                    {item.price} 币
                    <em>基准 {item.basePrice}</em>
                  </span>
                </div>
                <div className="market-line">
                  <span className="muted small">库存 {item.owned}</span>
                  <span className="buy-group">
                    <button type="button" disabled={busy} onClick={() => onBuy(item.key, 1)}>
                      买 1
                    </button>
                    <button type="button" disabled={busy} onClick={() => onBuy(item.key, 5)}>
                      买 5
                    </button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </article>

        <article className="card">
          <h3>冰柜 · 成品架</h3>
          <p className="muted">
            容量 {econ.stockTotal}/{econ.freezer.capacity} 份 · 第 {econ.freezer.level} 级
          </p>
          <div className="bar">
            <div
              className="bar-fill"
              style={{
                width: `${Math.min(100, (econ.stockTotal / Math.max(1, econ.freezer.capacity)) * 100)}%`,
              }}
            />
          </div>
          <div className="save-row">
            <button
              type="button"
              className="ghost"
              disabled={busy || econ.freezer.nextUpgradeCost === null}
              onClick={onUpgrade}
            >
              {econ.freezer.nextUpgradeCost === null
                ? '冰柜已满级'
                : `升级冰柜 · ${econ.freezer.nextUpgradeCost} 币`}
            </button>
          </div>

          <h3 className="sub-head">成品架</h3>
          <ul className="pantry-list">
            {econ.pantry.map((item) => (
              <li key={item.key}>
                <span>{item.label}</span>
                <strong>{item.count} 份</strong>
              </li>
            ))}
          </ul>
        </article>

        <article className="card">
          <h3>加工台</h3>
          <p className="muted">用基础食材做出营养更高的成品饲料。</p>
          <ul className="recipe-list">
            {econ.recipes.map((recipe) => (
              <li key={recipe.key}>
                <div className="market-line">
                  <strong>{recipe.label}</strong>
                  <span className="muted small">成本 {recipe.cost} 币</span>
                </div>
                <div className="market-line">
                  <span className="muted small">
                    {inputsText(recipe)} · 已有 {recipe.count}
                  </span>
                  <button type="button" disabled={busy || !recipe.ready} onClick={() => onCraft(recipe.key)}>
                    制作
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </article>

        <article className="card">
          <h3>市场 · 出售</h3>
          {econ.hasPet ? (
            <>
              <p className="muted">当前饲养：{speciesName}，估价随成长、健康、基因与口碑浮动。</p>
              <div className="sell-box">
                <div>
                  <span>估价</span>
                  <strong>{appraisal ? `${formatCoins(appraisal.price)} 币` : '计算中…'}</strong>
                </div>
                <div>
                  <span>口碑</span>
                  <strong>{appraisal ? `${appraisal.reputationGain > 0 ? '+' : ''}${appraisal.reputationGain}` : '—'}</strong>
                </div>
              </div>
              <p className={`small ${appraisal?.sellable ? 'muted' : 'warn'}`}>
                {appraisal?.reason ?? '正在估价…'}
              </p>
              <button
                type="button"
                className="sell-btn"
                disabled={busy || !appraisal?.sellable}
                onClick={onSell}
              >
                出售当前龟
              </button>
            </>
          ) : (
            <>
              <p className="muted">生态箱空置。可引进一只 {speciesName} 幼体继续经营。</p>
              {licenseGate ? (
                <div className="license-gate">
                  <strong>{licenseGate.title}</strong>
                  <p className="muted small">
                    需要执照 Lv.{licenseGate.level} · 养龟经验 {licenseGate.xp} · 准入金{' '}
                    {formatCoins(adoptCost)} 币（保护物种 2 倍）
                  </p>
                  <p className={`small ${missing.length === 0 ? 'ok' : 'warn'}`}>
                    {missing.length === 0 ? '准入条件已满足' : `还差：${missing.join('；')}`}
                  </p>
                </div>
              ) : null}
              <div className="sell-box">
                <div>
                  <span>引进价</span>
                  <strong>{appraisal ? `${formatCoins(adoptCost)} 币` : '—'}</strong>
                </div>
                <div>
                  <span>现有资金</span>
                  <strong>{formatCoins(econ.cash)} 币</strong>
                </div>
              </div>
              <p className="muted small">
                养龟经验 {keeper?.xp ?? 0}（{keeper?.xpLevel.title ?? '新手'}）· 执照 Lv.
                {keeper?.licenseLevel ?? 0}
              </p>
              <button
                type="button"
                className="sell-btn"
                disabled={busy || !appraisal || missing.length > 0}
                onClick={onAdopt}
              >
                引进幼体
              </button>
            </>
          )}
        </article>
      </div>
    </section>
  );
}
