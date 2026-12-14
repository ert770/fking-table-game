import { describe, expect, it } from 'vitest';
import { DECKS, aliveActive, getBeast, mulberry32, moveCost, type RoomView } from '@shanhai/shared';
import { Room } from '../src/room';

function setup(mode: '1v1' | '2v2', seed = 7) {
  const room = new Room('TEST', mode, () => {}, mulberry32(seed));
  const tokens = mode === '1v1' ? ['t1', 't2'] : ['t1', 't2', 't3', 't4'];
  tokens.forEach((t, i) => expect(room.join(t, `玩家${i + 1}`).ok).toBe(true));
  return { room, tokens };
}

function draftAll(room: Room, tokens: string[]) {
  for (const t of tokens) {
    const v = room.viewFor(t)!;
    expect(v.draft!.beasts).toHaveLength(8);
    expect(room.submitDraft(t, { beasts: v.draft!.beasts.slice(0, 3), items: v.draft!.items.slice(0, 3) }).ok).toBe(true);
  }
}

/** 每位玩家都選最貴付得起的攻擊，打第一個敵人；替補選第一隻活著的 */
function playToEnd(room: Room, tokens: string[], maxSteps = 500) {
  for (let i = 0; i < maxSteps && room.phase !== 'ended'; i++) {
    if (room.phase === 'lead') {
      for (const t of tokens) room.submitLead(t, 0);
      continue;
    }
    const v = room.viewFor(tokens[0])!;
    const g = v.game!;
    if (room.phase === 'replace') {
      for (const t of tokens) {
        const me = room.seatByToken(t)!;
        if (!g.pendingReplacements.includes(me.id)) continue;
        const p = g.players.find((x) => x.id === me.id)!;
        expect(room.submitReplacement(t, p.beasts.findIndex((b) => !b.fainted)).ok).toBe(true);
      }
      continue;
    }
    for (const t of tokens) {
      const me = room.seatByToken(t)!;
      const p = g.players.find((x) => x.id === me.id)!;
      const b = aliveActive(p);
      if (!b) continue;
      const enemy = g.players.find((x) => x.team !== p.team && aliveActive(x))!;
      const moves = getBeast(b.cardId)
        .moves.filter((m) => m.target === 'enemy' && moveCost(b, m) <= b.resource)
        .sort((a, c) => c.power - a.power);
      const r = room.submitAction(t, { type: 'move', moveId: moves[0].id, targetPlayerId: enemy.id });
      expect(r).toEqual({ ok: true });
    }
  }
}

