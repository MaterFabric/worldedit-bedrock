// Program.cs
// McWorldReader — legge mondi Minecraft (Bedrock .mcworld o Java cartella/zip)
// e genera strutture TypeScript per il behavior pack WorldEdit Bedrock.

using System.IO.Compression;
using McWorldReader;

Console.WriteLine("===========================================");
Console.WriteLine("  McWorldReader — Minecraft World Reader");
Console.WriteLine("===========================================\n");

if (args.Length == 0) { PrintUsage(); return; }

string worldPath      = args[0];
string structureName  = Path.GetFileNameWithoutExtension(worldPath)
    .ToLower().Replace("-", "_").Replace(" ", "_");
string outputDir      = Path.Combine(Directory.GetCurrentDirectory(), "src", "structures");

int? minX = null, minY = null, minZ = null;
int? maxX = null, maxY = null, maxZ = null;
bool autoDetect      = false;
bool detectBuilding  = false;
bool multi           = false;
int  clusterDistance = 5;
int  minClusterSize  = 50;
int  buildingPad     = 1;
bool listOnly        = false;
List<string> onlyTags    = new();
List<string> excludeTags = new();
int? clusterMinY = null;
bool autoClean = true;
bool autoBuild = true;

for (int i = 1; i < args.Length; i++)
{
    switch (args[i].ToLower())
    {
        case "--name":              structureName  = args[++i]; break;
        case "--output":            outputDir      = args[++i]; break;
        case "--minx":              minX = int.Parse(args[++i]); break;
        case "--miny":              minY = int.Parse(args[++i]); break;
        case "--minz":              minZ = int.Parse(args[++i]); break;
        case "--maxx":              maxX = int.Parse(args[++i]); break;
        case "--maxy":              maxY = int.Parse(args[++i]); break;
        case "--maxz":              maxZ = int.Parse(args[++i]); break;
        case "--auto":              autoDetect = true; break;
        case "--detect-building":   detectBuilding = true; break;
        case "--multi":             multi = true; break;
        case "--cluster-distance":  clusterDistance = int.Parse(args[++i]); break;
        case "--min-cluster-size":  minClusterSize  = int.Parse(args[++i]); break;
        case "--padding":           buildingPad = int.Parse(args[++i]); break;
        case "--only":              onlyTags = args[++i].Split(',', StringSplitOptions.RemoveEmptyEntries).Select(s => s.Trim().ToLowerInvariant()).ToList(); break;
        case "--exclude":           excludeTags = args[++i].Split(',', StringSplitOptions.RemoveEmptyEntries).Select(s => s.Trim().ToLowerInvariant()).ToList(); break;
        case "--min-y":             clusterMinY = int.Parse(args[++i]); break;
        case "--no-clean":          autoClean = false; break;
        case "--no-build":          autoBuild = false; break;
        case "--list":              listOnly = true; break;
    }
}

structureName = System.Text.RegularExpressions.Regex
    .Replace(structureName.ToLower(), @"[^a-z0-9_]", "_");

if (!File.Exists(worldPath) && !Directory.Exists(worldPath))
{
    Console.WriteLine($"ERRORE: Percorso non trovato: {worldPath}");
    return;
}

Console.WriteLine($"Apertura: {worldPath}");

// ── Rilevamento tipo mondo ────────────────────────────────────────────
bool isJava = IsJavaWorld(worldPath);
Console.WriteLine($"Tipo mondo: {(isJava ? "Java Edition" : "Bedrock Edition")}");

if (isJava)
    await RunJava(worldPath);
else
    await RunBedrock(worldPath);

return;

