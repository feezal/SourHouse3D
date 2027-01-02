# Architecture

```
document (model/)  ──►  geometry (geom/)  ──►  parts (build/)  ──►  3D view (view3d/), GLB / OBJ (io/)
      ▲                      │
      │                      └────────────────►  2D plan (plan2d/)
 store.update/preview
      ▲
 tools (tools/)  ◄── PlanPointer ── both views          shell and panels (ui/) ── actions, settings, store
```

| Folder | Holds | Entry |
| --- | --- | --- |
| `model/` | the document's types, defaults, the store (history, selection), commands, model actions | `types.ts`, `store.ts` |
| `geom/` | pure plan geometry: wall joints, rooms, roofs, stairs, the routes of pipes and cables and how they hang together | `vec.ts`, `mesh.ts`, `walls.ts`, `rooms.ts`, `roof.ts`, `lines.ts`, `installation.ts` |
| `build/` | document → `Part[]` (mesh + finish + reference to the entity), incremental through `PartCache` | `house.ts` |
| `catalog/` | furniture that builds itself from size and parameters, and its plan symbols; what lines start with and look like, and the ports of things | `types.ts`, `index.ts`, `sets/`, `tech.ts` |
| `packages/` | model packages: furniture as data from outside, read, checked and built; the checker's pictures. Pure, also in the server and the command | `format.ts`, `read.ts`, `recipe.ts`, `type.ts` |
| `materials/` | the material library, painted procedurally at real scale | `types.ts`, `index.ts`, `sets/` |
| `view3d/` | `<sh-view3d>`: three.js scene from the parts, camera, light, picking, overlay | `house-view.ts` |
| `plan2d/` | `<sh-plan>`: SVG plan, symbols, pan and zoom, picking, overlay | `plan-view.ts` |
| `tools/` | draw, select, move, place — same tools in both views | `types.ts`, `index.ts` |
| `ui/` | `<sh-app>`: bars, panels, inspector, catalogue, pickers, dialogs | `app-shell.ts`, `tokens.ts` |
| `io/` | autosave, project files, Sweet Home 3D import/export, GLB for feezal | `index.ts` |
| `assistant/` | the AI assistant: what it can do to a house, its conversation, the way to the model | `chat.ts` |
| `server/` (beside `src/`) | the optional server: login, the assistant's key, the houses and the conversations for all devices | `server.mjs`, `projects.mjs`, `chats.mjs`, `access.mjs` (who may do what: only there), `README.md`; and what makes it a program of its own: `cli.mjs` (the command), `pages.mjs` (delivers the page), `service.mjs` (systemd) |
| `mcp/` | a person's own AI program works on the open house (MCP): the server that runs in the page of the desktop application, over the same tools as the assistant | `contract.ts` (what page and main process say to each other), `work.ts`, `server.ts` |
| `desktop/` in `src/`, and `desktop/` beside it | the desktop application (Electron): what the page does only there, and the main process with the packing. A package of its own | [desktop.md](desktop.md) |
| `app/` | the `Editor` object everybody gets, and the start | `editor.ts`, `boot.ts` |

## Decisions that shape the code

