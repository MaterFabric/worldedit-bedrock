// LevelDbNative.cs
// P/Invoke verso leveldb-mcpe (Mojang fork) — dll deve trovarsi nella cartella
// dell'eseguibile come "LevelDB.dll".

using System.Runtime.InteropServices;

namespace McWorldReader;

internal static class LevelDbNative
{
    private const string Lib = "LevelDB";

    // Bedrock compression levels (kZlibRawCompression = 4)
    public const int CompressionZlibRaw = 4;

    // ── options ─────────────────────────────────────────────────────────
    [DllImport(Lib)] public static extern IntPtr leveldb_options_create();
    [DllImport(Lib)] public static extern void   leveldb_options_destroy(IntPtr options);
    [DllImport(Lib)] public static extern void   leveldb_options_set_create_if_missing(IntPtr options, byte v);
    [DllImport(Lib)] public static extern void   leveldb_options_set_compression(IntPtr options, int v);
    [DllImport(Lib)] public static extern void   leveldb_options_set_filter_policy(IntPtr options, IntPtr policy);
    [DllImport(Lib)] public static extern void   leveldb_options_set_block_size(IntPtr options, nuint v);

    [DllImport(Lib)] public static extern IntPtr leveldb_filterpolicy_create_bloom(int bitsPerKey);
    [DllImport(Lib)] public static extern void   leveldb_filterpolicy_destroy(IntPtr policy);

    // ── readoptions ─────────────────────────────────────────────────────
    [DllImport(Lib)] public static extern IntPtr leveldb_readoptions_create();
    [DllImport(Lib)] public static extern void   leveldb_readoptions_destroy(IntPtr opts);
    [DllImport(Lib)] public static extern void   leveldb_readoptions_set_fill_cache(IntPtr opts, byte v);
    [DllImport(Lib)] public static extern void   leveldb_readoptions_set_verify_checksums(IntPtr opts, byte v);

    // ── db open/close ───────────────────────────────────────────────────
    [DllImport(Lib, CharSet = CharSet.Ansi, BestFitMapping = false, ThrowOnUnmappableChar = true)]
    public static extern IntPtr leveldb_open(IntPtr options, string name, out IntPtr errptr);
    [DllImport(Lib)] public static extern void leveldb_close(IntPtr db);

    // ── get ─────────────────────────────────────────────────────────────
    [DllImport(Lib)]
    public static extern IntPtr leveldb_get(IntPtr db, IntPtr readoptions,
        byte[] key, nuint klen, out nuint vlen, out IntPtr errptr);

    // ── iterator ────────────────────────────────────────────────────────
    [DllImport(Lib)] public static extern IntPtr leveldb_create_iterator(IntPtr db, IntPtr readoptions);
    [DllImport(Lib)] public static extern void   leveldb_iter_destroy(IntPtr iter);
    [DllImport(Lib)] public static extern byte   leveldb_iter_valid(IntPtr iter);
    [DllImport(Lib)] public static extern void   leveldb_iter_seek_to_first(IntPtr iter);
    [DllImport(Lib)] public static extern void   leveldb_iter_next(IntPtr iter);
    [DllImport(Lib)] public static extern IntPtr leveldb_iter_key(IntPtr iter, out nuint klen);
    [DllImport(Lib)] public static extern IntPtr leveldb_iter_value(IntPtr iter, out nuint vlen);
    [DllImport(Lib)] public static extern void   leveldb_iter_get_error(IntPtr iter, out IntPtr errptr);

    // ── memory ──────────────────────────────────────────────────────────
    [DllImport(Lib)] public static extern void leveldb_free(IntPtr ptr);

    // Helper: legge un puntatore a stringa C, lo converte in stringa managed
    // e libera la memoria con leveldb_free.
    public static string? ConsumeError(IntPtr errptr)
    {
        if (errptr == IntPtr.Zero) return null;
        string? msg = Marshal.PtrToStringAnsi(errptr);
        leveldb_free(errptr);
        return msg;
    }
}