// ═════════════════════════════════════════════════════════════════════
// JAVA EDITION
// ═════════════════════════════════════════════════════════════════════
async Task RunJava(string path)
{
    string tempDir = "";
    string workPath = path;

    // Se è un zip/jar, estrai in temp
    if (File.Exists(path))
    {
        tempDir = Path.Combine(Path.GetTempPath(), $"mcwr_{Guid.NewGuid():N}");
        Directory.CreateDirectory(tempDir);
        ZipFile.ExtractToDirectory(path, tempDir);
        Console.WriteLine($"Estratto in: {tempDir}");
        workPath = tempDir;
        // Cerca la cartella del mondo dentro lo zip (spesso c'è una cartella con il nome del mondo)
        var regionDir = FindRegionDir(workPath);
        if (regionDir != null) workPath = Directory.GetParent(regionDir)!.FullName;
    }

    // Leggi levelname
    var levelNameCandidates = new[] {
        Path.Combine(workPath, "level.dat"),
        Path.Combine(workPath, "level.dat_old"),
    };
    Console.WriteLine($"Mondo Java: {Path.GetFileName(path)}");

    try
    {
        var java = new JavaWorldAdapter(workPath);

        if (listOnly) { java.ListChunks(); return; }

        // DetectBounds
        if (autoDetect || (minX == null && maxX == null))
        {
            Console.WriteLine("Rilevamento automatico bounds...");
            var (detMin, detMax) = java.DetectBounds();
            if (detMin == null) { Console.WriteLine("ERRORE: Nessun chunk trovato."); return; }
            minX ??= detMin.Value.x; minY ??= detMin.Value.y; minZ ??= detMin.Value.z;
            maxX ??= detMax!.Value.x; maxY ??= detMax.Value.y; maxZ ??= detMax.Value.z;
            Console.WriteLine($"  Min: ({minX}, {minY}, {minZ})");
            Console.WriteLine($"  Max: ({maxX}, {maxY}, {maxZ})");
        }

        RunCommonLogic(
            readArea:      (x0,y0,z0,x1,y1,z1) => java.ReadArea(x0,y0,z0,x1,y1,z1),
            detectBounds:  () => java.DetectBounds()
        );
    }
    finally
    {
        if (!string.IsNullOrEmpty(tempDir))
            try { Directory.Delete(tempDir, true); } catch { }
    }
}

// ═════════════════════════════════════════════════════════════════════
// BEDROCK EDITION
// ═════════════════════════════════════════════════════════════════════
async Task RunBedrock(string path)
{
    string tempDir = Path.Combine(Path.GetTempPath(), $"mcwr_{Guid.NewGuid():N}");
    Directory.CreateDirectory(tempDir);

    try
    {
        ZipFile.ExtractToDirectory(path, tempDir);
        Console.WriteLine($"Estratto in: {tempDir}");

        string levelNameFile = Path.Combine(tempDir, "levelname.txt");
        if (File.Exists(levelNameFile))
            Console.WriteLine($"Mondo: {File.ReadAllText(levelNameFile).Trim()}");

        string dbPath = Path.Combine(tempDir, "db");
        if (!Directory.Exists(dbPath)) { Console.WriteLine("ERRORE: Cartella db non trovata."); return; }
        Console.WriteLine($"Database: {dbPath}\n");

        using var db = new LevelDbReader(dbPath);

        if (listOnly) { ListChunks(db); return; }

        RunCommonLogic(
            readArea:      (x0,y0,z0,x1,y1,z1) => ChunkDecoder.ReadArea(db,x0,y0,z0,x1,y1,z1),
            detectBounds:  () => DetectBounds(db)
        );
    }
    finally
    {
        try { Directory.Delete(tempDir, true); } catch { }
    }
}

