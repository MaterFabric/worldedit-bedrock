// extras.ts
// Comandi aggiuntivi: walls, outline, hollow, expand, cut, flip,
// rotate, naturalize, overlay, pyramid, count, size,
// removeabove, removebelow, removenear

import { Player, BlockPermutation } from "@minecraft/server";
import { ModalFormData, ActionFormData } from "@minecraft/server-ui";
import {
  getSelection, getSelectionBounds, getSelectionVolume,
  setPos1, setPos2
} from "./selection";
import {
  getClipboard, setClipboard, ClipboardEntry
} from "./utils";
import {
  captureSnapshot, pushHistory, SnapEntry
} from "./history";
import { openBlockPicker } from "./blockpicker";
import { ALL_DIRECTIONS, buildDirectionButtons, getFacingDirectionIndex } from "./direction";

const MAX_BLOCKS = 50_000;

// ─────────────────────────────────────────────
// Helper interni
// ─────────────────────────────────────────────
function resolveBlock(player: Player, blockId: string): BlockPermutation | null {
  const id = blockId.includes(":") ? blockId : `minecraft:${blockId}`;
  try { return BlockPermutation.resolve(id); }
  catch { player.sendMessage(`§cBlocco non valido: "${blockId}"`); return null; }
}

function normalize(id: string): string {
  return id.includes(":") ? id : `minecraft:${id}`;
}

// ─────────────────────────────────────────────
// //walls — solo i 4 muri verticali
// ─────────────────────────────────────────────
export function cmdWalls(player: Player, args: string[]): void {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) { player.sendMessage("§cNessuna selezione."); return; }

  if (args.length === 0) {
    openBlockPicker(player, (id) => cmdWalls(player, [id]));
    return;
  }

  const perm = resolveBlock(player, args[0]);
  if (!perm) return;

  const snap = captureSnapshot(player, bounds);
  pushHistory(player.id, "walls", snap);

  const dim = player.dimension;
  let count = 0;
  const { min, max } = bounds;

  for (let x = min.x; x <= max.x; x++) {
    for (let y = min.y; y <= max.y; y++) {
      for (let z = min.z; z <= max.z; z++) {
        // Solo i 4 muri verticali (esclude top/bottom)
        if (x === min.x || x === max.x || z === min.z || z === max.z) {
          try { dim.getBlock({ x, y, z })?.setPermutation(perm); count++; }
          catch { /* skip */ }
        }
      }
    }
  }
  player.sendMessage(`§a//walls: ${count} blocchi piazzati.`);
}

// ─────────────────────────────────────────────
// //outline — muri + pavimento + soffitto
// ─────────────────────────────────────────────
export function cmdOutline(player: Player, args: string[]): void {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) { player.sendMessage("§cNessuna selezione."); return; }

  if (args.length === 0) {
    openBlockPicker(player, (id) => cmdOutline(player, [id]));
    return;
  }

  const perm = resolveBlock(player, args[0]);
  if (!perm) return;

  const snap = captureSnapshot(player, bounds);
  pushHistory(player.id, "outline", snap);

  const dim = player.dimension;
  let count = 0;
  const { min, max } = bounds;

  for (let x = min.x; x <= max.x; x++) {
    for (let y = min.y; y <= max.y; y++) {
      for (let z = min.z; z <= max.z; z++) {
        if (
          x === min.x || x === max.x ||
          y === min.y || y === max.y ||
          z === min.z || z === max.z
        ) {
          try { dim.getBlock({ x, y, z })?.setPermutation(perm); count++; }
          catch { /* skip */ }
        }
      }
    }
  }
  player.sendMessage(`§a//outline: ${count} blocchi piazzati.`);
}

