// history.ts
// Stack undo/redo per ogni giocatore
// Ogni operazione salva uno snapshot dei blocchi PRIMA della modifica

import { Player, BlockPermutation } from "@minecraft/server";

const MAX_HISTORY = 15; // massimo passi undo per giocatore

export interface SnapEntry {
  x: number; y: number; z: number;
  perm: BlockPermutation;
}

export interface HistoryEntry {
  label: string;
  blocks: SnapEntry[];
}

// Mappa playerId -> stack undo
const undoStacks = new Map<string, HistoryEntry[]>();
// Mappa playerId -> stack redo
const redoStacks = new Map<string, HistoryEntry[]>();

// ─────────────────────────────────────────────
// Salva snapshot PRIMA di una operazione
// ─────────────────────────────────────────────
export function pushHistory(playerId: string, label: string, blocks: SnapEntry[]): void {
  if (!undoStacks.has(playerId)) undoStacks.set(playerId, []);
  if (!redoStacks.has(playerId))  redoStacks.set(playerId, []);

  const stack = undoStacks.get(playerId)!;
  stack.push({ label, blocks });

  // Limita la dimensione dello stack
  if (stack.length > MAX_HISTORY) stack.shift();

  // Ogni nuova operazione azzera il redo
  redoStacks.get(playerId)!.length = 0;
}

export function getUndoStack(playerId: string): HistoryEntry[] {
  return undoStacks.get(playerId) ?? [];
}

export function getRedoStack(playerId: string): HistoryEntry[] {
  return redoStacks.get(playerId) ?? [];
}

export function popUndo(playerId: string): HistoryEntry | undefined {
  return undoStacks.get(playerId)?.pop();
}

export function popRedo(playerId: string): HistoryEntry | undefined {
  return redoStacks.get(playerId)?.pop();
}

export function pushRedo(playerId: string, entry: HistoryEntry): void {
  if (!redoStacks.has(playerId)) redoStacks.set(playerId, []);
  redoStacks.get(playerId)!.push(entry);
}

export function clearHistory(playerId: string): void {
  undoStacks.set(playerId, []);
  redoStacks.set(playerId, []);
}

// ─────────────────────────────────────────────
// Helper: cattura snapshot di un'area prima di modificarla
// ─────────────────────────────────────────────
export function captureSnapshot(
  player: Player,
  bounds: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }
): SnapEntry[] {
  const entries: SnapEntry[] = [];
  const dim = player.dimension;

  for (let x = bounds.min.x; x <= bounds.max.x; x++) {
    for (let y = bounds.min.y; y <= bounds.max.y; y++) {
      for (let z = bounds.min.z; z <= bounds.max.z; z++) {
        try {
          const block = dim.getBlock({ x, y, z });
          if (block) entries.push({ x, y, z, perm: block.permutation });
        } catch { /* skip */ }
      }
    }
  }
  return entries;
}

// ─────────────────────────────────────────────
// Helper: ripristina uno snapshot
// ─────────────────────────────────────────────
export function restoreSnapshot(player: Player, entries: SnapEntry[]): void {
  const dim = player.dimension;
  for (const e of entries) {
    try {
      dim.getBlock({ x: e.x, y: e.y, z: e.z })?.setPermutation(e.perm);
    } catch { /* skip */ }
  }
}
