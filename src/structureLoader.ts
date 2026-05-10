// structureLoader.ts
// Carica e piazza strutture importate da McWorldReader.
// Formato: palette deduplicata di [id, states?] + lista [x,y,z,paletteIdx].

import { Player, BlockPermutation } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { getFacingDirectionIndex } from "./direction";
import { ALL_STRUCTURES } from "./structures/index";

type StatesObj = Record<string, boolean | number | string>;
type PaletteEntry = [string] | [string, StatesObj];

interface ImportedStructure {
  name: string;
  width: number;
  height: number;
  depth: number;
  palette: PaletteEntry[];
  blocks: [number, number, number, number][];
}

const GROUND_BLOCKS = new Set([
  "minecraft:sand", "minecraft:grass_block", "minecraft:dirt",
  "minecraft:stone", "minecraft:gravel", "minecraft:water",
  "minecraft:snow_layer", "minecraft:snow", "minecraft:ice",
  "minecraft:packed_ice", "minecraft:clay", "minecraft:coarse_dirt",
  "minecraft:podzol", "minecraft:mycelium", "minecraft:grass_path",
  "minecraft:dirt_path", "minecraft:farmland",
  "minecraft:diorite", "minecraft:granite", "minecraft:andesite",
  "minecraft:deepslate", "minecraft:tuff", "minecraft:calcite",
  "minecraft:smooth_basalt", "minecraft:sandstone",
  "minecraft:grass", "minecraft:tall_grass", "minecraft:fern",
  "minecraft:dead_bush", "minecraft:seagrass",
]);

function isGroundBlock(id: string): boolean {
  return GROUND_BLOCKS.has(id)
    || id.startsWith("minecraft:leaves")
    || id.startsWith("minecraft:log")
    || id.startsWith("minecraft:wood");
}

function calcGroundLevel(structure: ImportedStructure): number {
  let minY = structure.height;
  for (const [, by, , pIdx] of structure.blocks) {
    const id = structure.palette[pIdx][0];
    if (!isGroundBlock(id) && by < minY) minY = by;
  }
  return minY === structure.height ? 0 : minY;
}

const STRUCTURES: { label: string; data: ImportedStructure }[] =
  (ALL_STRUCTURES as ImportedStructure[]).map((s) => ({
    label: s.name + " (" + s.width + "x" + s.height + "x" + s.depth + ")",
    data: s,
  }));

export async function cmdLoadStructure(player: Player): Promise<void> {
  if (STRUCTURES.length === 0) {
    player.sendMessage("\u00a7cNessuna struttura disponibile. Lancia McWorldReader poi npm run build && deploy.");
    return;
  }

  // 1. Scelta struttura
  const structForm = new ActionFormData()
    .title("Strutture importate")
    .body("Scegli una struttura (" + STRUCTURES.length + " disponibili):");
  for (const s of STRUCTURES) structForm.button(s.label);

  const structResult = await structForm.show(player);
  if (structResult.canceled || structResult.selection === undefined) return;

  const chosen = STRUCTURES[structResult.selection];
  const groundLevel = calcGroundLevel(chosen.data);

  // 2. Rotazione
  const rotForm = new ActionFormData()
    .title("Rotazione")
    .body("Scegli la rotazione:")
    .button("0\u00b0")
    .button("90\u00b0")
    .button("180\u00b0")
    .button("270\u00b0");

  const rotResult = await rotForm.show(player);
  if (rotResult.canceled || rotResult.selection === undefined) return;

  // 3. Distanza orizzontale e offset Y
  const chosen2 = chosen;
  const rw = rotResult.selection % 2 === 0 ? chosen2.data.width : chosen2.data.depth;
  const rd = rotResult.selection % 2 === 0 ? chosen2.data.depth : chosen2.data.width;
  const defaultDist = Math.floor(rd / 2) + 3;

  const optForm = new ModalFormData()
    .title("Posizionamento")
    .textField(
      "Distanza orizzontale (blocchi davanti a te)\nDefault: " + defaultDist + " (bordo struttura a 3 blocchi)",
      String(defaultDist),
      String(defaultDist)
    )
    .textField(
      "Offset Y (0 = base struttura ai tuoi piedi)\nGround level rilevato: " + groundLevel,
      "0",
      "0"
    );

  const optResult = await optForm.show(player);
  if (optResult.canceled || !optResult.formValues) return;

  const rawDist = parseInt(optResult.formValues[0] as string, 10);
  const rawOff  = parseInt(optResult.formValues[1] as string, 10);
  const distance = isNaN(rawDist) ? defaultDist : rawDist;
  const yOffset  = isNaN(rawOff)  ? 0           : rawOff;

  placeStructure(player, chosen.data, rotResult.selection, groundLevel, yOffset, distance, rw, rd);
}

