# Sweet Home 3D files and feezal's 3D house

What `io` needs to know to import `.sh3d` / `.sh3f`, to export a `.sh3d` that Sweet Home 3D (SH3D) and feezal both open, and to export a
GLB in feezal's runtime format `feezal-house/1`. Written 2026-12-29.

**Marks.** `[read]` = read in the published SH3D javadoc (the DTD is in the page of `HomeXMLHandler`), in feezal's MIT code, or in an example
file. `[ran]` = observed by running it: SH3D 7.5 (its own file recorder and 3D object factory, on small test homes written for this study) or
feezal's importer/runtime classes in Node. `[assumed]` = not checked. No SH3D source was read; nothing here is copied from it.

**Not checked:** no file was opened in SH3D's *window* (only through its recorder and 3D builder), and no GLB was looked at in a browser.

Our units are metres and degrees, SH3D's are **centimetres and radians**. Axes agree (plan x right, y down; world X = x, Y = up, Z = y).

---

## 1. `.sh3d` and Home.xml

### 1.1 The archive

A ZIP with these entries:

| Entry | What | Needed |
|---|---|---|
| `Home.xml` | the home, format below | **yes** |
| `Home` | the same home, Java-serialized | **no** [ran]: the application's own recorder opens a file with only `Home.xml` + contents, and saves it again with `Home`, `Home.xml`, `ContentDigests` |
| `ContentDigests` | digests to repair damaged files | **no** [ran]; never copy one from another file, it would be stale |
| `0`, `1`, `2` … | a content that is one file (icon, texture picture, a single OBJ), **without extension** | when referenced |
| `5/staircase.obj`, `5/staircase.mtl`, `5/x.jpg` | a content that is a folder (model + MTL + textures) | when referenced |

- `Home.xml` exists since SH3D 5.3. Older files have only `Home`: refuse them with "save it again in a current Sweet Home 3D" (feezal does so) [read].
- Third-party code that uses SH3D's `new HomeFileRecorder()` without its "prefer XML" flag fails with *Missing entry "Home" or "Home.xml"* [ran]. The
  desktop application does prefer XML. Versions between 5.3 and 7.5 were not tried [assumed: recent ones work].
- SH3D 7.5 writes `version='7400'`; we may write `7200` or `7400` [ran: 7200 opens].

**Content references.** `model`, `icon`, `planIcon`, `image` hold the entry name (`model='5/staircase.obj'`, `icon='4'`). Use plain ASCII names
without spaces. Identify the type by content, not by extension: pictures are PNG or JPEG, a numeric `model` is an OBJ text file in the example
files [ran]. A numeric model has no folder, so no MTL: 34 of 209 models in one example. Their material names (`white`, `flltgrey`, `amber` …) are
Java 3D's default library; feezal guesses colours by name, and so must we.

A reference to a **missing model** makes SH3D throw a "damaged home" exception that still carries the home [ran]; a piece with **no `model` attribute**
reads but its 3D object fails [ran]. So: always write a model, and always include it.

### 1.2 What is required

`[ran]` in 7.5 — the reader is more tolerant than the DTD:

| Left out | Result |
|---|---|
| `Home`, `ContentDigests`, `environment`, `compass`, cameras, `print`, `property` | opens; defaults are filled in |
| `id` on wall / piece / room | opens; ids are generated (but feezal bindings hang on ids: **always write them**) |
| wall `height` | opens (home `wallHeight` applies [assumed]) |
| `icon` | reads; write one anyway (the plan and the furniture list use it [assumed]) |
| `name` on a piece | reads; DTD says required, write it |
| element order | a room before the furniture still reads; keep the DTD order anyway |
| `wallAtStart`/`wallAtEnd` only on one of two walls | reads, but the join is wrong: one wall mitres, the other not. **Always write both sides** |

DTD order of the children of `home`: `property*, furnitureVisibleProperty*, environment?, backgroundImage?, print?, compass?, (camera|observerCamera)*,
level*, (pieceOfFurniture|doorOrWindow|furnitureGroup|light|shelfUnit)*, wall*, room*, polyline*, dimensionLine*, label*`.

Smallest useful file:

