// house.ts
// Generatore procedurale di case: stile, piani, stanze e arredamento

import { Player, BlockPermutation } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { getFacingDirectionIndex } from "./direction";

// ─────────────────────────────────────────────
// Tipi base
// ─────────────────────────────────────────────
interface BuildContext {
  player: Player;
  ox: number; oy: number; oz: number;
  style: StyleName;
}

type StyleName = "village" | "medieval" | "modern";

interface RoomDef {
  id: string;
  label: string;
  floor: "ground" | "upper" | "any";
  defaultOn: boolean;
}

// ─────────────────────────────────────────────
// Catalogo stanze
// ─────────────────────────────────────────────
const GROUND_ROOMS: RoomDef[] = [
  { id: "kitchen",   label: "Cucina",          floor: "ground", defaultOn: true  },
  { id: "dining",    label: "Sala da pranzo",  floor: "ground", defaultOn: true  },
  { id: "storage",   label: "Magazzino",       floor: "ground", defaultOn: false },
  { id: "workshop",  label: "Officina",        floor: "ground", defaultOn: false },
  { id: "bathroom",  label: "Bagno",           floor: "any",    defaultOn: false },
  { id: "hallway",   label: "Corridoio",       floor: "any",    defaultOn: false },
];

const UPPER_ROOMS: RoomDef[] = [
  { id: "bedroom1",  label: "Camera da letto", floor: "upper",  defaultOn: true  },
  { id: "bedroom2",  label: "2a Camera",       floor: "upper",  defaultOn: false },
  { id: "library",   label: "Libreria/Ench.",  floor: "upper",  defaultOn: false },
  { id: "study",     label: "Studio",          floor: "upper",  defaultOn: false },
  { id: "bathroom",  label: "Bagno",           floor: "any",    defaultOn: false },
];

// ─────────────────────────────────────────────
// Materiali per stile
// ─────────────────────────────────────────────
const STYLE_MATERIALS: Record<StyleName, {
  wall: string; floor: string; roof: string; roofStair: string;
  pillar: string; window: string; stair: string; slab: string;
}> = {
  village: {
    wall:      "oak_planks",
    floor:     "oak_planks",
    roof:      "oak_planks",
    roofStair: "oak_stairs",
    pillar:    "oak_log",
    window:    "glass",
    stair:     "oak_stairs",
    slab:      "oak_slab",
  },
  medieval: {
    wall:      "stone_bricks",
    floor:     "stone_bricks",
    roof:      "dark_oak_planks",
    roofStair: "dark_oak_stairs",
    pillar:    "oak_log",
    window:    "glass",
    stair:     "cobblestone_stairs",
    slab:      "stone_slab",
  },
  modern: {
    wall:      "white_concrete",
    floor:     "smooth_stone",
    roof:      "white_concrete",
    roofStair: "smooth_stone_stairs",
    pillar:    "iron_block",
    window:    "glass",
    stair:     "smooth_stone_stairs",
    slab:      "smooth_stone_slab",
  },
};

// ─────────────────────────────────────────────
// Helpers blocchi
// ─────────────────────────────────────────────
function place(ctx: BuildContext, x: number, y: number, z: number, blockId: string): void {
  try {
    const id = blockId.includes(":") ? blockId : `minecraft:${blockId}`;
    ctx.player.dimension.getBlock({ x: ctx.ox + x, y: ctx.oy + y, z: ctx.oz + z })
      ?.setPermutation(BlockPermutation.resolve(id));
  } catch { /* skip */ }
}

// weirdo_direction: 0=est(+X), 1=ovest(-X), 2=sud(+Z), 3=nord(-Z)
function placeStair(
  ctx: BuildContext,
  x: number, y: number, z: number,
  blockId: string,
  direction: 0 | 1 | 2 | 3
): void {
  try {
    const id = blockId.includes(":" ) ? blockId : `minecraft:${blockId}`;
    const perm = BlockPermutation.resolve(id, {
      weirdo_direction: direction,
      upside_down_bit: false,
    });
    ctx.player.dimension.getBlock({ x: ctx.ox + x, y: ctx.oy + y, z: ctx.oz + z })
      ?.setPermutation(perm);
  } catch {
    // fallback senza properties se il blocco non le supporta
    place(ctx, x, y, z, blockId);
  }
}