// ─────────────────────────────────────────────
// //hollow — svuota l'interno lasciando il guscio
// ─────────────────────────────────────────────
export function cmdHollow(player: Player): void {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) { player.sendMessage("§cNessuna selezione."); return; }

  const { min, max } = bounds;
  const snap = captureSnapshot(player, bounds);
  pushHistory(player.id, "hollow", snap);

  const dim = player.dimension;
  let airPerm: BlockPermutation;
  try { airPerm = BlockPermutation.resolve("minecraft:air"); }
  catch { player.sendMessage("§cErrore air"); return; }

  let count = 0;
  for (let x = min.x + 1; x <= max.x - 1; x++) {
    for (let y = min.y + 1; y <= max.y - 1; y++) {
      for (let z = min.z + 1; z <= max.z - 1; z++) {
        try { dim.getBlock({ x, y, z })?.setPermutation(airPerm); count++; }
        catch { /* skip */ }
      }
    }
  }
  player.sendMessage(`§a//hollow: ${count} blocchi rimossi dall'interno.`);
}

// ─────────────────────────────────────────────
// //expand <n> <direzione>  oppure form visuale
// ─────────────────────────────────────────────
export async function cmdExpandForm(player: Player): Promise<void> {
  const bounds = getSelectionBounds(player.id);
  const sel = getSelection(player.id);
  if (!bounds || !sel.pos1 || !sel.pos2) {
    player.sendMessage("§cNessuna selezione."); return;
  }

  const dirForm = new ActionFormData()
    .title("Expand - Direzione")
    .body("In che direzione espandere?");
  for (const btn of buildDirectionButtons(player)) dirForm.button(btn);

  const dirResult = await dirForm.show(player);
  if (dirResult.canceled || dirResult.selection === undefined) return;
  const dir = ALL_DIRECTIONS[dirResult.selection];

  const distForm = new ModalFormData()
    .title("Expand - Distanza")
    .textField("Di quanti blocchi espandere?", "5");

  const distResult = await distForm.show(player);
  if (distResult.canceled || !distResult.formValues) return;
  const dist = Math.max(1, Math.abs(parseInt(distResult.formValues[0] as string)) || 1);

  // Espande il punto più lontano in quella direzione
  if (dir.dx > 0) setPos2(player.id, { ...sel.pos2, x: bounds.max.x + dist });
  if (dir.dx < 0) setPos1(player.id, { ...sel.pos1, x: bounds.min.x - dist });
  if (dir.dy > 0) setPos2(player.id, { ...sel.pos2, y: bounds.max.y + dist });
  if (dir.dy < 0) setPos1(player.id, { ...sel.pos1, y: bounds.min.y - dist });
  if (dir.dz > 0) setPos2(player.id, { ...sel.pos2, z: bounds.max.z + dist });
  if (dir.dz < 0) setPos1(player.id, { ...sel.pos1, z: bounds.min.z - dist });

  const newVol = getSelectionVolume(player.id);
  player.sendMessage(`§a//expand: selezione espansa di §e${dist}§a blocchi. Nuovo volume: §e${newVol}§a.`);
}

