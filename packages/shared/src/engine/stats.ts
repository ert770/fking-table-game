import { FIELD_MAP, getBeast, getItem } from '../data';
import { RULES } from '../rules.config';
import type {
  BeastInstance,
  Element,
  FieldMod,
  GameState,
  ItemEffect,
  Move,
  PlayerState,
  StatKey,
  StatusId,
  TeamId,
} from '../types';

/** 屬性相剋：key 克制 value */
export const ADVANTAGE: Record<Element, Element> = {
  water: 'fire',
  fire: 'wind',
  wind: 'thunder',
  thunder: 'water',
};

export const ELEMENT_NAME: Record<Element, string> = {
  fire: '火',
  water: '水',
  wind: '風',
  thunder: '雷',
};

export function effectiveness(moveEl: Element, targetEl: Element): 'super' | 'weak' | 'normal' {
  if (ADVANTAGE[moveEl] === targetEl) return 'super';
  if (ADVANTAGE[targetEl] === moveEl) return 'weak';
  return 'normal';
}

// ── 查詢 ──

export function findPlayer(state: GameState, id: string): PlayerState {
  const p = state.players.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown player: ${id}`);
  return p;
}

export function activeBeast(p: PlayerState): BeastInstance | null {
  if (p.activeIdx === null) return null;
  return p.beasts[p.activeIdx] ?? null;
}

/** 在場且未倒下的出戰異獸 */
export function aliveActive(p: PlayerState): BeastInstance | null {
  const b = activeBeast(p);
  return b && !b.fainted ? b : null;
}

export function ownerOf(state: GameState, uid: string): PlayerState {
  const p = state.players.find((x) => x.beasts.some((b) => b.uid === uid));
  if (!p) throw new Error(`Unknown beast uid: ${uid}`);
  return p;
}

export function enemies(state: GameState, team: TeamId): PlayerState[] {
  return state.players.filter((p) => p.team !== team);
}

export function beastName(b: BeastInstance): string {
  return getBeast(b.cardId).name;
}

// ── 場地與道具 ──

export function activeFieldMods(state: GameState): { mod: FieldMod; stacks: number }[] {
  return state.fields.flatMap((f) => FIELD_MAP[f.fieldId].mods.map((mod) => ({ mod, stacks: f.stacks })));
}

export function itemEffects(b: BeastInstance): ItemEffect[] {
  return b.itemId ? getItem(b.itemId).effects : [];
}

export function statusValue(b: BeastInstance, id: StatusId): number {
  return b.statuses.filter((s) => s.id === id).reduce((sum, s) => sum + s.value, 0);
}

/** 計入道具、場地、狀態後的數值（最低 0） */
export function statOf(state: GameState, b: BeastInstance, stat: StatKey): number {
  const card = getBeast(b.cardId);
  let v = card[stat];
  for (const e of itemEffects(b)) if (e.type === 'stat' && e.stat === stat) v += e.amount;
  for (const { mod, stacks } of activeFieldMods(state)) {
    if (mod.type === 'stat' && mod.stat === stat && (!mod.element || mod.element === card.element)) {
      v += mod.amount * stacks;
    }
  }
  v += statusValue(b, `${stat}Up` as StatusId) - statusValue(b, `${stat}Down` as StatusId);
  return Math.max(0, v);
}

export function moveCost(b: BeastInstance, move: Move): number {
  let red = 0;
  for (const e of itemEffects(b)) if (e.type === 'costReduction') red += e.amount;
  return Math.max(0, move.cost - red);
}

export function movePower(state: GameState, b: BeastInstance, move: Move): number {
  if (move.power <= 0) return 0;
  let p = move.power;
  for (const e of itemEffects(b)) {
    if (e.type === 'elementPower' && (!e.element || e.element === move.element)) p += e.amount;
  }
  for (const { mod, stacks } of activeFieldMods(state)) {
    if (mod.type === 'elementPower' && mod.element === move.element) p += mod.amount * stacks;
  }
  return Math.max(0, p);
}

/** 命中門檻：擲出 ≥ 此值即命中，限制在 1~6 */
export function hitThreshold(state: GameState, b: BeastInstance, move: Move): number {
  let t = move.accuracy;
  for (const e of itemEffects(b)) if (e.type === 'accuracy') t += e.amount;
  for (const { mod, stacks } of activeFieldMods(state)) if (mod.type === 'accuracy') t += mod.amount * stacks;
  return Math.min(6, Math.max(1, t));
}

export function isImmune(b: BeastInstance, status: StatusId): boolean {
  return itemEffects(b).some((e) => e.type === 'immune' && e.statuses.includes(status));
}

export function comboBonus(state: GameState, actor: BeastInstance, target: BeastInstance, move: Move): number {
  switch (move.combo) {
    case 'conduct': return statusValue(target, 'spdDown') ? 3 : 0;
    case 'devour': return statusValue(target, 'burn') ? 4 : 0;
    case 'bury': return ownerOf(state, actor.uid).stones * 3;
    case 'release': return statusValue(actor, 'shield') ? 4 : 0;
    default: return 0;
  }
}

export function speedDodgePct(gap: number): number {
  return Math.min(RULES.maxDodge, Math.max(0, gap) * RULES.dodgePerSpeed);
}

/** 速度差只影響對敵招式。預覽與結算均按當下的目標和速度計算。 */
export function hitOdds(state: GameState, actor: BeastInstance, target: BeastInstance, move: Move, accurate = false) {
  const hostile = move.target === 'enemy' || move.target === 'allEnemies';
  const sure = accurate || (move.combo === 'conduct' && statusValue(target, 'spdDown') > 0);
  const need = sure ? 1 : hitThreshold(state, actor, move);
  const gap = statOf(state, target, 'spd') - statOf(state, actor, 'spd');
  const dodgePct = hostile && !sure ? speedDodgePct(gap) : 0;
  return { need, dodgePct, hitPct: Math.round(((7 - need) / 6) * (100 - dodgePct)) };
}

export function canAssist(move: Move, b: BeastInstance): boolean {
  if (!b.itemId || b.assistUsed) return false;
  const { assist } = getItem(b.itemId);
  return move.target === 'enemy' || move.target === 'allEnemies' ||
    (!assist.accurate && assist.effects.every((effect) => effect.to === 'self'));
}

// ── 傷害 ──

export interface DamageResult {
  base: number;
  eff: 'super' | 'weak' | 'normal';
  amount: number;
}

/**
 * 企劃書 8.4：
 * 基礎傷害 = 攻擊 + 招式威力 − 目標防禦（≤0 則 0）
 * 招式屬性克制目標主屬性 ×2；被克制則減半、無條件進位。
 * 之後再扣除護盾、道具減傷（暫定規則）。
 */
export function computeDamage(
  state: GameState,
  attacker: BeastInstance,
  target: BeastInstance,
  move: Move,
): DamageResult {
  const raw = statOf(state, attacker, 'atk') + movePower(state, attacker, move) - statOf(state, target, 'def');
  const base = Math.max(0, raw);
  const eff = effectiveness(move.element, getBeast(target.cardId).element);
  let dmg = base;
  if (eff === 'super') dmg = base * 2;
  else if (eff === 'weak') dmg = Math.ceil(base / 2);

  const bonus = comboBonus(state, attacker, target, move);
  let reduction = move.combo === 'release' && bonus ? 0 : statusValue(target, 'shield');
  for (const e of itemEffects(target)) {
    if (e.type === 'damageReduction') reduction += e.amount;
    if (e.type === 'elementResist' && e.element === move.element) reduction += e.amount;
  }
  return { base, eff, amount: Math.max(0, dmg + bonus - reduction) };
}
