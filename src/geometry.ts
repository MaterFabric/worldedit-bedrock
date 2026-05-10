// geometry.ts
// Comandi geometrici: cubo, parallelepipedo, sfera (pieni e cavi)

import { Player, BlockPermutation } from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";
import { openBlockPicker } from "./blockpicker";

const MAX_BLOCKS = 50_000;

// ─────────────────────────────────────────────
// Helper: normalizza block id
// ─────────────────────────────────────────────
function normalizeBlockId(id: string): string {
  return id.includes(":") ? id : `minecraft:${id}`;
}

// ─────────────────────────────────────────────
// Helper: risolve permutation o lancia errore leggibile
// ─────────────────────────────────────────────
function resolveBlock(player: Player, blockId: string): BlockPermutation | null {
  try {
    return BlockPermutation.resolve(blockId);
  } catch {
    player.sendMessage(`§cBlocco non valido: "${blockId}"`);
    return null;
  }
}

// ─────────────────────────────────────────────
// CUBO / PARALLELEPIPEDO
// Form: larghezza (X), altezza (Y), profondità (Z), blocco, cavo?
// Centrato sul giocatore
// ─────────────────────────────────────────────
export async function cmdCubeForm(player: Player): Promise<void> {
  const form = new ModalFormData()
    .title("§6WorldEdit - Cubo / Parallelepipedo")
    .textField("Larghezza (X)", "10")
    .textField("Altezza  (Y)", "10")
    .textField("Profondità (Z)", "10")
    .toggle("Solo guscio (cavo)", false);

  const result = await form.show(player);
  if (result.canceled || !result.formValues) return;

  const sx = Math.abs(parseInt(result.formValues[0] as string)) || 1;
  const sy = Math.abs(parseInt(result.formValues[1] as string)) || 1;
  const sz = Math.abs(parseInt(result.formValues[2] as string)) || 1;
  const hollow = result.formValues[3] as boolean;

  const volume = sx * sy * sz;
  if (volume > MAX_BLOCKS) {
    player.sendMessage(`§cTroppo grande (${volume} blocchi, max ${MAX_BLOCKS}).`);
    return;
  }

  // Scelta blocco tramite picker
  openBlockPicker(player, (blockId) => {
    const perm = resolveBlock(player, blockId);
    if (!perm) return;
    buildBox(player, sx, sy, sz, perm, hollow);
  });
}

function buildBox(
  player: Player,
  sx: number, sy: number, sz: number,
  perm: BlockPermutation,
  hollow: boolean
): void {
  const origin = {
    x: Math.floor(player.location.x) - Math.floor(sx / 2),
    y: Math.floor(player.location.y),
    z: Math.floor(player.location.z) - Math.floor(sz / 2),
  };

  const dim = player.dimension;
  let count = 0;

  for (let dx = 0; dx < sx; dx++) {
    for (let dy = 0; dy < sy; dy++) {
      for (let dz = 0; dz < sz; dz++) {
        // Se cavo: piazza solo se siamo sul bordo
        if (hollow) {
          const onBorder =
            dx === 0 || dx === sx - 1 ||
            dy === 0 || dy === sy - 1 ||
            dz === 0 || dz === sz - 1;
          if (!onBorder) continue;
        }

        try {
          dim.getBlock({
            x: origin.x + dx,
            y: origin.y + dy,
            z: origin.z + dz,
          })?.setPermutation(perm);
          count++;
        } catch { /* chunk non caricato */ }
      }
    }
  }

  const shape = hollow ? "guscio" : "pieno";
  player.sendMessage(
    `§a${hollow ? "Guscio" : "Cubo/Box"} §e${sx}x${sy}x${sz} §a(${shape}): ${count} blocchi piazzati.`
  );
}

