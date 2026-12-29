## What we should build

Prioritised. P1 = first prototype, P2 = soon after, P3 = later. Unless a source is given, numbers are **our proposal** [assumed]
to be tuned in use. Snap distances are given in screen pixels, because a fixed distance in metres feels
different at every zoom level. Where Pascal's metre value is a useful reference it is quoted from section 1.

### Drawing the house

1. **P1 – Chain walls by clicking.** `W`, click, click, click. Each click ends one wall and starts the next.
   Clicking the first point closes the room; double-click, `Enter` or `Esc` ends the chain. A second `Esc` leaves the tool.
   A room (floor, ceiling, area label) appears as soon as a loop closes, without a separate step.
2. **P1 – Type the length while drawing.** With a wall on the cursor, type `4.2` or `4,2` and press `Enter`: the wall gets that
   length in the current direction. `Tab` switches between length and angle. The field sits next to the cursor and shows the live
   value before anything is typed. Accept comma and point, `m`, `cm`, `mm`. A bare number is metres; show the unit in the field.
3. **P1 – One snapping order, always visible.** Wall corner 14 px > wall body 10 px > guide line through another corner 8 px >
   angle step 15° > grid 5 cm. Show *what* was caught: a dot plus a word ("corner", "middle", "square to wall").
   Hold `Alt` for no snapping. `Shift` holds the current direction.
4. **P1 – Rectangle room.** `R` with nothing selected and no item on the cursor: two clicks give four walls. Both dimensions can be
   typed (`4.5 Tab 3.8 Enter`). Fastest first success for a new user. Neighbouring rooms share the wall instead of doubling it.
5. **P1 – Measure inside, build outside.** Default labels show the clear inside dimension, because that is what a tape measure gives at home.
   When a wall is drawn, the user picks which face the cursor follows: inside, middle, outside (`X` cycles; default inside
   for the rectangle tool). This removes a documented Sweet Home 3D annoyance (section 3).
6. **P1 – Click a dimension to change it.** Select a wall: distances to neighbours and its length appear as clickable numbers.
   Typing a new value moves the wall *you selected*, never the neighbour; connected walls stretch. Same for doors, windows and furniture.
7. **P1 – Doors and windows ride on the wall.** The item follows the cursor along the nearest wall (catch 30 px), with live distances to both
   ends. Snap to the wall middle and to openings on the floor below. `F` flips the hinge side, `Shift+F` the opening side.
8. **P2 – Trace a plan.** Drop an image or PDF, click two points, type their real distance. Image at 40 % opacity, locked, per storey.

### Storeys

9. **P1 – Storey bar at the edge.** One chip per storey (KG, EG, OG, DG), active one highlighted. `Page Up` / `Page Down` switches.
   The storey below is shown as a faint outline and is snappable.
10. **P1 – "Add storey" copies the outside walls** of the storey below, not the inside ones. Ask only one thing: height
    (default 2.80 m floor to floor). Storeys own the height; walls follow it unless changed by hand.
11. **P1 – Three storey views:** *Stacked* (all below the active one visible, above hidden), *Exploded* (gap 3 m, 250 ms animation), *Solo*.
    Editing works in all three. The roof counts as its own layer with an eye button, so it never blocks the attic.
12. **P1 – Same tools in 2D and 3D.** `Tab` or `2`/`3` switches the camera, keeps selection, tool and centre of view.
    No split into "edit in 2D, look at it in 3D". Side-by-side is an option for wide screens (P2).
13. **P1 – Walls get out of the way.** Walls facing the camera are cut to 20 cm or made transparent while editing indoors: *full / cutaway / low*.

### Roof: the reason this project exists

14. **P1 – One click gives a roof.** `O`, hover the top storey: a live preview of the roof over the outside walls appears.
    Click to accept. Default: Satteldach, 38°, eaves overhang 50 cm, verge overhang 30 cm, Kniestock 75 cm.
    Seven pictures switch the form: Sattel, Walm, Krüppelwalm, Zelt, Pult, Mansard, Flach. Nothing is lost when switching.
