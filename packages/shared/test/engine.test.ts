import { describe, expect, it } from 'vitest';
import {
  BEASTS,
  ITEMS,
  RULES,
  applyEffect,
  applyReplacements,
  computeDamage,
  createGame,
  dealCandidates,
  effectiveness,
  fixedDice,
  getBeast,
  mulberry32,
  resolveRound,
  startBattle,
  statOf,
  validateAction,
  type GameState,
  type LogEntry,
  type TeamChoice,
} from '../src';

/** 建立 1v1，三隻都放同樣的卡；清掉場地方便計算 */
function duel(a: string[], b: string[], items: (string | null)[][] = [[], []]): GameState {
  const mk = (id: string, team: 0 | 1, cards: string[], its: (string | null)[]): TeamChoice => ({
    id,
    name: id,
    team,
    beasts: cards.map((cardId, i) => ({ cardId, itemId: its[i] ?? null })),
  });
  const g = createGame('1v1', [mk('A', 0, a, items[0]), mk('B', 1, b, items[1])]);
  const s = startBattle(g, { A: 0, B: 0 }).state;
  s.fields = [];
  return s;
}

const move = (beast: string, n: number) => getBeast(beast).moves[n].id;

describe('屬性相剋（8.5）', () => {
  it('水剋火、火剋風、風剋雷、雷剋水', () => {
    expect(effectiveness('water', 'fire')).toBe('super');
    expect(effectiveness('fire', 'wind')).toBe('super');
    expect(effectiveness('wind', 'thunder')).toBe('super');
    expect(effectiveness('thunder', 'water')).toBe('super');
    expect(effectiveness('fire', 'water')).toBe('weak');
    expect(effectiveness('fire', 'thunder')).toBe('normal');
    expect(effectiveness('water', 'wind')).toBe('normal');
  });
});

describe('傷害公式（8.4）', () => {
  it('基礎傷害 = 攻擊 + 威力 − 防禦', () => {
    const s = duel(['zhuyan', 'zhuyan', 'zhuyan'], ['zhuyin', 'zhuyin', 'zhuyin']); // 火打雷：無相剋
    const a = s.players[0].beasts[0];
    const t = s.players[1].beasts[0];
    const m = getBeast('zhuyan').moves[1]; // 兵燹 威力 6
    const d = computeDamage(s, a, t, m);
    expect(d.base).toBe(6 + 6 - 3);
    expect(d.amount).toBe(9);
    expect(d.eff).toBe('normal');
  });

  it('克制時加倍', () => {
    const s = duel(['zhuyan', 'zhuyan', 'zhuyan'], ['tiangou', 'tiangou', 'tiangou']); // 火打風
    const d = computeDamage(s, s.players[0].beasts[0], s.players[1].beasts[0], getBeast('zhuyan').moves[0]);
    expect(d.base).toBe(6 + 3 - 2);
    expect(d.amount).toBe(14);
  });

  it('被克制時減半、無條件進位', () => {
    const s = duel(['zhuyan', 'zhuyan', 'zhuyan'], ['huashe', 'huashe', 'huashe']); // 火打水
    const d = computeDamage(s, s.players[0].beasts[0], s.players[1].beasts[0], getBeast('zhuyan').moves[0]);
    expect(d.base).toBe(6 + 3 - 2); // 7
    expect(d.amount).toBe(4); // ceil(3.5)
  });

  it('結果 ≤ 0 時造成 0 點傷害', () => {
    const s = duel(['jingwei', 'jingwei', 'jingwei'], ['kui', 'kui', 'kui']);
    s.players[1].beasts[0].statuses.push({ id: 'defUp', value: 10, turns: 3, fresh: false });
    const d = computeDamage(s, s.players[0].beasts[0], s.players[1].beasts[0], getBeast('jingwei').moves[0]);
    expect(d.amount).toBe(0);
  });
});