function fill(ctx: BuildContext, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, b: string): void {
  for (let x = Math.min(x1,x2); x <= Math.max(x1,x2); x++)
    for (let y = Math.min(y1,y2); y <= Math.max(y1,y2); y++)
      for (let z = Math.min(z1,z2); z <= Math.max(z1,z2); z++)
        place(ctx, x, y, z, b);
}

function shell(ctx: BuildContext, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, b: string): void {
  for (let x = x1; x <= x2; x++)
    for (let y = y1; y <= y2; y++)
      for (let z = z1; z <= z2; z++)
        if (x===x1||x===x2||y===y1||y===y2||z===z1||z===z2)
          place(ctx, x, y, z, b);
}

// ─────────────────────────────────────────────
// Layout stanze su un piano (griglia automatica)
// ─────────────────────────────────────────────
interface RoomLayout { id: string; x1:number; z1:number; x2:number; z2:number; }

function layoutRooms(roomIds: string[], totalW: number, totalD: number): RoomLayout[] {
  if (roomIds.length === 0) return [];
  const cols = Math.ceil(Math.sqrt(roomIds.length));
  const rows = Math.ceil(roomIds.length / cols);
  const cellW = Math.floor(totalW / cols);
  const cellD = Math.floor(totalD / rows);
  return roomIds.map((id, i) => ({
    id,
    x1: (i % cols) * cellW,
    z1: Math.floor(i / cols) * cellD,
    x2: (i % cols) * cellW + cellW - 1,
    z2: Math.floor(i / cols) * cellD + cellD - 1,
  }));
}

// ─────────────────────────────────────────────
// Costruisce un piano
// ─────────────────────────────────────────────
function buildFloor(
  ctx: BuildContext, floorY: number, wallH: number,
  totalW: number, totalD: number, rooms: RoomLayout[],
  mat: typeof STYLE_MATERIALS[StyleName]
): void {
  fill(ctx, 0, floorY, 0, totalW-1, floorY, totalD-1, mat.floor);
  shell(ctx, 0, floorY+1, 0, totalW-1, floorY+wallH, totalD-1, mat.wall);
  fill(ctx, 1, floorY+1, 1, totalW-2, floorY+wallH-1, totalD-2, "air");
  for (let y = floorY+1; y <= floorY+wallH; y++) {
    place(ctx, 0,       y, 0,       mat.pillar);
    place(ctx, totalW-1,y, 0,       mat.pillar);
    place(ctx, 0,       y, totalD-1,mat.pillar);
    place(ctx, totalW-1,y, totalD-1,mat.pillar);
  }
  const doorX = Math.floor(totalW / 2);
  place(ctx, doorX, floorY+1, 0, "air");
  place(ctx, doorX, floorY+2, 0, "air");
  const winY = floorY + Math.floor(wallH/2) + 1;
  for (let x = 2; x < totalW-1; x += 3) {
    if (Math.abs(x - doorX) > 1) {
      place(ctx, x, winY, 0,       mat.window);
      place(ctx, x, winY, totalD-1,mat.window);
    }
  }
  for (let z = 2; z < totalD-1; z += 3) {
    place(ctx, 0,       winY, z, mat.window);
    place(ctx, totalW-1,winY, z, mat.window);
  }
  for (const room of rooms) {
    if (room.x2 < totalW-1) {
      for (let z = room.z1; z <= room.z2; z++)
        for (let y = floorY+1; y <= floorY+wallH; y++)
          place(ctx, room.x2+1, y, z, mat.wall);
      const dz = Math.floor((room.z1+room.z2)/2);
      place(ctx, room.x2+1, floorY+1, dz, "air");
      place(ctx, room.x2+1, floorY+2, dz, "air");
    }
    if (room.z2 < totalD-1) {
      for (let x = room.x1; x <= room.x2; x++)
        for (let y = floorY+1; y <= floorY+wallH; y++)
          place(ctx, x, y, room.z2+1, mat.wall);
      const dx2 = Math.floor((room.x1+room.x2)/2);
      place(ctx, dx2, floorY+1, room.z2+1, "air");
      place(ctx, dx2, floorY+2, room.z2+1, "air");
    }
  }
  for (const room of rooms) furnishRoom(ctx, room, floorY, mat);
}

