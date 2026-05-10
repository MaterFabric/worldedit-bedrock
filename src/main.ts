// main.ts
// Entry point del WorldEdit Bedrock behavior pack

import { world, system, Player, ItemStack, EquipmentSlot, Vector3, GameMode } from "@minecraft/server";
import { setPos1, setPos2, isWandEnabled, enableWand, disableWand } from "./selection";
import { handleCommand } from "./commands";
import { ALL_STRUCTURES } from "./structures/index";

// ─────────────────────────────────────────────
// Costanti
// ─────────────────────────────────────────────
const WAND_ITEM = "minecraft:wooden_axe";

// Traccia l'ultimo tick Pos1 per evitare doppio messaggio in survival
const lastPos1Tick = new Map<string, number>();
// Traccia l'ultimo tick Pos2 per evitare messaggi ripetuti
const lastPos2Tick = new Map<string, number>();

// Helper: recupera l'item in mano principale
function getMainHandItem(player: Player): ItemStack | undefined {
  return player.getComponent("equippable")?.getEquipment(EquipmentSlot.Mainhand);
}

// Helper: dà l'ascia al giocatore se non ce l'ha già
function giveWand(player: Player): void {
  const inv = player.getComponent("inventory")?.container;
  if (!inv) return;

  // Controlla se ha già l'ascia nell'inventario
  for (let i = 0; i < inv.size; i++) {
    const item = inv.getItem(i);
    if (item?.typeId === WAND_ITEM) return; // ce l'ha già
  }

  // Aggiunge l'ascia nello slot selezionato
  const wand = new ItemStack(WAND_ITEM, 1);
  inv.addItem(wand);
}

// Helper: imposta Pos1 solo se non già fatto in questo tick
function trySetPos1(player: Player, location: Vector3): void {
  const currentTick = system.currentTick;
  const lastTick = lastPos1Tick.get(player.id) ?? -1;
  if (currentTick === lastTick) return;

  lastPos1Tick.set(player.id, currentTick);
  setPos1(player.id, location);
  player.sendMessage(
    `§aPos1 impostato: (${Math.floor(location.x)}, ${Math.floor(location.y)}, ${Math.floor(location.z)})`
  );
}

// ─────────────────────────────────────────────
// Click DESTRO su blocco con ascia → Pos2
// Solo se wand abilitato
// ─────────────────────────────────────────────
world.beforeEvents.itemUseOn.subscribe((event) => {
  const player = event.source as Player;
  if (!player || player.typeId !== "minecraft:player") return;

  const item = getMainHandItem(player);
  if (!item || item.typeId !== WAND_ITEM) return;
  if (!isWandEnabled(player.id)) return;

  // Guard: esegui solo una volta per tick
  const currentTick = system.currentTick;
  const lastTick = lastPos2Tick.get(player.id) ?? -1;
  if (currentTick === lastTick) { event.cancel = true; return; }
  lastPos2Tick.set(player.id, currentTick);

  const block = event.block;
  setPos2(player.id, block.location);
  player.sendMessage(
    `§aPos2 impostato: (${Math.floor(block.location.x)}, ${Math.floor(block.location.y)}, ${Math.floor(block.location.z)})`
  );
  event.cancel = true;
});

// ─────────────────────────────────────────────
// Click SINISTRO → Pos1 (survival)
// Solo se wand abilitato
// ─────────────────────────────────────────────
world.beforeEvents.playerBreakBlock.subscribe((event) => {
  const item = getMainHandItem(event.player);
  if (!item || item.typeId !== WAND_ITEM) return;
  if (!isWandEnabled(event.player.id)) return;

  event.cancel = true;
  trySetPos1(event.player, event.block.location);
});

// ─────────────────────────────────────────────
// Click SINISTRO → Pos1 (creativa)
// Solo se wand abilitato
// ─────────────────────────────────────────────
world.afterEvents.entityHitBlock.subscribe((event) => {
  const player = event.damagingEntity as Player;
  if (!player || player.typeId !== "minecraft:player") return;

  const item = getMainHandItem(player);
  if (!item || item.typeId !== WAND_ITEM) return;
  if (!isWandEnabled(player.id)) return;

  trySetPos1(player, event.hitBlock.location);
});

// ─────────────────────────────────────────────
// Comandi via /scriptevent we:<comando> [args]
// ─────────────────────────────────────────────
system.afterEvents.scriptEventReceive.subscribe((event) => {
  if (!event.id.startsWith("we:")) return;

  const player = event.sourceEntity as Player;
  if (!player || player.typeId !== "minecraft:player") return;

  const subCommand = event.id.slice(3);
  const args = event.message.trim();

  // Comando wand: abilita/disabilita e dà l'ascia
  if (subCommand === "wand") {
    const nowEnabled = !isWandEnabled(player.id);
    if (nowEnabled) {
      enableWand(player.id);
      giveWand(player);
      player.sendMessage([
        "§6WorldEdit §a- Wand ATTIVATO",
        "§7Tieni in mano l'§fascia di legno§7:",
        "  §fClick sinistro §7→ §aPos1",
        "  §fClick destro   §7→ §aPos2",
      ].join("\n"));
    } else {
      disableWand(player.id);
      player.sendMessage("§6WorldEdit §c- Wand DISATTIVATO");
    }
    return;
  }

  const fullCommand = args.length > 0
    ? `//${subCommand} ${args}`
    : `//${subCommand}`;

  handleCommand(player, fullCommand);
});

// ─────────────────────────────────────────────
// Messaggio di benvenuto
// ─────────────────────────────────────────────
world.afterEvents.playerSpawn.subscribe((event) => {
  if (!event.initialSpawn) return;

  system.runTimeout(() => {
    event.player.sendMessage(
      [
        "§6WorldEdit Bedrock §8v1.0 §7caricato!",
        `§7${ALL_STRUCTURES.length} struttura/e disponibili (§f/scriptevent we:load§7).`,
        "§7Digita §f/scriptevent we:wand §7per attivare lo strumento di selezione.",
        "§7Digita §f/scriptevent we:help §7per vedere tutti i comandi.",
      ].join("\n")
    );
  }, 60);
});