describe('速度結算（8.2）', () => {
  it('較快的異獸先擊倒對手，慢方招式取消但資源照扣', () => {
    const s = duel(['wenyaoyu', 'wenyaoyu', 'wenyaoyu'], ['kui', 'kui', 'kui']); // 速度 8 vs 2
    s.players[1].beasts[0].hp = 1;
    const { state, log } = resolveRound(
      s,
      {
        A: { type: 'move', moveId: move('wenyaoyu', 0), targetPlayerId: 'B' },
        B: { type: 'move', moveId: move('kui', 2), targetPlayerId: 'A' }, // 費用 4
      },
      fixedDice(6, 6),
    );
    expect(state.players[1].beasts[0].fainted).toBe(true);
    expect(log.some((e) => e.t === 'cancel' && e.reason === 'fainted')).toBe(true);
    expect(state.players[0].beasts[0].hp).toBe(getBeast('wenyaoyu').hp);
    // 6 − 4 = 2；倒下異獸不回復
    expect(state.players[1].beasts[0].resource).toBe(2);
  });

  it('同速同時發生：雙方都能出手', () => {
    const s = duel(['tiangou', 'tiangou', 'tiangou'], ['bifang', 'bifang', 'bifang']); // 皆速度 7
    s.players[0].beasts[0].hp = 1;
    s.players[1].beasts[0].hp = 1;
    const { state } = resolveRound(
      s,
      {
        A: { type: 'move', moveId: move('tiangou', 0), targetPlayerId: 'B' },
        B: { type: 'move', moveId: move('bifang', 0), targetPlayerId: 'A' },
      },
      fixedDice(6, 6),
    );
    expect(state.players[0].beasts[0].fainted).toBe(true);
    expect(state.players[1].beasts[0].fainted).toBe(true);
  });

  it('換位比攻擊快時，攻擊打到換上場的異獸', () => {
    // A 換上精衛（速度 8），B 的夔（速度 2）攻擊 A
    const s = duel(['kui', 'jingwei', 'kui'], ['kui', 'kui', 'kui']);
    const { state } = resolveRound(
      s,
      {
        A: { type: 'switch', toIdx: 1 },
        B: { type: 'move', moveId: move('kui', 0), targetPlayerId: 'A' },
      },
      fixedDice(6),
    );
    expect(state.players[0].activeIdx).toBe(1);
    expect(state.players[0].beasts[1].hp).toBeLessThan(getBeast('jingwei').hp);
    expect(state.players[0].beasts[0].hp).toBe(getBeast('kui').hp);
  });

  it('換位的速度以新上場異獸計算', () => {
    // A 的夔（2）換上文鰩魚（8）；B 精衛（8）攻擊 → 同速，換位先處理
    const s = duel(['kui', 'wenyaoyu', 'kui'], ['jingwei', 'jingwei', 'jingwei']);
    const { log } = resolveRound(
      s,
      { A: { type: 'switch', toIdx: 1 }, B: { type: 'move', moveId: move('jingwei', 0), targetPlayerId: 'A' } },
      fixedDice(6),
    );
    const groups = log.filter((e) => e.t === 'speedGroup');
    expect(groups).toEqual([{ t: 'speedGroup', spd: 8 }]);
  });
});

describe('戰鬥紀錄（供前端播放攻擊動畫）', () => {
  it('使用招式的紀錄帶有招式 id、屬性、攻擊者與目標', () => {
    const s = duel(['bifang', 'bifang', 'bifang'], ['kui', 'kui', 'kui']);
    const { log } = resolveRound(
      s,
      {
        A: { type: 'move', moveId: move('bifang', 0), targetPlayerId: 'B' },
        B: { type: 'move', moveId: move('kui', 0), targetPlayerId: 'A' },
      },
      fixedDice(6, 6),
    );
    const use = log.find((e) => e.t === 'use' && e.beast === '畢方');
    expect(use).toMatchObject({ moveId: move('bifang', 0), element: 'fire', actorUid: 'A-0', targetUids: ['B-0'] });
    const dmg = log.find((e) => e.t === 'damage' && e.targetUid === 'B-0');
    expect(dmg).toMatchObject({ element: 'fire' });
  });
});

