// ───────────────────────── 卡牌資料（靜態） ─────────────────────────

/** 主屬性／招式屬性：火、水、風、雷 */
export type Element = 'fire' | 'water' | 'wind' | 'thunder';

/** 可被狀態或道具修正的數值 */
export type StatKey = 'atk' | 'def' | 'spd';
export type Strategy = 'storm' | 'blight' | 'stone' | 'peace';
export type Combo = 'conduct' | 'devour' | 'bury' | 'release';

/** 狀態與增益種類 */
export type StatusId =
  | 'atkUp'
  | 'atkDown'
  | 'defUp'
  | 'defDown'
  | 'spdUp'
  | 'spdDown'
  | 'burn' // 灼燒：每輪結束失去 value 點體力
  | 'regen' // 再生：每輪結束回復 value 點體力
  | 'stun' // 暈眩：下一次行動失敗
  | 'shield'; // 護盾：受到的傷害減少 value

/** 招式命中後的附帶效果 */
export type MoveEffect =
  | { type: 'cleanse'; to: 'target' | 'self' }
  | { type: 'stones'; amount: number; to: 'self' }
  | { type: 'status'; status: StatusId; value: number; turns: number; to: 'target' | 'self' }
  | { type: 'heal'; amount: number; to: 'target' | 'self' }
  | { type: 'resource'; amount: number; to: 'target' | 'self' };

/**
 * 招式目標：
 * - enemy：對方任一隻出戰異獸
 * - allEnemies：對方所有出戰異獸
 * - self：自己
 * - ally：己方任一隻出戰異獸（含自己，2 對 2 可給隊友）
 */
export type MoveTarget = 'enemy' | 'allEnemies' | 'self' | 'ally';

export interface Move {
  id: string;
  name: string;
  element: Element;
  /** 威力；0 代表不造成傷害（輔助招式） */
  power: number;
  /** 基礎命中門檻，通過後仍可能被高速目標閃避 */
  accuracy: number;
  /** 資源費用（選招時先支付） */
  cost: number;
  target: MoveTarget;
  effects?: MoveEffect[];
  combo?: Combo;
  desc?: string;
}

/** 場地效果的單一修正 */
export type FieldMod =
  | { type: 'elementPower'; element: Element; amount: number }
  | { type: 'stat'; stat: StatKey; amount: number; element?: Element }
  | { type: 'accuracy'; amount: number }
  | { type: 'roundEndDamage'; amount: number; exceptElement?: Element }
  | { type: 'roundEndHeal'; amount: number; element?: Element }
  | { type: 'resourceRegen'; amount: number };

export interface FieldEffect {
  id: string;
  /** 山川地名 */
  name: string;
  desc: string;
  mods: FieldMod[];
}

export interface BeastCard {
  id: string;
  strategy: Strategy;
  name: string;
  /** 原典出處，如《西山經》 */
  source: string;
  element: Element;
  hp: number;
  atk: number;
  def: number;
  spd: number;
  moves: Move[];
  field: FieldEffect;
  lore?: string;
}

/** 小型異獸道具效果；只在裝備者在場時生效 */
export type ItemEffect =
  | { type: 'stat'; stat: StatKey; amount: number }
  | { type: 'elementPower'; amount: number; element?: Element }
  | { type: 'accuracy'; amount: number }
  | { type: 'damageReduction'; amount: number }
  | { type: 'elementResist'; element: Element; amount: number }
  | { type: 'costReduction'; amount: number }
  | { type: 'roundEndHeal'; amount: number }
  | { type: 'immune'; statuses: StatusId[] }
  | { type: 'onEnterHeal'; amount: number }
  | { type: 'onEnterResource'; amount: number }
  | { type: 'onEnterStatus'; status: StatusId; value: number; turns: number };

export interface ItemCard {
  id: string;
  name: string;
  source: string;
  desc: string;
  effects: ItemEffect[];
  /** 自身效果在排序前生效，對敵效果隨招式命中。 */
  assist: { effects: MoveEffect[]; accurate?: boolean };
  lore?: string;
}

