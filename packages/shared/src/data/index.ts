import type { BeastCard, ItemCard, Move } from '../types';
import beastsJson from './beasts.json';
import itemsJson from './items.json';

export const BEASTS = beastsJson as unknown as BeastCard[];
export const ITEMS = itemsJson as unknown as ItemCard[];

export const BEAST_MAP: Record<string, BeastCard> = Object.fromEntries(BEASTS.map((b) => [b.id, b]));
export const ITEM_MAP: Record<string, ItemCard> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
export const MOVE_MAP: Record<string, Move> = Object.fromEntries(
  BEASTS.flatMap((b) => b.moves.map((m) => [m.id, m] as const)),
);

export function getBeast(id: string): BeastCard {
  const b = BEAST_MAP[id];
  if (!b) throw new Error(`Unknown beast: ${id}`);
  return b;
}

export function getItem(id: string): ItemCard {
  const i = ITEM_MAP[id];
  if (!i) throw new Error(`Unknown item: ${id}`);
  return i;
}

export function getMove(id: string): Move {
  const m = MOVE_MAP[id];
  if (!m) throw new Error(`Unknown move: ${id}`);
  return m;
}

/** 所有場地效果（以 id 去重） */
export const FIELD_MAP = Object.fromEntries(BEASTS.map((b) => [b.field.id, b.field]));