describe('命中判定（8.3）', () => {
  it('擲骰低於門檻未命中，附帶效果也不生效', () => {
    const s = duel(['bifang', 'bifang', 'bifang'], ['kui', 'kui', 'kui']);
    const { state } = resolveRound(
      s,
      {
        A: { type: 'move', moveId: move('bifang', 1), targetPlayerId: 'B' }, // 門檻 3、侵蝕
        B: { type: 'move', moveId: move('kui', 0), targetPlayerId: 'A' },
      },
      fixedDice(2, 1),
    );
    expect(state.players[1].beasts[0].hp).toBe(getBeast('kui').hp);
    expect(state.players[1].beasts[0].statuses).toEqual([]);
    expect(state.players[0].beasts[0].resource).toBe(RULES.maxResource); // 6 − 2 + 2
  });
});

describe('資源（8.6）', () => {
  it('每輪結束 +2，上限 6', () => {
    const s = duel(['zhuyan', 'zhuyan', 'zhuyan'], ['kui', 'kui', 'kui']);
    s.players[0].beasts[0].resource = 3;
    s.players[0].beasts[1].resource = 5;
    const { state } = resolveRound(
      s,
      {
        A: { type: 'move', moveId: move('zhuyan', 1), targetPlayerId: 'B' }, // 費用 3 → 0
        B: { type: 'move', moveId: move('kui', 0), targetPlayerId: 'A' },
      },
      fixedDice(1),
    );
    expect(state.players[0].beasts[0].resource).toBe(2);
    expect(state.players[0].beasts[1].resource).toBe(6);
  });

  it('資源不足時不能選招', () => {
    const s = duel(['zhuyan', 'zhuyan', 'zhuyan'], ['kui', 'kui', 'kui']);
    s.players[0].beasts[0].resource = 2;
    expect(validateAction(s, 'A', { type: 'move', moveId: move('zhuyan', 1), targetPlayerId: 'B' })).toBe('資源不足');
  });
});

