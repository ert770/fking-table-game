import type { Combo, StatusId, Strategy } from './types';

export const STRATEGIES = {
  storm: { name: '風雨引雷', tip: '先降速搶先手，再引雷必中。換位能洗掉降速。' },
  blight: { name: '訛火侵蝕', tip: '讓侵蝕逐輪扣血，或趁對手換位前噬蝕回血。' },
  stone: { name: '銜石填海', tip: '木石可留給下一隻。趁早填海，或攢滿三枚再出手。' },
  peace: { name: '安寧禦凶', tip: '主動換下時可傳最多 2 點盾，也能釋盾反攻。' },
} satisfies Record<Strategy, { name: string; tip: string }>;

export const COMBOS: Record<Combo, { name: string; desc: string }> = {
  conduct: { name: '引雷', desc: '消耗敵方降速，必中且傷害 +3' },
  devour: { name: '噬蝕', desc: '消耗敵方侵蝕，傷害 +4、自己回復 3 體力' },
  bury: { name: '填海', desc: '耗盡木石，每枚傷害 +3' },
  release: { name: '釋盾', desc: '消耗自身護盾，傷害 +4、清除敵方護盾' },
};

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