// ═════════════════════════════════════════════════════════════════════
// LOGICA COMUNE (stessa per Java e Bedrock)
// ═════════════════════════════════════════════════════════════════════
void RunCommonLogic(
    Func<int,int,int,int,int,int, List<BlockEntry>> readArea,
    Func<((int x,int y,int z)? min, (int x,int y,int z)? max)> detectBounds)
{
    // ── Multi-struttura ──────────────────────────────────────────────
    if (multi)
    {
        Console.WriteLine($"Modalità multi-struttura (cluster distance={clusterDistance}, min size={minClusterSize})");

        int sMinX, sMinY, sMinZ, sMaxX, sMaxY, sMaxZ;
        if (minX != null && maxX != null)
        {
            sMinX = minX.Value; sMaxX = maxX!.Value;
            sMinY = minY ?? -64; sMaxY = maxY ?? 320;
            sMinZ = minZ!.Value; sMaxZ = maxZ!.Value;
        }
        else
        {
            var (gMin, gMax) = detectBounds();
            if (gMin == null) { Console.WriteLine("ERRORE: nessun chunk."); return; }
            sMinX = gMin.Value.x; sMinY = Math.Max(gMin.Value.y, -64); sMinZ = gMin.Value.z;
            sMaxX = gMax!.Value.x; sMaxY = gMax.Value.y; sMaxZ = gMax.Value.z;
        }

        Console.WriteLine($"Scansione area ({sMinX},{sMinY},{sMinZ}) -> ({sMaxX},{sMaxY},{sMaxZ})...");
        var raw = readArea(sMinX, sMinY, sMinZ, sMaxX, sMaxY, sMaxZ);
        var manmade = raw.Where(b => IsBuildingBlock(b.BlockId)).ToList();
        Console.WriteLine($"  {manmade.Count} blocchi man-made su {raw.Count} totali");

        if (manmade.Count == 0) { Console.WriteLine("Nessun blocco man-made trovato."); return; }

        var clusters = ClusterBlocks(manmade, clusterDistance, minClusterSize);
        Console.WriteLine($"  {clusters.Count} cluster trovati (≥ {minClusterSize} blocchi)\n");

        Directory.CreateDirectory(outputDir);

        if (autoClean)
        {
            int cleaned = 0;
            foreach (var f in Directory.GetFiles(outputDir, "*.ts")) { File.Delete(f); cleaned++; }
            Console.WriteLine($"  Pulizia: rimossi {cleaned} file .ts da {outputDir}\n");
        }

        var tagCounts  = new Dictionary<string, int>();
        var tagSummary = new Dictionary<string, int>();
        int written = 0, skipped = 0;

        for (int idx = 0; idx < clusters.Count; idx++)
        {
            var cluster = clusters[idx];
            int cMinX = cluster.Min(b => b.X) - buildingPad;
            int cMaxX = cluster.Max(b => b.X) + buildingPad;
            int cMinY = cluster.Min(b => b.Y) - buildingPad;
            int cMaxY = cluster.Max(b => b.Y) + buildingPad;
            int cMinZ = cluster.Min(b => b.Z) - buildingPad;
            int cMaxZ = cluster.Max(b => b.Z) + buildingPad;

            var clusterBlocks = readArea(cMinX, cMinY, cMinZ, cMaxX, cMaxY, cMaxZ);
            var counts = clusterBlocks.GroupBy(b => b.BlockId).ToDictionary(g => g.Key, g => g.Count());
            string tag = ClassifyCluster(counts);
            tagSummary.TryGetValue(tag, out int sumCount);
            tagSummary[tag] = sumCount + 1;

            string ClusterInfo() {
                string top = string.Join(", ", counts.Where(kv => kv.Key != "minecraft:air")
                    .OrderByDescending(kv => kv.Value).Take(4)
                    .Select(kv => $"{kv.Key.Replace("minecraft:","")}:{kv.Value}"));
                return $"size={cluster.Count}, bbox={cMaxX-cMinX+1}x{cMaxY-cMinY+1}x{cMaxZ-cMinZ+1}, y=[{cMinY}..{cMaxY}], top=[{top}]";
            }

            if (clusterMinY.HasValue && cMinY < clusterMinY.Value)
                { Console.WriteLine($"  [{idx+1}/{clusters.Count}] SKIP {tag} (Y={cMinY} < min-y={clusterMinY.Value})  {ClusterInfo()}"); skipped++; continue; }
            if (excludeTags.Contains(tag))
                { Console.WriteLine($"  [{idx+1}/{clusters.Count}] SKIP {tag} (excluded)  {ClusterInfo()}"); skipped++; continue; }
            if (onlyTags.Count > 0 && !onlyTags.Contains(tag))
                { Console.WriteLine($"  [{idx+1}/{clusters.Count}] SKIP {tag} (not in --only)  {ClusterInfo()}"); skipped++; continue; }

            tagCounts.TryGetValue(tag, out int n);
            tagCounts[tag] = ++n;
            string clusterName = $"{tag}_{n}";
            string clusterTs = TypeScriptGenerator.Generate(clusterName, clusterBlocks, cMinX, cMinY, cMinZ, cMaxX, cMaxY, cMaxZ);
            File.WriteAllText(Path.Combine(outputDir, $"{clusterName}.ts"), clusterTs);
            Console.WriteLine($"  [{idx+1}/{clusters.Count}] {clusterName}: {cluster.Count} man-made, {clusterBlocks.Count} totali, {cMaxX-cMinX+1}x{cMaxY-cMinY+1}x{cMaxZ-cMinZ+1}");
            written++;
        }

        Console.WriteLine($"\nRiepilogo cluster per tipo:");
        foreach (var kv in tagSummary.OrderByDescending(kv => kv.Value))
            Console.WriteLine($"  {kv.Key,-20} {kv.Value}");
        Console.WriteLine($"\nScritti: {written}, scartati: {skipped}");
        StructureIndexGenerator.Regenerate(outputDir);
        Console.WriteLine("Index rigenerato.");

        if (autoBuild && written > 0)
        {
            string projectRoot = FindProjectRoot(outputDir);
            Console.WriteLine($"\nLancio npm run build in {projectRoot}...");
            if (RunNpm("build", projectRoot) != 0) { Console.WriteLine("npm run build fallito."); return; }
            Console.WriteLine("Lancio npm run deploy...");
            if (RunNpm("deploy", projectRoot) != 0) { Console.WriteLine("npm run deploy fallito."); return; }
            Console.WriteLine("Tutto pronto. Esci e rientra nel mondo per applicare.");
        }
        return;
    }

    // ── Detect building ──────────────────────────────────────────────
    if (detectBuilding)
    {
        Console.WriteLine("Rilevamento automatico edificio (blocchi man-made)...");
        var (detMin, detMax) = detectBounds();
        if (detMin == null) { Console.WriteLine("ERRORE: Nessun chunk trovato."); return; }

        var raw = readArea(detMin.Value.x, Math.Max(detMin.Value.y, -64), detMin.Value.z,
                           detMax!.Value.x, detMax.Value.y, detMax.Value.z);
        var manmade = raw.Where(b => IsBuildingBlock(b.BlockId)).ToList();
        if (manmade.Count == 0) { Console.WriteLine("ERRORE: Nessun blocco man-made trovato."); return; }

        minX ??= manmade.Min(b => b.X) - buildingPad; maxX ??= manmade.Max(b => b.X) + buildingPad;
        minY ??= manmade.Min(b => b.Y) - buildingPad; maxY ??= manmade.Max(b => b.Y) + buildingPad;
        minZ ??= manmade.Min(b => b.Z) - buildingPad; maxZ ??= manmade.Max(b => b.Z) + buildingPad;

        Console.WriteLine($"  Edificio: {manmade.Count} man-made su {raw.Count} totali");
        Console.WriteLine($"  Bounds (pad {buildingPad}): ({minX},{minY},{minZ}) -> ({maxX},{maxY},{maxZ})");
        Console.WriteLine($"  Dimensioni: {maxX-minX+1}x{maxY-minY+1}x{maxZ-minZ+1}\n");
    }

    // ── Auto-detect bounds ───────────────────────────────────────────
    if (autoDetect || minX == null || maxX == null)
    {
        Console.WriteLine("Rilevamento automatico bounds...");
        var (detMin, detMax) = detectBounds();
        if (detMin == null) { Console.WriteLine("ERRORE: Nessun chunk trovato nel mondo."); return; }
        minX ??= detMin.Value.x; minY ??= detMin.Value.y; minZ ??= detMin.Value.z;
        maxX ??= detMax!.Value.x; maxY ??= detMax.Value.y; maxZ ??= detMax.Value.z;
        Console.WriteLine($"  Min: ({minX}, {minY}, {minZ})  Max: ({maxX}, {maxY}, {maxZ})");
        Console.WriteLine($"  Dimensioni: {maxX-minX+1}x{maxY-minY+1}x{maxZ-minZ+1}\n");
    }

    // ── Lettura e salvataggio ────────────────────────────────────────
    Console.WriteLine($"Lettura blocchi ({minX},{minY},{minZ}) -> ({maxX},{maxY},{maxZ})...");
    var blocks = readArea(minX!.Value, minY!.Value, minZ!.Value, maxX!.Value, maxY!.Value, maxZ!.Value);
    Console.WriteLine($"Trovati {blocks.Count} blocchi non-aria\n");

    if (blocks.Count == 0) { Console.WriteLine("Nessun blocco. Prova con coordinate manuali --minx/maxx/miny/maxy/minz/maxz"); return; }

    Directory.CreateDirectory(outputDir);
    string ts = TypeScriptGenerator.Generate(structureName, blocks,
        minX!.Value, minY!.Value, minZ!.Value, maxX!.Value, maxY!.Value, maxZ!.Value);
    string outFile = Path.Combine(outputDir, $"{structureName}.ts");
    File.WriteAllText(outFile, ts);
    Console.WriteLine($"Salvato: {outFile}");
    StructureIndexGenerator.Regenerate(outputDir);
    Console.WriteLine("Index rigenerato. Esegui npm run build per compilare.\n");

    Console.WriteLine("Blocchi principali:");
    foreach (var g in blocks.GroupBy(b => b.BlockId).OrderByDescending(g => g.Count()).Take(10))
        Console.WriteLine($"  {g.Key.Replace("minecraft:", ""),-30} {g.Count(),6}");

    if (autoBuild)
    {
        string projectRoot = FindProjectRoot(outputDir);
        Console.WriteLine($"\nLancio npm run build in {projectRoot}...");
        if (RunNpm("build", projectRoot) != 0) return;
        RunNpm("deploy", projectRoot);
        Console.WriteLine("Tutto pronto. Esci e rientra nel mondo per applicare.");
    }
}