```xml
<?xml version='1.0'?>
<home version='7200' name='haus.sh3d' camera='topCamera' wallHeight='250.0'>
  <compass x='-100' y='50' diameter='100' northDirection='0.0' longitude='0.16' latitude='0.85' timeZone='Europe/Berlin'/>
  <level id='l0' name='EG' elevation='0.0' floorThickness='30.0' height='250.0' elevationIndex='0'/>
  <pieceOfFurniture id='i1' level='l0' name='Sofa' catalogId='SourHouse3D#sofa-3' model='1/m.obj' icon='0' x='100' y='100' width='220' depth='95' height='85'/>
  <wall id='w0' level='l0' wallAtEnd='w1' xStart='0' yStart='0' xEnd='500' yEnd='0' height='250' thickness='36.5' leftSideColor='FFFFFFFF'/>
  <wall id='w1' level='l0' wallAtStart='w0' xStart='500' yStart='0' xEnd='500' yEnd='400' height='250' thickness='36.5'/>
  <room id='r0' level='l0' name='Wohnen' floorColor='FFC8A57C'><point x='0' y='0'/><point x='500' y='0'/><point x='500' y='400'/></room>
</home>
```

### 1.3 Attributes

Lengths cm, angles radians, colours `AARRGGBB` hex (write `FF…`; light colours in files have `00…`). `*` = required by the DTD. All [read].

| Element | Attributes (default) | Notes |
|---|---|---|
| `home` | `version name camera(topCamera) selectedLevel wallHeight basePlanLocked(false)` | reader default for `wallHeight` in feezal 250 |
| `level` | `id* name* elevation* floorThickness* height* elevationIndex(-1) visible(true) viewable(true)` | `elevation` = top of the finished floor; the slab lies below it; next level = elevation + height + its floorThickness. No `<level>` at all = one storey at 0 |
| `wall` | `id* level wallAtStart wallAtEnd xStart* yStart* xEnd* yEnd* height heightAtEnd thickness* arcExtent pattern topColor leftSideColor rightSideColor leftSideShininess(0) rightSideShininess(0)` | children: up to 2 `texture`, up to 2 `baseboard` |
| `baseboard` | `attribute*(leftSideBaseboard\|rightSideBaseboard) thickness* height* color` | child `texture?`; stands in front of the wall face [ran] |
| `room` | `id level name areaVisible(false) floorVisible(true) floorColor floorShininess ceilingVisible(true) ceilingColor ceilingShininess ceilingFlat(false)` + name/area offsets | children `texture*` then `point+`; no holes |
| `point` | `x* y*` | |
| `texture` | `attribute name* width* height* image* xOffset(0) yOffset(0) angle(0) scale(1) catalogId creator fittingArea(false) leftToRightOriented(true)` | `attribute`: `leftSideTexture rightSideTexture floorTexture ceilingTexture groundTexture skyTexture`; none on a piece or material |
| all pieces | `id name* level catalogId x* y* elevation(0) angle(0) width* depth* height* model icon planIcon modelRotation(1 0 0 0 1 0 0 0 1) modelMirrored(false) modelCenteredAtOrigin backFaceShown(false) modelFlags modelSize visible(true) movable(true) resizable deformable texturable(true) staircaseCutOutShape dropOnTopElevation(1) color shininess creator license description information price…` | `x`,`y` = centre; `elevation` = bottom above the level's floor |
| `pieceOfFurniture`, `light`, `shelfUnit` | also `horizontallyRotatable(true) pitch(0) roll(0) widthInPlan depthInPlan heightInPlan` | |
| `doorOrWindow` | also `wallThickness(1) wallDistance(0) wallWidth(1) wallLeft(0) wallHeight(1) wallTop(0) wallCutOutOnBothSides(false) widthDepthDeformable(true) cutOutShape boundToWall(true)` | children `sash*`, §2; no pitch/roll |
| `light` | also `power(0.5)` | children `lightSource*`, `lightSourceMaterial*` |
| `shelfUnit` | | children `shelf*` (`elevation` or a box); **feezal ignores this element**, §6 B |
| `furnitureGroup` | `id name* level angle visible x y width depth height…` | children in **absolute** plan coordinates |
| `material` | `name* key color shininess` | child `texture?`; overrides the MTL material `name`; `color='00000000'` = invisible |
| `transformation` | `name* matrix*` (12 numbers, 3×4 row by row) | moves the model part `name` (`sweethome3d_hinge_1` …), i.e. a door saved open |
| `property` | `name* value* type(STRING)` | allowed in home, level, wall, room, pieces: our own data round-trips here |
| `compass` | `x* y* diameter* northDirection(0) longitude latitude timeZone visible` | radians; north clockwise from the plan's top |
| `camera`, `observerCamera` | `attribute* x* y* z* yaw* pitch* fieldOfView* lens time name` | radians; may be left out |

