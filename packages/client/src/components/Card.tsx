import {
  ELEMENT_NAME,
  RULES,
  STATUS_DESC,
  STATUS_NAME,
  getBeast,
  getItem,
  statOf,
  type BeastInstance,
  type Element,
  type GameState,
  type Move,
  type MoveEffect,
} from '@shanhai/shared';
import type { Float } from '../hooks/useHpFloats';

export function ElementSeal({ el, size = 'md' }: { el: Element; size?: 'sm' | 'md' }) {
  return <span className={`seal seal-${el} seal-${size}`}>{ELEMENT_NAME[el]}</span>;
}

export function describeEffects(effects: MoveEffect[]): string {
  return effects
    .map((e) => {
      const who = e.to === 'self' ? '自己' : '目標';
      if (e.type === 'status') return `${who}${STATUS_NAME[e.status]} ${e.value}（${e.turns} 輪）`;
      if (e.type === 'heal') return `${who}回復 ${e.amount} 體力`;
      return `${who}資源 +${e.amount}`;
    })
    .join('；');
}

/** 可點擊的卡片：提供按鈕語意與鍵盤操作 */
function pressable(onClick: (() => void) | undefined, label: string, pressed?: boolean) {
  if (!onClick) return {};
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': label,
    'aria-pressed': pressed,
    onClick,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onClick();
      }
    },
  } as const;
}

export const TARGET_TEXT: Record<Move['target'], string> = {
  enemy: '單一對手',
  allEnemies: '對方全體',
  self: '自己',
  ally: '己方一隻',
};

/**
 * 大型異獸卡。
 * - 沒有 instance：選卡用（顯示卡面數值）
 * - 有 instance：對戰用（顯示目前體力、資源、狀態）
 */
export function BeastCard({
  cardId,
  inst,
  game,
  size = 'md',
  selected,
  targetable,
  badge,
  floats,
  anim,
  delay,
  onClick,
}: {
  cardId: string;
  inst?: BeastInstance;
  game?: GameState;
  size?: 'sm' | 'md' | 'lg';
  selected?: boolean;
  targetable?: boolean;
  badge?: string;
  floats?: Float[];
  /** 額外的動畫 class，例如 deal、lunge-up */
  anim?: string;
  /** 動畫延遲（毫秒），用於依序發牌 */
  delay?: number;
  onClick?: () => void;
}) {
  const card = getBeast(cardId);
  const hp = inst ? inst.hp : card.hp;
  const maxHp = inst ? inst.maxHp : card.hp;
  const pct = Math.max(0, Math.round((hp / maxHp) * 100));
  const fainted = inst?.fainted;
  const shaking = floats?.some((f) => f.amount < 0);
  const stat = (k: 'atk' | 'def' | 'spd') => {
    const v = inst && game ? statOf(game, inst, k) : card[k];
    const d = v - card[k];
    return <b className={d > 0 ? 'up' : d < 0 ? 'down' : ''}>{v}</b>;
  };

  return (
    <div
      className={[
        'bcard',
        `size-${size}`,
        `el-${card.element}`,
        selected && 'selected',
        targetable && 'targetable',
        fainted && 'fainted',
        shaking && 'shake',
        onClick && 'tappable',
        anim,
      ]
        .filter(Boolean)
        .join(' ')}
      style={delay !== undefined ? { animationDelay: `${delay}ms` } : undefined}
      {...pressable(onClick, `${card.name}${inst ? ` 體力 ${hp}` : ''}`, selected)}
    >
      {shaking && <span className="ink-splash" key={floats![0].key} />}
      {badge && <span className="bcard-badge">{badge}</span>}
      <div className="bcard-top">
        <span className="bcard-name">{card.name}</span>
        <span className="bcard-hp">
          <small>體</small>
          {hp}
        </span>
      </div>
      <div className="bcard-art">
        <span className="glyph">{card.name[0]}</span>
        <ElementSeal el={card.element} size="sm" />
        {inst && inst.itemId && size !== 'sm' && <span className="bcard-item">{getItem(inst.itemId).name}</span>}
      </div>
      {inst && (
        <div className="hp-track">
          <div className={`hp-fill ${pct < 30 ? 'low' : pct < 60 ? 'mid' : ''}`} style={{ width: `${pct}%` }} />
        </div>
      )}
      {size !== 'sm' && (
        <div className="bcard-stats">
          <span>攻{stat('atk')}</span>
          <span>防{stat('def')}</span>
          <span>速{stat('spd')}</span>
        </div>
      )}
      {inst && size !== 'sm' && (
        <div className="pips" title="資源">
          {Array.from({ length: RULES.maxResource }, (_, i) => (
            <i key={i} className={i < inst.resource ? 'on' : ''} />
          ))}
        </div>
      )}
      {inst && inst.statuses.length > 0 && size !== 'sm' && (
        <div className="bcard-status">
          {inst.statuses.map((s) => (
            <span key={s.id} className={`chip st-${s.id}`} title={STATUS_DESC[s.id]}>
              {STATUS_NAME[s.id]}
              {s.value > 1 ? s.value : ''}·{s.turns}
            </span>
          ))}
        </div>
      )}
      {fainted && <div className="ko-stamp">倒</div>}
      {floats?.map((f) => (
        <span key={f.key} className={`float ${f.amount < 0 ? 'dmg' : 'heal'}`}>
          {f.amount > 0 ? `+${f.amount}` : f.amount}
        </span>
      ))}
    </div>
  );
}