// ═════════════════════════════════════════════════════════════════════
// HELPERS
// ═════════════════════════════════════════════════════════════════════

// Rileva il tipo di mondo:
// - Java: cartella con region/*.mca, oppure zip contenente region/*.mca
// - Bedrock: file .mcworld (zip con db/)
static bool IsJavaWorld(string path)
{
    if (Directory.Exists(path))
        return FindRegionDir(path) != null;

    if (!File.Exists(path)) return false;

    // Prova a leggere lo zip e cerca region/*.mca
    try
    {
        using var zip = ZipFile.OpenRead(path);
        return zip.Entries.Any(e => e.FullName.Contains("region/") && e.Name.EndsWith(".mca"));
    }
    catch { return false; }
}

static string? FindRegionDir(string root)
{
    // Cerca ricorsivamente la prima cartella "region" con file .mca
    try
    {
        return Directory.GetDirectories(root, "region", SearchOption.AllDirectories)
            .FirstOrDefault(d => Directory.GetFiles(d, "*.mca").Length > 0);
    }
    catch { return null; }
}

static void ListChunks(LevelDbReader db)
{
    var coords = db.GetAllSubChunkCoords();
    if (coords.Count == 0) { Console.WriteLine("Nessun sub-chunk trovato."); return; }
    var chunks = coords.Select(c => (c.cx, c.cz)).Distinct().OrderBy(c => c.cx).ThenBy(c => c.cz).ToList();
    Console.WriteLine($"Trovati {chunks.Count} chunk:");
    foreach (var (cx, cz) in chunks)
        Console.WriteLine($"  Chunk ({cx,5}, {cz,5})  ->  World ({cx*16,6}, {cz*16,6})");
}