// ─────────────────────────────────────────────
// Arredamento automatico
// ─────────────────────────────────────────────
function furnishRoom(ctx: BuildContext, room: RoomLayout, floorY: number, mat: typeof STYLE_MATERIALS[StyleName]): void {
  const cx = Math.floor((room.x1+room.x2)/2);
  const cz = Math.floor((room.z1+room.z2)/2);
  const fy = floorY+1;
  switch (room.id) {
    case "kitchen":
      place(ctx, room.x1+1, fy, room.z1+1, "crafting_table");
      place(ctx, room.x1+2, fy, room.z1+1, "furnace");
      place(ctx, room.x1+1, fy, room.z1+2, "chest");
      place(ctx, cx, fy+2, cz, "lantern");
      break;
    case "dining":
      place(ctx, cx,   fy, cz,   "oak_fence");
      place(ctx, cx+1, fy, cz,   "oak_fence");
      place(ctx, cx,   fy, cz+1, "oak_fence");
      place(ctx, cx+1, fy, cz+1, "oak_fence");
      place(ctx, cx,   fy+1, cz,   "oak_pressure_plate");
      place(ctx, cx+1, fy+1, cz,   "oak_pressure_plate");
      place(ctx, cx,   fy+1, cz+1, "oak_pressure_plate");
      place(ctx, cx+1, fy+1, cz+1, "oak_pressure_plate");
      place(ctx, cx, fy+2, cz, "lantern");
      break;
    case "storage":
      for (let x = room.x1+1; x <= room.x2-1; x += 2) {
        place(ctx, x, fy, room.z1+1, "chest");
        place(ctx, x, fy, room.z2-1, "chest");
      }
      place(ctx, cx, fy+2, cz, "torch");
      break;
    case "workshop":
      place(ctx, room.x1+1, fy, room.z1+1, "crafting_table");
      place(ctx, room.x1+2, fy, room.z1+1, "smithing_table");
      place(ctx, room.x1+1, fy, room.z1+2, "grindstone");
      place(ctx, room.x2-1, fy, room.z1+1, "anvil");
      place(ctx, cx, fy+2, cz, "lantern");
      break;
    case "bedroom1":
    case "bedroom2":
      place(ctx, room.x2-2, fy, room.z1+1, "red_bed");
      place(ctx, room.x2-1, fy, room.z1+1, "red_bed");
      place(ctx, room.x2-2, fy,   room.z1+2, mat.slab);
      place(ctx, room.x2-2, fy+1, room.z1+2, "torch");
      place(ctx, room.x1+1, fy, room.z2-1, "barrel");
      place(ctx, cx, fy+2, cz, "lantern");
      break;
    case "library":
      for (let x = room.x1+1; x <= room.x2-1; x++) {
        place(ctx, x, fy,   room.z1+1, "bookshelf");
        place(ctx, x, fy+1, room.z1+1, "bookshelf");
        place(ctx, x, fy,   room.z2-1, "bookshelf");
        place(ctx, x, fy+1, room.z2-1, "bookshelf");
      }
      place(ctx, cx, fy, cz, "enchanting_table");
      place(ctx, cx, fy+2, cz, "sea_lantern");
      break;
    case "study":
      place(ctx, room.x1+1, fy, room.z1+1, "lectern");
      place(ctx, room.x2-1, fy, room.z1+1, "bookshelf");
      place(ctx, cx, fy+2, cz, "lantern");
      break;
    case "bathroom":
      place(ctx, room.x1+1, fy, room.z1+1, "cauldron");
      place(ctx, cx, fy+2, cz, "torch");
      break;
    case "hallway":
      place(ctx, cx, fy+2, cz, "lantern");
      break;
  }
}