describe('Room 流程', () => {
  it('預組牌組由伺服器配對，送出前保密，可與自由組隊和重複選牌共存', () => {
    const { room, tokens } = setup('2v2');
    room.start('t1');
    const deck = DECKS[0];
    expect(room.submitDraft('t1', { deckId: 'missing' }).ok).toBe(false);
    expect(room.submitDraft('t1', { deckId: deck.id, beasts: [], items: [] }).ok).toBe(true);
    expect(room.viewFor('t2')!.game).toBeNull();
    expect(room.viewFor('t2')!.deckId).toBeUndefined();
    expect(room.submitDraft('t2', { deckId: deck.id }).ok).toBe(true);
    expect(room.submitDraft('t3', { deckId: DECKS[19].id }).ok).toBe(true);
    draftAll(room, ['t4']);
    expect(room.phase).toBe('lead');
    expect(room.viewFor('t1')!.deckId).toBe(deck.id);
    expect(room.viewFor('t4')!.deckId).toBeUndefined();
    expect(room.game!.players[0].beasts.map((b) => [b.cardId, b.itemId])).toEqual(deck.members);
    for (const t of tokens) expect(room.submitLead(t, 1).ok).toBe(true);
    expect(room.phase).toBe('battle');
    expect(room.game!.players.every((p) => p.activeIdx === 1)).toBe(true);
    room.dispose();
  });

  it('一對一可直接用預組牌組打完一局', () => {
    const { room, tokens } = setup('1v1');
    room.start('t1');
    tokens.forEach((t, i) => expect(room.submitDraft(t, { deckId: DECKS[i * 10].id }).ok).toBe(true));
    playToEnd(room, tokens);
    expect(room.phase).toBe('ended');
    room.dispose();
  });

  it('人數不足不能開始；只有房主能開始', () => {
    const room = new Room('X', '1v1', () => {});
    room.join('a', 'A');
    expect(room.start('a').ok).toBe(false);
    room.join('b', 'B');
    expect(room.start('b').ok).toBe(false);
    expect(room.start('a').ok).toBe(true);
  });

  it('選卡時只看得到自己的候選卡，且不能選別人的', () => {
    const { room, tokens } = setup('1v1');
    room.start('t1');
    const v1 = room.viewFor('t1')!;
    const v2 = room.viewFor('t2')!;
    expect(v1.draft).toBeDefined();
    expect(JSON.stringify(v1)).not.toContain(JSON.stringify(v2.draft));
    const foreign = v2.draft!.beasts.filter((b) => !v1.draft!.beasts.includes(b));
    if (foreign.length >= 3) {
      expect(room.submitDraft('t1', { beasts: foreign.slice(0, 3), items: v1.draft!.items.slice(0, 3) }).ok).toBe(false);
    }
    expect(tokens).toHaveLength(2);
  });

  it('首發與行動在全員送出前不會揭露', () => {
    const { room, tokens } = setup('1v1');
    room.start('t1');
    draftAll(room, tokens);
    expect(room.phase).toBe('lead');
    room.submitLead('t1', 2);
    const v2: RoomView = room.viewFor('t2')!;
    expect(v2.game!.players.every((p) => p.activeIdx === null)).toBe(true);
    expect(v2.seats.find((s) => s.id === room.seatByToken('t1')!.id)!.ready).toBe(true);
    room.submitLead('t2', 1);
    expect(room.phase).toBe('battle');
    expect(room.game!.players[0].activeIdx).toBe(2);
  });

  it('1v1 可以完整打完一局', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { room, tokens } = setup('1v1', seed);
      room.start('t1');
      draftAll(room, tokens);
      playToEnd(room, tokens);
      expect(room.phase).toBe('ended');
      expect(room.game!.winner).not.toBe(null);
      room.dispose();
    }
  });

  it('2v2 可以完整打完一局', () => {
    for (const seed of [11, 12, 13]) {
      const { room, tokens } = setup('2v2', seed);
      expect(room.seats.filter((s) => s.team === 0)).toHaveLength(2);
      room.start('t1');
      draftAll(room, tokens);
      playToEnd(room, tokens);
      expect(room.phase).toBe('ended');
      room.dispose();
    }
  });

  it('結算後提供本輪紀錄；再來一局時清空，避免新局重播上一局的動畫', () => {
    const { room, tokens } = setup('1v1', 3);
    room.start('t1');
    draftAll(room, tokens);
    playToEnd(room, tokens);
    const log = room.viewFor('t1')!.lastLog!;
    expect(log.length).toBeGreaterThan(0);
    expect(log[0]).toMatchObject({ t: 'round' });
    expect(room.rematch('t1').ok).toBe(true);
    expect(room.viewFor('t1')!.lastLog).toEqual([]);
    room.start('t1');
    expect(room.viewFor('t1')!.lastLog).toEqual([]);
    room.dispose();
  });

  it('斷線逾時判該隊落敗；重連則恢復', () => {
    const { room, tokens } = setup('1v1');
    room.start('t1');
    draftAll(room, tokens);
    room.disconnect('t2');
    room.join('t2', '');
    expect(room.seatByToken('t2')!.connected).toBe(true);
    room.disconnect('t2');
    expect(room.sweep(Date.now() + 61_000)).toBe(true);
    expect(room.phase).toBe('ended');
    expect(room.endReason).toContain('斷線');
  });
});
