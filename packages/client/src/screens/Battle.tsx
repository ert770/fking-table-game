import { useEffect, useRef, useState } from 'react';
import {
  FIELD_MAP,
  RULES,
  aliveActive,
  computeDamage,
  getBeast,
  getMove,
  hitThreshold,
  koCount,
  moveCost,
  type Action,
  type BeastInstance,
  type Element,
  type GameState,
  type LogEntry,
  type Move,
  type PlayerState,
  type RoomView,
  type TeamId,
} from '@shanhai/shared';
import { socket } from '../socket';
import { BeastCard, CardDetail, ElementSeal, TARGET_TEXT, describeEffects } from '../components/Card';
import { AttackOverlay, type AttackAnim, type AttackTargetAnim } from '../components/AttackOverlay';
import { useHpFloats, type Float } from '../hooks/useHpFloats';
import { FieldReveal, fieldBackdrop } from '../components/FieldReveal';
import { TEAM_NAME } from './Lobby';

interface ParsedAttack {
  element: Element;
  moveName: string;
  actorUid: string;
  targets: { uid: string; hit: boolean; damage?: number; eff?: 'super' | 'weak' | 'normal' }[];
}

/** 紀錄屬於第幾輪（紀錄第一筆是 { t: 'round' }） */
function logRound(log: LogEntry[] | undefined): number | null {
  const head = log?.find((e) => e.t === 'round');
  return head && head.t === 'round' ? head.round : null;
}

/** 是不是攻擊招式（有威力）。舊紀錄沒有 moveId 時一律視為攻擊 */
function isAttackMove(moveId: string | undefined): boolean {
  if (!moveId) return true;
  try {
    return getMove(moveId).power > 0;
  } catch {
    return false;
  }
}

/** 從戰鬥紀錄中擷取各屬性的攻擊事件（輔助、治療招式不播攻擊動畫） */
function extractAttacks(log: LogEntry[]): ParsedAttack[] {
  const result: ParsedAttack[] = [];
  const usedDamageIdx = new Set<number>();

  for (let i = 0; i < log.length; i++) {
    const entry = log[i];
    if (entry.t !== 'use' || !entry.element || !entry.actorUid || !entry.targetUids?.length) continue;
    if (!isAttackMove(entry.moveId)) continue;
    const element = entry.element;
    const next = log[i + 1];
    const hit = next?.t === 'roll' ? next.hit : true;

    const targets = entry.targetUids.map((uid) => {
      if (!hit) return { uid, hit: false };
      for (let j = i + 1; j < log.length; j++) {
        const d = log[j];
        if (d.t === 'speedGroup' || d.t === 'round') break;
        if (d.t === 'damage' && !usedDamageIdx.has(j) && d.targetUid === uid && d.element === element) {
          usedDamageIdx.add(j);
          return { uid, hit: true, damage: d.amount, eff: d.eff };
        }
      }
      return { uid, hit: true };
    });

    result.push({
      element,
      moveName: entry.move,
      actorUid: entry.actorUid,
      targets,
    });
  }
  return result;
}

function useCountdown(deadline: number | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [deadline]);
  // 用戶端與伺服器時鐘可能有誤差，顯示值不超過時限
  return deadline ? Math.min(RULES.actionTimeoutSec, Math.max(0, Math.ceil((deadline - now) / 1000))) : null;
}

type Confirm = { kind: 'switch' | 'replace'; idx: number };