export function ItemCard({
  itemId,
  selected,
  badge,
  delay,
  onClick,
}: {
  itemId: string;
  selected?: boolean;
  badge?: string;
  delay?: number;
  onClick?: () => void;
}) {
  const item = getItem(itemId);
  return (
    <div
      className={`icard deal ${selected ? 'selected' : ''} ${onClick ? 'tappable' : ''}`}
      style={delay !== undefined ? { animationDelay: `${delay}ms` } : undefined}
      {...pressable(onClick, `${item.name}：${item.desc}`, selected)}
    >
      {badge && <span className="bcard-badge">{badge}</span>}
      <div className="icard-art">
        <span className="glyph">{item.name[0]}</span>
      </div>
      <div className="icard-name">{item.name}</div>
      <div className="icard-desc">{item.desc}</div>
    </div>
  );
}

/** 點卡片後彈出的完整資訊 */
export function CardDetail({
  cardId,
  inst,
  game,
  onClose,
}: {
  cardId: string;
  inst?: BeastInstance;
  game?: GameState;
  onClose: () => void;
}) {
  const card = getBeast(cardId);
  const item = inst?.itemId ? getItem(inst.itemId) : null;
  return (
    <div className="overlay" onClick={onClose}>
      <div className="detail" onClick={(e) => e.stopPropagation()}>
        <div className="detail-card">
          <BeastCard cardId={cardId} inst={inst} game={game} size="lg" />
        </div>
        <div className="detail-body">
          <div className="detail-head">
            <h2>{card.name}</h2>
            <ElementSeal el={card.element} />
            <span className="muted">{card.source}</span>
          </div>
          <div className="detail-stats">
            體力 {card.hp} · 攻擊 {card.atk} · 防禦 {card.def} · 速度 {card.spd}
          </div>
          <ul className="detail-moves">
            {card.moves.map((m) => (
              <li key={m.id}>
                <div className="dm-top">
                  <ElementSeal el={m.element} size="sm" />
                  <b>{m.name}</b>
                  <span className="dm-power">{m.power > 0 ? m.power : '—'}</span>
                </div>
                <div className="muted small">
                  命中 {m.accuracy}+ · 費用 {m.cost} · {TARGET_TEXT[m.target]}
                </div>
                {m.effects && <div className="effect-text">{describeEffects(m.effects)}</div>}
              </li>
            ))}
          </ul>
          <div className="detail-field">
            <b>⛰ {card.field.name}</b>
            <div>{card.field.desc}</div>
          </div>
          {item && (
            <div className="detail-field">
              <b>🐾 {item.name}</b>
              <div>{item.desc}</div>
            </div>
          )}
          {card.lore && <p className="lore">{card.lore}</p>}
          <button className="btn wide" onClick={onClose}>
            關閉
          </button>
        </div>
      </div>
    </div>
  );
}
