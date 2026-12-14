import { getBeast, getItem } from '../data';
import { RULES } from '../rules.config';
import type { BeastInstance, FieldInstance, GameState, LogEntry, MoveEffect, PlayerState, StatusId, TeamId } from '../types';
import { activeBeast, beastName, isImmune, itemEffects, statOf } from './stats';

export function applyStatus(
  b: BeastInstance,
  status: StatusId,
  value: number,
  turns: number,
  log: LogEntry[],
): void {
  if (isImmune(b, status)) {
    log.push({ t: 'immune', target: beastName(b), status });
    return;
  }
  const cap = (v: number, c: number | null) => (c === null ? v : Math.min(v, c));
  const existing = b.statuses.find((s) => s.id === status);
  if (existing && status === 'shield') {
    // 重複護盾只保留較強數值與較長時間，避免攻守兼備的招式無限疊盾。
    existing.value = Math.max(existing.value, value);
    existing.turns = Math.max(existing.turns, turns);
    existing.fresh = true;
  } else if (existing) {
    existing.value = cap(existing.value + value, RULES.statusValueCap);
    existing.turns = cap(existing.turns + turns, RULES.statusTurnsCap);
    existing.fresh = true;
  } else {
    b.statuses.push({ id: status, value, turns, fresh: true });
  }
  log.push({ t: 'status', target: beastName(b), status, value, turns });
}

export function heal(b: BeastInstance, amount: number, log: LogEntry[], kind?: 'regen' | 'field' | 'item'): void {
  if (b.fainted || amount <= 0) return;
  const before = b.hp;
  b.hp = Math.min(b.maxHp, b.hp + amount);
  const healed = b.hp - before;
  if (healed <= 0) return;
  if (kind) log.push({ t: 'tick', target: beastName(b), kind, targetUid: b.uid, amount: healed, hpLeft: b.hp });
  else log.push({ t: 'heal', target: beastName(b), targetUid: b.uid, amount: healed, hpLeft: b.hp });
}

export function gainResource(b: BeastInstance, amount: number, log?: LogEntry[]): void {
  if (b.fainted) return;
  const before = b.resource;
  b.resource = Math.max(0, Math.min(RULES.maxResource, b.resource + amount));
  if (log && b.resource !== before) log.push({ t: 'resource', target: beastName(b), targetUid: b.uid, amount: b.resource - before });
}

const NEGATIVE = new Set<StatusId>(['atkDown', 'defDown', 'spdDown', 'burn', 'stun']);

export function applyEffect(player: PlayerState, b: BeastInstance, effect: MoveEffect, log: LogEntry[]) {
  if (b.hp <= 0) return;
  switch (effect.type) {
    case 'status': return applyStatus(b, effect.status, effect.value, effect.turns, log);
    case 'heal': return heal(b, effect.amount, log);
    case 'resource': return gainResource(b, effect.amount, log);
    case 'stones': {
      const before = player.stones;
      player.stones = Math.min(RULES.maxStones, player.stones + effect.amount);
      if (player.stones !== before) {
        log.push({ t: 'stones', player: player.name, targetUid: b.uid, amount: player.stones - before });
      }
      return;
    }
    case 'cleanse': {
      const statuses = b.statuses.filter((s) => NEGATIVE.has(s.id)).map((s) => s.id);
      b.statuses = b.statuses.filter((s) => !NEGATIVE.has(s.id));
      if (statuses.length) log.push({ t: 'cleanse', target: beastName(b), targetUid: b.uid, statuses });
      return;
    }
  }
}

/** 僅變更自己的狀態，選招預覽可用玩家副本呼叫。 */
export function prepareAssist(player: PlayerState, log: LogEntry[]): void {
  const b = activeBeast(player);
  if (!b?.itemId || b.assistUsed || b.fainted) return;
  const item = getItem(b.itemId);
  b.assistUsed = true;
  log.push({ t: 'info', text: `${player.name} 發動${item.name}助戰` });
  for (const e of item.assist.effects) if (e.to === 'self') applyEffect(player, b, e, log);
}

/**
 * 異獸登場（開局、換位、替補）。同一時點登場的異獸一起傳入：
 * - 新場地取代舊場地；同時登場的多個場地並存；
 * - 同一場地重複登場（包含原本就在場）則層數相加。
 * - 道具的登場效果在此觸發。
 */
export function enterBeasts(
  state: GameState,
  entries: { playerId: string; idx: number }[],
  log: LogEntry[],
): void {
  if (entries.length === 0) return;
  const newFields: FieldInstance[] = [];
  for (const { playerId, idx } of entries) {
    const p = state.players.find((x) => x.id === playerId)!;
    p.activeIdx = idx;
    const b = p.beasts[idx];
    b.revealed = true;
    b.statuses = [];
    log.push({ t: 'enter', player: p.name, beast: beastName(b) });

    for (const e of itemEffects(b)) {
      if (e.type === 'onEnterHeal') heal(b, e.amount, log, 'item');
      if (e.type === 'onEnterResource') gainResource(b, e.amount, log);
      if (e.type === 'onEnterStatus') applyStatus(b, e.status, e.value, e.turns, log);
    }

    const card = getBeast(b.cardId);
    const same = newFields.find((f) => f.fieldId === card.field.id);
    if (same) same.stacks += 1;
    else {
      const old = state.fields.find((f) => f.fieldId === card.field.id);
      newFields.push({ fieldId: card.field.id, sourceCardId: card.id, stacks: (old?.stacks ?? 0) + 1 });
    }
  }
  state.fields = newFields;
  log.push({ t: 'field', fields: newFields.map((f) => f.fieldId) });
}

/** 異獸離場：清除狀態與增益 */
export function leaveField(b: BeastInstance): void {
  b.statuses = [];
}

/** 將 hp ≤ 0 的異獸標記為倒下 */
export function checkFaints(state: GameState, log: LogEntry[]): void {
  for (const p of state.players) {
    for (const b of p.beasts) {
      if (!b.fainted && b.hp <= 0) {
        b.hp = 0;
        b.fainted = true;
        b.statuses = [];
        log.push({ t: 'faint', player: p.name, beast: beastName(b) });
      }
    }
  }
}

/** 隊伍 team 已擊倒對方幾隻 */
export function koCount(state: GameState, team: TeamId): number {
  return state.players
    .filter((p) => p.team !== team)
    .reduce((n, p) => n + p.beasts.filter((b) => b.fainted).length, 0);
}

/** 檢查勝利；雙方同時達成判平手。回傳是否結束 */
export function checkVictory(state: GameState, log: LogEntry[]): boolean {
  const need = RULES.koToWin[state.mode];
  const t0 = koCount(state, 0) >= need;
  const t1 = koCount(state, 1) >= need;
  if (!t0 && !t1) return false;
  state.winner = t0 && t1 ? 'draw' : t0 ? 0 : 1;
  state.phase = 'ended';
  log.push({ t: 'end', winner: state.winner });
  return true;
}

/** 依目前狀態算出某玩家出戰異獸的速度（換位時用新上場者） */
export function speedFor(state: GameState, playerId: string, switchToIdx?: number): number {
  const p = state.players.find((x) => x.id === playerId)!;
  const b = switchToIdx !== undefined ? p.beasts[switchToIdx] : activeBeast(p);
  return b ? statOf(state, b, 'spd') : 0;
}
