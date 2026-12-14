import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  FIELD_MAP,
  RULES,
  STATUS_DESC,
  STATUS_NAME,
  aliveActive,
  canAssist,
  getBeast,
  getItem,
  getMove,
  hitOdds,
  hitThreshold,
  koCount,
  moveCost,
  movePower,
  prepareAssist,
  speedDodgePct,
  statOf,
  type Action,
  type BeastInstance,
  type Element,
  type GameState,
  type LogEntry,
  type Move,
  type PlayerState,
  type RoomView,
  type StatusId,
  type StatusInstance,
  type TeamId,
} from '@shanhai/shared';
import { socket } from '../socket';
import { BeastCard, CardArt, CardDetail, ElementSeal, HiddenBeastCard, ItemCard, TARGET_TEXT, describeAssist, moveText } from '../components/Card';
import { AttackOverlay, type AttackAnim, type AttackTargetAnim } from '../components/AttackOverlay';
import { useHpFloats, type Float } from '../hooks/useHpFloats';
import { FieldReveal, fieldBackdrop } from '../components/FieldReveal';
import { buildPlaybackTimeline } from '../battlePlayback';
import { battleEffectNote, describeFieldEffect, fieldsForBeast, previewMove } from '../battleEffects';
import { TEAM_NAME } from './Lobby';

interface ParsedTarget {
  uid: string;
  hit: boolean;
  dodged?: boolean;
  damage?: number;
  eff?: 'super' | 'weak' | 'normal';
  /** 這一擊之後的體力（用來逐步更新畫面） */
  hpLeft?: number;
}

