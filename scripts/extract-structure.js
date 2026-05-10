// scripts/extract-structure.js
// Legge il content log di Minecraft, estrae le strutture esportate via /scriptevent we:export
// e le salva come file TypeScript in src/structures/<name>.ts.
// Formato: palette deduplicata di [id, states?] + lista [x,y,z,paletteIdx]
// (compatibile con structureLoader.ts).
// Alla fine rigenera src/structures/index.ts e lancia npm run build && npm run deploy.

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from "fs";
import { join, dirname } from "path";
import { homedir } from "os";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

// ─────────────────────────────────────────────
// Path (rooted dal file dello script, non dal cwd)
// ─────────────────────────────────────────────
const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);
const PROJECT_ROOT = dirname(__dirname); // <root>/scripts/.. → <root>
const STRUCT_DIR   = join(PROJECT_ROOT, "src", "structures");

const LOG_DIR = join(homedir(), "AppData", "Roaming", "Minecraft Bedrock", "logs");

if (!existsSync(STRUCT_DIR)) {
  mkdirSync(STRUCT_DIR, { recursive: true });
  console.log(`📁 Creata cartella: ${STRUCT_DIR}`);
}

// ─────────────────────────────────────────────
// Trova il content log più recente
// ─────────────────────────────────────────────
function findLatestLog() {
  if (!existsSync(LOG_DIR)) {
    console.error(`❌ Cartella log non trovata: ${LOG_DIR}`);
    console.error("   Assicurati di aver abilitato il log dei contenuti in Minecraft:");
    console.error("   Impostazioni → Creatore → Abilita file registro dei contenuti");
    process.exit(1);
  }
  const files = readdirSync(LOG_DIR)
    .filter(f => f.startsWith("ContentLog") && f.endsWith(".txt"))
    .map(f => ({ name: f, path: join(LOG_DIR, f) }))
    .sort((a, b) => b.name.localeCompare(a.name));

  if (files.length === 0) {
    console.error("❌ Nessun ContentLog*.txt trovato.");
    process.exit(1);
  }
  return files[0].path;
}

// ─────────────────────────────────────────────
// Parsing del log: trova START/CHUNK/END.
// Bedrock può spezzare una riga lunga in più righe consecutive senza prefisso log:
// per gestirlo, catturiamo non-greedy fino al prossimo WE_EXPORT_* o EOF, poi
// rimuoviamo i newline e gli eventuali prefissi log che potessero essere finiti dentro.
// ─────────────────────────────────────────────
function cleanPayload(s) {
  return s
    .split(/\r?\n/)
    .filter(line => {
      const t = line.trim();
      if (!t) return false;
      // Scarta righe di log Bedrock:
      //   "15:47:14[Texture][inform]-..."
      //   "[2026-05-10 ...] [Scripting][info] - ..."
      if (/^\d{1,2}:\d{2}:\d{2}\[/.test(t)) return false;
      if (/^\[[^\]]+\]\s*\[[^\]]+\]/.test(t)) return false;
      return true;
    })
    .join("")
    .trim();
}

function extractStructures(logPath) {
  console.log(`\n📋 Leggo log: ${logPath}\n`);
  const content = readFileSync(logPath, "utf-8");

  const re = /WE_EXPORT_(START|CHUNK|END):([\s\S]*?)(?=WE_EXPORT_|$)/g;
  const structures = [];
  let current = null;
  let chunkErrors = 0;

  let m;
  while ((m = re.exec(content)) !== null) {
    const type = m[1];
    const payload = cleanPayload(m[2]);

    if (type === "START") {
      try { current = { header: JSON.parse(payload), blocks: [] }; }
      catch (e) { console.error(`  ⚠️  START malformato: ${e.message}`); current = null; }
    } else if (type === "CHUNK" && current) {
      try { current.blocks.push(...JSON.parse(payload)); }
      catch (e) {
        chunkErrors++;
        if (chunkErrors <= 3) console.error(`  ⚠️  CHUNK malformato (${e.message}); skippato. Payload primi 120 char: ${payload.slice(0, 120)}...`);
      }
    } else if (type === "END" && current) {
      structures.push(current);
      current = null;
    }
  }

  if (chunkErrors > 0) {
    console.error(`  ⚠️  Totale chunk skippati: ${chunkErrors}. La struttura potrebbe essere incompleta.`);
    console.error(`     Suggerimento: riduci CHUNK_SIZE in src/export.ts e ri-esporta.`);
  }
  return structures;
}

// ─────────────────────────────────────────────
// Genera il file TS in formato palette + indici
// ─────────────────────────────────────────────
function generateTS(structure) {
  const { header, blocks } = structure;
  const { name, width, height, depth } = header;

  // Deduplica palette
  const paletteMap = new Map();
  const paletteList = [];          // [{id, states?}]
  const blockIdx = new Array(blocks.length);

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.id === "minecraft:air") continue;
    const statesJson = b.states ? JSON.stringify(b.states) : "";
    const key = b.id + "|" + statesJson;
    let idx = paletteMap.get(key);
    if (idx === undefined) {
      idx = paletteList.length;
      paletteList.push({ id: b.id, states: b.states });
      paletteMap.set(key, idx);
    }
    blockIdx[i] = idx;
  }

  // Top blocchi per il commento
  const counts = new Map();
  for (const b of blocks) {
    if (b.id === "minecraft:air") continue;
    counts.set(b.id, (counts.get(b.id) ?? 0) + 1);
  }
  const top = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([id, n]) => `//   ${id.replace("minecraft:", "")}: ${n}`);

  const upper = name.toUpperCase();
  const blockLines = blocks
    .map((b, i) => b.id === "minecraft:air"
      ? null
      : `    [${b.x},${b.y},${b.z},${blockIdx[i]}]`)
    .filter(Boolean);
  const paletteLines = paletteList.map(({ id, states }) =>
    states ? `    ["${id}",${JSON.stringify(states)}]` : `    ["${id}"]`
  );

  return `// structures/${name}.ts
// Struttura esportata in-game con /scriptevent we:export
// Dimensioni: ${width}x${height}x${depth} (${blockLines.length} blocchi non-aria, ${paletteList.length} entries palette)
//
// Blocchi principali:
${top.join("\n")}

export const STRUCTURE_${upper}: {
  name: string;
  width: number;
  height: number;
  depth: number;
  palette: Array<[string] | [string, Record<string, boolean | number | string>]>;
  blocks: [number, number, number, number][];
} = {
  name: "${name}",
  width: ${width},
  height: ${height},
  depth: ${depth},
  palette: [
${paletteLines.join(",\n")}
  ],
  blocks: [
${blockLines.join(",\n")}
  ],
};
`;
}

