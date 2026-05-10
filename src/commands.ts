// commands.ts
// Gestione dei comandi WorldEdit via /scriptevent we:<cmd> <args>

import { Player, BlockPermutation } from "@minecraft/server";
import {
  getSelectionBounds, getSelectionVolume,
  getSelection, clearSelection,
} from "./selection";
import {
  getClipboard, setClipboard, clearClipboard, vecToString, LIMITS, ClipboardEntry,
} from "./utils";
import { openBlockPicker } from "./blockpicker";
import { cmdCubeForm, cmdSphereForm, cmdCylinderForm } from "./geometry";
import { cmdStackForm } from "./stack";
import { cmdShiftForm } from "./shift";
import { cmdHouseForm } from "./house";
import { cmdSaveStructure, cmdLoadSavedStructure } from "./export";
import { cmdLoadStructure } from "./structureLoader";
import {
  cmdWalls, cmdOutline, cmdHollow, cmdExpandForm, cmdContractForm,
  cmdCut, cmdFlip, cmdRotate, cmdNaturalize, cmdOverlay,
  cmdPyramidForm, cmdCount, cmdSize,
  cmdRemoveAbove, cmdRemoveBelow, cmdRemoveNear,
} from "./extras";
import {
  pushHistory, popUndo, popRedo, pushRedo,
  clearHistory, captureSnapshot, restoreSnapshot,
} from "./history";

// -------------------------------------------------
// Dispatcher principale
// -------------------------------------------------
export function handleCommand(player: Player, rawMessage: string): boolean {
  if (!rawMessage.startsWith("//") && !rawMessage.startsWith("/remove")) return false;

  const parts = rawMessage.trim().split(/\s+/);
  const cmd   = parts[0].toLowerCase();
  const args  = parts.slice(1);

  switch (cmd) {
    // Selezione base
    case "//set":
      args.length === 0 ? cmdSetPicker(player) : cmdSet(player, args);
      break;
    case "//replace":
      args.length < 2 ? cmdReplacePicker(player) : cmdReplace(player, args);
      break;
    case "//pick":
    case "//picker":
      cmdSetPicker(player);
      break;

    // Undo / Redo
    case "//undo":
      doUndo(player);
      break;
    case "//redo":
      doRedo(player);
      break;
    case "//clearhistory":
      clearHistory(player.id);
      player.sendMessage("\u00a7aStoria cancellata.");
      break;

    // Operazioni sulla selezione
    case "//walls":
      cmdWalls(player, args);
      break;
    case "//outline":
      cmdOutline(player, args);
      break;
    case "//hollow":
      cmdHollow(player);
      break;
    case "//expand":
      cmdExpandForm(player);
      break;
    case "//contract":
      cmdContractForm(player);
      break;
    case "//naturalize":
      cmdNaturalize(player);
      break;
    case "//overlay":
      cmdOverlay(player, args);
      break;
    case "//count":
      cmdCount(player);
      break;
    case "//size":
      cmdSize(player);
      break;

    // Clipboard
    case "//copy":
      cmdCopy(player);
      break;
    case "//cut":
      cmdCut(player);
      break;
    case "//paste":
      cmdPaste(player);
      break;
    case "//flip":
      cmdFlip(player);
      break;
    case "//rotate":
      cmdRotate(player);
      break;

    // Geometria
    case "//cube":
    case "//box":
      cmdCubeForm(player);
      break;
    case "//sphere":
      cmdSphereForm(player);
      break;
    case "//cyl":
    case "//cylinder":
      cmdCylinderForm(player);
      break;
    case "//pyramid":
      cmdPyramidForm(player, false);
      break;
    case "//hpyramid":
      cmdPyramidForm(player, true);
      break;

    // Spostamento
    case "//stack":
      cmdStackForm(player);
      break;
    case "//shift":
      cmdShiftForm(player);
      break;

    // Strutture importate da McWorldReader (paste diretto dal .ts)
    case "//import":
    case "//structure":
    case "//load":
      cmdLoadStructure(player);
      break;

    // Save/Export via Structure Block nativa
    case "//save":
    case "//export":
      cmdSaveStructure(player);
      break;

    // Carica struttura salvata via Structure Block nativa
    case "//loadsb":
      cmdLoadSavedStructure(player);
      break;

    // Utilita
    case "//house":
      cmdHouseForm(player);
      break;
    case "/removeabove":
      cmdRemoveAbove(player, args);
      break;
    case "/removebelow":
      cmdRemoveBelow(player, args);
      break;
    case "/removenear":
      cmdRemoveNear(player, args);
      break;

    // Info
    case "//clear":
    case "//desel":
      clearSelection(player.id);
      clearClipboard(player.id);
      player.sendMessage("\u00a7aSelezione e clipboard cancellate.");
      break;
    case "//info":
      cmdInfo(player);
      break;
    case "//help":
      cmdHelp(player);
      break;

    default:
      player.sendMessage("\u00a7cComando sconosciuto: " + cmd + ". Usa //help");
  }

  return true;
}