### 1.4 Models

- **Format**: OBJ + MTL (+ JPG/PNG named in `map_Kd`), all in one folder, `mtllib` by bare file name [ran: every model in four example files].
  MTL keys in use: `Kd d Ks Ns Ka illum map_Kd`. feezal reads only `Kd`, `d`/`Tr`.
- **Axes**: Y up, X = width, Z = depth, **front = +Z** (= plan +y at angle 0) [ran]. Our item convention is the same.
- **Units and origin do not matter**: the model (after `modelRotation`) is scaled per axis so its bounding box becomes width × height × depth and is
  centred on (x, y), its bottom on level elevation + elevation [ran]. On import of our own models we lose nothing by writing metres or cm.
- `modelRotation`: 9 numbers, row-major, applied before the fit [ran: SH3D and feezal agree].
- `modelMirrored`: X flipped after the fit [read].
- `angle`: clockwise on the plan; `three.rotation.y = -angle` [ran].
- **Tilt** [ran]: the matrix is `Ry(-angle) · Rz(-roll) · Rx(-pitch)`, pitch first. Positive **pitch raises the front**, positive **roll lowers the right
  side**. Afterwards the piece is centred on (x, y) and stands on its elevation by the box of its *real* turned vertices, not of its turned box.
  `width/depth/height` stay the untilted sizes. **feezal gets roll wrong** (§6 B): our exporter bakes tilts into the model and never writes pitch/roll.

---

## 2. Details that need care

### 2.1 Walls

- **Left** = on your left when walking start → end seen on the plan, i.e. the side of normal `(d.y, -d.x)` [ran]. Same as ours.
- `getPoints` order: left start, left end, right end, right start [ran].
- **arcExtent** [ran]: for a wall start → end, positive bulges to the **left**. Centre = chord middle + `n · (chord/2) / tan(arcExtent/2)` with `n = (-d.y, d.x)`.
  With our `sagitta` (positive = left): `arcExtent = 4 · atan(2 · sagitta / chord)`, back: `sagitta = chord/2 · tan(arcExtent/4)`.
  Example: (0,1000) → (200,1000), arcExtent π/2: centre (100,1100), middle of the arc (100, 958.6). `arcExtent='0.0'` occurs and means straight.
- **Sloped**: `height` at start, `heightAtEnd` at end, linear along the axis [ran]. One slope per wall: a gable is **two walls** meeting under the ridge.
  A wall cannot follow a roof with more than one break; split it at each.
- Upper walls reach down through the floor thickness; both programs do that [ran].
- Colours are per side. The top has `topColor`.

### 2.2 Ceilings and slopes

`ceilingFlat='true'`: at elevation + height. `ceilingFlat='false'` (the default) [ran]:

- On the **topmost level** the ceiling takes, at each **point of the room**, the height of the wall there, and is spanned between those points.
  A rectangle under a gable has all four corners at the knee-wall height and therefore gets a *flat, low* ceiling. **Add room points where the ridge
  meets the gable walls**, or split the room at the ridge: then the ceiling is right. Points inset by half a wall thickness work too.
- On any **lower level** the ceiling stays flat at level height, even under sloped walls.

So for `.sh3d` export: split rooms on the top level along ridge, hip and valley lines (keep the original room's id on the largest part, or write one room
with the extra points when the ceiling has only one ridge); on lower levels write `ceilingVisible='false'` and put the lining into the roof's model.

SH3D has **no roof element**: a roof is a piece of furniture. Write one piece per connected roof, with the finished mesh as OBJ and `angle='0'`.

### 2.3 Openings

A `doorOrWindow` cuts the walls it overlaps. Its box may be deeper than the wall (sill, handle, open leaf). Fractions of the piece's own size:

| Attribute | Meaning |
|---|---|
| `wallThickness` | wall thickness ÷ piece depth |
| `wallDistance` | from the piece's **back** to the wall ÷ piece depth |
| `wallWidth`, `wallLeft`, `wallHeight`, `wallTop` | the part of width/height that lies in the hole, and its offset from left/top |
| `cutOutShape` | SVG path in the unit square, (0,0) top left, y down. `M0,0 v1 h1 v-1 z` = the whole rectangle; an arch: `M0,1 v-0.8 a0.5,0.2 0 1,1 1,0 v0.8 z` |
| `wallCutOutOnBothSides` | cut through although the piece is thinner than the wall. Write `true` |