15. **P1 – The roof is a footprint with settings per edge.** Every edge is *sloped (Traufe)*, *gable (Giebel)* or *half-hip
    (Krüppelwalm)* and has pitch and overhang. Click an edge in 2D or 3D to change it. All forms above are only presets of this.
    Satteldach = 2 sloped + 2 gable; Walmdach = 4 sloped; Pultdach = 1 sloped + 3 gable.
    Never convert to a "custom roof" that cannot go back.
16. **P1 – Rooms below follow by themselves.** Wall tops are cut at the roof underside, gable walls grow up to it, the room ceiling is the
    lower of flat ceiling and roof underside. No "attach" command, no second model. An optional flat ceiling (Kehlbalkenlage,
    default 2.40 m) gives the usual shape: slope, flat part, slope. This must update live while dragging.
17. **P1 – Handles directly on the roof.** Ridge handle up/down = pitch (1° steps, `Alt` = free); eaves handle in/out = overhang (5 cm steps);
    handle at the wall top = Kniestock (5 cm steps). Values shown at the handle and typable. By default both sides move together;
    `Shift` moves only the grabbed side.
18. **P1 – 1 m and 2 m lines.** In rooms under a slope draw both height lines on the floor and show floor area and living area:
    `18.4 m² · 14.1 m² WoFlV`. Distance of a line from the inner face of the Kniestock = `(h − Kniestock) / tan(pitch)`.
    38° and 0.75 m → 1 m line at 0.32 m, 2 m line at 1.60 m.
19. **P1 – L, T and U shapes and Vorhaus.** The footprint takes any simple polygon; valleys come from the geometry.
    A Vorhaus/Anbau has its own footprint and roof; where two roofs meet, the lower one is trimmed at the higher one.
20. **P2 – Dormers are placed like windows.** Pick Schlepp-, Giebel-, Flachdach- or Spitzgaube, move over a slope, see the preview
    (including the hole in the slope), click. Then arrow keys nudge by 5 cm. Snap to the middle of the slope, to windows below and to equal
    spacing. If it does not fit, still show it in red **with the reason and a fix**: "Pitch 15° is too flat for a Schleppgaube. Use Flachdachgaube".
    Drag the front of a dormer to the house wall and it becomes a Zwerchhaus.
21. **P2 – Roof windows** use the window tool: hover a slope instead of a wall. Lining runs through the roof thickness.

### Stairs

22. **P1 – Two clicks, correct at once.** Click the start and the direction. Number of steps comes from the storey height, the opening in the
    floor above is cut and follows the stair. Example: 2.80 m → 16 risers of 17.5 cm, tread 28 cm, 2R+G = 63 cm, run 4.20 m.
23. **P1 – Shape as pictures:** straight, quarter turn with winders, half turn with winders, L and U with landing, spiral. Dragging the end around a
    corner proposes the turn. `F` mirrors left/right.
24. **P1 – Traffic light instead of blocking.** Show riser, tread and 2R+G. Green 59–65 cm; amber outside, with a one-click fix ("15 → 16 steps").
    Warn below 80 cm width and 2.00 m headroom, headroom also under roof slopes. Existing old houses must stay modellable.

### Furniture, finishes, garden

25. **P1 – Furniture knows its back.** Dragged within 25 cm of a wall, a sofa, bed, TV or kitchen unit turns its back to the wall and touches it.
    Gap 0, or 5 cm steps when pulled off. `R` turns by 45°, `Shift+R` back, `Alt` while turning = free. Snap to centre of wall and window,
    to edges of neighbours (kitchen units close up without gaps) and show free distances. Items put on a table stay on it.
26. **P1 – Place several.** Hold `Shift` while placing to keep the same item on the cursor. `Ctrl+D` duplicates, `Alt`+drag copies.
    Repeat the same offset with `Ctrl+D` again.
27. **P1 – Paint by pointing.** `P`, choose a finish, hover: preview on the real surface. Click = this wall face / floor / ceiling / slope.
    `Shift`+click = whole room. `I` = pick a finish up from anywhere. Drag swatches onto surfaces also works. For floors a small panel:
    plank width, length, direction, pattern (plank, herringbone, tile size, joint colour). Finishes use real sizes in metres.
