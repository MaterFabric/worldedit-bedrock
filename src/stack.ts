// stack.ts
// Comando //stack: duplica la selezione N volte in una direzione

import { Player } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { getSelectionBounds, getSelectionVolume } from "./selection";
import { ALL_DIRECTIONS, buildDirectionButtons } from "./direction";

const MAX_BLOCKS = 200_000;

// ─────────────────────────────────────────────
// Step 1: scelta direzione
// ─────────────────────────────────────────────
export async function cmdStackForm(player: Player): Promise<void> {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) {
    player.sendMessage("§cNessuna selezione attiva. Usa l'ascia di legno per selezionare.");
    return;
  }

  // Dimensioni della selezione — servono per calcolare l'offset tra una copia e l'altra
  const sizeX = bounds.max.x - bounds.min.x + 1;
  const sizeY = bounds.max.y - bounds.min.y + 1;
  const sizeZ = bounds.max.z - bounds.min.z + 1;

  // Step 1: scelta direzione
  const dirForm = new ActionFormData()
    .title("§6WorldEdit - Stack: direzione")
    .body(`§7Selezione: §f${sizeX}x${sizeY}x${sizeZ} §7blocchi\n§7In che direzione duplicare?`);

  for (const btn of buildDirectionButtons(player)) {
    dirForm.button(btn);
  }

  const dirResult = await dirForm.show(player);
  if (dirResult.canceled || dirResult.selection === undefined) return;

  const chosenDir = ALL_DIRECTIONS[dirResult.selection];

  // Step 2: numero di ripetizioni
  const countForm = new ModalFormData()
    .title("§6WorldEdit - Stack: ripetizioni")
    .textField(
      `§7Direzione: §a${chosenDir.label}\n§7Quante volte duplicare?`,
      "3"
    );

  const countResult = await countForm.show(player);
  if (countResult.canceled || !countResult.formValues) return;

  const times = Math.max(1, Math.abs(parseInt(countResult.formValues[0] as string)) || 1);

  // Calcola volume totale
  const volume = getSelectionVolume(player.id);
  const totalBlocks = volume * times;
  if (totalBlocks > MAX_BLOCKS) {
    player.sendMessage(`§cTroppo grande (${totalBlocks} blocchi totali, max ${MAX_BLOCKS}).`);
    return;
  }

  // Esegui lo stack
  executeStack(player, bounds, sizeX, sizeY, sizeZ, chosenDir, times);
}

// ─────────────────────────────────────────────
// Esecuzione dello stack
// ─────────────────────────────────────────────
function executeStack(
  player: Player,
  bounds: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } },
  sizeX: number,
  sizeY: number,
  sizeZ: number,
  dir: { dx: number; dy: number; dz: number; label: string },
  times: number
): void {
  const dim = player.dimension;

  // Legge tutti i blocchi della selezione originale UNA SOLA VOLTA
  // così le copie non leggono blocchi già scritti (evita effetto cascata)
  type BlockEntry = {
    ox: number; oy: number; oz: number;
    perm: import("@minecraft/server").BlockPermutation;
  };

  const snapshot: BlockEntry[] = [];

  for (let x = bounds.min.x; x <= bounds.max.x; x++) {
    for (let y = bounds.min.y; y <= bounds.max.y; y++) {
      for (let z = bounds.min.z; z <= bounds.max.z; z++) {
        try {
          const block = dim.getBlock({ x, y, z });
          if (block) {
            snapshot.push({
              ox: x - bounds.min.x,
              oy: y - bounds.min.y,
              oz: z - bounds.min.z,
              perm: block.permutation,
            });
          }
        } catch { /* chunk non caricato */ }
      }
    }
  }

  // Calcola l'offset per ogni copia in base alla direzione e alle dimensioni
  const stepX = dir.dx * sizeX;
  const stepY = dir.dy * sizeY;
  const stepZ = dir.dz * sizeZ;

  let totalPlaced = 0;

  for (let i = 1; i <= times; i++) {
    const offsetX = bounds.min.x + stepX * i;
    const offsetY = bounds.min.y + stepY * i;
    const offsetZ = bounds.min.z + stepZ * i;

    for (const entry of snapshot) {
      try {
        dim.getBlock({
          x: offsetX + entry.ox,
          y: offsetY + entry.oy,
          z: offsetZ + entry.oz,
        })?.setPermutation(entry.perm);
        totalPlaced++;
      } catch { /* chunk non caricato */ }
    }
  }

  player.sendMessage(
    `§a//stack: ${times}x in direzione ${dir.label}§a — ${totalPlaced} blocchi piazzati.`
  );
}