**feezal** ignores all of these: it cuts the full `width × height` rectangle through every wall segment of the same level that is within ±15° of the piece's
direction and whose axis is nearer than `thickness/2 + depth/2 + 1 cm` [read]. So write opening pieces with `depth` = wall thickness, the box = the hole,
and let sills and boards be furniture pieces of their own (or accept that the hole is as big as the box).

**Sashes**: `xAxis`, `yAxis` = hinge as a fraction of width and depth **from the back left corner**; `width` ÷ piece width; angles counter-clockwise on
screen, 0 = along +x, `-π/2` = towards the front.

| Leaf | xAxis | startAngle | endAngle |
|---|---|---|---|
| hinged left, opens to the front | 0 | 0 | -1.5707964 |
| hinged right, opens to the front | 1 | 3.1415927 | 4.712389 |
| hinged left, opens to the back | 0 | 0 | 1.5707964 |
| hinged right, opens to the back | 1 | 3.1415927 | 1.5707964 |

The first two are what every catalogue model uses [ran]; the last two follow from the convention [assumed].

**OBJ groups** (`g` lines) that SH3D and feezal know [ran: counted in the example files]:

| Group name | Meaning |
|---|---|
| `sweethome3d_opening_on_hinge_N…` / `…_on_rail_N…` | leaf N, turning / sliding |
| `sweethome3d_window_pane_on_hinge_N…`, `…_on_rail_N…` | its glass |
| `sweethome3d_window_mirror_on_hinge_N…` | its mirror |
| `sweethome3d_hinge_N…`, `sweethome3d_rail_N…`, `sweethome3d_unique_rail…` | the part that defines the axis (SH3D only) |
| `sweethome3d_window_pane…`, `sweethome3d_window_mirror…` | fixed glass / mirror |

N counts from 1 and is the index of the `sash`. feezal's test is `^sweethome3d_(opening|window_pane|window_mirror)_on_(hinge|rail)_(\d+)`. Draw leaves **closed**.

### 2.4 Stairs

`staircaseCutOutShape` = SVG path in the unit square over the piece's width × depth, (0,0) = back left corner, for curved outlines too.
It cuts **the ceiling of its own level and the floor above** when the top of the piece reaches the underside of the floor above: with a clear height of 250 a stair
of 240 cuts nothing, 250 and more does [ran]. Write `height` = full rise to the next floor. feezal records only `staircase: true` and cuts nothing.

### 2.5 Lights

`lightSource`: `x`, `y`, `z` = fractions of width, depth (from the back), height (from the bottom; may exceed 1); `diameter` = fraction of width; `color` `00RRGGBB`.

### 2.6 Textures

`width × height` = the size in cm that one picture covers.

- Walls: u runs left to right as seen from the room, v up from the wall's foot [ran].
- Floors: aligned to the plan, not to the room: u = x / width, v = -y / height, i.e. the picture stands upright on the plan [ran].
- `xOffset`, `yOffset` = fractions of the picture; `angle` radians [read], its direction not checked [assumed: counter-clockwise].

For our generated materials: render one repeat to a PNG/JPEG (512 px is plenty), write it once and reference it from every surface. feezal does not draw it but
reads `name` + `catalogId` for the kind of floor (§4.6).

---

## 3. `.sh3f` furniture libraries

A ZIP with `PluginFurnitureCatalog.properties`, translations `PluginFurnitureCatalog_de.properties` (only `name#`, `category#`, `tags#` …), usually
`LICENSE.TXT`, and the files. Java properties: **ISO-8859-1 with `\uXXXX`**, `key=value`, `\` continues a line, `#` starts a comment only at the line's start.
Keys are `key#N`, N from 1. [read + ran on the 395-piece Scopia library]

Library: `id name description version license provider`.