// ─────────────────────────────────────────────
// Tetto a capanna con scalini
// Layer 0 (base): scalini rivolti verso l'esterno
// Layer N (colmo): blocco pieno + cresta decorativa
//
//   Sezione trasversale (vista dal lato Z):
//
//        [roof]        <- colmo
//      [S]    [S]      <- scalini layer N-1
//    [S]        [S]    <- scalini layer N-2
//  [S]            [S]  <- scalini layer 0 (base)
//  ════════════════    <- cima muri
// ─────────────────────────────────────────────
function buildRoof(
  ctx: BuildContext,
  roofY: number,
  totalW: number,
  totalD: number,
  style: StyleName,
  mat: typeof STYLE_MATERIALS[StyleName]
): void {

  if (style === "modern") {
    // Tetto piatto + cornice in pillar
    fill(ctx, 0, roofY, 0, totalW-1, roofY, totalD-1, mat.roof);
    for (let x = 0; x < totalW; x++) {
      place(ctx, x, roofY+1, 0,        mat.pillar);
      place(ctx, x, roofY+1, totalD-1, mat.pillar);
    }
    for (let z = 0; z < totalD; z++) {
      place(ctx, 0,        roofY+1, z, mat.pillar);
      place(ctx, totalW-1, roofY+1, z, mat.pillar);
    }
    return;
  }

  // ── Tetto a capanna con scalini (villaggio e medievale) ──
  const ridgeBlock = style === "medieval" ? "cobblestone_wall" : "oak_fence";
  const halfW = Math.floor(totalW / 2);

  for (let layer = 0; layer <= halfW; layer++) {
    const y  = roofY + layer;
    const lx = layer;               // lato sinistro
    const rx = totalW - 1 - layer;  // lato destro

    for (let z = 0; z <= totalD - 1; z++) {
      if (lx === rx) {
        // Colmo centrale
        place(ctx, lx, y,   z, mat.roof);
        place(ctx, lx, y+1, z, ridgeBlock);
      } else {
        // Lato sinistro: scalino rivolto verso est (+X) = direction 0
        placeStair(ctx, lx, y, z, mat.roofStair, 0);
        // Lato destro: scalino rivolto verso ovest (-X) = direction 1
        placeStair(ctx, rx, y, z, mat.roofStair, 1);
      }
    }

    // Timpani: riempimento pieno su fronte e retro
    for (let ty = roofY; ty <= y; ty++) {
      place(ctx, lx, ty, 0,          mat.roof);
      place(ctx, lx, ty, totalD - 1, mat.roof);
      if (lx !== rx) {
        place(ctx, rx, ty, 0,          mat.roof);
        place(ctx, rx, ty, totalD - 1, mat.roof);
      }
    }
  }

  // Merli medievali
  if (style === "medieval") {
    for (let x = 0; x < totalW; x += 2) {
      place(ctx, x, roofY, 0,        "cobblestone");
      place(ctx, x, roofY, totalD-1, "cobblestone");
    }
  }
}

// ─────────────────────────────────────────────
// Scale tra piani
// ─────────────────────────────────────────────
function buildStairs(ctx: BuildContext, baseY: number, totalW: number, totalD: number, mat: typeof STYLE_MATERIALS[StyleName]): void {
  const sx = totalW - 3;
  const sz = totalD - 4;
  for (let i = 0; i < 4; i++)
    place(ctx, sx, baseY+i+1, sz+i, mat.stair);
  place(ctx, sx, baseY+5, sz+3, "air");
  place(ctx, sx, baseY+5, sz+4, "air");
}