interface ParsedAttack {
  element: Element;
  moveName: string;
  actorUid: string;
  /** 這次出手所在的速度組 */
  spd: number;
  targets: ParsedTarget[];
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

/** 從戰鬥紀錄中擷取各屬性的攻擊事件（輔助、治療招式不播攻擊動畫），依結算順序排列 */
function extractAttacks(log: LogEntry[]): ParsedAttack[] {
  const result: ParsedAttack[] = [];
  const usedDamageIdx = new Set<number>();
  let spd = 0;

  for (let i = 0; i < log.length; i++) {
    const entry = log[i];
    if (entry.t === 'speedGroup') spd = entry.spd;
    if (entry.t !== 'use' || !entry.element || !entry.actorUid || !entry.targetUids?.length) continue;
    if (!isAttackMove(entry.moveId)) continue;
    const element = entry.element;
    const targets = entry.targetUids.map((uid, index): ParsedTarget => {
      const roll = log[i + 1 + index];
      if (roll?.t === 'roll' && roll.targetUid === uid && !roll.hit) {
        return { uid, hit: false, dodged: roll.dodged };
      }
      for (let j = i + 1; j < log.length; j++) {
        const d = log[j];
        if (d.t === 'speedGroup' || d.t === 'round') break;
        if (d.t === 'damage' && !usedDamageIdx.has(j) && d.targetUid === uid && d.element === element) {
          usedDamageIdx.add(j);
          return { uid, hit: true, damage: d.amount, eff: d.eff, hpLeft: d.hpLeft };
        }
      }
      return { uid, hit: true };
    });

    result.push({ element, moveName: entry.move, actorUid: entry.actorUid, spd, targets });
  }
  return result;
}

/** 依速度分組：快的先打，同速的同時打（企劃書 8.2） */
function groupBySpeed(attacks: ParsedAttack[]): ParsedAttack[][] {
  const groups: ParsedAttack[][] = [];
  for (const a of attacks) {
    const last = groups[groups.length - 1];
    if (last && last[0].spd === a.spd) last.push(a);
    else groups.push([a]);
  }
  return groups;
}

type HpOverride = Record<string, { hp: number; fainted: boolean }>;

/** 兩輪之間播放場地登場的時間（場地動畫約 2.8 秒，攻擊可在它淡出時開始） */
const FIELD_INTERLUDE_MS = 2400;

const fieldSignature = (g: GameState | null) => (g ? g.fields.map((f) => `${f.fieldId}:${f.stacks}`).join('|') : '');

interface QueuedRound {
  groups: ParsedAttack[][];
  start: HpOverride;
  /** 這一輪結算後的狀態 */
  game: GameState;
}

/** 播放中的畫面：體力與倒下狀態先停在攻擊前，打到才更新 */
function withOverride(game: GameState, ov: HpOverride | null): GameState {
  if (!ov) return game;
  return {
    ...game,
    players: game.players.map((p) => ({
      ...p,
      beasts: p.beasts.map((b) => (ov[b.uid] ? { ...b, hp: ov[b.uid].hp, fainted: ov[b.uid].fainted } : b)),
    })),
  };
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
type InspectItem = {
  itemId: string;
  beastName: string;
  playerName: string;
  status: 'active' | 'bench' | 'fainted';
};

export default function Battle({ view, onError }: { view: RoomView; onError: (m: string) => void }) {
  const game = view.game!;
  const me = game.players.find((p) => p.id === view.you)!;
  const mySeat = view.seats.find((s) => s.id === view.you)!;
  const allies = game.players.filter((p) => p.team === me.team);
  const foes = game.players.filter((p) => p.team !== me.team);
  const secs = useCountdown(view.deadline);
  const need = RULES.koToWin[view.mode];

  const [pendingMove, setPendingMove] = useState<Move | null>(null);
  const [assist, setAssist] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [detail, setDetail] = useState<BeastInstance | null>(null);
  const [inspectItem, setInspectItem] = useState<InspectItem | null>(null);
  const [atkAnims, setAtkAnims] = useState<AttackAnim[]>([]);
  /** 卡片狀態：出手中、被打中、閃過 */
  const [cardFx, setCardFx] = useState<Record<string, string>>({});
  const [hpOverride, setHpOverride] = useState<HpOverride | null>(null);
  const [playbackActive, setPlaybackActive] = useState(false);
  /**
   * 播放期間畫面使用的對戰狀態（本輪結算當下的陣容）。播放中才到的替補登場
   * （例如對手先播完、或逾時自動替補）等播完才顯示，不會打斷攻擊與擊倒動畫。
   */
  const [playbackBase, setPlaybackBase] = useState<GameState | null>(null);
  const playingRef = useRef(false);
  /** 播放中又到的回合（依序排隊，一輪都不能漏） */
  const queuedRoundsRef = useRef<QueuedRound[]>([]);
  /** 正在播放的那一輪結算後狀態（用來判斷下一輪前是否有異獸登場） */
  const currentRoundGameRef = useRef<GameState | null>(null);
  /** 兩輪之間的登場空檔：讓場地登場動畫播完再開始下一輪攻擊 */
  const [interlude, setInterlude] = useState(false);
  // 已播放過動畫的回合。伺服器每次更新房間都會附上同一份 lastLog，
  // 所以只在「新的一輪」出現時播放一次；進入畫面時已存在的紀錄（重新整理、新開局）不播放。
  const playedRoundRef = useRef<number | null>(logRound(view.lastLog));
  const prevGameRef = useRef<GameState>(game);
  const animTimersRef = useRef<number[]>([]);

  // 畫面上顯示的對戰狀態（播放中會暫時停在攻擊前的體力）
  const shown = withOverride(playbackBase ?? game, hpOverride);
  const floats = useHpFloats(shown);
  const [effectCues, setEffectCues] = useState<Record<string, string[]>>({});
  const lastCueRound = useRef(logRound(view.lastLog));
  const cueTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(cueTimer.current), []);

  const clearAnimTimers = () => {
    for (const t of animTimersRef.current) window.clearTimeout(t);
    animTimersRef.current = [];
  };
  const later = (ms: number, fn: () => void) => animTimersRef.current.push(window.setTimeout(fn, ms));

  /**
   * 依速度組逐組播放。命中時先扣血；擊倒等攻擊特效播完才開始，
   * 倒下動畫結束後才輪到下一速度組。全部播完才顯示回合結算狀態。
   */
  const playAttackSequence = (groups: ParsedAttack[][], start: HpOverride | null, finalGame: GameState | null) => {
    clearAnimTimers();
    if (groups.length === 0) {
      setPlaybackActive(false);
      return;
    }
    let ov = start;
    setPlaybackActive(true);
    setHpOverride(ov);
    const finalBeasts = new Map(finalGame?.players.flatMap((p) => p.beasts).map((b) => [b.uid, b]) ?? []);
    const timeline = buildPlaybackTimeline(
      groups.map((group) =>
        group.map((atk) => ({
          targets: atk.targets.map((t) => ({
            uid: t.uid,
            hit: t.hit,
            knocksOut: t.hpLeft !== undefined && t.hpLeft <= 0 && !!finalBeasts.get(t.uid)?.fainted,
          })),
        })),
      ),
    );

    groups.forEach((group, gi) => {
      const timing = timeline[gi];
      later(timing.startMs, () => {
        const anims: AttackAnim[] = [];
        const fx: Record<string, string> = {};
        group.forEach((atk, ai) => {
          const fromEl = document.querySelector(`[data-beast-uid="${atk.actorUid}"]`);
          if (!fromEl) return;
          const targets: AttackTargetAnim[] = [];
          for (const t of atk.targets) {
            const el = document.querySelector(`[data-beast-uid="${t.uid}"]`);
            if (el) targets.push({ ...t, rect: el.getBoundingClientRect() });
          }
          if (targets.length === 0) return;
          fx[atk.actorUid] = `anim-cast anim-${atk.element}`;
          for (const t of targets) {
            if (fx[t.uid]?.startsWith('anim-cast')) continue;
            fx[t.uid] = t.hit ? `anim-hit anim-${atk.element}` : 'anim-dodge';
          }
          anims.push({
            id: Date.now() * 10 + gi * 4 + ai,
            element: atk.element,
            moveName: atk.moveName,
            fromRect: fromEl.getBoundingClientRect(),
            targets,
          });
        });
        setAtkAnims(anims);
        setCardFx(fx);
      });

      // 命中的瞬間才扣血（同組同時扣）
      if (ov) {
        later(timing.impactMs, () => {
          const next: HpOverride = { ...ov };
          for (const atk of group) {
            for (const t of atk.targets) {
              if (!t.hit || t.hpLeft === undefined || !next[t.uid]) continue;
              next[t.uid] = { hp: t.hpLeft, fainted: next[t.uid].fainted };
            }
          }
          ov = next;
          setHpOverride(next);
        });
      }

      if (timing.knockoutMs !== null) {
        later(timing.knockoutMs, () => {
          setAtkAnims([]);
          setCardFx({});
          if (!ov) return;
          const next = { ...ov };
          for (const uid of timing.knockoutUids) {
            if (next[uid]) next[uid] = { ...next[uid], fainted: true };
          }
          ov = next;
          setHpOverride(next);
        });
      }
    });

    // 全部播完：清掉特效，換成最終狀態（回合結束的場地、侵蝕等效果在這時顯示）
    later(timeline[timeline.length - 1].nextGroupMs, () => {
      setAtkAnims([]);
      setCardFx({});
      const queued = queuedRoundsRef.current.shift();
      if (queued) {
        // 下一輪已在排隊。若這段期間有異獸登場（場地改變），先換上新陣容、播完場地登場，再開始下一輪攻擊
        const fieldsChanged = fieldSignature(currentRoundGameRef.current) !== fieldSignature(queued.game);
        if (fieldsChanged) {
          setPlaybackBase(queued.game);
          setHpOverride(queued.start);
          setInterlude(true);
          later(FIELD_INTERLUDE_MS, () => {
            setInterlude(false);
            startRound(queued);
          });
        } else {
          startRound(queued);
        }
        return;
      }
      playingRef.current = false;
      setHpOverride(null);
      setPlaybackActive(false);
      setPlaybackBase(null);
    });
  };

  /** 開始播放某一輪（畫面停在這輪結算當下的陣容） */
  const startRound = (r: QueuedRound) => {
    playingRef.current = true;
    currentRoundGameRef.current = r.game;
    setPlaybackActive(true);
    setPlaybackBase(r.game);
    setHpOverride(r.start);
    playAttackSequence(r.groups, r.start, r.game);
  };

  // 用 layout effect：在畫面更新前先把體力停在攻擊前，避免最終體力閃一下
  useLayoutEffect(() => {
    const before = prevGameRef.current;
    prevGameRef.current = game;
    const log = view.lastLog ?? [];
    const round = logRound(log);
    if (round === null || (playedRoundRef.current !== null && round <= playedRoundRef.current)) return;
    playedRoundRef.current = round;
    const attacks = extractAttacks(log);
    if (attacks.length === 0) return;

    const start: HpOverride = {};
    const beforeBeasts = new Map(before.players.flatMap((p) => p.beasts).map((b) => [b.uid, b]));
    for (const atk of attacks) {
      for (const t of atk.targets) {
        const b = beforeBeasts.get(t.uid);
        if (b) start[t.uid] = { hp: b.hp, fainted: b.fainted };
      }
    }
    const round_: QueuedRound = { groups: groupBySpeed(attacks), start, game };
    // 上一輪還在播（雙方都很快出招）：排隊，等上一輪的攻擊與擊倒播完再播，不要中途打斷
    if (playingRef.current) {
      queuedRoundsRef.current.push(round_);
      return;
    }
    // 直接開始播放（畫面已更新，卡片位置讀得到）。不放在 requestAnimationFrame 裡：
    // 下一次房間更新會觸發 cleanup，把還沒執行的播放取消掉，整輪攻擊動畫就不見了。
    startRound(round_);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.lastLog]);

  useEffect(() => clearAnimTimers, []);
  // 沒有攻擊動畫的回合（例如只換位）才播放雙方「交鋒」衝撞
  const [clash, setClash] = useState(false);
  const [lastRound, setLastRound] = useState(game.round);
  useEffect(() => {
    if (game.round === lastRound) return;
    setLastRound(game.round);
    if (extractAttacks(view.lastLog ?? []).length > 0) return;
    setClash(true);
    const t = setTimeout(() => setClash(false), 650);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.round, lastRound]);
  useEffect(() => {
    setPendingMove(null);
    setAssist(false);
    setConfirm(null);
  }, [game.round, view.phase]);

  // 新一輪結果剛到、還沒開始播放（同一次畫面更新中）：場地登場也要先等
  const newLogRound = logRound(view.lastLog);
  const pendingPlayback =
    newLogRound !== null &&
    (playedRoundRef.current === null || newLogRound > playedRoundRef.current) &&
    extractAttacks(view.lastLog ?? []).length > 0;

  useEffect(() => {
    if (playbackActive || pendingPlayback || newLogRound === null || lastCueRound.current === newLogRound) return;
    lastCueRound.current = newLogRound;
    const cues: Record<string, string[]> = {};
    for (const entry of view.lastLog ?? []) {
      const note = battleEffectNote(entry);
      if (note?.uid && note.cue) (cues[note.uid] ??= []).push(note.cue);
    }
    setEffectCues(cues);
    window.clearTimeout(cueTimer.current);
    cueTimer.current = window.setTimeout(() => setEffectCues({}), 2200);
  }, [newLogRound, pendingPlayback, playbackActive, view.lastLog]);

  const myBeast = aliveActive(me);
  const canAct = view.phase === 'battle' && !!myBeast && !mySeat.ready;
  const mustReplace = !playbackActive && view.phase === 'replace' && game.pendingReplacements.includes(me.id) && !mySeat.ready;
  const aliveFoes = foes.filter((p) => aliveActive(p));
  const aliveAllies = allies.filter((p) => aliveActive(p));
  const boosting = assist && canAct && !!myBeast.itemId && !myBeast.assistUsed;
  const previewMe = boosting ? structuredClone(me) : me;
  if (boosting) prepareAssist(previewMe, []);
  const previewGame = boosting
    ? { ...game, players: game.players.map((p) => p.id === me.id ? previewMe : p) }
    : game;

  const send = (action: Action) => {
    const choice = boosting && action.type === 'move' ? { ...action, assist: true } : action;
    socket.emit('submitAction', choice, (r) => {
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
    if (!b.cardId || (p.team !== me.team && b.revealed === false)) return;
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
    <div className="battle" style={fieldBackdrop(shown)}>
      {/* 場地跟著畫面上的陣容走；攻擊播放中先不展開（登場空檔例外） */}
      <FieldReveal game={shown} delay={clash ? 650 : 250} hold={(playbackActive && !interlude) || pendingPlayback} />
      {atkAnims.map((a) => (
        <AttackOverlay key={a.id} anim={a} />
      ))}
      <div className="hud">
        <KoMeter label={teamLabel(foes[0].team)} count={koCount(shown, foes[0].team)} need={need} foe />
        <div className="round-badge" key={game.round}>
          <span>第 {shown.round} 輪</span>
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
                // 每種屬性一組；最後一招示範「未命中」
                playAttackSequence(
                  demo.map(([element, moveName, eff], i) => [
                    {
                      element,
                      moveName,
                      actorUid: myBeast.uid,
                      spd: 10 - i,
                      targets: [{ uid: foeBeast.uid, hit: i < 3, damage: 6 + i * 3, eff }],
                    },
                  ]),
                  null,
                  null,
                );
              }}
            >
              ✨ 預覽攻擊動畫
            </button>
          )}
        </div>
        <KoMeter label={teamLabel(me.team)} count={koCount(shown, me.team)} need={need} />
      </div>

