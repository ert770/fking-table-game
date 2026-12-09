import {
  ELEMENT_NAME,
  RULES,
  STATUS_DESC,
  STATUS_NAME,
  getBeast,
  getItem,
  statOf,
  type BeastCard as Card,
  type BeastInstance,
  type Element,
  type GameState,
  type ItemCard,
} from '@shanhai/shared';

export const ELEMENT_ICON: Record<Element, string> = { fire: '火', water: '水', wind: '風', thunder: '雷' };

export function ElementTag({ el }: { el: Element }) {
  return <span className={`el el-${el}`}>{ELEMENT_NAME[el]}</span>;
}

/** 選卡時的完整卡面 */
export function BeastCardFull({
  card,
  selected,
  onClick,
  badge,
}: {
  card: Card;
  selected?: boolean;
  onClick?: () => void;
  badge?: string;
}) {
  return (
    <div className={`card beast el-border-${card.element} ${selected ? 'selected' : ''} ${onClick ? 'clickable' : ''}`} onClick={onClick}>
      {badge && <div className="card-badge">{badge}</div>}
      <div className="card-head">
        <span className="card-name">{card.name}</span>
        <ElementTag el={card.element} />
      </div>
      <div className="card-source">{card.source}</div>
      <div className="stats">
        <span title="體力">體 {card.hp}</span>
        <span title="攻擊">攻 {card.atk}</span>
        <span title="防禦">防 {card.def}</span>
        <span title="速度">速 {card.spd}</span>
      </div>
      <ul className="moves">
        {card.moves.map((m) => (
          <li key={m.id}>
            <ElementTag el={m.element} /> <b>{m.name}</b>
            <span className="move-nums">
              {m.power > 0 ? `威${m.power}` : '輔助'} · 中{m.accuracy}+ · 費{m.cost}
            </span>
            {m.effects && <div className="move-eff">{describeEffects(m.effects)}</div>}
          </li>
        ))}
      </ul>
      <div className="field-box">
        <b>⛰ {card.field.name}</b>：{card.field.desc}
      </div>
      {card.lore && <div className="lore">{card.lore}</div>}
    </div>
  );
}

export function describeEffects(effects: NonNullable<Card['moves'][number]['effects']>): string {
  return effects
    .map((e) => {
      const who = e.to === 'self' ? '自己' : '目標';
      if (e.type === 'status') return `${who}「${STATUS_NAME[e.status]} ${e.value}」${e.turns} 輪`;
      if (e.type === 'heal') return `${who}回復 ${e.amount} 體力`;
      return `${who}資源 +${e.amount}`;
    })
    .join('；');
}

export function ItemCardView({
  item,
  selected,
  onClick,
  badge,
}: {
  item: ItemCard;
  selected?: boolean;
  onClick?: () => void;
  badge?: string;
}) {
  return (
    <div className={`card item ${selected ? 'selected' : ''} ${onClick ? 'clickable' : ''}`} onClick={onClick}>
      {badge && <div className="card-badge">{badge}</div>}
      <div className="card-head">
        <span className="card-name small">{item.name}</span>
        <span className="card-source">{item.source}</span>
      </div>
      <div className="item-desc">{item.desc}</div>
      {item.lore && <div className="lore">{item.lore}</div>}
    </div>
  );
}

/** 對戰中的異獸（含體力、資源、狀態） */
export function BeastInBattle({
  state,
  beast,
  owner,
  active,
  highlight,
  onClick,
}: {
  state: GameState;
  beast: BeastInstance;
  owner?: string;
  active?: boolean;
  highlight?: boolean;
  onClick?: () => void;
}) {
  const card = getBeast(beast.cardId);
  const item = beast.itemId ? getItem(beast.itemId) : null;
  const pct = Math.round((beast.hp / beast.maxHp) * 100);
  const stat = (k: 'atk' | 'def' | 'spd') => {
    const v = active ? statOf(state, beast, k) : card[k];
    const diff = v - card[k];
    return (
      <span className={diff > 0 ? 'up' : diff < 0 ? 'down' : ''}>
        {v}
      </span>
    );
  };
  return (
    <div
      className={`battle-beast el-border-${card.element} ${beast.fainted ? 'fainted' : ''} ${highlight ? 'targeted' : ''} ${onClick ? 'clickable' : ''}`}
      onClick={onClick}
    >
      <div className="card-head">
        <span className="card-name">{card.name}</span>
        <ElementTag el={card.element} />
      </div>
      {owner && <div className="owner">{owner}</div>}
      <div className="hpbar">
        <div className={`hpfill ${pct < 30 ? 'low' : pct < 60 ? 'mid' : ''}`} style={{ width: `${pct}%` }} />
        <span className="hptext">
          {beast.hp} / {beast.maxHp}
        </span>
      </div>
      <div className="resource" title="資源">
        {Array.from({ length: RULES.maxResource }, (_, i) => (
          <span key={i} className={i < beast.resource ? 'pip on' : 'pip'} />
        ))}
      </div>
      <div className="stats small">
        攻 {stat('atk')} 防 {stat('def')} 速 {stat('spd')}
      </div>
      {item && (
        <div className="equip" title={item.desc}>
          🐾 {item.name}：{item.desc}
        </div>
      )}
      {beast.statuses.length > 0 && (
        <div className="statuses">
          {beast.statuses.map((s) => (
            <span key={s.id} className={`status st-${s.id}`} title={STATUS_DESC[s.id]}>
              {STATUS_NAME[s.id]} {s.value}（{s.turns}輪）
            </span>
          ))}
        </div>
      )}
      {beast.fainted && <div className="fainted-mark">倒下</div>}
    </div>
  );
}

/** 備戰席的小卡 */
export function BenchChip({ beast, onClick, disabled }: { beast: BeastInstance; onClick?: () => void; disabled?: boolean }) {
  const card = getBeast(beast.cardId);
  return (
    <button className={`bench-chip el-border-${card.element}`} onClick={onClick} disabled={disabled || beast.fainted}>
      <span className="card-name small">{card.name}</span> <ElementTag el={card.element} />
      <span className="bench-hp">
        {beast.fainted ? '倒下' : `體 ${beast.hp}/${beast.maxHp} · 速 ${card.spd} · 資 ${beast.resource}`}
      </span>
    </button>
  );
}