// -------------------------------------------------
// Undo
// -------------------------------------------------
function doUndo(player: Player): void {
  const entry = popUndo(player.id);
  if (!entry) { player.sendMessage("\u00a7cNulla da annullare."); return; }

  const bounds = getBoundsFromSnap(entry.blocks);
  if (bounds) {
    const redoSnap = captureSnapshot(player, bounds);
    pushRedo(player.id, { label: entry.label, blocks: redoSnap });
  }

  restoreSnapshot(player, entry.blocks);
  player.sendMessage("\u00a7a//undo: annullato \"" + entry.label + "\".");
}

// -------------------------------------------------
// Redo
// -------------------------------------------------
function doRedo(player: Player): void {
  const entry = popRedo(player.id);
  if (!entry) { player.sendMessage("\u00a7cNulla da ripristinare."); return; }

  const bounds = getBoundsFromSnap(entry.blocks);
  if (bounds) {
    const undoSnap = captureSnapshot(player, bounds);
    pushHistory(player.id, entry.label, undoSnap);
  }

  restoreSnapshot(player, entry.blocks);
  player.sendMessage("\u00a7a//redo: ripristinato \"" + entry.label + "\".");
}

function getBoundsFromSnap(blocks: { x:number; y:number; z:number }[]) {
  if (blocks.length === 0) return null;
  let minX = blocks[0].x, maxX = blocks[0].x;
  let minY = blocks[0].y, maxY = blocks[0].y;
  let minZ = blocks[0].z, maxZ = blocks[0].z;
  for (const b of blocks) {
    if (b.x < minX) minX = b.x; if (b.x > maxX) maxX = b.x;
    if (b.y < minY) minY = b.y; if (b.y > maxY) maxY = b.y;
    if (b.z < minZ) minZ = b.z; if (b.z > maxZ) maxZ = b.z;
  }
  return { min: { x:minX, y:minY, z:minZ }, max: { x:maxX, y:maxY, z:maxZ } };
}

// -------------------------------------------------
// //set
// -------------------------------------------------
function cmdSetPicker(player: Player): void {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) { player.sendMessage("\u00a7cNessuna selezione attiva."); return; }
  openBlockPicker(player, (blockId) => cmdSet(player, [blockId]));
}

function cmdSet(player: Player, args: string[]): void {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) { player.sendMessage("\u00a7cNessuna selezione attiva."); return; }

  const volume = getSelectionVolume(player.id);
  if (volume > LIMITS.MAX_BLOCKS_SET) {
    player.sendMessage("\u00a7cTroppo grande (" + volume + " blocchi, max " + LIMITS.MAX_BLOCKS_SET + ")."); return;
  }

  const blockId = normalizeBlockId(args[0]);
  let perm: BlockPermutation;
  try { perm = BlockPermutation.resolve(blockId); }
  catch { player.sendMessage("\u00a7cBlocco non valido: \"" + blockId + "\""); return; }

  const snap = captureSnapshot(player, bounds);
  pushHistory(player.id, "set " + blockId, snap);

  const dim = player.dimension;
  let count = 0;
  for (let x = bounds.min.x; x <= bounds.max.x; x++)
    for (let y = bounds.min.y; y <= bounds.max.y; y++)
      for (let z = bounds.min.z; z <= bounds.max.z; z++)
        try { dim.getBlock({ x, y, z })?.setPermutation(perm); count++; }
        catch { /* skip */ }

  player.sendMessage("\u00a7a//set: " + count + " blocchi \u00a7e" + blockId + "\u00a7a.");
}

