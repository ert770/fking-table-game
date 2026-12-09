import { FIELD_MAP } from './data';
import type { LogEntry, StatusId } from './types';

export const STATUS_NAME: Record<StatusId, string> = {
  atkUp: '攻擊上升',
  atkDown: '攻擊下降',
  defUp: '防禦上升',
  defDown: '防禦下降',
  spdUp: '速度上升',
  spdDown: '速度下降',
  burn: '侵蝕',
  regen: '再生',
  stun: '暈眩',
  shield: '護盾',
};

export const STATUS_DESC: Record<StatusId, string> = {
  atkUp: '攻擊增加數值',
  atkDown: '攻擊減少數值',
  defUp: '防禦增加數值',
  defDown: '防禦減少數值',
  spdUp: '速度增加數值',
  spdDown: '速度減少數值',
  burn: '每輪結束失去數值點體力',
  regen: '每輪結束回復數值點體力',
  stun: '下一輪的行動失敗',
  shield: '受到的傷害減少數值',
};

/** 把戰鬥紀錄轉成一行中文 */
export function describeLog(e: LogEntry, teamName?: (t: 0 | 1) => string): string {
  switch (e.t) {
    case 'round':
      return `── 第 ${e.round} 輪 ──`;
    case 'speedGroup':
      return `〔速度 ${e.spd}〕`;
    case 'pay':
      return `${e.player} 的 ${e.beast} 準備「${e.move}」，支付 ${e.cost} 資源`;
    case 'switch':
      return `${e.player} 收回 ${e.from}，換上 ${e.to}`;
    case 'enter':
      return `${e.player} 的 ${e.beast} 登場！`;
    case 'field':
      return `場地：${e.fields.length ? e.fields.map((f) => FIELD_MAP[f]?.name ?? f).join('、') : '無'}`;
    case 'use':
      return `${e.player} 的 ${e.beast} 使用「${e.move}」→ ${e.target ?? ''}`;
    case 'cancel':
      return `${e.player} 的 ${e.beast} 的行動取消（${
        e.reason === 'fainted' ? '已倒下' : e.reason === 'stunned' ? '暈眩' : '沒有目標'
      }）`;
    case 'roll':
      return `　擲骰 ${e.roll}（需要 ≥ ${e.need}）${e.hit ? '命中！' : '未命中'}`;
    case 'damage':
      return `　${e.target} 受到 ${e.amount} 點傷害${
        e.eff === 'super' ? '（效果絕佳 ×2）' : e.eff === 'weak' ? '（效果不佳 ÷2）' : ''
      }，剩 ${e.hpLeft}`;
    case 'heal':
      return `　${e.target} 回復 ${e.amount} 體力，剩 ${e.hpLeft}`;
    case 'status':
      return `　${e.target} 獲得「${STATUS_NAME[e.status]} ${e.value}」（${e.turns} 輪）`;
    case 'immune':
      return `　${e.target} 免疫「${STATUS_NAME[e.status]}」`;
    case 'resource':
      return `　${e.target} 資源 ${e.amount > 0 ? '+' : ''}${e.amount}`;
    case 'tick': {
      const src = { burn: '侵蝕', regen: '再生', field: '場地', item: '道具' }[e.kind];
      return e.amount < 0
        ? `${e.target} 因${src}失去 ${-e.amount} 體力，剩 ${e.hpLeft}`
        : `${e.target} 因${src}回復 ${e.amount} 體力，剩 ${e.hpLeft}`;
    }
    case 'faint':
      return `💀 ${e.player} 的 ${e.beast} 倒下了！`;
    case 'regen':
      return `回合結束：存活異獸資源 +${e.amount}`;
    case 'end':
      return e.winner === 'draw'
        ? '🏳 雙方同時達成勝利條件，平手！'
        : `🏆 ${teamName ? teamName(e.winner) : `隊伍 ${e.winner + 1}`} 獲勝！`;
    case 'info':
      return e.text;
  }
}
