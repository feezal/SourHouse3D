# What a house from SourHouse3D adds to `feezal-house/1`

For developers of both programs. [feezal](https://github.com/feezal/feezal)'s 3D house element (`www/packages/@feezal/feezal-element-basic-house-3d`) reads houses in its
runtime format `feezal-house/1`: a GLB whose node tree says what everything is. Its importer for `.sh3d` files writes that format, and so does SourHouse3D
(`src/io/feezal.ts`), which knows more about a house and says it in **optional extras**. This page describes those extras as the exporter writes them now. The tree itself,
the pieces and their vertex ranges are described at the head of feezal's `format.js` and in
[research/sh3d-and-feezal.md](research/sh3d-and-feezal.md), part 4.

**State:** feezal reads what is on this page from **6.1.0** on (element 0.6.0), unless a line says otherwise. Older versions skip the extras and show the house plainer.
A reader takes the format's name as it is and must not ask for an extra: a file without it is shown as a file of the `.sh3d` importer is.

**Trying it:** `node scripts/check-feezal.mjs --demo` (or `--all`, or a file) exports a house and reads it with the code of a feezal checkout next to this one;
`--out <folder>` keeps `feezal.glb` and `house.sh3d`. `test/feezal.test.ts` guards what is promised here. Whoever changes a form changes this page, the test and, in feezal,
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
| house | `ground: {elevation, color, kind}` | the ground outside: how high it lies (a cellar is below it) and its look |
| walls, floors, slabs, ceilings | `COLOR_0` on the merged mesh | the colour of every wall side, façade, floor and ceiling |
| room | `floor: {kind, color, angle, material, size?, pattern?}` | the floor as it is drawn, see below |
| room | `holes: [[[x, z], …], …]` | rings cut out of `polygon`: an island of walls, a room around another |
| room | `outdoor` | `true`: a terrace, a balcony, or an area of the garden that has a name; no walls, no ceiling |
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
| stairs | `staircase: true` | one piece with its railing, whatever its shape (turned ends, too); the hole above is in the mesh of the floor |
| ramp | `zone` | an area with a slope: the same as any area, its mesh is sloped and reaches down to the ground; as a room (when it has a name) `floorElevation` is its height at `centre` |
| area, fence | `zone`, `barrier` | what it is: `lawn` `meadow` `soil` `flowerbed` `paving` `gravel` `deck` `water` `pool`; `fence` `hedge` `railing` `glass` |
| light shaft | `catalogId: SourHouse3D#light-shaft` | the pit in front of a cellar window, an outdoor piece with the id `<window>~shaft`; it reaches below the lawn, which is to be cut there |
| lamp | `lightSources` | one per bulb: a tall paper lamp has three above each other. `power` is that of the strongest, not the sum |
| candles of a tree | `catalogId: SourHouse3D#<tree>-candles` | a lamp (`kind: 'light'`) of its own with the id `<tree>~candles` and a name of its own ("Licht Weihnachtsbaum"); the tree stays a piece of furniture. All candles are in its mesh, but it has **one** light source, in the middle of the tree, with a large `diameter`: feezal draws a glow and a pool on the floor for each source, and twenty pools on each other would be far too bright |
| door, window | `openingType` | `window` `terrace-sliding` `door` `door-front` `door-garage` …; for information. The leaves have the colour of their finish, wood its average |
| roof window | `tilt` | its pitch from the horizontal; `angle` is the direction its front looks: into the room |
| door, window | `shutter` | see below |
| projector | `projector: {screen, throw, distance, lens, picture: {position, size, angle}}` | `screen`: id of the screen the picture lands on, `null` for a bare wall; `lens` and `position` (the middle of the picture) absolute, `size: [width, height]`; `angle` as for pieces: the way the picture looks into the room |
| screen | `screen: {position, size, projectors}` | its white area when it is lowered (the cloth itself is a `moving` node, `roll`), and the ids of the projectors that throw on it |
| air purifier | `airflow: {position, ring, height}` | optional, **read by later versions of feezal only** (6.1.0 leaves it alone): the piece blows its air out all round, horizontally, through a gap. `position`: the middle of the ring at half the height of the gap, absolute; `ring: [width, depth]`: its outer size in metres along the piece's own axes (`angle`); `height`: that of the gap. The side table with an air purifier has it: the gap is under its top, which stands out over the ring |
| 3D printer | `work: {kind, grows: {position, size}}`, `lightSources` | optional, **read by later versions of feezal only** (6.1.0 draws the printer and leaves these alone). The piece is in `furniture` with `kind: 'furniture'`, not in `lights`: a switch bound to it is not that of a lamp. `lightSources` as on a lamp, for the strip of light inside. `kind`: `printer`. `grows`: where the print grows: the middle of the plate's upper face as drawn, absolute, and `size: [width, depth]` in metres, its width along that of the piece (`angle`). What moves while it prints is under [Parts that work](#parts-that-work) |
| refuse bin | `waste: {kind, litres, level: {position, size}, top}` | optional, **read by later versions of feezal only** (6.1.0 draws the bin and leaves this alone), for showing when a bin is collected. `kind`: `residual` `paper` `organic` `packaging` `glass` `other`, from the bin's choice of what goes in; `litres`: what it holds. `level`: the box of its body, which can be shown filling up: `position` is the middle of its underside, absolute, `size: [width, height, depth]` in metres along the piece's own axes (`angle`). `top`: the middle of the lid's upper side, absolute: the place for a sign above it. Every bin is a node of its own (`bin:<name>`, kind `furniture` or `outdoor` like the merged ones, with this one piece), whatever the triangle budget, and its id is that of the piece in the house. Its lid is a `moving` node with `motion: {type: 'tilt', axis, turn}`: a hinge about the horizontal `axis`, closed as drawn (`state` says how far it is open). The wheels of a bin that has some are one more `moving` node, `wheels:<name>` with `piece` and `part: 'wheels'`, **without `motion`**: nothing moves them, they are only apart from the body so that a level painted on it leaves them as they are. A reader that does not know them draws them as they stand; one that knows counts a click on them as one on the piece. `bag: true` (yellow bags only, missing elsewhere): bags are put out for the collection, so a reader may show them only shortly before it; the whole heap is this one node and nothing of it is merged elsewhere, so hiding the node hides all of it |
| awning | `awning: {state, travel, arms: [{shoulder, hand, elbow, length}]}` | optional, **read by later versions of feezal only** (an older one shows the awning as it is drawn, at whatever it is run out to). `state`: how far it is out, **0 = in, 1 = all out**. `travel`: the way of the front bar from in to out, `[x, y, z]` in metres and directions of the house. For each folding arm: `shoulder`, where it turns at the case, absolute; `hand`, where it holds the bar **when the bar is in**, absolute, so at a state s the hand is at `hand + travel · s`; `elbow`, the direction of length 1 its elbow goes to as the arm folds; `length` of each of its two halves. The elbow is at the middle between shoulder and hand, moved along `elbow` by √(length² − (half their distance)²). What moves is under [Awnings](#awnings) |
| wall box | `charger: {length, fixed, points: [{plugged, state}]}` | optional, **read by later versions of feezal only** (6.1.0 draws the box as it is shown in our own view and leaves this alone). `length`: of the cable, in metres; `fixed`: it hangs on the box, otherwise there is only a socket; one entry of `points` for each charging point, as drawn. The box is in `furniture`, not in `lights`. Its cables and lights are under [Wall boxes](#wall-boxes) |

A fence or railing is in `furniture` with the id of its `room` when most of it runs through or along that room, else in `outdoor`; a hedge around the house is outdoors. Areas are always in `outdoor`,
furniture and stairs go by where they stand.

**`shutter: {kind, color, closed, outside, position, size, motion}`** — `kind`: `roller` (roller shutter), `venetian` (slats), `awning` (cloth). `closed`: 0…1 as drawn. `position` (centre, bottom) and
`size: [width, height, depth]` are those of the **closed** curtain, which hangs outside in its guide rails; `motion` (`roll`) points to where it is wound up. The curtain has no mesh in the file, the
reader draws it; box and rails are in the opening's frame.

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
- A `moving` node with `tilt` stands closed, at its pivot.
- `roll` and `gather`: the translation is the pivot, and the weight of the morph target is `state`.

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

## Pictures

The person's own pictures, in frames on the wall. **Read as images from feezal 6.2.0 on** (element 0.7.0). Older ones show coloured points, coarse close up. feezal's `format.js` decides on the form.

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

Without the switch "3D export with own pictures" the frames are empty and neither images nor colours are in the file. Walls, floors, slabs, ceilings, leaves and moving parts have no pictures.
