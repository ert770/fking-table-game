import { getBeast, getItem, getMove } from '../data';
import { RULES } from '../rules.config';
import type { Action, BeastInstance, GameState, LogEntry, Move, PlayerState } from '../types';
import {
  applyEffect,
  applyStatus,
  checkFaints,
  checkVictory,
  enterBeasts,
  heal,
  leaveField,
  prepareAssist,
  speedFor,
} from './effects';
import { rollD6, type Rng } from './rng';
import {
  activeFieldMods,
  aliveActive,
  beastName,
  canAssist,
  comboBonus,
  computeDamage,
  enemies,
  findPlayer,
  hitOdds,
  itemEffects,
  moveCost,
  statusValue,
} from './stats';

// ───────────────────────── 驗證 ─────────────────────────

/** 回傳錯誤訊息；合法則回傳 null */
export function validateAction(state: GameState, playerId: string, action: Action): string | null {
  if (state.phase !== 'battle') return '目前不是選擇行動的階段';
  const p = state.players.find((x) => x.id === playerId);
  if (!p) return '找不到玩家';
  const b = aliveActive(p);
  if (!b) return '你沒有出戰中的異獸';

  if (action.type === 'switch') {
    if (action.toIdx === p.activeIdx) return '這隻已經在場上';
    const nb = p.beasts[action.toIdx];
    if (!nb) return '沒有這隻異獸';
    if (nb.fainted) return '這隻異獸已倒下';
    return null;
  }

  const card = getBeast(b.cardId);
  const move = card.moves.find((m) => m.id === action.moveId);
  if (!move) return '這隻異獸不會這個招式';
  if (action.assist && !canAssist(move, b)) return '此招無法搭配助戰，或已使用過助戰';
  if (b.resource < moveCost(b, move)) return '資源不足';

  if (move.target === 'enemy') {
    const tp = state.players.find((x) => x.id === action.targetPlayerId);
    if (!tp || tp.team === p.team) return '請選擇對手的異獸作為目標';
    if (!aliveActive(tp)) return '目標沒有出戰中的異獸';
  }
  if (move.target === 'ally' && action.targetPlayerId) {
    const tp = state.players.find((x) => x.id === action.targetPlayerId);
    if (!tp || tp.team !== p.team) return '請選擇己方的異獸作為目標';
    if (!aliveActive(tp)) return '目標沒有出戰中的異獸';
  }
  return null;
}

/** 逾時或缺少行動時的預設：可負擔的最便宜攻擊招式，打第一個敵人 */
export function defaultAction(state: GameState, playerId: string): Action | null {
  const p = findPlayer(state, playerId);
  const b = aliveActive(p);
  if (!b) return null;
  const target = enemies(state, p.team).find((e) => aliveActive(e));
  const moves = [...getBeast(b.cardId).moves]
    .filter((m) => moveCost(b, m) <= b.resource)
    .sort((a, c) => moveCost(b, a) - moveCost(b, c) || c.power - a.power);
  const attack = moves.find((m) => m.target === 'enemy' || m.target === 'allEnemies');
  const m = attack ?? moves[0];
  if (!m) return null;
  return { type: 'move', moveId: m.id, targetPlayerId: m.target === 'enemy' ? target?.id : undefined };
}

// ───────────────────────── 結算 ─────────────────────────

interface Entry {
  player: PlayerState;
  action: Action;
  spd: number;
  /** 宣告行動時的出戰異獸 */
  actorUid: string;
}

export interface RoundResult {
  state: GameState;
  log: LogEntry[];
}

/**
 * 結算一整輪（企劃書第八章）。輸入的 state 不會被修改。
 * actions：每位有出戰異獸的玩家各一個行動；缺少者使用 defaultAction。
 */
