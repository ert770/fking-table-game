import { describe, expect, it } from 'vitest';
import {
  BEASTS,
  DECKS,
  ITEMS,
  RULES,
  STRATEGIES,
  applyStatus,
  createGame,
  dealBeastHands,
  fixedDice,
  getBeast,
  getItem,
  getMove,
  hitOdds,
  mulberry32,
  resolveRound,
  startBattle,
  validateAction,
  type Action,
  type TeamChoice,
} from '../src';

function player(
  id: string,
  team: 0 | 1,
  card: string,
  item: string | null = null,
  bench = 'jingwei',
): TeamChoice {
  return {
    id,
    name: id,
    team,
    beasts: [
      { cardId: card, itemId: item },
      { cardId: bench, itemId: null },
    ],
  };
}

function battle(...players: TeamChoice[]) {
  const state = startBattle(createGame(players.length === 2 ? '1v1' : '2v2', players), {}).state;
  state.fields = [];
  return state;
}

const use = (moveId: string, targetPlayerId = 'B', assist = false): Action => ({
  type: 'move',
  moveId,
  targetPlayerId,
  assist,
});
const swap = { type: 'switch', toIdx: 1 } as const;

describe('預組牌組', () => {
  it('四派各五套，陣容不重複，每隻大型異獸均有推薦首發，每隻小型異獸都有出場', () => {
    expect(DECKS).toHaveLength(20);
    expect(new Set(DECKS.map((d) => d.id)).size).toBe(20);
    expect(new Set(DECKS.map((d) => d.name)).size).toBe(20);
    expect(new Set(DECKS.map((d) => d.members.map(([id]) => id).sort().join(','))).size).toBe(20);
    expect(new Set(DECKS.map((d) => d.members[0][0]))).toEqual(new Set(BEASTS.map((b) => b.id)));
    expect(new Set(DECKS.flatMap((d) => d.members.map(([, id]) => id)))).toEqual(new Set(ITEMS.map((i) => i.id)));
    for (const key of Object.keys(STRATEGIES)) {
      expect(DECKS.filter((d) => d.strategy === key)).toHaveLength(5);
    }
    for (const d of DECKS) {
      const cards = d.members.map(([id]) => getBeast(id));
      const items = d.members.map(([, id]) => getItem(id));
      expect(new Set(cards).size).toBe(RULES.teamSize);
      expect(new Set(items).size).toBe(RULES.teamSize);
      expect(cards[0].strategy).toBe(d.strategy);
      const moves = cards.flatMap((b) => b.moves);
      const combo = { storm: 'conduct', blight: 'devour', stone: 'bury', peace: 'release' }[d.strategy];
      expect(moves.some((m) => m.combo === combo)).toBe(true);
      for (const [, move] of d.plan.matchAll(/「([^」]+)」/g)) {
        expect(moves.map((m) => m.name)).toContain(move);
      }
    }
  });
});

describe('流派發牌', () => {
  it('每手有兩套三張流派，每套都有起手與連攜，每種最多兩份', () => {
    for (let seed = 0; seed < 40; seed++) {
      const hands = dealBeastHands(4, mulberry32(seed));
      for (const ids of hands) {
        expect(new Set(ids).size).toBe(RULES.candidateCount);
        const groups = Object.keys(STRATEGIES).map((k) =>
          ids.map(getBeast).filter((b) => b.strategy === k),
        );
        expect(groups.map((g) => g.length).sort()).toEqual([1, 1, 3, 3]);
        for (const group of groups.filter((g) => g.length === 3)) {
          const moves = group.flatMap((b) => b.moves);
          expect(moves.some((m) => m.combo)).toBe(true);
          const setup = { storm: 'spdDown', stone: 'stones', blight: 'burn', peace: 'shield' }[
            group[0].strategy
          ];
          expect(
            moves.some((m) =>
              m.effects?.some((e) => (e.type === 'status' ? e.status : e.type) === setup),
            ),
          ).toBe(true);
        }
      }
      for (const card of BEASTS)
        expect(hands.flat().filter((id) => id === card.id).length).toBeLessThanOrEqual(2);
    }
    expect(ITEMS.every((i) => i.assist.accurate || i.assist.effects.length)).toBe(true);
  });
});

describe('速度差與命中', () => {
  it('快 3 點閃避 12%，同速、較慢與友方不閃避，含狀態且有上限', () => {
    const s = battle(player('A', 0, 'kui'), player('B', 1, 'fenghuang'));
    const [a, b] = s.players.map((p) => p.beasts[0]);
    const attack = getMove('kui-1');
    expect(hitOdds(s, a, b, attack)).toEqual({ need: 2, dodgePct: 12, hitPct: 73 });
    expect(hitOdds(s, b, a, attack).dodgePct).toBe(0);
    expect(hitOdds(s, a, b, getMove('fenghuang-3')).hitPct).toBe(100);
    applyStatus(a, 'spdUp', 3, 1, []);
    expect(hitOdds(s, a, b, attack).dodgePct).toBe(0);
    applyStatus(b, 'spdUp', 12, 1, []);
    expect(hitOdds(s, a, b, attack).dodgePct).toBe(RULES.maxDodge);
  });

  it('換位後按新目標速度閃過傷害與附帶效果', () => {
    const s = battle(player('A', 0, 'kui'), player('B', 1, 'kui'));
    const { state, log } = resolveRound(s, { A: use('kui-1'), B: swap }, fixedDice(6, 1));
    expect(log.find((e) => e.t === 'roll')).toMatchObject({
      targetUid: 'B-1',
      dodged: true,
      hit: false,
      dodgePct: 24,
    });
    expect(state.players[1].beasts[1].statuses).toEqual([]);
    expect(state.players[1].beasts[1].hp).toBe(16);
  });

  it('全體招式分開結算閃避，命中的目標才承受助戰和招式效果', () => {
    const s = battle(
      player('A', 0, 'huashe', 'feiyi'),
      player('C', 0, 'kui'),
      player('B', 1, 'jingwei'),
      player('D', 1, 'kui'),
    );
    const { state, log } = resolveRound(
      s,
      { A: use('huashe-2', 'B', true), B: use('jingwei-3', 'A') },
      fixedDice(6, 6, 1, 6, 1, 1),
    );
    expect(log.filter((e) => e.t === 'roll' && e.beast === '化蛇')).toMatchObject([
      { targetUid: 'B-0', hit: false, dodged: true },
      { targetUid: 'D-0', hit: true, dodged: false },
    ]);
    expect(state.players[2].beasts[0].statuses.map((x) => x.id)).toEqual(['shield']);
    expect(state.players[3].beasts[0].statuses.map((x) => x.id)).toEqual(['spdDown', 'burn']);
  });
});

