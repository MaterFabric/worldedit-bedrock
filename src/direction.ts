// direction.ts
// Utility per calcolare la direzione in cui guarda il giocatore

import { Player } from "@minecraft/server";

export interface Direction {
  label: string;       // etichetta colorata per i form
  dx: number;
  dy: number;
  dz: number;
}

// Tutte le direzioni disponibili — ordine fisso usato nei form
export const ALL_DIRECTIONS: Direction[] = [
  { label: "Nord    (-Z)", dx:  0, dy:  0, dz: -1 },
  { label: "Sud     (+Z)", dx:  0, dy:  0, dz:  1 },
  { label: "Est     (+X)", dx:  1, dy:  0, dz:  0 },
  { label: "Ovest   (-X)", dx: -1, dy:  0, dz:  0 },
  { label: "Alto    (+Y)", dx:  0, dy:  1, dz:  0 },
  { label: "Basso   (-Y)", dx:  0, dy: -1, dz:  0 },
];

// ─────────────────────────────────────────────
// Restituisce l'indice in ALL_DIRECTIONS della
// direzione verso cui guarda il giocatore
// ─────────────────────────────────────────────
export function getFacingDirectionIndex(player: Player): number {
  const rot = player.getRotation();
  const pitch = rot.x; // negativo = su, positivo = giù
  const yaw   = ((rot.y % 360) + 360) % 360; // normalizza 0-360

  // Se guarda abbastanza in su o in giù → Alto/Basso
  if (pitch < -60) return 4; // Alto
  if (pitch >  60) return 5; // Basso

  // Direzione orizzontale dal yaw
  // Sud=0°, Ovest=90°, Nord=180°, Est=270°
  if (yaw >= 315 || yaw < 45)  return 1; // Sud
  if (yaw >= 45  && yaw < 135) return 3; // Ovest
  if (yaw >= 135 && yaw < 225) return 0; // Nord
  return 2;                               // Est
}

// ─────────────────────────────────────────────
// Costruisce le etichette per i bottoni del form,
// aggiungendo "← stai guardando qui" alla direzione attiva
// ─────────────────────────────────────────────
export function buildDirectionButtons(player: Player): string[] {
  const facingIdx = getFacingDirectionIndex(player);

  return ALL_DIRECTIONS.map((dir, i) => {
    const facing = i === facingIdx ? " <- stai guardando" : "";
    return `${dir.label}${facing}`;
  });
}
