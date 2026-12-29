# Add-on sets for the catalogue

Whoever runs the [optional server](../server/README.md) can add looks of their own to furniture that the program builds from data. A set is **one JSON file, data only**:
no code, no pictures, no addresses. It lies in the folder `sets` of the server's `SH_DATA` as `<name>.json` (a–z, 0–9, `-`), and is read when a page opens;
nothing needs to be restarted. Without a server there are no sets, and nothing is missing.

A set changes how the furniture *we* build looks, for everybody on that server. Whole pieces of furniture come as [model packages](models/README.md), which a person installs in the app.

- `server/sets.mjs` passes the files on (`GET /api/sets`), read-only, to whoever may see the houses.
- `src/io/addon-sets.ts` asks for them at the start and after signing in, and keeps the last ones in the browser, so they are there without a connection.
- `src/catalog/looks.ts` checks every value. A set with a mistake is left out as a whole; the console says where the mistake is.
- `adoptLooks` (`src/catalog/index.ts`) makes the types that have looks anew. Everything that shows them (3D, plan, thumbnails, exports, the assistant) reads the type and needs to know nothing about sets.

**A house stays whole without its set.** It stores the type everybody has and the id of the look as a parameter (`look`), never the look itself. On a device that does not have
that look, the piece is shown in ours, in the same size and with the same parts; the inspector says so, and the id stays stored. What is exported (GLB, feezal,
Sweet Home 3D) is what was seen: meshes, without ids. The assistant's fixed instructions know only what everybody has; which looks there are here goes with the description of the house.

New pieces begin with the first look of the first set; the inspector offers all of them under "Ausführung" / "Version".

## Format

Lengths in millimetres, colours `#rrggbb`, names in German and English, at most 1 MB.

```json
{
  "format": "sourhouse-set", "version": 1, "id": "workshop",
  "name": {"de": "Werkstatt", "en": "Workshop"},
  "looks": [{
    "id": "workshop-angle",
    "name": {"de": "Winkelprofil", "en": "Angle section"},
    "sizes": {"w": [450, 900], "h": [225, 450], "d": [450, 600], "free": false},
    "add": 40,
    "frame": {"outline": [[-20, -20], [20, -20], [20, -16], [-16, -16], [-16, 20], [-20, 20]], "axis": 20, "finish": {"material": "metal", "params": {"kind": "steel"}}},
    "panel": {"thick": 3, "gap": 1, "finish": {"material": "metal-painted", "color": "#7d8a94"}},
    "handle": {"slot": [100, 12]},
    "base": {"feet": 30},
    "foot": [[0, 0], [15, 0], [15, 8], [5, 8], [5, 30], [0, 30]],
    "colors": [{"name": {"de": "Taubenblau", "en": "Dove blue"}, "color": "#7d8a94"}],
    "pieces": [{"label": {"de": "Werkbankschrank", "en": "Bench cabinet"}, "grid": "900 450 / 450 shelf drawers-3", "d": 600, "base": "feet"}]
  }]
}
```

| Field | |
|---|---|
| `sizes` | the widths of columns, heights of rows and depths there are. `free: true`: these are only offered, any other can be typed. Otherwise a typed outside measure the parts do not make changes nothing, and the nearest ones are offered |
| `add` | outside measure = sum of the columns (rows, the depth) + this; heights also + what it stands on |
| `frame.outline` | the section of the bars, `[across, up]` around their middle, 3 to 32 points |
| `frame.axis` | how far the middle of the outermost bars lies behind the outside |
| `frame.joint` | optional: something turned that sits where bars meet, `[radius, height]` from below to above, its middle at height 0. Without it the bars meet flush |
| `panel` | thickness, the gap to the bars, and the usual finish |
| `handle` | `{"slot": [length, height]}` cut into the front, or `{"turned": [[radius, out], …], "finish": …}` standing on it |
| `base` | heights of `feet`, `legs`, `castors`, `none`; what is missing is as high as ours |
| `foot` | turned, `[radius, height]` from the floor up |
| `colors` | what is offered for single cells; any other colour can be chosen too |
| `pieces` | up to 8 ready-made ones. `grid` is the structure as it is stored: `src/catalog/grid.ts` |

`material` and `params` are those of the material library (`src/materials/sets/`).