      <Side
        players={shown.players.filter((p) => p.team !== me.team)}
        view={view}
        game={shown}
        floats={floats}
        effectCues={effectCues}
        targeting={targeting}
        cardFx={cardFx}
        onActive={tapActive}
        onBench={tapBench}
        onInspectItem={setInspectItem}
        clash={clash}
        foe
      />

      <FieldStrip game={shown} />

      <Side
        players={shown.players.filter((p) => p.team === me.team)}
        view={view}
        game={shown}
        floats={floats}
        effectCues={effectCues}
        targeting={targeting}
        cardFx={cardFx}
        onActive={tapActive}
        onBench={tapBench}
        onInspectItem={setInspectItem}
        clash={clash}
        benchHint={mustReplace ? '點備戰異獸查看詳情並選擇替補' : canAct ? '點備戰異獸查看詳情或換位' : undefined}
      />

      <div className="sheet">
        {!playbackActive && !pendingPlayback && <RoundNotes log={view.lastLog ?? []} />}
        {view.phase === 'ended' ? null : playbackActive && view.phase === 'replace' ? (
          <div className="sheet-msg">本輪攻擊結算中…</div>
        ) : mustReplace ? (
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
          <div className="target-choice">
            <div className="sheet-msg">
              點選{pendingMove.target === 'enemy' ? '對手' : '己方'}異獸作為「{pendingMove.name}」的目標
              <button className="btn small" onClick={() => setPendingMove(null)}>
                取消
              </button>
            </div>
            <div className="move-preview">
              {previewMove(previewGame, aliveActive(previewMe)!, pendingMove,
                pendingMove.target === 'enemy' ? aliveFoes : aliveAllies,
                boosting && !!getItem(myBeast.itemId!).assist.accurate,
              ).map((preview) => <MoveTargetPreview key={preview.id} preview={preview} showName />)}
            </div>
          </div>
        ) : (
          <>
            <div className="matchup">
              {aliveFoes.map((f) => {
                const target = aliveActive(f)!;
                const actor = aliveActive(previewMe)!;
                const diff = statOf(game, actor, 'spd') - statOf(game, target, 'spd');
                const dodge = speedDodgePct(Math.abs(diff));
                return (
                  <span key={f.id}>
                    對{aliveFoes.length > 1 ? f.name : getBeast(target.cardId).name} ·
                    {diff === 0 ? ' 同速' : diff > 0
                      ? ` 先手 · 我閃避 ${dodge}%`
                      : ` 後手 · 敵閃避 ${dodge}%`}
                  </span>
                );
              })}
              {(previewMe.stones > 0 || me.beasts.some((b) => getBeast(b.cardId).strategy === 'stone')) &&
                <b>木石 {previewMe.stones} / {RULES.maxStones}</b>}
            </div>
            {myBeast.itemId && (
              <button className="assist-toggle" disabled={myBeast.assistUsed} aria-pressed={boosting}
                onClick={() => setAssist(!boosting)}>
                <b>{getItem(myBeast.itemId).name}助戰</b>
                <span>{myBeast.assistUsed ? '已用' : boosting ? '隨招發動 · 取消' : '啟用 · 限一次'}</span>
                {!myBeast.assistUsed && <small>{describeAssist(myBeast.itemId)}</small>}
              </button>
            )}
            <div className="move-grid" key={game.round}>
              {getBeast(myBeast.cardId).moves.map((m) => (
                <MoveButton key={m.id} game={previewGame} me={previewMe} foes={aliveFoes} move={m}
                  incompatible={boosting && !canAssist(m, myBeast)}
                  assistName={boosting && canAssist(m, myBeast) ? getItem(myBeast.itemId!).name : undefined}
                  accurate={boosting && canAssist(m, myBeast) && !!getItem(myBeast.itemId!).assist.accurate}
                  onClick={() => chooseMove(m)} />
              ))}
            </div>
          </>
        )}
      </div>

