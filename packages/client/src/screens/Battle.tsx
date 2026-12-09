import { useEffect, useState } from 'react';
import {
  FIELD_MAP,
  RULES,
  aliveActive,
  computeDamage,
  describeLog,
  getBeast,
  hitThreshold,
  koCount,
  moveCost,
  type Action,
  type GameState,
  type Move,
  type PlayerState,
  type RoomView,
  type TeamId,
} from '@shanhai/shared';
import { socket } from '../socket';
import { BeastInBattle, BenchChip, ElementTag, describeEffects } from '../components/BeastCard';
import { TEAM_NAME } from './Lobby';

function useCountdown(deadline: number | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [deadline]);
  return deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
}

export default function Battle({ view, onError }: { view: RoomView; onError: (m: string) => void }) {
  const game = view.game!;
  const me = game.players.find((p) => p.id === view.you)!;
  const mySeat = view.seats.find((s) => s.id === view.you)!;
  const allies = game.players.filter((p) => p.team === me.team);
  const foes = game.players.filter((p) => p.team !== me.team);
  const secs = useCountdown(view.deadline);
  const teamName = (t: TeamId) =>
    view.mode === '1v1' ? game.players.find((p) => p.team === t)!.name : TEAM_NAME[t];

  const [pendingMove, setPendingMove] = useState<Move | null>(null);
  useEffect(() => setPendingMove(null), [game.round, view.phase]);

  const send = (action: Action) => {
    socket.emit('submitAction', action, (r) => {
      if (!r.ok && r.error) onError(r.error);
    });
    setPendingMove(null);
  };

  const myBeast = aliveActive(me);
  const canAct = view.phase === 'battle' && !!myBeast && !mySeat.ready;
  const aliveFoes = foes.filter((p) => aliveActive(p));
  const aliveAllies = allies.filter((p) => aliveActive(p));

  const chooseMove = (m: Move) => {
    if (m.target === 'enemy') {
      if (aliveFoes.length === 1) return send({ type: 'move', moveId: m.id, targetPlayerId: aliveFoes[0].id });
      return setPendingMove(m);
    }
    if (m.target === 'ally' && aliveAllies.length > 1) return setPendingMove(m);
    send({ type: 'move', moveId: m.id, targetPlayerId: m.target === 'ally' ? me.id : undefined });
  };

  const pickTarget = (p: PlayerState) => {
    if (!pendingMove) return;
    const wantEnemy = pendingMove.target === 'enemy';
    if ((p.team !== me.team) !== wantEnemy || !aliveActive(p)) return;
    send({ type: 'move', moveId: pendingMove.id, targetPlayerId: p.id });
  };

  const need = RULES.koToWin[view.mode];

  return (
    <div className="battle">
      <div className="battle-status panel">
        <div>
          <b>第 {game.round} 輪</b>
          {view.inTutorialRound && <span className="tag">新手示範回合</span>}
        </div>
        <div className="score">
          {teamName(me.team)} 擊倒 <b>{koCount(game, me.team)}</b>/{need}　·　{teamName(foes[0].team)} 擊倒{' '}
          <b>{koCount(game, foes[0].team)}</b>/{need}
        </div>
        <FieldBar game={game} />
        {secs !== null && view.phase !== 'ended' && <div className={`timer ${secs <= 15 ? 'urgent' : ''}`}>⏱ {secs}s</div>}
      </div>

      <Side
        label={view.mode === '1v1' ? `對手：${foes[0].name}` : `對手：${TEAM_NAME[foes[0].team]}`}
        players={foes}
        game={game}
        view={view}
        targeting={pendingMove?.target === 'enemy'}
        onPick={pickTarget}
      />
      <Side
        label={view.mode === '1v1' ? '你' : `我方：${TEAM_NAME[me.team]}`}
        players={allies}
        game={game}
        view={view}
        targeting={pendingMove?.target === 'ally'}
        onPick={pickTarget}
        mine
      />

      {view.phase === 'battle' && (
        <div className="panel action-panel">
          {!myBeast ? (
            <div className="muted">你的異獸都已倒下，請替隊友加油！</div>
          ) : mySeat.ready ? (
            <div className="center">
              <div className="spinner" /> 已送出行動，等待其他玩家…（
              {view.seats.filter((s) => !s.ready && game.players.some((p) => p.id === s.id && aliveActive(p))).map((s) => s.name).join('、') || '結算中'}
              ）
            </div>
          ) : pendingMove ? (
            <div className="center">
              請點選上方{pendingMove.target === 'enemy' ? '對手' : '己方'}異獸作為「{pendingMove.name}」的目標
              <button className="ghost" onClick={() => setPendingMove(null)}>
                取消
              </button>
            </div>
          ) : (
            <>
              <h3>選擇 {getBeast(myBeast.cardId).name} 的行動</h3>
              <div className="move-list">
                {getBeast(myBeast.cardId).moves.map((m) => (
                  <MoveButton key={m.id} game={game} me={me} foes={aliveFoes} move={m} onClick={() => chooseMove(m)} disabled={!canAct} />
                ))}
              </div>
              <h3>或換上備戰異獸（消耗本輪行動，依新異獸的速度排序）</h3>
              <div className="bench-list">
                {me.beasts.map((b, i) =>
                  i === me.activeIdx ? null : (
                    <BenchChip key={b.uid} beast={b} onClick={() => send({ type: 'switch', toIdx: i })} disabled={!canAct} />
                  ),
                )}
              </div>
            </>
          )}
        </div>
      )}

      {view.phase === 'replace' && (
        <div className="panel action-panel">
          {game.pendingReplacements.includes(me.id) && !mySeat.ready ? (
            <>
              <h3>你的異獸倒下了！選擇替補上場的異獸</h3>
              <div className="bench-list">
                {me.beasts.map((b, i) =>
                  b.fainted ? null : (
                    <BenchChip
                      key={b.uid}
                      beast={b}
                      onClick={() =>
                        socket.emit('submitReplacement', i, (r) => {
                          if (!r.ok && r.error) onError(r.error);
                        })
                      }
                    />
                  ),
                )}
              </div>
            </>
          ) : (
            <div className="center">
              <div className="spinner" /> 等待其他玩家選擇替補…
            </div>
          )}
        </div>
      )}

      {view.phase === 'ended' && (
        <div className="panel center ended">
          <h2>
            {game.winner === 'draw'
              ? '平手！'
              : game.winner === me.team
                ? `🏆 ${view.mode === '1v1' ? '你' : '我方'}獲勝！`
                : `${teamName(game.winner as TeamId)} 獲勝`}
          </h2>
          {view.endReason && <div className="muted">{view.endReason}</div>}
          {view.seats.find((s) => s.id === view.you)?.isHost ? (
            <button className="primary" onClick={() => socket.emit('rematch')}>
              回到房間再來一局
            </button>
          ) : (
            <div className="muted">等待房主重開…</div>
          )}
        </div>
      )}

      <BattleLog view={view} teamName={teamName} />
    </div>
  );
}

