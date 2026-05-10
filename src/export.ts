// export.ts
// Save: piazza Structure Block all'angolo della selezione
//       e mostra le istruzioni con i valori esatti da inserire nella GUI

import { Player, BlockPermutation } from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";
import { getSelectionBounds } from "./selection";

export async function cmdSaveStructure(player: Player): Promise<void> {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) {
    player.sendMessage("\u00a7cNessuna selezione. Usa l'ascia per selezionare prima.");
    return;
  }

  const form = new ModalFormData()
    .title("Salva Struttura")
    .textField("Nome struttura", "my_structure");

  const result = await form.show(player);
  if (result.canceled || !result.formValues) return;

  const rawName = (result.formValues[0] as string).trim().replace(/[^a-zA-Z0-9_]/g, "_");
  if (!rawName) { player.sendMessage("\u00a7cNome non valido."); return; }

  const { min, max } = bounds;
  const sizeX = max.x - min.x + 1;
  const sizeY = max.y - min.y + 1;
  const sizeZ = max.z - min.z + 1;

  const sbPos = { x: min.x, y: min.y - 1, z: min.z };

  try {
    const perm = BlockPermutation.resolve("minecraft:structure_block");
    player.dimension.getBlock(sbPos)?.setPermutation(perm);

    player.sendMessage([
      "\u00a76=== Structure Block piazzata! ===",
      "\u00a77Posizione: \u00a7f(" + sbPos.x + ", " + sbPos.y + ", " + sbPos.z + ")",
      "",
      "\u00a7eApri la GUI e inserisci questi valori:",
      "",
      "\u00a77Nome struttura: \u00a7fmystructure:" + rawName,
      "\u00a77Offset  X:\u00a7f 0  \u00a77Y:\u00a7f 1  \u00a77Z:\u00a7f 0",
      "\u00a77Size    X:\u00a7f " + sizeX + "  \u00a77Y:\u00a7f " + sizeY + "  \u00a77Z:\u00a7f " + sizeZ,
      "",
      "\u00a7aPoi clicca \u00a7fSAVE \u00a7epoi \u00a7fEXPORT",
      "\u00a77Salva il file in:",
      "\u00a7f...\\com.mojang\\structures\\",
    ].join("\n"));

  } catch (e: any) {
    player.sendMessage("\u00a7cErrore: " + (e?.message ?? e));
  }
}

// Load: mostra istruzioni per usare la structure block in modalità LOAD
export async function cmdLoadSavedStructure(player: Player): Promise<void> {
  const form = new ModalFormData()
    .title("Carica Struttura")
    .textField("Nome struttura (es. mountain_cabin)", "");

  const result = await form.show(player);
  if (result.canceled || !result.formValues) return;

  const rawName = (result.formValues[0] as string).trim().replace(/[^a-zA-Z0-9_]/g, "_");
  if (!rawName) { player.sendMessage("\u00a7cNome non valido."); return; }

  const px = Math.floor(player.location.x);
  const py = Math.floor(player.location.y) - 1;
  const pz = Math.floor(player.location.z) + 3;

  try {
    const perm = BlockPermutation.resolve("minecraft:structure_block");
    player.dimension.getBlock({ x: px, y: py, z: pz })?.setPermutation(perm);

    player.sendMessage([
      "\u00a76=== Structure Block piazzata! ===",
      "\u00a77Posizione: \u00a7f(" + px + ", " + py + ", " + pz + ")",
      "",
      "\u00a7eApri la GUI, vai in modalit\u00e0 \u00a7fLOAD \u00a7ee inserisci:",
      "",
      "\u00a77Nome struttura: \u00a7fmystructure:" + rawName,
      "",
      "\u00a7aPoi clicca \u00a7fLOAD",
    ].join("\n"));

  } catch (e: any) {
    player.sendMessage("\u00a7cErrore: " + (e?.message ?? e));
  }
}