// ─────────────────────────────────────────────
// Rigenera index.ts come barrel
// ─────────────────────────────────────────────
function regenerateIndex() {
  const names = readdirSync(STRUCT_DIR)
    .filter(f => f.endsWith(".ts") && f !== "index.ts")
    .map(f => f.slice(0, -3))
    .sort();

  const lines = [
    "// structures/index.ts",
    "// File auto-generato. Non modificare a mano.",
    "",
    ...names.map(n => `import { STRUCTURE_${n.toUpperCase()} } from "./${n}";`),
    "",
    ...names.map(n => `export { STRUCTURE_${n.toUpperCase()} } from "./${n}";`),
    "",
    "export const ALL_STRUCTURES = [",
    ...names.map(n => `  STRUCTURE_${n.toUpperCase()},`),
    "];",
    "",
  ].join("\n");

  writeFileSync(join(STRUCT_DIR, "index.ts"), lines, "utf-8");
}

// ─────────────────────────────────────────────
// Esegue npm run <script> ereditando l'output
// ─────────────────────────────────────────────
function runNpm(script) {
  console.log(`\n▶ npm run ${script}`);
  const r = spawnSync("npm", ["run", script], {
    cwd: PROJECT_ROOT, stdio: "inherit", shell: true,
  });
  if (r.status !== 0) {
    console.error(`✗ npm run ${script} fallito (exit ${r.status})`);
    process.exit(r.status ?? 1);
  }
}

// ─────────────────────────────────────────────
// Scrive una struttura, rigenera index e lancia build+deploy
// ─────────────────────────────────────────────
function processStructures(newOnes) {
  for (const s of newOnes) {
    const { name, width, height, depth } = s.header;
    console.log(`  📦 "${name}" — ${width}x${height}x${depth} (${s.blocks.length} blocchi)`);
    const ts = generateTS(s);
    const outPath = join(STRUCT_DIR, `${name}.ts`);
    writeFileSync(outPath, ts, "utf-8");
    console.log(`  💾 Salvato: ${outPath}`);
  }
  regenerateIndex();
  console.log("📑 Index rigenerato.");
  runNpm("build");
  runNpm("deploy");
}

// ─────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────
const watchMode = process.argv.includes("--watch");

console.log("🔍 WorldEdit Bedrock — Estrazione strutture" + (watchMode ? " (watch mode)" : "") + "\n");

if (!watchMode) {
  const logPath = findLatestLog();
  const structures = extractStructures(logPath);

  if (structures.length === 0) {
    console.log("⚠️  Nessuna struttura trovata nel log.");
    console.log("   Assicurati di aver eseguito /scriptevent we:export in Minecraft");
    console.log("   e che il content log sia abilitato.");
    process.exit(0);
  }

  console.log(`✅ Trovate ${structures.length} struttura/e:\n`);
  processStructures(structures);
  console.log("\n✅ Fatto. Esci e rientra nel mondo (anche un altro!) per applicare.");
} else {
  // Watch mode: marco le strutture già presenti come "viste" e poi monitoro
  const seen = new Set();
  let lastLogPath = "";
  let lastLogSize = -1;
  let busy = false;

  try {
    const initial = extractStructures(findLatestLog());
    for (const s of initial) seen.add(s.header.name);
    console.log(`👀 Watch attivo. Strutture già nel log: ${seen.size} (ignorate).`);
  } catch {
    console.log(`👀 Watch attivo (nessun log iniziale).`);
  }
  console.log(`   Lancia /scriptevent we:export in Minecraft per estrarre.\n`);
  console.log(`   Ctrl+C per uscire.\n`);

  async function poll() {
    if (busy) return;
    let logPath;
    try { logPath = findLatestLog(); } catch { return; }

    let size = 0;
    try { size = (await import("fs")).statSync(logPath).size; } catch { return; }

    if (logPath === lastLogPath && size === lastLogSize) return;
    lastLogPath = logPath;
    lastLogSize = size;

    busy = true;
    try {
      const structures = extractStructures(logPath);
      const newOnes = structures.filter(s => !seen.has(s.header.name));
      if (newOnes.length > 0) {
        console.log(`\n🆕 ${newOnes.length} nuova struttura/e rilevata/e:`);
        processStructures(newOnes);
        for (const s of newOnes) seen.add(s.header.name);
        console.log(`\n✅ Pronto. Lancia altri we:export quando vuoi (watch attivo)...\n`);
      }
    } catch (e) {
      console.error(`  ⚠️  Errore poll: ${e.message}`);
    }
    busy = false;
  }

  setInterval(poll, 1500);
}
