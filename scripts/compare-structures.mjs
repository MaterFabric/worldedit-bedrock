// scripts/compare-structures.mjs
// Confronta due strutture per capire se le coordinate sono ruotate/specchiate
// Uso: node scripts/compare-structures.mjs

import { readFileSync } from "fs";
import { createRequire } from "module";
import { pathToFileURL } from "url";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ─────────────────────────────────────────────────────────────────
// Carica un file .ts come testo e ne estrae la struttura con eval
// (funziona perché il formato è JSON-like)
// ─────────────────────────────────────────────────────────────────
function loadStructureTs(filePath) {
  const src = readFileSync(filePath, "utf-8");
  // Estrae l'oggetto JS dopo "= {"
  const match = src.match(/=\s*(\{[\s\S]*\})\s*;?\s*$/);
  if (!match) throw new Error(`Non riesco a parsare ${filePath}`);
  return JSON.parse(
    match[1]
      .replace(/,\s*\]/g, "]")   // trailing commas negli array
      .replace(/,\s*\}/g, "}")   // trailing commas negli oggetti
  );
}

// ─────────────────────────────────────────────────────────────────
// Statistiche su una struttura
// ─────────────────────────────────────────────────────────────────
function analyze(struct) {
  const blockCount = struct.blocks.length;
  
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  for (const [x, y, z] of struct.blocks) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }

  return { blockCount, minX, maxX, minY, maxY, minZ, maxZ,
    rangeX: maxX - minX, rangeY: maxY - minY, rangeZ: maxZ - minZ };
}

// ─────────────────────────────────────────────────────────────────
// Conta i blocchi per tipo (top 10)
// ─────────────────────────────────────────────────────────────────
function topBlocks(struct) {
  const counts = {};
  for (const [x, y, z, pIdx] of struct.blocks) {
    const id = struct.palette[pIdx][0].replace("minecraft:", "");
    counts[id] = (counts[id] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10);
}

// ─────────────────────────────────────────────────────────────────
// Confronta i blocchi di due strutture cercando trasformazioni
// Prova: identità, swap XZ, mirror X, mirror Z, swap+mirrorX, swap+mirrorZ
// ─────────────────────────────────────────────────────────────────
function tryTransformations(src, tgt) {
  // Crea un set di chiavi "x,y,z,blockId" per la struttura target
  function makeSet(struct) {
    const s = new Set();
    for (const [x, y, z, pIdx] of struct.blocks) {
      const id = struct.palette[pIdx][0];
      s.add(`${x},${y},${z},${id}`);
    }
    return s;
  }

  const tgtSet = makeSet(tgt);
  const W = src.width - 1;
  const D = src.depth - 1;

  const transforms = [
    { name: "identità",           fn: (x,y,z) => [x,       y, z      ] },
    { name: "swap XZ",            fn: (x,y,z) => [z,       y, x      ] },
    { name: "mirror X",           fn: (x,y,z) => [W-x,     y, z      ] },
    { name: "mirror Z",           fn: (x,y,z) => [x,       y, D-z    ] },
    { name: "rot 90° (x=z,z=-x)", fn: (x,y,z) => [z,       y, W-x    ] },
    { name: "rot 270°(x=-z,z=x)", fn: (x,y,z) => [D-z,     y, x      ] },
    { name: "rot 180°",           fn: (x,y,z) => [W-x,     y, D-z    ] },
    { name: "swap+mirrorX",       fn: (x,y,z) => [D-z,     y, W-x    ] },
    { name: "swap+mirrorZ",       fn: (x,y,z) => [z,       y, W-x    ] }, // rot 90 alias
    { name: "mirror Y",           fn: (x,y,z) => [x,  (src.height-1)-y, z] },
  ];

  const results = [];
  for (const t of transforms) {
    let matches = 0;
    let total = 0;
    for (const [x, y, z, pIdx] of src.blocks) {
      const id = src.palette[pIdx][0];
      const [rx, ry, rz] = t.fn(x, y, z);
      total++;
      if (tgtSet.has(`${rx},${ry},${rz},${id}`)) matches++;
    }
    const pct = ((matches / total) * 100).toFixed(1);
    results.push({ name: t.name, matches, total, pct: parseFloat(pct) });
  }

  return results.sort((a, b) => b.matches - a.matches);
}

// ─────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────
const srcPath = path.join(__dirname, "..", "src", "structures", "test_casa.ts");
const tgtPath = path.join(__dirname, "..", "src", "structures", "prova_casa.ts");

console.log("=== Confronto strutture ===\n");

let src, tgt;
try {
  src = loadStructureTs(srcPath);
  console.log(`SRC: ${srcPath.split(path.sep).pop()}`);
} catch(e) {
  console.error(`Errore caricamento src: ${e.message}`);
  process.exit(1);
}
try {
  tgt = loadStructureTs(tgtPath);
  console.log(`TGT: ${tgtPath.split(path.sep).pop()}`);
} catch(e) {
  console.error(`Errore caricamento tgt: ${e.message}`);
  process.exit(1);
}

const srcStats = analyze(src);
const tgtStats = analyze(tgt);

console.log(`\nSRC: ${src.name}`);
console.log(`  Dichiarate: ${src.width}x${src.height}x${src.depth}`);
console.log(`  Range reale: X[${srcStats.minX}..${srcStats.maxX}]=${srcStats.rangeX} Y[${srcStats.minY}..${srcStats.maxY}]=${srcStats.rangeY} Z[${srcStats.minZ}..${srcStats.maxZ}]=${srcStats.rangeZ}`);
console.log(`  Blocchi: ${srcStats.blockCount}`);

console.log(`\nTGT: ${tgt.name}`);
console.log(`  Dichiarate: ${tgt.width}x${tgt.height}x${tgt.depth}`);
console.log(`  Range reale: X[${tgtStats.minX}..${tgtStats.maxX}]=${tgtStats.rangeX} Y[${tgtStats.minY}..${tgtStats.maxY}]=${tgtStats.rangeY} Z[${tgtStats.minZ}..${tgtStats.maxZ}]=${tgtStats.rangeZ}`);
console.log(`  Blocchi: ${tgtStats.blockCount}`);

console.log(`\n--- Top blocchi SRC ---`);
for (const [id, n] of topBlocks(src)) console.log(`  ${id.padEnd(35)} ${n}`);

console.log(`\n--- Top blocchi TGT ---`);
for (const [id, n] of topBlocks(tgt)) console.log(`  ${id.padEnd(35)} ${n}`);

console.log(`\n--- Trasformazioni SRC→TGT (blocchi identici) ---`);
const transforms = tryTransformations(src, tgt);
for (const t of transforms) {
  const bar = "█".repeat(Math.round(t.pct / 5));
  console.log(`  ${t.name.padEnd(30)} ${String(t.matches).padStart(5)}/${t.total} (${String(t.pct).padStart(5)}%) ${bar}`);
}

console.log(`\n=== Prima trasformazione migliore: "${transforms[0].name}" (${transforms[0].pct}%) ===`);
