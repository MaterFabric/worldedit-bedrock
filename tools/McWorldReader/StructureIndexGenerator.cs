// StructureIndexGenerator.cs
// Rigenera src/structures/index.ts come barrel di tutte le strutture nella cartella.
// Convenzione: file <name>.ts esporta una costante STRUCTURE_<UPPER>.

namespace McWorldReader;

public static class StructureIndexGenerator
{
    public static void Regenerate(string outputDir)
    {
        if (!Directory.Exists(outputDir)) return;

        var names = Directory.GetFiles(outputDir, "*.ts")
            .Select(Path.GetFileNameWithoutExtension)
            .Where(n => !string.IsNullOrEmpty(n) && n != "index")
            .OrderBy(n => n, StringComparer.Ordinal)
            .Select(n => n!)
            .ToList();

        var sb = new System.Text.StringBuilder();
        sb.AppendLine("// structures/index.ts");
        sb.AppendLine("// File auto-generato da McWorldReader. Non modificare a mano.");
        sb.AppendLine();

        foreach (var n in names)
            sb.AppendLine($"import {{ STRUCTURE_{n.ToUpperInvariant()} }} from \"./{n}\";");
        sb.AppendLine();

        foreach (var n in names)
            sb.AppendLine($"export {{ STRUCTURE_{n.ToUpperInvariant()} }} from \"./{n}\";");
        sb.AppendLine();

        sb.AppendLine("export const ALL_STRUCTURES = [");
        foreach (var n in names)
            sb.AppendLine($"  STRUCTURE_{n.ToUpperInvariant()},");
        sb.AppendLine("];");

        File.WriteAllText(Path.Combine(outputDir, "index.ts"), sb.ToString());
    }
}