// ─────────────────────────────────────────────
// SFERA
// Form: raggio, blocco, cava?
// Centrata sul giocatore
// ─────────────────────────────────────────────
export async function cmdSphereForm(player: Player): Promise<void> {
  const form = new ModalFormData()
    .title("§6WorldEdit - Sfera")
    .textField("Raggio (blocchi)", "5")
    .toggle("Solo guscio (cava)", false);

  const result = await form.show(player);
  if (result.canceled || !result.formValues) return;

  const radius = Math.abs(parseInt(result.formValues[0] as string)) || 1;
  const hollow = result.formValues[1] as boolean;

  // Stima volume sfera: (4/3)*pi*r^3
  const approxVolume = Math.ceil((4 / 3) * Math.PI * Math.pow(radius, 3));
  if (approxVolume > MAX_BLOCKS) {
    player.sendMessage(`§cTroppo grande (raggio ${radius} ≈ ${approxVolume} blocchi, max ${MAX_BLOCKS}).`);
    return;
  }

  openBlockPicker(player, (blockId) => {
    const perm = resolveBlock(player, blockId);
    if (!perm) return;
    buildSphere(player, radius, perm, hollow);
  });
}

function buildSphere(
  player: Player,
  radius: number,
  perm: BlockPermutation,
  hollow: boolean
): void {
  const cx = Math.floor(player.location.x);
  const cy = Math.floor(player.location.y) + radius; // centro in alto rispetto ai piedi
  const cz = Math.floor(player.location.z);

  const dim = player.dimension;
  let count = 0;
  const r2 = radius * radius;
  const r2inner = (radius - 1) * (radius - 1);

  for (let dx = -radius; dx <= radius; dx++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const dist2 = dx * dx + dy * dy + dz * dz;

        if (dist2 > r2) continue; // fuori dalla sfera

        // Se cava: escludi l'interno
        if (hollow && dist2 <= r2inner) continue;

        try {
          dim.getBlock({ x: cx + dx, y: cy + dy, z: cz + dz })
            ?.setPermutation(perm);
          count++;
        } catch { /* chunk non caricato */ }
      }
    }
  }

  const shape = hollow ? "cava" : "piena";
  player.sendMessage(
    `§aSfera §e(raggio ${radius}, ${shape})§a: ${count} blocchi piazzati.`
  );
}

// ─────────────────────────────────────────────
// CILINDRO
// Form: raggio, altezza, blocco, cavo?
// Centrato sul giocatore
// ─────────────────────────────────────────────
export async function cmdCylinderForm(player: Player): Promise<void> {
  const form = new ModalFormData()
    .title("§6WorldEdit - Cilindro")
    .textField("Raggio (blocchi)", "5")
    .textField("Altezza (blocchi)", "10")
    .toggle("Solo guscio (cavo)", false);

  const result = await form.show(player);
  if (result.canceled || !result.formValues) return;

  const radius = Math.abs(parseInt(result.formValues[0] as string)) || 1;
  const height = Math.abs(parseInt(result.formValues[1] as string)) || 1;
  const hollow = result.formValues[2] as boolean;

  const approxVolume = Math.ceil(Math.PI * radius * radius * height);
  if (approxVolume > MAX_BLOCKS) {
    player.sendMessage(`§cTroppo grande (≈ ${approxVolume} blocchi, max ${MAX_BLOCKS}).`);
    return;
  }

  openBlockPicker(player, (blockId) => {
    const perm = resolveBlock(player, blockId);
    if (!perm) return;
    buildCylinder(player, radius, height, perm, hollow);
  });
}

function buildCylinder(
  player: Player,
  radius: number,
  height: number,
  perm: BlockPermutation,
  hollow: boolean
): void {
  const cx = Math.floor(player.location.x);
  const cy = Math.floor(player.location.y);
  const cz = Math.floor(player.location.z);

  const dim = player.dimension;
  let count = 0;
  const r2 = radius * radius;
  const r2inner = (radius - 1) * (radius - 1);

  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      const dist2 = dx * dx + dz * dz;

      if (dist2 > r2) continue;
      if (hollow && dist2 <= r2inner) continue;

      for (let dy = 0; dy < height; dy++) {
        try {
          dim.getBlock({ x: cx + dx, y: cy + dy, z: cz + dz })
            ?.setPermutation(perm);
          count++;
        } catch { /* chunk non caricato */ }
      }
    }
  }

  const shape = hollow ? "cavo" : "pieno";
  player.sendMessage(
    `§aCilindro §e(raggio ${radius}, altezza ${height}, ${shape})§a: ${count} blocchi piazzati.`
  );
}
