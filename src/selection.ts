// selection.ts
// Gestione della selezione pos1 / pos2 per ogni giocatore

import { Vector3 } from "@minecraft/server";

export interface Selection {
  pos1: Vector3 | null;
  pos2: Vector3 | null;
}

// Mappa playerId -> selezione corrente
const selections = new Map<string, Selection>();

// Mappa playerId -> wand attivo
const wandEnabled = new Map<string, boolean>();

export function getSelection(playerId: string): Selection {
  if (!selections.has(playerId)) {
    selections.set(playerId, { pos1: null, pos2: null });
  }
  return selections.get(playerId)!;
}

export function setPos1(playerId: string, pos: Vector3): void {
  const sel = getSelection(playerId);
  sel.pos1 = { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) };
}

export function setPos2(playerId: string, pos: Vector3): void {
  const sel = getSelection(playerId);
  sel.pos2 = { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) };
}

export function clearSelection(playerId: string): void {
  selections.set(playerId, { pos1: null, pos2: null });
}

export function isSelectionComplete(playerId: string): boolean {
  const sel = getSelection(playerId);
  return sel.pos1 !== null && sel.pos2 !== null;
}

// ─────────────────────────────────────────────
// Wand enable/disable
// ─────────────────────────────────────────────
export function isWandEnabled(playerId: string): boolean {
  return wandEnabled.get(playerId) ?? false;
}

export function enableWand(playerId: string): void {
  wandEnabled.set(playerId, true);
}

export function disableWand(playerId: string): void {
  wandEnabled.set(playerId, false);
}

export function toggleWand(playerId: string): boolean {
  const current = isWandEnabled(playerId);
  wandEnabled.set(playerId, !current);
  return !current;
}

/** Restituisce min/max normalizzati della bounding box */
export function getSelectionBounds(playerId: string): { min: Vector3; max: Vector3 } | null {
  const sel = getSelection(playerId);
  if (!sel.pos1 || !sel.pos2) return null;

  return {
    min: {
      x: Math.min(sel.pos1.x, sel.pos2.x),
      y: Math.min(sel.pos1.y, sel.pos2.y),
      z: Math.min(sel.pos1.z, sel.pos2.z),
    },
    max: {
      x: Math.max(sel.pos1.x, sel.pos2.x),
      y: Math.max(sel.pos1.y, sel.pos2.y),
      z: Math.max(sel.pos1.z, sel.pos2.z),
    },
  };
}

/** Conta i blocchi nella selezione */
export function getSelectionVolume(playerId: string): number {
  const bounds = getSelectionBounds(playerId);
  if (!bounds) return 0;
  return (
    (bounds.max.x - bounds.min.x + 1) *
    (bounds.max.y - bounds.min.y + 1) *
    (bounds.max.z - bounds.min.z + 1)
  );
}
