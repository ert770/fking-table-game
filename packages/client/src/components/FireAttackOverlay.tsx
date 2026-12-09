import type { CSSProperties } from 'react';

export interface FireTargetAnim {
  uid: string;
  rect: DOMRect;
  hit: boolean;
  damage?: number;
  eff?: 'super' | 'weak' | 'normal';
}

export interface FireAttackAnim {
  id: number;
  moveName: string;
  fromRect: DOMRect;
  targets: FireTargetAnim[];
}

const SPARKS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  const dist = 46 + (i % 3) * 22;
  return {
    dx: Math.cos(angle) * dist,
    dy: Math.sin(angle) * dist,
    delay: (i % 4) * 25,
    size: 5 + (i % 3) * 2,
  };
});

/** 火屬性攻擊全螢幕特效層（不阻擋滑鼠操作） */
export function FireAttackOverlay({ anim }: { anim: FireAttackAnim }) {
  const fx = anim.fromRect.left + anim.fromRect.width / 2;
  const fy = anim.fromRect.top + anim.fromRect.height / 2;

  return (
    <div className="fire-overlay" aria-hidden="true">
      <div
        className="fire-move-banner"
        style={{
          left: fx,
          top: Math.max(16, anim.fromRect.top - 14),
        }}
      >
        🔥 {anim.moveName}
      </div>

      {anim.targets.map((t) => {
        const tx = t.rect.left + t.rect.width / 2;
        const ty = t.rect.top + t.rect.height / 2;
        const dx = tx - fx;
        const dy = ty - fy;
        const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

        const projStyle = {
          left: fx,
          top: fy,
          '--dx': `${dx}px`,
          '--dy': `${dy}px`,
          '--angle': `${angleDeg}deg`,
        } as CSSProperties;

        return (
          <div key={t.uid}>
            <div className={`fire-projectile ${t.hit ? '' : 'miss'}`} style={projStyle}>
              <div className="fire-tail" />
              <div className="fire-orb" />
            </div>

            {t.hit ? (
              <div className="fire-impact" style={{ left: tx, top: ty }}>
                <div className="fire-ring" />
                <div className="fire-ring second" />
                <svg className="fire-flame-svg" viewBox="0 0 120 120">
                  <path
                    className="flame-outer"
                    d="M60 10 C78 36, 98 54, 92 82 C87 102, 72 110, 60 110 C48 110, 33 102, 28 82 C22 54, 42 36, 60 10 Z"
                  />
                  <path
                    className="flame-mid"
                    d="M60 28 C73 48, 86 62, 81 84 C77 98, 68 104, 60 104 C52 104, 43 98, 39 84 C34 62, 47 48, 60 28 Z"
                  />
                  <path
                    className="flame-core"
                    d="M60 52 C68 65, 74 75, 70 89 C67 97, 63 100, 60 100 C57 100, 53 97, 50 89 C46 75, 52 65, 60 52 Z"
                  />
                </svg>
                {SPARKS.map((s, idx) => (
                  <span
                    key={idx}
                    className="fire-spark"
                    style={
                      {
                        '--sx': `${s.dx}px`,
                        '--sy': `${s.dy}px`,
                        animationDelay: `${300 + s.delay}ms`,
                        width: s.size,
                        height: s.size,
                      } as CSSProperties
                    }
                  />
                ))}
                {typeof t.damage === 'number' && (
                  <div className={`fire-dmg-float ${t.eff ?? 'normal'}`}>
                    -{t.damage}
                    {t.eff === 'super' && <span className="eff-tag">效果絕佳！</span>}
                    {t.eff === 'weak' && <span className="eff-tag">效果不佳</span>}
                  </div>
                )}
              </div>
            ) : (
              <div className="fire-impact" style={{ left: tx, top: ty }}>
                <div className="fire-miss-float">未命中</div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
