# WorldEdit Bedrock PRE ALFA VERSION

Plugin WorldEdit-like per Minecraft Bedrock Edition, scritto in TypeScript con la Script API.

## Funzionalità

- **Selezione** con ascia di legno (Pos1/Pos2)
- **Set / Replace** blocchi con block picker visuale
- **Copy / Cut / Paste / Flip / Rotate** clipboard
- **Undo / Redo** (max 15 step)
- **Walls / Outline / Hollow** bordi selezione
- **Expand / Contract** selezione
- **Naturalize / Overlay** effetti terreno
- **Count / Size** informazioni selezione
- **Cube / Sphere / Cylinder / Pyramid** forme geometriche
- **Stack / Shift** duplica e sposta
- **Save / Load** strutture tramite Structure Block nativa (cross-world)
- **McWorldReader** — tool C# per estrarre strutture da file `.mcworld`

## Requisiti

- Minecraft Bedrock 1.21+
- Node.js 18+
- .NET 8 (solo per McWorldReader)

## Installazione

```bash
npm install
npm run build
npm run deploy
```

Il deploy copia automaticamente il pack in:
```
%AppData%\Minecraft Bedrock\Users\Shared\games\com.mojang\development_behavior_packs\worldedit-bp
```

## Comandi principali

Tutti i comandi si usano con `/function <cmd>` oppure `/scriptevent we:<cmd>`

| Comando | Descrizione |
|---------|-------------|
| `wand` | Attiva/disattiva ascia selezione |
| `set` | Riempi selezione |
| `copy` / `paste` | Clipboard |
| `undo` / `redo` | Annulla/ripristina |
| `save` | Salva struttura selezionata |
| `load` | Carica struttura |
| `help` | Lista completa comandi |

## McWorldReader

Tool C# per estrarre strutture da file `.mcworld` scaricati da internet.

```bash
cd tools/McWorldReader

# Estrai tutte le strutture da un mondo
dotnet run -- mappa.mcworld --multi --only house,village_house --min-y 60

# Estrai struttura specifica con coordinate
dotnet run -- mappa.mcworld --minx 118 --maxx 141 --miny 63 --maxy 80 --minz 374 --maxz 395 --name cabin
```

## Struttura progetto

```
src/                    TypeScript sorgenti
worldedit-bp/           Behavior pack compilato
  functions/            Comandi .mcfunction
  scripts/              JS compilato
tools/McWorldReader/    Tool C# per import strutture
```
