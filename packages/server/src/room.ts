import {
  DECKS,
  dealBeastHands,
  ITEMS,
  RULES,
  applyReplacements,
  createGame,
  dealCandidates,
  defaultAction,
  resolveRound,
  startBattle,
  validateAction,
  validateReplacement,
  aliveActive,
  type Action,
  type DraftPick,
  type GameState,
  type LogEntry,
  type Mode,
  type RoomPhase,
  type RoomView,
  type Rng,
  type TeamId,
} from '@shanhai/shared';

export interface Seat {
  /** 公開 id（也是對局中的 player id） */
  id: string;
  /** 秘密 token，用來斷線重連 */
  token: string;
  name: string;
  team: TeamId;
  connected: boolean;
  disconnectedAt: number | null;
}

type Result = { ok: true } | { ok: false; error: string };
const ok: Result = { ok: true };
const fail = (error: string): Result => ({ ok: false, error });

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomCode(rng: Rng = Math.random): string {
  return Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(rng() * CODE_CHARS.length)]).join('');
}

/**
 * 一個房間的完整狀態機：
 * lobby → draft → lead → battle ⇄ replace → ended
 * 所有秘密選擇（候選卡、首發、行動）都只存在伺服器，直到全員送出才結算。
 */
export class Room {
  seats: Seat[] = [];
  hostId = '';
  phase: RoomPhase = 'lobby';
  game: GameState | null = null;
  deadline: number | null = null;
  endReason?: string;

  private candidates = new Map<string, { beasts: string[]; items: string[] }>();
  private picks = new Map<string, DraftPick & { deckId?: string }>();
  private leads = new Map<string, number>();
  private actions = new Map<string, Action>();
  private replacements = new Map<string, number>();
  private lastLog: LogEntry[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    public code: string,
    public mode: Mode,
    private onChange: (room: Room) => void,
    private rng: Rng = Math.random,
  ) {}

  get capacity() {
    return this.mode === '1v1' ? 2 : 4;
  }

  // ───────── 座位 ─────────

  join(token: string, name: string): Result {
    const existing = this.seats.find((s) => s.token === token);
    if (existing) {
      existing.connected = true;
      existing.disconnectedAt = null;
      if (name) existing.name = name;
      return ok;
    }
    if (this.phase !== 'lobby') return fail('遊戲已開始，無法加入');
    if (this.seats.length >= this.capacity) return fail('房間已滿');
    const teamCount = (t: TeamId) => this.seats.filter((s) => s.team === t).length;
    const team: TeamId = teamCount(0) <= teamCount(1) ? 0 : 1;
    const seat: Seat = {
      id: `p${Math.floor(this.rng() * 1e9).toString(36)}`,
      token,
      name: name.slice(0, 12) || '無名氏',
      team,
      connected: true,
      disconnectedAt: null,
    };
    this.seats.push(seat);
    if (!this.hostId) this.hostId = seat.id;
    return ok;
  }

  seatByToken(token: string) {
    return this.seats.find((s) => s.token === token);
  }

  leave(token: string) {
    const seat = this.seatByToken(token);
    if (!seat) return;
    if (this.phase === 'lobby') {
      this.seats = this.seats.filter((s) => s !== seat);
      if (this.hostId === seat.id) this.hostId = this.seats[0]?.id ?? '';
    } else {
      this.disconnect(token);
    }
  }

  disconnect(token: string) {
    const seat = this.seatByToken(token);
    if (!seat) return;
    seat.connected = false;
    seat.disconnectedAt = Date.now();
  }

  /** 定期呼叫：斷線過久者，在對局中判該隊負；在大廳則移除座位 */
  sweep(now = Date.now()): boolean {
    let changed = false;
    for (const seat of [...this.seats]) {
      if (seat.connected || seat.disconnectedAt === null) continue;
      if (now - seat.disconnectedAt < RULES.reconnectGraceSec * 1000) continue;
      if (this.phase === 'lobby') {
        this.leave(seat.token);
        changed = true;
      } else if (this.phase !== 'ended') {
        this.endWith(seat.team === 0 ? 1 : 0, `${seat.name} 斷線逾時，判定該隊落敗`);
        changed = true;
      }
    }
    return changed;
  }

