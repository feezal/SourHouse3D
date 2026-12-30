# Artwork

The logo of SourHouse3D is a lemon with a dry look, the lemon-guy. His head is the mark and the icon; all of him, holding a folding rule bent
into a house, stands on the banners. He belongs on the logo, the README, the website and the about line. The program itself stays a calm
tool: he appears nowhere in the working interface.

Everything is drawn by our own code in `artwork/tools/`. Change the code, never the files it writes.

| Where | What |
| --- | --- |
| `artwork/svg/` | the drawings: `mark-*` (the head: light, dark, one colour), `figure-*` (all of him), `lockup-*` (mark and name, beside and below), `icon*` (on the tile), `small-*` (16, 24 and 32 px, each drawn for its size) |
| `public/` | `favicon.svg` (light and dark, and a drawing of its own up to 20 px), `favicon.ico` (16, 32, 48), `icon-180.png` (touch icon, opaque), `icon-192.png`, `icon-512.png`, `icon-maskable-*.png` (the head inside the safe zone) |
| `desktop/build/` | `icon.png`, `mark.png`, `small/`: what `desktop/scripts/icons.mjs` makes the icons of all systems from ([desktop.md](desktop.md)) |
| `docs/images/` | `header-light.jpg`, `header-dark.jpg` (the README), `social-preview.png` (1280 × 640, uploaded by hand in the repository's settings on GitHub) |
| `src/ui/mascot.ts` | the head for the about line at the end of the menu at the top right |

## Making it again

```sh
node artwork/tools/build.mjs      # the drawings, favicon.svg, src/ui/mascot.ts
node artwork/tools/raster.mjs     # the pictures: PNG, ICO, JPEG (uses the browser of the tests)
```

The banners show the shipped example house with its roof off, taken with the program itself. That picture is not kept; take it first,
with a dev server running, and the banners are made along:

```sh
npx vite --port 5173 &
node artwork/tools/capture.mjs 5173   # writes artwork/shots/storey.jpg
node artwork/tools/sheet.mjs 5173 sheet.png   # afterwards: everything on one sheet, to look at
```

Look at the sheet after every change, the small sizes at their real size: 16 and 24 px are drawn on the pixel grid (`guyTiny` in
`marks.mjs`), 32 and 48 px with a heavier line and larger eyes (`small` in `build.mjs`).

## Colours and letters

Ink `#27272a` and paper `#ffffff` are the program's own text and surface; lemon `#ffdc2e`, zest `#f2b90c`, leaf `#4d7c0f` (on dark `#84b62b`).
On a dark ground the head has no outline. The tile of the icon is always the dark one: there the yellow carries best.

The letters are Barlow SemiBold, Regular and Medium (The Barlow Project Authors, SIL Open Font License 1.1). The font files are not in the
repository: the outlines of the texts in use are kept in `artwork/letters.json`. A new text needs the fonts once: put `Barlow-*.ttf` into
a folder `fonts/` beside an installed `opentype.js`, and name that folder in `ARTWORK_FONTS`.
