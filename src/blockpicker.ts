// blockpicker.ts
// UI visuale per scegliere il blocco da usare con //set

import { Player } from "@minecraft/server";
import { ModalFormData, ActionFormData } from "@minecraft/server-ui";

// ─────────────────────────────────────────────
// Catalogo blocchi per categoria
// Nota: le ActionFormData non supportano emoji,
// usiamo i §color codes di Minecraft
// ─────────────────────────────────────────────
export const BLOCK_CATEGORIES: Record<string, string[]> = {
  "§7[ §fPietra & Roccia §7]": [
    "stone", "cobblestone", "mossy_cobblestone", "smooth_stone",
    "stone_bricks", "mossy_stone_bricks", "cracked_stone_bricks",
    "chiseled_stone_bricks", "deepslate", "cobbled_deepslate",
    "deepslate_bricks", "deepslate_tiles", "granite", "diorite", "andesite",
    "polished_granite", "polished_diorite", "polished_andesite",
    "obsidian", "crying_obsidian", "bedrock", "gravel"
  ],
  "§7[ §6Terra & Sabbia §7]": [
    "dirt", "grass_block", "podzol", "mycelium", "rooted_dirt",
    "coarse_dirt", "mud",
    "sand", "red_sand", "sandstone", "red_sandstone",
    "smooth_sandstone", "smooth_red_sandstone",
    "chiseled_sandstone", "chiseled_red_sandstone",
    "clay", "soul_sand", "soul_soil", "snow", "ice", "packed_ice", "blue_ice"
  ],
  "§7[ §aLegno & Piante §7]": [
    "oak_log", "spruce_log", "birch_log", "jungle_log",
    "acacia_log", "dark_oak_log", "mangrove_log", "cherry_log",
    "oak_planks", "spruce_planks", "birch_planks", "jungle_planks",
    "acacia_planks", "dark_oak_planks", "mangrove_planks", "cherry_planks",
    "oak_leaves", "spruce_leaves", "birch_leaves", "jungle_leaves",
    "acacia_leaves", "dark_oak_leaves",
    "grass", "fern", "dead_bush", "cactus", "bamboo", "sugar_cane"
  ],
  "§7[ §cMattoni & Ceramica §7]": [
    "bricks",
    "nether_bricks", "red_nether_bricks", "cracked_nether_bricks",
    "chiseled_nether_bricks",
    "prismarine", "prismarine_bricks", "dark_prismarine",
    "terracotta",
    "white_terracotta", "orange_terracotta", "magenta_terracotta",
    "light_blue_terracotta", "yellow_terracotta", "lime_terracotta",
    "pink_terracotta", "gray_terracotta", "light_gray_terracotta",
    "cyan_terracotta", "purple_terracotta", "blue_terracotta",
    "brown_terracotta", "green_terracotta", "red_terracotta", "black_terracotta"
  ],
  "§7[ §eLana & Cemento §7]": [
    "white_wool", "orange_wool", "magenta_wool", "light_blue_wool",
    "yellow_wool", "lime_wool", "pink_wool", "gray_wool",
    "light_gray_wool", "cyan_wool", "purple_wool", "blue_wool",
    "brown_wool", "green_wool", "red_wool", "black_wool",
    "white_concrete", "orange_concrete", "magenta_concrete", "light_blue_concrete",
    "yellow_concrete", "lime_concrete", "pink_concrete", "gray_concrete",
    "light_gray_concrete", "cyan_concrete", "purple_concrete", "blue_concrete",
    "brown_concrete", "green_concrete", "red_concrete", "black_concrete"
  ],
  "§7[ §bMinerali & Metalli §7]": [
    "coal_ore", "iron_ore", "copper_ore", "gold_ore",
    "redstone_ore", "lapis_ore", "diamond_ore", "emerald_ore",
    "deepslate_coal_ore", "deepslate_iron_ore", "deepslate_copper_ore",
    "deepslate_gold_ore", "deepslate_redstone_ore", "deepslate_lapis_ore",
    "deepslate_diamond_ore", "deepslate_emerald_ore",
    "iron_block", "gold_block", "diamond_block", "emerald_block",
    "lapis_block", "redstone_block", "copper_block", "netherite_block",
    "raw_iron_block", "raw_gold_block", "raw_copper_block"
  ],
  "§7[ §fVetro & Luce §7]": [
    "glass", "tinted_glass",
    "white_stained_glass", "orange_stained_glass", "magenta_stained_glass",
    "light_blue_stained_glass", "yellow_stained_glass", "lime_stained_glass",
    "pink_stained_glass", "gray_stained_glass", "light_gray_stained_glass",
    "cyan_stained_glass", "purple_stained_glass", "blue_stained_glass",
    "brown_stained_glass", "green_stained_glass", "red_stained_glass",
    "black_stained_glass",
    "glowstone", "sea_lantern", "shroomlight", "lantern", "soul_lantern",
    "redstone_lamp", "beacon"
  ],
  "§7[ §4Nether & End §7]": [
    "netherrack", "basalt", "smooth_basalt",
    "blackstone", "polished_blackstone", "polished_blackstone_bricks",
    "gilded_blackstone", "magma", "nether_wart_block", "warped_wart_block",
    "crimson_planks", "warped_planks", "crimson_stem", "warped_stem",
    "end_stone", "end_stone_bricks", "purpur_block", "purpur_pillar"
  ],
  "§7[ §dSpeciali §7]": [
    "air", "barrier", "structure_void",
    "slime", "honey_block", "dried_kelp_block",
    "sponge", "wet_sponge", "tnt",
    "bookshelf", "chiseled_bookshelf",
    "crafting_table", "furnace", "chest"
  ],
};