// -------------------------------------------------
// //replace
// -------------------------------------------------
function cmdReplacePicker(player: Player): void {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) { player.sendMessage("\u00a7cNessuna selezione attiva."); return; }
  player.sendMessage("\u00a7eSeleziona il blocco \u00a7cDA \u00a7esostituire:");
  openBlockPicker(player, (from) => {
    player.sendMessage("\u00a7eSeleziona il blocco \u00a7aCON CUI \u00a7esostituire:");
    openBlockPicker(player, (to) => cmdReplace(player, [from, to]));
  });
}

function cmdReplace(player: Player, args: string[]): void {
  const bounds = getSelectionBounds(player.id);
  if (!bounds) { player.sendMessage("\u00a7cNessuna selezione attiva."); return; }

  const volume = getSelectionVolume(player.id);
  if (volume > LIMITS.MAX_BLOCKS_REPLACE) {
    player.sendMessage("\u00a7cTroppo grande (" + volume + " blocchi)."); return;
  }

  const fromId = normalizeBlockId(args[0]);
  const toId   = normalizeBlockId(args[1]);
  let toPerm: BlockPermutation;
  try { toPerm = BlockPermutation.resolve(toId); }
  catch { player.sendMessage("\u00a7cBlocco non valido: \"" + toId + "\""); return; }

  const snap = captureSnapshot(player, bounds);
  pushHistory(player.id, "replace " + fromId + " " + toId, snap);

  const dim = player.dimension;
  let count = 0;
  for (let x = bounds.min.x; x <= bounds.max.x; x++)
    for (let y = bounds.min.y; y <= bounds.max.y; y++)
      for (let z = bounds.min.z; z <= bounds.max.z; z++)
        try {
          const block = dim.getBlock({ x, y, z });
          if (block?.permutation.type.id === fromId) { block.setPermutation(toPerm); count++; }
        } catch { /* skip */ }

  player.sendMessage("\u00a7a//replace: " + count + " blocchi \u00a7e" + fromId + "\u00a7a \u00a7e" + toId + "\u00a7a.");
}

// -------------------------------------------------
// //copy
// -------------------------------------------------
function cmdCopy(player: Player): void {
  const bounds = getSelectionBounds(player.id);
  const sel    = getSelection(player.id);
  if (!bounds || !sel.pos1) { player.sendMessage("\u00a7cNessuna selezione."); return; }

  const volume = getSelectionVolume(player.id);
  if (volume > LIMITS.MAX_BLOCKS_COPY) {
    player.sendMessage("\u00a7cTroppo grande (" + volume + " blocchi)."); return;
  }

  const dim    = player.dimension;
  const origin = sel.pos1;
  const entries: ClipboardEntry[] = [];

  for (let x = bounds.min.x; x <= bounds.max.x; x++)
    for (let y = bounds.min.y; y <= bounds.max.y; y++)
      for (let z = bounds.min.z; z <= bounds.max.z; z++)
        try {
          const block = dim.getBlock({ x, y, z });
          if (block) entries.push({
            offset: { x: x-origin.x, y: y-origin.y, z: z-origin.z },
            permutation: block.permutation,
          });
        } catch { /* skip */ }

  setClipboard(player.id, {
    blocks: entries,
    size: {
      x: bounds.max.x - bounds.min.x + 1,
      y: bounds.max.y - bounds.min.y + 1,
      z: bounds.max.z - bounds.min.z + 1,
    },
    origin,
  });
  player.sendMessage("\u00a7a//copy: " + entries.length + " blocchi copiati.");
}

