import { describe, expect, it } from 'vitest';
import { BEASTS, ITEMS, MOVE_MAP } from '../src';

describe('卡池資料', () => {
  it('大型與小型異獸各至少 20 種', () => {
    expect(BEASTS.length).toBeGreaterThanOrEqual(20);
    expect(ITEMS.length).toBeGreaterThanOrEqual(20);
  });

  it('id 不重複', () => {
    expect(new Set(BEASTS.map((b) => b.id)).size).toBe(BEASTS.length);
    expect(new Set(ITEMS.map((b) => b.id)).size).toBe(ITEMS.length);
    const moveCount = BEASTS.reduce((n, b) => n + b.moves.length, 0);
    expect(Object.keys(MOVE_MAP).length).toBe(moveCount);
  });

  it('每隻大型異獸有 3~4 種招式，數值合法', () => {
    for (const b of BEASTS) {
      expect(['fire', 'water', 'wind', 'thunder']).toContain(b.element);
      expect(b.moves.length).toBeGreaterThanOrEqual(3);
      expect(b.moves.length).toBeLessThanOrEqual(4);
      expect(b.hp).toBeGreaterThan(0);
      for (const m of b.moves) {
        expect(m.accuracy).toBeGreaterThanOrEqual(1);
        expect(m.accuracy).toBeLessThanOrEqual(6);
        expect(m.cost).toBeGreaterThanOrEqual(0);
        expect(m.cost).toBeLessThanOrEqual(6);
      }
      // 至少有一個 0 費招式，避免資源用完無招可出
      expect(b.moves.some((m) => m.cost === 0)).toBe(true);
    }
  });

  it('四種屬性分配平均', () => {
    const count: Record<string, number> = {};
    for (const b of BEASTS) count[b.element] = (count[b.element] ?? 0) + 1;
    expect(Object.values(count).every((n) => n === BEASTS.length / 4)).toBe(true);
  });

  it('同 id 的場地效果內容一致', () => {
    const seen = new Map<string, string>();
    for (const b of BEASTS) {
      const json = JSON.stringify(b.field);
      if (seen.has(b.field.id)) expect(json).toBe(seen.get(b.field.id));
      seen.set(b.field.id, json);
    }
  });

  it('高速異獸攻擊較低（速度 ≥ 7 的攻擊 ≤ 4）', () => {
    for (const b of BEASTS) if (b.spd >= 7) expect(b.atk).toBeLessThanOrEqual(4);
  });
});
