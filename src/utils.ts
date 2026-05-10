// utils.ts
// Utility: clipboard per copy/paste e helpers vari

import { Vector3, BlockPermutation } from "@minecraft/server";

export interface ClipboardEntry {
  offset: Vector3;               // posizione relativa all'origine della copia
  permutation: BlockPermutation; // stato del blocco (tipo + proprietà)
}

export interface Clipboard {
  blocks: ClipboardEntry[];
  size: Vector3; // dimensioni della selezione originale
  origin: Vector3; // pos1 al momento della copia
}

// Mappa playerId -> clipboard
const clipboards = new Map<string, Clipboard>();

export function setClipboard(playerId: string, clipboard: Clipboard): void {
  clipboards.set(playerId, clipboard);
}

export function getClipboard(playerId: string): Clipboard | null {
  return clipboards.get(playerId) ?? null;
}

export function clearClipboard(playerId: string): void {
  clipboards.delete(playerId);
}

/** Formatta una Vector3 come stringa leggibile */
export function vecToString(v: Vector3): string {
  return `(${Math.floor(v.x)}, ${Math.floor(v.y)}, ${Math.floor(v.z)})`;
}

/** Limiti di sicurezza per operazioni massive */
export const LIMITS = {
  MAX_BLOCKS_SET: 50_000,     // //set
  MAX_BLOCKS_COPY: 50_000,    // //copy
  MAX_BLOCKS_PASTE: 50_000,   // //paste
  MAX_BLOCKS_REPLACE: 50_000, // //replace
};