// ─────────────────────────────────────────────
// ENTRY POINT
// ─────────────────────────────────────────────
export async function cmdHouseForm(player: Player): Promise<void> {

  const styleResult = await new ActionFormData()
    .title("Casa - Stile")
    .body("Scegli lo stile:")
    .button("Villaggio")
    .button("Medievale")
    .button("Moderna")
    .show(player);

  if (styleResult.canceled || styleResult.selection === undefined) return;
  const styleNames: StyleName[] = ["village", "medieval", "modern"];
  const style = styleNames[styleResult.selection];
  const mat = STYLE_MATERIALS[style];

  const sizeResult = await new ActionFormData()
    .title("Casa - Dimensioni")
    .body("Scegli la dimensione della pianta:")
    .button("Piccola (12x10)")
    .button("Media (18x14)")
    .button("Grande (24x18)")
    .show(player);

  if (sizeResult.canceled || sizeResult.selection === undefined) return;
  const sizes = [{ w:12,d:10 }, { w:18,d:14 }, { w:24,d:18 }];
  const { w: totalW, d: totalD } = sizes[sizeResult.selection];
  const wallH = style === "medieval" ? 5 : 4;

  const floorsResult = await new ActionFormData()
    .title("Casa - Piani")
    .body("Quanti piani?")
    .button("1 Piano")
    .button("2 Piani")
    .button("3 Piani")
    .show(player);

  if (floorsResult.canceled || floorsResult.selection === undefined) return;
  const numFloors = floorsResult.selection + 1;

  let groundForm = new ModalFormData().title("Piano Terra - Stanze");
  for (const r of GROUND_ROOMS)
    groundForm = groundForm.toggle(r.label, r.defaultOn);

  const groundResult = await groundForm.show(player);
  if (groundResult.canceled || !groundResult.formValues) return;

  const selectedGround = GROUND_ROOMS
    .filter((_, i) => groundResult.formValues![i] === true)
    .map(r => r.id);

  if (selectedGround.length === 0) {
    player.sendMessage("§cSeleziona almeno una stanza per il piano terra!");
    return;
  }

  const upperSelectedPerFloor: string[][] = [];
  for (let f = 1; f < numFloors; f++) {
    let upperForm = new ModalFormData().title(`Piano ${f+1} - Stanze`);
    for (const r of UPPER_ROOMS)
      upperForm = upperForm.toggle(r.label, r.defaultOn);

    const upperResult = await upperForm.show(player);
    if (upperResult.canceled || !upperResult.formValues) return;

    const selected = UPPER_ROOMS
      .filter((_, i) => upperResult.formValues![i] === true)
      .map(r => r.id);
    upperSelectedPerFloor.push(selected.length > 0 ? selected : ["bedroom1"]);
  }

  // Posizione davanti al giocatore
  const facingIdx = getFacingDirectionIndex(player);
  const px = Math.floor(player.location.x);
  const py = Math.floor(player.location.y);
  const pz = Math.floor(player.location.z);
  const FORWARD = 3;
  const fwdOffsets = [
    { dx: 0,        dz: -FORWARD },
    { dx: 0,        dz:  FORWARD },
    { dx:  FORWARD, dz: 0        },
    { dx: -FORWARD, dz: 0        },
  ];
  const fwd = facingIdx <= 3 ? fwdOffsets[facingIdx] : fwdOffsets[1];

  const ctx: BuildContext = {
    player,
    ox: px + fwd.dx - Math.floor(totalW / 2),
    oy: py,
    oz: pz + fwd.dz - Math.floor(totalD / 2),
    style,
  };

  // Piano terra
  buildFloor(ctx, 0, wallH, totalW, totalD, layoutRooms(selectedGround, totalW-2, totalD-2), mat);

  // Piani superiori + scale
  for (let f = 1; f < numFloors; f++) {
    const floorY = f * (wallH + 1);
    buildFloor(ctx, floorY, wallH, totalW, totalD, layoutRooms(upperSelectedPerFloor[f-1], totalW-2, totalD-2), mat);
    buildStairs(ctx, (f-1) * (wallH+1), totalW, totalD, mat);
  }

  // Tetto
  buildRoof(ctx, numFloors * (wallH+1), totalW, totalD, style, mat);

  const styleLabel = style === "village" ? "Villaggio" : style === "medieval" ? "Medievale" : "Moderna";
  player.sendMessage([
    `§a✓ Casa ${styleLabel} generata!`,
    `§7Piani: §f${numFloors}  §7Base: §f${totalW}x${totalD}`,
    `§7Posizione: §f(${ctx.ox}, ${ctx.oy}, ${ctx.oz})`,
  ].join("\n"));
}