describe('連攜與反制', () => {
  it('引雷消耗降速且必中，雙方同速時不會提前消耗新附加的狀態', () => {
    const s = battle(
      player('A', 0, 'kui', 'ranyiyu'),
      player('C', 0, 'kui'),
      player('B', 1, 'tiangou'),
      player('D', 1, 'kui'),
    );
    applyStatus(s.players[2].beasts[0], 'spdDown', 1, 2, []);
    const { state, log } = resolveRound(
      s,
      { A: use('kui-3', 'B', true), C: use('kui-3'), B: use('tiangou-1', 'A') },
      fixedDice(1),
    );
    expect(log.filter((e) => e.t === 'roll' && e.targetUid === 'B-0' && e.hit)).toHaveLength(2);
    expect(state.players[2].beasts[0].statuses).toMatchObject([{ id: 'spdDown', value: 2 }]);
  });

  it('噬蝕成功才吸血，移除侵蝕後不再扣血', () => {
    const s = battle(player('A', 0, 'jiuweihu'), player('B', 1, 'kui'));
    s.players[0].beasts[0].hp = 10;
    applyStatus(s.players[1].beasts[0], 'burn', 1, 2, []);
    const { state } = resolveRound(s, { A: use('jiuweihu-3') }, fixedDice(6, 1));
    expect(state.players[0].beasts[0].hp).toBe(13);
    expect(state.players[1].beasts[0].hp).toBe(16);
    expect(state.players[1].beasts[0].statuses).toEqual([]);
  });

  it('木石有上限，可換獸接力，落空不耗、命中耗盡', () => {
    const s = battle(player('A', 0, 'jingwei', 'sanzugui', 'zheng'), player('B', 1, 'kui'));
    let r = resolveRound(s, { A: use('jingwei-3', 'A', true) }, fixedDice(6, 1));
    expect(r.state.players[0].stones).toBe(3);
    r = resolveRound(r.state, { A: swap }, fixedDice(1));
    r = resolveRound(r.state, { A: use('zheng-2') }, fixedDice(1));
    expect(r.state.players[0].stones).toBe(3);
    r = resolveRound(r.state, { A: use('zheng-2') }, fixedDice(6, 1));
    expect(r.state.players[0].stones).toBe(0);
    expect(r.log.find((e) => e.t === 'damage')).toMatchObject({ amount: 16 });
  });

  it('安寧換位傳盾，上限兩點，釋盾能打破敵盾', () => {
    const s = battle(player('A', 0, 'tiangou', null, 'chiru'), player('B', 1, 'kui'));
    const a = s.players[0].beasts[0];
    applyStatus(a, 'shield', 3, 2, []);
    applyStatus(a, 'shield', 2, 1, []);
    expect(a.statuses[0]).toMatchObject({ value: 3, turns: 2 });
    const r = resolveRound(s, { A: swap }, fixedDice(1));
    expect(r.state.players[0].beasts[1].statuses[0]).toMatchObject({ id: 'shield', value: 2 });
    applyStatus(r.state.players[1].beasts[0], 'shield', 5, 1, []);
    const { state, log } = resolveRound(r.state, { A: use('chiru-2') }, fixedDice(6, 1));
    expect(log.find((e) => e.t === 'damage')).toMatchObject({ amount: 6 });
    expect(state.players.flatMap((p) => p.beasts.flatMap((b) => b.statuses))).toEqual([]);
  });
});

describe('助戰', () => {
  it('排序前可超車，一局一次，即使落空或換下再登場也不重置', () => {
    const s = battle(player('A', 0, 'zhuyan', 'jiao'), player('B', 1, 'huashe'));
    const action = use('zhuyan-1', 'B', true);
    let r = resolveRound(s, { A: action }, fixedDice(1));
    expect(r.log.find((e) => e.t === 'speedGroup')).toMatchObject({ spd: 7 });
    expect(s.players[0].beasts[0].assistUsed).toBe(false);
    r = resolveRound(r.state, { A: swap }, fixedDice(1));
    r = resolveRound(r.state, { A: { type: 'switch', toIdx: 0 } }, fixedDice(1));
    expect(validateAction(r.state, 'A', action)).toBeTruthy();
  });

  it('對敵助戰無法配輔助招式，當扈可讓慢速攻擊必中', () => {
    const s = battle(player('A', 0, 'zhuyan', 'danghu'), player('B', 1, 'jingwei'));
    expect(validateAction(s, 'A', use('zhuyan-3', 'A', true))).toBeTruthy();
    const { log } = resolveRound(s, { A: use('zhuyan-2', 'B', true) }, fixedDice(1));
    expect(log.find((e) => e.t === 'roll' && e.targetUid === 'B-0')).toMatchObject({
      hit: true,
      need: 1,
      dodgePct: 0,
    });
  });
});
