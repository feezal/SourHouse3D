# What a house from SourHouse3D adds to `feezal-house/1`

For developers of both programs. [feezal](https://github.com/feezal/feezal)'s 3D house element (`www/packages/@feezal/feezal-element-basic-house-3d`) reads houses in its
runtime format `feezal-house/1`: a GLB whose node tree says what everything is. Its importer for `.sh3d` files writes that format, and so does SourHouse3D
(`src/io/feezal.ts`), which knows more about a house and says it in **optional extras**. This page describes those extras as the exporter writes them now. The tree itself,
the pieces and their vertex ranges are described at the head of feezal's `format.js` and in
[research/sh3d-and-feezal.md](research/sh3d-and-feezal.md), part 4.

**State:** feezal reads what is on this page from **6.1.0** on (element 0.6.0), unless a line says otherwise. Older versions skip the extras and show the house plainer.
A reader takes the format's name as it is and must not ask for an extra: a file without it is shown as a file of the `.sh3d` importer is.

**Trying it:** `node scripts/check-feezal.mjs --demo` (or `--all`, or a file) exports a house and reads it with the code of a feezal checkout next to this one;
`--out <folder>` keeps `feezal.glb` and `house.sh3d`; `--installations` takes an invented house with a watered garden, a cellar with meters and a network
(`dev/installations-house.ts`) and lists its lines and their ends. `test/feezal.test.ts` and `test/feezal-installations.test.ts` guard what is promised here. Whoever changes a form changes this page, the test and, in feezal,
`format.js`.

**feezal's demo house** is made here: `node scripts/feezal-demo.mjs <folder>` writes `demo-house.glb` and the same house as a `.sourhouse`, always with the same bytes. The house is `dev/feezal-demo.ts`; its plan and its ids
are those of the house feezal built in code until 6.2.0 (MIT, by the same author, which may go into this repository), everything in it is made by our own code. People have bound devices to it, so
`test/feezal-demo.test.ts` holds every id, the room each piece is in, and the size: fewer than 20,000 triangles. The files are not kept in the repository. Whoever changes the export makes the GLB again for feezal.

## In general

- Uncompressed GLB with `KHR_mesh_quantization`, metres, Y up, the vertices in the world's coordinates; angles in radians, on the plan clockwise; colours `#rrggbb` in sRGB, `COLOR_0` linear.
- `house.source.app` is `"SourHouse3D"`. feezal then takes the look *natural* for `auto` and believes `roof` and `staircase` instead of guessing from names.
- **Ids are those of the drawing** and survive every new export, so bindings, saved views and floors chosen in feezal stay valid. Names are for people: what has none gets a word in the
  language of the program ("Dachfenster").
- **A level for the garden** (`FeezalOptions.garden`, for our own scripts, no switch in the program): what lies outside on one storey is in a level of its own beside it, at the same height, as a house drawn in
  Sweet Home 3D often has it. feezal shows levels of one height as one storey, named after both; it finds that storey by the id of either (`start`, a saved floor), and its own lists name only the first. Our document has no such
  level, because "the storey above" would be the garden, and an import makes one storey of the two: whoever wrote the id of the garden's level into a binding by hand gets the whole house shown instead. Rooms and pieces are not concerned, they are
  found by their own ids.
- What is deactivated or hidden is not in the file, neither its mesh nor a piece, nor a room for a deactivated area.
- Furniture and garden are thinned out until they keep to about 100,000 triangles, but no plate by more than 0.4 of its thickness: a cupboard's front would lie behind the dark of its joints. Railings and fences are not: their bars can be counted.
- The transform that brings a quantized mesh back to metres is on the merged node of a group of pieces (`furniture` `outdoor` `openings` `lights`), and its child `…#mesh` has none; everywhere else it is on the
  `…#mesh`. feezal up to 6.1.0 hangs a piece it cuts out (a lamp that is on) beside that child without copying the child's transform; with the transform there the lamp vanished as soon as it was lit.
- A material is its average colour, without a texture. Only the person's own pictures are images, see [Pictures](#pictures).

## House, rooms, surfaces

| Where | Extra | Meaning |
|---|---|---|
| house | `ground: {elevation, color, kind}` | the ground outside: how high it lies (a cellar is below it) and its look. **With slopes** it has `terrain: {node: 'ground', outline, low, high}` too: the sloping ground is a node `ground` of its own beside `outdoor` (one piece with the id `~ground`, without what is under the house, in ponds and in light shafts), `outline` is where it ends on the plan, `low` and `high` are its lowest and highest height. `elevation` is then 0.05 below `low`, so that a reader that knows nothing of it and paints one flat ground does not cover the slopes; one that knows it lets its flat ground begin at `outline`, at the height the edge of the node has |
| walls, floors, slabs, ceilings | `COLOR_0` on the merged mesh | the colour of every wall side, façade, floor and ceiling |
| room | `floor: {kind, color, angle, material, size?, pattern?}` | the floor as it is drawn, see below |
| room | `holes: [[[x, z], …], …]` | rings cut out of `polygon`: an island of walls, a room around another |
| room | `outdoor` | `true`: a terrace, a balcony, or an area of the garden that has a name; no walls, no ceiling. `false` also for a room drawn by hand that lies in the house: most of it within the outer walls or, where these do not quite meet, under the storey above, or under a roof and over the storey below. Somebody may also have said that it is living area. What stands in such a room is in `furniture` with the room's id. A terrace that lies for more than half under an upper storey counts as indoors, too. **Older exports say `true` for every room drawn by hand**, and have its pieces in `outdoor`; a file does not say which it is, exporting the house again puts it right |
| room | `floorElevation` | as ever, the height of the floor. For an area of the garden it is the height its surface is drawn at, usually below the storey's floor |

A named area of the garden is in the file twice, with one id: as a piece (`zone`) with its mesh, and as a room, so that lamps and sensors can be bound to it.

**`floor`**

- `kind`: `wood` `planks` (16 cm and wider) `tile` `stone` `paving` `concrete` `carpet` `grass` `gravel` `soil` `water` `plain`.
- `size: [length, width]` of one plank, tile or slab in metres. The length runs in the direction of `angle`. Pieces with one measure (hexagons, squares on their corner) have it twice; for loose
  stones it is the size of a stone.
- `pattern`: how the pieces are laid. Boards: `plank` `deck` `strip` `english` `herringbone` `chevron` `basket` `mosaic`. Tiles, slabs, pavers and bricks: `straight` `half` `third` `wild`
  `diagonal` `herringbone` `basket`. These feezal draws. It lays the following as a straight grid of the given size: `hexagon` `penny` `octagon` (tiles), `roman` (slabs), `mixed` `bone` `grid`
  (pavers), `arcs` (setts), `block` `flemish` (bricks). A name one does not know is to be taken as `plank` or `straight`.
- `material`: our own id of the material, for information.

## Pieces

| Where | Extra | Meaning |
|---|---|---|
| roof | `roof: true`, `eave`, `color` | `eave`: height of the eave (absolute); `color` of the covering. `position[1]` is where a storey view cuts: the eave of a roof over a knee wall, the *floor* for a flat roof or a porch. A carport or a pavilion also has `roof`, without `eave` |
| drive, ramp | `zone: 'paving'` | drawn as a roof that begins at the ground; an outdoor piece like any paved area, sloped, without `roof`, `eave` and `color`, so no storey view hides it |
| solar panels | `onRoof: true` | they lie on a roof and go with it. In the garden or on a wall they do not have it |
| railing of a roof terrace or a loggia | `barrier: 'railing'` or `'glass'`, `room` | an outdoor piece with the id `<room>~guard`, like any railing outside; a parapet says `railing`, too. The terrace itself is a room with `outdoor: true` whose `floorElevation` is the surface one walks on: it may lie a little above or below its storey's floor. The walls around a cut in the roof and the floor before a dormer's door belong to the roof's piece. A door in a dormer is a `window` with the catalogue name of a dormer, as its windows are |
| stairs | `staircase: true` | one piece with its railing, whatever its shape (turned ends, too); the hole above is in the mesh of the floor |
| ramp | `zone` | an area with a slope: the same as any area, its mesh is sloped and reaches down to the ground; as a room (when it has a name) `floorElevation` is its height at `centre` |
| area, fence | `zone`, `barrier` | what it is: `lawn` `meadow` `soil` `flowerbed` `paving` `gravel` `deck` `water` `pool`; `fence` `hedge` `railing` `glass` |
| light shaft | `catalogId: SourHouse3D#light-shaft` | the pit in front of a cellar window, an outdoor piece with the id `<window>~shaft`; it reaches below the lawn, which is to be cut there |
| lamp | `lightSources` | one per bulb: a tall paper lamp has three above each other. `power` is that of the strongest, not the sum |
| candles of a tree | `catalogId: SourHouse3D#<tree>-candles` | a lamp (`kind: 'light'`) of its own with the id `<tree>~candles` and a name of its own ("Licht Weihnachtsbaum"); the tree stays a piece of furniture. All candles are in its mesh, but it has **one** light source, in the middle of the tree, with a large `diameter`: feezal draws a glow and a pool on the floor for each source, and twenty pools on each other would be far too bright |
| light of a camera | `catalogId: SourHouse3D#camera-light-light` | the glass of an outdoor camera with a light is a lamp (`kind: 'light'`) of its own with the id `<camera>~light` and a name of its own ("Licht Kamera Tür"), with one light source; the camera stays a piece of furniture with `equipment: 'camera'` and its port `feed`. The head of an indoor camera is a `moving` node (`slide`): `state` 0 is retracted, 1 is out |
| door, window | `openingType` | `window` `window-blocks` (glass blocks: no leaves) `terrace-sliding` `door` `door-front` `door-garage` `door-sliding` (its leaves go along the wall, into it or over each other, each by its own `motion`) …; for information. The leaves have the colour of their finish, wood its average |
| roof window | `tilt` | its pitch from the horizontal; `angle` is the direction its front looks: into the room |
| door, window | `shutter` | see below |
| projector | `projector: {screen, throw, distance, lens, picture: {position, size, angle}}` | `screen`: id of the screen the picture lands on, `null` for a bare wall; `lens` and `position` (the middle of the picture) absolute, `size: [width, height]`; `angle` as for pieces: the way the picture looks into the room |
| screen | `screen: {position, size, projectors}` | its white area when it is lowered (the cloth itself is a `moving` node, `roll`), and the ids of the projectors that throw on it |
| television, monitor, laptop | `display: {on, position, size, angle}` | optional, **read by later versions of feezal only** (6.1.0 leaves it alone): the glass of its screen. `position`: its middle, absolute; `size: [width, height]`; `angle` as for pieces. `on`: whether it is shown switched on. The piece is in `furniture`, never in `lights`, and has no `lightSources`: a switch bound to it is not that of a lamp. A laptop's screen leans back by 17°, which is not said |
| air purifier | `airflow: {position, ring, height}` | optional, **read by later versions of feezal only** (6.1.0 leaves it alone): the piece blows its air out all round, horizontally, through a gap. `position`: the middle of the ring at half the height of the gap, absolute; `ring: [width, depth]`: its outer size in metres along the piece's own axes (`angle`); `height`: that of the gap. The side table with an air purifier has it: the gap is under its top, which stands out over the ring |
| 3D printer | `work: {kind, grows: {position, size}}`, `lightSources` | optional, **read by later versions of feezal only** (6.1.0 draws the printer and leaves these alone). The piece is in `furniture` with `kind: 'furniture'`, not in `lights`: a switch bound to it is not that of a lamp. `lightSources` as on a lamp, for the strip of light inside. `kind`: `printer`. `grows`: where the print grows: the middle of the plate's upper face as drawn, absolute, and `size: [width, depth]` in metres, its width along that of the piece (`angle`). What moves while it prints is under [Parts that work](#parts-that-work) |
| refuse bin | `waste: {kind, litres, level: {position, size}, top}` | optional, **read by later versions of feezal only** (6.1.0 draws the bin and leaves this alone), for showing when a bin is collected. `kind`: `residual` `paper` `organic` `packaging` `glass` `other`, from the bin's choice of what goes in; where nobody chose (it is then `residual`) an unmistakable name decides: "Papiertonne" is `paper`, "Biotonne" `organic`; `litres`: what it holds. `level`: the box of its body, which can be shown filling up: `position` is the middle of its underside, absolute, `size: [width, height, depth]` in metres along the piece's own axes (`angle`). `top`: the middle of the lid's upper side, absolute: the place for a sign above it. Every bin is a node of its own (`bin:<name>`, kind `furniture` or `outdoor` like the merged ones, with this one piece), whatever the triangle budget, and its id is that of the piece in the house. Its lid is a `moving` node with `motion: {type: 'tilt', axis, turn}`: a hinge about the horizontal `axis`, closed as drawn (`state` says how far it is open). The wheels of a bin that has some are one more `moving` node, `wheels:<name>` with `piece` and `part: 'wheels'`, **without `motion`**: nothing moves them, they are only apart from the body so that a level painted on it leaves them as they are. A reader that does not know them draws them as they stand; one that knows counts a click on them as one on the piece. `bag: true` (yellow bags only, missing elsewhere): bags are put out for the collection, so a reader may show them only shortly before it; the whole heap is this one node and nothing of it is merged elsewhere, so hiding the node hides all of it |
| awning | `awning: {state, travel, arms: [{shoulder, hand, elbow, length}]}` | optional, **read by later versions of feezal only** (an older one shows the awning as it is drawn, at whatever it is run out to). `state`: how far it is out, **0 = in, 1 = all out**. `travel`: the way of the front bar from in to out, `[x, y, z]` in metres and directions of the house. For each folding arm: `shoulder`, where it turns at the case, absolute; `hand`, where it holds the bar **when the bar is in**, absolute, so at a state s the hand is at `hand + travel · s`; `elbow`, the direction of length 1 its elbow goes to as the arm folds; `length` of each of its two halves. The elbow is at the middle between shoulder and hand, moved along `elbow` by √(length² − (half their distance)²). What moves is under [Awnings](#awnings) |
| wall box | `charger: {length, fixed, points: [{plugged, state}]}` | optional, **read by later versions of feezal only** (6.1.0 draws the box as it is shown in our own view and leaves this alone). `length`: of the cable, in metres; `fixed`: it hangs on the box, otherwise there is only a socket; one entry of `points` for each charging point, as drawn. The box is in `furniture`, not in `lights`. Its cables and lights are under [Wall boxes](#wall-boxes) |

A fence or railing is in `furniture` with the id of its `room` when most of it runs through or along that room, else in `outdoor`; a hedge around the house is outdoors. Areas are always in `outdoor`,
furniture and stairs go by where they stand.

What belongs to the building services has `equipment`, `sign`, `tech` and, where it applies, `spray`, `tank` and `radio` as well: see [Installations](#installations).

**`shutter: {kind, color, closed, outside, position, size, motion}`** — `kind`: `roller` (roller shutter), `venetian` (slats), `awning` (cloth). `closed`: 0…1 as drawn. `position` (centre, bottom) and
`size: [width, height, depth]` are those of the **closed** curtain, which hangs outside in its guide rails; `motion` (`roll`) points to where it is wound up. The curtain has no mesh in the file, the
reader draws it; box and rails are in the opening's frame.

**Hinged shutters: `shutter: {kind: 'hinged', style, closed, outside, color, leaves}`** — optional, **read by later versions of feezal only**. `style`: `panel` `louvre` `boards` `heart`, for information; `closed`: as above,
**0 = open, flat on the wall, 1 = closed**; `color`: that of the wood, its average. There is no `position`, `size` or `motion`, so that an older reader does not lower a curtain there. `leaves` are the names of the nodes that turn:
see [Hinged shutters](#hinged-shutters). The leaves of the window itself are in the piece's own `leaves`, as ever.

## Parts that move

Leaves of doors and windows are nodes `leaf` as ever, with two extras: `motion`, and `open` (0…1, as drawn). Moving parts of furniture are children of a node
`moving` in their level, each with `kind: 'moving'`, `piece` (the id of the furniture; its still parts are in that piece's `ranges`), `part`, `motion` and `state` (0…1, as drawn). The node around them has
`kind: 'furniture'` and **no** `pieces`; it is a sibling of the merged nodes, because pieces are cut out of every mesh below those. At present curtains (`gather`) and projection screens
(`roll`, and `slide` for the bar below the cloth) are such furniture, the door of the 3D printer and each leaf of a garden gate (`hinge`; the gate's `part` is `leaf`, one node for each leaf).

**`motion`** goes from state 0, closed, to 1, fully open; directions are those of the house, not of the piece.

| `type` | |
|---|---|
| `hinge` | `axis: [0, 1, 0]`, `turn`: turned by `turn · state` about the node |
| `tilt` | `axis`, `turn`: the same about a horizontal axis (a garage door, a tilted window) |
| `slide` | `by: [x, y, z]`: moved by `by · state` |
| `roll` | `by`: wound up by this much; the mesh has a **morph target** (`morph: true`), its weight is the state |
| `gather` | `axis`, `to`: gathered along the axis to the share `to` of its width; also a morph target |

**The pose in the file.** The mesh is always the closed one, relative to the node. How the *node* stands differs:

- A `leaf` stands closed, whatever `open` says: its translation is the pivot, it is not turned.
- A `moving` node with `hinge` or `slide` stands **in the pose of its `state`**, so that a viewer that knows no `motion` shows it as drawn: a hinge has its translation at the pivot and is turned by
  `turn · state`; a slide has its translation at the pivot **plus `by · state`**. To move it, take that back first.
- A `moving` node with `tilt` stands closed, at its pivot, whatever its `state`: a reader has to turn it by `turn · state`, or an open valve looks shut.
- `roll` and `gather`: the translation is the pivot, and the weight of the morph target is `state`.

### Hinged shutters

Optional, **read by later versions of feezal only**. Each leaf of hinged shutters is a mesh of its own, straps included, in a `moving` node beside the others. Its `piece` is the **window** (or terrace door, or the window of a dormer) it belongs to:

| Extra | |
|---|---|
| `part: 'shutter'`, `index` | 1 or 2. A single shutter has 1 only. `piece` and `index` are the same in every export of a house; the name of the node follows that of the window |
| `swing: {type: 'hinge', axis: [0, 1, 0], turn}` | what `motion` says elsewhere, to be read in the same way: turned by `turn · state` about the node |
| `state` | as drawn, **0 = closed, 1 = open**, like every moving part here. So it is **`1 − shutter.closed`** |

- **Why `swing` and not `motion`:** a contact bound to a piece drives all of its parts that have a `motion`. A window that is opened must not take its shutters along; only a cover bound to the window moves them. feezal passes over
  `moving` nodes without `motion`, so an older version shows the shutters as they are drawn, whatever the window does.
- **The pose** is that of a `moving` node with a `hinge`: the translation is the pin, the node is turned by `turn · state`, the mesh is the closed leaf. To move it, set the turn about y to `turn · state` of the new state.
- `turn` is at most 3.14, a little less than half a turn, and the two leaves of a pair turn in opposite directions. A reader that takes the shortest way between two poses therefore goes round the outside and not through the house.
- A cover at the position p (0 closed … 100 open, as covers count) is `state = p / 100` for both leaves. Pins and catches stay with the window's frame.

A window whose shutters are drawn a quarter closed:

```json
{"kind": "window", "id": "o-win", "leaves": ["leaf:hinge_2", "leaf:hinge_1"],
 "shutter": {"kind": "hinged", "style": "panel", "closed": 0.25, "outside": true, "color": "#7a1f2b", "leaves": ["shutter:Küche Nord:1", "shutter:Küche Nord:2"]}}
{"kind": "moving", "piece": "o-win", "part": "shutter", "index": 1, "swing": {"type": "hinge", "axis": [0, 1, 0], "turn": -3.14}, "state": 0.75}
{"kind": "moving", "piece": "o-win", "part": "shutter", "index": 2, "swing": {"type": "hinge", "axis": [0, 1, 0], "turn": 3.14}, "state": 0.75}
```

### Awnings

Optional, **read by later versions of feezal only**. A folding-arm awning (`catalogId: SourHouse3D#awning`) has, beside its piece with the case and `awning` (see the table above), these `moving` nodes with its id as `piece`:

- **The front bar with the valance:** `motion: {type: 'slide', by}`, `by` = `travel`. Its mesh is the bar when it is **in**; `state` is how far it is **out**, the same number as `awning.state`. As every slide it stands in the pose of its state.
- **The cloth** (`part: 'cloth'`, stripes and all): `motion: {type: 'roll', by}`, `morph: true`. Its mesh is the cloth **all out**, and the morph target rolls it up at the case. So here the order is the other way round, as with every `roll`: its `state`, and the weight of the morph target in the file, is how far it is rolled **in**, `1 − awning.state`. With `awning.state` s the bar goes to s and the cloth to 1 − s; the front edge of the cloth then lies on the bar at every s.
- **The arms:** for each arm two nodes with `part: 'arm'`, `arm` (0, 1, …, in the order of `awning.arms`) and `half` (0: shoulder to elbow, 1: elbow to hand). They have **no `motion` and no `state`**, because the angle of an arm does not grow evenly with the way of the bar. Each stands as drawn, its translation at its joint: the shoulder, or the elbow as it is at the drawn state. To move them, work out the elbow for the drawn state and for the new one from `awning`; half 0 is turned about the shoulder from the one direction shoulder → elbow to the other, half 1 is put at the new elbow and turned from elbow → hand to elbow → hand.

A reader that knows none of this shows bar, cloth and arms where they are drawn.

### Parts that work

Optional, **read by later versions of feezal only**. The head, the beam it runs on and the bed of a 3D printer go to and fro while it prints. Each is a `moving` node beside the others, with `piece` and
`part` (`head`, `beam`, `bed`), but with **no `motion` and no `state`**: a contact bound to the piece drives everything that has a `motion`, and that is the door alone. feezal 6.1.0 passes over nodes
without `motion`, so they stand still. Instead they have

`work: {a, b, progress}` — each optional, `[x, y, z]` in metres and in directions of the house: the travel across, the travel in depth, and the travel from 0 to 100 %. A part stands at its place in the
file `+ a · A + b · B + progress · P`, with A, B and P from 0 to 1 and the same for all parts of the piece; the file has them where all three are 0. The head has `a` and `b`, the beam `b`, the bed
`progress`, downwards: 45 % of the way it could go, because a tower of full height looks wrong. The top of what grows in `grows` stays at the nozzle.

A half-finished print that somebody has put on the bed in our own view is not in the file, and head, beam and bed are where their ways begin all the same.

### Wall boxes

Optional, **read by later versions of feezal only**. The case is a piece like any other; each cable and each light is a `moving` node beside the others, with `piece` (the id of the box), `part` and
`point` (from 1), and with **no `motion` and no `state`**, so feezal 6.1.0 passes over them and draws them as they are.

| Node | Extras | |
|---|---|---|
| cable, hung up | `part: 'cable'`, `cable: {state: 'hung', shown}` | loops and plug on the box. Not there for a box with a socket only |
| cable, plugged in | `part: 'cable'`, `cable: {state: 'plugged', shown, car, path, length}` | the loops that are left on the box, the cable to the car, the plug, the port and its open flap. Only there when a car with a port is in reach, whether or not it is plugged in as drawn |
| light | `part: 'led'` | the strip of this point, a mesh of its own with a glowing material |

- **One of the two cables is shown** (`shown: true`), the other has the node **`scale: [0, 0, 0]`**, which glTF names for what is there but not visible. To switch, set the scale of one to 1 and of the other to
  0, or use `visible` and set both scales to 1. When a box has one of the two only, there is nothing to switch: a box out of reach keeps its cable on the hook, a socket has nothing hanging on it.
- **`path`**: the middle of the cable from the box to the car, points `[x, y, z]` in metres, absolute like `position`, closer together where it bends. **In the order of the points the car is being charged**; when it feeds
  the house, the flow runs backwards. The loops left on the hook are not in it. The cable is 21 mm thick, so a tube of 12 to 13 mm radius around the path covers it.
- `length`: what is needed from the box to the car, in metres; `car`: the id of the car, a piece too. A car is taken by one point only, and the path keeps clear of walls, furniture and the cars.
- **`state`** of a point and the colour of its light: `free` `#53c26b`, `connected` (plugged in, no power) `#f2b233`, `charging` `#2f86ff`, `fault` `#e5443c`. Power and the direction of the flow are not in the file; they
  come from the home automation.

## Installations

Pipes, hoses and cables, and what the things they join are: meters, valves, pumps, tanks, sprinklers. Optional, **read by later versions of feezal only**. An older one shows the things as the furniture they are, levers
and lights included, does not show the lines, because they have no mesh in the file, and passes over the rest.

**What one does not know.** More media, kinds and sorts of equipment will come. A line of an unknown `medium` or `kind` is a plain tube in its `color`; a piece with an unknown `equipment` is a piece like any other, without presets; an unknown
`part` stands as it is; an unknown `role` lets through. Extras one does not know are passed over.

### Lines

On the **house**, and only when it has lines:

```json
"installation": {
  "version": 1,
  "lines": [
    {
      "id": "ln7", "name": "Schlauch Beet", "medium": "garden", "kind": "hose", "level": "l0", "diameter": 0.019, "length": 12.5, "color": "#3f7f46",
      "path": [[4.2, 0.01, 9], [4.2, 0.01, 6.1], [4.35, 0.01, 5.95], [9.8, 0.01, 5.95]],
      "from": {"piece": "i41", "port": "out"}, "to": {"piece": "i52", "port": "in"}
    },
    {
      "id": "ln8", "medium": "garden", "kind": "drip", "level": "l0", "diameter": 0.016, "length": 6, "spacing": 0.3, "color": "#6b4a34",
      "path": [[6, 0.01, 5.95], [6, 0.01, 0]], "from": {"line": "ln7", "at": 4.7}, "to": null
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `version` | 1. Raised only when a field changes its meaning; new fields come without that |
| `id`, `name`, `named` | the id of the drawing; `name` only when there is one, and `named: true` when it is the person's own, as on a [piece](#things) |
| `medium` | `power`, `water` (drinking water in the house), `garden` (water outside that system: watering, pool, nutrient solution), `gas`, `heat`, `data`, `air` |
| `kind` | `pipe`, `hose`, `drip`, `cable`, `duct`, `radio` (a hop through the air) |
| `role` | heating only, and only when it was said: `flow` or `return` |
| `level` | the id of the storey it is drawn on. A riser reaches up to the next floor and meets the line there |
| `diameter` | outside, metres; 0 for `radio` |
| `length` | metres along the route as the person typed it. In round bends `path` is a little shorter |
| `spacing` | drip lines only, and there always: metres between two emitters, the first half of that from the start |
| `color` | `#rrggbb`: the colour it has in the house, its own or that of its kind (a green hose, a copper pipe, a grey cable). Missing for `radio`, of which nothing is to be seen, unless the person chose one |
| `path` | the middle of the line as drawn, `[x, y, z]`, absolute, closer together where it bends; always two points or more, for `radio` exactly two. **A positive value flows in the order of the points**, a negative one against it |
| `from`, `to` | what the first and the last point are joined to, see below |
| `properties` | the person's own keys and values, as on a piece; only when there are any |

- **There is no mesh of a line in the file.** Whoever shows them draws a tube of `diameter` around `path`. Lines are not cut or lowered with the walls.
- **An end** is `{piece, port?}`: a piece of this file, and the `id` of one of its `tech.ports` where the line goes into one; `{line, at}`: a joint on another line of the same medium, `at` metres along that line's `path`; or `null`: an open
  end. What an end names is always in the file: an end at something deactivated, or on a hidden storey, is open.
- **Where two lines meet end to end, each names the other**, also over two storeys: one has `to: {line: "b", at: 0}`, the other `from: {line: "a", at: <its length>}`. That is one joint.
- **The graph.** Nodes are pieces and joints, lines are edges; a line with joints on it is to be cut there. Lines of different media meet only in a piece, so what lets two media through (a tap: `water` and `garden`) joins them.
- **Everything is in the file**, whatever category the person has hidden on the screen. What is deactivated is not.
- Categories for showing and hiding, the same six as in our own view: `power`; `water`; `heating` (media `gas` and `heat`); `data`; `garden`; `air`. A medium one does not know belongs to none.

### Things

Extras of a piece:

```json
{
  "id": "i41", "catalogId": "SourHouse3D#outdoor-tap", "name": "Außenwasserhahn", "equipment": "tap", "sign": [4.2, 0.61, 9.05],
  "tech": {
    "role": "pass", "media": ["water", "garden"], "category": "garden", "gate": false,
    "ports": [{"id": "in", "medium": "water", "position": [4.2, 0.56, 9.12], "name": "Zulauf"}, {"id": "out", "medium": "garden", "position": [4.2, 0.5, 9], "name": "Ausgang"}]
  }
}
```

| Extra | Meaning |
|---|---|
| `equipment` | what the piece is, for presets of signs and bindings. Now: `service-head` `electricity-meter` `meter-cabinet` `distribution-board` `switch-actuator` `inverter` `battery` `pv` `wallbox` `socket` `energy-manager` `junction-box` `changeover-switch` · `water-entry` `water-meter` `water-filter` `valve` `leak-sensor` `water-softener` `lifting-unit` · `gas-entry` `gas-meter` `gas-boiler` `storage-tank` `heating-manifold` `pump` `heat-pump` `radiator` `heat-meter` `expansion-vessel` `oil-tank` `pellet-boiler` `solar-thermal` · `ventilation-unit` `air-valve` · `tap` `irrigation-controller` `valve-box` `sprinkler` `dripper` `hose-reel` `tank` `soil-sensor` `rain-sensor` · `pool` `pool-skimmer` `pool-inlet` `filter` `dosing-pump` `salt-chlorinator` `solar-absorber` `water-probe` · `grow-bed` `grow-tent` `plant-lamp` `air-pump` · `line-entry` `modem` `router` `switch` `access-point` `patch-panel` `network-cabinet` `network-socket` `nas` `hub` `powerline-adapter` `server` `ups` `multiswitch` `satellite-dish` `tv-aerial`, and more will come |
| `sign: [x, y, z]` | where a sign with values stands, absolute: over the middle of its top, or before its upper edge where it hangs high |
| `tech.role` | `source` gives (the service head, the water entry, solar panels: the world outside), `sink` takes, `pass` lets through (a meter, a valve, a distribution board), `store` keeps (a battery, a tank; also a boiler or a heat pump, which take one medium and give another) |
| `tech.media` | the media that meet in it |
| `tech.category` | the category it is hidden with, or `null`: it belongs to its room or to the house and is hidden with none (a socket, a radiator, a wall box, solar panels, a heat pump outside, a rain barrel). In a view of one category such a piece counts by its `media` |
| `tech.gate` | only on what can be shut or switched: `true` open or running, `false` shut or off, as drawn |
| `tech.pump` | `true`: it drives. Missing elsewhere |
| `tech.ports` | where lines go in and out: `id`, `medium`, `position` (absolute), `name` for people, in the language of the program. Empty for a thing without any. `direction`: `in` or `out`, which way something runs there, seen from the thing; missing where both are normal (network, battery, junction box). `open`: only where the port opens and shuts alone (an outlet of a valve box, a channel of a switching actuator, the grid and the other source at a changeover switch, of which one is always shut), as drawn; the piece then has no `tech.gate` |
| `spray` | what a sprinkler wets, see below |
| `tank: {litres, level: {position, size}, top}` | a container whose level can be shown: `level` and `top` as in `waste` of a refuse bin |
| `radio: {position, reach}` | how far somebody said that it reaches, in metres from `position`; an illustration. For access points and repeaters |
| `meets: {kind, id}` | what the piece is joined with **without a line**: `kind` is `pool` (it sits at the edge of a pool: skimmer, inlet) or `tank` (it stands in a tank: a submersible pump), see below. Missing when nothing of that kind is there |

**`meets`** closes a circle that lines alone leave open: the water goes from the inlet to the skimmer through the basin, and from a tank into the pump that stands in it. Everything at one pool names the same `id`, and so does everything in one
tank: take them as joined, as if a line without length lay between them, in the medium of their ports. For a `tank`, and for a pool that stands on the lawn or a tub, `id` is that of its piece, which is joined with them by its own ports too. For
a pool dug into the garden it is the id of the area in the drawing; an area has no piece, and only one with a name of its own is in the file as a room of that id. So compare the ids, and do not rely on finding the thing.

```json
{"id": "i60", "catalogId": "SourHouse3D#pool-skimmer", "equipment": "pool-skimmer", "meets": {"kind": "pool", "id": "z4"}, "tech": {"role": "store", …}}
```

**Ids of ports stay.** They are the same in every export, whatever the thing is called, however large it is and whatever is switched; so they can be bound. Several of a kind are numbered from 1 (`out1`, `out2` …), and what is added comes at the
end: with more or fewer outlets the others keep their ids. Only another sort of thing has other ports (a buffer tank in place of one for hot water). `name` of a port is made by the program, in its language, and never the person's.

**`named: true`** stands on a piece or a line, of any sort and not only here, when its `name` is the person's own. It is missing when the program made the name ("Absperrventil") and on everything in older files, so whoever reads it can say "the valve" to one and "Hahn
Garten" to the other. Names that came with an imported drawing count as the person's, unless they are our own word for the thing.

**`spray`** is one of two shapes. `position` is the nozzle, absolute, where it is **while it sprays** (of a pop-up sprinkler: raised). The drops rise `rise` metres above it; the ground they fall on lies at the height `ground`.

- `{shape: 'sector', position, reach, from, to, rise, ground}`: as far as `reach` metres, over the directions `from` to `to`, clockwise on the plan. Directions are like `angle` of a piece: at the angle a one looks to `[−sin a, cos a]` in x and z, 0 is
  down the plan. `from` lies in 0 … 2π and `to` after it, so it may be more than 2π; all round is exactly 0 to 2π.
- `{shape: 'box', position, size: [width, length], angle, rise, ground}`: a rectangle. The middle of its near side is under the nozzle, and it reaches `length` in the direction `angle`.

### Their parts

`moving` nodes as under [Parts that move](#parts-that-move), each with `piece` and `part`:

| `part` | Extras | |
|---|---|---|
| `lever` | `motion`, `state`, `port?` | what the gate moves: a lever, a tap's handle, a hand wheel. **0 shut, 1 open**, as drawn. In a valve box there is one for each valve, and `port` says whose outlet it opens; elsewhere it goes with `tech.gate` |
| `riser` | `motion` (`slide`), `state` | of a pop-up sprinkler: 0 down in the lawn, 1 up |
| `lid`, `door` | `motion`, `state` | of a valve box, of a distribution board: 0 closed, 1 open. They do **not** go with a gate |
| `disc`, `wheel`, `head` | `work: {spin}` | what turns steadily: the disc of an electricity meter, the small wheel of a water meter, the head of an impact sprinkler |
| `tube` | `work: {spin, swing}` | of an oscillating sprinkler: it does not go round, it rocks |
| `led` | | the lights of the piece, a mesh of its own, all of a piece in one node. Its vertex colours are those of the light as drawn (dull when it is out); a reader makes it glow. Colours that mean the same as on a [wall box](#wall-boxes): fine `#53c26b`, waiting `#f2b233`, working `#2f86ff`, fault `#e5443c` |
| `flame` | | of a boiler, behind its small window, a mesh of its own. **Always there; when the boiler is drawn off the node has `scale: [0, 0, 0]`.** To switch, set the scale to 1 or 0, as with the cables of a wall box |

- **`work.spin: [x, y, z]`** is the line it turns about: length 1, in directions of the house, through the node's origin. Such a node has no `motion` and no `state`, so a contact bound to the piece does not move it, and it stands as drawn until something
  flows. How fast it turns, and which way round, is the reader's to choose. The head of an impact sprinkler goes to and fro between `spray.from` and `spray.to`, and round when these are all round.
- **`work.swing`**: where it is there the part rocks about `spin` by so many radians to either side of how it stands. What is thrown goes over the rectangle of `spray` from one end to the other as it rocks.
- A part is called `wheel` only when it turns by what flows; a hand wheel is a `lever`.
- A **wall box** has `equipment`, `sign` and `tech` too; its cables and lights stay as described under [Wall boxes](#wall-boxes), with `point`.

## Pictures

The person's own pictures, in frames on the wall, and what is on a screen that is on. **Read as images from feezal 6.2.0 on** (element 0.7.0). Older ones show coloured points, coarse close up. feezal's `format.js` decides on the form.

- Images are on the merged meshes of pieces only: further primitives after those for `opaque` and `glass`, one per image, each with a material of its own (`picture`, opaque) that has a `baseColorTexture`.
  `TEXCOORD_0` from 0 to 1, (0, 0) is the upper left corner; clamped at the edges.
- `ranges.textured: [[primitive, first, count], …]` on the piece says which vertices are its own.
- **At most 8 images in a house, up to 512 px on the longer side**, JPEG at quality 0.85 in a `bufferView`: that is what feezal draws. The 8 pictures with the largest area on the walls are chosen. A picture that hangs twice is one image.
- An image is only the part of the picture that the frames show, all its frames together, so a strongly zoomed one stays sharp and what is cropped away is not in the file. The coordinates say how it is cropped, moved, zoomed and mirrored.
- From the ninth on a picture is a grid of coloured points in `opaque`. feezal would draw a further image as a plate in its average colour.

**For both, old and new.** Every picture is a grid of at most 40 fields on the longer side (fewer when many hang in the house; about 40,000 triangles together), and its points have their colour in `COLOR_0`.
Where there is an image, the primitive of the image **shares** `POSITION`, `NORMAL` and `COLOR_0` with `opaque` and has only an index of its own; `TEXCOORD_0` is a sparse accessor over the same vertices. So the range in
`textured` lies within the piece's range in `opaque`, and no triangle is there twice. feezal up to 6.1.0 takes every primitive that is not glass for the opaque one and looks its vertices up in `ranges.opaque`: it finds the right piece
and draws the coloured points. With vertices counted from 0 it would give all pictures to the first piece of the mesh, often a roof, and without `COLOR_0` they would be black.

**Size.** With detailed pictures an image adds about 50 kB and the points of one frame about 33 kB: ten pictures, one of them in two frames, made a file 0.75 MB larger (0.37 MB of it the points that older files have, too).

**Screens.** A television that is on has its picture in the same form: the person's own, or the one the program brings along. Of an animated GIF it is **the first frame, a still picture**: glTF knows no moving ones, and neither the GIF nor
a note that there is one is in the file. Whoever wants a film on it in feezal has the place in `display`. One that is off is dark glass without a picture.

Without the switch "3D export with own pictures" the frames are empty, a screen with a picture of the person's own is black, and neither images nor colours are in the file; the picture the program brings along stays. Walls, floors, slabs, ceilings, leaves and moving parts have no pictures.
