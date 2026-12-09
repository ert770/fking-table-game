import type { StatusId } from './types';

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