| Key `#N` | | Unit |
|---|---|---|
| `name` `category` `icon` `model` `width` `depth` `height` `movable` `doorOrWindow` | required | cm |
| `id` `tags` `creator` `license` `creationDate` `description` `information` `grade` `price` `currency` | optional | |
| `multiPartModel` | `true`: the model's whole folder belongs to it (MTL, pictures) | |
| `planIcon` `modelSize` `iconDigest` `modelDigest` `planIconDigest` | optional | |
| `elevation` `dropOnTopElevation` `shelfElevations` `shelfBoxes` | | cm |
| `modelRotation` | 9 numbers | |
| `modelFlags` `resizable` `deformable` `texturable` `horizontallyRotatable` | | |
| `doorOrWindowCutOutShape` `staircaseCutOutShape` | SVG path, unit square | |
| `doorOrWindowWallThickness` `doorOrWindowWallDistance` | | **cm** |
| `doorOrWindowWallCutOutOnBothSides` `doorOrWindowWidthDepthDeformable` | default **true** here | |
| `doorOrWindowSashXAxis` `…SashYAxis` `…SashWidth` | space-separated, one per sash | **cm** |
| `doorOrWindowSashStartAngle` `…SashEndAngle` | space-separated | **degrees** |
| `lightSourceX/Y/Z` `lightSourceDiameter` | space-separated | **cm** |
| `lightSourceColor` | `#RRGGBB` | |
| `lightSourceMaterialName` | | |

**Trap:** the catalogue has cm and degrees, `Home.xml` fractions and radians. Verified [ran]: `SashXAxis` ÷ width, `SashYAxis` ÷ depth, `WallThickness` ÷ depth,
light x/y/z ÷ width/depth/height, diameter ÷ width.

`model=/scopia/bed1/bed1.obj`: strip the leading `/`; the value may be URL-encoded; it may also be an absolute URL [read] — do not fetch it. All models in the five
Debian-packaged libraries are OBJ [ran]; other formats (DAE, 3DS, zipped) may occur in the wild [assumed]: skip them with a message.

**Licences** (texts in the packages and the download page) [read]:

| Library | Licence | Bundle? |
|---|---|---|
| SH3D's built-in catalogue (100 models) | "GNU GPL / CC-BY" per piece | no |
| Contributions, LucaPresidente, Trees | Free Art License (copyleft) | no |
| Scopia, KatorLegaz, BlendSwap-CC-BY, Reallusion | CC-BY 3.0 | possible with attribution per model |
| BlendSwap-CC-0 (175 models) | public domain | possible |

Recommendation: **bundle none, offer the import** and link to <https://www.sweethome3d.com/import-models/>. Keep `creator` and `license` of each imported
piece in our `Asset` and write them back on export.

---

## 4. `feezal-house/1`

As feezal read it before 6.1.0. What SourHouse3D writes beyond this, and feezal reads since: [../feezal-format.md](../feezal-format.md).

### 4.1 Does feezal take our GLB directly?

**Yes.** The element loads whatever `src` points to with three's `GLTFLoader` and looks for a node with `extras.kind === 'house'` and a `format` starting with
`feezal-house/`; anything else is shown as a plain model without rooms, storeys or devices [read]. A hand-written, uncompressed GLB went through feezal's `readPlan`,
`_classify`, `_splitRoofs` and `StateLayer` correctly: storeys, room, pieces, roof, leaf [ran].

- **How the user gets it in today**: the import button accepts only `.sh3d`. For a GLB: upload it in feezal's *Assets* sidebar, then type its address into the field
  `src` of the element (`/assets/<site>/<file>.glb`). Upload limit 50 MB. The importer itself does the same with
  `POST /api/assets/<site>?category=site&path=house-3d/<name>.glb`.
- **Bindings** are built from the GLB's extras alone. The importer's `report` and `report.plan` are only shown after an import; not needed.
- Bindings, saved views and floor choices hang on the **ids** of rooms, pieces and levels. Write our document ids; they survive every re-export.

### 4.2 GLB rules

| | |
|---|---|
| Quantization, meshopt | **optional**. feezal's importer uses `KHR_mesh_quantization` + `EXT_meshopt_compression`; plain float32 loads as well. Draco or KTX2 do not (no decoder is set) |
| Coordinates | world metres, Y up. All vertices are absolute, nodes without transforms, **except** leaves (relative to their hinge) |
| Primitives | triangles, **indexed**, with `NORMAL`; `COLOR_0` on everything that is not wall/floor/slab/ceiling — a missing one draws black [assumed] |
| Merged nodes | **at most one opaque and one glass primitive** per `furniture`/`outdoor`/`openings`/`lights`: `ranges` are vertex ranges of that one primitive |
| Vertices of a piece | contiguous, and shared with no other piece |
| Mesh node | a child `<name>#mesh` of the node with the extras. Needed: the roof code looks for `pieces` from the mesh's *parent* upwards |
| Glass | recognised by `alphaMode: BLEND` or the material name `glass` |
| Vertex colours | linear, as glTF says |
| Budget | feezal aims at 150 000 triangles, 100 000 of them furniture (wall tablets). Draw calls: 18 for a flat, 76 for a house with six levels |
| Extent | the camera's range, the ground and the shadow map come from the box of **everything**: never export our endless ground |

