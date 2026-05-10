// scripts/package.js
// Confeziona il behavior pack come .mcpack distribuibile.
// Output: dist/WorldEdit-Bedrock-<version>.mcpack

import { existsSync, mkdirSync, rmSync, readFileSync, statSync, writeFileSync, readdirSync, renameSync } from "fs";
import { join, dirname, relative, sep } from "path";
import { fileURLToPath } from "url";
import { spawnSync } from "child_process";

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);
const ROOT       = dirname(__dirname);
const BP_DIR     = join(ROOT, "worldedit-bp");
const DIST_DIR   = join(ROOT, "dist");

// Leggi versione dal manifest
const manifest = JSON.parse(readFileSync(join(BP_DIR, "manifest.json"), "utf-8"));
const versionStr = manifest.header.version.join(".");
const packName   = `WorldEdit-Bedrock-v${versionStr}`;
const outFile    = join(DIST_DIR, `${packName}.mcpack`);

// Sanity check sul manifest: UUID di test non vanno bene per la distribuzione
const PLACEHOLDER_UUIDS = [
  "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "b2c3d4e5-f6a7-8901-bcde-f12345678901",
];
const hasPlaceholderUuid =
  PLACEHOLDER_UUIDS.includes(manifest.header.uuid) ||
  manifest.modules.some(m => PLACEHOLDER_UUIDS.includes(m.uuid));
if (hasPlaceholderUuid) {
  console.warn("⚠️  Il manifest contiene UUID placeholder (a1b2c3d4-... / b2c3d4e5-...).");
  console.warn("   Per distribuirlo davvero genera UUID v4 univoci da https://www.uuidgenerator.net");
  console.warn("   altrimenti rischi conflitti con altri pack.\n");
}

// Verifica che il behavior pack sia stato buildato (scripts/main.js esiste)
if (!existsSync(join(BP_DIR, "scripts", "main.js"))) {
  console.error("❌ scripts/main.js non trovato in worldedit-bp/. Esegui prima: npm run build");
  process.exit(1);
}

// Pulisci e ricrea dist/
if (existsSync(outFile)) rmSync(outFile);
if (!existsSync(DIST_DIR)) mkdirSync(DIST_DIR, { recursive: true });

console.log(`📦 Confezionamento ${packName}.mcpack...`);
console.log(`   Sorgente: ${BP_DIR}`);
console.log(`   Output:   ${outFile}\n`);

// Zippa con PowerShell su Windows, "zip" altrove
const isWin = process.platform === "win32";

let r;
if (isWin) {
  // Compress-Archive accetta solo estensione .zip → creiamo .zip e poi rinominiamo
  const tmpZip = outFile.replace(/\.mcpack$/, ".zip");
  if (existsSync(tmpZip)) rmSync(tmpZip);
  const psCmd = `Compress-Archive -Path '${BP_DIR}\\*' -DestinationPath '${tmpZip}' -Force`;
  r = spawnSync("powershell", ["-NoProfile", "-Command", psCmd], { stdio: "inherit" });
  if (r.status === 0) renameSync(tmpZip, outFile);
} else {
  r = spawnSync("zip", ["-rq", outFile, "."], { cwd: BP_DIR, stdio: "inherit" });
}

if (r.status !== 0) {
  console.error(`❌ Zip fallito (exit ${r.status}).`);
  process.exit(r.status ?? 1);
}

const size = statSync(outFile).size;
console.log(`✅ Pacchetto creato: ${outFile}`);
console.log(`   Dimensione: ${(size / 1024).toFixed(1)} KB`);

// Conta strutture incluse
const structDir = join(BP_DIR, "scripts", "structures");
const numStructures = existsSync(structDir)
  ? readdirSync(structDir).filter(f => f.endsWith(".js") && f !== "index.js").length
  : 0;
console.log(`   Strutture incluse: ${numStructures}`);

console.log(`\n📤 Distribuzione:`);
console.log(`   • Manda il file .mcpack al destinatario.`);
console.log(`   • Doppio click sul file → Minecraft Bedrock lo importa.`);
console.log(`   • Nel mondo: Impostazioni → Behavior Packs → "WorldEdit Bedrock" → Attiva.`);
console.log(`   • Abilita "Beta APIs" nelle impostazioni Sperimentali del mondo.`);