      {confirm && (
        <CardDetail
          cardId={me.beasts[confirm.idx].cardId}
          inst={me.beasts[confirm.idx]}
          game={game}
          onClose={() => setConfirm(null)}
          action={(confirm.kind === 'switch' ? canAct : mustReplace) ? {
            label: confirm.kind === 'switch' ? '換位' : '派出',
            description: confirm.kind === 'switch'
              ? '換位會用掉本輪行動，新上場的異獸下一輪才能出招。'
              : '派出這隻異獸替補上場？',
            onClick: () => {
              if (confirm.kind === 'switch') {
                send({ type: 'switch', toIdx: confirm.idx });
              } else {
                setConfirm(null);
                socket.emit('submitReplacement', confirm.idx, (r) => {
                  if (!r.ok && r.error) onError(r.error);
                });
              }
            },
          } : undefined}
        />
      )}

      {view.phase === 'ended' && !playbackActive && (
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
      {inspectItem && (
        <div className="overlay" onClick={() => setInspectItem(null)}>
          <div className="confirm" onClick={(e) => e.stopPropagation()}>
            <ItemCard itemId={inspectItem.itemId} />
            <p className="muted small">
              裝備於 <b>{inspectItem.beastName}</b>（{inspectItem.playerName}） ·{' '}
              {inspectItem.status === 'active'
                ? '出戰中（效果生效中）'
                : inspectItem.status === 'fainted'
                  ? '已倒下（未生效）'
                  : '備戰中（上場時生效）'}
            </p>
            <button className="btn wide" onClick={() => setInspectItem(null)}>
              關閉
            </button>
          </div>
        </div>
      )}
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
            <span>{describeFieldEffect(f)}</span>
          </span>
        ))
      )}
    </div>
  );
}

