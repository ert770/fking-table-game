/**
 * 前後端共用的 Socket.IO 事件與資料格式。
 */
import type { Action, GameState, Mode, TeamId } from './types';

export type RoomPhase = 'lobby' | 'draft' | 'lead' | 'battle' | 'replace' | 'ended';

export interface SeatView {
  id: string;
  name: string;
  team: TeamId;
  connected: boolean;
  isHost: boolean;
  /** 該階段是否已送出（不透露內容） */
  ready: boolean;
}

/** 伺服器傳給「某一位玩家」的房間畫面（已隱藏對手的秘密資訊） */
export interface RoomView {
  code: string;
  mode: Mode;
  tutorial: boolean;
  phase: RoomPhase;
  /** 示範回合進行中 */
  inTutorialRound: boolean;
  /** 示範回合已結束（正式開戰前的選首發） */
  tutorialDone: boolean;
  seats: SeatView[];
  you: string;
  /** 只有自己的候選卡 */
  draft?: { beasts: string[]; items: string[] };
  /** 對戰狀態（draft 前為 null；暗選首發時看不到對手首發） */
  game: GameState | null;
  /** 行動截止時間（epoch ms），null 表示不限時 */
  deadline: number | null;
  /** 斷線逾時等造成的結束原因 */
  endReason?: string;
}

export interface DraftPick {
  beasts: string[]; // 3 個大型異獸 id（依序）
  items: string[]; // 3 個小型異獸 id，對應 beasts 的順序
}

export interface ClientToServer {
  createRoom: (
    p: { name: string; mode: Mode; tutorial: boolean; token: string },
    cb: (r: { ok: true; code: string } | { ok: false; error: string }) => void,
  ) => void;
  joinRoom: (
    p: { name: string; code: string; token: string },
    cb: (r: { ok: true } | { ok: false; error: string }) => void,
  ) => void;
  leaveRoom: () => void;
  setTeam: (team: TeamId) => void;
  startGame: (cb: (r: { ok: boolean; error?: string }) => void) => void;
  submitDraft: (pick: DraftPick, cb: (r: { ok: boolean; error?: string }) => void) => void;
  submitLead: (idx: number, cb: (r: { ok: boolean; error?: string }) => void) => void;
  submitAction: (action: Action, cb: (r: { ok: boolean; error?: string }) => void) => void;
  submitReplacement: (idx: number, cb: (r: { ok: boolean; error?: string }) => void) => void;
  rematch: () => void;
}

export interface ServerToClient {
  room: (view: RoomView) => void;
  error: (msg: string) => void;
}
