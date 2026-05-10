// diagnose.ts
// Comando temporaneo di diagnosi - stampa coordinate blocchi nel content log

import { Player } from "@minecraft/server";
import { getSelectionBounds } from "./selection";

export function cmdDiagnose(player: Player): void {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) { player.sendMessage("§cNessuna selezione."); return; }

  const dim = player.dimension;
  const { min, max } = bounds;

  player.sendMessage(`§eDiagnosi area (${min.x},${min.y},${min.z}) -> (${max.x},${max.y},${max.z})`);

  // Stampa i primi 30 blocchi non-aria con coordinate assolute
  let count = 0;
  const results: string[] = [];

  for (let y = min.y; y <= max.y && count < 30; y++) {
    for (let z = min.z; z <= max.z && count < 30; z++) {
      for (let x = min.x; x <= max.x && count < 30; x++) {
        try {
          const block = dim.getBlock({ x, y, z });
          if (block && block.permutation.type.id !== "minecraft:air") {
            const id = block.permutation.type.id.replace("minecraft:", "");
            results.push(`BLOCK:${x},${y},${z},${id}`);
            count++;
          }
        } catch { /* skip */ }
      }
    }
  }

  // Stampa nel content log per confronto con McWorldReader
  for (const r of results) {
    console.log(`WE_DIAG:${r}`);
  }

  player.sendMessage(`§a${count} blocchi stampati nel content log.\n§7Ora esegui: node scripts/compare-diag.js`);
}