// ─────────────────────────────────────────────
// //contract — contrae la selezione
// ─────────────────────────────────────────────
export async function cmdContractForm(player: Player): Promise<void> {
  const bounds = getSelectionBounds(player.id);
  const sel = getSelection(player.id);
  if (!bounds || !sel.pos1 || !sel.pos2) {
    player.sendMessage("§cNessuna selezione."); return;
  }

  const dirForm = new ActionFormData()
    .title("Contract - Direzione")
    .body("In che direzione contrarre?");
  for (const btn of buildDirectionButtons(player)) dirForm.button(btn);

  const dirResult = await dirForm.show(player);
  if (dirResult.canceled || dirResult.selection === undefined) return;
  const dir = ALL_DIRECTIONS[dirResult.selection];

  const distForm = new ModalFormData()
    .title("Contract - Distanza")
    .textField("Di quanti blocchi contrarre?", "5");

  const distResult = await distForm.show(player);
  if (distResult.canceled || !distResult.formValues) return;
  const dist = Math.max(1, Math.abs(parseInt(distResult.formValues[0] as string)) || 1);

  if (dir.dx > 0) setPos2(player.id, { ...sel.pos2, x: Math.max(bounds.min.x, bounds.max.x - dist) });
  if (dir.dx < 0) setPos1(player.id, { ...sel.pos1, x: Math.min(bounds.max.x, bounds.min.x + dist) });
  if (dir.dy > 0) setPos2(player.id, { ...sel.pos2, y: Math.max(bounds.min.y, bounds.max.y - dist) });
  if (dir.dy < 0) setPos1(player.id, { ...sel.pos1, y: Math.min(bounds.max.y, bounds.min.y + dist) });
  if (dir.dz > 0) setPos2(player.id, { ...sel.pos2, z: Math.max(bounds.min.z, bounds.max.z - dist) });
  if (dir.dz < 0) setPos1(player.id, { ...sel.pos1, z: Math.min(bounds.max.z, bounds.min.z + dist) });

  const newVol = getSelectionVolume(player.id);
  player.sendMessage(`§a//contract: selezione contratta di §e${dist}§a blocchi. Nuovo volume: §e${newVol}§a.`);
}

// ─────────────────────────────────────────────
// //cut — taglia (copy + cancella originale)
// ─────────────────────────────────────────────
export function cmdCut(player: Player): void {
  const bounds = getSelectionBounds(player.id);
  const sel = getSelection(player.id);
  if (!bounds || !sel.pos1) { player.sendMessage("§cNessuna selezione."); return; }

  const volume = getSelectionVolume(player.id);
  if (volume > MAX_BLOCKS) { player.sendMessage(`§cTroppo grande (${volume} blocchi).`); return; }

  const dim = player.dimension;
  const origin = sel.pos1;
  const entries: ClipboardEntry[] = [];

  // Snapshot per undo
  const snap = captureSnapshot(player, bounds);
  pushHistory(player.id, "cut", snap);

  // Copia
  for (let x = bounds.min.x; x <= bounds.max.x; x++) {
    for (let y = bounds.min.y; y <= bounds.max.y; y++) {
      for (let z = bounds.min.z; z <= bounds.max.z; z++) {
        try {
          const block = dim.getBlock({ x, y, z });
          if (block) entries.push({
            offset: { x: x - origin.x, y: y - origin.y, z: z - origin.z },
            permutation: block.permutation,
          });
        } catch { /* skip */ }
      }
    }
  }

  setClipboard(player.id, {
    blocks: entries,
    size: {
      x: bounds.max.x - bounds.min.x + 1,
      y: bounds.max.y - bounds.min.y + 1,
      z: bounds.max.z - bounds.min.z + 1,
    },
    origin,
  });

  // Cancella originale con aria
  let airPerm: BlockPermutation;
  try { airPerm = BlockPermutation.resolve("minecraft:air"); }
  catch { player.sendMessage("§cErrore air"); return; }

  for (let x = bounds.min.x; x <= bounds.max.x; x++)
    for (let y = bounds.min.y; y <= bounds.max.y; y++)
      for (let z = bounds.min.z; z <= bounds.max.z; z++)
        try { dim.getBlock({ x, y, z })?.setPermutation(airPerm); }
        catch { /* skip */ }

  player.sendMessage(`§a//cut: ${entries.length} blocchi tagliati nella clipboard.`);
}

