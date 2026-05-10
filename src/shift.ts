// shift.ts
// Comando //shift: sposta fisicamente i blocchi della selezione in una direzione

import { Player, BlockPermutation } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { getSelectionBounds, getSelectionVolume, setPos1, setPos2 } from "./selection";
import { ALL_DIRECTIONS, buildDirectionButtons, getFacingDirectionIndex } from "./direction";

const MAX_BLOCKS = 50_000;

// ─────────────────────────────────────────────
// Step 1: scelta direzione
// ─────────────────────────────────────────────
export async function cmdShiftForm(player: Player): Promise<void> {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) {
    player.sendMessage("§cNessuna selezione attiva. Usa l'ascia di legno per selezionare.");
    return;
  }

  const sizeX = bounds.max.x - bounds.min.x + 1;
  const sizeY = bounds.max.y - bounds.min.y + 1;
  const sizeZ = bounds.max.z - bounds.min.z + 1;
  const volume = getSelectionVolume(player.id);

  if (volume > MAX_BLOCKS) {
    player.sendMessage(`§cSelezione troppo grande (${volume} blocchi, max ${MAX_BLOCKS}).`);
    return;
  }

  // Step 1: direzione
  const dirForm = new ActionFormData()
    .title("§6WorldEdit - Shift: direzione")
    .body(`§7Selezione: §f${sizeX}x${sizeY}x${sizeZ} §7blocchi\n§7In che direzione spostare?`);

  for (const btn of buildDirectionButtons(player)) {
    dirForm.button(btn);
  }

  const dirResult = await dirForm.show(player);
  if (dirResult.canceled || dirResult.selection === undefined) return;

  const chosenDir = ALL_DIRECTIONS[dirResult.selection];

  // Step 2: distanza
  const distForm = new ModalFormData()
    .title("§6WorldEdit - Shift: distanza")
    .textField(
      `§7Direzione: §a${chosenDir.label}\n§7Di quanti blocchi spostare?`,
      "1"
    );

  const distResult = await distForm.show(player);
  if (distResult.canceled || !distResult.formValues) return;

  const distance = Math.max(1, Math.abs(parseInt(distResult.formValues[0] as string)) || 1);

  executeShift(player, bounds, chosenDir, distance);
}

// ─────────────────────────────────────────────
// Esecuzione dello shift
// 1. Snapshot dei blocchi originali
// 2. Cancella l'area originale (aria)
// 3. Scrive lo snapshot nella nuova posizione
// 4. Aggiorna pos1/pos2 alla nuova posizione
// ─────────────────────────────────────────────
function executeShift(
  player: Player,
  bounds: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } },
  dir: { dx: number; dy: number; dz: number; label: string },
  distance: number
): void {
  const dim = player.dimension;

  // Offset totale dello spostamento
  const offX = dir.dx * distance;
  const offY = dir.dy * distance;
  const offZ = dir.dz * distance;

  // 1. Snapshot
  type BlockEntry = {
    ox: number; oy: number; oz: number;
    perm: BlockPermutation;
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
        } catch { /* skip */ }
      }
    }
  }

  // 2. Cancella l'area originale con aria
  let airPerm: BlockPermutation;
  try {
    airPerm = BlockPermutation.resolve("minecraft:air");
  } catch {
    player.sendMessage("§cErrore: impossibile risolvere minecraft:air");
    return;
  }

  for (let x = bounds.min.x; x <= bounds.max.x; x++) {
    for (let y = bounds.min.y; y <= bounds.max.y; y++) {
      for (let z = bounds.min.z; z <= bounds.max.z; z++) {
        try {
          dim.getBlock({ x, y, z })?.setPermutation(airPerm);
        } catch { /* skip */ }
      }
    }
  }

  // 3. Scrive nella nuova posizione
  let placed = 0;
  for (const entry of snapshot) {
    try {
      dim.getBlock({
        x: bounds.min.x + offX + entry.ox,
        y: bounds.min.y + offY + entry.oy,
        z: bounds.min.z + offZ + entry.oz,
      })?.setPermutation(entry.perm);
      placed++;
    } catch { /* chunk non caricato */ }
  }

  // 4. Aggiorna pos1 e pos2 alla nuova posizione
  setPos1(player.id, {
    x: bounds.min.x + offX,
    y: bounds.min.y + offY,
    z: bounds.min.z + offZ,
  });
  setPos2(player.id, {
    x: bounds.max.x + offX,
    y: bounds.max.y + offY,
    z: bounds.max.z + offZ,
  });

  player.sendMessage(
    `§a//shift: spostato di §e${distance}§a blocchi verso ${dir.label}§a — ${placed} blocchi mossi.\n§7Selezione aggiornata alla nuova posizione.`
  );
}