function placeStructure(
  player: Player,
  structure: ImportedStructure,
  rotation: number,
  groundLevel: number,
  yOffset: number,
  distance: number,
  rw: number,
  rd: number
): void {
  const dim = player.dimension;
  const facingIdx = getFacingDirectionIndex(player);

  const px = Math.floor(player.location.x);
  const py = Math.floor(player.location.y);
  const pz = Math.floor(player.location.z);

  // Offset forward: centro struttura a `distance` blocchi davanti
  const fwdOffsets = [
    { dx: 0,         dz: -distance },
    { dx: 0,         dz:  distance },
    { dx:  distance, dz: 0 },
    { dx: -distance, dz: 0 },
  ];
  const fwd = facingIdx <= 3 ? fwdOffsets[facingIdx] : fwdOffsets[1];

  // Origine: centro struttura sull'asse orizzontale, base allineata al suolo
  const ox = px + fwd.dx - Math.floor(rw / 2);
  const oy = py - groundLevel + yOffset;
  const oz = pz + fwd.dz - Math.floor(rd / 2);

  const perms: (BlockPermutation | null)[] = structure.palette.map((entry) => {
    const rawId = entry[0];
    const id = rawId.includes(":") ? rawId : "minecraft:" + rawId;
    const states = entry.length > 1 ? entry[1] : undefined;
    try {
      if (states) return BlockPermutation.resolve(id, rotateStates(states as StatesObj, rotation));
      return BlockPermutation.resolve(id);
    } catch {
      try { return BlockPermutation.resolve(id); } catch { return null; }
    }
  });

  let placed = 0;
  let errors = 0;

  for (const [bx, by, bz, pIdx] of structure.blocks) {
    const perm = perms[pIdx];
    if (!perm) { errors++; continue; }

    let rx = bx, rz = bz;
    if (rotation === 1) { rx = bz;                        rz = structure.width  - 1 - bx; }
    if (rotation === 2) { rx = structure.width  - 1 - bx;  rz = structure.depth - 1 - bz; }
    if (rotation === 3) { rx = structure.depth  - 1 - bz;  rz = bx; }

    try {
      dim.getBlock({ x: ox + rx, y: oy + by, z: oz + rz })?.setPermutation(perm);
      placed++;
    } catch { errors++; }
  }

  const rotLabel = ["0\u00b0", "90\u00b0", "180\u00b0", "270\u00b0"][rotation];
  player.sendMessage([
    "\u00a76Struttura \"" + structure.name + "\" piazzata! (" + rotLabel + ")",
    "\u00a77Blocchi: \u00a7f" + placed + (errors > 0 ? " \u00a7c(" + errors + " ignorati)" : ""),
    "\u00a77Origine: \u00a7f(" + ox + ", " + oy + ", " + oz + ")",
    "\u00a77Distanza: \u00a7f" + distance + "  Ground level: \u00a7f" + groundLevel + "  Offset Y: \u00a7f" + yOffset,
    "\u00a7eSe e' sfasata usa //undo e riprova con valori diversi.",
  ].join("\n"));
}

const FACING_DIR_ROT: Record<number, number[]> = {
  0: [0, 0, 0, 0], 1: [1, 1, 1, 1],
  2: [2, 5, 3, 4], 3: [3, 4, 2, 5],
  4: [4, 2, 5, 3], 5: [5, 3, 4, 2],
};

const DIRECTION_ROT: Record<number, number[]> = {
  0: [0, 2, 1, 3], 1: [1, 3, 0, 2],
  2: [2, 1, 3, 0], 3: [3, 0, 2, 1],
};

const CARDINAL_ROT: Record<string, string[]> = {
  north: ["north", "east",  "south", "west"],
  east:  ["east",  "south", "west",  "north"],
  south: ["south", "west",  "north", "east"],
  west:  ["west",  "north", "east",  "south"],
};

const AXIS_ROT: Record<string, string[]> = {
  x: ["x", "z", "x", "z"], z: ["z", "x", "z", "x"], y: ["y", "y", "y", "y"],
};

function rotateStates(states: StatesObj, rotation: number): StatesObj {
  if (rotation === 0) return states;
  const out: StatesObj = { ...states };

  const fd = states["facing_direction"];
  if (typeof fd === "number" && FACING_DIR_ROT[fd]) out["facing_direction"] = FACING_DIR_ROT[fd][rotation];

  for (const key of ["direction", "weirdo_direction"]) {
    const v = states[key];
    if (typeof v === "number" && DIRECTION_ROT[v]) out[key] = DIRECTION_ROT[v][rotation];
  }

  const cd = states["cardinal_direction"];
  if (typeof cd === "string" && CARDINAL_ROT[cd]) out["cardinal_direction"] = CARDINAL_ROT[cd][rotation];

  const ax = states["pillar_axis"];
  if (typeof ax === "string" && AXIS_ROT[ax]) out["pillar_axis"] = AXIS_ROT[ax][rotation];

  return out;
}
