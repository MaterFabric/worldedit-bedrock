// ChunkDecoder.cs
// Decodifica i chunk di Minecraft Bedrock dal formato LevelDB
//
// Formato chiave chunk Bedrock:
//   [chunkX:4][chunkZ:4][tag:1]        → overworld
//   [chunkX:4][chunkZ:4][dim:4][tag:1] → nether/end
//
// Tag 0x2F (47) = SubChunkPrefix → dati blocchi per sotto-chunk (16x16x16)
// Il formato dei sub-chunk è versione 8 o 9:
//   [version:1][storageCount:1]
//   Per ogni storage:
//     [bitsPerBlock:1][paletteType:flag]
//     [blockIndices: ceil(4096/blocksPerWord) * 4 bytes]
//     [paletteSize:4]
//     [palette: paletteSize entries NBT]

using fNbt;

namespace McWorldReader;

public record BlockEntry(int X, int Y, int Z, string BlockId, string? StatesJson = null);

public class ChunkDecoder
{
    private const byte TAG_SUBCHUNK = 0x2F;

    /// <summary>
    /// Legge tutti i blocchi non-aria nell'area specificata dal database LevelDB
    /// </summary>
    public static List<BlockEntry> ReadArea(
        LevelDbReader db,
        int minX, int minY, int minZ,
        int maxX, int maxY, int maxZ)
    {
        var results = new List<BlockEntry>();

        // Calcola i chunk che coprono l'area (chunk = 16 blocchi)
        int chunkMinX = (int)Math.Floor(minX / 16.0);
        int chunkMaxX = (int)Math.Floor(maxX / 16.0);
        int chunkMinZ = (int)Math.Floor(minZ / 16.0);
        int chunkMaxZ = (int)Math.Floor(maxZ / 16.0);

        Console.WriteLine($"  Chunk da leggere: X[{chunkMinX}..{chunkMaxX}] Z[{chunkMinZ}..{chunkMaxZ}]");

        for (int cx = chunkMinX; cx <= chunkMaxX; cx++)
        {
            for (int cz = chunkMinZ; cz <= chunkMaxZ; cz++)
            {
                // Sub-chunk: ogni 16 blocchi in Y (Bedrock: da -4 a 19, quindi indici -4..19)
                int subMinY = (int)Math.Floor(minY / 16.0);
                int subMaxY = (int)Math.Floor(maxY / 16.0);

                for (int sy = subMinY; sy <= subMaxY; sy++)
                {
                    var key = BuildSubChunkKey(cx, cz, sy);
                    var data = db.Get(key);
                    if (data == null) continue;

                    try
                    {
                        var blocks = DecodeSubChunk(data, cx, sy, cz);
                        foreach (var b in blocks)
                        {
                            // Filtra solo i blocchi nell'area richiesta
                            if (b.X >= minX && b.X <= maxX &&
                                b.Y >= minY && b.Y <= maxY &&
                                b.Z >= minZ && b.Z <= maxZ &&
                                b.BlockId != "minecraft:air")
                            {
                                results.Add(b);
                            }
                        }
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"  ⚠️  Errore sub-chunk ({cx},{sy},{cz}): {ex.Message}");
                    }
                }
            }
        }

