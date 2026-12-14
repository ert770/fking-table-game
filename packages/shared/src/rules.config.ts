/**
 * 規則設定檔
 *
 * 企劃書中「已確認」的數字與「待定」規則的暫定做法都集中在這裡。
 * 試玩後要調整，只改這個檔案即可，不需動到規則引擎。
 */
export const RULES = {
  // ── 已確認（企劃書） ──
  /** 每位玩家隊伍大小 */
  teamSize: 3,
  /** 每位玩家拿到的候選卡張數（大型、小型各自） */
  candidateCount: 8,
  /** 卡池中每種卡的份數 */
  copiesPerCard: 2,
  /** 資源上限與開局資源 */
  maxResource: 6,
  startResource: 6,
  /** 每輪結束資源回復量 */
  resourceRegen: 2,
  /** 通過命中骰後，每快一點速度額外閃避的百分比 */
  dodgePerSpeed: 4,
  maxDodge: 24,
  maxStones: 3,
  relayShieldCap: 2,
  /** 擊倒幾隻獲勝 */
  koToWin: { '1v1': 3, '2v2': 4 } as const,

  // ── 待定 → 暫定做法 ──
  /**
   * 目標在出招前已倒下（或已無出戰異獸）時：
   * - 'fizzle'：招式落空
   * - 'redirect'：改打對方另一隻在場異獸（只在 2v2 有意義）
   */
  onTargetGone: { '1v1': 'fizzle', '2v2': 'redirect' } as const,
  /**
   * 同速組裡同時有換位與攻擊時，先處理換位，
   * 因此攻擊會打到「換上來」的異獸。
   */
  sameSpeedSwitchFirst: true,
  /** 每個速度組結算完立刻檢查勝利；雙方同時達成判平手 */
  checkVictoryEachSpeedGroup: true,
  /** 狀態疊加：同類狀態的數值與回合數都相加；null 為無上限 */
  statusValueCap: null as number | null,
  statusTurnsCap: null as number | null,
  /** 倒下的異獸每輪結束不回復資源 */
  faintedRegenResource: false,
  /** 倒下後由該玩家在本輪結束時選擇替補，替補不消耗行動 */
  replacementAtRoundEnd: true,
  /** 選行動時限（秒），逾時自動選擇最便宜的攻擊招式；0 = 不限時 */
  actionTimeoutSec: 120,
  /** 斷線後保留座位的秒數，逾時該隊判負 */
  reconnectGraceSec: 60,
} as const;

export type Rules = typeof RULES;