static ((int x, int y, int z)? min, (int x, int y, int z)? max) DetectBounds(LevelDbReader db)
{
    var coords = db.GetAllSubChunkCoords();
    if (coords.Count > 0)
    {
        Console.WriteLine($"  Trovati {coords.Count} sub-chunk entries");
        return (
            (coords.Min(c => c.cx) * 16, Math.Max(coords.Min(c => c.sy) * 16, 0), coords.Min(c => c.cz) * 16),
            (coords.Max(c => c.cx) * 16 + 15, Math.Min(coords.Max(c => c.sy) * 16 + 15, 320), coords.Max(c => c.cz) * 16 + 15)
        );
    }
    return (null, null);
}

static void PrintUsage()
{
    Console.WriteLine("Uso: McWorldReader.exe <mondo> [opzioni]\n");
    Console.WriteLine("  <mondo>  = file .mcworld (Bedrock) oppure cartella o zip (Java)\n");
    Console.WriteLine("Opzioni:");
    Console.WriteLine("  --name <nome>          Nome struttura output");
    Console.WriteLine("  --output <dir>         Cartella output (default: src/structures)");
    Console.WriteLine("  --minx/maxx/miny/maxy/minz/maxz <n>   Limita area");
    Console.WriteLine("  --auto                 Rileva bounds automaticamente");
    Console.WriteLine("  --detect-building      Rileva bounding box dei blocchi man-made");
    Console.WriteLine("  --multi                Multi-struttura: un file per cluster");
    Console.WriteLine("  --cluster-distance N   Soglia clustering (default: 5)");
    Console.WriteLine("  --min-cluster-size N   Dimensione minima cluster (default: 50)");
    Console.WriteLine("  --only <tags>          Filtra per tag (csv)");
    Console.WriteLine("  --exclude <tags>       Escludi tag (csv)");
    Console.WriteLine("  --min-y N              Escludi cluster sotto Y=N");
    Console.WriteLine("  --padding <n>          Padding bounding box (default: 1)");
    Console.WriteLine("  --no-clean             NON pulire i .ts esistenti");
    Console.WriteLine("  --no-build             NON lanciare npm run build && deploy");
    Console.WriteLine("  --list                 Elenca i chunk disponibili\n");
    Console.WriteLine("Esempi:");
    Console.WriteLine("  McWorldReader.exe world.mcworld --multi --only house,village_house");
    Console.WriteLine("  McWorldReader.exe \"C:\\saves\\MyWorld\" --multi --min-y 60 --no-build");
    Console.WriteLine("  McWorldReader.exe cabin.mcworld --minx 115 --maxx 141 --miny 62 --maxy 90 --minz 374 --maxz 395 --name cabin");
}

