import { useEffect, useRef, useState } from 'react';
import type { GameState } from '@shanhai/shared';

export interface Float {
  key: number;
  uid: string;
  amount: number;
}

/** 比較前後兩次的體力，產生跳出的傷害／回復數字 */
export function useHpFloats(game: GameState | null): Record<string, Float[]> {
  const prev = useRef<Map<string, number>>(new Map());
  const seq = useRef(0);
  const [floats, setFloats] = useState<Float[]>([]);

  useEffect(() => {
    if (!game) return;
    const next = new Map<string, number>();
    const added: Float[] = [];
    for (const p of game.players) {
      for (const b of p.beasts) {
        next.set(b.uid, b.hp);
        const before = prev.current.get(b.uid);
        if (before !== undefined && before !== b.hp) {
          added.push({ key: ++seq.current, uid: b.uid, amount: b.hp - before });
        }
      }
    }
    prev.current = next;
    if (added.length === 0) return;
    setFloats((f) => [...f, ...added]);
    const keys = new Set(added.map((a) => a.key));
    // 不在 cleanup 清除計時器：下一次更新來得很快時，舊的數字仍要能消失
    setTimeout(() => setFloats((f) => f.filter((x) => !keys.has(x.key))), 1400);
  }, [game]);

  const byUid: Record<string, Float[]> = {};
  for (const f of floats) (byUid[f.uid] ??= []).push(f);
  return byUid;
}
