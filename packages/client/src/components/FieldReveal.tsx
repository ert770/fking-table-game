import { useEffect, useRef, useState } from 'react';
import { FIELD_MAP, getBeast, type GameState } from '@shanhai/shared';
import { CardArt } from './Card';

interface Reveal {
  key: number;
  fields: { fieldId: string; stacks: number; source: string }[];
}

const signature = (g: GameState) => g.fields.map((f) => `${f.fieldId}:${f.stacks}`).join('|');

/**
 * 大型異獸登場時，牠的山川場地以水墨暈開的方式鋪滿牌桌，
 * 約 2.6 秒後淡出，留在牌桌背景。
 */
export function FieldReveal({
  game,
  delay = 650,
  hold = false,
}: {
  game: GameState;
  delay?: number;
  /** 攻擊動畫播放中：場地登場先等，播完才展開，避免蓋住攻擊與擊倒動畫 */
  hold?: boolean;
}) {
  /** 上一次「已展開過」的場地；播放攻擊期間不更新，播完再比對 */
  const prev = useRef<string | null>(null);
  const seq = useRef(0);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    // 攻擊動畫播放中：收起正在展開的場地（攻擊優先），也先不比對場地變化
    if (hold) {
      timers.current.forEach(clearTimeout);
      timers.current = [];
      setReveal(null);
      return;
    }
    const sig = signature(game);
    if (sig === prev.current) return;
    const before = prev.current;
    prev.current = sig;
    if (game.fields.length === 0) return;
    const old = new Set((before ?? '').split('|'));
    const changed = game.fields.filter((f) => !old.has(`${f.fieldId}:${f.stacks}`));
    if (changed.length === 0) return;
    const r: Reveal = {
      key: ++seq.current,
      fields: changed.map((f) => ({ fieldId: f.fieldId, stacks: f.stacks, source: getBeast(f.sourceCardId).name })),
    };
    // 計時器不放在 effect cleanup：每次房間更新都會產生新的 game 物件，cleanup 會把還沒觸發的動畫取消掉。
    timers.current.push(setTimeout(() => setReveal(r), delay));
    timers.current.push(setTimeout(() => setReveal((cur) => (cur?.key === r.key ? null : cur)), delay + 2800));
  }, [game, delay, hold]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  if (!reveal) return null;
  return (
    <div className="field-reveal" key={reveal.key} aria-live="polite">
      {reveal.fields.map((f, i) => {
        const field = FIELD_MAP[f.fieldId];
        return (
          <div className="fr-panel" key={f.fieldId} style={{ animationDelay: `${i * 180}ms` }}>
            <div className="fr-art">
              <CardArt kind="fields" id={f.fieldId} glyph="⛰" />
            </div>
            <div className="fr-text">
              <div className="fr-source">{f.source} 登場</div>
              <div className="fr-title">
                {field.name}
                {f.stacks > 1 && <span className="fr-stack">×{f.stacks}</span>}
              </div>
              <span className="fr-tag">場地效果</span>
              <div className="fr-desc">{field.desc}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** 牌桌背景：目前的場地風景，淡淡地鋪在宣紙底下 */
export function fieldBackdrop(game: GameState): React.CSSProperties {
  const f = game.fields[0];
  if (!f) return {};
  return { ['--field-bg' as string]: `url(/cards/fields/${f.fieldId}.webp)` };
}
