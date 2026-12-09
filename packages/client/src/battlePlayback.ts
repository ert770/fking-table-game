export const IMPACT_MS = 320;
/** 攻擊與未命中特效最長約 1.1 秒。 */
export const ATTACK_ANIMATION_MS = 1100;
/** 下沉與倒下印章動畫最長約 1 秒。 */
export const KNOCKOUT_ANIMATION_MS = 1000;

export interface PlaybackTarget {
  uid: string;
  hit: boolean;
  knocksOut?: boolean;
}

export interface PlaybackAttack {
  targets: PlaybackTarget[];
}

export interface PlaybackGroupTiming {
  startMs: number;
  impactMs: number;
  knockoutMs: number | null;
  knockoutUids: string[];
  nextGroupMs: number;
}

/** 同速度組同時播放；擊倒動畫完成後才開始下一速度組。 */
export function buildPlaybackTimeline(groups: PlaybackAttack[][]): PlaybackGroupTiming[] {
  let cursor = 0;

  return groups.map((group) => {
    const knockoutUids = Array.from(
      new Set(
        group.flatMap((attack) =>
          attack.targets.filter((target) => target.hit && target.knocksOut).map((target) => target.uid),
        ),
      ),
    );
    const startMs = cursor;
    const knockoutMs = knockoutUids.length > 0 ? startMs + ATTACK_ANIMATION_MS : null;
    cursor = startMs + ATTACK_ANIMATION_MS + (knockoutUids.length > 0 ? KNOCKOUT_ANIMATION_MS : 0);

    return {
      startMs,
      impactMs: startMs + IMPACT_MS,
      knockoutMs,
      knockoutUids,
      nextGroupMs: cursor,
    };
  });
}