function SupportBeastsBar({
  players,
  foe,
  onInspect,
}: {
  players: PlayerState[];
  foe?: boolean;
  onInspect: (info: InspectItem) => void;
}) {
  const entries = players.flatMap((p) =>
    p.beasts
      .map((b, i) => {
        const hidden = !!foe && (!b.cardId || b.revealed === false);
        if (hidden) {
          return { uid: b.uid, hidden: true as const };
        }
        if (!b.itemId) return null;
        const item = getItem(b.itemId);
        const beast = getBeast(b.cardId);
        const status: InspectItem['status'] = b.fainted ? 'fainted' : i === p.activeIdx ? 'active' : 'bench';
        return { uid: b.uid, hidden: false as const, item, beastName: beast.name, playerName: p.name, status };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null),
  );
  if (entries.length === 0) return null;
  return (
    <div className={`support-bar ${foe ? 'foe' : 'mine'}`}>
      <span className="support-label">{foe ? '對手輔助異獸' : '我方輔助異獸'}</span>
      <div className="support-list">
        {entries.map((e) =>
          e.hidden ? (
            <div key={e.uid} className="support-chip hidden" aria-label="未揭露的輔助異獸">
              <span className="support-back-seal">山</span>
            </div>
          ) : (
            <button
              key={e.uid}
              type="button"
              className={`support-chip ${e.status}`}
              aria-label={`${e.item.name}，搭配 ${e.beastName}`}
              onClick={() =>
                onInspect({
                  itemId: e.item.id,
                  beastName: e.beastName,
                  playerName: e.playerName,
                  status: e.status,
                })
              }
            >
              <span className="support-art">
                <CardArt kind="items" id={e.item.id} glyph={e.item.name[0]} />
              </span>
              <span className="support-tooltip" role="tooltip">
                <b>{e.item.name}</b>
                <small>搭配：{e.beastName}</small>
              </span>
            </button>
          ),
        )}
      </div>
    </div>
  );
}

const DEBUFF_STATUSES = new Set<StatusId>(['atkDown', 'defDown', 'spdDown', 'burn', 'stun']);

function StatusIcon({ id }: { id: StatusId }) {
  switch (id) {
    case 'atkUp':
    case 'atkDown':
      // 攻擊：劍鋒
      return (
        <svg viewBox="0 0 24 24" className="status-icon" aria-hidden="true">
          <path d="M19.5 4.5 10 14m0 0-3-3m3 3 3 3m-4.5 1.5-3 1 1-3 2.5-2.5m11-9.5-2 6-5-5 6-2Z" />
        </svg>
      );
    case 'defUp':
    case 'defDown':
      // 防禦：甲紋
      return (
        <svg viewBox="0 0 24 24" className="status-icon" aria-hidden="true">
          <path d="M12 3 5 6v6c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V6l-7-3Zm0 4v10" />
        </svg>
      );
    case 'spdUp':
    case 'spdDown':
      // 速度：疾羽／箭矢
      return (
        <svg viewBox="0 0 24 24" className="status-icon" aria-hidden="true">
          <path d="M4 15h10M6 10h12m-4-4 6 6-6 6" />
        </svg>
      );
    case 'burn':
      // 灼燒：火焰
      return (
        <svg viewBox="0 0 24 24" className="status-icon" aria-hidden="true">
          <path d="M12.5 3.5c1.5 3.2 5 5.2 5 9.2A5.5 5.5 0 0 1 6.5 13c0-2.4 1.3-4.2 2.8-5.6-.1 1.4.6 2.6 1.6 3.1-.4-2.3.4-4.9 1.6-7Z" />
        </svg>
      );
    case 'regen':
      // 再生：新芽
      return (
        <svg viewBox="0 0 24 24" className="status-icon" aria-hidden="true">
          <path d="M12 20v-9m0 2c-3.5 0-6-2.5-6-6 3.5 0 6 2.5 6 6Zm0-2c0-3.5 2.5-6 6-6 0 3.5-2.5 6-6 6Z" />
        </svg>
      );
    case 'stun':
      // 暈眩：雷暈
      return (
        <svg viewBox="0 0 24 24" className="status-icon" aria-hidden="true">
          <path d="M13 3 5.5 13h5l-1 8L18.5 11h-5l-.5-8Z" />
        </svg>
      );
    case 'shield':
      // 護盾：實心盾牌
      return (
        <svg viewBox="0 0 24 24" className="status-icon filled" aria-hidden="true">
          <path d="M12 3 4.5 6.2V12c0 4.6 3.1 8 7.5 9.2 4.4-1.2 7.5-4.6 7.5-9.2V6.2L12 3Z" />
        </svg>
      );
  }
}

function BeastStatusRail({ statuses }: { statuses: StatusInstance[] }) {
  return (
    <aside className="status-rail" aria-label="狀態欄">
      {statuses.length === 0 ? (
        <div className="status-rail-empty">無</div>
      ) : (
        <div className="status-rail-list">
          {statuses.map((s) => {
            const isDebuff = DEBUFF_STATUSES.has(s.id);
            const badge = s.id === 'stun' ? s.turns : s.value > 1 ? s.value : s.turns;
            return (
              <div
                key={s.id}
                className={`status-rail-item ${isDebuff ? 'debuff' : 'buff'}`}
                tabIndex={0}
                aria-label={`${STATUS_NAME[s.id]}：${STATUS_DESC[s.id]}，數值 ${s.value}，剩餘 ${s.turns} 輪`}
              >
                <StatusIcon id={s.id} />
                <span className="status-rail-count">{badge}</span>
                <div className="status-tooltip" role="tooltip">
                  <b>
                    {STATUS_NAME[s.id]}
                    {isDebuff ? '（減益）' : '（增益）'}
                  </b>
                  <span>{STATUS_DESC[s.id]}</span>
                  <small>
                    數值 {s.value} · 剩餘 {s.turns} 輪
                  </small>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}

function Side({
  players,
  view,
  game,
  floats,
  effectCues,
  targeting,
  cardFx,
  onActive,
  onBench,
  onInspectItem,
  foe,
  clash,
  benchHint,
}: {
  players: PlayerState[];
  view: RoomView;
  game: GameState;
  floats: Record<string, Float[]>;
  effectCues: Record<string, string[]>;
  targeting: (p: PlayerState) => boolean;
  cardFx: Record<string, string>;
  onActive: (p: PlayerState, b: BeastInstance) => void;
  onBench: (p: PlayerState, idx: number) => void;
  onInspectItem: (info: InspectItem) => void;
  foe?: boolean;
  clash?: boolean;
  benchHint?: string;
}) {
  const duo = players.length > 1;
  return (
    <div className={`side ${foe ? 'foe' : 'mine'} ${duo ? 'duo' : ''}`}>
      {foe && <SupportBeastsBar players={players} foe onInspect={onInspectItem} />}
      <div className="slots">
        {players.map((p) => {
          const b = p.activeIdx !== null ? p.beasts[p.activeIdx] : null;
          const seat = view.seats.find((s) => s.id === p.id);
          const bench = (
            <div className="bench">
              {p.beasts.map((x, i) =>
                i === p.activeIdx ? null : foe && (!x.cardId || x.revealed === false) ? (
                  <HiddenBeastCard key={x.uid} size="sm" />
                ) : (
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
                {p.stones > 0 && <span> · 木石 {p.stones}</span>}
                {p.id === view.you && '（你）'}
                {seat && !seat.connected && <span className="offline-dot">離線</span>}
                {seat?.ready && view.phase !== 'ended' && <span className="ready-dot">✓</span>}
              </div>
              {b ? (
                // 外層：登場翻牌（換人時重新掛載）；中層：交鋒衝撞；卡片本身：受擊震動
                <div className="active-stage">
                  <BeastStatusRail statuses={b.statuses} />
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
                          cardFx[b.uid]
                        }
                        onClick={() => onActive(p, b)}
                      />
                    </div>
                  </div>
                  {!b.fainted && b.cardId && (!foe || b.revealed !== false) && (
                    <BeastEffectBadges key={b.uid} game={game} beast={b} />
                  )}
                  {!!effectCues[b.uid]?.length && <EffectCues cues={effectCues[b.uid]} />}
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
      {!foe && <SupportBeastsBar players={players} onInspect={onInspectItem} />}
    </div>
  );
}

function RoundNotes({ log }: { log: LogEntry[] }) {
  const notes = log.map(battleEffectNote).filter((note) => note !== null);
  if (!notes.length || !logRound(log)) return null;
  return (
    <details className="round-notes">
      <summary>上輪戰況 · {notes.length} 則</summary>
      {notes.map((note, i) => <div key={i}>{note.text}</div>)}
    </details>
  );
}

function MoveButton({
  game,
  me,
  foes,
  move,
  incompatible,
  assistName,
  accurate,
  onClick,
}: {
  game: GameState;
  me: PlayerState;
  foes: PlayerState[];
  move: Move;
  incompatible: boolean;
  assistName?: string;
  accurate: boolean;
  onClick: () => void;
}) {
  const b = aliveActive(me)!;
  const cost = moveCost(b, move);
  const affordable = b.resource >= cost;
  const power = movePower(game, b, move);
  const threshold = hitThreshold(game, b, move);
  const preview = move.target === 'enemy' || move.target === 'allEnemies'
    ? previewMove(game, b, move, foes, accurate)
    : [];
  return (
    <button className={`move el-${move.element}`} disabled={!affordable || incompatible} onClick={onClick}>
      <div className="move-cost">
        {Array.from({ length: cost }, (_, i) => (
          <i key={i} />
        ))}
        {cost === 0 && <small>免費</small>}
      </div>
      <div className="move-main">
        <ElementSeal el={move.element} size="sm" />
        <span className="move-name">{move.name}</span>
        <span className="move-power">
          {move.power > 0 && (power === move.power ? power : `${move.power} → ${power}`)}
        </span>
      </div>
      <div className="move-sub">
        {TARGET_TEXT[move.target]}{!accurate && threshold !== move.accuracy && ` · 門檻 ${move.accuracy}+ → ${threshold}+`}{!preview.length && ` · 命中 ${hitOdds(game, b, b, move).hitPct}%`}
      </div>
      {preview.length > 0 && (
        <div className="move-preview">
          {preview.map((p) => <MoveTargetPreview key={p.id} preview={p} showName={foes.length > 1} />)}
        </div>
      )}
      {assistName && <div className="move-eff">{assistName}助戰{accurate ? ' · 必中' : ''}</div>}
      {moveText(move) && <div className="move-eff">{moveText(move)}</div>}
      {incompatible && <div className="move-lock">助戰限對敵招式</div>}
      {!affordable && <div className="move-lock">資源不足</div>}
    </button>
  );
}


function MoveTargetPreview({ preview, showName }: {
  preview: ReturnType<typeof previewMove>[number];
  showName: boolean;
}) {
  const { damage, hitPct, combo, bonus, guaranteed } = preview;
  return (
    <span className={`eff-${damage?.eff ?? 'normal'}`}>
      {showName ? `${preview.beastName}（${preview.name}） · ` : ''}
      {guaranteed ? '必中' : `命中 ${hitPct}%`}
      {damage && ` · 傷害 ${damage.amount}`}
      {damage?.eff === 'super' ? ' 剋!' : damage?.eff === 'weak' ? ' 被剋' : ''}
      {combo && <b> · {combo} · 加傷 {bonus}</b>}
    </span>
  );
}

function BeastEffectBadges({ game, beast }: { game: GameState; beast: BeastInstance }) {
  const item = beast.itemId ? getItem(beast.itemId) : null;
  const fields = fieldsForBeast(game, beast);
  if (!item && !fields.length) return null;
  return (
    <div className="beast-effect-badges">
      {item && (
        <details>
          <summary>裝備<span> · {item.name}</span></summary>
          <div className="beast-effect-info"><b>{item.name}</b> · {item.desc}</div>
        </details>
      )}
      {fields.length > 0 && (
        <details>
          <summary>場地{fields.length > 1 ? ` ×${fields.length}` : ''}</summary>
          <div className="beast-effect-info">
            {fields.map((field) => (
              <div key={field.fieldId}>
                <b>{FIELD_MAP[field.fieldId].name}{field.stacks > 1 && ` ×${field.stacks}`}</b>
                {' · '}{describeFieldEffect(field)}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function EffectCues({ cues }: { cues: string[] }) {
  const concise = [...new Set(cues)];
  return (
    <div className="beast-effect-cues" aria-live="polite">
      {concise.slice(0, 3).map((cue) => <span key={cue}>{cue}</span>)}
      {concise.length > 3 && <span>另有 {concise.length - 3} 項</span>}
    </div>
  );
}