// ─────────────────────────────────────────────
// //flip — specchia la clipboard
// ─────────────────────────────────────────────
export async function cmdFlip(player: Player): Promise<void> {
  const clipboard = getClipboard(player.id);
  if (!clipboard) { player.sendMessage("§cClipboard vuota."); return; }

  const axisResult = await new ActionFormData()
    .title("Flip - Asse")
    .body("Su quale asse specchiare?")
    .button("X (sinistra/destra)")
    .button("Y (sopra/sotto)")
    .button("Z (avanti/indietro)")
    .show(player);

  if (axisResult.canceled || axisResult.selection === undefined) return;

  const flipped: ClipboardEntry[] = clipboard.blocks.map(e => {
    let { x, y, z } = e.offset;
    if (axisResult.selection === 0) x = -x;
    if (axisResult.selection === 1) y = -y;
    if (axisResult.selection === 2) z = -z;
    return { offset: { x, y, z }, permutation: e.permutation };
  });

  setClipboard(player.id, { ...clipboard, blocks: flipped });
  player.sendMessage(`§a//flip: clipboard specchiata sull'asse ${["X","Y","Z"][axisResult.selection]}.`);
}

// ─────────────────────────────────────────────
// //rotate — ruota la clipboard di 90/180/270
// ─────────────────────────────────────────────
export async function cmdRotate(player: Player): Promise<void> {
  const clipboard = getClipboard(player.id);
  if (!clipboard) { player.sendMessage("§cClipboard vuota."); return; }

  const rotResult = await new ActionFormData()
    .title("Rotate - Angolo")
    .body("Di quanti gradi ruotare? (attorno all'asse Y)")
    .button("90°")
    .button("180°")
    .button("270°")
    .show(player);

  if (rotResult.canceled || rotResult.selection === undefined) return;
  const times = rotResult.selection + 1; // 1=90°, 2=180°, 3=270°

  let blocks = clipboard.blocks;
  for (let t = 0; t < times; t++) {
    // Rotazione 90° attorno Y: (x,z) → (z,-x)
    blocks = blocks.map(e => ({
      offset: { x: e.offset.z, y: e.offset.y, z: -e.offset.x },
      permutation: e.permutation,
    }));
  }

  setClipboard(player.id, { ...clipboard, blocks });
  player.sendMessage(`§a//rotate: clipboard ruotata di §e${(rotResult.selection + 1) * 90}°§a.`);
}

// ─────────────────────────────────────────────
// //naturalize — 1 strato erba, 3 terra, poi pietra
// ─────────────────────────────────────────────
export function cmdNaturalize(player: Player): void {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) { player.sendMessage("§cNessuna selezione."); return; }

  const snap = captureSnapshot(player, bounds);
  pushHistory(player.id, "naturalize", snap);

  const dim = player.dimension;
  let count = 0;

  const grassPerm = BlockPermutation.resolve("minecraft:grass_block");
  const dirtPerm  = BlockPermutation.resolve("minecraft:dirt");
  const stonePerm = BlockPermutation.resolve("minecraft:stone");

  const { min, max } = bounds;

  for (let x = min.x; x <= max.x; x++) {
    for (let z = min.z; z <= max.z; z++) {
      // Trova il blocco più alto non-aria nella colonna
      let topY = -1;
      for (let y = max.y; y >= min.y; y--) {
        try {
          const block = dim.getBlock({ x, y, z });
          if (block && block.permutation.type.id !== "minecraft:air") {
            topY = y; break;
          }
        } catch { /* skip */ }
      }
      if (topY < 0) continue;

      for (let y = min.y; y <= topY; y++) {
        try {
          const depth = topY - y;
          let perm: BlockPermutation;
          if (depth === 0)      perm = grassPerm;
          else if (depth <= 3)  perm = dirtPerm;
          else                  perm = stonePerm;
          dim.getBlock({ x, y, z })?.setPermutation(perm);
          count++;
        } catch { /* skip */ }
      }
    }
  }
  player.sendMessage(`§a//naturalize: ${count} blocchi naturalizzati.`);
}

