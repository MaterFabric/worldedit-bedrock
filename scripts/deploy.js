// scripts/deploy.js
// Copia il behavior pack nella cartella di Minecraft Bedrock

import { cpSync, existsSync, mkdirSync, rmSync } from "fs";
import { join } from "path";
import { homedir } from "os";

const PACK_NAME = "worldedit-bp";
const SOURCE = join(process.cwd(), PACK_NAME);

const HOME = homedir();

const CANDIDATES = [
  join(HOME, "AppData", "Roaming", "Minecraft Bedrock", "Users", "Shared", "games", "com.mojang"),
  join(HOME, "AppData", "Roaming", "Minecraft Bedrock", "games", "com.mojang"),
  join(HOME, "AppData", "Local", "Packages", "Microsoft.MinecraftUWP_8wekyb3d8bbwe", "LocalState", "games", "com.mojang"),
  join(HOME, "AppData", "Local", "Packages", "Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe", "LocalState", "games", "com.mojang"),
];

function findMojangBase() {
  for (const candidate of CANDIDATES) {
    if (existsSync(candidate)) {
      console.log(`📂 Trovata cartella Minecraft: ${candidate}`);
      return candidate;
    }
  }
  return null;
}

console.log(`\n🎮 WorldEdit Bedrock - Deploy\n`);
console.log(`Sorgente : ${SOURCE}`);

if (!existsSync(SOURCE)) {
  console.error(`❌ Cartella sorgente non trovata: ${SOURCE}`);
  console.error(`   Esegui prima: npm run build`);
  process.exit(1);
}

const MC_BASE = findMojangBase();
if (!MC_BASE) {
  console.error(`❌ Nessuna cartella Minecraft trovata. Percorsi provati:`);
  CANDIDATES.forEach(c => console.error(`   - ${c}`));
  process.exit(1);
}

const DEV_BP = join(MC_BASE, "development_behavior_packs");
const DEST   = join(DEV_BP, PACK_NAME);

console.log(`Dest     : ${DEST}\n`);

if (!existsSync(DEV_BP)) {
  mkdirSync(DEV_BP, { recursive: true });
  console.log(`📁 Creata cartella: ${DEV_BP}`);
}

if (existsSync(DEST)) {
  rmSync(DEST, { recursive: true, force: true });
  console.log(`🗑️  Versione precedente rimossa.`);
}

try {
  cpSync(SOURCE, DEST, { recursive: true });
  console.log(`✅ Pack deployato con successo!\n`);
  console.log(`⚠️  IMPORTANTE: /reload non basta!`);
  console.log(`   Per applicare le modifiche:`);
  console.log(`   1. Esci dal mondo`);
  console.log(`   2. Rientra nel mondo\n`);
} catch (err) {
  console.error(`❌ Errore durante la copia:`, err);
  process.exit(1);
}