describe('狀態', () => {
  it('狀態在施加當輪不扣回合數，之後每輪 −1', () => {
    const s = duel(['zhuyan', 'zhuyan', 'zhuyan'], ['kui', 'kui', 'kui']);
    const acts = {
      A: { type: 'move' as const, moveId: move('zhuyan', 2) }, // 戰意：攻擊 +2，3 輪
      B: { type: 'move' as const, moveId: move('kui', 0), targetPlayerId: 'A' },
    };
    let st = resolveRound(s, acts, fixedDice(1)).state;
    expect(st.players[0].beasts[0].statuses[0]).toMatchObject({ id: 'atkUp', turns: 3 });
    expect(statOf(st, st.players[0].beasts[0], 'atk')).toBe(8);
    const noop = { A: { type: 'move' as const, moveId: move('zhuyan', 0), targetPlayerId: 'B' }, B: acts.B };
    st = resolveRound(st, noop, fixedDice(1)).state;
    expect(st.players[0].beasts[0].statuses[0].turns).toBe(2);
  });

  it('暈眩讓下一輪的行動失敗', () => {
    const s = duel(['zhuyin', 'zhuyin', 'zhuyin'], ['kui', 'kui', 'kui']);
    let r = resolveRound(
      s,
      {
        A: { type: 'move', moveId: move('zhuyin', 1), targetPlayerId: 'B' },
        B: { type: 'move', moveId: move('kui', 0), targetPlayerId: 'A' },
      },
      fixedDice(6, 6),
    );
    // 本輪 B 仍能出手
    expect(r.state.players[0].beasts[0].hp).toBeLessThan(getBeast('zhuyin').hp);
    r = resolveRound(
      r.state,
      {
        A: { type: 'move', moveId: move('zhuyin', 0), targetPlayerId: 'B' },
        B: { type: 'move', moveId: move('kui', 0), targetPlayerId: 'A' },
      },
      fixedDice(1, 6),
    );
    expect(r.log.some((e) => e.t === 'cancel' && e.reason === 'stunned')).toBe(true);
    expect(r.state.players[1].beasts[0].statuses).toEqual([]);
  });

  it('道具免疫狀態', () => {
    const s = duel(['zhuyin', 'zhuyin', 'zhuyin'], ['kui', 'kui', 'kui'], [[], ['guanguan']]);
    const { state } = resolveRound(
      s,
      {
        A: { type: 'move', moveId: move('zhuyin', 1), targetPlayerId: 'B' },
        B: { type: 'move', moveId: move('kui', 0), targetPlayerId: 'A' },
      },
      fixedDice(6, 6),
    );
    expect(state.players[1].beasts[0].statuses).toEqual([]);
  });

  it('離場時清除狀態', () => {
    const s = duel(['zhuyan', 'kui', 'kui'], ['kui', 'kui', 'kui']);
    s.players[0].beasts[0].statuses.push({ id: 'atkUp', value: 2, turns: 3, fresh: false });
    const { state } = resolveRound(
      s,
      { A: { type: 'switch', toIdx: 1 }, B: { type: 'move', moveId: move('kui', 0), targetPlayerId: 'A' } },
      fixedDice(1),
    );
    expect(state.players[0].beasts[0].statuses).toEqual([]);
  });
});

describe('場地效果（8.7）', () => {
  it('首發同時登場的場地並存；之後登場的取代之前的', () => {
    const g = createGame('1v1', [
      { id: 'A', name: 'A', team: 0, beasts: ['zhuyan', 'kui', 'jingwei'].map((cardId) => ({ cardId, itemId: null })) },
      { id: 'B', name: 'B', team: 1, beasts: ['tiangou', 'kui', 'kui'].map((cardId) => ({ cardId, itemId: null })) },
    ]);
    const s = startBattle(g, { A: 0, B: 0 }).state;
    expect(s.fields.map((f) => f.fieldId).sort()).toEqual(['xiaoci', 'yinshan']);
    const { state } = resolveRound(
      s,
      { A: { type: 'switch', toIdx: 2 }, B: { type: 'move', moveId: move('tiangou', 0), targetPlayerId: 'A' } },
      fixedDice(1),
    );
    expect(state.fields.map((f) => f.fieldId)).toEqual(['fajiu']);
  });

  it('同一場地重複登場則疊加層數', () => {
    const g = createGame('1v1', [
      { id: 'A', name: 'A', team: 0, beasts: ['bifang', 'zheng', 'kui'].map((cardId) => ({ cardId, itemId: null })) },
      { id: 'B', name: 'B', team: 1, beasts: ['zheng', 'kui', 'kui'].map((cardId) => ({ cardId, itemId: null })) },
    ]);
    const s = startBattle(g, { A: 0, B: 0 }).state;
    expect(s.fields).toEqual([{ fieldId: 'zhange', sourceCardId: 'bifang', stacks: 2 }]);
  });
});

