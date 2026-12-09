/** 回傳 [0, 1) 的亂數函式；伺服器用 Math.random，測試用固定種子 */
export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 依序回傳指定值的假亂數，用於測試擲骰 */
export function fixedDice(...rolls: number[]): Rng {
  let i = 0;
  return () => {
    const r = rolls[i++ % rolls.length];
    return (r - 1) / 6 + 0.0001;
  };
}

export function rollD6(rng: Rng): number {
  return 1 + Math.floor(rng() * 6);
}

export function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
