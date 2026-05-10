// TypeScriptGenerator.cs
// Genera il file .ts da usare nel generatore di case.
// Formato: palette deduplicata di [id, states?] + lista blocchi [x,y,z,paletteIdx].

namespace McWorldReader;

public static class TypeScriptGenerator
{
    public static string Generate(
        string name,
        List<BlockEntry> blocks,
        int minX, int minY, int minZ,
        int maxX, int maxY, int maxZ)
    {
        int width  = maxX - minX + 1;
        int height = maxY - minY + 1;
        int depth  = maxZ - minZ + 1;

        // Normalizza offset relativi a (0,0,0)
        var normalized = blocks
            .Select(b => new BlockEntry(b.X - minX, b.Y - minY, b.Z - minZ, b.BlockId, b.StatesJson))
            .Where(b => b.BlockId != "minecraft:air")
            .Where(b => b.X >= 0 && b.X <= (maxX - minX))
            .Where(b => b.Y >= 0 && b.Y <= (maxY - minY))
            .Where(b => b.Z >= 0 && b.Z <= (maxZ - minZ))
            .OrderBy(b => b.Y).ThenBy(b => b.Z).ThenBy(b => b.X)
            .ToList();

        // Deduplica palette: chiave = id + states
        var paletteMap = new Dictionary<string, int>();
        var paletteList = new List<(string Id, string? States)>();
        var blockIdx = new int[normalized.Count];

        for (int i = 0; i < normalized.Count; i++)
        {
            var b = normalized[i];
            string key = b.BlockId + "|" + (b.StatesJson ?? "");
            if (!paletteMap.TryGetValue(key, out int idx))
            {
                idx = paletteList.Count;
                paletteList.Add((b.BlockId, b.StatesJson));
                paletteMap[key] = idx;
            }
            blockIdx[i] = idx;
        }

        // Top blocchi per il commento
        var blockTypes = normalized
            .GroupBy(b => b.BlockId)
            .OrderByDescending(g => g.Count())
            .Take(10)
            .Select(g => $"//   {g.Key.Replace("minecraft:", "")}: {g.Count()}")
            .ToList();

        var sb = new System.Text.StringBuilder();

        sb.AppendLine($"// structures/{name}.ts");
        sb.AppendLine("// Struttura importata da McWorldReader");
        sb.AppendLine($"// Dimensioni: {width}x{height}x{depth} ({normalized.Count} blocchi non-aria, {paletteList.Count} entries palette)");
        sb.AppendLine("//");
        sb.AppendLine("// Blocchi principali:");
        foreach (var bt in blockTypes) sb.AppendLine(bt);
        sb.AppendLine();

        sb.AppendLine($"export const STRUCTURE_{name.ToUpperInvariant()}: {{");
        sb.AppendLine("  name: string;");
        sb.AppendLine("  width: number;");
        sb.AppendLine("  height: number;");
        sb.AppendLine("  depth: number;");
        sb.AppendLine("  palette: Array<[string] | [string, Record<string, boolean | number | string>]>;");
        sb.AppendLine("  blocks: [number, number, number, number][];");
        sb.AppendLine($"}} = {{");
        sb.AppendLine($"  name: \"{name}\",");
        sb.AppendLine($"  width: {width},");
        sb.AppendLine($"  height: {height},");
        sb.AppendLine($"  depth: {depth},");
        sb.AppendLine("  palette: [");
        for (int i = 0; i < paletteList.Count; i++)
        {
            var (id, states) = paletteList[i];
            string comma = i == paletteList.Count - 1 ? "" : ",";
            string entry = states == null
                ? $"[\"{id}\"]"
                : $"[\"{id}\",{states}]";
            sb.AppendLine($"    {entry}{comma}");
        }
        sb.AppendLine("  ],");
        sb.AppendLine("  blocks: [");
        for (int i = 0; i < normalized.Count; i++)
        {
            var b = normalized[i];
            string comma = i == normalized.Count - 1 ? "" : ",";
            sb.AppendLine($"    [{b.X},{b.Y},{b.Z},{blockIdx[i]}]{comma}");
        }
        sb.AppendLine("  ],");
        sb.AppendLine("};");

        return sb.ToString();
    }
}