  setTeam(token: string, team: TeamId): Result {
    const seat = this.seatByToken(token);
    if (!seat || this.phase !== 'lobby') return fail('無法換隊');
    if (this.seats.filter((s) => s.team === team && s !== seat).length >= this.capacity / 2) return fail('該隊已滿');
    seat.team = team;
    return ok;
  }

  isEmpty() {
    return this.seats.every((s) => !s.connected);
  }

  // ───────── 開始與選卡 ─────────

  start(token: string): Result {
    const seat = this.seatByToken(token);
    if (!seat || seat.id !== this.hostId) return fail('只有房主可以開始');
    if (this.phase !== 'lobby') return fail('遊戲已開始');
    if (this.seats.length !== this.capacity) return fail(`需要 ${this.capacity} 位玩家`);
    for (const t of [0, 1] as TeamId[]) {
      if (this.seats.filter((s) => s.team === t).length !== this.capacity / 2) return fail('兩隊人數需相同');
    }
    const beastHands = dealBeastHands(this.seats.length, this.rng);
    const itemHands = dealCandidates(this.seats.length, ITEMS.map((i) => i.id), this.rng);
    this.seats.forEach((s, i) => this.candidates.set(s.id, { beasts: beastHands[i], items: itemHands[i] }));
    this.picks.clear();
    this.game = null;
    this.lastLog = [];
    this.endReason = undefined;
    this.phase = 'draft';
    return ok;
  }

  submitDraft(token: string, pick: DraftPick | { deckId: string }): Result {
    const seat = this.seatByToken(token);
    if (!seat || this.phase !== 'draft') return fail('目前不是選卡階段');
    if (!pick || typeof pick !== 'object') return fail('無效的牌組');
    if ('deckId' in pick) {
      const deck = DECKS.find((d) => d.id === pick.deckId);
      if (!deck) return fail('找不到這套牌組');
      this.picks.set(seat.id, {
        deckId: deck.id,
        beasts: deck.members.map(([beast]) => beast),
        items: deck.members.map(([, item]) => item),
      });
    } else {
      const cand = this.candidates.get(seat.id)!;
      const n = RULES.teamSize;
      const { beasts, items } = pick;
      if (!Array.isArray(beasts) || beasts.length !== n || new Set(beasts).size !== n)
        return fail(`請選 ${n} 隻不同的大型異獸`);
      if (!Array.isArray(items) || items.length !== n || new Set(items).size !== n)
        return fail(`請選 ${n} 隻不同的小型異獸並各自裝備`);
      if (!beasts.every((b) => cand.beasts.includes(b))) return fail('只能從你的候選卡中選');
      if (!items.every((b) => cand.items.includes(b))) return fail('只能從你的候選卡中選');
      this.picks.set(seat.id, { beasts, items });
    }

    if (this.picks.size === this.seats.length) {
      this.game = createGame(
        this.mode,
        this.seats.map((s) => {
          const p = this.picks.get(s.id)!;
          return {
            id: s.id,
            name: s.name,
            team: s.team,
            beasts: p.beasts.map((cardId, i) => ({ cardId, itemId: p.items[i] })),
          };
        }),
      );
      this.enterLeadPhase();
    }
    return ok;
  }

  private enterLeadPhase() {
    this.leads.clear();
    this.phase = 'lead';
    this.clearTimer();
  }

  submitLead(token: string, idx: number): Result {
    const seat = this.seatByToken(token);
    if (!seat || this.phase !== 'lead' || !this.game) return fail('目前不是選首發階段');
    if (!Number.isInteger(idx) || idx < 0 || idx >= RULES.teamSize) return fail('無效的選擇');
    this.leads.set(seat.id, idx);
    if (this.leads.size === this.seats.length) {
      const r = startBattle(this.game, Object.fromEntries(this.leads));
      this.game = r.state;
      this.enterBattlePhase();
    }
    return ok;
  }


  // ───────── 對戰 ─────────

  private actors(): string[] {
    if (!this.game) return [];
    return this.game.players.filter((p) => aliveActive(p)).map((p) => p.id);
  }

  private enterBattlePhase() {
    this.actions.clear();
    this.replacements.clear();
    this.phase = this.game!.phase === 'ended' ? 'ended' : this.game!.phase;
    this.armTimer();
  }

  submitAction(token: string, action: Action): Result {
    const seat = this.seatByToken(token);
    if (!seat || this.phase !== 'battle' || !this.game) return fail('目前不是選擇行動的階段');
    const err = validateAction(this.game, seat.id, action);
    if (err) return fail(err);
    this.actions.set(seat.id, action);
    if (this.actors().every((id) => this.actions.has(id))) this.resolve();
    return ok;
  }

