import { describe, expect, it } from 'vitest';
import {
  ATTACK_ANIMATION_MS,
  IMPACT_MS,
  KNOCKOUT_ANIMATION_MS,
  buildPlaybackTimeline,
} from '../src/battlePlayback';

describe('戰鬥動畫時間軸', () => {
  it('命中擊倒時，先播完攻擊，再播完倒下，才輪到較慢的速度組', () => {
    const timeline = buildPlaybackTimeline([
      [{ targets: [{ uid: 'target', hit: true, knocksOut: true }] }],
      [{ targets: [{ uid: 'other', hit: true }] }],
    ]);

    expect(timeline[0]).toEqual({
      startMs: 0,
      impactMs: IMPACT_MS,
      knockoutMs: ATTACK_ANIMATION_MS,
      knockoutUids: ['target'],
      nextGroupMs: ATTACK_ANIMATION_MS + KNOCKOUT_ANIMATION_MS,
    });
    expect(timeline[1].startMs).toBe(ATTACK_ANIMATION_MS + KNOCKOUT_ANIMATION_MS);
  });

  it('未命中不會觸發擊倒，且同速度攻擊共用開始時間', () => {
    const timeline = buildPlaybackTimeline([
      [
        { targets: [{ uid: 'missed', hit: false, knocksOut: true }] },
        { targets: [{ uid: 'hit', hit: true }] },
      ],
      [{ targets: [{ uid: 'later', hit: true }] }],
    ]);

    expect(timeline[0].knockoutMs).toBeNull();
    expect(timeline[0].knockoutUids).toEqual([]);
    expect(timeline[0].nextGroupMs).toBe(ATTACK_ANIMATION_MS);
    expect(timeline[1].startMs).toBe(ATTACK_ANIMATION_MS);
  });
});
