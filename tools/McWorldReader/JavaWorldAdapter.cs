// JavaWorldAdapter.cs
// Adattatore che espone JavaAnvilReader con la stessa interfaccia usata da
// ChunkDecoder (ReadArea), DetectBounds e ListChunks — così Program.cs
// non deve sapere se sta leggendo Java o Bedrock.

using fNbt;

namespace McWorldReader;

public class JavaWorldAdapter
{
    private readonly JavaAnvilReader _reader;
    private List<(int cx, int cz)>? _chunkCache;

    public JavaWorldAdapter(string worldPath)
    {
        _reader = new JavaAnvilReader(worldPath);
    }

    // Restituisce tutti i chunk disponibili (cachato)
    public List<(int cx, int cz)> GetAllChunkCoords()
    {
        _chunkCache ??= _reader.GetAllChunkCoords();
        return _chunkCache;
    }

    // Analogo a ChunkDecoder.ReadArea ma per Java
    public List<BlockEntry> ReadArea(int minX, int minY, int minZ, int maxX, int maxY, int maxZ)
    {
        var results = new List<BlockEntry>();

        int chunkMinX = (int)Math.Floor(minX / 16.0);
        int chunkMaxX = (int)Math.Floor(maxX / 16.0);
        int chunkMinZ = (int)Math.Floor(minZ / 16.0);
        int chunkMaxZ = (int)Math.Floor(maxZ / 16.0);

        Console.WriteLine($"  Chunk da leggere: X[{chunkMinX}..{chunkMaxX}] Z[{chunkMinZ}..{chunkMaxZ}]");

        for (int cx = chunkMinX; cx <= chunkMaxX; cx++)
        {
            for (int cz = chunkMinZ; cz <= chunkMaxZ; cz++)
            {
                NbtCompound? nbt;
                try { nbt = _reader.GetChunkNbt(cx, cz); }
                catch (Exception ex)
                {
                    Console.WriteLine($"  ⚠️  Errore chunk ({cx},{cz}): {ex.Message}");
                    continue;
                }

                if (nbt == null) continue;

                try
                {
                    var blocks = JavaChunkDecoder.DecodeChunk(nbt, cx, cz);
                    foreach (var b in blocks)
                    {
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
                    Console.WriteLine($"  ⚠️  Errore decode chunk ({cx},{cz}): {ex.Message}");
                }
            }
        }

        return results;
    }

    // DetectBounds dai chunk disponibili
    public ((int x, int y, int z)? min, (int x, int y, int z)? max) DetectBounds()
    {
        var coords = GetAllChunkCoords();
        if (coords.Count == 0) return (null, null);

        int mnX = coords.Min(c => c.cx) * 16;
        int mxX = coords.Max(c => c.cx) * 16 + 15;
        int mnZ = coords.Min(c => c.cz) * 16;
        int mxZ = coords.Max(c => c.cz) * 16 + 15;

        Console.WriteLine($"  Trovati {coords.Count} chunk Java");
        // Java 1.18+: Y va da -64 a 319
        return ((mnX, -64, mnZ), (mxX, 319, mxZ));
    }

    public void ListChunks()
    {
        var coords = GetAllChunkCoords()
            .OrderBy(c => c.cx).ThenBy(c => c.cz)
            .ToList();

        Console.WriteLine($"Trovati {coords.Count} chunk:");
        foreach (var (cx, cz) in coords)
            Console.WriteLine($"  Chunk ({cx,5}, {cz,5})  ->  World ({cx*16,6}, {cz*16,6})");
    }
}