static string FindProjectRoot(string startDir)
{
    var dir = new DirectoryInfo(Path.GetFullPath(startDir));
    while (dir != null)
    {
        if (File.Exists(Path.Combine(dir.FullName, "package.json"))) return dir.FullName;
        dir = dir.Parent;
    }
    return Path.GetFullPath(startDir);
}

static int RunNpm(string script, string cwd)
{
    var psi = new System.Diagnostics.ProcessStartInfo
    {
        FileName = "cmd.exe", Arguments = $"/c npm run {script}",
        WorkingDirectory = cwd, UseShellExecute = false,
        RedirectStandardOutput = true, RedirectStandardError = true,
    };
    using var p = System.Diagnostics.Process.Start(psi)!;
    p.OutputDataReceived += (_, e) => { if (e.Data != null) Console.WriteLine($"  | {e.Data}"); };
    p.ErrorDataReceived  += (_, e) => { if (e.Data != null) Console.Error.WriteLine($"  | {e.Data}"); };
    p.BeginOutputReadLine(); p.BeginErrorReadLine();
    p.WaitForExit();
    return p.ExitCode;
}

static string ClassifyCluster(Dictionary<string, int> c)
{
    int Get(string name) => c.GetValueOrDefault("minecraft:" + name, 0);
    int Contains(params string[] subs) => c.Where(kv => subs.Any(s => kv.Key.Contains(s))).Sum(kv => kv.Value);

    if (Get("end_portal_frame") >= 1) return "stronghold";
    if (Contains("sculk") + Get("reinforced_deepslate") >= 10) return "ancient_city";
    if (Contains("blackstone", "gilded_blackstone") >= 50) return "bastion";
    if (Get("nether_brick") + Get("red_nether_brick") + Contains("nether_brick_fence") >= 50) return "nether_fortress";
    if (Contains("prismarine") + Get("sea_lantern") >= 30) return "ocean_monument";
    if (Contains("purpur") >= 30) return "end_city";
    if (Get("obsidian") >= 5 && Get("crying_obsidian") >= 1) return "ruined_portal";
    if (Contains("rail") >= 3 || Contains("cobweb", "web") >= 5) return "mineshaft";
    if (Get("spawner") >= 1 && Get("cobblestone") >= 30) return "dungeon";

    int water = Get("water") + Get("flowing_water");
    int rottenPlanks = Contains("spruce_planks", "dark_oak_planks", "birch_planks");
    int exoticPlanks = Contains("jungle_planks", "bamboo", "mangrove_planks", "cherry_planks", "warped_planks", "crimson_planks");
    if (Get("chest") >= 1 && rottenPlanks >= 30 && water >= 50 && exoticPlanks < 30) return "shipwreck";
    if (Contains("sandstone") >= 50 && Get("chiseled_sandstone") >= 1 && Get("tnt") >= 1) return "desert_temple";
    if (Get("mossy_cobblestone") >= 20 && Contains("tripwire") >= 1) return "jungle_temple";

    int exoticBuild = Contains("bamboo_mosaic", "jungle_planks", "mangrove_planks", "cherry_planks", "warped_planks", "crimson_planks", "bamboo_planks");
    if (Get("snow") + Get("snow_block") + Get("snow_layer") >= 30 && Get("ice") + Get("packed_ice") >= 5 && exoticBuild < 20) return "igloo";
    if (exoticBuild >= 100) return "house";

    int darkOakPlanks = Contains("dark_oak_planks");
    if (darkOakPlanks >= 200) return "woodland_mansion";
    if (Contains("dark_oak_log", "dark_oak_wood") >= 10 && darkOakPlanks >= 30 && Get("cobblestone") >= 20) return "pillager_outpost";

    int villagerJobs = Contains("composter", "lectern", "bell", "fletching_table", "smithing_table", "grindstone",
                                "brewing_stand", "cartography_table", "stonecutter", "loom", "smoker", "blast_furnace", "barrel");
    int beds = Contains("bed"); int doors = Contains("door");
    if (beds >= 1 && doors >= 1 && villagerJobs >= 1) return "village_house";

    int planks = Contains("planks"); int stairs = Contains("stairs"); int wool = Contains("wool");
    if (doors >= 1 && (beds >= 1 || Contains("glass_pane", "glass") >= 3 || planks + stairs >= 30 || wool >= 30)) return "house";

    int decor = Contains("painting", "item_frame", "flower_pot", "bookshelf", "crafting_table", "furnace", "anvil", "campfire", "lantern", "chest", "barrel");
    if (planks >= 50 && (decor >= 2 || stairs >= 20)) return "house";

    return "structure";
}