describe('倒下、替補與勝利（4 / 8.9）', () => {
  it('倒下後進入替補階段，替補登場觸發場地', () => {
    const s = duel(['wenyaoyu', 'wenyaoyu', 'wenyaoyu'], ['kui', 'jingwei', 'kui']);
    s.players[1].beasts[0].hp = 1;
    const r = resolveRound(
      s,
      { A: { type: 'move', moveId: move('wenyaoyu', 0), targetPlayerId: 'B' }, B: { type: 'move', moveId: move('kui', 0), targetPlayerId: 'A' } },
      fixedDice(6),
    );
    expect(r.state.phase).toBe('replace');
    expect(r.state.pendingReplacements).toEqual(['B']);
    const after = applyReplacements(r.state, { B: 1 }).state;
    expect(after.phase).toBe('battle');
    expect(after.players[1].activeIdx).toBe(1);
    expect(after.fields.map((f) => f.fieldId)).toEqual(['fajiu']);
  });

  it('1v1 擊倒 3 隻獲勝', () => {
    const s = duel(['wenyaoyu', 'wenyaoyu', 'wenyaoyu'], ['kui', 'kui', 'kui']);
    s.players[1].beasts[1].fainted = true;
    s.players[1].beasts[1].hp = 0;
    s.players[1].beasts[2].fainted = true;
    s.players[1].beasts[2].hp = 0;
    s.players[1].beasts[0].hp = 1;
    const { state } = resolveRound(
      s,
      { A: { type: 'move', moveId: move('wenyaoyu', 0), targetPlayerId: 'B' }, B: { type: 'move', moveId: move('kui', 0), targetPlayerId: 'A' } },
      fixedDice(6),
    );
    expect(state.phase).toBe('ended');
    expect(state.winner).toBe(0);
  });

  it('雙方同時達成勝利條件判平手', () => {
    const s = duel(['tiangou', 'tiangou', 'tiangou'], ['bifang', 'bifang', 'bifang']);
    for (const p of s.players) {
      p.beasts[1].fainted = p.beasts[2].fainted = true;
      p.beasts[1].hp = p.beasts[2].hp = 0;
      p.beasts[0].hp = 1;
    }
    const { state } = resolveRound(
      s,
      {
        A: { type: 'move', moveId: move('tiangou', 0), targetPlayerId: 'B' },
        B: { type: 'move', moveId: move('bifang', 0), targetPlayerId: 'A' },
      },
      fixedDice(6, 6),
    );
    expect(state.winner).toBe('draw');
  });

  it('2v2 擊倒 4 隻才獲勝；目標已倒下時改打另一隻', () => {
    const team = (id: string, t: 0 | 1, card: string): TeamChoice => ({
      id,
      name: id,
      team: t,
      beasts: [card, card, card].map((cardId) => ({ cardId, itemId: null })),
    });
    const g = createGame('2v2', [team('A1', 0, 'wenyaoyu'), team('A2', 0, 'jingwei'), team('B1', 1, 'kui'), team('B2', 1, 'kui')]);
    const s = startBattle(g, { A1: 0, A2: 0, B1: 0, B2: 0 }).state;
    s.fields = [];
    s.players[2].beasts[0].hp = 1;
    const { state } = resolveRound(
      s,
      {
        A1: { type: 'move', moveId: move('wenyaoyu', 0), targetPlayerId: 'B1' },
        A2: { type: 'move', moveId: move('jingwei', 0), targetPlayerId: 'B1' },
        B1: { type: 'move', moveId: move('kui', 0), targetPlayerId: 'A1' },
        B2: { type: 'move', moveId: move('kui', 0), targetPlayerId: 'A1' },
      },
      fixedDice(6, 6, 1, 1),
    );
    // 文鰩魚與精衛同速 8：同時攻擊 B1，因此都打 B1（不改打）
    expect(state.players[2].beasts[0].fainted).toBe(true);
    expect(state.winner).toBe(null);

    // 改打：速度 8 的文鰩魚擊倒 B1，速度 5 的鳳皇改打 B2
    const g2 = createGame('2v2', [team('A1', 0, 'wenyaoyu'), team('A2', 0, 'fenghuang'), team('B1', 1, 'kui'), team('B2', 1, 'kui')]);
    const s2 = startBattle(g2, { A1: 0, A2: 0, B1: 0, B2: 0 }).state;
    s2.fields = [];
    s2.players[2].beasts[0].hp = 1;
    const r2 = resolveRound(
      s2,
      {
        A1: { type: 'move', moveId: move('wenyaoyu', 0), targetPlayerId: 'B1' },
        A2: { type: 'move', moveId: move('fenghuang', 1), targetPlayerId: 'B1' },
        B1: { type: 'move', moveId: move('kui', 0), targetPlayerId: 'A1' },
        B2: { type: 'move', moveId: move('kui', 0), targetPlayerId: 'A1' },
      },
      fixedDice(6),
    );
    expect(r2.state.players[3].beasts[0].hp).toBeLessThan(getBeast('kui').hp);
  });
});