export function resolveRound(input: GameState, actions: Record<string, Action>, rng: Rng): RoundResult {
  const state: GameState = structuredClone(input);
  const log: LogEntry[] = [{ t: 'round', round: state.round }];
  if (state.phase !== 'battle') throw new Error('resolveRound: phase is not battle');

  // 1. 收集行動並在「選招時」先支付資源（8.1）
  const entries: Entry[] = [];
  for (const p of state.players) {
    const b = aliveActive(p);
    if (!b) continue;
    let action = actions[p.id];
    if (!action || validateAction(state, p.id, action)) action = defaultAction(state, p.id)!;
    if (!action) continue;
    let spd: number;
    if (action.type === 'move') {
      const move = getMove(action.moveId);
      const cost = moveCost(b, move);
      b.resource -= cost;
      if (cost > 0) log.push({ t: 'pay', player: p.name, beast: beastName(b), move: move.name, cost });
      if (action.assist) prepareAssist(p, log);
      spd = speedFor(state, p.id);
    } else {
      spd = speedFor(state, p.id, action.toIdx);
    }
    entries.push({ player: p, action, spd, actorUid: b.uid });
  }

  // 2. 依速度由快到慢分組；同速同時處理（8.2）
  const speeds = [...new Set(entries.map((e) => e.spd))].sort((a, b) => b - a);
  for (const spd of speeds) {
    const group = entries.filter((e) => e.spd === spd);
    log.push({ t: 'speedGroup', spd });
    resolveGroup(state, group, rng, log);
    checkFaints(state, log);
    if (RULES.checkVictoryEachSpeedGroup && checkVictory(state, log)) return { state, log };
  }

  // 3. 回合結束
  roundEnd(state, log);
  return { state, log };
}

function resolveGroup(state: GameState, group: Entry[], rng: Rng, log: LogEntry[]): void {
  const switches = group.filter((e) => e.action.type === 'switch');
  const moves = group.filter((e) => e.action.type === 'move');

  const doSwitches = () => {
    const entering: { playerId: string; idx: number }[] = [];
    const relays: { to: BeastInstance; shield: number }[] = [];
    for (const e of switches) {
      const cur = aliveActive(e.player);
      if (!cur || cur.uid !== e.actorUid) {
        log.push({ t: 'cancel', player: e.player.name, beast: beastNameByUid(e.player, e.actorUid), reason: 'fainted' });
        continue;
      }
      const toIdx = (e.action as { toIdx: number }).toIdx;
      if (getBeast(cur.cardId).strategy === 'peace') {
        const shield = Math.min(RULES.relayShieldCap, statusValue(cur, 'shield'));
        if (shield) relays.push({ to: e.player.beasts[toIdx], shield });
      }
      leaveField(cur);
      log.push({ t: 'switch', player: e.player.name, from: beastName(cur), to: beastName(e.player.beasts[toIdx]) });
      entering.push({ playerId: e.player.id, idx: toIdx });
    }
    enterBeasts(state, entering, log);
    for (const { to, shield } of relays) {
      applyStatus(to, 'shield', shield, 1, log);
      log.push({ t: 'info', text: `${beastName(to)} 接過 ${shield} 點護盾` });
    }
  };

  if (RULES.sameSpeedSwitchFirst) doSwitches();

  // 同速招式：先依目前狀態全部算好，再一起套用，達成「同時」
  type Pending =
    | { kind: 'damage'; target: BeastInstance; element: Move['element']; amount: number; base: number; eff: 'super' | 'weak' | 'normal' }
    | { kind: 'effect'; apply: () => void };
  const pending: Pending[] = [];
  // 同速連攜讀取同一份狀態，先消耗舊狀態，再附加本組的新狀態。
  const spends: (() => void)[] = [];

  for (const e of moves) {
    const actor = aliveActive(e.player);
    if (!actor || actor.uid !== e.actorUid) {
      log.push({ t: 'cancel', player: e.player.name, beast: beastNameByUid(e.player, e.actorUid), reason: 'fainted' });
      continue;
    }
    if (actor.statuses.some((s) => s.id === 'stun' && !s.fresh)) {
      log.push({ t: 'cancel', player: e.player.name, beast: beastName(actor), reason: 'stunned' });
      continue;
    }
    const act = e.action as Extract<Action, { type: 'move' }>;
    const move = getMove(act.moveId);
    const targets = resolveTargets(state, e.player, actor, move, act.targetPlayerId);
    if (targets.length === 0) {
      log.push({ t: 'cancel', player: e.player.name, beast: beastName(actor), reason: 'noTarget' });
      continue;
    }
    log.push({
      t: 'use',
      player: e.player.name,
      beast: beastName(actor),
      move: move.name,
      target: move.target === 'allEnemies' ? '對方全體' : targets.map(beastName).join('、'),
      element: move.element,
      moveId: move.id,
      actorUid: actor.uid,
      targetUids: targets.map((t) => t.uid),
    });

    const assist = act.assist && actor.itemId ? getItem(actor.itemId).assist : undefined;
    const hits = targets.filter((target) => {
      const roll = rollD6(rng);
      const { need, dodgePct } = hitOdds(state, actor, target, move, assist?.accurate);
      const dodged = roll >= need && dodgePct > 0 && rng() * 100 < dodgePct;
      const hit = roll >= need && !dodged;
      log.push({ t: 'roll', beast: beastName(actor), targetUid: target.uid, roll, need, hit, dodgePct, dodged });
      return hit;
    });
    if (!hits.length) continue;

    for (const target of hits) {
      if (assist?.accurate && actor.itemId) {
        log.push({ t: 'assistHit', beast: beastName(actor), actorUid: actor.uid, item: getItem(actor.itemId).name, target: beastName(target) });
      }
      if (move.power > 0) {
        const d = computeDamage(state, actor, target, move);
        pending.push({ kind: 'damage', target, element: move.element, ...d });
      }
      const combo = move.combo;
      const bonus = comboBonus(state, actor, target, move);
      if (combo && bonus) {
        log.push({ t: 'combo', beast: beastName(actor), actorUid: actor.uid, target: beastName(target), combo, bonus });
        spends.push(() => {
          if (combo === 'bury') {
            e.player.stones = 0;
            return;
          }
          if (combo === 'release') actor.statuses = actor.statuses.filter((s) => s.id !== 'shield');
          const spent = combo === 'conduct' ? 'spdDown' : combo === 'devour' ? 'burn' : 'shield';
          target.statuses = target.statuses.filter((s) => s.id !== spent);
        });
        if (combo === 'devour') {
          pending.push({ kind: 'effect', apply: () => { if (actor.hp > 0) heal(actor, 3, log); } });
        }
      }
    }
    const extra = assist?.effects.filter((eff) => eff.to === 'target') ?? [];
    for (const eff of [...(move.effects ?? []), ...extra]) {
      const recipients = eff.to === 'self' ? [actor] : hits;
      for (const r of recipients) {
        pending.push({ kind: 'effect', apply: () => applyEffect(e.player, r, eff, log) });
      }
    }
  }

  for (const p of pending) {
    if (p.kind === 'damage') {
      p.target.hp = Math.max(0, p.target.hp - p.amount);
      log.push({
        t: 'damage',
        target: beastName(p.target),
        targetUid: p.target.uid,
        element: p.element,
        amount: p.amount,
        base: p.base,
        eff: p.eff,
        hpLeft: p.target.hp,
      });
    }
  }
  // 傷害先套用；體力歸零者不再接受治療／狀態
  for (const spend of spends) spend();
  for (const p of pending) if (p.kind === 'effect') p.apply();

  if (!RULES.sameSpeedSwitchFirst) doSwitches();
}