// ───────────────────────── 對局狀態（動態） ─────────────────────────

export type Mode = '1v1' | '2v2';
export type TeamId = 0 | 1;

export interface StatusInstance {
  id: StatusId;
  value: number;
  turns: number;
  /** 本輪才施加：本輪結束時不扣持續時間 */
  fresh: boolean;
}

export interface BeastInstance {
  /** 對局內唯一 id，例如 p1-0 */
  uid: string;
  cardId: string;
  itemId: string | null;
  assistUsed: boolean;
  hp: number;
  maxHp: number;
  resource: number;
  statuses: StatusInstance[];
  fainted: boolean;
  /** 是否曾上場出戰過（未出戰的對手異獸會對敵方覆蓋隱藏） */
  revealed?: boolean;
}

export interface PlayerState {
  stones: number;
  id: string;
  name: string;
  team: TeamId;
  beasts: BeastInstance[];
  /** 出戰中的異獸索引；null 代表沒有可上場的異獸 */
  activeIdx: number | null;
}

export interface FieldInstance {
  fieldId: string;
  /** 帶來此場地的大型異獸卡 id */
  sourceCardId: string;
  stacks: number;
}

export interface GameState {
  mode: Mode;
  round: number;
  players: PlayerState[];
  fields: FieldInstance[];
  /** 'battle'：選行動；'replace'：倒下後選替補；'ended'：結束 */
  phase: 'battle' | 'replace' | 'ended';
  /** 需要選替補的玩家 id */
  pendingReplacements: string[];
  winner: TeamId | 'draw' | null;
}

export type Action =
  | { type: 'move'; moveId: string; targetPlayerId?: string; assist?: boolean }
  | { type: 'switch'; toIdx: number };

// ───────────────────────── 戰鬥紀錄 ─────────────────────────

export type LogEntry =
  | { t: 'round'; round: number }
  | { t: 'speedGroup'; spd: number }
  | { t: 'pay'; player: string; beast: string; move: string; cost: number }
  | { t: 'switch'; player: string; from: string; to: string }
  | { t: 'enter'; player: string; beast: string }
  | { t: 'field'; fields: string[] }
  | {
      t: 'use';
      player: string;
      beast: string;
      move: string;
      target?: string;
      element?: Element;
      /** 招式 id（前端用來判斷是不是攻擊招式） */
      moveId?: string;
      actorUid?: string;
      targetUids?: string[];
    }
  | { t: 'cancel'; player: string; beast: string; reason: 'fainted' | 'stunned' | 'noTarget' }
  | { t: 'roll'; beast: string; targetUid: string; roll: number; need: number; hit: boolean; dodgePct: number; dodged: boolean }
  | {
      t: 'damage';
      target: string;
      targetUid?: string;
      element?: Element;
      amount: number;
      base: number;
      eff: 'super' | 'weak' | 'normal';
      hpLeft: number;
    }
  | { t: 'heal'; target: string; targetUid?: string; amount: number; hpLeft: number }
  | { t: 'status'; target: string; status: StatusId; value: number; turns: number }
  | { t: 'immune'; target: string; status: StatusId }
  | { t: 'resource'; target: string; targetUid?: string; amount: number }
  | { t: 'tick'; target: string; targetUid?: string; kind: 'burn' | 'regen' | 'field' | 'item'; amount: number; hpLeft: number }
  | { t: 'faint'; player: string; beast: string }
  | { t: 'regen'; amount: number }
  | { t: 'end'; winner: TeamId | 'draw' }
  | { t: 'cleanse'; target: string; targetUid: string; statuses: StatusId[] }
  | { t: 'stones'; player: string; targetUid: string; amount: number }
  | { t: 'combo'; beast: string; actorUid: string; target: string; combo: Combo; bonus: number }
  | { t: 'assistHit'; beast: string; actorUid: string; item: string; target: string }
  | { t: 'info'; text: string };
