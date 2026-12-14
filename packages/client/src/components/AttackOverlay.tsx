import type { CSSProperties } from 'react';
import type { Element } from '@shanhai/shared';
import './attack-overlay.css';

export interface AttackTargetAnim {
  uid: string;
  rect: DOMRect;
  hit: boolean;
  dodged?: boolean;
  damage?: number;
  eff?: 'super' | 'weak' | 'normal';
}

export interface AttackAnim {
  id: number;
  element: Element;
  moveName: string;
  fromRect: DOMRect;
  targets: AttackTargetAnim[];
}

const ICON: Record<Element, string> = { fire: '🔥', water: '💧', wind: '🌀', thunder: '⚡' };

/** 圍繞衝擊點向外飛散的粒子（火星、水珠） */
const BURST = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  const dist = 46 + (i % 3) * 22;
  return { dx: Math.cos(angle) * dist, dy: Math.sin(angle) * dist, delay: (i % 4) * 25, size: 5 + (i % 3) * 2 };
});

/** 雷擊的閃電路徑：從畫面頂端鋸齒狀劈到目標（以 id 當種子，每次形狀不同但穩定） */
function boltPath(tx: number, ty: number, seed: number): string {
  let s = seed % 2147483647 || 1;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const steps = 9;
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const y = (ty * i) / steps;
    const jitter = i === 0 || i === steps ? 0 : (rand() - 0.5) * 70;
    pts.push(`${(tx + jitter).toFixed(1)},${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

/** 屬性攻擊特效層（全螢幕、不阻擋滑鼠）。約 1 秒。 */
export function AttackOverlay({ anim }: { anim: AttackAnim }) {
  const el = anim.element;
  const fx = anim.fromRect.left + anim.fromRect.width / 2;
  const fy = anim.fromRect.top + anim.fromRect.height / 2;

  return (
    <div className={`atk-overlay atk-${el}`} aria-hidden="true">
      {el === 'thunder' && <div className="thunder-flash" />}
      <div className="atk-banner" style={{ left: fx, top: Math.max(16, anim.fromRect.top - 14) }}>
        {ICON[el]} {anim.moveName}
      </div>

      {anim.targets.map((t) => {
        const tx = t.rect.left + t.rect.width / 2;
        const ty = t.rect.top + t.rect.height / 2;
        const dx = tx - fx;
        const dy = ty - fy;
        const projStyle = {
          left: fx,
          top: fy,
          '--dx': `${dx}px`,
          '--dy': `${dy}px`,
          '--angle': `${(Math.atan2(dy, dx) * 180) / Math.PI}deg`,
        } as CSSProperties;

        return (
          <div key={t.uid}>
            {/* 投射物：火球、水彈、風刃；雷屬性改為從天而降的閃電 */}
            {el === 'thunder' ? (
              <svg className={`thunder-bolt ${t.hit ? '' : 'miss'}`} width="100%" height="100%">
                <polyline className="bolt-glow" points={boltPath(t.hit ? tx : tx + 70, ty, anim.id + tx)} />
                <polyline className="bolt-core" points={boltPath(t.hit ? tx : tx + 70, ty, anim.id + tx)} />
              </svg>
            ) : (
              <div className={`atk-projectile ${t.hit ? '' : 'miss'}`} style={projStyle}>
                {el === 'fire' && (
                  <>
                    <div className="fire-tail" />
                    <div className="fire-orb" />
                  </>
                )}
                {el === 'water' && (
                  <>
                    <div className="water-trail" />
                    <div className="water-orb" />
                  </>
                )}
                {el === 'wind' && (
                  <>
                    <div className="wind-blade" />
                    <div className="wind-blade b2" />
                    <div className="wind-blade b3" />
                  </>
                )}
              </div>
            )}

            <div className="atk-impact" style={{ left: tx, top: ty }}>
              {t.hit ? (
                <>
                  <ImpactFx element={el} />
                  {typeof t.damage === 'number' && (
                    <div className={`atk-dmg-float ${t.eff ?? 'normal'}`}>
                      -{t.damage}
                      {t.eff === 'super' && <span className="eff-tag">效果絕佳！</span>}
                      {t.eff === 'weak' && <span className="eff-tag">效果不佳</span>}
                    </div>
                  )}
                </>
              ) : (
                <>
                  {/* 未命中：殘影掠過＋印章式提示 */}
                  <div className="atk-miss-swish" style={{ '--angle': projStyle['--angle' as keyof CSSProperties] } as CSSProperties} />
                  <div className="atk-miss-float">
                    <span className="miss-seal">{t.dodged ? '閃避' : '未命中'}</span>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ImpactFx({ element }: { element: Element }) {
  if (element === 'fire') {
    return (
      <>
        <div className="atk-ring" />
        <div className="atk-ring second" />
        <svg className="fire-flame-svg" viewBox="0 0 120 120">
          <path className="flame-outer" d="M60 10 C78 36, 98 54, 92 82 C87 102, 72 110, 60 110 C48 110, 33 102, 28 82 C22 54, 42 36, 60 10 Z" />
          <path className="flame-mid" d="M60 28 C73 48, 86 62, 81 84 C77 98, 68 104, 60 104 C52 104, 43 98, 39 84 C34 62, 47 48, 60 28 Z" />
          <path className="flame-core" d="M60 52 C68 65, 74 75, 70 89 C67 97, 63 100, 60 100 C57 100, 53 97, 50 89 C46 75, 52 65, 60 52 Z" />
        </svg>
        <Burst className="fire-spark" />
      </>
    );
  }
  if (element === 'water') {
    return (
      <>
        <div className="atk-ring" />
        <div className="atk-ring second" />
        <svg className="water-wave-svg" viewBox="0 0 140 90">
          <path className="wave-back" d="M0 90 C20 50, 40 30, 62 40 C80 48, 74 20, 96 18 C118 16, 132 40, 140 60 L140 90 Z" />
          <path className="wave-front" d="M0 90 C18 66, 34 52, 54 58 C72 63, 70 40, 90 38 C110 36, 124 58, 140 74 L140 90 Z" />
          <path className="wave-foam" d="M54 58 C72 63, 70 40, 90 38 C104 37, 114 46, 122 56" />
        </svg>
        <Burst className="water-drop" />
      </>
    );
  }
  if (element === 'wind') {
    return (
      <>
        <div className="wind-vortex" />
        <div className="wind-vortex v2" />
        <div className="wind-vortex v3" />
        <div className="wind-slash" />
        <div className="wind-slash s2" />
        <Burst className="wind-leaf" />
      </>
    );
  }
  return (
    <>
      <div className="atk-ring" />
      <div className="atk-ring second" />
      <svg className="thunder-sparks" viewBox="-60 -60 120 120">
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2;
          const c = Math.cos(a);
          const s = Math.sin(a);
          return (
            <polyline
              key={i}
              points={`${(c * 12).toFixed(1)},${(s * 12).toFixed(1)} ${(c * 26 - s * 6).toFixed(1)},${(s * 26 + c * 6).toFixed(1)} ${(c * 36 + s * 5).toFixed(1)},${(s * 36 - c * 5).toFixed(1)} ${(c * 52).toFixed(1)},${(s * 52).toFixed(1)}`}
            />
          );
        })}
      </svg>
    </>
  );
}

function Burst({ className }: { className: string }) {
  return (
    <>
      {BURST.map((s, idx) => (
        <span
          key={idx}
          className={className}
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
    </>
  );
}