export default function Battle({ view, onError }: { view: RoomView; onError: (m: string) => void }) {
  const game = view.game!;
  const me = game.players.find((p) => p.id === view.you)!;
  const mySeat = view.seats.find((s) => s.id === view.you)!;
  const allies = game.players.filter((p) => p.team === me.team);
  const foes = game.players.filter((p) => p.team !== me.team);
  const secs = useCountdown(view.deadline);
  const floats = useHpFloats(game);
  const need = RULES.koToWin[view.mode];

  const [pendingMove, setPendingMove] = useState<Move | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [detail, setDetail] = useState<BeastInstance | null>(null);
  const [atkAnim, setAtkAnim] = useState<AttackAnim | null>(null);
  const [casting, setCasting] = useState<{ uid: string; element: Element } | null>(null);
  const [hitUids, setHitUids] = useState<Set<string>>(new Set());
  // 已播放過動畫的回合。伺服器每次更新房間都會附上同一份 lastLog，
  // 所以只在「新的一輪」出現時播放一次；進入畫面時已存在的紀錄（重新整理、新開局）不播放。
  const playedRoundRef = useRef<number | null>(logRound(view.lastLog));
  const animTimersRef = useRef<number[]>([]);

  const clearAnimTimers = () => {
    for (const t of animTimersRef.current) window.clearTimeout(t);
    animTimersRef.current = [];
  };

  const playAttackSequence = (attacks: ParsedAttack[]) => {
    clearAnimTimers();
    if (attacks.length === 0) return;

    const STEP_MS = 1000;
    const ACTIVE_MS = 1000;

    attacks.forEach((atk, idx) => {
      const startTimer = window.setTimeout(() => {
        const fromEl = document.querySelector(`[data-beast-uid="${atk.actorUid}"]`);
        if (!fromEl) return;
        const fromRect = fromEl.getBoundingClientRect();
        const targets: AttackTargetAnim[] = [];
        for (const t of atk.targets) {
          const el = document.querySelector(`[data-beast-uid="${t.uid}"]`);
          if (el) targets.push({ ...t, rect: el.getBoundingClientRect() });
        }
        if (targets.length === 0) return;

        setCasting({ uid: atk.actorUid, element: atk.element });
        setHitUids(new Set(targets.filter((t) => t.hit).map((t) => t.uid)));
        setAtkAnim({ id: Date.now() + idx, element: atk.element, moveName: atk.moveName, fromRect, targets });

        const endTimer = window.setTimeout(() => {
          setAtkAnim(null);
          setCasting(null);
          setHitUids(new Set());
        }, ACTIVE_MS);
        animTimersRef.current.push(endTimer);
      }, idx * STEP_MS);
      animTimersRef.current.push(startTimer);
    });
  };

  useEffect(() => {
    const log = view.lastLog ?? [];
    const round = logRound(log);
    if (round === null || (playedRoundRef.current !== null && round <= playedRoundRef.current)) return;
    playedRoundRef.current = round;
    const attacks = extractAttacks(log);
    if (attacks.length > 0) {
      const raf = window.requestAnimationFrame(() => playAttackSequence(attacks));
      return () => window.cancelAnimationFrame(raf);
    }
  }, [view.lastLog]);

  useEffect(() => clearAnimTimers, []);
  // 每輪結算後播放一次「交鋒」動畫
  const [clash, setClash] = useState(false);
  const [lastRound, setLastRound] = useState(game.round);
  useEffect(() => {
    if (game.round === lastRound) return;
    setLastRound(game.round);
    setClash(true);
    const t = setTimeout(() => setClash(false), 650);
    return () => clearTimeout(t);
  }, [game.round, lastRound]);
  useEffect(() => {
    setPendingMove(null);
    setConfirm(null);
  }, [game.round, view.phase]);

  const myBeast = aliveActive(me);
  const canAct = view.phase === 'battle' && !!myBeast && !mySeat.ready;
  const mustReplace = view.phase === 'replace' && game.pendingReplacements.includes(me.id) && !mySeat.ready;
  const aliveFoes = foes.filter((p) => aliveActive(p));
  const aliveAllies = allies.filter((p) => aliveActive(p));

  const send = (action: Action) => {
    socket.emit('submitAction', action, (r) => {
      if (!r.ok && r.error) onError(r.error);
    });
    setPendingMove(null);
    setConfirm(null);
  };

  const chooseMove = (m: Move) => {
    if (m.target === 'enemy') {
      if (aliveFoes.length === 1) return send({ type: 'move', moveId: m.id, targetPlayerId: aliveFoes[0].id });
      return setPendingMove(m);
    }
    if (m.target === 'ally' && aliveAllies.length > 1) return setPendingMove(m);
    send({ type: 'move', moveId: m.id, targetPlayerId: m.target === 'ally' ? me.id : undefined });
  };

  /** 點擊場上的出戰異獸 */
  const tapActive = (p: PlayerState, b: BeastInstance) => {
    if (pendingMove && !b.fainted) {
      const wantEnemy = pendingMove.target === 'enemy';
      if ((p.team !== me.team) === wantEnemy) return send({ type: 'move', moveId: pendingMove.id, targetPlayerId: p.id });
      return;
    }
    setDetail(b);
  };

  /** 點擊備戰異獸 */
  const tapBench = (p: PlayerState, idx: number) => {
    const b = p.beasts[idx];
    if (p.id === me.id && !b.fainted) {
      if (mustReplace) return setConfirm({ kind: 'replace', idx });
      if (canAct && !pendingMove) return setConfirm({ kind: 'switch', idx });
    }
    setDetail(b);
  };

  const targeting = (p: PlayerState) =>
    !!pendingMove && (pendingMove.target === 'enemy' ? p.team !== me.team : p.team === me.team);

  const teamLabel = (t: TeamId) => (view.mode === '1v1' ? game.players.find((p) => p.team === t)!.name : TEAM_NAME[t]);

  return (
    <div className="battle" style={fieldBackdrop(game)}>
      <FieldReveal game={game} delay={clash ? 650 : 250} />
      {atkAnim && <AttackOverlay key={atkAnim.id} anim={atkAnim} />}
      <div className="hud">
        <KoMeter label={teamLabel(foes[0].team)} count={koCount(game, foes[0].team)} need={need} foe />
        <div className="round-badge" key={game.round}>
          <span>第 {game.round} 輪</span>
          {secs !== null && view.phase !== 'ended' && <b className={secs <= 15 ? 'urgent' : ''}>{secs}</b>}
          {(import.meta as { env?: { DEV?: boolean } }).env?.DEV && myBeast && aliveFoes.length > 0 && (
            <button
              className="btn small"
              onClick={() => {
                const foeBeast = aliveActive(aliveFoes[0])!;
                const demo: [Element, string, 'super' | 'weak' | 'normal'][] = [
                  ['fire', '焚天烈焰', 'super'],
                  ['water', '洪水', 'normal'],
                  ['wind', '長風', 'weak'],
                  ['thunder', '霹靂', 'super'],
                ];
                playAttackSequence(
                  demo.map(([element, moveName, eff], i) => ({
                    element,
                    moveName,
                    actorUid: myBeast.uid,
                    targets: [{ uid: foeBeast.uid, hit: true, damage: 6 + i * 3, eff }],
                  })),
                );
              }}
            >
              ✨ 預覽攻擊動畫
            </button>
          )}
        </div>
        <KoMeter label={teamLabel(me.team)} count={koCount(game, me.team)} need={need} />
      </div>

      <Side
        players={foes}
        view={view}
        game={game}
        floats={floats}
        targeting={targeting}
        casting={casting}
        hitUids={hitUids}
        onActive={tapActive}
        onBench={tapBench}
        clash={clash}
        foe
      />

      <FieldStrip game={game} />

      <Side
        players={allies}
        view={view}
        game={game}
        floats={floats}
        targeting={targeting}
        casting={casting}
        hitUids={hitUids}
        onActive={tapActive}
        onBench={tapBench}
        clash={clash}
        benchHint={canAct ? '點備戰異獸可換位' : mustReplace ? '點一隻備戰異獸替補上場' : undefined}
      />

      <div className="sheet">
        {view.phase === 'ended' ? null : mustReplace ? (
          <div className="sheet-msg strong">你的異獸倒下了！點上方備戰異獸派出替補</div>
        ) : view.phase === 'replace' ? (
          <Waiting text="等待對手派出替補" />
        ) : !myBeast ? (
          <div className="sheet-msg">你的異獸都已倒下，替隊友加油！</div>
        ) : mySeat.ready ? (
          <Waiting
            text="已出招，等待其他玩家"
            names={view.seats
              .filter((s) => !s.ready && game.players.some((p) => p.id === s.id && aliveActive(p)))
              .map((s) => s.name)}
          />
        ) : pendingMove ? (
          <div className="sheet-msg">
            點選{pendingMove.target === 'enemy' ? '對手' : '己方'}異獸作為「{pendingMove.name}」的目標
            <button className="btn small" onClick={() => setPendingMove(null)}>
              取消
            </button>
          </div>
        ) : (
          <div className="move-grid" key={game.round}>
            {getBeast(myBeast.cardId).moves.map((m) => (
              <MoveButton key={m.id} game={game} me={me} foes={aliveFoes} move={m} onClick={() => chooseMove(m)} />
            ))}
          </div>
        )}
      </div>

      {confirm && (
        <div className="overlay" onClick={() => setConfirm(null)}>
          <div className="confirm" onClick={(e) => e.stopPropagation()}>
            <BeastCard cardId={me.beasts[confirm.idx].cardId} inst={me.beasts[confirm.idx]} game={game} size="md" />
            <p>
              {confirm.kind === 'switch'
                ? `換上 ${getBeast(me.beasts[confirm.idx].cardId).name}？這會用掉本輪行動，牠下一輪才能出招。`
                : `派出 ${getBeast(me.beasts[confirm.idx].cardId).name} 替補上場？`}
            </p>
            <div className="row">
              <button className="btn" onClick={() => setConfirm(null)}>
                取消
              </button>
              <button
                className="btn primary grow"
                onClick={() => {
                  if (confirm.kind === 'switch') send({ type: 'switch', toIdx: confirm.idx });
                  else
                    socket.emit('submitReplacement', confirm.idx, (r) => {
                      if (!r.ok && r.error) onError(r.error);
                      setConfirm(null);
                    });
                }}
              >
                {confirm.kind === 'switch' ? '換位' : '派出'}
              </button>
            </div>
          </div>
        </div>
      )}

      {view.phase === 'ended' && (
        <div className="overlay">
          <div className={`result ${game.winner === me.team ? 'win' : game.winner === 'draw' ? 'draw' : 'lose'}`}>
            <div className="result-seal">{game.winner === 'draw' ? '和' : game.winner === me.team ? '勝' : '敗'}</div>
            <h2>{game.winner === 'draw' ? '平手' : game.winner === me.team ? '勝利！' : '落敗'}</h2>
            {view.endReason && <p className="muted">{view.endReason}</p>}
            {mySeat.isHost ? (
              <button className="btn primary wide big" onClick={() => socket.emit('rematch')}>
                再來一局
              </button>
            ) : (
              <p className="muted">等待房主開始下一局…</p>
            )}
          </div>
        </div>
      )}

      {detail && <CardDetail cardId={detail.cardId} inst={detail} game={game} onClose={() => setDetail(null)} />}
    </div>
  );
}

