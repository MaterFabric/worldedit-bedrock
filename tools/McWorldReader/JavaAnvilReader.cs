// JavaAnvilReader.cs
// Legge i chunk da un mondo Java Edition (formato Anvil, file .mca)
// senza librerie esterne — solo GZipStream e fNbt.
//
// Formato .mca (Region file):
//   Header: 8192 byte
//     [0..4095]   : chunk locations  (1024 x 4 byte: offset:3 + sectorCount:1)
//     [4096..8191]: chunk timestamps (1024 x 4 byte)
//   Dati: settori da 4096 byte
//     Ogni chunk: [length:4][compressionType:1][compressedData:length-1]
//     compressionType: 1=GZip, 2=Zlib, 3=uncompressed, 4=LZ4

using System.IO.Compression;
using fNbt;

namespace McWorldReader;

public class JavaAnvilReader
{
    private readonly string _regionDir;

    public JavaAnvilReader(string worldPath)
    {
        // Cerca la cartella region nell'overworld
        var candidates = new[]
        {
            Path.Combine(worldPath, "region"),
            Path.Combine(worldPath, "DIM0", "region"),
        };
        _regionDir = candidates.FirstOrDefault(Directory.Exists)
            ?? throw new DirectoryNotFoundException($"Cartella 'region' non trovata in: {worldPath}");
    }

    // Restituisce tutte le coordinate (chunkX, chunkZ) disponibili
    public List<(int cx, int cz)> GetAllChunkCoords()
    {
        var result = new List<(int, int)>();
        foreach (var mca in Directory.GetFiles(_regionDir, "*.mca"))
        {
            var (rx, rz) = ParseRegionFileName(mca);
            var offsets = ReadChunkOffsets(mca);
            for (int i = 0; i < 1024; i++)
            {
                if (offsets[i] == 0) continue;
                int lx = i & 31;
                int lz = i >> 5;
                result.Add((rx * 32 + lx, rz * 32 + lz));
            }
        }
        return result;
    }

    // Legge i dati NBT grezzi di un chunk (null se non esiste)
    public NbtCompound? GetChunkNbt(int chunkX, int chunkZ)
    {
        int rx = (int)Math.Floor(chunkX / 32.0);
        int rz = (int)Math.Floor(chunkZ / 32.0);
        string mcaPath = Path.Combine(_regionDir, $"r.{rx}.{rz}.mca");
        if (!File.Exists(mcaPath)) return null;

        int lx = ((chunkX % 32) + 32) % 32;
        int lz = ((chunkZ % 32) + 32) % 32;
        int idx = lz * 32 + lx;

        var offsets = ReadChunkOffsets(mcaPath);
        uint entry = offsets[idx];
        if (entry == 0) return null;

        uint sectorOffset = entry >> 8;
        // uint sectorCount = entry & 0xFF; // non usato direttamente

        using var fs = new FileStream(mcaPath, FileMode.Open, FileAccess.Read, FileShare.Read);
        fs.Seek(sectorOffset * 4096L, SeekOrigin.Begin);

        var lenBuf = new byte[4];
        fs.ReadExactly(lenBuf, 0, 4);
        int dataLen = (int)((lenBuf[0] << 24) | (lenBuf[1] << 16) | (lenBuf[2] << 8) | lenBuf[3]);
        if (dataLen <= 1) return null;

        int compressionType = fs.ReadByte();
        var compressed = new byte[dataLen - 1];
        fs.ReadExactly(compressed, 0, compressed.Length);

        Stream decompressed = compressionType switch
        {
            1 => new GZipStream(new MemoryStream(compressed), CompressionMode.Decompress),
            2 => new ZLibStream(new MemoryStream(compressed), CompressionMode.Decompress),
            3 => new MemoryStream(compressed),
            _ => throw new NotSupportedException($"Compressione non supportata: {compressionType}")
        };

        using var ms = new MemoryStream();
        decompressed.CopyTo(ms);
        ms.Position = 0;

        var file = new NbtFile();
        file.LoadFromStream(ms, NbtCompression.None);
        return file.RootTag as NbtCompound;
    }

    // ── Helpers ──────────────────────────────────────────────────────

    private static (int rx, int rz) ParseRegionFileName(string path)
    {
        // r.X.Z.mca
        var parts = Path.GetFileNameWithoutExtension(path).Split('.');
        return (int.Parse(parts[1]), int.Parse(parts[2]));
    }

    private static uint[] ReadChunkOffsets(string mcaPath)
    {
        using var fs = new FileStream(mcaPath, FileMode.Open, FileAccess.Read, FileShare.Read);
        var buf = new byte[4096];
        fs.ReadExactly(buf, 0, 4096);
        var offsets = new uint[1024];
        for (int i = 0; i < 1024; i++)
        {
            int b = i * 4;
            offsets[i] = (uint)((buf[b] << 24) | (buf[b+1] << 16) | (buf[b+2] << 8) | buf[b+3]);
        }
        return offsets;
    }
}