function FieldBar({ game }: { game: GameState }) {
  if (game.fields.length === 0) return <div className="fields muted">場地：無</div>;
  return (
    <div className="fields">
      {game.fields.map((f) => (
        <span key={f.fieldId} className="field-chip" title={FIELD_MAP[f.fieldId].desc}>
          ⛰ {FIELD_MAP[f.fieldId].name}
          {f.stacks > 1 && ` ×${f.stacks}`}：{FIELD_MAP[f.fieldId].desc}
        </span>
      ))}
    </div>
  );
}

function Side({
  label,
  players,
  game,
  view,
  targeting,
  onPick,
  mine,
}: {
  label: string;
  players: PlayerState[];
  game: GameState;
  view: RoomView;
  targeting: boolean;
  onPick: (p: PlayerState) => void;
  mine?: boolean;
}) {
  return (
    <div className={`side ${mine ? 'mine' : 'foe'}`}>
      <div className="side-label">{label}</div>
      <div className="side-row">
        {players.map((p) => {
          const b = p.activeIdx !== null ? p.beasts[p.activeIdx] : null;
          const seat = view.seats.find((s) => s.id === p.id);
          return (
            <div key={p.id} className="side-player">
              <div className="player-name">
                {p.name}
                {p.id === view.you && '（你）'}
                {seat && !seat.connected && <span className="muted">（離線）</span>}
                {seat?.ready && view.phase !== 'ended' && <span className="ready-dot">✔ 已選</span>}
              </div>
              {b ? (
                <BeastInBattle
                  state={game}
                  beast={b}
                  active
                  highlight={targeting && !b.fainted}
                  onClick={targeting && !b.fainted ? () => onPick(p) : undefined}
                />
              ) : (
                <div className="muted empty-slot">沒有可出戰的異獸</div>
              )}
              <div className="bench-mini">
                {p.beasts.map((x, i) =>
                  i === p.activeIdx ? null : (
                    <span key={x.uid} className={`mini ${x.fainted ? 'dead' : ''}`}>
                      {getBeast(x.cardId).name} {x.fainted ? '✕' : `${x.hp}/${x.maxHp}`}
                    </span>
                  ),
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MoveButton({
  game,
  me,
  foes,
  move,
  onClick,
  disabled,
}: {
  game: GameState;
  me: PlayerState;
  foes: PlayerState[];
  move: Move;
  onClick: () => void;
  disabled: boolean;
}) {
  const b = aliveActive(me)!;
  const cost = moveCost(b, move);
  const need = hitThreshold(game, b, move);
  const pct = Math.round(((7 - need) / 6) * 100);
  const affordable = b.resource >= cost;
  const preview =
    move.power > 0
      ? foes
          .map((f) => {
            const t = aliveActive(f)!;
            const d = computeDamage(game, b, t, move);
            const tag = d.eff === 'super' ? '↑' : d.eff === 'weak' ? '↓' : '';
            return `${getBeast(t.cardId).name} ${d.amount}${tag}`;
          })
          .join('、')
      : null;
  const targetText = { enemy: '單一對手', allEnemies: '對方全體', self: '自己', ally: '己方一隻' }[move.target];
  return (
    <button className="move-btn" disabled={disabled || !affordable} onClick={onClick}>
      <div className="move-top">
        <ElementTag el={move.element} /> <b>{move.name}</b>
        <span className="cost">{cost > 0 ? `費 ${cost}` : '免費'}</span>
      </div>
      <div className="move-meta">
        {move.power > 0 ? `威力 ${move.power}` : '輔助'} · 命中 {need}+（{pct}%）· {targetText}
      </div>
      {move.effects && <div className="move-eff">{describeEffects(move.effects)}</div>}
      {preview && <div className="move-preview">預估傷害：{preview}</div>}
      {!affordable && <div className="move-warn">資源不足</div>}
    </button>
  );
}

function BattleLog({ view, teamName }: { view: RoomView; teamName: (t: TeamId) => string }) {
  return (
    <div className="panel log">
      <h3>戰鬥紀錄</h3>
      <div className="log-lines" key={view.game?.round + view.phase}>
        {view.lastLog.length === 0 && <div className="muted">尚無紀錄</div>}
        {view.lastLog.map((e, i) => (
          <div key={i} className={`log-line log-${e.t}`} style={{ animationDelay: `${Math.min(i, 40) * 120}ms` }}>
            {describeLog(e, teamName)}
          </div>
        ))}
      </div>
    </div>
  );
}