function KoMeter({ label, count, need, foe }: { label: string; count: number; need: number; foe?: boolean }) {
  return (
    <div className={`ko-meter ${foe ? 'foe' : 'mine'}`}>
      <span className="ko-label">{label}</span>
      <span className="ko-pips">
        {Array.from({ length: need }, (_, i) => (
          <i key={i} className={i < count ? 'on' : ''} />
        ))}
      </span>
    </div>
  );
}

function Waiting({ text, names }: { text: string; names?: string[] }) {
  return (
    <div className="sheet-msg">
      <span className="spinner small" /> {text}
      {names && names.length > 0 && <span className="muted small">（{names.join('、')}）</span>}
    </div>
  );
}

function FieldStrip({ game }: { game: GameState }) {
  return (
    <div className="field-strip">
      {game.fields.length === 0 ? (
        <span className="muted small">無場地效果</span>
      ) : (
        game.fields.map((f) => (
          <span key={f.fieldId + f.stacks} className="field-tag">
            <b>
              ⛰ {FIELD_MAP[f.fieldId].name}
              {f.stacks > 1 && ` ×${f.stacks}`}
            </b>
            <span>{FIELD_MAP[f.fieldId].desc}</span>
          </span>
        ))
      )}
    </div>
  );
}

function Side({
  players,
  view,
  game,
  floats,
  targeting,
  casting,
  hitUids,
  onActive,
  onBench,
  foe,
  clash,
  benchHint,
}: {
  players: PlayerState[];
  view: RoomView;
  game: GameState;
  floats: Record<string, Float[]>;
  targeting: (p: PlayerState) => boolean;
  casting: { uid: string; element: Element } | null;
  hitUids: Set<string>;
  onActive: (p: PlayerState, b: BeastInstance) => void;
  onBench: (p: PlayerState, idx: number) => void;
  foe?: boolean;
  clash?: boolean;
  benchHint?: string;
}) {
  const duo = players.length > 1;
  return (
    <div className={`side ${foe ? 'foe' : 'mine'} ${duo ? 'duo' : ''}`}>
      <div className="slots">
        {players.map((p) => {
          const b = p.activeIdx !== null ? p.beasts[p.activeIdx] : null;
          const seat = view.seats.find((s) => s.id === p.id);
          const bench = (
            <div className="bench">
              {p.beasts.map((x, i) =>
                i === p.activeIdx ? null : (
                  <BeastCard
                    key={x.uid}
                    cardId={x.cardId}
                    inst={x}
                    game={game}
                    size="sm"
                    floats={floats[x.uid]}
                    onClick={() => onBench(p, i)}
                  />
                ),
              )}
            </div>
          );
          return (
            <div key={p.id} className="slot">
              {foe && bench}
              <div className="player-tag">
                {p.name}
                {p.id === view.you && '（你）'}
                {seat && !seat.connected && <span className="offline-dot">離線</span>}
                {seat?.ready && view.phase !== 'ended' && <span className="ready-dot">✓</span>}
              </div>
              {b ? (
                // 外層：登場翻牌（換人時重新掛載）；中層：交鋒衝撞；卡片本身：受擊震動
                <div className="enter" key={b.uid}>
                  <div className={clash && !b.fainted ? (foe ? 'lunge-down' : 'lunge-up') : undefined}>
                    <BeastCard
                      cardId={b.cardId}
                      inst={b}
                      game={game}
                      size={duo ? 'md' : 'lg'}
                      targetable={targeting(p) && !b.fainted}
                      floats={floats[b.uid]}
                      anim={
                        b.uid === casting?.uid
                          ? `anim-cast anim-${casting.element}`
                          : casting && hitUids.has(b.uid)
                            ? `anim-hit anim-${casting.element}`
                            : undefined
                      }
                      onClick={() => onActive(p, b)}
                    />
                  </div>
                </div>
              ) : (
                <div className="empty-active">全滅</div>
              )}
              {!foe && bench}
            </div>
          );
        })}
      </div>
      {benchHint && <div className="bench-hint">{benchHint}</div>}
    </div>
  );
}