static List<List<BlockEntry>> ClusterBlocks(List<BlockEntry> blocks, int distance, int minSize)
{
    var unvisited = new Dictionary<(int x, int y, int z), BlockEntry>(blocks.Count);
    foreach (var b in blocks) unvisited[(b.X, b.Y, b.Z)] = b;
    var clusters = new List<List<BlockEntry>>();
    var stack = new Stack<(int x, int y, int z)>();

    while (unvisited.Count > 0)
    {
        var seedKey = unvisited.Keys.First();
        var cluster = new List<BlockEntry> { unvisited[seedKey] };
        unvisited.Remove(seedKey);
        stack.Push(seedKey);

        while (stack.Count > 0)
        {
            var cur = stack.Pop();
            for (int dx = -distance; dx <= distance; dx++)
            for (int dy = -distance; dy <= distance; dy++)
            for (int dz = -distance; dz <= distance; dz++)
            {
                if (dx == 0 && dy == 0 && dz == 0) continue;
                var key = (cur.x+dx, cur.y+dy, cur.z+dz);
                if (unvisited.TryGetValue(key, out var b)) { unvisited.Remove(key); cluster.Add(b); stack.Push(key); }
            }
        }
        if (cluster.Count >= minSize) clusters.Add(cluster);
    }
    return clusters.OrderByDescending(c => c.Count).ToList();
}

static bool IsBuildingBlock(string id)
{
    string n = id.Replace("minecraft:", "");
    string[] keywords = {
        "planks","stairs","slab","fence","fence_gate","wall","door","trapdoor","ladder","scaffolding",
        "glass","pane","brick","bricks","tile","tiles","polished","chiseled","smooth","stripped","cracked","mossy",
        "wool","carpet","concrete","terracotta","glazed","torch","lantern","campfire","candle","lamp","glowstone",
        "bookshelf","chest","barrel","shulker_box","furnace","smoker","blast_furnace","crafting_table","loom",
        "anvil","hopper","dispenser","dropper","observer","piston","bed","rail","lever","button","pressure_plate",
        "redstone_","repeater","comparator","note_block","jukebox","sign","banner","painting","item_frame",
        "lectern","bell","beacon","conduit","enchanting_table","cauldron","brewing_stand",
        "iron_block","gold_block","diamond_block","emerald_block","redstone_block","copper_block","quartz_block","purpur",
        "bone_block","magma_block","soul_lantern","soul_torch","shroomlight","froglight",
        "mud_brick","packed_mud","deepslate_brick","deepslate_tile","deepslate_chiseled",
        "end_stone_brick","nether_brick","prismarine","sea_lantern","honeycomb_block","hay_block",
        "lodestone","respawn_anchor","amethyst_block","amethyst_cluster","frame","tinted_glass",
        "stripped_log","stripped_wood",
    };
    foreach (var k in keywords) if (n.Contains(k)) return true;
    return false;
}
