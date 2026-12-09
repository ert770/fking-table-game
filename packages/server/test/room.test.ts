import { describe, expect, it } from 'vitest';
import { aliveActive, getBeast, mulberry32, moveCost, type RoomView } from '@shanhai/shared';
import { Room } from '../src/room';

function setup(mode: '1v1' | '2v2', tutorial = false, seed = 7) {
  const room = new Room('TEST', mode, tutorial, () => {}, mulberry32(seed));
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
  it('人數不足不能開始；只有房主能開始', () => {
    const room = new Room('X', '1v1', false, () => {});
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
      const { room, tokens } = setup('1v1', false, seed);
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
      const { room, tokens } = setup('2v2', false, seed);
      expect(room.seats.filter((s) => s.team === 0)).toHaveLength(2);
      room.start('t1');
      draftAll(room, tokens);
      playToEnd(room, tokens);
      expect(room.phase).toBe('ended');
      room.dispose();
    }
  });

  it('新手示範回合結束後重設並重新選首發', () => {
    const { room, tokens } = setup('1v1', true);
    room.start('t1');
    draftAll(room, tokens);
    for (const t of tokens) room.submitLead(t, 0);
    expect(room.inTutorialRound).toBe(true);
    const g = room.game!;
    for (const t of tokens) {
      const me = room.seatByToken(t)!;
      const p = g.players.find((x) => x.id === me.id)!;
      const enemy = g.players.find((x) => x.team !== p.team)!;
      room.submitAction(t, { type: 'move', moveId: getBeast(p.beasts[0].cardId).moves[0].id, targetPlayerId: enemy.id });
    }
    expect(room.phase).toBe('lead');
    expect(room.inTutorialRound).toBe(false);
    expect(room.game!.players.every((p) => p.beasts.every((b) => b.hp === b.maxHp && b.resource === 6))).toBe(true);
    room.dispose();
  });

  it('隊伍頻道訊息只有隊友看得到', () => {
    const { room } = setup('2v2');
    room.addChat('t1', '集火左邊', 'team');
    const t1team = room.seatByToken('t1')!.team;
    for (const t of ['t1', 't2', 't3', 't4']) {
      const sameTeam = room.seatByToken(t)!.team === t1team;
      expect(room.viewFor(t)!.chat.length).toBe(sameTeam ? 1 : 0);
    }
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