// -------------------------------------------------
// //paste
// -------------------------------------------------
function cmdPaste(player: Player): void {
  const clipboard = getClipboard(player.id);
  if (!clipboard) { player.sendMessage("\u00a7cClipboard vuota."); return; }
  if (clipboard.blocks.length > LIMITS.MAX_BLOCKS_PASTE) {
    player.sendMessage("\u00a7cClipboard troppo grande."); return;
  }

  const pasteOrigin = {
    x: Math.floor(player.location.x),
    y: Math.floor(player.location.y),
    z: Math.floor(player.location.z),
  };

  const offsets = clipboard.blocks.map(e => ({
    x: pasteOrigin.x + e.offset.x,
    y: pasteOrigin.y + e.offset.y,
    z: pasteOrigin.z + e.offset.z,
  }));
  const bounds = getBoundsFromSnap(offsets);
  if (bounds) {
    const snap = captureSnapshot(player, bounds);
    pushHistory(player.id, "paste", snap);
  }

  const dim = player.dimension;
  let count = 0;
  for (const entry of clipboard.blocks) {
    const target = {
      x: pasteOrigin.x + entry.offset.x,
      y: pasteOrigin.y + entry.offset.y,
      z: pasteOrigin.z + entry.offset.z,
    };
    try { dim.getBlock(target)?.setPermutation(entry.permutation); count++; }
    catch { /* skip */ }
  }
  player.sendMessage("\u00a7a//paste: " + count + " blocchi in (" + pasteOrigin.x + "," + pasteOrigin.y + "," + pasteOrigin.z + ").");
}

// -------------------------------------------------
// //info
// -------------------------------------------------
function cmdInfo(player: Player): void {
  const sel       = getSelection(player.id);
  const clipboard = getClipboard(player.id);
  const volume    = getSelectionVolume(player.id);
  const p1  = sel.pos1 ? vecToString(sel.pos1) : "\u00a7cnon impostato";
  const p2  = sel.pos2 ? vecToString(sel.pos2) : "\u00a7cnon impostato";
  const clip = clipboard ? "\u00a7a" + clipboard.blocks.length + " blocchi" : "\u00a7cvuota";
  player.sendMessage([
    "\u00a76=== WorldEdit Info ===",
    "\u00a77Pos1: \u00a7f" + p1,
    "\u00a77Pos2: \u00a7f" + p2,
    "\u00a77Volume: \u00a7f" + volume + " blocchi",
    "\u00a77Clipboard: " + clip,
  ].join("\n"));
}

// -------------------------------------------------
// //help
// -------------------------------------------------
function cmdHelp(player: Player): void {
  player.sendMessage([
    "\u00a76=== WorldEdit Bedrock ===",
    "\u00a7eTool\u00a77: ascia di legno | sinistro=Pos1 | destro=Pos2",
    "",
    "\u00a7eSelezione\u00a77:",
    "  \u00a7fset [b] \u00a77fill  \u00a7fwalls [b] \u00a77muri  \u00a7foutline [b] \u00a77guscio",
    "  \u00a7fhollow \u00a77svuota  \u00a7freplace [da][a]  \u00a7fnaturalize  \u00a7foverlay [b]",
    "  \u00a7fexpand  \u00a7fcontract  \u00a7fsize  \u00a7fcount",
    "",
    "\u00a7eClipboard\u00a77:",
    "  \u00a7fcopy  \u00a7fcut  \u00a7fpaste  \u00a7fflip  \u00a7frotate",
    "",
    "\u00a7eUndo/Redo\u00a77:",
    "  \u00a7fundo  \u00a7fredo  \u00a7fclearhistory",
    "",
    "\u00a7eGeometria\u00a77:",
    "  \u00a7fcube  \u00a7fsphere  \u00a7fcyl  \u00a7fpyramid  \u00a7fhpyramid",
    "  \u00a7fstack  \u00a7fshift  \u00a7fhouse",
    "",
    "\u00a7eStrutture importate (McWorldReader)\u00a77:",
    "  \u00a7fimport \u00a77(o \u00a7fstructure\u00a77, \u00a7fload\u00a77) - scegli e piazza dal menu",
    "",
    "\u00a7eStrutture native\u00a77:",
    "  \u00a7fsave \u00a77piazza structure block per salvare",
    "  \u00a7floadsb \u00a77piazza structure block per caricare",
    "",
    "\u00a7eUtilita\u00a77:",
    "  \u00a7fremoveabove [n]  \u00a7fremovebelow [n]  \u00a7fremovenear [b] [r]",
  ].join("\n"));
}

function normalizeBlockId(id: string): string {
  return id.includes(":") ? id : "minecraft:" + id;
}