        return results;
    }

    // ── Costruisce la chiave LevelDB per un sub-chunk ──────────────────
    private static byte[] BuildSubChunkKey(int chunkX, int chunkZ, int subY)
    {
        // Formato: [x:4LE][z:4LE][TAG_SUBCHUNK:1][subY:1]
        var key = new byte[10];
        BitConverter.GetBytes(chunkX).CopyTo(key, 0);
        BitConverter.GetBytes(chunkZ).CopyTo(key, 4);
        key[8] = TAG_SUBCHUNK;
        key[9] = (byte)(sbyte)subY; // sub-chunk Y può essere negativo
        return key;
    }

    // ── Decodifica un sub-chunk (16x16x16 blocchi) ────────────────────
    private static List<BlockEntry> DecodeSubChunk(byte[] data, int chunkX, int subY, int chunkZ)
    {
        var results = new List<BlockEntry>();
        if (data.Length < 2) return results;

        int offset = 0;
        byte version = data[offset++];

        // Versione 8 e 9 sono le più comuni in Bedrock moderno
        if (version != 8 && version != 9)
        {
            // Versione 1: formato legacy semplice
            if (version == 1)
                return DecodeLegacySubChunk(data, chunkX, subY, chunkZ);
            return results;
        }

        // Versione 9: ha un byte aggiuntivo da saltare
        if (version == 9) offset++;

        byte storageCount = data[offset++];
        if (storageCount == 0) return results;

        // Leggi solo il primo layer (layer 0 = blocchi solidi, layer 1 = waterlogging)
        var (indices, palette) = ReadBlockStorage(data, ref offset);

        // Converti indici in blocchi.
        // Bedrock sub-chunk storage: ordine YZX (Y stride minimo).
        //   idx = (x * 16 + z) * 16 + y
        for (int x = 0; x < 16; x++)
        {
            for (int z = 0; z < 16; z++)
            {
                for (int y = 0; y < 16; y++)
                {
                    int idx = (x * 16 + z) * 16 + y;
                    if (idx >= indices.Length) continue;

                    int paletteIdx = indices[idx];
                    if (paletteIdx >= palette.Count) continue;

                    var entry = palette[paletteIdx];
                    if (entry.Name == "minecraft:air") continue;

                    int worldX = chunkX * 16 + x;
                    int worldY = subY   * 16 + y;
                    int worldZ = chunkZ * 16 + z;

                    results.Add(new BlockEntry(worldX, worldY, worldZ, entry.Name, entry.StatesJson));
                }
            }
        }

        return results;
    }

    // ── Legge un BlockStorage (indici + palette NBT) ──────────────────
    private static (int[] Indices, List<PaletteEntry> Palette) ReadBlockStorage(byte[] data, ref int offset)
    {
        byte bitsPerBlockByte = data[offset++];
        int bitsPerBlock = bitsPerBlockByte >> 1; // bit 0 = flag serialization type
        bool isRuntime = (bitsPerBlockByte & 1) != 0;

        int blocksPerWord = bitsPerBlock > 0 ? 32 / bitsPerBlock : 0;
        int wordCount = blocksPerWord > 0 ? (int)Math.Ceiling(4096.0 / blocksPerWord) : 0;

        var indices = new int[4096];

        if (bitsPerBlock == 0)
        {
            // Tutti i blocchi sono indice 0 (un solo tipo)
            Array.Fill(indices, 0);
        }
        else
        {
            int blockIdx = 0;
            for (int w = 0; w < wordCount && blockIdx < 4096; w++)
            {
                if (offset + 4 > data.Length) break;
                uint word = BitConverter.ToUInt32(data, offset);
                offset += 4;

                uint mask = bitsPerBlock < 32 ? (1u << bitsPerBlock) - 1u : 0xFFFFFFFF;
                for (int b = 0; b < blocksPerWord && blockIdx < 4096; b++)
                {
                    indices[blockIdx++] = (int)(word & mask);
                    word >>= bitsPerBlock;
                }
            }
        }

        // Leggi palette
        var palette = new List<PaletteEntry>();

        if (!isRuntime)
        {
            if (offset + 4 > data.Length) return (indices, palette);
            int paletteSize = BitConverter.ToInt32(data, offset);
            offset += 4;

            for (int i = 0; i < paletteSize; i++)
            {
                if (offset >= data.Length) break;
                try
                {
                    // Ogni entry è un tag NBT compound
                    var nbtReader = new NbtReader(new MemoryStream(data, offset, data.Length - offset), false);
                    var tag = nbtReader.ReadAsTag() as NbtCompound;

                    string blockName = "minecraft:air";
                    string? statesJson = null;
                    if (tag != null)
                    {
                        if (tag.TryGet("name", out NbtString? nameTag) && nameTag != null)
                        {
                            blockName = nameTag.Value;
                            if (!blockName.Contains(':'))
                                blockName = "minecraft:" + blockName;
                        }
                        if (tag.TryGet("states", out NbtCompound? statesTag) && statesTag != null)
                            statesJson = SerializeStates(statesTag);
                    }
                    palette.Add(new PaletteEntry(blockName, statesJson));

                    offset += (int)nbtReader.BaseStream.Position;
                }
                catch
                {
                    palette.Add(new PaletteEntry("minecraft:air", null));
                    break;
                }
            }
        }

        return (indices, palette);
    }

    // Wrapper per le entry della palette: nome + stati serializzati
    public record PaletteEntry(string Name, string? StatesJson);

    // Serializza un compound NBT di states in JSON compatibile con BlockPermutation.resolve.
    // Ritorna null se vuoto.
    private static string? SerializeStates(NbtCompound states)
    {
        if (states.Count == 0) return null;
        var entries = new List<string>();
        foreach (var tag in states)
        {
            if (string.IsNullOrEmpty(tag.Name)) continue;
            string? val = tag switch
            {
                NbtByte b   => b.Value != 0 ? "true" : "false",
                NbtShort sh => sh.Value.ToString(System.Globalization.CultureInfo.InvariantCulture),
                NbtInt i    => i.Value.ToString(System.Globalization.CultureInfo.InvariantCulture),
                NbtLong lo  => lo.Value.ToString(System.Globalization.CultureInfo.InvariantCulture),
                NbtString s => "\"" + EscapeJson(s.Value) + "\"",
                _ => null
            };
            if (val == null) continue;
            entries.Add("\"" + EscapeJson(tag.Name) + "\":" + val);
        }
        return entries.Count == 0 ? null : "{" + string.Join(",", entries) + "}";
    }

    private static string EscapeJson(string s)
    {
        var sb = new System.Text.StringBuilder(s.Length);
        foreach (char c in s)
        {
            switch (c)
            {
                case '"':  sb.Append("\\\""); break;
                case '\\': sb.Append("\\\\"); break;
                case '\n': sb.Append("\\n");  break;
                case '\r': sb.Append("\\r");  break;
                case '\t': sb.Append("\\t");  break;
                default:
                    if (c < 0x20) sb.Append($"\\u{(int)c:X4}");
                    else sb.Append(c);
                    break;
            }
        }
        return sb.ToString();
    }

    // ── Formato legacy (versione 1) ───────────────────────────────────
    private static List<BlockEntry> DecodeLegacySubChunk(byte[] data, int chunkX, int subY, int chunkZ)
    {
        var results = new List<BlockEntry>();
        if (data.Length < 1 + 4096) return results;

        // Versione 1: 4096 byte di block IDs + 2048 byte di metadata, ordine YZX
        for (int x = 0; x < 16; x++)
        {
            for (int z = 0; z < 16; z++)
            {
                for (int y = 0; y < 16; y++)
                {
                    int idx = (x * 16 + z) * 16 + y;
                    byte blockId = data[1 + idx];
                    if (blockId == 0) continue; // air

                    string name = LegacyIdToName(blockId);
                    results.Add(new BlockEntry(
                        chunkX * 16 + x,
                        subY   * 16 + y,
                        chunkZ * 16 + z,
                        name));
                }
            }
        }
        return results;
    }

    // Mappa parziale ID legacy → nome (aggiungere se necessario)
    private static string LegacyIdToName(byte id) => id switch
    {
        1  => "minecraft:stone",
        2  => "minecraft:grass_block",
        3  => "minecraft:dirt",
        4  => "minecraft:cobblestone",
        5  => "minecraft:oak_planks",
        8  => "minecraft:water",
        9  => "minecraft:water",
        10 => "minecraft:lava",
        12 => "minecraft:sand",
        13 => "minecraft:gravel",
        17 => "minecraft:oak_log",
        18 => "minecraft:oak_leaves",
        20 => "minecraft:glass",
        45 => "minecraft:bricks",
        47 => "minecraft:bookshelf",
        53 => "minecraft:oak_stairs",
        54 => "minecraft:chest",
        58 => "minecraft:crafting_table",
        59 => "minecraft:wheat",
        61 => "minecraft:furnace",
        62 => "minecraft:furnace",
        65 => "minecraft:ladder",
        67 => "minecraft:cobblestone_stairs",
        85 => "minecraft:oak_fence",
        _  => $"minecraft:unknown_{id}",
    };
}