describe('開局（7）', () => {
  it('每位玩家 8 張不重複候選卡，每種卡最多 2 份', () => {
    for (let seed = 1; seed < 30; seed++) {
      const hands = dealCandidates(4, BEASTS.map((b) => b.id), mulberry32(seed));
      expect(hands).toHaveLength(4);
      const total = new Map<string, number>();
      for (const h of hands) {
        expect(h).toHaveLength(8);
        expect(new Set(h).size).toBe(8);
        for (const id of h) total.set(id, (total.get(id) ?? 0) + 1);
      }
      expect(Math.max(...total.values())).toBeLessThanOrEqual(2);
    }
    expect(dealCandidates(2, ITEMS.map((i) => i.id), mulberry32(1))).toHaveLength(2);
  });

  it('道具只在裝備者身上生效', () => {
    const s = duel(['zhuyan', 'zhuyan', 'zhuyan'], ['kui', 'kui', 'kui'], [['bowei'], []]);
    expect(statOf(s, s.players[0].beasts[0], 'atk')).toBe(7);
    expect(statOf(s, s.players[0].beasts[1], 'atk')).toBe(6);
  });
});

describe('即時效果的公開戰報', () => {
  it('記錄實際補量、木石差額和被淨化的狀態', () => {
    const state = duel(['jingwei', 'kui', 'zheng'], ['bifang', 'zhuyan', 'tiangou']);
    const player = state.players[0];
    const beast = player.beasts[0];
    const log: LogEntry[] = [];
    beast.hp = beast.maxHp - 1;
    player.stones = RULES.maxStones - 1;
    beast.statuses = [
      { id: 'burn', value: 1, turns: 2, fresh: false },
      { id: 'shield', value: 2, turns: 1, fresh: false },
    ];
    applyEffect(player, beast, { type: 'heal', amount: 3, to: 'self' }, log);
    applyEffect(player, beast, { type: 'stones', amount: 2, to: 'self' }, log);
    applyEffect(player, beast, { type: 'stones', amount: 2, to: 'self' }, log);
    applyEffect(player, beast, { type: 'cleanse', to: 'self' }, log);
    applyEffect(player, beast, { type: 'cleanse', to: 'self' }, log);
    expect(log).toMatchObject([
      { t: 'heal', targetUid: beast.uid, amount: 1 },
      { t: 'stones', targetUid: beast.uid, amount: 1 },
      { t: 'cleanse', targetUid: beast.uid, statuses: ['burn'] },
    ]);
    expect(beast.statuses.map((status) => status.id)).toEqual(['shield']);
  });

  it('備戰異獸照常回復資源，但不會出現在公開回資源紀錄', () => {
    const state = duel(['jingwei', 'kui', 'zheng'], ['bifang', 'zhuyan', 'tiangou']);
    const hidden = state.players[0].beasts[1];
    hidden.resource = 0;
    const result = resolveRound(state, {
      A: { type: 'move', moveId: move('jingwei', 0) },
      B: { type: 'move', moveId: move('bifang', 0) },
    }, fixedDice(1, 1));
    expect(result.state.players[0].beasts[1].resource).toBe(RULES.resourceRegen);
    expect(result.log.filter((entry) => entry.t === 'resource' && entry.targetUid === hidden.uid)).toEqual([]);
  });
});