function resolveTargets(
  state: GameState,
  player: PlayerState,
  actor: BeastInstance,
  move: Move,
  targetPlayerId?: string,
): BeastInstance[] {
  if (move.target === 'self') return [actor];
  if (move.target === 'allEnemies') {
    return enemies(state, player.team).map(aliveActive).filter((b): b is BeastInstance => !!b && b.hp > 0);
  }
  if (move.target === 'ally') {
    const tp = targetPlayerId ? findPlayer(state, targetPlayerId) : player;
    const b = aliveActive(tp);
    return b && b.hp > 0 ? [b] : [];
  }
  // enemy：打「此刻」在場的異獸（換位較快時會打到新上場者）
  const tp = targetPlayerId ? state.players.find((x) => x.id === targetPlayerId) : undefined;
  const b = tp ? aliveActive(tp) : null;
  if (b && b.hp > 0) return [b];
  if (RULES.onTargetGone[state.mode] === 'redirect') {
    const other = enemies(state, player.team)
      .map(aliveActive)
      .find((x): x is BeastInstance => !!x && x.hp > 0);
    return other ? [other] : [];
  }
  return [];
}

function beastNameByUid(p: PlayerState, uid: string): string {
  const b = p.beasts.find((x) => x.uid === uid);
  return b ? beastName(b) : '?';
}