// ─────────────────────────────────────────────
// //overlay — piazza un blocco sopra ogni superficie
// ─────────────────────────────────────────────
export function cmdOverlay(player: Player, args: string[]): void {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) { player.sendMessage("§cNessuna selezione."); return; }

  if (args.length === 0) {
    openBlockPicker(player, (id) => cmdOverlay(player, [id]));
    return;
  }

  const perm = resolveBlock(player, args[0]);
  if (!perm) return;

  const snap = captureSnapshot(player, bounds);
  pushHistory(player.id, "overlay", snap);

  const dim = player.dimension;
  let count = 0;
  const { min, max } = bounds;

  for (let x = min.x; x <= max.x; x++) {
    for (let z = min.z; z <= max.z; z++) {
      // Trova il blocco più alto non-aria e piazza sopra
      for (let y = max.y; y >= min.y; y--) {
        try {
          const block = dim.getBlock({ x, y, z });
          if (block && block.permutation.type.id !== "minecraft:air") {
            const above = dim.getBlock({ x, y: y + 1, z });
            if (above && above.permutation.type.id === "minecraft:air") {
              above.setPermutation(perm);
              count++;
            }
            break;
          }
        } catch { /* skip */ }
      }
    }
  }
  player.sendMessage(`§a//overlay: ${count} blocchi piazzati sopra le superfici.`);
}

// ─────────────────────────────────────────────
// //pyramid / //hpyramid
// ─────────────────────────────────────────────
export async function cmdPyramidForm(player: Player, hollow: boolean): Promise<void> {
  const form = new ModalFormData()
    .title(hollow ? "Piramide cava" : "Piramide piena")
    .textField("Raggio base (blocchi)", "5");

  const result = await form.show(player);
  if (result.canceled || !result.formValues) return;

  const radius = Math.max(1, Math.abs(parseInt(result.formValues[0] as string)) || 5);

  openBlockPicker(player, (blockId) => {
    const perm = resolveBlock(player, blockId);
    if (!perm) return;
    buildPyramid(player, radius, perm, hollow);
  });
}

function buildPyramid(player: Player, radius: number, perm: BlockPermutation, hollow: boolean): void {
  const cx = Math.floor(player.location.x);
  const cy = Math.floor(player.location.y);
  const cz = Math.floor(player.location.z);
  const dim = player.dimension;
  let count = 0;

  for (let layer = 0; layer <= radius; layer++) {
    const r = radius - layer;
    const y = cy + layer;
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (hollow && layer > 0) {
          // Solo il perimetro del layer
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        }
        try { dim.getBlock({ x: cx+dx, y, z: cz+dz })?.setPermutation(perm); count++; }
        catch { /* skip */ }
      }
    }
  }
  player.sendMessage(`§a${hollow ? "//hpyramid" : "//pyramid"}: ${count} blocchi piazzati.`);
}

// ─────────────────────────────────────────────
// //count — conta i blocchi per tipo nella selezione
// ─────────────────────────────────────────────
export function cmdCount(player: Player): void {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) { player.sendMessage("§cNessuna selezione."); return; }

  const dim = player.dimension;
  const counts = new Map<string, number>();
  const { min, max } = bounds;

  for (let x = min.x; x <= max.x; x++) {
    for (let y = min.y; y <= max.y; y++) {
      for (let z = min.z; z <= max.z; z++) {
        try {
          const block = dim.getBlock({ x, y, z });
          if (block) {
            const id = block.permutation.type.id;
            counts.set(id, (counts.get(id) ?? 0) + 1);
          }
        } catch { /* skip */ }
      }
    }
  }

  // Ordina per quantità decrescente
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((s, [, n]) => s + n, 0);

  const lines = ["§6=== //count ===", `§7Totale: §f${total} blocchi`];
  for (const [id, n] of sorted.slice(0, 15)) {
    const name = id.replace("minecraft:", "");
    const pct = ((n / total) * 100).toFixed(1);
    lines.push(`§7${name}: §f${n} §8(${pct}%)`);
  }
  if (sorted.length > 15) lines.push(`§8... e altri ${sorted.length - 15} tipi`);

  player.sendMessage(lines.join("\n"));
}

