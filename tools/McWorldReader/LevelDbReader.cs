// LevelDbReader.cs
// Wrapper di alto livello su leveldb-mcpe (P/Invoke).
// Apre il LevelDB del .mcworld in sola lettura ed espone Get + Iterator.

using System.Runtime.InteropServices;

namespace McWorldReader;

public class LevelDbReader : IDisposable
{
    private IntPtr _db;
    private IntPtr _options;
    private IntPtr _readOptions;
    private IntPtr _filterPolicy;
    private bool _disposed;

    public LevelDbReader(string dbPath)
    {
        _options = LevelDbNative.leveldb_options_create();
        LevelDbNative.leveldb_options_set_create_if_missing(_options, 0);
        // Bedrock usa zlib raw (4) di default, ma le librerie di leveldb-mcpe
        // gestiscono comunque la decompressione corretta dei blocchi a runtime.
        LevelDbNative.leveldb_options_set_compression(_options, LevelDbNative.CompressionZlibRaw);
        // Bedrock ha una bloom filter policy a 10 bit/key.
        _filterPolicy = LevelDbNative.leveldb_filterpolicy_create_bloom(10);
        LevelDbNative.leveldb_options_set_filter_policy(_options, _filterPolicy);
        LevelDbNative.leveldb_options_set_block_size(_options, 4096);

        _readOptions = LevelDbNative.leveldb_readoptions_create();
        LevelDbNative.leveldb_readoptions_set_fill_cache(_readOptions, 0);

        _db = LevelDbNative.leveldb_open(_options, dbPath, out IntPtr err);
        string? errMsg = LevelDbNative.ConsumeError(err);
        if (_db == IntPtr.Zero || errMsg != null)
        {
            Dispose();
            throw new IOException($"LevelDB open failed: {errMsg ?? "unknown"} (path={dbPath})");
        }
    }

    public byte[]? Get(byte[] key)
    {
        IntPtr valuePtr = LevelDbNative.leveldb_get(_db, _readOptions,
            key, (nuint)key.Length, out nuint vlen, out IntPtr errptr);
        string? err = LevelDbNative.ConsumeError(errptr);
        if (err != null) return null;
        if (valuePtr == IntPtr.Zero) return null;

        int len = (int)vlen;
        byte[] result = new byte[len];
        Marshal.Copy(valuePtr, result, 0, len);
        LevelDbNative.leveldb_free(valuePtr);
        return result;
    }

    /// <summary>
    /// Itera tutte le chiavi del DB e restituisce le coordinate di tutti i sub-chunk
    /// dell'overworld (tag 0x2F, chiave a 10 byte). Ignora nether/end (chiavi a 14 byte).
    /// </summary>
    public List<(int cx, int cz, int sy)> GetAllSubChunkCoords()
    {
        var result = new List<(int, int, int)>();
        IntPtr iter = LevelDbNative.leveldb_create_iterator(_db, _readOptions);
        if (iter == IntPtr.Zero) return result;

        try
        {
            int total = 0;
            LevelDbNative.leveldb_iter_seek_to_first(iter);
            while (LevelDbNative.leveldb_iter_valid(iter) != 0)
            {
                IntPtr keyPtr = LevelDbNative.leveldb_iter_key(iter, out nuint klen);
                int len = (int)klen;
                total++;

                if (len == 10)
                {
                    byte[] key = new byte[len];
                    Marshal.Copy(keyPtr, key, 0, len);
                    if (key[8] == 0x2F)
                    {
                        int cx = BitConverter.ToInt32(key, 0);
                        int cz = BitConverter.ToInt32(key, 4);
                        int sy = (sbyte)key[9];
                        result.Add((cx, cz, sy));
                    }
                }

                LevelDbNative.leveldb_iter_next(iter);
            }

            LevelDbNative.leveldb_iter_get_error(iter, out IntPtr errptr);
            string? err = LevelDbNative.ConsumeError(errptr);
            Console.WriteLine($"  Iterator: {total} chiavi totali, {result.Count} sub-chunk overworld" +
                              (err != null ? $" (err: {err})" : ""));
        }
        finally
        {
            LevelDbNative.leveldb_iter_destroy(iter);
        }
        return result;
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;

        if (_db != IntPtr.Zero) { LevelDbNative.leveldb_close(_db); _db = IntPtr.Zero; }
        if (_readOptions != IntPtr.Zero) { LevelDbNative.leveldb_readoptions_destroy(_readOptions); _readOptions = IntPtr.Zero; }
        if (_filterPolicy != IntPtr.Zero) { LevelDbNative.leveldb_filterpolicy_destroy(_filterPolicy); _filterPolicy = IntPtr.Zero; }
        if (_options != IntPtr.Zero) { LevelDbNative.leveldb_options_destroy(_options); _options = IntPtr.Zero; }

        GC.SuppressFinalize(this);
    }
}
