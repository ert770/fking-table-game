import {
  COMBOS,
  ELEMENT_NAME,
  FIELD_MAP,
  STATUS_NAME,
  aliveActive,
  comboBonus,
  computeDamage,
  getBeast,
  hitOdds,
  type BeastInstance,
  type FieldInstance,
  type FieldMod,
  type GameState,
  type LogEntry,
  type Move,
  type PlayerState,
} from '@shanhai/shared';

export function fieldsForBeast(game: GameState, beast: BeastInstance) {
  const card = getBeast(beast.cardId);
  const applies = (mod: FieldMod) => {
    switch (mod.type) {
      case 'elementPower': return card.moves.some((move) => move.power > 0 && move.element === mod.element);
      case 'stat':
      case 'roundEndHeal': return !mod.element || mod.element === card.element;
      case 'roundEndDamage': return mod.exceptElement !== card.element;
      case 'accuracy':
      case 'resourceRegen': return true;
    }
  };
  return game.fields.filter((field) => FIELD_MAP[field.fieldId].mods.some(applies));
}

export function previewMove(
  game: GameState,
  actor: BeastInstance,
  move: Move,
  players: PlayerState[],
  accurate: boolean,
) {
  return players.flatMap((player) => {
    const target = aliveActive(player);
    if (!target) return [];
    const bonus = comboBonus(game, actor, target, move);
    const combo = move.combo && bonus ? COMBOS[move.combo].name : '';
    return [{
      id: player.id,
      name: player.name,
      beastName: getBeast(target.cardId).name,
      damage: move.power > 0 ? computeDamage(game, actor, target, move) : null,
      hitPct: hitOdds(game, actor, target, move, accurate).hitPct,
      combo,
      bonus,
      guaranteed: accurate || combo === COMBOS.conduct.name,
    }];
  });
}

const signed = (amount: number) => amount < 0 ? `−${-amount}` : `+${amount}`;

export function describeFieldEffect({ fieldId, stacks }: FieldInstance): string {
  const field = FIELD_MAP[fieldId];
  if (stacks === 1) return field.desc;
  const statName = { atk: '攻擊', def: '防禦', spd: '速度' };
  return field.mods.map((mod) => {
    const total = mod.amount * stacks;
    switch (mod.type) {
      case 'elementPower': return `${ELEMENT_NAME[mod.element]}屬性招式威力 ${signed(total)}`;
      case 'stat': return `${mod.element ? ELEMENT_NAME[mod.element] + '屬性' : '所有'}異獸${statName[mod.stat]} ${signed(total)}`;
      case 'accuracy': return `所有招式命中門檻 ${signed(total)}`;
      case 'roundEndDamage': return `${mod.exceptElement ? '非' + ELEMENT_NAME[mod.exceptElement] + '屬性' : '所有'}異獸輪末失去 ${total} 點體力`;
      case 'roundEndHeal': return `${mod.element ? ELEMENT_NAME[mod.element] + '屬性' : '所有'}異獸輪末回復 ${total} 點體力`;
      case 'resourceRegen': return `輪末資源額外回復 ${total} 點`;
    }
  }).join('、');
}

export function battleEffectNote(entry: LogEntry): { uid?: string; text: string; cue?: string } | null {
  switch (entry.t) {
    case 'heal':
      return { uid: entry.targetUid, text: `${entry.target} 回復 ${entry.amount} 點體力`, cue: `回復 +${entry.amount}` };
    case 'tick':
      if (entry.amount <= 0) return null;
      return { uid: entry.targetUid, text: `${entry.target} 回復 ${entry.amount} 點體力`, cue: `回復 +${entry.amount}` };
    case 'resource':
      return { uid: entry.targetUid, text: `${entry.target} 資源 ${signed(entry.amount)}`, cue: `資源 ${signed(entry.amount)}` };
    case 'stones':
      return { uid: entry.targetUid, text: `${entry.player} 木石 ${signed(entry.amount)}`, cue: `木石 ${signed(entry.amount)}` };
    case 'cleanse': {
      const cue = `淨化：${entry.statuses.map((status) => STATUS_NAME[status]).join('、')}`;
      return { uid: entry.targetUid, text: `${entry.target} ${cue}`, cue };
    }
    case 'combo': {
      const cue = `${COMBOS[entry.combo].name} · 傷害 +${entry.bonus}`;
      return { uid: entry.actorUid, text: `${entry.beast} 對 ${entry.target} 發動${cue}`, cue };
    }
    case 'assistHit': {
      const cue = `${entry.item}助戰 · 必中`;
      return { uid: entry.actorUid, text: `${entry.beast} 對 ${entry.target} 發動${cue}`, cue };
    }
    case 'info':
      return { text: entry.text };
    case 'roll':
      return entry.dodged ? { text: `${entry.beast} 的招式被閃避（${entry.dodgePct}%）` } : null;
    default:
      return null;
  }
}