28. **P1 – Garden uses the same tools.** Lawn, bed, gravel, paving are floor polygons outside; trees and plants are furniture.
29. **P1 – Undo everything, lose nothing.** One gesture is one undo step; autosave in the browser; a visible "saved" state; file export.
30. **P2 – Help inside the work.** Bottom line shows only the keys that work *now* ("Click: next corner · 4.2 Enter: length · Alt: no snapping").
    `Ctrl+K` opens a command search in German and English, including words such as "Kniestock".

**Build order advice.** Items 1–3, 6, 10–12 and 14–18 carry the product. 14–18 are what the tools we looked at solve least well for a home user.
Garden, stairs and furniture are expected basics.

---

## How to read this document

- **[read]**: the page or source file was opened. Web pages were read through a tool that summarises them; wording may be paraphrased.
- **[snippet]**: only seen in search results. **[assumed]**: own knowledge or judgement, not checked.
- Date: 2026-12-29. Pascal source at commit `f9b91c4`. Nothing was installed or run; no tool was tried by hand.

## 1. Open-source web editors

### Pascal Editor

| Topic | Finding |
|---|---|
| Licence | MIT for code [read] ([LICENSE](https://github.com/pascalorg/editor/blob/main/LICENSE)). **Bundled models, textures, icons and audio are not MIT** unless stated; do not reuse them [read] ([ASSETS.md](https://github.com/pascalorg/editor/blob/main/ASSETS.md)) |
| Stack | Turborepo; React 19, Next.js, React Three Fiber, three 0.187, WebGPU, Zustand [read] ([README](https://github.com/pascalorg/editor), package.json) |
| Packages | `core` (schemas, state, no three.js at runtime), `viewer`, `editor`, `nodes` (all element kinds), plus CLI, MCP, IFC converter [read] ([architecture.md](https://github.com/pascalorg/editor/blob/main/docs/architecture.md), DECISIONS.md) |
| Data model | Flat dictionary of nodes with `parentId`/`children`: Site > Building > Level > Wall, Slab, Ceiling, Roof, Zone... Persisted to IndexedDB, 50 undo steps [read] (architecture.md) |
| Focus | AEC work, AI agents, scans, IFC, building services [read] (README). No match for Home Assistant, smart home or sh3d in a text search of `packages`, `apps`, `docs`, `wiki` [read] |

**Ideas worth taking (ideas, not code)**

- Snapping is a visible mode; tapping `Shift` cycles it; holding `Alt` bypasses snapping. They reject hidden held keys as undiscoverable [read] (DECISIONS.md E-004).
- All interaction distances sit in one commented table used by 2D and 3D [read] (`packages/core/src/tuning.ts`). We should have the same file from day one.
- Reference values from that table [read]: corner 0.70 m, joining a wall 0.35 m (0.05 m with snapping off), wall middle 0.50 m,
  alignment guides 0.08 m, roof edge over a wall 0.25 m, grid steps 0.5/0.25/0.1/0.05 m, line angle step 15°, "still square" 7°, turn key 45°,
  drag starts at 4 px, a click may slip 5 px, stair top reaches a floor edge from 0.75 m and lets go at 1.25 m (a hold distance larger than the catch
  distance stops flicker).
- A snapped wall end keeps the drawn direction and slides along it to the other wall, so a square wall stays square. Aimed into a corner, it takes the
  corner and leaves no stub [read] (`wall-snap-geometry.ts`).
- Keys: `B` wall, `V` select, `F` item catalogue, `P` paint, `X` delete, `M` measure, `Z` zone, `R`/`T` turn, `Ctrl+Up/Down` storey,
  `Ctrl+K` command palette, `Tab` cycles through objects under the pointer [read] (`use-keyboard.ts`, `tuning.ts`).
- Level modes `stacked`, `exploded` (5 m gap), `solo`, `manual`. In solo mode storeys above stay as shadow casters [read] (`storey.ts`, `level-utils.test.ts`).
- Wall modes `up`, `cutaway`, `down`, `translucent` [read] (`use-viewer.ts`).
- Storeys store floor-to-floor height; walls and ceilings without own height follow it. "Absent" means "follows" [read] (`wiki/architecture/vertical-model.md`).
- The roof lives on its own level above the top storey, so exploded and solo views lift it off the plan [read] (vertical-model.md).
- Live drags do not write to the store per frame; one gesture is one undo step [read] (E-007). Textures use 1 unit = 1 m [read] (E-009).

**Roofs.** A roof is a group of rectangular segments. Each has width, depth, pitch (max. 85°) and one of `hip, gable, shed, gambrel, dutch, mansard, flat,
conical, barrel` [read] (`roof-types.ts`, `roof-segment.ts`). Trims cut segments against each other. Walls can bind their top to a roof and get a
piecewise-linear top profile [read] (`schema/nodes/wall.ts`). Dormers have a box plus their own roof type [read] (`dormer.ts`). Stairs are chained flights and landings,
with winders and a separate spiral type; winder division can be equal-going or equal-angle [read] (`stair-segment.ts`, `stair.ts`).

**What it lacks for us**

- A roof edge is not an object: with segments, an L-shaped house needs several matched parts. Our footprint-with-edges model is simpler for the user [assumed; the segment model itself is read].
- The ceiling node is a polygon with **one height**; we found no sloped ceiling field [read] (`schema/nodes/ceiling.ts`). How it looks inside an attic was not tested.
- No Krüppelwalm under that name; `dutch` is the nearest, but is a different form [read for the list, assumed for the comparison].
- Very wide scope (ducts, IFC, robots, agents), inch-based presets and US building-code references [read]. Too much for a home user [assumed].
- React-based, so its packages do not fit a Lit app without carrying React along [assumed].

### Others

| Project | Licence, activity [read: GitHub API] | Notes |
|---|---|---|
| [openPlan3D](https://github.com/laanlabs/openPlan3D) | MIT, active (Dec 2026) | SvelteKit + three.js. 2D first, `Tab` toggles 3D, editing in 3D, walkthrough, stairs straight/L/U/spiral, layers, version history, RoomPlan import. Rooms whose wall tops lie in one plane get a sloped ceiling. A file's simple roof is shown, but **drawing and editing roofs is listed as not done**. Riser hint outside 14–21 cm offers the count nearest to 18 cm [read] ([FEATURES.md](https://github.com/laanlabs/openPlan3D/blob/HEAD/FEATURES.md)) |
| [house-planner](https://github.com/egmalt/house-planner) | MIT, active (Oct 2026) | React + PHP. 2D in mm, 100 mm grid, satellite map underlay, low-wall modes (1 m and floor level), RAL colours [read] (README). Roof support not checked |
| [Arcada](https://github.com/mehanix/arcada) | Apache-2.0, pushed Oct 2026 | React + pixi.js floor plan tool. Only the description was read |
| [blueprint3d-modern](https://github.com/charmlinn/blueprint3d-modern) | MIT, May 2026 | TypeScript rewrite of blueprint3d; interior only [assumed] |
| [react-planner](https://github.com/cvdlab/react-planner) | MIT, last push Apr 2024 | 2D drawing, 3D viewing. Dormant |
| [blueprint3d](https://github.com/furnishup/blueprint3d) | MIT, last push Jan 2021 | The ancestor; abandoned |

**Gap:** we found no open web editor that combines a roof with per-edge settings, automatic sloped rooms below, German roof forms and a smart-home export.
The search was limited (one web search plus known projects).

## 2. Commercial tools: what to copy

### Walls and measuring

| Tool | Worth copying |
|---|---|
| SketchUp | Click, move, type value, `Enter`. Named, coloured hints for endpoint, midpoint, on edge, parallel, perpendicular. Arrow keys lock an axis, `Down` locks parallel/perpendicular, `Shift` locks the current direction [read] ([basics](https://help.sketchup.com/en/sketchup/introducing-drawing-basics-and-concepts)) |
| Revit | *Chain* option for continuous walls; clickable temporary dimensions [snippet] ([walls](https://www.autodesk.com/learn/ondemand/tutorial/creating-and-revising-walls), [dimensions](https://help.autodesk.com/cloudhelp/2023/ENU/Revit-DocumentPresent/files/GUID-74FFB00B-FB29-44B7-8FEA-613DBE010AD4.htm)). Spacebar flips walls and turns furniture by 90° [read] ([Spacebar](https://help.autodesk.com/cloudhelp/2015/ENU/Revit-Model/files/GUID-564F9709-24F3-4E76-842A-1A3CAA3B50E9.htm)) |
| Floorplanner | Draw by wall or by room; closed walls become a room; a held key turns snapping off [snippet] ([manual, PDF](https://cdn.floorplanner.com/static/brochures/Floorplanner+editor+manual+version+050718.pdf)) |
| Coohom | Settings for orthogonal mode, angle lock and wall joining [snippet] ([help](https://www.coohom.com/helpcenter/coohom-cloud-design-5-0-wall-drawing-function-summary-quickly-draw-floor-plan)) |
| magicplan | Stand in the room, mark corners by camera, add doors and windows afterwards; laser meter by Bluetooth. Reviews disagree on accuracy [snippet] ([site](https://magicplan.app/mobile-sketching-solution), [App Store](https://apps.apple.com/gb/app/magicplan/id427424432)). Lesson: scan import can be a start, typed lengths must correct it |
| Sims 4 | `B` wall tool; `Shift` swaps wall and room tool; `Ctrl` deletes walls [read] ([hotkeys](https://simscommunity.info/2022/01/24/the-sims-4-build-buy-hotkey-guide/)) |

### Roofs

| Tool | Behaviour | Take / avoid |
|---|---|---|
| Chief Architect | *Auto Rebuild Roofs* rebuilds after every change. Default is a hip over each outside wall; a wall can be set to *Full Gable*; *Change to Gable Wall(s)* does it in one click; pitch can differ per wall [read] ([KB-00758](https://www.chiefarchitect.com/support/article/KB-00758/generating-automatic-hip-and-gable-roofs.html)). Half-hip = full gable + *upper pitch* starting at a height or an inset [snippet] ([KB-00736](https://chiefarchitect.com/support/article/KB-00736/generating-a-half-hip-roof-automatically.html)) | **Take** the per-edge model and always-on rebuild. **Avoid** hiding it in a wall dialog |
| Home Designer (same maker) | Automatic dormers need a hand-made knee wall parallel to the ridge; the flow has about seven steps [read] ([KB-00442](https://www.homedesignersoftware.com/support/article/KB-00442/creating-an-automatic-dormer.html)) | **Avoid** preconditions. Make what is missing, or say why not |
| Revit | Footprint loop from picked walls, overhang set before, *Defines slope* per line with a symbol at each sloped line [read] ([help](https://help.autodesk.com/cloudhelp/2020/ENU/Revit-Model/files/GUID-4EE804D4-CF0B-46C9-AE61-339B78E4EA8D.htm)). Walls need *Attach Top/Base* afterwards [snippet] ([tutorial](https://www.autodesk.com/learn/ondemand/tutorial/create-a-shed-roof)) | **Take** slope symbols on edges. **Avoid** separate attach and "finish sketch" mode |
| Cedreo | Choose type, automatic detection, confirm with an icon in the middle of the roof; the roof trims the walls, no need to lower them [read] ([help](https://help.cedreo.com/en/how-to-create-a-roof-automatically)). Dormers (gable, hip, shed): click on the slope, nudge with arrow keys; wall dormers sit flush with the facade [read] ([help](https://help.cedreo.com/en/how-to-insert-dormers-and-wall-dormers)). Knee walls are drawn by hand [snippet] | **Take** nearly all of it. Closest to our target flow |
| Live Home 3D | Auto roof fills the outer contour and adds an upper storey if needed; the Roof Assistant shows templates with preview. But changing type resets materials and can drop windows and dormers; *Make Roof Editable* cannot be undone back to auto; custom roofs only in Pro [read] ([help](https://www.livehome3d.com/support/help/mac/en/working-with-roofs-adding-and-deleting-roofs)) | **Take** the preview. **Avoid** every one of these losses |
| Plan7Architect | Sloped ceilings come from pitch, wall height and overhang and show in 2D and 3D at once; the article notes that German plans mark 1 m and 2 m [read] ([article](https://plan7architect.com/?p=65276)) | **Take**: proof that our flow is understandable |
| Planner 5D | Go to the top floor, pick a roof object from the catalogue, resize it to fit [read] ([help](https://support.planner5d.com/en/articles/8047181-adding-a-roof-ios)) | **Avoid**: a roof as furniture cannot shape the rooms |
| Sims 4 | Arrows for size and pitch, eaves dragged in/out, `Shift` = one side only, ball handle bends the roof [read] ([guide](https://simscommunity.info/2022/03/04/ultimate-guide-to-building-roofs-in-the-sims-4/)). There is no automatic roof [snippet] ([forum](https://forums.ea.com/discussions/the-sims-4-gameplay-en/is-there-a-way-to-add-a-roof-in-its-entirety/8585642)) | **Take** the handles and `Shift` rule |

### Stairs

- Openings are created automatically even in Sweet Home 3D when a staircase connects levels [snippet] ([blog](https://www.sweethome3d.com/blog/sweet-home-3d-3-4-multiple-levels/)). So this is a minimum.
- Pascal's own research note recommends solving riser, tread and count together, offering alternatives when a stair does not fit, and calculating winders
  on an explicit walking line [read] ([stair-modeling-review.md](https://github.com/pascalorg/editor/blob/main/wiki/research/stair-modeling-review.md)). It credits Revit and Archicad; those pages were not opened by us.
- The Sims 4 lets you drag stairs around corners to make L and U shapes [assumed].

### Furniture, finishes, views

- Sims 4: `Alt` places without grid; `,` and `.` rotate; `Alt`+mouse turns freely; `Shift` keeps placing copies; `Shift` with floor fills the
  room; `E` is the eyedropper; `T` is top view; `[` `]` changes brush size [read] ([hotkeys](https://simscommunity.info/2022/01/24/the-sims-4-build-buy-hotkey-guide/)).
  This is the best-known vocabulary among non-CAD users [assumed].
- HomeByMe, Planner 5D, Coohom, Floorplanner: furniture snaps to walls and shows distances to surroundings [assumed].
- Most consumer tools draw in 2D and use 3D for viewing and furnishing [assumed]. Pascal and openPlan3D edit in both [read].

## 3. Pain points

### Sweet Home 3D

| # | Pain point | Evidence |
|---|---|---|
| 1 | **Sloped ceilings only on the top level**; unreliable for complicated shapes | [snippet] [forum](https://www.sweethome3d.com/support/forum/viewtopic.php?p=4250) |
| 2 | **No tilted walls or windows; no window in a sloped ceiling.** The official workaround: build it in a second file, export OBJ, import as furniture; after that it cannot be edited | [read] [blog](https://www.sweethome3d.com/blog/how-to-design-a-sloping-ceiling-with-window/) |
| 3 | **Walls and roof do not meet.** A user could not make gable walls meet the roof. A moderator explains that wall tops *can* slope through different start and end heights, but on an extra level | [read] [thread, Oct 2025](https://www.sweethome3d.com/support/forum/printthread_thread,14156_printall,yes) |
| 4 | **Proper roofs need a plugin.** Moderators point to the Roof Generator; the user did not manage roof windows with it | [read] same thread |
| 5 | **Centre-line walls**: inner and outer dimensions become "trial-and-error" | [read] same thread |
| 6 | **Three sources of height** (level, wall, room ceiling), adjusted separately; users get lost with levels | [read] same thread |
| 7 | **Stairs are ready-made models**, a "featureless brown rectangle" in the plan; you must "hope you can download exactly the staircase you need" | [read] [thread, Dec 2021](https://www.sweethome3d.com/support/forum/printthread_thread,11471_printall,yes) |
| 8 | **Aligning furniture**: a kitchen should not require "to manually enter in locations and do math" | [read] same thread |
| 9 | **Walkthrough cannot climb stairs** | [read] [thread, Jan 2021](https://www.sweethome3d.com/support/forum/printthread_thread,10824_printall,yes) |
| 10 | **Old look**; property dialogs instead of direct editing. One forum user asks for a modern overhaul | [snippet] forum; dialogs [assumed] |

These are a few individual forum posts, not a survey. The author of rows 7 and 8 also likes the program and found the learning curve acceptable [read, thread Dec 2021].

### Other tools

- Planner 5D: "I cannot create a room with irregular ceiling height, with different wall heights"; wish for more ceiling and roof options
  [snippet] ([Capterra](https://www.capterra.com/p/164022/Planner-5D/reviews/)). Catalogue limits and paid features [snippet].
- HomeByMe: limited free features [snippet] ([Capterra](https://www.capterra.com/p/163482/Homebyme/reviews/), only 14 reviews).
- Coohom: we found no roof or attic complaints; that does not prove there are none.
- Sims 4: no automatic roof, no preset L or U roofs [snippet] (EA forum).
- Live Home 3D: one-way conversion and loss of materials, as documented by the maker [read] (section 2).
- Revit and Chief Architect are too complex and expensive for one house [assumed].

**Pattern:** roofs, heights and stairs are where simple tools stop and professional tools become hard. That is the space to fill.

## 4. German roofs, stairs and living area

### Roof forms

Pitch ranges [read] ([wohnglueck.de](https://wohnglueck.de/artikel/dachneigung-berechnen-81104)); other sources differ, so use them for hints, never as limits.
Edge column and defaults are our model [assumed].

| Form | English | Pitch range | Edges in our model | Default |
|---|---|---|---|---|
| Satteldach | gable | 35–45° | 2 sloped, 2 gable | 38° |
| Walmdach | hip | 18–35° | 4 sloped | 30° |
| Krüppelwalmdach | half-hip | 35–50° | 2 sloped, 2 half-hip | 42°, hip on the upper third |
| Zeltdach | pyramid | 18–60° | all sloped, meet in one point (square plan) | 25° |
| Pultdach | shed | 10–60° | 1 sloped, 3 gable | 12° |
| Mansarddach | mansard/gambrel | 15–40° (one figure only) | sloped with two pitches: steep below, flat above | 70° / 30° |
| Flachdach | flat | up to 10° | none, or parapet | 2° |

On a long rectangle four equal slopes give a Walmdach with a ridge; on a square they give a Zeltdach [assumed, plain geometry]. The form names are listed at
[baunetzwissen](https://www.baunetzwissen.de/geneigtes-dach/fachwissen/einfuehrung/dachformen-158351) [read].

### Words for the interface

| German | English | Meaning |
|---|---|---|
| First | ridge | top line where two slopes meet [assumed] |
| Traufe | eaves | lower, sloped edge; gutter side [assumed] |
| Ortgang | verge | roof edge along the gable [assumed] |
| Grat / Kehle | hip / valley | outer / inner line where slopes meet at a corner [assumed] |
| Dachüberstand | overhang | separate values for Traufe and Ortgang [assumed] |
| Kniestock, Drempel | knee wall | wall between attic floor and roof. Everyday use mixes the two. Usually 40–80 cm in new builds with a living attic; the same source calls 1 m ideal for a Drempel and 20 cm common [read] ([sanier.de](https://www.sanier.de/dach/dach-ratgeber/kniestock-und-drempel-richtig-planen)). Forum users mention 75 cm at 45° and about 120 cm [snippet] |
| Kehlbalkenlage | collar beams | flat ceiling part in the attic [assumed] |
| Abseite | eaves storage | space behind an inner knee wall [assumed] |

Overhang: no reliable standard found. One example uses 50 cm; 150 cm was called unusual [snippet]. Default 50/30 cm is [assumed].
**Measure the Kniestock from the finished attic floor to the underside of the roof at the inside of the outer wall** [assumed]; sources define the upper point differently [read].

### Dormers

| Form | Look | Note |
|---|---|---|
| Schleppgaube | shed | one slope, flatter than the main roof; suits steep roofs [read] ([hausjournal](https://www.hausjournal.net/dachgauben-arten)) |
| Giebel-/Satteldachgaube | gable | own ridge at a right angle to the house [read]; from about 30° main pitch [snippet] |
| Flachdachgaube | flat | nearly level, most usable space [read]; own pitch often 3–5° [snippet] |
| Spitz-/Dreiecksgaube | triangle | little light and usable area [read] |
| Walmdachgaube | hip | extra slope at the front [read]; main roof ideally 30° or more [snippet] |
| Trapez-, Fledermaus-, Rundgaube | – | P3 |
| Zwerchhaus | cross gable | at a right angle to the main roof, front **flush with the house wall**, may span storeys; a Gaube sits on the roof instead [read] ([baunetzwissen](https://www.baunetzwissen.de/glossar/z/zwerchhaus-1153505?thema=geneigtes-dach)) |

Simple geometry rule: a dormer whose roof has pitch `d` on a main slope of pitch `m` closes only if `d < m`. With front height `h` its depth is
`h / (tan m − tan d)` [assumed, own derivation]. For `h` = 1.40 m, `m` = 45°, `d` = 15° this gives 1.91 m.

### Stairs (DIN 18065, dwellings)

The standard itself was not available; these are secondary sources, and they disagree. State building law takes precedence [read] ([sanier.de](https://www.sanier.de/treppen/das-treppenregelwerk-din-18065-im-ueberblick)).

| Value | Figure | Source |
|---|---|---|
| Step rule | 2R + G = 59–65 cm; ideal 17 / 29 cm | [read] [baunetzwissen](https://www.baunetzwissen.de/treppen/fachwissen/planungsgrundlagen/steigungsverhaeltnis-167510) |
| Comfort / safety | G − R = 12 cm / G + R = 46 cm | [read] same page |
| Usual pitch | flats 30–41°, cellar and attic up to 45° | [read] same page |
| Clear width | 80 cm in houses with one or two dwellings | [read] sanier.de |
| Riser | 14–20 cm (sanier.de); 14–19 cm required stairs, 14–21 cm others (hausjournal) | [read] both |
| Tread | 23–37 cm for one or two dwellings (sanier.de); 26–37 cm required stairs (hausjournal) | [read] both |
| Narrow end of winders | at least 5 cm | [read] sanier.de |
| Landing | after about 18 steps | [read] [hausjournal](https://www.hausjournal.net/treppen-vorschriften) |
| Railing | 90 cm up to 12 m fall height | [read] hausjournal |
| Headroom | 2.00 m; one table gives 200–210 cm, without naming the DIN | [snippet]; DIN value [assumed] |

**Solver.** `n = round(storey height / 17.5 cm)`, `R = height / n`, `G = 63 − 2R`, limited to 23–37 cm; run = `(n − 1) × G` when the last riser meets the
upper floor. Too long for the room → propose winders. For winders measure G on the walking line (middle of the flight as a first approximation) [assumed].

### Living area (WoFlV)

- Clear height 2 m or more: 100 %. From 1 m to under 2 m: 50 % [read] ([§ 4](https://www.gesetze-im-internet.de/woflv/__4.html)).
- Under 1 m: 0 %. The text names no share for it, so it does not count [read for the text, conclusion ours].
- Balconies, loggias, roof gardens, terraces: usually 25 %, at most 50 %. Unheated enclosed winter gardens: 50 % [read] ([full text](https://www.gesetze-im-internet.de/woflv/BJNR234610003.html)).
- Not counted: cellars, attics not finished as rooms, boiler rooms, garages; stairs with more than three steps and their landings; columns and chimneys above
  1.50 m height with more than 0.1 m² [read] same source.
- Measured between finished surfaces [read]. Label our number "approx. living area", not a certificate [assumed].

## 5. Not verified

- Not opened: DIN 18065 text; Capterra, EA forum, RoomSketcher and TÜV pages (HTTP 403); the Floorplanner manual (no PDF reader here); Coohom wall help (redirect).
- HomeByMe: nothing useful found about its drawing or roof workflow. Floorplanner roofs: nothing found.
- Shortcuts proposed above were not checked against browser or screen-reader conflicts. Known risks [assumed]: `Tab` also moves keyboard focus, `Ctrl+D` is
  "bookmark" in browsers, `Alt` alone can focus the menu bar on Windows and Linux. Each needs `preventDefault` and a second way to reach the function.
- No tool was operated by hand. Speed and feel claims are judgement.
- Pascal changes daily; statements hold for commit `f9b91c4`.