function MoveButton({
  game,
  me,
  foes,
  move,
  onClick,
}: {
  game: GameState;
  me: PlayerState;
  foes: PlayerState[];
  move: Move;
  onClick: () => void;
}) {
  const b = aliveActive(me)!;
  const cost = moveCost(b, move);
  const need = hitThreshold(game, b, move);
  const pct = Math.round(((7 - need) / 6) * 100);
  const affordable = b.resource >= cost;
  const preview =
    move.power > 0
      ? foes.map((f) => {
          const t = aliveActive(f)!;
          const d = computeDamage(game, b, t, move);
          return { name: getBeast(t.cardId).name, amount: d.amount, eff: d.eff };
        })
      : [];
  return (
    <button className={`move el-${move.element}`} disabled={!affordable} onClick={onClick}>
      <div className="move-cost">
        {Array.from({ length: cost }, (_, i) => (
          <i key={i} />
        ))}
        {cost === 0 && <small>免費</small>}
      </div>
      <div className="move-main">
        <ElementSeal el={move.element} size="sm" />
        <span className="move-name">{move.name}</span>
        <span className="move-power">{move.power > 0 ? move.power : ''}</span>
      </div>
      <div className="move-sub">
        命中 {pct}% · {TARGET_TEXT[move.target]}
      </div>
      {preview.length > 0 && (
        <div className="move-preview">
          {preview.map((p) => (
            <span key={p.name} className={`eff-${p.eff}`}>
              {foes.length > 1 ? `${p.name} ` : '預估 '}
              {p.amount}
              {p.eff === 'super' ? ' 剋!' : p.eff === 'weak' ? ' 被剋' : ''}
            </span>
          ))}
        </div>
      )}
      {move.effects && <div className="move-eff">{describeEffects(move.effects)}</div>}
      {!affordable && <div className="move-lock">資源不足</div>}
    </button>
  );
}