// ─────────────────────────────────────────────
// //size — dimensioni della selezione
// ─────────────────────────────────────────────
export function cmdSize(player: Player): void {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) { player.sendMessage("§cNessuna selezione."); return; }

  const w = bounds.max.x - bounds.min.x + 1;
  const h = bounds.max.y - bounds.min.y + 1;
  const d = bounds.max.z - bounds.min.z + 1;
  const vol = w * h * d;

  player.sendMessage([
    "§6=== //size ===",
    `§7Larghezza (X): §f${w}`,
    `§7Altezza   (Y): §f${h}`,
    `§7Profondità(Z): §f${d}`,
    `§7Volume:        §f${vol} blocchi`,
  ].join("\n"));
}

// ─────────────────────────────────────────────
// /removeabove — rimuove blocchi sopra la testa
// ─────────────────────────────────────────────
export function cmdRemoveAbove(player: Player, args: string[]): void {
  const height = Math.abs(parseInt(args[0]) || 50);
  const px = Math.floor(player.location.x);
  const py = Math.floor(player.location.y);
  const pz = Math.floor(player.location.z);
  const dim = player.dimension;

  let airPerm: BlockPermutation;
  try { airPerm = BlockPermutation.resolve("minecraft:air"); }
  catch { return; }

  let count = 0;
  for (let y = py + 1; y <= py + height; y++) {
    try {
      const block = dim.getBlock({ x: px, y, z: pz });
      if (block && block.permutation.type.id !== "minecraft:air") {
        block.setPermutation(airPerm);
        count++;
      }
    } catch { /* skip */ }
  }
  player.sendMessage(`§a/removeabove: ${count} blocchi rimossi sopra di te.`);
}

// ─────────────────────────────────────────────
// /removebelow — rimuove blocchi sotto i piedi
// ─────────────────────────────────────────────
export function cmdRemoveBelow(player: Player, args: string[]): void {
  const depth = Math.abs(parseInt(args[0]) || 50);
  const px = Math.floor(player.location.x);
  const py = Math.floor(player.location.y);
  const pz = Math.floor(player.location.z);
  const dim = player.dimension;

  let airPerm: BlockPermutation;
  try { airPerm = BlockPermutation.resolve("minecraft:air"); }
  catch { return; }

  let count = 0;
  for (let y = py - 1; y >= py - depth; y--) {
    try {
      const block = dim.getBlock({ x: px, y, z: pz });
      if (block && block.permutation.type.id !== "minecraft:air") {
        block.setPermutation(airPerm);
        count++;
      }
    } catch { /* skip */ }
  }
  player.sendMessage(`§a/removebelow: ${count} blocchi rimossi sotto di te.`);
}

// ─────────────────────────────────────────────
// /removenear — rimuove blocchi vicini di un tipo
// ─────────────────────────────────────────────
export function cmdRemoveNear(player: Player, args: string[]): void {
  if (args.length === 0) {
    openBlockPicker(player, (id) => cmdRemoveNear(player, [id, args[1] ?? "10"]));
    return;
  }

  const blockId = normalize(args[0]);
  const radius  = Math.abs(parseInt(args[1]) || 10);
  const px = Math.floor(player.location.x);
  const py = Math.floor(player.location.y);
  const pz = Math.floor(player.location.z);
  const dim = player.dimension;

  let airPerm: BlockPermutation;
  try { airPerm = BlockPermutation.resolve("minecraft:air"); }
  catch { return; }

  let count = 0;
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dz = -radius; dz <= radius; dz++) {
        try {
          const block = dim.getBlock({ x: px+dx, y: py+dy, z: pz+dz });
          if (block && block.permutation.type.id === blockId) {
            block.setPermutation(airPerm);
            count++;
          }
        } catch { /* skip */ }
      }
    }
  }
  player.sendMessage(`§a/removenear: ${count} blocchi §e${blockId}§a rimossi nel raggio di §e${radius}§a.`);
}
