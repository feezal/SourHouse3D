# Prompt: show houses from SourHouse3D at their best in feezal

This page is a self-contained task for a session in [feezal](https://github.com/feezal/feezal)'s repository. Copy everything below the line. To get a test file: open
SourHouse3D, *Beispielhaus* (example house), menu *Teilen* → *3D-Haus für feezal (GLB)* and *Sweet Home 3D (.sh3d)*; or, in a checkout of SourHouse3D next to feezal's,
`node scripts/check-feezal.mjs --demo --out <folder>`, which writes `feezal.glb` and `house.sh3d` and reads them with feezal's own code.

---

You work in feezal's repository, on the element `www/packages/@feezal/feezal-element-basic-house-3d` (paths below are relative to it). SourHouse3D is a new open-source web
application for modelling one's own house; it exports straight into the element's format `feezal-house/1`. The files load and work today, without any change: storeys,
rooms, doors and windows with moving leaves, lamps, furniture, cut roofs, sloped ceilings, bindings by stable ids. But the element throws away much of what they know.
Your task is to use it, in the order below. Each step is useful alone; stop after any of them.

Rules:

- **Files from the `.sh3d` importer must look and behave as before.** Everything here is an optional extra; a file without it takes today's path. The format's name stays.
- The element runs on wall tablets: no new cost on the tier `low` unless a step says so. Budgets: `import/budget.js`, `runtime/tiers.js`.
- Read `runtime/house-view.js`, `runtime/floors.js`, `runtime/natural.js`, `runtime/plan.js`, `runtime/state-layer.js` and the format notes in `format.js` first. Names of functions
  below are from December 2026; if they have moved, follow the meaning.
- Every step gets a unit test with a small hand-made scene, and a screenshot of the real file before and after. Document new extras where the format is documented.

## What is in the file

Uncompressed GLB with `KHR_mesh_quantization`, world metres, Y up; the tree, `pieces`, `ranges` and `leaf` nodes as the importer writes them. `house.source.app` is `"SourHouse3D"`.
Ids are the drawing's own and survive every new export, so bindings, saved views and floor choices stay valid. Angles are radians, colours `#rrggbb` (sRGB); `COLOR_0` is linear.

Beyond what the importer writes:

| Where | Extra | Meaning |
|---|---|---|
| house | `ground: {elevation, color, kind}` | the terrain's height (a cellar lies below it) and look |
| walls, floors, slabs, ceilings | `COLOR_0` on the merged mesh | the colour of every wall side, façade, floor and ceiling |
| room | `floor: {kind, color, angle, material, size?, pattern?}` | `kind`: `wood` `planks` `tile` `stone` `paving` `concrete` `carpet` `grass` `gravel` `soil` `water` `plain`; `size: [length, width]` of one plank or tile in metres; `angle` of the laying direction, clockwise on the plan; `pattern`: how it is laid, e.g. `plank` `strip` `herringbone` `chevron` `basket` for wood, `straight` `half` `herringbone` for tiles; treat unknown ones as `plank` or `straight` |
| room | `holes: [[[x, z], …], …]` | rings cut out of `polygon` (an island of walls, a room around another) |
| room | `outdoor: true` | a terrace, a balcony, a named part of the garden: no walls, no ceiling |
| roof piece | `eave`, `color` | height of the eave (absolute), colour of the covering. `roof: true` as before. `position[1]` is only where the storey view should cut: the eave of a roof over a knee wall, the *floor* for a flat roof or a porch |
| stairs piece | `staircase: true` | |
| zone and fence pieces | `zone`, `barrier` | lawn, terrace, hedge, railing … |
| light shafts | `catalogId: SourHouse3D#light-shaft` | the pit in front of a cellar window, an outdoor piece with the id `<window>~shaft`; it reaches below the lawn, which should be cut there |
| door, window | `openingType` | `window`, `terrace-sliding`, `door`, `door-front`, `door-garage` … |
| window | `tilt` | a roof window: its pitch from the horizontal; `angle` is the direction it faces |
| door, window | `shutter: {kind, color, closed, outside, position, size, motion}` | `kind`: `roller` (roller shutter), `venetian` (slats), `awning` (cloth); `closed` 0…1 as drawn; `position` (centre, bottom) and `size` `[width, height, depth]` of the **closed** curtain, which hangs outside in its guide rails. Its mesh is not in the file; box and rails are in the opening's frame |
| projector piece | `projector: {screen, throw, distance, lens, picture: {position, size, angle}}` | `screen`: id of the screen piece the picture lands on, `null` for a bare wall; `lens` and `position` (middle of the picture) absolute, `size` `[width, height]`; `angle` as for pieces: the way the picture looks into the room |
| screen piece | `screen: {position, size, projectors}` | its white area when it is lowered (the cloth itself is a `moving` node of the piece, `roll`), and the ids of the projectors that throw on it |
| leaf | `motion`, `open` | see below; `open` = 0…1 as drawn |
| node `moving` of a level | children with `kind: 'moving'` | furniture parts that move: wardrobe doors, drawers, curtains, an awning |

**`motion`**, in the coordinates of the node (its translation is the pivot, its mesh is in the closed position, state 0; state 1 = fully open):

| `type` | |
|---|---|
| `hinge` | `axis: [0, 1, 0]`, `turn`: rotate by `turn · state` |
| `slide` | `by: [x, y, z]`: move by `by · state` |
| `tilt` | `axis`, `turn`: rotate about a horizontal axis (a garage door, a tilted window) |
| `roll` | `by`: rolled up by this much; the mesh has a **morph target** (`morph: true`): weight = state |
| `gather` | `axis`, `to`: gathered along the axis to the share `to` of its width (a curtain); also a morph target |

A `moving` node also has `piece` (the id of the furniture it belongs to; the still parts are in that piece's `ranges`), `part`, and `state` (as drawn). The wrapper node `moving` carries `kind: 'furniture'`
and **no** `pieces`; it is a sibling of the merged nodes, because pieces are cut out of every mesh below those.

## A. The element, in this order

1. **Let the import button take the file** (`accept=".sh3d"` in `feezal-element-basic-house-3d.js`). For a `.glb`: `readPlan(bytes)`; if it is a house, store it the way the importer
   stores its result and skip the worker; if not, say so. Choosing the same house again replaces it and keeps all bindings.
   *Check:* import the example house by the button alone; bind a lamp; import a new export of it; the binding is still there.
2. **`look="auto"` chooses *natural*** when `source.app` is `SourHouse3D`; an explicit look wins. *Check:* unit test with and without `source.app`.
3. **Wall and ceiling colours.** Where the merged mesh has `COLOR_0`, the looks *natural* and *colors* use it (`_materialSet`: a variant with `vertexColors`; without the attribute, today's
   fixed colour). *clay* stays as it is; the dark tops of walls stay. *Check:* timber cladding on the example house's bay is brown, plaster is off-white; an old file renders the same pixels.
4. **Holes and stair wells.** Honour `holes` in the room floors of *natural*, in tints and light pools (`levelFloors`, `roomGeometry`) and in `pointInPolygon`. In *natural* the floor is drawn
   from the room polygon and closes the stair well, although the file's own floor mesh is cut: clip to that mesh or keep it. *Check:* in the upper storey one looks down the stairs; a click
   into a hole does not choose the surrounding room.
5. **Floors as drawn.** `floor` wins over guessing from `floorTexture` and the room's name; a floor the user chose in feezal wins over both. Use `angle`, `size`, `pattern`; make `planks` and `stone` reachable; new kinds
   `gravel`, `soil`, `water`; an unknown kind falls back to the plain colour. *Check:* parquet runs in the drawn direction with the drawn width.
6. **Roofs and stairs are building, not furniture.** With furniture switched off, pieces with `roof` or `staircase` stay. Cut **each roof by itself**, at its own `position[1]`, not all roofs of a storey at the lowest one.
   With `eave` present skip the search for slits at the ridge: the roofs are closed. *Check:* furniture off: roof and stairs still there; ground storey: neither the garage's nor the porch's roof covers its room.
7. **Shutters where they are.** With `shutter`, draw the pane at its `position` and `size`, outside, in its `color`, with slats for `roller` and `venetian` and a plain cloth for `awning`; the device's position lowers it from the top.
   Without a bound device show `closed`. Without the extra: today's pane. *Check:* from the street the closed shutter covers the pane, from inside one sees it behind the glass.
8. **Leaves that slide and swing up.** For a leaf with `motion`, move it by that (table above); `type: 'rail'` without `motion` stays put. A contact opens it fully or as far as today's hinged leaves, a device with a position
   (garage door) follows it. Leaves without a device stand at `open`. *Check:* the terrace door slides beside its fixed half, the garage door turns up under the ceiling, hinged doors as before.
9. **Furniture that moves.** Apply `state` through `motion` once, so nothing depends on the exported pose; then let a device be bound to a piece that has `moving` nodes: a cover to a curtain, a contact to a wardrobe
   door. `roll` and `gather` need `morphTargetInfluences`, so their materials must keep morphing when the view replaces them. The moving parts belong to `piece` for clicks, highlight, hiding and the storey offset.
   *Check:* a cover device draws the living room's curtains; hiding the piece hides rail **and** cloth.
    *Projector and screen* belong here, too: while the device bound to a piece with `projector` is on, draw `picture` as a lit rectangle a few millimetres in front of the screen or wall, from tier `medium` on with a faint
    light in front of it; with a `screen` only as far down as its cloth is lowered. *Check:* projector on: the picture lies on the lowered cloth; screen up: nothing hangs in the air.
10. **Roof windows.** With `tilt`, the pane, the leaf's axis and the blind lie in the roof's plane; no light falls through the roof from a vertical one. *Check:* a closed blind lies on the sash, seen from above and from the room.
11. **Ground.** *natural* puts its ground at `ground.elevation` in `ground.color` instead of below the lowest point, and leaves a hole for the cellar's storey view. Camera range, shadow size and default view come from the
    building; `outdoor` pieces and outdoor rooms must not push it out of the middle. *Check:* a house with a cellar stands in the ground, not on a pit; a large garden leaves the default view unchanged.
12. **Sloped ceilings.** They are in `ceilings` and show already. Wish: in a room view under the roof keep the slope opposite the camera, and let lamps' glow end at it.
13. **Textures**, only if the rest is done and only on `medium` and `high`: SourHouse3D could write base-colour textures (several primitives per node, each with its material; `ranges` would then name the primitive).
    Decide whether the element wants that, and write down the form; the exporter follows.
    What gains most are pictures of the person's own on the wall: without textures they are in the file as a grid of coloured points (`COLOR_0`, 40 on the longer side), recognisable from across the room only.

## B. The `.sh3d` importer: differences from Sweet Home 3D 7.5

Found by comparing with the program's own output. They concern every `.sh3d` file, not only ours.

14. **Roll turns the wrong way** (`import/models.js`, `pieceTransform`): `rotZ(piece.roll)` must be `rotZ(-piece.roll)`; today the right side goes up instead of down.
15. **Order of pitch and roll**: Sweet Home 3D applies pitch before roll. Matters only when both are set.
16. A tilted piece is centred by its **turned vertices**, not by its turned box: a few centimetres for models that do not fill their box.
17. **`<shelfUnit>` is ignored** (`import/sh3d.js`): one more tag beside `pieceOfFurniture`.
18. **Ceilings of the top level follow the walls** (gables, sloping walls) unless the room says `ceilingFlat`; the importer keeps them flat, so they stick out through a low roof.
19. **Stairs cut no hole** into the floor above (`staircaseCutOutShape`), a door's or window's `cutOutShape` is taken as a rectangle, `wallLeft`, `wallTop`, `wallWidth`, `wallHeight` are ignored.

*Check for B:* one small `.sh3d` per point as a fixture, written by hand (a ZIP with `Home.xml` and an OBJ); no file of a real home goes into the repository.

## Done when

- The example house, imported by the button, shows without any setting: coloured walls, the drawn floors, an open stair well, the roof cut away over the storey one looks into, shutters outside, sliding doors that slide.
- All existing tests pass, and an old `.sh3d` import gives the same picture as before.
- What you left out, and why, is written down, with any extra whose form you changed: the exporter (`src/io/feezal.ts` in SourHouse3D) has to follow.
