# Building like in a game, with exact measures

Goal: a child can build a house in a minute, and the same house can be made correct to the centimetre afterwards.
Main reference: **Tiny Glade** (Pounce Light), which the maintainer had in mind. Others only briefly. Companion of [ux-research.md](ux-research.md).

**[read]** = page or developer post opened; **[snippet]** = search result only; **[assumed]** = own judgement or proposal. Sections B–F are our design,
so everything there is [assumed] unless marked. No game was played for this. Date: 2026-12-29. Links T1–T15 are at the end.

## A. What makes Tiny Glade feel good

| # | Observation | Evidence | What it means for us |
|---|---|---|---|
| 1 | **Whole shapes, not only walls.** It began with freehand walls. Players wanted bigger houses; wall by wall was "pretty cumbersome", so rectangle and circle shapes came, after five discarded prototypes | [read] T1 | The house body is the first tool, single walls come second |
| 2 | **Gridless, but with helpers.** Alignment and snapping helpers for walls and shapes; drawing should still feel like doodling | [read] T1 | No visible grid by default; snap to things, then to round numbers |
| 3 | **Things react to each other.** A path through a wall makes an arch, up a hill it becomes stairs; windows fuse and adapt; "joyful chemistry" | [read] T2, T3 | Reactions are our core too, but only ones that are true in a real house |
| 4 | **Changes stay soft.** Hills stay editable and buildings on them adapt at once; a changed roof makes windows adapt again; supports re-adapt when a part moves | [read] T3, T4, T5 | Nothing is baked. Every derived thing is recalculated during the drag |
| 5 | **Roofs were the turning point.** "Initially we didn't think roofs would be that big of a deal", then players built cottages instead of ruins. First version: click the top of a tower, a roof pops up, then change its profile | [read] T6 | Never show a house without a roof at the start |
| 6 | **Handles on the object.** Select a roof or wall and pull arrows; roof height down to zero gives a flat roof | [read] ([beginner guide](https://www.gfinityesports.com/article/tiny-glade-beginners-tips)); flat roof [snippet] | Handles, not a side panel, are the main way to edit |
| 7 | **Handles get out of the way.** Big handles hid small objects; now those not needed fade out | [read] T8 | Show 1–3 handles near the pointer, fade the rest |
| 8 | **No wrong answers.** The store page promises no failure states | [read] T9 | No red error dialogs, no "invalid geometry" |
| 9 | **Sound gives weight.** Recorded bricks, doors and wood, mixed with odd sources (notebook pages for roof tiles, fingers on a table). It lets you "intuitively understand the texture and weight" | [read] T10 | A few short sounds, quiet, can be switched off |
| 10 | **Touchable look.** A wood texture alone was rejected; each plank is its own piece | [read] T11 | Bevels, contact shadows and real plank widths matter more than effects |
| 11 | **Hidden tricks were a mistake at times.** Fences made by crossing walls with paths were hard to use in playtests and got their own tool. Doors had no tool; guides call that "harder than you think", and a second way was added one day after release: pull a window to the ground | [read] T12, T13, T14 | Every important thing has a visible tool. Magic is an extra way, never the only one |
| 12 | **Help stays visible.** Two years on they added an always-on box with the inputs valid for the current tool, a small toolbar at the cursor (`Space`), and "style clone" for finishes | [read] T8 | Build all three from the start |
| 13 | **Continuous beats three buttons.** Path size changed from three buttons to a slider | [read] demo patch 1.7.17, Sept 2024 | Sliders with a typed value, not S/M/L |
| 14 | **Camera turns around what you point at.** Default pivot is the point under the cursor; zoom goes to the cursor. On the Steam Deck: a good point near the screen centre | [read] T15 | Same defaults; centre pivot for touch |
| 15 | **You cannot lose work.** Autosave after every operation, plus backups about 5, 10, 60 and 120 minutes old | [read] T7 | Same, in IndexedDB |
| 16 | **Iterate on feel.** Some features took five or six versions, stairs were at their fifth; playtests decided | [read] 80.lv, T7a | Plan time for a second and third version of the block tool |

**What people miss in it:** copy and paste, measuring, angle snapping, a level tool, a proper stair tool at the time [read] ([Steam thread](https://steamcommunity.com/app/2198150/discussions/0/4844274022646200397/?ctp=3)).
A developer answered that most such wishes are "advanced builder tools" and that they put doodling first [read] ([thread](https://steamcommunity.com/app/2198150/discussions/0/4330853607900536803)).
PC Gamer found it "too often feels restrictive rather than meditative" [read] ([review](https://www.pcgamer.com/games/city-builder/tiny-glade-review)). **That gap, exact measures on top of play, is exactly our product.**

### The others in one line each

- **Townscaper:** add, remove, colour; the algorithm does the rest. Stålberg: users should feel "in control of the large shapes" [read] ([Game Developer](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making)). Take: big form by the user, details by us.
- **The Sims 4:** hold `Shift` to pull only one roof side, eyedropper, `Shift` to place several [read] (see ux-research.md). Rooms can be moved and stretched as a whole [assumed].
- **inZOI:** walls of different heights did not connect; one comparison took 90 minutes against 40 in The Sims 4 [snippet] ([Mein-MMO](https://mein-mmo.de/en/fans-of-the-sims-are-trying-to-have-fun-at-inzoi-but-are-hitting-a-wall,1246391)). Lesson: joins must always work.
- **SUMMERHOUSE:** no rules, no goals, few parts [snippet] ([80.lv](https://80.lv/articles/a-sim-game-where-there-are-no-rules-just-relaxation-and-creativity/)). Take: a small starting choice looks inviting.
- **House Flipper 2:** a reviewer misses ready-made templates for less gifted builders [snippet]. Take: offer starter houses.
- **Planet Zoo:** piece-by-piece building is described as very hard for beginners [snippet]. Avoid: a roof made of parts.
- **Animal Crossing:** drag furniture, tap to turn [snippet]. Take: tap a selected item = turn 45°.

## B. The house block

**Rule: a block is a gesture, not a new kind of object.** It writes ordinary walls, rooms, a roof and levels (`model/types.ts`). The "body" shown on hover is
derived: the outer loop of connected walls plus every roof whose footprint edges lie on those walls' outer faces (tolerance 5 mm). So walls drawn by hand get the same
handles, and no saved link can go stale.

**One height drives the storeys.** `H` = height of the roof underside at the outer face above the ground floor. Storey step `s` = 2.80 m (2.50 clear + 0.30 slab).

| H | Result |
|---|---|
| 2.50 m | One storey, roof directly on it (bungalow). `Roof.levelId` = EG, `eave` = 2.50 |
| 2.80 + k, k from 0.30 to 1.80 | EG plus attic (DG) with `Roof.eave` = k |
| 5.30 m | Two full storeys (EG, OG) |
| 5.60 + k | EG, OG and attic, and so on |

Between these ranges the handle snaps to the nearer one, so there is never a useless 10 cm storey.
**Default on release: H = 3.55 m** (EG + DG, `eave` 0.75), Satteldach 38°. The first house already has a sloped room.

**Careful:** the model measures `eave` at the *outside* face. People measure the Kniestock *inside*. Inside = `eave + wall thickness × tan(pitch)` on sloped edges:
0.75 m with a 36.5 cm wall at 38° is 1.04 m inside. Show and accept the **inside** value in the interface.

### Steps

1. **Drag on the lawn.** From the first 4 px: a flat outline with both sizes. From 1.5 × 1.5 m the body with roof stands on it and follows the pointer in the same frame.
   Sizes snap to 10 cm (`Alt` = 1 cm). A plain click places 10 × 8 m. The roof ridge runs along the longer side; it swaps only when the other side is 10 % longer (no flicker).
2. **Release: one undo step writes**
   - 2 `Level`s (EG, DG) if missing, elevations 0 and 2.80
   - per level 4 `Wall`s, 36.5 cm, `toRoof` left undefined; their **outer** faces lie on the dragged rectangle
   - per level 1 `Room` with `auto: true` (name from the area, e.g. "Raum 1"), found by the normal room detection
   - 1 `Roof` on DG: `footprint` = the rectangle, `edges` = slope / gable / slope / gable, `overhang` 0.50, `overhangGable` 0.30
   - no door. A ghost door pulses at the lawn side nearest to the camera; one click accepts it, and it disappears after the next action.
3. **Pull a face** (arrow in the middle of a wall face). The wall moves along its normal, neighbours stretch, the same outer walls on all storeys move together, the roof footprint edge moves too.
   Openings and furniture near walls that did not move stay at their place in the world: when a wall's point `a` moves, correct `Opening.pos`. Items within 5 cm of the pulled wall go with it.
   `Shift` = only this storey (gives an overhang or a set-back). Minimum inner size 1.0 m, then the handle resists; it never flips over.
4. **Pull a corner.** Both adjoining faces move, angles stay. For other shapes: drag the small `+` in a face to split it and push out a part (Erker, Vorhaus). New points go into the walls and the roof footprint.
5. **Pull the eaves up or down** = change `H`. When it passes into the next range a storey appears with a soft click: a `Level` is inserted, outer walls are copied, the roof moves up. In the same drag it goes back just as easily.
   Pulled down over a storey that has inner walls or furniture, the handle **stops** and says "OG has 7 things". Delete a full storey only through the storey bar.
6. **Pull the ridge.** Up/down = pitch of both slopes (1° steps, 10–65°; below 5° it becomes a flat roof). Sideways = ridge off centre: eaves keep their height, the two `RoofEdge.pitch` values change.
   Drag a ridge *end* inwards = the gable becomes `halfhip`, then a full hip. That one gesture leads from Satteldach over Krüppelwalm to Walmdach.
   Dragging back returns to the gable. The seven roof pictures stay as the visible way.
7. **Dock a second block.** Drag a rectangle that starts at or crosses a house, or move one to within 30 cm of it: faces align and touch.
   - The shared wall is one wall: that of the older, main house stays. Pieces of the new block inside the main house are not made.
   - Its storeys use the existing `Level`s. Default height for a small block (area below 40 % of the main one): one storey.
   - The roof is a second `Roof`. The higher one wins where they overlap, as the model already says. Preset ridge at a right angle to the touched wall, so an L or T house and a Vorhaus come out right.
   - In line with equal width, eaves and pitch (within 1 cm / 0.5°): join into **one** roof footprint, no seam.
   - A small bubble on the shared wall offers "Wand behalten" (default) or "Raum öffnen", which removes that wall piece.
8. **Move, turn, copy the body.** Drag it on a roof or with the cross handle; everything inside goes with it, stairs and garden excluded only if they are outside. Pulled away from a neighbour, both get complete walls again.
9. **Cut inside.** With the wall tool, drag from wall to wall: one room becomes two. Drag a wall out of the house: it is gone, the rooms join; the larger room gives name and floor.

**Reactions we want from the start:** window pulled to the floor becomes a terrace door (within 15 cm; back above 25 cm; `Alt` prevents it, as in Tiny Glade, where the no-snapping key does it [read] T7) ·
window pushed onto a slope becomes a roof window · window crossing the eaves becomes a dormer (P2) · door moved next to a stair or furniture swings the free way ·
path drawn to a wall offers a door · stair makes its hole · shutters follow the size of the window.

## C. Exact numbers without getting in the way

1. **Look but do not ask.** On hover: only the one size that this handle changes. While dragging: that size, big (16 px), beside the pointer, 12 px away and never under the finger. At rest: nothing on the house.
2. **Just type.** During or up to 3 s after a drag, a digit opens the field with that digit in it. `Enter` = done, `Tab` = next size, `Esc` = back to the dragged value. This fits the existing `Hud` (typing goes to the first field). The view never takes the focus away.
3. **On touch:** tap the number, a large number pad opens, with `−` and `+` (5 cm) keys.
4. **Units people think in:** `4,2`, `4.2`, `420cm`, `4200mm`, `4m20`. Also sums: `3,8+0,365`. Bare numbers of 30 and more in a length field are read as centimetres; the field shows the result before `Enter` ("420 → 4,20 m").
5. **Which size?** Outer size when pulling the body from outside, clear inner size when the camera is inside or in the plan. The label says "außen" or "innen"; a click on that word switches.
6. **Which side moves?** The one you touched last. A small pin sits on the fixed side; click the other side to swap.
7. **Typed values are kept.** A size that was typed gets a small dot and stays round in later drags of *other* parts. It is no lock: pulling that same face changes it.
8. **"Maße" switch (`M`)** shows all dimension chains at once; every number can be clicked. Child mode is simply this switch being off. There are not two versions of the program.
9. **Precision by zoom:** snap step 10 cm if 1 m is shorter than 60 px, 5 cm up to 200 px, 1 cm above that. `Alt` = no snapping, 1 mm.

## D. Micro-interactions

Basis: 100 ms for simple feedback, 200–300 ms for large changes, 500 ms feels slow; ease-out for things that appear, no linear motion [read] ([NN/g](https://nngroup.com/articles/animation-duration)).

| Moment | Value |
|---|---|
| Geometry under the pointer while dragging | **0 ms, no easing**, same frame; goal 16 ms, limit 33 ms. If too slow: draw the simple body live and the details at most 80 ms after the last movement |
| Hover highlight | in 80 ms, out 120 ms, ease-out |
| Handles appear / fade | 120 / 200 ms; shown within 80 px of the pointer; others at 25 % opacity |
| Handle size | 14 px drawn, 28 px to hit; touch 24 / 44 px |
| Drag starts / click tolerance | 4 px mouse, 8 px touch |
| Snap | jump within 60 ms, ease-out; catch at 10 px, let go at 14 px; guide line fades in 80 ms; tick sound at most every 60 ms |
| New body after release | walls settle from 97 to 100 % height, roof lands 60 ms later; 220 ms, `cubic-bezier(.2, 1.3, .4, 1)`, overshoot at most 2 % |
| Storey appears | 240 ms, ease-out, wood "clack" |
| Roof form changed by picture | planes move for 260 ms, ease-in-out |
| Delete | shrinks and fades in 140 ms, ease-in |
| Handle at its limit | resistance: 1 px per 4 px pulled, at most 12 px, springs back in 160 ms. No message box |
| Undo / redo | change plays in 150 ms; the changed part lights up for 400 ms; if off screen, the camera moves there in 300 ms |
| Finish on hover | real surface after 60 ms, back at once on leaving |
| Camera switch 2D/3D, storey change | 350 ms / 250 ms, ease-in-out; any input ends it at once |
| Orbit | around the point under the pointer; glide 120 ms; never below ground |

- **Final from the start:** animation is display only. The document already has the final values, and typing, saving or undoing never waits for it.
- **Reduced motion:** with `prefers-reduced-motion` all durations become 0 except fades of 80 ms.
- **Sound:** six short sounds (tick, stone, wood, tile, door, pop), 40–150 ms, pitch varied by ±5 %, about −18 dB. Off until the first gesture (browsers require that) and a visible switch. P2.
- **Toolbar:** at most 8 large picture tools: *Haus, Wand, Tür & Fenster, Treppe, Dach, Möbel, Farbe, Garten*. 48 px, word below the picture. `Space` opens them at the pointer.
- **Colour:** 12 good wall colours first, then the wheel and hex/RAL. Last five used. Every finish shown as a ball or tile, no names needed. `I` copies a style; hold `Shift` = whole room.
- **Sun slider:** reversible, from morning to night, with lights going on by themselves. It suits smart-home users and gives instant pleasure.
- **Photo mode (P2):** hides the interface, three viewpoints, 16:9 and square, PNG.

## E. First run: under 60 seconds

No tutorial window, no login, no "new project" dialog. One hint at a time, next to the thing, which vanishes when done.

| Time | What the person sees and does |
|---|---|
| 0 s | A lawn in soft morning light. A dotted 10 × 8 m rectangle with a hand moving across it: "Zieh dein Haus auf". Below, small: "Beispielhaus öffnen · Grundriss laden · .sh3d öffnen" |
| 5 s | Drag. House with roof stands there. Sizes at the pointer |
| 12 s | Arrow at the eaves pulses once: "Höher ziehen". A storey clicks in |
| 20 s | Ghost door: click. It swings open. Then the window tool is lit: three clicks, three windows |
| 32 s | "Dach": seven pictures, hovering previews on the real house |
| 42 s | "Hineinschauen": roof lifts off (300 ms), sloped room visible; sofa follows the pointer and turns its back to the wall |
| 52 s | Colour on hover, one click |
| 58 s | Sun slider goes to evening, windows glow. Line: "Weißt du ein genaues Maß? Einfach Zahl tippen." |

Any step can be skipped by doing something else; hints then adapt. After 8 s without input the hand shows the current gesture once more. "Schritte zeigen" in the help menu brings it back.
**Test:** five people, one of them a child of 8 to 10, without explanation. Target: roofed house in under 20 s, first door in under 40 s, and an adult sets one wall to exactly 4.20 m without asking.

## F. What we do NOT take

1. **No invented building parts.** No automatic ivy, brackets, columns, chimneys or benches. Everything visible was chosen, or is part of the chosen thing (lining, sill, gutter).
2. **No random variation.** The same input gives the same house. Clicking again must not "reroll" a door.
3. **No doors only through magic.** A clear door tool comes first (A11).
4. **No crooked, organic walls by default.** Hand-drawn lines straighten to 0/90° first, then 45°, then 15°. Free angles on request.
5. **No hidden change to numbers.** Automatic adaptation never alters a typed size silently. If it must, that number flashes and undo restores it.
6. **No impossible physics.** Tiny Glade lets unsupported stairs float by magic [read] T7. We build it as wanted and add a quiet yellow note ("needs a support").
7. **No blocking, but honest notes.** "No wrong answers" applies to building, not to facts: steep stairs or 1.80 m headroom get a small yellow dot, readable on click. Never red, never modal.
8. **No game-only limits:** no few-slot saves, no fixed plot, no missing copy and paste, no missing measurements.
9. **No looks before speed.** Grass, soft shadows and glow reduce themselves as soon as a drag exceeds 33 ms per frame.
10. **No separate child version.** One tool, calm at first; depth appears when you select, type or press `M`.

## G. Not verified

- Tiny Glade was not played; control details in A6 come from guides that partly contradict each other (grid snapping, undo depth). No design talk by the developers was found; the video on sound (T10) was not watched.
- No timing values of Tiny Glade are known. All numbers in B–E are our proposals and need tuning by hand.
- Happy Home, House Flipper 2, Planet Zoo and inZOI: snippets only. No study on children's building was found.

**Sources, Tiny Glade developer posts** (prefix `https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/`):
T1 shapes 5125698536871949230 · T2 windows, colours 5133583642650901106 · T3 terrain 5035621474429595858 · T4 "chameleons" 7309977427434775607 · T5 building up 5519792046266260346 ·
T6 roofs 5623338145762075354 · T7 stairs update, autosave 1806064758769770 · T7a stairs diary 1799817379566857 · T8 wood update 1844751498218119 · T10 sound 5395937983657175292 ·
T11 wooden walls 1837955055358944 · T12 demo, fences 5742731639330642771 · T13 doors 6341720536521131718 · T15 camera 1788945554756976.
Others: T9 [store page](https://store.steampowered.com/app/2198150/) · T14 [door guide](https://www.gamepressure.com/newsroom/how-to-build-doors-in-tiny-glade-its-harder-than-you-think/z872f9) · [80.lv interview](https://80.lv/articles/exclusive-tiny-glade-developers-discuss-bevy-proceduralism-publishers-cozy-games)