### 4.3 The tree

```
house                    kind:'house' format:'feezal-house/1' units:'m' up:'Y' source compass storedCameras
└ level:<name>           kind:'level' id name elevation height floorThickness elevationIndex visible viewable
  ├ walls                kind:'walls' ids[]            └ walls#mesh      material wall
  ├ floors               kind:'floors'                 └ floors#mesh     material floor
  ├ slabs                kind:'slabs'                  └ slabs#mesh      slab edges
  ├ ceilings             kind:'ceilings'               └ ceilings#mesh   any shape, faces down
  ├ room:<name>          kind:'room' …                 (no mesh)
  ├ furniture            kind:'furniture' pieces[]     └ furniture#mesh  in rooms, and roofs
  ├ outdoor              kind:'outdoor' pieces[]       └ outdoor#mesh    in no room
  ├ openings             kind:'openings' pieces[]      └ openings#mesh   frames of doors and windows
  ├ lights               kind:'lights' pieces[]        └ lights#mesh
  ├ door:<name>          the same extras as in openings.pieces
  │ └ leaf:hinge_1       kind:'leaf' type index piece turn side, translation = hinge   └ …#mesh  closed leaf + its glass
  └ window:<name>        likewise
```

Node names are free except that one named `house` is looked up first; meaning comes from `extras`.

**Level** — metres. `viewable: false` hides the level completely. Levels whose elevations differ by less than 5 mm become **one storey** (a garden level beside
the ground floor). Every other viewable level becomes a button, even an empty one. `visible` is not used.

**Room** — required `kind id name level polygon centre floorElevation`; used `area floorVisible floorColor floorTexture`; written but unused by the view
`ceilingHeight ceilingVisible idSource`. `polygon`: `[[x, z], …]` in metres, one ring, **no holes**. `centre`: `[x, y, z]`; without a lamp piece the glow
sits there at 2.2 m, so choose a point inside the room.

**Piece** (in `pieces`):