export const ALL_CATEGORY_NAMES = Object.keys(BLOCK_CATEGORIES);

// ─────────────────────────────────────────────
// Step 1: scelta categoria
// ─────────────────────────────────────────────
export async function openBlockPicker(
  player: Player,
  onSelected: (blockId: string) => void
): Promise<void> {
  const categoryForm = new ActionFormData()
    .title("§6WorldEdit - Scegli categoria")
    .body("§7Seleziona una categoria di blocchi:");

  for (const cat of ALL_CATEGORY_NAMES) {
    categoryForm.button(cat);
  }
  categoryForm.button("§f+ Digita manualmente");

  const catResult = await categoryForm.show(player);
  if (catResult.canceled || catResult.selection === undefined) return;

  if (catResult.selection === ALL_CATEGORY_NAMES.length) {
    await openManualInput(player, onSelected);
    return;
  }

  const selectedCategory = ALL_CATEGORY_NAMES[catResult.selection];
  await openBlockList(player, selectedCategory, onSelected);
}

// ─────────────────────────────────────────────
// Step 2: scelta blocco dalla categoria
// ─────────────────────────────────────────────
async function openBlockList(
  player: Player,
  category: string,
  onSelected: (blockId: string) => void
): Promise<void> {
  const blocks = BLOCK_CATEGORIES[category];

  const blockForm = new ActionFormData()
    .title(`§6WorldEdit - Blocco`)
    .body(`§7Categoria: ${category}\n§7Seleziona il blocco:`);

  for (const block of blocks) {
    blockForm.button(`§f${block}`);
  }
  blockForm.button("§7<- Torna alle categorie");

  const blockResult = await blockForm.show(player);
  if (blockResult.canceled || blockResult.selection === undefined) return;

  if (blockResult.selection === blocks.length) {
    await openBlockPicker(player, onSelected);
    return;
  }

  const selectedBlock = blocks[blockResult.selection];
  onSelected(`minecraft:${selectedBlock}`);
}

// ─────────────────────────────────────────────
// Step 3 (alternativo): inserimento manuale
// ─────────────────────────────────────────────
async function openManualInput(
  player: Player,
  onSelected: (blockId: string) => void
): Promise<void> {
  const form = new ModalFormData()
    .title("§6WorldEdit - Blocco manuale")
    .textField(
      "§7Nome blocco (es. stone, oak_log, glass...)",
      "stone"
    );

  const result = await form.show(player);
  if (result.canceled || !result.formValues) return;

  const input = (result.formValues[0] as string).trim();
  if (!input) return;

  const blockId = input.includes(":") ? input : `minecraft:${input}`;
  onSelected(blockId);
}
