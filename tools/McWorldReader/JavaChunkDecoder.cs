// JavaChunkDecoder.cs
// Decodifica i chunk di Minecraft Java Edition dal formato NBT Anvil.
// Richiede fNbt 1.0.0+ per il supporto a TAG_Long_Array (tipo 12).

using fNbt;

namespace McWorldReader;

public static class JavaChunkDecoder
{
    public static List<BlockEntry> DecodeChunk(NbtCompound root, int chunkX, int chunkZ)
    {
        var results = new List<BlockEntry>();

        NbtCompound chunkData = root;
        if (root.TryGet("Level", out NbtCompound? levelTag) && levelTag != null)
            chunkData = levelTag;

        NbtList? sections = null;
        if (chunkData.TryGet("sections", out NbtList? s1) && s1 != null) sections = s1;
        else if (chunkData.TryGet("Sections", out NbtList? s2) && s2 != null) sections = s2;

        if (sections == null) return results;

        foreach (var sectionTag in sections)
        {
            if (sectionTag is not NbtCompound section) continue;

            int sectionY;
            if (section.TryGet("Y", out NbtByte? yByte) && yByte != null)
                sectionY = (sbyte)yByte.Value;
            else if (section.TryGet("Y", out NbtInt? yInt) && yInt != null)
                sectionY = yInt.Value;
            else continue;

            NbtList? palette = null;
            long[]? data = null;

            if (section.TryGet("block_states", out NbtCompound? bs) && bs != null)
            {
                // 1.18+ format
                if (bs.TryGet("palette", out NbtList? p) && p != null) palette = p;
                data = ReadLongArray(bs, "data");
            }
            else
            {
                // Legacy format
                if (section.TryGet("Palette", out NbtList? p) && p != null) palette = p;
                data = ReadLongArray(section, "BlockStates");
            }

            if (palette == null) continue;

            var paletteEntries = new List<(string Name, string? States)>();
            foreach (var entry in palette)
            {
                if (entry is not NbtCompound pEntry) continue;
                string name = pEntry.TryGet("Name", out NbtString? nameTag) && nameTag != null
                    ? nameTag.Value : "minecraft:air";

                string? statesJson = null;
                if (pEntry.TryGet("Properties", out NbtCompound? props) && props != null && props.Count > 0)
                    statesJson = SerializeJavaStates(props);

                paletteEntries.Add((name, statesJson));
            }

            if (paletteEntries.Count == 0) continue;

            // Palette con un solo blocco: tutto uguale, niente data array
            if (paletteEntries.Count == 1)
            {
                if (paletteEntries[0].Name == "minecraft:air") continue;
                int worldY = sectionY * 16;
                for (int x = 0; x < 16; x++)
                for (int y = 0; y < 16; y++)
                for (int z = 0; z < 16; z++)
                    results.Add(new BlockEntry(chunkX*16+x, worldY+y, chunkZ*16+z,
                        paletteEntries[0].Name, paletteEntries[0].States));
                continue;
            }

            if (data == null) continue;

            int bitsPerBlock = Math.Max(4, (int)Math.Ceiling(Math.Log2(paletteEntries.Count)));
            int[] indices = DecodeBitPacked(data, bitsPerBlock);

            int worldYBase = sectionY * 16;
            for (int i = 0; i < Math.Min(4096, indices.Length); i++)
            {
                int pIdx = indices[i];
                if (pIdx < 0 || pIdx >= paletteEntries.Count) continue;

                var (name, states) = paletteEntries[pIdx];
                if (name == "minecraft:air") continue;

                // Java: indice = y*256 + z*16 + x
                int bx = i & 0xF;
                int bz = (i >> 4) & 0xF;
                int by = (i >> 8) & 0xF;

                results.Add(new BlockEntry(
                    chunkX * 16 + bx,
                    worldYBase + by,
                    chunkZ * 16 + bz,
                    name, states));
            }
        }

        return results;
    }

    // fNbt 1.0.0 supporta NbtLongArray nativamente (TAG tipo 12)
    private static long[]? ReadLongArray(NbtCompound compound, string key)
    {
        if (!compound.Contains(key)) return null;
        var tag = compound[key];
        if (tag is NbtLongArray la) return la.Value;
        return null;
    }

    // Decodifica bit-packing Java Edition
    // I valori non sono a cavallo tra i long (ogni long e' indipendente)
    private static int[] DecodeBitPacked(long[] data, int bitsPerBlock)
    {
        var indices = new int[4096];
        int valuesPerLong = 64 / bitsPerBlock;
        long mask = (1L << bitsPerBlock) - 1;

        for (int i = 0; i < 4096; i++)
        {
            int longIdx = i / valuesPerLong;
            int bitIdx  = (i % valuesPerLong) * bitsPerBlock;
            if (longIdx >= data.Length) break;
            indices[i] = (int)((data[longIdx] >> bitIdx) & mask);
        }
        return indices;
    }

    private static string? SerializeJavaStates(NbtCompound props)
    {
        if (props.Count == 0) return null;
        var parts = new List<string>();
        foreach (var tag in props)
        {
            if (tag is not NbtString s || string.IsNullOrEmpty(tag.Name)) continue;
            string val = s.Value switch
            {
                "true"  => "true",
                "false" => "false",
                _ when int.TryParse(s.Value, out int n) => n.ToString(),
                _ => "\"" + s.Value.Replace("\"", "\\\"") + "\""
            };
            parts.Add("\"" + tag.Name + "\":" + val);
        }
        return parts.Count == 0 ? null : "{" + string.Join(",", parts) + "}";
    }
}