| Field | |
|---|---|
| `kind` | `furniture` `light` `door` `window` (`light` singular, the node's kind is `lights`) |
| `id name catalogId level` | |
| `room` | room id or `null`. Doors and windows: `null`; feezal looks 25 cm in front of and behind them for the two rooms |
| `position` | `[x, y, z]`: centre in the plan, **bottom**, absolute |
| `size` | `[width, height, depth]` — note the order |
| `angle` | radians, clockwise on the plan |
| `ranges` | `{opaque: [firstVertex, count], glass: [firstVertex, count]}`; leave out what is not there |
| `roof: true` | §4.4 |
| `staircase: true`, `vegetation`, `triangles`, `group`, `creator`, `license`, `properties` | information only |
| lights: `lightSources` | `[{position: [x, y, z] absolute, color: [r, g, b] sRGB 0…1, diameter: metres}]`, `power` |
| openings: `sashes`, `leaves` | only a fallback for files without `turn`; `leaves` = node names |

From a real run (user guide example; numbers shortened):

```json
{"kind": "light", "id": "piece:level-0:hanging-light:1", "name": "Hanging light", "level": "level-0", "room": "room:level-0:kitchen:1",
 "position": [1.103, 1.838, 1.307], "size": [0.393, 0.662, 0.393], "angle": 0, "ranges": {"opaque": [15, 57], "glass": [0, 76]},
 "power": 0.25, "lightSources": [{"position": [1.103, 1.928, 1.307], "color": [0.533, 0.533, 0.533], "diameter": 0.065}]}
```

**Leaf** — node translation = hinge axis at the opening's bottom; geometry relative to it, **closed**.

| | `turn` (radians about +Y, closed → open) | `side` |
|---|---|---|
| hinge at the left (-x at angle 0), opens to the front | -1.571 | 1 |
| hinge right, opens to the front | 1.571 | 1 |
| hinge left, opens to the back | 1.571 | -1 |
| hinge right, opens to the back | -1.571 | -1 |

First two rows [ran], the others from the same formula. "Front" is +z at angle 0, turned with the piece. `type: 'rail'` leaves never move, they only change colour.
Tilting (`tilted` contact): only `index: 1`, 12° about the lower edge towards `side`. Double windows tilt one leaf.

Doors and windows must be in `openings.pieces` even without a frame mesh: the device list is built from there, the `door:`/`window:` nodes only give the leaves.

### 4.4 Roofs

A piece in `furniture` or `outdoor` with `roof: true` and an **opaque** range. The view then

- shows it whole in the house view, and in a storey view cuts it 0.3 m above `max(storey's floor, position[1])`. **`position[1]` must be the eave height**;
- takes it off with its own level when a *lower* storey is chosen. So put the roof on the storey it covers; on a level of its own it adds a storey button;
- closes slits (2 cm … 1 m) between two pieces that slope towards each other. One piece per connected roof avoids any guess;
- **hides it together with the furniture** (`furniture` switched off), because it is of that kind.

### 4.5 Ceilings, slabs, stairs, shutters

- `ceilings` may have any shape: **sloped ceilings work today** when they are in our mesh. The ceilings of the storey looked into (in the house view: of the top one)
  are hidden.
- `floors` and `slabs` may have holes: stair holes work in the looks *clay* and *colors*. The look *natural* throws the floor mesh away and draws the room polygons,
  which closes the hole.
- Stairs are ordinary furniture.
- Shutters and blinds are not in the file. feezal draws a flat pane of the opening's `size` on the room side, lowered by the device's position. Do not export our
  shutter leaves, only the box and the rails.

### 4.6 Colours and materials

The view **replaces every material** by role; what the GLB's materials say is used only to tell glass:

| Role | `clay` (= `auto`, the default) | `colors` | `natural` |
|---|---|---|---|
| walls, ceilings | one theme colour | the same | one fixed white (`#f6f2ea`) |
| floors | one theme colour | the same | per room: kind + colour, pattern drawn by feezal |
| furniture, openings, lights, roof | one theme colour each | `COLOR_0` | `COLOR_0` |
| glass | opacity 0.3 | | |

So today: **one colour for all walls**, no textures anywhere, and furniture colours only with `look="colors"` or `"natural"`. Tell the user to set *natural*.
There, tops of walls (normal.y > 0.9, slopes up to 25°) are drawn dark.

Room floors in *natural*: `floorTexture` is any text; the first matching word decides the kind, `floorColor` tints it.

| Our floor | write `floorTexture` | gives |
|---|---|---|
| parquet, planks, laminate | `Parquet` | wood, narrow planks |
| tiles, stone tiles, marble | `Tiles` | tile |
| paving, gravel, brick | `Paving` | paving |
| screed | `Concrete` | concrete |
| lawn | `Grass` | grass |

Words are tested in the order grass, wood, paving, concrete, tile. The kinds `planks` (wide) and `stone` exist but no name reaches them. Without `floorTexture`
the **room's name** decides (German and English words).

---

## 5. What our exporters do

| Ours | `.sh3d` | GLB |
|---|---|---|
| `Level` | `floorThickness` = slab | the same |
| `Wall` | cut at the roof: split at every break, `height`/`heightAtEnd` | the finished mesh |
| `Wall.finish*` | `leftSideColor` + `leftSideTexture` | lost (one colour) until §6 |
| `Opening` | `doorOrWindow`, `x,y` on the axis, `angle` = wall direction (plus π when the front is the left side), depth = thickness | frame in `openings`, leaves as nodes |
| `passage` | a `doorOrWindow` needs a model: write a hair-thin frame [assumed] | only the hole in the wall |
| `Room.holes` | no holes: split the room | `polygon` without holes; split or ignore |
| `Roof`, dormers | one `pieceOfFurniture`, `catalogId='SourHouse3D#roof'`, tilts baked in | one piece, `roof: true` |
| `RoofWindow` | part of the roof's mesh | `window` piece; blind and tilt look wrong until §6 |
| `Stair` | `pieceOfFurniture` + `staircaseCutOutShape`, height = rise | `furniture`, `staircase: true`; hole in floors and slabs |
| `Item` | `pieceOfFurniture`/`light`, model in its own folder | merged, by range |
| `Zone`, `Barrier` | pieces (thin meshes) | `outdoor` pieces. A zone the user names (terrace, garden) better as `room`, so lamps can be bound to it |
| `Site` | `compass`; `northDirection` = radians(north) | `compass` in **radians** |
| `props` | `<property>` | `properties` |

**Names matter to feezal's importer** (`.sh3d` only; a GLB says it outright):

- Door or window is guessed from `name` + `catalogId`: first `window|fenster|skylight|velux|dormer…`, then `door|tür|tor|gate|garage`, else by size (bottom below 20 cm and
  taller than 180 cm = door). "Fenstertür" becomes a window.
- Roof: a word with `dach|roof|toit…` in `name` or `catalogId`, not `Dachfenster`, `Dachboden` ….
- Vegetation: `tree|plant|hedge|blume…` anywhere, also inside words ("s**tree**t lamp" as furniture): simplified first.

`catalogId='SourHouse3D#window'`, `…#door`, `…#roof` make it independent of the user's language.

Test the `.sh3d` with feezal's `importSh3d(bytes)` in Node (`import/import.js`, no DOM needed) and the GLB with its `readPlan(bytes)`.

---

## 6. What feezal would need to change

**Done in feezal 6.1.0**, but for the textures (3); kept as the record of what was found. The extras as they are now: [../feezal-format.md](../feezal-format.md).

Findings for the prompt to another session. Files are in `www/packages/@feezal/feezal-element-basic-house-3d/`. "In the file" = what SourHouse3D could write.
New extras are optional, so `feezal-house/1` can stay.

**A. The element, for houses from SourHouse3D**

1. **Take a GLB in the import button** (`accept=".sh3d,.glb"`): check with `readPlan` that it is a house, store it with `importAndStore`'s POST, skip the worker. Today the
   user has to upload it as an asset and type the address.
2. **Wall colours**: use `COLOR_0` of `walls` and `ceilings` where present, in *colors* and *natural* (`_materialSet`: `vertexColors`; needs a variant without, for old
   files). *clay* stays one colour.
3. **Textures**: in *natural* on medium/high, draw a base-colour texture of walls, floors, roofs and outdoor areas when the file brings one (several primitives per
   node, each with its material; `ranges` then need the primitive's index). Fall back to the plain colour on low.
4. **Floor kinds**: a room extra `floor: {kind, color, angle, size}` that wins over the guess; kinds `planks` and `stone` reachable; more patterns (herringbone,
   large tiles, gravel, soil, water). In the file: exact plank width and direction.
5. **Holes**: room extra `holes: [[[x, z]…]…]`, honoured in `levelFloors`, `roomGeometry` (tints, light pools) and `pointInPolygon`; and *natural* keeps the file's own floor
   mesh where a hole was cut. Without it the stair hole closes in *natural*.
6. **Roofs as a role of their own**: a node `roofs` (kind `roof`), not hidden with the furniture; cut along the slope or faded, not only at a height, so the slope over the
   room can still be read; no ridge guess when the file says so.
7. **Stairs** not hidden with the furniture (`staircase: true`).
8. **Sloped ceilings** come from the file already. Wish: a room view that keeps the slope opposite the camera, and lamps' pools and `ceilingHeight` that know the slope.
9. **Roof windows**: `tilt` (radians) on a window piece, so blind, leaf and tilt axis lie in the roof plane.
10. **Shutters**: an extra `shutter: {kind, position, size}` per opening, so the pane is outside, slatted, and in the guide rails.
11. **Sliding leaves**: `slide: [x, y, z]` on a leaf of type `rail`; garage doors that go up.
12. **Ground**: *natural* lays it below the lowest point of the model, i.e. under the cellar. House extra `ground: {elevation, color}`; and the default view should ignore
    outdoor pieces when it computes camera range and shadow size.
13. `look="auto"` → *natural* when the file says `source.app: 'SourHouse3D'`.

**B. The `.sh3d` importer, errors found by comparing with SH3D 7.5** [ran]

14. **Roll has the wrong sign** (`models.js`, `pieceTransform`: `rotZ(piece.roll)` must be `rotZ(-piece.roll)`): right side goes up instead of down.
15. **Order**: pitch is applied before roll in SH3D, feezal does roll first. Matters only when both are set.
16. A tilted piece is centred by its turned vertices, feezal takes its turned box: off by a few cm for models that do not fill their box.
17. **`<shelfUnit>` is ignored**: 11 shelves are missing from the example *HouseForDisabledPerson*. One more tag in the loop in `sh3d.js`.
18. Ceilings are always flat at level height; SH3D follows the walls on the top level unless `ceilingFlat` (§2.2). They would stick out through low roofs.
19. Stairs cut no hole (§2.4), `cutOutShape` is a rectangle, `wallLeft/Top/Width/Height` ignored (known, reported as "problems").