  private resolve() {
    const game = this.game!;
    const acts: Record<string, Action> = {};
    for (const id of this.actors()) {
      const a = this.actions.get(id) ?? defaultAction(game, id);
      if (a) acts[id] = a;
    }
    const r = resolveRound(game, acts, this.rng);
    this.game = r.state;
    this.lastLog = r.log;

    if (this.game.phase === 'ended') {
      this.phase = 'ended';
      this.clearTimer();
      return;
    }
    this.enterBattlePhase();
  }

  submitReplacement(token: string, idx: number): Result {
    const seat = this.seatByToken(token);
    if (!seat || this.phase !== 'replace' || !this.game) return fail('目前不需要替補');
    const err = validateReplacement(this.game, seat.id, idx);
    if (err) return fail(err);
    this.replacements.set(seat.id, idx);
    if (this.game.pendingReplacements.every((id) => this.replacements.has(id))) this.doReplacements();
    return ok;
  }

  private doReplacements() {
    const r = applyReplacements(this.game!, Object.fromEntries(this.replacements));
    this.game = r.state;
    this.enterBattlePhase();
  }

  // ───────── 計時 ─────────

  private armTimer() {
    this.clearTimer();
    if (RULES.actionTimeoutSec <= 0 || (this.phase !== 'battle' && this.phase !== 'replace')) return;
    this.deadline = Date.now() + RULES.actionTimeoutSec * 1000;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.phase === 'battle') this.resolve();
      else if (this.phase === 'replace') this.doReplacements();
      this.onChange(this);
    }, RULES.actionTimeoutSec * 1000);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.deadline = null;
  }

  dispose() {
    this.clearTimer();
  }

  private endWith(winner: TeamId, reason: string) {
    if (this.game) {
      this.game.phase = 'ended';
      this.game.winner = winner;
    }
    this.phase = 'ended';
    this.endReason = reason;
    this.clearTimer();
  }

  rematch(token: string): Result {
    const seat = this.seatByToken(token);
    if (!seat || seat.id !== this.hostId) return fail('只有房主可以重開');
    if (this.phase !== 'ended') return fail('對局尚未結束');
    this.phase = 'lobby';
    this.game = null;
    this.lastLog = [];
    this.endReason = undefined;
    this.candidates.clear();
    return ok;
  }

  // ───────── 每位玩家的視角 ─────────

  private readyFor(seatId: string): boolean {
    switch (this.phase) {
      case 'draft':
        return this.picks.has(seatId);
      case 'lead':
        return this.leads.has(seatId);
      case 'battle':
        return this.actions.has(seatId);
      case 'replace':
        return this.replacements.has(seatId);
      default:
        return false;
    }
  }

  viewFor(token: string): RoomView | null {
    const me = this.seatByToken(token);
    if (!me) return null;
    // 暗選首發期間 activeIdx 全為 null，對手的選擇只存在 this.leads，不會外洩
    // 對戰期間對手未曾出戰過的大小異獸皆覆蓋隱藏，防止敵方從封包或介面檢視
    const game =
      this.game && this.phase !== 'ended'
        ? {
            ...this.game,
            players: this.game.players.map((p) => {
              if (p.team === me.team) return p;
              return {
                ...p,
                beasts: p.beasts.map((b, idx) =>
                  b.revealed || p.activeIdx === idx
                    ? b
                    : {
                        ...b,
                        cardId: '',
                        itemId: null,
                        hp: 0,
                        maxHp: 0,
                        resource: 0,
                        statuses: [],
                        revealed: false,
                      },
                ),
              };
            }),
          }
        : this.game;
    return {
      code: this.code,
      mode: this.mode,
      phase: this.phase,
      seats: this.seats.map((s) => ({
        id: s.id,
        name: s.name,
        team: s.team,
        connected: s.connected,
        isHost: s.id === this.hostId,
        ready: this.readyFor(s.id),
      })),
      you: me.id,
      draft: this.phase === 'draft' ? this.candidates.get(me.id) : undefined,
      deckId: this.phase === 'lead' ? this.picks.get(me.id)?.deckId : undefined,
      game,
      lastLog: this.lastLog,
      deadline: this.deadline,
      endReason: this.endReason,
    };
  }
}