function roundEnd(state: GameState, log: LogEntry[]): void {
  const fieldMods = activeFieldMods(state);

  // 持續效果：侵蝕、再生、場地、道具
  for (const p of state.players) {
    const b = aliveActive(p);
    if (!b) continue;
    const el = getBeast(b.cardId).element;
    for (const s of b.statuses) {
      if (s.id === 'burn') damageTick(b, s.value, 'burn', log);
      if (s.id === 'regen') heal(b, s.value, log, 'regen');
    }
    for (const { mod, stacks } of fieldMods) {
      if (mod.type === 'roundEndDamage' && mod.exceptElement !== el) damageTick(b, mod.amount * stacks, 'field', log);
      if (mod.type === 'roundEndHeal' && (!mod.element || mod.element === el)) heal(b, mod.amount * stacks, log, 'field');
    }
    for (const e of itemEffects(b)) if (e.type === 'roundEndHeal') heal(b, e.amount, log, 'item');
  }
  checkFaints(state, log);
  if (checkVictory(state, log)) return;

  // 狀態持續時間：本輪新施加的不扣，其餘 −1
  for (const p of state.players) {
    const b = aliveActive(p);
    if (!b) continue;
    for (const s of b.statuses) {
      if (s.fresh) s.fresh = false;
      else s.turns -= 1;
    }
    b.statuses = b.statuses.filter((s) => s.turns > 0);
  }

  // 資源回復（8.6 / 8.10）
  let regen: number = RULES.resourceRegen;
  for (const { mod, stacks } of fieldMods) if (mod.type === 'resourceRegen') regen += mod.amount * stacks;
  log.push({ t: 'regen', amount: regen });
  for (const p of state.players) {
    for (const b of p.beasts) {
      if (b.fainted && !RULES.faintedRegenResource) continue;
      const before = b.resource;
      b.resource = Math.min(RULES.maxResource, b.resource + regen);
      // 備戰異獸的名字可能尚未公開，所以公開戰報只列在場者。
      if (p.activeIdx !== null && b === p.beasts[p.activeIdx] && b.resource !== before) {
        log.push({ t: 'resource', target: beastName(b), targetUid: b.uid, amount: b.resource - before });
      }
    }
  }

  // 倒下後替補
  state.pendingReplacements = [];
  for (const p of state.players) {
    const b = p.activeIdx === null ? null : p.beasts[p.activeIdx];
    if (b && b.fainted) {
      if (p.beasts.some((x) => !x.fainted)) state.pendingReplacements.push(p.id);
      else p.activeIdx = null;
    }
  }
  state.round += 1;
  state.phase = state.pendingReplacements.length > 0 ? 'replace' : 'battle';
}

function damageTick(b: BeastInstance, amount: number, kind: 'burn' | 'field', log: LogEntry[]): void {
  if (amount <= 0 || b.fainted) return;
  b.hp = Math.max(0, b.hp - amount);
  log.push({ t: 'tick', target: beastName(b), kind, amount: -amount, hpLeft: b.hp });
}

// ───────────────────────── 替補 ─────────────────────────

export function validateReplacement(state: GameState, playerId: string, idx: number): string | null {
  if (state.phase !== 'replace') return '目前不需要替補';
  if (!state.pendingReplacements.includes(playerId)) return '你不需要替補';
  const p = findPlayer(state, playerId);
  const b = p.beasts[idx];
  if (!b) return '沒有這隻異獸';
  if (b.fainted) return '這隻異獸已倒下';
  return null;
}

/** 所有需要替補的玩家同時派出替補；登場效果同時觸發 */
export function applyReplacements(input: GameState, choices: Record<string, number>): RoundResult {
  const state: GameState = structuredClone(input);
  const log: LogEntry[] = [];
  const entering = state.pendingReplacements.map((pid) => {
    const p = findPlayer(state, pid);
    let idx = choices[pid];
    if (idx === undefined || validateReplacement(state, pid, idx)) idx = p.beasts.findIndex((b) => !b.fainted);
    return { playerId: pid, idx };
  });
  enterBeasts(state, entering, log);
  state.pendingReplacements = [];
  state.phase = 'battle';
  return { state, log };
}
