import { BEASTS, getBeast } from '../data';
import { STRATEGIES } from '../labels';
import { RULES } from '../rules.config';
import type { GameState, LogEntry, Mode, TeamId } from '../types';
import { enterBeasts } from './effects';
import { shuffle, type Rng } from './rng';

/**
 * 發候選卡（企劃書 7.1 / 7.2）：
 * 卡池每種 copies 份；每位玩家拿 count 張「彼此不重複」的卡；
 * 不同玩家可以拿到同種卡，但總數不超過份數。
 */
export function dealCandidates(
  numPlayers: number,
  ids: string[],
  rng: Rng,
  copies: number = RULES.copiesPerCard,
  count: number = RULES.candidateCount,
): string[][] {
  for (let attempt = 0; attempt < 50; attempt++) {
    const remaining = new Map(ids.map((id) => [id, copies]));
    const hands: string[][] = [];
    let ok = true;
    for (let p = 0; p < numPlayers; p++) {
      const available = [...remaining.entries()].filter(([, n]) => n > 0).map(([id]) => id);
      if (available.length < count) {
        ok = false; // 湊不滿不重複的卡，重發
        break;
      }
      const hand = shuffle(available, rng).slice(0, count);
      for (const id of hand) remaining.set(id, remaining.get(id)! - 1);
      hands.push(hand);
    }
    if (ok) return hands;
  }
  throw new Error('卡池不足以發出候選卡');
}

/** 四個席位輪流拿各流派的 3、3、1、1 張。每隻最多兩份，兩人局隨機抽兩手。 */
export function dealBeastHands(numPlayers: number, rng: Rng): string[][] {
  const hands: string[][] = [[], [], [], []];
  const groups = Object.keys(STRATEGIES).map((key) => BEASTS.filter((b) => b.strategy === key));
  if (RULES.candidateCount !== 8 || RULES.copiesPerCard < 2 || groups.some((g) => g.length < 5)) {
    return dealCandidates(numPlayers, BEASTS.map((b) => b.id), rng);
  }
  shuffle(groups, rng).forEach((group, i) => {
    const [a, b, c, d, e] = shuffle(group, rng).map((card) => card.id);
    hands[i].push(a, b, c);
    hands[(i + 1) % 4].push(c, d, e);
    hands[(i + 2) % 4].push(a);
    hands[(i + 3) % 4].push(e);
  });
  return shuffle(hands, rng).slice(0, numPlayers).map((h) => shuffle(h, rng));
}

export interface TeamChoice {
  id: string;
  name: string;
  team: TeamId;
  /** 三隻大型異獸與各自裝備的小型異獸 */
  beasts: { cardId: string; itemId: string | null }[];
}

export function createGame(mode: Mode, players: TeamChoice[]): GameState {
  return {
    mode,
    round: 1,
    fields: [],
    phase: 'battle',
    pendingReplacements: [],
    winner: null,
    players: players.map((p) => ({
      stones: 0,
      id: p.id,
      name: p.name,
      team: p.team,
      activeIdx: null,
      beasts: p.beasts.map((b, i) => {
        const card = getBeast(b.cardId);
        return {
          uid: `${p.id}-${i}`,
          cardId: b.cardId,
          itemId: b.itemId,
          assistUsed: false,
          hp: card.hp,
          maxHp: card.hp,
          resource: RULES.startResource,
          statuses: [],
          fainted: false,
          revealed: false,
        };
      }),
    })),
  };
}

/** 暗選首隻出戰異獸後同時揭露；所有場地效果同時登場（並存） */
export function startBattle(input: GameState, leads: Record<string, number>): { state: GameState; log: LogEntry[] } {
  const state: GameState = structuredClone(input);
  const log: LogEntry[] = [{ t: 'info', text: '首發異獸揭曉！' }];
  enterBeasts(
    state,
    state.players.map((p) => ({ playerId: p.id, idx: leads[p.id] ?? 0 })),
    log,
  );
  state.phase = 'battle';
  return { state, log };
}