- **Metres and degrees**, plan y down, world = (x, elevation, y). A mesh's UVs are metres, so materials have real scale.
- **No joint graph.** Walls are joined when their ends coincide or end in another wall's body. Moving a corner moves all ends there.
- **Joints are found, and found once.** `geom/walls.ts` makes a graph of nodes (ends that meet, an end in another wall's body, crossings)
  with the walls as spokes around them. The corner of the wedge between two neighbouring spokes is the mitre point of both walls AND the
  corner of the room there, so outlines, 3D walls and rooms cannot disagree. `levelGraph(doc, level)` keeps it until a wall moves.
- **Areas are triangulated in strips** (`geom/region.ts`), not by clipping polygons: a wall face without its openings, a floor without
  the stair hole, the part of a ceiling under one roof plane. Edges lying on each other are no special case.
- **Of two walls that go through each other one stays whole** in 3D (`geom/overlap.ts`): the higher one, else the thicker one; the other ends at
  its faces like at a T joint. A door's floor belongs to the rooms (`levelThresholds`): they meet under the leaf. What no storey and no roof
  covers gets a lid (`lidParts`), shown with the ceilings.
- **A wall can hang** (`Wall.base` at a, `Wall.baseB` at b, metres above the storey's floor; `geom/hanging.ts`): it ends below in that line, so the cheek of a bay over a
  lean-to is a triangle and not a wall with a post beside a passage. Such a wall is `loose` in the wall graph: floor and rooms go through under it. Only where a room would be lost
  without it (the lintel of an open front) it still bounds one. The roof's underside at a wall is found by `geom/roofline.ts` (`roofLineAt`, `baseOnRoof`), the command is `hangOnRoof`;
  the numbers are stored, so the edge does not follow when the roof changes later. A slit of up to 5 cm between the wall's face and the roof's footprint is closed in 3D (`seal`), never in the document.
  Sweet Home 3D has no such wall: the export writes it as a piece with the wall's own mesh.
- **How high a wall goes** (`geom/wall-tops.ts`; 3D and the Sweet Home 3D export ask the same): outer walls and those of a room open to the roof go up to it (`wallsToRoof`), but whatever has another storey's floor over both its sides ends
  under that floor. "No room on this side" is not yet outside: `Stretch.outside` says so only of the outline around the walls. Of a given height there are three kinds: cut by the roof, and raised to it where it is an outer wall (nothing stored);
  cut, but never raised (`Wall.ownHeight`, what the assistant makes); neither (`toRoof: false`, what a height typed by hand makes under a roof); `outOfRoof` says where such a one stands out of the tiles.
- **Under a dormer the outer wall is the parapet** (`wallCover`): where the front stands in or on it, the wall ends level where the slope would meet its inner face, or at the lowest window sill if that is lower, and the front and the cheeks close
  the room above. The ledge is a part of its own in the finish of the inside. A wall that stands wholly behind the front goes up to the dormer's roof.
- **An opening is shown as far as there is a wall for it:** walls side by side leave each other's openings open (`guestsOf`), and one that is higher than its wall
  (a gable's window when the roof is gone) is cut in the picture only (`fitOpening`, `HouseModel.fitted`; the inspector says so). Exports read `fitted` too.
- **Glass blocks are an opening** (`window-blocks`, `geom/glass-blocks.ts`): the grid is derived from width and height, never stored. What does not come out even goes into the blocks up to 3 mm each, else into the mortar at both ends;
  only the panel's sizes and a pull at the side aim at whole blocks. In 3D there are bars of mortar and two flat faces a block; `view3d/glass-blocks.ts` follows the ray through one hollow block in the shader. `Part.blocks.behind` says
  what light it finds there, because a face cannot know whether a room or the open air lies behind the wall.
- **A window that reaches below the ground outside has a light shaft** (`geom/shafts.ts`): derived from window, wall and ground, never stored; `Opening.shaft: false` leaves
  it out. Its parts belong to the window (`ref.part: 'shaft'`), its hole to `groundHoles`.
- **The ground outside is what somebody typed** (`geom/terrain.ts`): `spots` and `landlines` of the document, absolute heights with `from` (measured or estimated), and even triangles between them
  (`geom/triangulate.ts`, a triangulation that keeps given lines). No grid of numbers. The house holds `site.groundElevation` at its walls until a height is given within a metre of them; 3 m beyond the outermost height the
  ground goes on level and has run out to the height it has everywhere else after 20 m. `groundAt(doc)` is null without heights, and then nothing is built or exported in another way than before. Whoever wants to know how high the ground is
  asks `groundHeight(doc, p)`, never `site.groundElevation`: that is only the height at the house. Areas, beds, fences and hedges lie on it (`build/terrain.ts`, `onGround`), things are lifted by the reconciler `followGround`, and
  `view3d/drape.ts` lays what a tool draws over it.
- **What lies level moves the earth** (`geom/earthworks.ts`): level areas (`Zone.lie`, by default paving, decks, pools and ponds) and closed landlines with `level` are layers over the typed heights, the later one wins. Inside the
  ground is what the layer says, outside it may be higher or lower by a share of the distance to its edge (`bank`, 1 : n), and never otherwise than it was beyond the foot. `Ground.before(p)` is the ground without them. Their own
  height stays absolute: it moves with the ground at their middle when that gets another height, and `seatZone` gives a new area the height of the place where it was drawn.
- **Garden walls hold earth because they stand there** (`geom/garden-walls.ts`): nothing is attached. A wall is a line that earth does not pass (`Dam`); the distance that decides how deep a bank is at a place is the shortest way to the
  edge of the pad round the walls (`Ways`), so earth runs out round a free end in a cone. Across a wall the ground makes its step within the wall's body. A height typed within a metre of a free wall is the ground along that side of it.
  `geom/wall-profile.ts` finds its foot on both sides and its top (`height` counts over the higher ground), `build/garden-walls.ts` lays the stones.
- **Garden steps** are a `Stair` with `garden` (`geom/garden-steps.ts`): foot and head stand on the ground or an area, rise and number follow. `stairLayoutOf` answers for them as for any stair, with `base` for where they begin. They are dug into the
  ground last (`Ground.undug` is the ground without them), and a wall they go through opens for them.
- **Curves** (`geom/shape.ts`): `Zone.shape` and `Barrier.shape` hold what was drawn (corners with a bulge or a radius; a path as its middle and a width), `polygon` and `points` are made from it, and all other code reads only those. Write with `putShape` or
  `putNodes`. A command that moves the points alone needs to know nothing: the reconciler `settleShapes` lets the corners go along, or drops them when the outline has become another. `outlineOf` never gives a ring that crosses itself: bends are taken back
  until it is sound. Fences, hedges and walls are built on coarser points (`asBuilt`), from post to post.
- **Edging** (`build/edging.ts`) sets pieces along the border of an area; a raised bed (`Zone.raised`) lies level over the ground without moving earth, and most of its walls are those of `build/garden-walls.ts`.
- **Quantities** (`geom/quantities.ts`) are derived like everything else: `quantities(doc, only?)` returns rows (`{group, key, what, size, amount, unit, also, order, note, ids}`, texts in both languages) and the assumptions they used. The panel (`ui/quantities-panel.ts`), the CSV (`io/quantities.ts`), the printed page (`io/print.ts`) and the assistant's tool `quantities` only show these rows. What an area is built of is `Zone.layers`, else the usual build-up for its kind and `use` (`geom/layers.ts`); what nobody measured is in `ASSUME` there, and `Site.assume` holds what was typed instead.
- **Today's garden and the plan** share one document: `HomeDoc.asIs` holds the zones, fences, steps, things, lines and heights that lie outside (`gardenOf` in `model/commands/as-is.ts`). To look at today's garden the two change places (`asIs.shows`), so every view and tool works on it unchanged; whoever exports, counts or reads the house to others takes `planOf(doc)`. It is locked until `settings.correct`, and `carryCorrections` takes a correction into the plan where the plan had not changed the thing. `geom/compare.ts` says by id what is new, changed, stays and goes.
- **Under the water** (`geom/basin.ts`): `Zone.basin` gives a pond shelves and a pool two depths, steps, a ladder, a bench and a cover. `basinOf` cuts the floor into triangles with a depth at each corner; the drawing, the volume, the liner and the earthworks all take those. `insets` is the outline at a distance from the edge, without crossings however narrow or bent the pond is. Without `basin` the floor is flat as it always was. `Zone.around` ties a deck to its pool (`followPools`); `Zone.stream` is water that runs down the ground.
- **Cut and fill** (`geom/earthwork.ts`) is exact: both grounds are piecewise flat, and the difference is integrated over the common pieces, with the build-up of what lies on them and topsoil apart. It runs in a worker (`app/earth.ts`, event `earth`), once for each state of the document. m³ are firm soil as it lies; `m³ loose` has the factor in `SOILS`. How far the heights can be trusted (`DOUBT`) is our own assumption and is printed with the amounts.
- **Heights from a scan** (`io/scan.ts`, `geom/scan-ground.ts`): the file is read in a worker (`app/scan-worker.ts`) that keeps the points and forgets them with the page; nothing of it is saved or sent. The house gets a picture of it from above (an ordinary `Underlay` in true size) and, when they are taken, at most 400 spots with `from: 'scan'`. The ground is the lowest in cells of 25 cm, joined where neighbours differ little; pieces that stand over all around them (roofs, cars) go, and the cells are thinned to heights that meet them within 3 cm. `app/scan.ts` holds the open scan, `tools/scan.ts` lays it, `ui/scan-card.ts` shows what was found. `EarthResult.measure` names where one measured height says most.
- **Bars are spread, their gap is stored** (`geom/bars.ts`): `barGap` of a barrier or a stair is the widest clear gap between two bars, because that is what the building rules ask for. How many
  there are follows for each field between two posts; `barrierGaps` and `stairGaps` say what came of it. Without `barGap` the older spacing stays, so no house changes its look.
- **What is overhead is found too** (`geom/rooms.ts` `floorsOver`, `isOpenAbove`): `Room.openCeiling` means open to the roof. Under another storey, that one's slab is
  the ceiling, at its own height and in the room's finish, whatever the switch says; exports, the inspector and the assistant ask `isOpenAbove`, not the switch.
- **Rooms are found** from the walls after each change (a store reconciler) and matched to the rooms that were there, so names and
  finishes survive. Hand-drawn rooms (`auto: false`) are for terraces and balconies.
- **A roof is a footprint with settings per edge** (slope, gable, half hip; pitch). The presets (Satteldach, Walmdach…) only fill these in.
  Its planes are solved with a straight skeleton of our own; several roofs merge by "the higher one wins". `roofCover(doc, level)` answers
  "what is above this point": walls are cut and gables raised by it, sloped ceilings and the 1 m / 2 m lines come from it.
- **How a roof is solved** (`geom/skeleton.ts`, `geom/roof.ts`, `geom/clip.ts`): a weighted straight skeleton as a shrinking wavefront, time = height,
  an edge's speed = cot(pitch), a gable stands still; mansard break, half hip and the lower start of an eave under the overhang are speed changes at
  given heights. One roof is solved three times with the same planes: underside over the footprint (`roofFaces`, `roofCover`), underside out to the
  overhang, upper surface (lifted by the thickness square to each slope). Roofs and dormers (small roofs of their own) are then cut against each other
  as convex pieces and melted back into outlines (`roofSurfaces`); `roofLines` names ridge, hip, valley, break, eave and verge for the plan.
- **A lean-to roof is one plane** (`lowEdges`: all its slopes lie in one line), whatever its outline does: a notch for a balcony, a step, a bay. The preset makes the eave of what lies furthest out on the
  low side; the other edges there are cuts in the plane. The shrinking front cannot come to what lies beside its eave and leaves flat pieces over; only then `sheetFaces` cuts the plane by the outline, so roofs that came out right stay as they are.
  `slopeSpan` says how far along an edge its slope goes (beyond the edge itself, so that a dormer sits over the notch); `leanOn` keeps it one plane when the outline is pulled.
- **What covers the house does its work, or it is said** (`geom/roof-rest.ts`): a roof floats over its walls or they stand through it, slopes leave level pieces, roofs side by side differ by a hair, a room has nothing
  over it. A roof belongs to a storey, and only that storey's walls go up to it: one drawn on a storey above its walls floats, or leaves its gables open. `roofToStorey` gives it to another storey without moving it. Nothing is mended by itself.
  A large gap is meant (carport, canopy, the low wall of a loggia), so it counts only when the roof lay on that wall before. The panel shows the first three as a hint; the assistant hears all of them, and only those that are new (`newFaults`).
- **The windows of a dormer** are `Dormer.window`, which older documents have, and `moreWindows` beside it; everybody reads them through `dormerWindows()`. `geom/dormer-windows.ts` finds where they have room
  in the front (`dormerPlaces`: wanted, built, `limited`); what was typed is never changed. The window without an `id` goes by the dormer's own in the exports; the others are `<dormer>~<id>` there and `frame:<id>` as parts.
  They are no `Opening`s: those hang on a wall, and half of the program reads that wall. To be clicked and changed one by one they have a reference of their own, `dormerWindow` with the id `<dormer>:w2`
  (`windowRef`, `windowInDormer` in `model/doc.ts`; `entityOf` gives a copy to read). Built parts keep the reference of the dormer; the views turn what was hit into the window (`pointedAt`), the brush turns it
  back (`builtAs`). `dormerFace` is the front as a line to work on, `tools/front.ts` has its snapping, pulls and handles. The plan draws the windows only while their dormer is in hand.
- **A house opens whole** (`Editor.arrive`, called by `io/session.ts` wherever another document is opened, also at the start): all storeys, roof on, from outside. Which storeys are shown and the roof are therefore not kept with
  the settings. A document that follows another device, or a version that is brought back, is no opening and changes nothing about the view.
- **Storeys lifted apart** (`Settings.levels: 'exploded'`): a roof that lies over more storeys than its own is cut level at each of them, in the plane of the slab's underside, where the walls and rooms below end.
  `geom/roof-storeys.ts` (`roofCuts`) says which storeys lie under it (rooms, else walls, half a metre or more under it), so a low side roof stays whole; roofs that run into each other are cut in the same planes.
  `build/layers.ts` (`Layers`) makes the pieces: parts with the storey they go with as `levelId`, clipped on the CPU (`geom/level-cut.ts`), with a face that closes the section on both sides. Windows, gutters and what stands on the
  roof go whole with the piece in which their middle or their foot lies; gable walls and rooms open to the roof are cut like the roof. `HouseScene` shows these parts instead of the model's only for as long as the storeys are not
  together, and keeps nothing of them afterwards. A piece of another storey hangs in that storey's `loft`, so it is seen as long as its own storey is. Whoever asks how much higher a thing is drawn asks `liftOf(ref, height)` or takes
  `Hit.lift`; `lift(level)` is for storeys. Tools know nothing of all this: the view gives them pointer, ray and overlay in the house's own heights, shifted like the piece under the hand (`HouseView` `#lift`, `#cut`, `Projector.raise`);
  a tool that works on roofs says so with `onRoofs`. During a gesture nothing changes its storey.
- **A terrace on a roof** is a drawn room with `Room.terrace` (`roofId`) on the storey one steps out of; `geom/terraces.ts` says from that how high it lies (`deckOf`: on the roof, level with the floor inside when that
  is near), where one could fall (`freeEdges`, `guardLine`) and what closes the roof beside it (`besideFlat`), `followTerraces` keeps its outline on the roof. Only flat ground can be walked on: a pitched roof becomes flat, and with a
  part of it the rest goes on as roofs of its own. `Roof.before` keeps what it was (form, outline, `rest`: the pieces), so that `restoreRoof` or deleting the terrace puts it back. While a terrace is seen, the flat roof under it is too.
- **A door in a dormer** is `DormerWindow.door`. It stands on the floor: `geom/door-steps.ts` finds the storey and the threshold (roofs ask it, so it may not ask for roofs), and the roof before the front gives way, as do the wall and the room
  (`openPlaces`, `CoverCell.open`). `dormerDoors` has such doors as ordinary openings in a wall, for building, drawing and walking. The front is never raised by itself: the panel and the assistant say what is missing (`doorRoom`) and offer it (`raiseForDoor`).
- **A cut in the slope** (loggia) is a dormer of the kind `cut` with a `depth`: a hole with walls, its door in the wall at the back, its floor a room with `terrace.dormerId` that a reconciler keeps. It has no roof, so it is in `cutBodies`, not in
  `roofBodies`. Holes of dormers and cuts are for their own roof only (`Cutter.only`): one that lies under them stays closed.
- **The roof switched off** (`showRoof: false`) takes away what slopes, not the dormers' fronts, cheeks and windows (`isDormerWall` in `view3d/scene.ts`). `geom/dormer-place.ts` says which storey they open onto (with an attic
  under the same roof not always the one the roof is kept with) and which wall stands under the front. In 3D they then hang in that storey's group and are parts of that wall: lowered, cut and lifted with it, with a cap of
  their own (`cutDormer`). Without a wall under it a front is cut by itself. Lifted apart, what of a front lies over the next floor goes up with that, with the roof on and off.
  The same holds while one storey is looked at without the one above: then `Layers` cuts only walls and dormers, only at the first storey that is not shown, and what is over that is not seen. With the roof shown, the roofs are cut there too and get their closing faces (`#opens`): the chosen
  storey has the piece it has when the storeys are lifted, solid, as that is open above. A roof with nothing above the chosen storey would close it: it gives way to a hint (`HINT`) while one works below it. Under a roof that begins further down
  (an attic) that only happens with a tool or something of that storey in hand (`#insideWork`).
  A wall is made of several parts (sides, ends, top); the face that closes its cut comes from the edges of all of them together (`#wallFaces`).
- **The roof see-through** (`showRoof: 'sheer'`; `true` and `false` mean what they always did, the plan takes it like `true`) is the roof switched off as far as walls, dormers and storeys go, plus a tint and lines. The upper faces are
  drawn with little opacity, from both sides and without shadow; boards, linings, gutters, closing faces of cuts and things on the roof are left out. `build/roof-edges.ts` makes the edges as thin bars from the same surfaces, `Layers` cuts
  them with the rest and adds the line along each cut; they exist only in this state. A ray passes the tint and hits the edges, the dormers and the roof windows. A tool that works on roofs still meets the slope (`lidAt`). All meshes of one
  finish share one see-through copy of its material, so they must all be given the same opacity.
- **A flared foot** (`foot` of a roof or a dormer) is two short flatter planes below the slope (`footPlanes`). The eave keeps its height, so the slope and the ridge lie a little lower.
- **A roof nobody can be under is ground** (`geom/ground-roofs.ts`, the rule in its head comment). Drives and ramps used to be drawn as a flat roof that begins at the ground, and Sweet Home 3D has nothing else for them. Such a one
  is found, never stored: `RoofBody.ground`, and its parts have the role `zone` (`isGround`). It stays when roofs give way, neither covers nor cuts anything, is a surface on the plan and an outdoor piece in the exports.
  In the inspector and for the tools it is still a roof. Whoever treats roofs in a special way asks `groundRoofs(doc)`.
  `roofAsRamp` says what it would become as a sloped area and which steps of soil under it that makes superfluous; only the user turns it into one.
- **A sloped area is one even plane** (`Zone.slope`, `geom/slope.ts`): a direction, the height at its lower end (`Zone.height`, so whoever does not know slopes still finds a height there), the height at its
  upper end, and a cross fall in the same plane. Its length and its rise are never stored: they follow from the outline, and typing a rise stretches the outline between the two heights, away from the end at the
  house. Everything that asks how high an area lies goes through `surfaceOf`, `slopeAt` or `standingHeight`. The upright faces beside it (`geom/banks.ts`) are found edge by edge: its own sides down to the
  ground, the walls of the cut where it is lower than the ground, neither beside a sunken area nor before the wall of a cellar. The lawn is cut away only where the plane is not clearly over it.
  **Terrain is not a zone:** a ground that falls away has many heights and no direction. It will be a height of the site that `ZoneSetting.ground` and `besideEnd` ask for at a place instead of the one
  number they get today; a slope then still means the plane somebody drew, with heights measured from the site's zero.
- **What stands on a ramp:** its height is the surface under its middle, and the reconciler `followSlopes` keeps it there when the ramp changes. What has wheels (category `vehicles`) leans with the plane. That is
  derived: `build/items.ts` puts it into the meshes, so the 3D view and the exports need not know of it. A fence or railing with `follows` is built level and then lifted along its foot line (`geom/foot-lines.ts`),
  so its posts stay upright; without the flag, as in every older file, it stays level.
- **What comes out of a roof** (`ItemType.inRoof`: chimney, aerial) is an ordinary piece with a height: `geom/on-roof.ts` (`throughRoof`, `standsInRoof`) says how high the roof is around it. Put over a roof (item tool,
  the assistant's `above_roof`) it begins inside the roof and ends a given measure above it; the reconciler `standInRoofs` keeps that when the roof changes or the piece is moved, unless a height was typed in that step.
  The sheet metal around it is derived (`build/items.ts` `flashing`), follows a ridge, and is a part of the piece (`flashing`). Snow guards (`Roof.snowGuards`) are found on the faces as they are after cutting, like valleys.
- **Downpipes** (`Roof.downpipes`, off when nothing is stored) are looked for, not placed: `build/downpipes.ts` answers for a point of an eave which way a pipe goes
  down there, or null when no outer wall stands behind it all the way or something is in its way. Nothing drawn is stored.
- **A stair with turned ends is a rectangle by its segments** (turn, flight, turn around sharp newels), not a kind of its own. `stairStrip` reads the rectangle out of
  them, `stripStair` writes it back; sizes, handles and the ends are changed there, so the rectangle stays where it is and `x`, `y`, `rotation` stay the first step's.
- **A car is a table** (`catalog/cars/data/`), built by one piece of code: the skin is a formula made of a few curves (`body.ts`), with lines along the flank that catch the light and wheel arches whose rims
  stand out as far as the tyres need. A coarse net is laid on it and takes its normals from the formula, so nothing looks faceted. Windows, lamps, joints and wheel arches are outlines cut out of the net
  (`cut.ts`), so their edges stay sharp; an outline may lie deeper than the skin, which then goes down to it over a slope: a joint is a groove, a lamp lies behind clear glass, a grille has slats. An open car
  is the same skin, its cabin cut off behind the windscreen and an opening over the seats. `draw.ts` says the usual things shortly (a lamp, an intake, a joint). Another car is another table and a line in
  `cars/all.ts` and in `sets/vehicles.ts`: at most 60,000 triangles and 9 kB of source, about 0.2 s to build, once; a test holds both lines together. The net is made finer by itself where the skin bends more than it can show (`refine`), so the light lies evenly on the flanks.
- **Cars are fetched when the first one is asked for:** the catalogue knows a car by a card (`cars/card.ts`: name, measures, what can be chosen), which is all the search, the assistant and the inspector need. Its
  `build` and `symbol` give a block of its size and fetch the tables and the tool in one piece (`ItemType.load`); when they are there, each car is another type under its id and the house is built again.
  Pictures of the catalogue and the exports wait for `load` first (`loadShapes`). The cars are generic designs of their class with measures typical of it: no maker's shapes, names or signs. One exists in one
  size (`ItemType.oneSize`); its width is the one over the mirrors, and the plan shows dashed how far its doors open. `filler` is where its flap is, `port` the second one of a
  plug-in hybrid, on the other side; the parameter `drive` says which of them is a charging port, and the card knows the place (`ports`), so a cable finds it before the shapes are there.
- **The cable of a wall box is looked for, never stored.** A box (`catalog/sets/charger.ts`) stores only that a point is plugged in. `catalog/charging.ts` (`plugsOf`, remembered for as long as nothing it depends on
  changes) gives each such point the nearest free car with a port on the same storey, or the reason why not: no car, no port, no way, too short and by how much. `geom/cable.ts` finds the way on the floor: the
  shortest one around the outlines of walls, cars and what stands there, through doors but not through windows, with a little slack; then it lays the line, down from the box, along the floor and up to the port.
  `build/cables.ts` makes it a tube with the plug and the open flap, parts of the box. While it does not reach, the box is drawn with its cable on the hook and says so.
  `ItemPart.cable` marks what belongs to the cable of a point, because the export for feezal has both states.
- **A two-wheeler is a table too** (`catalog/bikes/layout.ts`): for a bicycle the measures of a maker's geometry sheet (wheelbase, chainstay, stack, angles, saddle and grip height, bar width) and a few words for
  what it has. `bikeLayout` turns them into the frame's points, and into the room it takes as it stands: on its side stand it leans, so its box is not its handlebar's width; `reach` lists what goes
  furthest. Size, plan symbol (handlebar in its true width) and what can be chosen come from there at once (`entry.ts`); the shapes are one set of parts for all kinds (`build.ts`, the scooters' skins in
  `scooter.ts`), fetched like the cars' (`sets/two-wheelers.ts`, `loadBikes`). Frame size, the way it is parked and extras are parameters that change the size (`resized`). `socketOf` says where an
  e-bike's charging plug goes in. A cargo bike is the same table with a front wheel of its own size far ahead of the steering column (`Geo.front`, `Geo.reach`). What neither leans nor has a frame size
  (trailer, kick scooter, rack, wall hook) is a `Thing` in the same file, built by `things.ts`; a rack is as long as it has places. About 15,000 triangles a bicycle, under 20,000 with child seat and basket, under 30,000 a scooter; `test/bikes.test.ts` holds shape and table together for every choice.
- **An imported stair can become one of ours** (`geom/stair-model.ts` reads, `model/commands/stair-model.ts` converts). The treads are level surfaces that rise evenly; between two of them lies a front
  edge; parallel edges are a flight, what turns between flights is a bend. From that come a few plans that could be meant, each is laid out as our stair and compared with the piece from above, and the
  best one wins. `sure` means that it covers the piece closely: only those are converted by an import or by the one click for all; the others by the button in the panel, after a look. The stair keeps
  its place, width and number of steps; its last step reaches the floor above, and what differs is told. Nothing in a house that is already there changes by itself: a line above the plan asks once per
  house and device.
- **The look of a stair is what can be given to another** (`takeStairLook`): style, finishes, handrail and bars, not its form, size or the side of its railing. The pattern may itself still be a model.
- **Candles belong to their tree** (`catalog/kit/tree-candles.ts`): how many there are is a parameter of the conifers that can have some, so moving, turning, sizing, copying, deleting and undo need nothing of their own. The tree says
  where its boughs are, the candles choose among those places. For others they are a lamp of their own (`ItemType.lamp` names its slots, `Item.lightName` its name): the exports split them off, or a home automation that switches the candles would
  make the whole tree shine. They give one real light; what each flame does to the boughs around it is painted by the shader (`ItemPart.gleam`, `view3d/shade.ts`). A type is a lamp when `lightsOf` says so, not when it has a `light`.
- **A folding attic stair is a stair of the preset `folding`** (`geom/folding-stair.ts`, `build/folding-stair.ts`): one flight whose length is the ladder's reach, and `hatch` for the opening, the lid and how far it is folded out
  (`open`). `x`, `y` is the foot as with every stair, but what is held on to is the opening (`hatchPlace`, `atHatch`). It belongs to the storey below and cuts only its hatch into the floor above. A `fold` motion turns lid and
  sections one within the other; closed, the parts go with the floor above. One can climb it only when it is folded out, and one walks over the closed lid.
- **A roof window belongs to the storey its middle lies in** (`windowStorey`), also when its roof was drawn on the one below: there its sill is told, its handles stand and the plan shows it. The stored `sill` stays above the
  floor of the roof's own storey. It is where the opening begins on the inside; `reveal` says how it goes through, and without it (older houses) it is plumb.
- `handrail` of a stair: a rail on brackets, without posts and bars. A stair that is switched off has no hole in the floor above.
- **Everything visible is a `Part`** with a stable key and a reference to its entity (and which part of it), so picking, painting
  and exporting need no second model.
- **A line is a route with a height at each point** (`Line`: pipe, hose, drip line, cable, duct, a hop through the air). Points are sharp corners in the heights of the line's storey, stored as typed; two of them above each other
  are an upright piece. Every length goes along the stored points (`geom/lines.ts`); that a hose is drawn in round bends (`centreOf`) is the picture only. What a sort of line starts with and looks like is one table in `catalog/tech.ts`;
  a medium or kind this version does not know is kept and drawn as a grey cable. An end may name a thing and one of its ports (`from`, `to`): while it does, the reconciler `followThings` keeps that point at the port, or at the
  place on the piece it had, and moves no other; nothing is ever rerouted. When the thing goes, the point stays and the reference goes. The point is always stored, so a reader that knows no ports still has the route.
- **Laying a line on the house** (`tools/line.ts`, `geom/line-route.ts`, `geom/line-faces.ts`): the faces of walls are closed rings, one around each room, one around the house, one around each free wall; what one
  walks on is at their left. A line on a wall has its axis half a diameter in front of the face, one in the wall lies `COVER` behind it. That is all there is: nothing says "fastened to wall X", `laidOf` reads it from the
  coordinates. So is the way: along the ring and round its corners, level or plumb, overhead with a bend where the slope or the ridge begins (`bendsOverhead`), through a wall only when the other side is clicked or `D` is pressed.
  So a line can follow the house: the reconciler `followWalls` (`model/commands/line-walls.ts`, after `followThings`) reads from the document before the step what lay on which wall, under the ceiling or on a slope, and puts it back
  there, whatever command or tool changed the wall, the storey or the roof. Along the wall a point does what doors and windows do (`setEnds`) and stays beside the one it was within 30 cm of; a bend in a corner stays in the corner; within 30 cm
  of the ceiling the height counts from the ceiling, else from the floor. A piece gets a corner more where the walls it ran along no longer lie in one line. Points that were changed in the same step, and locked lines, are left alone.
  The tool keeps the wall it works on standing (`Editor.holdWall`) and switches the lines of its category on (`Editor.showTech`).
  `geom/line-way.ts` (`layBetween`) finds a whole way where only the two ends are given, for the assistant and programs: the best one over the same rings and the places where one can drill from one to the other, at the
  usual heights; doors and windows, and leaving the house on the way, are priced in metres (`COST`). Outside it goes along the ground and round the house. `metBy` says what a line crosses; the assistant passes that on
  (`assistant/lines.ts`). It is laid once, when asked for: nothing is rerouted when the house changes.
- **How lines hang together is found, not stored** (`geom/installation.ts`, remembered while lines, things and storeys are the same): an end that lies on another line of the same medium is joined to it, in the heights of the
  house, so a riser meets the line of the storey above. Media meet only in a thing. `installationOf` is the graph, `waysBetween` the shortest way for each medium, `hangsOn` the direct neighbours. What a thing is for the lines
  (gives, takes, lets through, its ports) says `ItemType.tech`. What the fittings of water, gas and heating have in common is in `catalog/kit/services.ts`: their pipes run at one distance in front of the wall, and mounted as they
  come, meter, valve and filter have theirs at one height. A thing that takes one medium and gives another (boiler, heat pump) is a `store` with a `pump`. What turns steadily (a meter's disc) is a part with `work: {part}` and no way.
  What is let into the ground (a pop-up sprinkler, a valve box) stands on the floor with a negative `elevation`; `sunkBy` keeps it so deep
  wherever it is carried, and `ItemType.opening` says where the lawn is open above it (`openInGround`).
  Two things hang together without a line where the water does it (`tech.meets`): skimmer and inlet at the same pool, a submersible pump and the tank it stands in. `catalog/at-water.ts` says which pool and which tank that is, and puts such
  a thing in its place when it is put down or dragged there (`intoWater`); in the graph it is as if a line without length lay between them. A pool is an area (`zones`), a pool that stands on the lawn (a piece, oval, joined with what is in its wall by its own ports too) or a tub.
  The reconciler `stayInWater` keeps them there, as doors stay in their wall: in the same edge of the area, as far from the corner that moved less, at the same place round an oval, at the same place of the tank's bottom. What sits beside
  the edge on purpose, or was moved itself in the same step, is left alone.
- **Furniture, areas, barriers and lines can be deactivated** (`hidden`; `model/commands/off.ts` says what can): never built, so gone from 3D, pictures and exports, and in nobody's way;
  the plan on the screen draws them in a look of their own (`SceneOptions.off`). Only the Sweet Home 3D file keeps them, as pieces that are not visible.
- **The lock has three steps** (`Settings.lock`: `off`, `building`, `all`; what counts as built in `model/lock.ts`): purely a matter of the hand, kept with the settings of the device. What holds just now is `Editor.lock`: on an empty lawn, and
  while the first house is being drawn on it by hand, nothing is locked. `Editor.held(ref)` is the one question: the views give the select tool what lies below a locked thing as `hit` and the thing itself as `held` (in 3D only through glass:
  what is hidden behind a wall was not meant), and the select tool neither drags nor frames it, nor shows handles. The document, the store, undo and the assistant know nothing of it.
  - `building`: built is also what is drawn outside (areas, fences), the lines, and what an import brought as a piece of furniture (stairs, railings, roofs). Panels change everything. A tool that `builds` unlocks when it is taken; the brush meets everything.
  - `all`: one only looks. Everything is held, nothing stays selected whoever selects it, and a drag moves the view, in the plan too. `setTool` takes only tools that change nothing (`Tool.looks`) and `run` no action that does
    (`Action.changes`; by itself those of the groups `edit` and `object`): `refuse()` says so and offers to unlock. Whatever else writes to the document after a click outside the panels of a selection asks `lock === 'all'` itself.
  - As long as nobody has chosen a step, it goes by the device (`handheld()` in `ui/base.ts`, `followDevice`): `all` on a phone, however it is held, else `off`. A narrow window with a mouse is no phone.
- **The panels dock around the drawing** without being moved in the page: `ui/dock.ts` (pure) turns an arrangement and the window's size into rectangles, `ui/docking.ts` draws edges,
  tabs, handles and what is seen while carrying. So the 3D view keeps its context and the conversation its place. Arrangement and widths belong to the device; phones know none of it.
- **Moving parts** (door leaves, shutters) are parts with a `node` and a `motion`, which feezal animates with live states.
- **Hinged shutters** (`Shutter.kind: 'hinged'`) are stored as a style, a heart's height and how far they are closed; `geom/shutters.ts` derives the rest from the window and its wall: where the pins are, how wide a leaf is, whether it closes
  in the reveal or on the face of a thin wall, and how far it turns until it lies on the wall (half a turn, on a curved wall until it touches). `geom/shutter-room.ts` says what open leaves meet; that is a hint in the panel and moves nothing.
  `build/shutter-leaf.ts` makes wood and iron; a heart is cut out of the boards themselves, so light falls through it. In the file for feezal their way is called `swing`, not `motion`, or a window contact would move them
  ([feezal-format.md](feezal-format.md#hinged-shutters)).
- **A sliding door says in `Opening.slide` how it is built** (`geom/sliding.ts`): on the wall, into it, or as a front on tracks in the opening. Without the field it is the plain leaf under an open rail it has always been, built by the
  code of then. `slidingLeaves` in `geom/openings.ts` gives the leaves with their laps and tracks, `slideWays` what they need beside the opening; 3D, plan and hint all go by these. A pocket is no hole in the wall's mesh: the leaf runs into
  the solid wall behind a dark slot. `geom/slide-room.ts` says what is in the way, with both measures; that is a hint in the panel and a note to the assistant and moves nothing.
- **An awning that can be run out** (`ItemType.awning`, `ItemPart.limb`): the bar slides (`slide`, drawn in), the cloth rolls (`roll`, drawn out, so its state is the other way round), and the halves of the folding arms are parts at their joints
  without a motion, drawn as they stand. `extension` sets the states; the file for feezal names shoulder, hand, elbow direction and length so that a reader can stand the arms anew ([feezal-format.md](feezal-format.md#awnings)).
- **Machines at work** (`ItemType.work`, `ItemPart.work`; the 3D printer): the parts are modelled where their ways begin and carry these ways into the file for feezal; in our own view nothing moves by itself.
  What the machine is making (`making`) is for our own view only. An appliance with a light in it (`ItemType.device`) is no lamp: it does not go on in the dark and stays furniture in the exports.
- **A 3D mouse is read as a gamepad** (`ui/mouse3d.ts`; pure in `app/mouse3d.ts`: which device, dead zone, curve, what each axis means). `getGamepads()` is asked only while such a device is connected and the page is
  seen, seldom while the cap rests, and it counts only in the window with the focus. What the hand does stands in `Editor.cap`; the event `cap` tells only that a push begins or ends, and the view that is shown (3D before the plan) reads it with
  each of its pictures and asks for the next one until it is null, so a cap at rest draws nothing. `CameraRig.drive`, `Walker.drive` and the plan turn it into movement by the time that has passed, within their usual limits. The camera
  lets a flight come to its end first, or the hand on the cap would break off what the button beside it began. A thing in the other hand gets its pointer's place again after each step. Settings are part of `Prefs`.
  - Devices are recognised by USB vendor `256f`, or by `046d` with a product that is known to have six axes; everything else, also what a driver emulates, is ignored.
  - The driver may send keys and turns of the wheel of its own besides. A page cannot tell them from real ones, so nothing is filtered: they are switched off in the driver, and the settings say so.
- **On foot one always stands on something** (`view3d/ground.ts`): floors, the ground outside, doorways, imported stairs, asked for from the height one is at. A place further up or down than a
  step (0.45 m) is no way, so nobody falls through a crack and no storey is reached but over steps; it does not depend on the length of a frame. Before a door that lies up to 1.25 m over (or under)
  the ground outside there are steps although nobody drew them; higher up it is a balcony door. Our own stairs are walked on their walking line (`climb.ts`), imported ones from tread to tread of
  their mesh; ways are searched over all of it (`wayOver`). Where it does not go on, a line says why, and the storey buttons put one into a room of another storey.
- **A room with one click** (`ui/places.ts`, `showPlace`): the storey bar slides out the rooms of a storey, and of the garden what has a name (shafts nobody named are left out); the search finds them too. The storey is cut open
  and the ordinary camera travels to where most of the room is seen from obliquely above. `view3d/overview.ts` (pure) tries directions and slopes: the whole outline has to fit into the part of the picture nothing lies over
  (`Editor.floating` says what does), and what counts is how much of floor and furniture is hidden behind walls that do not give way, tall furniture, stairs, dormers and trees; steeper only where that shows clearly more, and of
  equal views the one that turns least. `HouseScene.sight` describes the room for it. Afterwards one turns around the room.
- **Walls in the way** (`Settings.wallView`): `full`, `half` and `auto` (nearly to the floor) are the steps of one button, `cut` cuts all walls of the storey whether they are in the way or not. `remains` in `view3d/overview.ts` is the one
  place that says how much is left; `HouseScene.aimWalls` draws by it and `sight` reckons with it. In the way is a wall between the camera and a room that lies in the house (`isInHouse` in `geom/rooms.ts`, which the exports ask too), found between walls or drawn by hand.
- **The storey bar floats** over the drawing and is moved at its grip with the same carrying as the panels (`ui/carry.ts`). `ui/spot.ts` (pure) keeps it by the corner it is nearest to, inside the drawing whatever the window, the panels or
  a phone's sheet leave of it, and says to which side its list opens. Place and folding belong to the device, like the arrangement of the panels, and go back with it. On a phone it always comes to rest at the left or right edge.
- **Into a room on foot** (`Editor.stepInto`, from the inspector and the menu): the walk, begun in that room, so one leaves it as ever and has the view from before. `view3d/arrive.ts` chooses the place: free floor with headroom,
  no stair and no stairwell, along the longest view, with a window in the picture and near a door where it can be had; in the garden the eyes are on the house.
- **The desktop application is the same page.** Its main process answers `/api/…` in the words of the optional server, and hands files over as numbers, not paths; the page asks in the same way everywhere. `__DESKTOP__` drops `src/desktop/`
  from every other build. See [desktop.md](desktop.md).
- **Own project file:** `.sourhouse` = ZIP with `home.json` and `assets/`.
- **Nothing gets lost** (`io/session.ts`, `io/db.ts`): each change is in IndexedDB within half a second, document and dated versions in one transaction,
  and only over the state this window knows (`rev`), so two windows never overwrite each other. A page that is left puts the document into localStorage first.
  Whoever brings a document from outside calls `session().openNew(doc)`, never `store.load`.
- **A number that is none (NaN, Infinity) does not get into the document**: the store refuses that change and says so in the console, and `derive` throws.
  `io/validate.ts` would otherwise leave out the whole wall or roof when the house is opened again.
- **Exports read the built parts**, not the document's geometry: `io/feezal.ts` (merged, thinned, moving parts as nodes), `io/model-glb.ts` (with textures),
  `io/sh3d-export.ts` (walls and rooms as such, everything else as pieces with their mesh). Lines are tubes in the last two; the file for feezal has them as routes with their ends, without a mesh (`io/feezal-tech.ts`). `node scripts/check-feezal.mjs` reads the results with the
  code of a feezal checkout next to this one; what the file for feezal says beyond feezal's own format: [feezal-format.md](feezal-format.md).
- **Materials are painted, not photographed.** A material = parameters (`materials/sets/`) + a painter (`materials/painters.ts` →
  `materials/paint/`): layouts say which piece lies where, surfaces colour one piece, loose things are thrown on one by one. A sheet
  repeats after 1–6 m, at most 1024² pixels, and must be seamless (`test/materials-paint.test.ts`). Read a finish through
  `finishLook` and `finishParams`. `materials.html` shows every material flat and in the light.
- **A plan to trace** (`Underlay`) is a picture with a middle, a width and a rotation; a PDF page becomes a picture when it is opened
  (`io/plan-files.ts`, `io/pdf.ts`: pdf.js, Apache-2.0, a chunk of its own with its worker, decoders and fonts, about 2.9 MB that nobody loads
  who opens no PDF). Views ask `io/pictures.ts` for it. A tool that needs exact points returns `loupe()` and gets a magnifier on the plan.
- **Replacing a piece** (`tools/replace.ts`, the choice in `ui/replacing.ts` and the catalogue panel) changes its `type` and keeps its id, because feezal has bound devices to that; place, name and `props` stay, size,
  parameters and finishes are the new ones. Where the new one stands, hangs or leans follows from its `mount` and from what is there.
- **Pieces that open** to another size (sofa bed, day bed) say so in `ItemType.resized`; with `backStays` they grow away from the wall behind them, not around their middle.
  `ItemType.flatpack` marks what the catalogue shows together as flat-pack furniture, across the categories, and `ItemType.modern` what is in the taste of the
  1920s to 1960s (`catalog/sets/modern.ts`: designs of our own of general types, none after a particular piece of furniture).
- **Where a thing of the catalogue is found** is said in one place, `catalog/groups.ts` (pure): every built-in type has exactly one home, an area and a group in it (a test fails for a type without one),
  may be a guest in other groups, and fits certain places of a house. A model from outside names one of the sixteen `category` values of the package format, which stay as they are (the export
  for feezal reads them too); its group follows from that and from where it is mounted. The panel (`ui/catalog-panel.ts`: table of contents, one list per area with sticky headings, where one
  was is kept per editor), the inspector's name for the kind of a piece and the command palette read the groups; `catalog/search.ts` is the one search
  (`findItems`): a name is found by its beginning, by the end of a compound and, from four letters, by its middle; keywords, groups, places and mounting only by the beginning of a word;
  numbers are measures a ready-made size must have, "bis 60" a limit; and it takes conditions without words. The panel, the palette and the assistant's hint for a type that does not exist use it.
  "In this house" (`ui/start.ts` `thingsIn`, `placeLike`) lists what stands in the open house, the same in type, size, settings and finishes counted as one, and hands the item tool a piece like it
  (`ItemOptions.item`); the action `edit.another` does that for the selected piece.
  With a room, an area outside or a piece selected the first page begins with what fits (`placesNamed` reads the places out of a room's name, a room has no kind; `placesOf` says where a type goes):
  a row of pictures above the contents, never instead of them, and none where the name says nothing.
  On a phone the panel is a sheet from below (`app-shell.ts`): `folded` while a piece is in hand (a strip; the shell folds it when the item tool gets a type, the panel asks back with `sh-unfold`),
  `tall` for a search. It stays open while furnishing, so as on a narrow desktop the inspector does not come up over it.
- **Pictures of one's own** hang in the frames of a piece (`Item.pictures`, frame → asset and what of it is seen; the type says where its frames are, `ItemType.frames`).
  A file is always drawn anew on the device (`io/read-picture.ts`: upright, at most 2048 px, no metadata) and is an asset named by its content. The bytes are not in the
  document: they may come later from the server, and until then the frame shows blank paper. 3D keeps one texture per picture, only while it is seen (`view3d/own-pictures.ts`).
  GLB and Sweet Home 3D get the picture itself; feezal gets the part that is seen, small, and coloured points for its older versions (`io/own-export.ts`). The assistant hears the file name and never sees the picture.
- **Screens** (`ItemType.display`: televisions, monitor, laptop) are off until `Item.light.on`: dark glass. On, their one frame has the person's picture or ours (`catalog/screen-picture.ts`, computed), and its part
  is a `screen`: the 3D view lets it shine as bright as white paper by day, whatever the hour. `light` gives the glow in the room; it takes one of the few real lights only when no lamp wants it.
  An animated GIF is kept byte for byte (`readScreenPicture`; a larger one than `MOVING` becomes a still). `io/gif.ts` reads it, purely, and never holds more than one canvas; a worker (`view3d/film-worker.ts`) unpacks
  three pictures ahead, at most 25 a second and 640 pixels long (384 on a phone); the same file on several screens is one `Film`.
  While the camera moves, a film is part of the scene. At rest only the screens are drawn, over the averaged picture and behind what stands before them (`Picture.show`), as often as their pictures change: no shadow, no reflection, nothing of the house.
  Behind glass that is not possible, so there the house is drawn, ten times a second at most. `view3d/telly.ts` asks who is seen at all: nobody looks, nothing is unpacked. `app/motion.ts`: a device set to less motion shows the first picture.
- **A frame, a leaf, a handle, a railing wears a `Coat`**: a colour alone (`'#rrggbb'`, in the material such a thing is usually made of) or a finish. One field, read and written through
  `model/coats.ts`, so files from before stay as they are, letter for letter. What such things are usually made of here (`materials/offers.ts`) is offered first by the picker, by name. Wooden frames
  are built of four boards, so the grain runs along each. Slats and cloth of a shutter have a colour only, the wood of hinged ones may be any finish.
- **The switch for the furniture** (`showFurniture`) asks `catalog/fixed.ts` what belongs to the building and stays. `isShown` is the one rule for the 3D view, the plan, its export and the pointer; a
  selected piece is always seen. The 3D view keeps what is away in one set (`view3d/scene.ts` `#gone`), so nobody bumps into it on foot; hidden lamps of a room go on giving light, screens and fires
  do not. `Editor.welcome` shows the furniture again when a piece is taken in hand. Its button is in the
  storey bar like the roof's; the folded bar shows it only while the furniture is away, as it does with the lock.
- **What hangs on a wall goes when it is lowered**, and so does what stands, hangs or leans on that: `build/hung.ts` finds the wall and the chain of things up to it, once per change of pieces or walls; the storeys lifted apart ask the same.
  A type says `fromWall` (it hangs there though it reaches the floor: curtains) and `staysUp` (a television, a wall lamp: they stay, whole and at their height). Imported models say nothing, so one that touches a wall, is well above the floor and stands on nothing hangs there.
- **Building services** have two switches per category (`CATEGORIES` in `catalog/tech.ts`): their devices, shown unless in `hiddenTech`, and their pipes and cables, hidden unless in `shownLines`. The rules are again `isShown` and `isLineShown`;
  what is selected or in hand is always seen, and `Editor.showTech` / `showDevices` switch a category on for a tool. A line does not give way with a lowered wall. The storey bar's card, the menu and the commands (`ui/tech-view.ts`) turn the same switches.
  Files of the house, exports of the model and what the assistant sees have everything; the plan's file is as the plan on the screen.
- **The flow view** (`settings.flow`, not kept) shows one category through everything else. The house itself is drawn as ever, with its shadows and in as few calls as ever; the last step of the picture (`view3d/picture.ts`) mixes it towards the
  paper, and what stands out is drawn into a picture of its own on top (`view3d/flow.ts`: lines at least four pixels wide with a rim). So nothing gets a see-through copy of its material. The plan does it with a class and CSS.
  What stands out is `inFlow` (`catalog/fixed.ts`): the devices of the category, and whatever else its lines end at, such as the television. A hop through the air is a low arch there (`archOf`); its length is the straight way.
- **Joining two things and buying the material** (`tools/connect.ts`, `geom/material.ts`): `freePorts` says which connections of a thing nothing ends at yet (of numbered outlets the first one), and `connect` hands such a place to the line tool as
  `LineOptions.from`, so that the line has begun there. `materialOf` adds up lines by medium, kind, diameter and drip spacing and counts the devices; `io/material.ts` writes that as CSV with the separator and decimal sign of the language.
- **What runs is found, not stored** (`geom/flow.ts`, over `geom/installation.ts`): `flowOf(doc)` says for every line on which stretch something runs and which way: on the shortest way from what gives (an open source, a store through a running pump,
  a battery) to what takes, on which every gate lets through; then, beside these, over every piece that leaves what runs and comes back to it at another place (`geom/branches.ts`: two radiators on one return, a ring). What ends nowhere stands still. Gates are read only from `tech` (`gate` of the thing and of its ports, `unless`), with `gatesOf`. Where two givers would send the other way through one line, panels come before the street and a battery last. A thing that says
  nothing of itself (a washbasin) takes. `stillOf` says why nothing runs, `neighboursOf` what hangs on a thing and who supplies whom, whatever is shut. It is a picture, not a calculation: no amounts.
- **What a sprinkler wets** (`geom/wet.ts` `wetOf`) ends in every direction at the first outer wall of its storey. Plan, 3D, and the square metres in the inspector read it; the type's own fact knows nothing of the house.
- **What moves in the flow view** (`view3d/moving.ts`) is drawn over the finished picture, like a film on a screen: the house is not drawn again for it. All drops are one instanced mesh whose ways the card works out (at most 2,000); light runs along the same tubes the lines have. The clock is `Pace`
  (`app/motion.ts`): 20 pictures a second, 10 on a weak device, none while nothing runs or nobody looks. A weak device and `prefers-reduced-motion` get a still veil instead of drops, the latter arrows instead of running marks. On the plan the marks are dashes moved by one CSS variable (`plan2d/runs.ts`).
- **How far a thing sends** (`tech.reach`, metres) is a circle on the plan while the thing is selected, and around every sender in the flow view of the network. It is an illustration: nothing counts walls.
- **A piece made of compartments** (`catalog/grid.ts`) keeps its structure in one parameter, as one line of text: widths of the columns, then per row its height and a word per
  cell (`400 800 / 200 drawer drawer#93a08c / 400 - flap`). So undo, copying, files, the server and the assistant need nothing of their own for it. The inspector shows it
  as a front view (`ui/grid-editor.ts`). The outside size always follows from it: typing one stretches the lines, or offers the nearest there are.
- **Models from outside are data** ([docs/models](models/README.md)): the format has names and a version of its own and is translated to the kit in `packages/recipe.ts` only, so the kit may change.
  Formulas are read by a parser of our own; every count has a limit. A house keeps the pieces it shows as assets (format `sourmodel`, one piece each, named by content), so a removed or
  updated package changes no house: `catalog/installed.ts` brings a piece into the document with its first use and out with its last. `io/models/` keeps what is installed, and shares it through the server.
- **How such a piece looks is data** (`catalog/looks.ts`): section of the frame, sizes, colours, ready-made pieces. Further looks come from [add-on sets](addon-sets.md);
  a house stores only their id and is whole without them.
- **Imported models** (`io/sh3d-import/`): a home, a library or a model is read in a worker. Each model is an asset (`obj-zip`: OBJ, MTL,
  pictures and `sourhouse.json` with what the file says about it; or `glb`) named by its content, and a catalogue type `asset:<id>` as long
  as its project is open (`project-models.ts`). Tilts and pictures of single pieces are part of the asset, so an item stays position, size
  and rotation.
- **What can be edited about a thing is said once** (`ui/properties.ts`): id, name, unit, limits, value and setter, for each kind. The inspector shows a row for it with one thing
  selected and with several (`sharedProperties`): what at least two of them have, kind by kind, a value only when they agree, a change to all that have it, each
  within its limits. A new property goes in there and is asked for by its id in the panel of its kind; measures come from `measuresOf`.
- **Which surfaces a chosen finish is meant for** is decided in `model/commands/surfaces.ts` (`surfacesOf`): of walls both sides or the faces clicked in 3D (`EntityRef.from`), of
  rooms every wall face that looks into them, no face twice. The inspector's picker, the material panel and the command palette all go through it and through
  `ui/painting.ts`, which makes everything tried on the same things one step to undo.
- **MCP: the port is in the main process, the server in the page** (`mcp/contract.ts`). The house lives in the page, so that is where the tools are carried out. The main process listens on 127.0.0.1 only, knows
  the programs by a checksum of their keys, checks key, `Host` and `Origin`, and hands over whole requests (`onMcp`: id, method, headers, body, program); the page hands back whole answers (`mcpAnswer`), never a stream.
  `onMcpGone` says that nobody waits any more. The settings go the other way, through one function (`mcp('state' | 'on' | 'add' | 'change' | 'remove' | 'port' | 'package')`). The page trusts `program` and never sees a key.
- **What a program of one's own does is what the assistant does** (`mcp/work.ts` over `assistant/tools.ts`), except where a call from outside is different. Each stands for itself, so a change has to name its house
  (`house: "H2"`) and is refused when another one is open; a storey that is not named is the one the program read last, wherever the person looks now; and what others have changed since then is told with the
  answer. A change is one step that bears the program's name, and a hint says so. Nothing is lost when several work at once, because between reading the document and taking over the new one nothing else can run.
  `mcp/work.ts` gets pictures, storage and the open house from outside and runs in Node; `mcp/page.ts` is what ties it to the browser.
- **For programs the short names belong to the house** (`mcp/names.ts`): a book for each house in a database of its own (`sourhouse-mcp`), written before the answer goes out, never in the house or its file. A name never
  goes to another thing. Another house's things carry its number in front (`H1:w3`), and have the same names without it when it is opened. The assistant's names still hold for one conversation.
- **Small models get other tools, not fewer words** (`mcp/short.ts`): flat ones that do one thing each and speak of rooms and sides. Where a thing or a window goes is found here, by trying the same operations on a copy
  (`trial`) until nothing is in the way; what does not fit anywhere is refused with the reason. They do not ask which house is meant: nothing is changed in a house other than the one the program has read last. What
  helped was measured with real models ([mcp.md](mcp.md)): every answer that refuses says what to do instead, and every length that a tool can work out is not asked for.
- **The protocol is the official SDK's** (`mcp/server.ts`), for the present version and those with `initialize`. It is loaded with the first request and is in no build but the desktop application's. It works under the page's policy without
  `eval`; its schema library is told not to try (`mcp/page.ts`). Programs cut long instructions, so `mcp/guide.ts` says what matters in the first 512 characters and hands out the rest by topic, taken from the assistant's own.
- **The assistant works with operations, not with the document** (`assistant/operations.ts`): house, room, opening, item…, in plan coordinates and sides of
  the plan. Which way a wall runs, where its left is and how a thing stands against it is worked out here. Each operation is checked and carried out on its own
  on a derived document (`store.derive`); one call is one step to undo (`store.adopt`). A new kind of thing in the house needs an operation, a line in `describe.ts`,
  and nothing in the prompt: that is written from the operations, the catalogue and the materials (`knowledge.ts`).
- **The assistant's instructions hold an index of the catalogue, not the catalogue** (`knowledge.ts` `catalogueIndex`, `materialIndex`): every built-in type by its group of
  `catalog/groups.ts` with its size, where it hangs and the names of its parameters, and every material by its use. Slots, the values of parameters, ready-made sizes and what a
  material can be set to come from the tool `details` (types, materials or a whole group, several at once); `find_items` is `catalog/search.ts` with its conditions, over what can
  be placed in the open house, so the person's own models are found too. Because every id stands in the index, the model knows what exists without asking; a wrong slot, parameter,
  type, material or group is answered with the right ones. The index is made of the built-in catalogue only and says the same every time. What would be said every time is said once: a field that reads
  the same in several operations stands before them and is only named in them (`sharedText`; `mcp/guide.ts` hands out the part a few operations need), an entry with the params of the one before it has `[=]`,
  and a name the id, group and area already say is left out. A conversation keeps the instructions and
  tools it was begun with (`anthropic.ts` `Head`), so an older one goes on as it was and its cache stays.
- **Another house is only ever read** (`assistant/others.ts`, behind the interface `Library`, which `io/library.ts` fills from `Sync.survey` and `Sync.peek`): these two ask the
  database and the server and write nothing down, not even in the list of houses; `have`, `open` and `sync` are not for this. Its short names carry the house in front (`H1:w3`) and
  are refused by every operation but `copy_from`, which goes through the clipboard's commands (`model/commands/between.ts`). Of names, ids and texts in houses nothing reaches the
  model but through `said` and `id` in `describe.ts`: somebody else may have written them. In 3D there is one house at a time, so of another one there is only the plan.
- **The answer to an operation is what the assistant steers by.** With a wrong field in `item` or `set_…` the rest is done and the answer says LEFT OUT and why; a NOTE is for
  what one would see at once and must not be a false alarm. Imported models are described by what can be seen of each surface (`catalog/surfaces.ts`), under a short name.
- **The browser's database is where one works, the server has the copy all devices share** (`io/sync.ts`, rules in its head comment; `server/projects.mjs`).
  A save names the revision it was made from. New states are taken over only while the session is `quiet`, with `store.follow`: storey, view, camera and selection stay
  as they are, undo is cleared, the state before stays as a version. The server reads houses with the program's own `readHome`, bundled by `scripts/server-bundle.mjs`. A change of the format therefore goes to
  the server together with the page. What a browser had before it met the server is brought along without counting as worked on, so no device changes its house unasked.
- **A house's name belongs to the person.** Two devices may each have had a "Home"; both stay, and no name is changed for anybody. What tells them apart (the device it
  was begun on, the person, the day) is derived (`io/names.ts`, `Sync.tag`, `Sync.label`) and stands beside the name wherever a house is named. When this device meets a
  second house of the open one's name, a line says so until somebody has looked (`ui/open-house.ts`), and the list asks which one to go on with (`Sync.ask`).
- **A conversation belongs to a house** (`assistant/keep.ts` in the browser, `assistant/share.ts` and `server/chats.mjs` between devices), never to the document or
  a file. Whoever lets the model answer holds it (`hold`), one device at a time. Opening another house stops the answer; it can be gone on with where it belongs.
  Pictures are taken out before it is sent (`assistant/blobs.ts`) and must come back letter for letter.
- **The model is spoken to straight from the browser** (`assistant/anthropic.ts`, behind the interface in `provider.ts`; the SDK is a chunk of its own), with a key that
  lives in localStorage only. If the page finds the optional server beside itself (`io/server.ts`), the key lies there instead, no browser ever gets
  it, and the same requests go through it. Everything must go on working without a server. The conversation is append-only and its instructions never change, or nothing would be cached and the thinking in it would be
  refused; model and thoroughness may change between two messages (`Session.adopt`), which costs one full writing of the cache; what changes (storey on the screen, selection, "the person has changed something") goes with the newest message.
- **What a conversation costs is mostly what is written into the model's cache**, not what is said. So: it is kept for an hour (writing is dearer than for five minutes, but
  people pause for longer than that between two messages); a picture is made as small as its purpose allows before it is sent (`LOOKS`, `planSize` in `assistant/tools.ts`), because
  nothing can be taken out afterwards; of a large house only the storey on the screen is told in full, and later what has become different (`overview`, `news` in
  `assistant/describe.ts`; kept as a number for every line, so it works after a reload). After the hour, or when another model was chosen, a long conversation asks how to go on (`Chat.pause`; the ring beside the field shows its size and offers the same): with a recap, anew, or
  with everything. The recap (`assistant/recap.ts`) is put together from the visible words, without asking the model. What the person sees stays whole; `begins` at a message
  says that the model knows nothing of what stands above but the recap. `SH_COST=1 npx vitest run test/assistant-cost.test.ts --reporter=verbose` plays a made-up conversation and shows what each measure saves.
- **Notes stay with the house, not with the conversation** (`HomeDoc.notes`, `model/notes.ts`): a few short sentences the person and the assistant (operation `note`) write, so that a new conversation
  knows what the walls do not show. They are part of the document (undo, all devices, project file), are told to the model as data, and no export of the geometry has them.
- **Limits are looked at before a request, never within one**: an amount for one answer (`Chat`, end `spent`, one click goes on) and one for a month. The month is counted where the key lies: by the server for
  everybody (`server/spent.mjs`, from the tokens in the answers passing through), or by this browser (`assistant/settings.ts`). Both price lists must be the same; a test compares them.
- **The conversation outlives the page** (`assistant/keep.ts`): history, photos and the unsent draft lie in an IndexedDB of their own until "new conversation"
  (which can be taken back until something new is said),
  because a phone throws pages away as soon as the camera or another app needs the memory. The history is replayed exactly as it was; the key is never in it.
  An answer that broke off can be resumed.
  What the page holds is what counts, the database only follows: a phone ends the connection to it in the background (`io/connection.ts` opens it again, also for the
  houses). What cannot be written stays in memory, goes to the server from there and is tried again; one bad photo holds nothing else up; the panel says so while something is kept nowhere.
- **No words are dropped because others take their place.** Every state of a conversation names those it was made from (`stamp`, `trail`). An older state on the server gives way
  to the one here; where both sides really went on, the server's counts and the one here is set aside for a month and can be had back.
- **A phone gets the assistant first** (`ui/app-shell.ts`, `ui/phone.ts`; the `PHONE` media query): chat, 3D and plan are three tabs of the same application,
  not a second one. The height follows the visual viewport, because Safari lays its keyboard over the page.
  Everything on it is 40 px or more (`ui/base.ts`, checked by `e2e/phone.e2e.ts`), and where a finger points the hints say so in a finger's words (`ui/touch-hints.ts`):
  tools go on writing them for mouse and keys.
- **A menu on right click has nothing of its own** (`ui/menus.ts`): its entries are names of commands from `ui/commands.ts`, which is what the palette lists and the rail
  shows; `test/menus.test.ts` fails when one is not there. A new function is an `Action` first, then a line in `MENUS`. The views only say that a menu was asked for and where
  (`sh-menu`, when the right button was let go without a drag); the shell opens it, and only over a tool that has `menu()`: whoever draws gets none. Lists use `rowMenu`.
- **What a phone has room for** (`app/weak.ts` `WEAK`; a page that needs too much memory is thrown away without a word). The 3D view stays behind the chat with its context, but ten seconds after nobody has looked
  at it, it gives back what only its next picture needs (`#doze`: what is drawn into, shadows, reflections). Painted patterns lie on the graphics card only (`Sparing` in `view3d/materials.ts`), go when nothing wears them and are painted again
  when they are wanted or the card has forgotten them (`reload`); on every machine colours of one material share their relief. The small renderer of the catalogue's pictures closes when it has nothing to do.
  A request to the model is put together from bytes made once per message (`bodyOf` in `assistant/anthropic.ts`): as one text a conversation with photos would be there three times for a moment, at each step.
- **An answer knows why it broke off** (`Answer.breaks`): `anew` is a page that was loaded anew without anybody having left it (its last sign, whether it was on the screen, and how much it held, in numbers only), `left` one that somebody
  left or reloaded, everything else what the way to the model said. That a phone was short of memory is likely with `anew`, but nobody tells the page, so the program does not say so either.
- **A page that dies must not die again of the same** (`ui/light-start.ts` `LIGHT`): when the page before ended within two minutes of its start and without `pagehide`, a phone begins without the 3D view and with `Chat.quiet`, until somebody
  taps 3D or asks for something. The list of the conversation holds small pictures, and only near the screen (`ui/near-pictures.ts`).
- **It looks at its own work** (`HouseView.photograph`): the camera is lent out for one synchronous task, by day and with the whole house shown, and is back
  before the browser paints. Photos of the person are drawn anew before they are sent (size, no metadata); the originals stay here for `zoom_photo`.
- **Plants of the garden grow from species** (`catalog/plants/`: `species.ts` the rows, `form.ts` the forms, `forms/` how they grow, `atlas.ts` the sheet of leaves painted by our code). `Part.mesh` is the plain form for the pointer and for files;
  `Part.plant` tells the view which form it is, and `view3d/plants.ts` draws all of them in one batch for the leaves and one for each bark, in three details by their size in the picture. Choosing a detail sets a number and builds nothing. Hedges and beds are worked out by `geom/planting.ts` (where each
  plant stands, and how many there are) and come as one part with a `grove`: many plants of one species, which the view draws like single ones.
  The older garden (`Settings.plantAge`) is made by `build/ages.ts` from the finished parts, for the view alone. `dev/garden-house.ts` is a garden to count and measure with.
