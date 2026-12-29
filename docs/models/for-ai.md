# Making models for SourHouse3D

SourHouse3D is a program in which people model their own house: walls, roofs, stairs, furniture. This page is all you need to make a piece of furniture, a lamp, a device or a garden thing for it, as an AI or as a person. You need no access to the program and you write no code: a model is **data**, one JSON object, or a GLB file from a 3D program with a little JSON beside it.

**If you are an AI in a chat:** ask at most one or two questions (what it is, its size in centimetres, its material), otherwise choose what is usual. Answer with **one complete JSON object in one code block**. The person copies your answer and pastes it into the program (*File > Install and share models … > Paste text …*, German: *Datei > Modelle installieren und teilen … > Text einfügen …*). If the program says there are errors, it gives the person a list for you: correct them and send the whole object again.

**If you are an agent with files:** save it as `name.sourmodel` and check it as described under [Checking](#checking), until there are no warnings and the picture looks right.

## A complete example

```json table
{
  "format": "sourhouse-models/1",
  "id": "round-side-table",
  "version": "1.0.0",
  "author": "Example",
  "license": "CC0-1.0",
  "models": [
    {
      "id": "side-table",
      "name": {"en": "Round side table", "de": "Runder Beistelltisch"},
      "category": "living",
      "keywords": ["table", "tisch", "sofa"],
      "size": {"width": 450, "depth": 450, "height": 520},
      "min": {"width": 300, "depth": 300, "height": 350},
      "max": {"width": 900, "depth": 900, "height": 750},
      "standOn": 520,
      "surfaces": [
        {"id": "top", "name": {"en": "Top", "de": "Platte"}, "material": "wood", "settings": {"species": "ash"}},
        {"id": "legs", "name": {"en": "Legs", "de": "Beine"}, "material": "wood", "settings": {"species": "walnut"}}
      ],
      "shapes": [
        {"shape": "extruded", "surface": "top", "at": [0, "height - 22", 0], "outline": {"ellipse": ["width", "depth"]}, "thickness": 22, "round": 5},
        {"shape": "repeat", "count": 3, "turn": 120, "shapes": [
          {"shape": "leg", "surface": "legs", "from": [0, "height - 22", "min(width, depth) * 0.2"], "to": [0, 0, "min(width, depth) * 0.42"], "radius": 16, "endRadius": 10}
        ]}
      ]
    }
  ]
}
```

## The rules that matter most

1. **All lengths are millimetres**, all angles degrees. A chair is 450 wide, not 45 and not 0.45.
2. **Axes:** x to the right, y up, z to the front, seen by somebody who stands in front of the piece. The **front looks to +z**: the side with the doors, the drawers, the seat's front edge, the screen.
3. **Origin:** the middle of the piece on the floor. It fills x from `-width / 2` to `width / 2`, y from `0` to `height`, z from `-depth / 2` to `depth / 2`, **exactly**. Not less, not more: people put it against walls and measure with it. Handles count: with handles of 25, the body is 25 less deep than `depth`. Only what a person opens (doors, drawers) may leave the size.
4. **`at` is the middle of the underside** of a shape, not its centre. A board of 20 mm that ends at the top of the piece is at `"height - 20"`. (Exceptions: `tube` and `leg` have points instead of `at`; `turned` has its own heights.)
5. A **size** in a shape is `[width, height, depth]`, so along x, y, z. (The `size` of the whole model is an object with names.)
6. Every number may be a **formula in quotes** with `width`, `depth`, `height`, your parameters and your `values`. Use them, so that the piece can be made larger and boards stay as thick as they are.
7. Coordinates are absolute in the piece, or relative to the `group` they are in. Nothing stands on anything by itself: work out the heights.

## The package

| Field | | |
|---|---|---|
| `format` | needed | always `"sourhouse-models/1"` |
| `id` | needed | small letters, digits and `-`, like `"oak-shelves"`. A new version of the same package keeps its id: that is how it replaces the old one |
| `author` | needed | who made it, a name or nickname; an AI writes the name of the person if it knows it, otherwise `"made with AI"` |
| `license` | needed | what others may do with it: `"CC0-1.0"` (everything), `"CC-BY-4.0"`, `"CC-BY-SA-4.0"`, … Ask, or take `"CC0-1.0"` |
| `version` | | `"1.0.0"`; count it up when you change something |
| `name`, `note`, `source` | | shown before it is installed |
| `models` | needed | 1 to 100 models |

## A model

| Field | | |
|---|---|---|
| `id`, `name` | needed | a name is a text or, better, `{"en": "Shelf", "de": "Regal"}`: the program speaks both |
| `category` | needed | `living` `sleeping` `dining` `office` `storage` `kitchen` `bath` `laundry` `media` `lighting` `kids` `decor` `outdoor` `plants` `smarthome` `vehicles` |
| `size` | needed | `{"width": …, "depth": …, "height": …}`, the usual outside measures |
| `surfaces`, `shapes` | needed | what it is made of; or `glb` instead of `shapes`, see [Models from a 3D program](#models-from-a-3d-program) |
| `keywords` | | what somebody would search for, English and German |
| `resize` | | which measures a person may change. Usually all three; `[]`: none |
| `min`, `max` | | the smallest and largest sensible size, like `{"width": 300}`. Without: half and double. It has to look right at both ends |
| `sizes` | | ready-made sizes: `[{"name": "Tall", "size": {"height": 2200}, "parameters": {"boards": 6}}]` |
| `place` | | `"floor"` (usual), `"wall"` (hangs on a wall; its back at `-depth / 2`), `"ceiling"` (hangs from it; its top at `height`) |
| `elevation` | | how high the underside hangs above the floor, for wall pieces |
| `backToWall` | | `true`: it turns its back to a wall when it is placed |
| `standOn` | | the height of the top on which other things may stand, a number for the usual `size`; it follows when the height is changed. Not for seats |
| `parameters` | | up to 12 things a person can set, below |
| `values` | | up to 40 names for formulas, each may use the ones before: `{"inside": "width - 2 * t"}` |
| `lights` | | where light comes from: `[{"at": [0, 300, 0], "kind": "around", "color": "#ffe2bd", "power": 1}]`. `kind`: `around` or `spot` (straight down); `power` 1 is an ordinary room lamp |
| `plan` | | its symbol on the floor plan. Leave it out: it is drawn from the shapes |
| `note` | | a sentence for the person |

**Parameters** have an `id` (small letters, digits, `_`), a `name` and a `type`:
- `{"id": "boards", "name": "Boards", "type": "number", "default": 5, "min": 2, "max": 10, "step": 1}`; a length has `"unit": "mm"`, an angle `"unit": "degrees"`.
- `{"id": "back", "name": "Back panel", "type": "switch", "default": true}`; in a formula it is 1 or 0.
- `{"id": "style", "name": "Style", "type": "choice", "default": "round", "options": [{"id": "round", "name": "Round"}, {"id": "square", "name": "Square"}]}`; in a formula compare it: `"style == 'round'"`.

`step` is 1 if you leave it out, 10 with `"unit": "mm"`. `min` and `max` are plain numbers and cannot depend on the size: where fewer are possible in a small piece, limit it in `values`: `"n": "min(boards, floor(height / 150))"`.

**Formulas:** `+ - * / %`, brackets, `< <= > >= == !=`, `and or not`, and `min max abs round floor ceil sqrt sin cos tan atan(y, x) if(condition, then, else)`. Angles in degrees; a comparison gives 1 or 0. `not` binds first, then `and`, then `or`. Nothing else, at most 300 characters.

## Surfaces

A surface is what somebody can give another material or colour: the top, the legs, the fabric. Two to five are good. Things that are always the same share one.
`{"id": "legs", "name": {"en": "Legs", "de": "Beine"}, "material": "wood", "settings": {"species": "oak"}}`

`color` is optional (`"#rrggbb"`, as one sees it). `"turnGrain": true` turns the grain by 90°. `"glows": true` is for lampshades and bulbs, together with `lights`. Materials, with their usual colour and settings (the first is the usual one):

| `material` | | colour | `settings` |
|---|---|---|---|
| `wood` | wood with its grain along the longest side of a shape | `#b98f5f` | `species`: oak, oak-smoked, oak-white, grey, ash, beech, birch, maple, cherry, walnut, pine, spruce, larch, douglas, teak, bangkirai; `cut`: veneer, staves, butcher |
| `lacquer` | smooth painted board | `#f2f1ed` | `gloss`: satin, matt, high |
| `paint` | plain matt colour | `#f4f1ea` |  |
| `plastic` | plastic | `#f1f0ea` | `gloss`: satin, matt, high |
| `metal` | bare metal | `#b9bab9` | `kind`: steel, chrome, aluminium, brass, gold, copper, bronze, black, white, iron, galvanised |
| `metal-painted` | powder-coated metal | `#383e42` | `gloss`: satin, matt, high |
| `glass` | clear glass | `#dce9ea` |  |
| `glass-frosted` | frosted glass | `#eef1ef` |  |
| `mirror` | a mirror |  |  |
| `fabric` | upholstery, blankets | `#a8a59f` | `weave`: plain, coarse, twill, velvet, corduroy, knit, boucle, smooth |
| `fabric-sheer` | a sheer curtain | `#f3f1ea` |  |
| `leather` | leather | `#7a4d33` |  |
| `wicker` | rattan, basketwork | `#b58d5b` |  |
| `carpet` | a plain rug | `#a9a196` | `pile`: velour, loop, shag, sisal |
| `paper` | paper, card, book pages | `#f0ebdf` |  |
| `paper-crinkled` | paper lampshades | `#f7f4ea` |  |
| `cork` | cork | `#c0925f` |  |
| `marble` | marble | `#e6e5e2` |  |
| `granite` | granite | `#8b8885` |  |
| `concrete` | concrete | `#b3b1ad` |  |
| `tiles-terrazzo` | terrazzo | `#dedad1` |  |
| `ceramic` | glazed ceramic, porcelain, basins | `#f5f5f2` |  |
| `screen` | a screen that is off | `#131416` |  |
| `rubber` | rubber, castors | `#2b2b2b` |  |
| `wax` | candles | `#efe7d6` |  |
| `water` | water | `#3f7f8f` |  |
| `soil` | soil in a pot | `#5b4534` |  |
| `foliage` | leaves | `#4c6b34` | `leaf`: small, large, needle, ivy |
| `bark` | bark | `#6b5746` |  |

`settings` of wood say which one it is; leave `color` out then. There are no pictures in a recipe.

## Shapes

All have `shape` and `surface`; all may have `if` (a formula: 0 leaves the shape out) and `note`. All but `tube` and `leg` have `at` (`[x, y, z]`, usually `[0, 0, 0]`) and may be turned about that place: `turn` (clockwise seen from above), `tilt` (the top leans back; `-90` lays it down to the front), `roll` (the top leans to the right).

| `shape` | Fields | |
|---|---|---|
| `box` | `size` `[w, h, d]`, `round` | a board, a block. Edges are softened by 2 mm by themselves; `round` for more |
| `cushion` | `size`, `round`, `crown` | upholstery, mattress, pillow; `crown`: how much its top is arched, counted in its height. Usually 14 % of the height, which is a flat pad; 40 % looks well filled. `round` is usually 28 % of its smallest side |
| `cylinder` | `radius`, `height`, `topRadius`, `round`, `oval` | standing; `topRadius` 0 is a cone. Lay it down with `tilt` or `roll` |
| `ball` | `size` `[w, h, d]` | ball or egg |
| `turned` | `profile` `[[radius, height], …]`, `smooth`, `oval` | as on a lathe about the upright axis, points along the outside from below upwards. For something hollow (bowl, lampshade) go up outside and come back down inside to the first point. `smooth`: a curve through the points |
| `extruded` | `outline`, `thickness`, `faces`, `holes`, `round` | a plate of any outline: points `[a, b]` or `[a, b, corner radius]`, or `{"rectangle": [w, h], "round": r}`, or `{"ellipse": [w, h]}`. `faces`: `"up"` (usual) lies flat, `[a, b]` is `[x, z]`; `"front"` stands, `[x, y]`, its thickness centred on z; `"side"` stands, `[z, y]` with the front at +z, centred on x. The order of the points does not matter; a curve is many points. `holes`: more outlines |
| `tube` | `path` `[[x, y, z], …]`, `radius` or `bar` `[w, h]`, `bend`, `closed` | a bent tube or bar along points (the middle of the tube); `bend`: radius of its bends, along its middle |
| `leg` | `from`, `to`, `radius`, `endRadius`, `square` | a tapered, slanting leg: `from` its middle above, `to` its foot; with `"square": true` the radius is half its side |
| `group` | `shapes`, `at`, `turn`, `tilt`, `roll`, `opens` | moves and turns shapes together; the places inside count from the group's `at` |
| `mirror` | `across`, `shapes` | the shapes and their mirror image. `"x"`: left and right; `"z"`: front and back; `"xz"`: all four corners |
| `repeat` | `count`, `step` `[x, y, z]`, `turn`, `shapes`, `index` | the shapes `count` times, each `step` further, or turned about the middle by `turn` more. In the formulas inside, `i` counts 0, 1, 2 … (another name with `index`). `count` may follow from a size, so that a taller piece gets more: `"max(2, floor(height / 300))"`; 0 is allowed. A `repeat` in a `repeat` needs another `index`, then both can be used. `values` cannot use `i` |

`oval` makes a round shape as deep as `oval` times its width; for something round that a person may stretch, write `"oval": "depth / width"`.

**Things that open** are a `group` with `opens`, drawn closed. `share` says how far it is open, 0 to 1: take a parameter `open` from 0 to 100. `at` and `by` count inside the group, like its shapes, after its own `at`.
- a door: `{"how": "turns", "at": [x, 0, z], "angle": 100, "share": "open / 100"}`, about an upright line at `at`; clockwise from above, so a door hinged on the left opens to the front with `100`, one hinged on the right with `-100`. The line goes along the door's outer edge at its **back** (where it meets the body), then the open door still touches the body. Two doors side by side are hinged on the outside, or on the wall between them; doors that open towards each other stay below 90
- a flap: `{"how": "tips", "at": [0, y, z], "angle": -90, …}`, about a line from left to right; a flap hinged below falls open to the front with `-90`, one hinged above swings up with `90`
- a drawer: `{"how": "slides", "by": [0, 0, 350], "share": "open / 100"}`

Several drawers are a `repeat` around the group; `share` may use `i`, so `"if(i == 1, open / 100, 0)"` opens the second one only. These shapes make drawers above a plinth of 70 (`drawers` and `open` are parameters):

```json drawers
[
  {"shape": "repeat", "count": "drawers", "shapes": [
    {"shape": "group", "note": "one drawer, counted from below", "at": [0, "70 + i * (height - 88) / drawers", 0], "opens": {"how": "slides", "by": [0, 0, "depth * 0.6"], "share": "open / 100"}, "shapes": [
      {"shape": "box", "surface": "fronts", "at": [0, 0, "depth / 2 - 34"], "size": ["width - 4", "(height - 88) / drawers - 3", 18]},
      {"shape": "mirror", "across": "x", "shapes": [
        {"shape": "box", "surface": "inside", "at": ["width / 2 - 36", 10, -20], "size": [12, "(height - 88) / drawers - 30", "depth - 46"]}
      ]},
      {"shape": "box", "surface": "inside", "at": [0, 10, -20], "size": ["width - 82", 8, "depth - 46"]},
      {"shape": "box", "surface": "inside", "at": [0, 18, "17 - depth / 2"], "size": ["width - 82", "(height - 88) / drawers - 38", 12]},
      {"shape": "tube", "surface": "handles", "radius": 5, "bend": 10, "path": [[-70, "(height - 88) / drawers / 2", "depth / 2 - 27"], [-70, "(height - 88) / drawers / 2", "depth / 2 - 5"], [70, "(height - 88) / drawers / 2", "depth / 2 - 5"], [70, "(height - 88) / drawers / 2", "depth / 2 - 27"]]}
    ]}
  ]}
]
```

**Something that leans**, like the back of a chair, is a `group` at the height where it starts, with `tilt`: `{"shape": "group", "at": [0, 450, "-depth / 2 + 70"], "tilt": 8, "shapes": […]}`. Inside, build it upright. Its top moves back by its length × sin(tilt), and that has to end at `-depth / 2`: with a length of 430 and 8° it is 60. What is thick or rounded reaches a little further or less: read the checker's numbers and correct by them.

## Quality

- **Triangles:** aim for less than 3000 for a small thing, 8000 for a large one. 40 000 are the limit. A house has hundreds of pieces. Round shapes and `round` cost the most.
- **Shapes:** 5 to 40 are usual. Show what one sees from two metres: thickness of boards, gaps between doors (3 mm), a plinth, handles, legs. Leave out screws and what is inside closed things.
- **Real measures:** board 16 to 25, table top 20 to 40, table 740 high, seat 430 to 460, worktop 900, wardrobe 600 deep, door gap 3, handle 100 to 200 long.
- **No two surfaces in the same plane:** they flicker. Let boards end at each other, or set one back by 2 mm.
- **Nothing floats:** every part touches what carries it. Parts may go a few millimetres into each other, and rounded ends should, by about their `round`, or a notch stays open: 3 mm for a rail, 30 to 70 for cushions that meet, whose edges are drawn in by `round` and `crown`. Look from above and from the side for slits between parts that ought to meet.
- **It works at every size:** at `min` nothing overlaps or gets a negative length, at `max` nothing looks silly. The worst cases are combinations: most drawers in the lowest chest, fewest in the highest. `max(…)` against a negative length only hides a design that does not fit: change the count with the size, or allow less with `min` and `max`.

## Rights

Make it yourself, or adapt only what you may. **No names of makers, brands or products**, in names, ids or keywords, and no copies of protected designs: "round side table with three legs", not a famous one. Say honestly in `license` what others may do.

## More examples

**Parameters, `repeat` and `mirror`: a shelf.** Count the heights: the first board lies at 0, the last one ends at `height`.

```json shelf
{
  "format": "sourhouse-models/1",
  "id": "open-shelf",
  "version": "1.0.0",
  "author": "Example",
  "license": "CC0-1.0",
  "models": [
    {
      "id": "shelf",
      "name": {"en": "Open shelf", "de": "Offenes Regal"},
      "category": "storage",
      "keywords": ["shelf", "bookcase", "regal", "bücherregal"],
      "size": {"width": 800, "depth": 300, "height": 1800},
      "min": {"width": 300, "depth": 180, "height": 400},
      "max": {"width": 1200, "depth": 500, "height": 2600},
      "sizes": [
        {"name": {"en": "Low, 3 boards", "de": "Niedrig, 3 Böden"}, "size": {"height": 850}, "parameters": {"boards": 3}},
        {"name": {"en": "Tall, 6 boards", "de": "Hoch, 6 Böden"}, "size": {"height": 2200}, "parameters": {"boards": 6}}
      ],
      "backToWall": true,
      "standOn": 1800,
      "parameters": [
        {"id": "boards", "name": {"en": "Boards", "de": "Böden"}, "type": "number", "default": 5, "min": 2, "max": 10},
        {"id": "thickness", "name": {"en": "Board thickness", "de": "Brettstärke"}, "type": "number", "default": 22, "min": 16, "max": 40, "step": 1, "unit": "mm"},
        {"id": "back", "name": {"en": "Back panel", "de": "Rückwand"}, "type": "switch", "default": true}
      ],
      "surfaces": [
        {"id": "sides", "name": {"en": "Sides", "de": "Seiten"}, "material": "lacquer", "color": "#f2f1ed", "settings": {"gloss": "matt"}},
        {"id": "boards", "name": {"en": "Boards", "de": "Böden"}, "material": "wood", "settings": {"species": "oak"}},
        {"id": "back", "name": {"en": "Back panel", "de": "Rückwand"}, "material": "lacquer", "color": "#d9d5cb"}
      ],
      "values": {
        "inside": "width - 2 * thickness",
        "gap": "(height - thickness) / (boards - 1)"
      },
      "shapes": [
        {"shape": "mirror", "across": "x", "shapes": [
          {"shape": "box", "surface": "sides", "at": ["width / 2 - thickness / 2", 0, 0], "size": ["thickness", "height", "depth"]}
        ]},
        {"shape": "repeat", "count": "boards", "shapes": [
          {"shape": "box", "surface": "boards", "at": [0, "i * gap", "if(back, 4, 0)"], "size": ["inside", "thickness", "depth - if(back, 8, 0)"]}
        ]},
        {"shape": "box", "surface": "back", "if": "back", "at": [0, 0, "-depth / 2 + 4"], "size": ["inside", "height", 8], "round": 0}
      ]
    }
  ]
}
```

**A door that opens, and a lamp.** One package, two models. The door has its own part of the depth, so nothing overlaps.

```json cabinet
{
  "format": "sourhouse-models/1",
  "id": "bedside-and-lamp",
  "version": "1.0.0",
  "name": {"en": "Bedside cabinet and lamp", "de": "Nachtschrank und Leuchte"},
  "author": "Example",
  "license": "CC0-1.0",
  "models": [
    {
      "id": "bedside-cabinet",
      "name": {"en": "Bedside cabinet with a door", "de": "Nachtschrank mit Tür"},
      "category": "sleeping",
      "keywords": ["nightstand", "nachttisch"],
      "size": {"width": 450, "depth": 400, "height": 550},
      "min": {"width": 300, "depth": 300, "height": 350},
      "max": {"width": 700, "depth": 600, "height": 900},
      "backToWall": true,
      "standOn": 550,
      "parameters": [
        {"id": "hinge", "name": {"en": "Door hinge", "de": "Türanschlag"}, "type": "choice", "default": "left", "options": [
          {"id": "left", "name": {"en": "Left", "de": "Links"}}, {"id": "right", "name": {"en": "Right", "de": "Rechts"}}
        ]},
        {"id": "open", "name": {"en": "Door open (%)", "de": "Tür offen (%)"}, "type": "number", "default": 0, "min": 0, "max": 100, "step": 5}
      ],
      "surfaces": [
        {"id": "body", "name": {"en": "Body", "de": "Korpus"}, "material": "wood", "settings": {"species": "oak"}},
        {"id": "door", "name": {"en": "Door", "de": "Tür"}, "material": "lacquer", "color": "#6f7f78", "settings": {"gloss": "matt"}},
        {"id": "handle", "name": {"en": "Handle", "de": "Griff"}, "material": "metal", "settings": {"kind": "brass"}}
      ],
      "values": {
        "t": 18,
        "deep": "depth - 20",
        "side": "if(hinge == 'left', -1, 1)"
      },
      "shapes": [
        {"shape": "group", "at": [0, 0, -10], "note": "the body; the door has the last 20 mm of the depth", "shapes": [
          {"shape": "mirror", "across": "x", "shapes": [
            {"shape": "box", "surface": "body", "at": ["width / 2 - t / 2", 0, 0], "size": ["t", "height - t", "deep"]}
          ]},
          {"shape": "box", "surface": "body", "at": [0, "height - t", 0], "size": ["width", "t", "deep"]},
          {"shape": "box", "surface": "body", "at": [0, 40, 0], "size": ["width - 2 * t", "t", "deep"]},
          {"shape": "box", "surface": "body", "at": [0, "height * 0.5", 0], "size": ["width - 2 * t", "t", "deep - 20"]},
          {"shape": "box", "surface": "body", "at": [0, 0, "deep / 2 - 40"], "size": ["width - 2 * t", 40, "t"]},
          {"shape": "box", "surface": "body", "at": [0, "40 + t", "-deep / 2 + 4"], "size": ["width - 2 * t", "height - 40 - 2 * t", 8]}
        ]},
        {"shape": "group", "opens": {"how": "turns", "at": ["side * width / 2", 0, "depth / 2 - 20"], "angle": "side * -105", "share": "open / 100"}, "shapes": [
          {"shape": "box", "surface": "door", "at": [0, 42, "depth / 2 - 13"], "size": ["width - 4", "height - 44 - t", 14]},
          {"shape": "cylinder", "surface": "handle", "at": ["-side * (width / 2 - 45)", "height * 0.6", "depth / 2 - 6"], "radius": 9, "height": 6, "tilt": -90}
        ]}
      ]
    },
    {
      "id": "table-lamp",
      "name": {"en": "Table lamp", "de": "Tischleuchte"},
      "category": "lighting",
      "size": {"width": 260, "depth": 260, "height": 420},
      "min": {"width": 160, "depth": 160, "height": 260},
      "max": {"width": 500, "depth": 500, "height": 800},
      "surfaces": [
        {"id": "foot", "name": {"en": "Foot", "de": "Fuß"}, "material": "ceramic", "color": "#7f9aa0"},
        {"id": "stem", "name": {"en": "Stem", "de": "Stab"}, "material": "metal", "settings": {"kind": "brass"}},
        {"id": "shade", "name": {"en": "Shade", "de": "Schirm"}, "material": "fabric", "color": "#f1e7d2", "glows": true}
      ],
      "values": {"r": "width / 2", "oval": "depth / width", "low": "height * 0.55"},
      "lights": [{"at": [0, "height * 0.75", 0], "color": "#ffe2bd", "power": 0.5}],
      "shapes": [
        {"shape": "turned", "surface": "foot", "smooth": true, "oval": "oval", "profile": [["r * 0.45", 0], ["r * 0.62", "low * 0.25"], ["r * 0.5", "low * 0.55"], ["r * 0.16", "low * 0.8"], ["r * 0.12", "low * 0.88"]]},
        {"shape": "cylinder", "surface": "stem", "at": [0, "low * 0.86", 0], "radius": 5, "height": "height - low * 0.86 - 20"},
        {"shape": "turned", "surface": "shade", "oval": "oval", "profile": [["r", "low"], ["r * 0.72", "height"], ["r * 0.72 - 2", "height"], ["r - 2", "low"], ["r", "low"]]}
      ]
    }
  ]
}
```

## Models from a 3D program

Blender and everything else that writes **GLB** (glTF 2.0, binary) works. `.blend` files are not read. A GLB **by itself** is enough: the person drops it onto the program. A package around it adds names, author, licence and materials.

**What a GLB says by itself** (general, for every program):
- **1 unit is 1 metre.** y is up and the front looks to +z in the file; in Blender that means: z up, the front looks along **-Y**, and the exporter turns it. Where it stands does not matter: it is measured, and the middle of its underside becomes the origin.
- **Each material is a surface** a person can recolour, by the material's name. Give clear names ("Legs", not "Material.003").
- A **transparent** material (alpha below 1, or transmission) becomes glass. A material with **emission** glows, and light comes from its middle. **Point and spot lamps** in the file shine; sun lamps are left out.
- **Moving parts by the name of the object**, drawn closed, with the object's **origin at its hinge**: `turns_100_door` (degrees, clockwise from above: positive opens to the front when the hinge is on the left, `turns_-100_door` when it is on the right), `tips_-90_flap` (degrees about a line from left to right; positive moves the top backwards), `slides_350_drawer` (millimetres to the front; `slides_x_400_…` to the right, `slides_y_…` up). All move together with one setting "Open". The same as a custom property of the object: `turns`, `tips` or `slides` with a number.
- An object named **`plan`** is not shown: its outline from above is the symbol on the floor plan.
- Anything else is ignored, and the checker says so.

**What does not arrive:** pictures for bumps, roughness, metal and glow (only the picture of the colour, PNG or JPEG, shown at up to 512 pixels), procedural materials (bake them into a picture), colours painted onto corners, animations, bones, further scenes. Exports from SourHouse3D to other formats use the average colour of a picture. Draco and meshopt compression, sparse data and pictures outside of the file are refused.

**A GLB is stretched as a whole** when somebody changes its size: legs get thicker, too. So `resize` is empty unless you say otherwise. `"keep": {"width": [60, 60]}` protects the outer 60 mm on the left and right (`depth`: back, front; `height`: below, above): only what is between them stretches, which is right for boards and rails there, wrong for a handle in the middle. Anything with boards that repeat or doors that multiply is better as a recipe.

**Limits:** 16 MB, 100 000 triangles (up to 20 000 are plenty), pictures up to 4096 pixels.

The package is a ZIP named `name.sourmodel` with `models.json` and the GLB files at its top. This one belongs to a GLB whose materials are called "Seat" and "Legs":

```json glb
{
  "format": "sourhouse-models/1",
  "id": "carved-stool",
  "version": "1.0.0",
  "author": "Example",
  "license": "CC-BY-4.0",
  "models": [
    {
      "id": "stool",
      "name": {"en": "Carved stool", "de": "Geschnitzter Hocker"},
      "category": "living",
      "size": {"width": 380, "depth": 380, "height": 450},
      "resize": ["width"],
      "min": {"width": 300},
      "max": {"width": 1200},
      "keep": {"width": [120, 120]},
      "standOn": 450,
      "surfaces": [
        {"id": "Seat", "name": {"en": "Seat", "de": "Sitz"}, "material": "wood", "settings": {"species": "walnut"}},
        {"id": "Legs", "name": {"en": "Legs", "de": "Beine"}}
      ],
      "glb": "stool.glb"
    }
  ]
}
```

A surface with `material` looks like ours; one with only a name keeps the look from the file.

### From Blender by script

Tested with Blender 5.2. If you can run Blender, build the piece with `bpy`, then run this; it measures, counts and writes the package. Modifiers are applied on export, and scale and rotation of objects need not be applied.

```python
# Blender -> SourHouse3D. Exports the visible meshes of the scene as one piece: a .sourmodel file with the GLB and its description.
# In Blender: Scripting > Open > Run. Without a window: blender --background chair.blend --python blender-export.py
# Before: 1 unit = 1 metre, the piece stands on the grid, its front looks along -Y (what View > Viewpoint > Front shows).
import json, os, tempfile, zipfile
import bpy
from mathutils import Vector

OUT = "my-chair.sourmodel"          # beside the .blend file, or a full path
PACKAGE = {"id": "my-chair", "version": "1.0.0", "name": {"de": "Mein Stuhl", "en": "My chair"},
           "author": "your name", "license": "CC0-1.0"}
MODEL = {"id": "chair", "name": {"de": "Stuhl", "en": "Chair"}, "category": "dining", "keywords": ["stuhl", "chair"],
         "place": "floor",          # or "wall", "ceiling"
         "resize": []}              # e.g. ["width"], and "keep": {"width": [60, 60]} for ends that must not stretch
# Only for materials that shall look like SourHouse3D's own, or have a better name than in Blender: "id" is the material's name in Blender.
SURFACES = []                       # e.g. [{"id": "Seat", "name": {"de": "Sitz", "en": "Seat"}, "material": "fabric", "color": "#6b7a86"}]

graph = bpy.context.evaluated_depsgraph_get()
low, high, triangles = Vector((1e9,) * 3), Vector((-1e9,) * 3), 0
bpy.ops.object.select_all(action="DESELECT")
for o in bpy.context.scene.objects:
    if o.type == "LIGHT" and o.visible_get():
        o.select_set(True)
    if o.type not in {"MESH", "CURVE", "SURFACE", "META", "FONT"} or not o.visible_get():
        continue
    o.select_set(True)
    parent = o.parent
    while parent:                   # an empty that carries things has to come along
        parent.select_set(True)
        parent = parent.parent
    if o.name.lower().split(".")[0].split("_")[0].split(" ")[0] == "plan":
        continue                    # the outline for the floor plan is not part of the piece
    if not o.material_slots or not any(s.material for s in o.material_slots):
        print(f"NOTE: {o.name} has no material: nobody can give it another colour by name")
    shape = o.evaluated_get(graph)
    mesh = shape.to_mesh()
    mesh.calc_loop_triangles()
    triangles += len(mesh.loop_triangles)
    for v in mesh.vertices:
        p = shape.matrix_world @ v.co
        low, high = Vector(map(min, low, p)), Vector(map(max, high, p))
    shape.to_mesh_clear()
if triangles == 0:
    raise SystemExit("ERROR: there is no visible mesh in the scene")

size = [max(1, round(s * 1000, 1)) for s in high - low]     # Blender: x width, y depth, z height, in metres
print(f"{size[0]} x {size[1]} x {size[2]} mm (width x depth x height), {triangles} triangles")
if max(size) > 6000 or max(size) < 20:
    print("NOTE: is that the real size? 1 Blender unit is 1 metre")
if triangles > 20000:
    print("NOTE: that is a lot for one piece; the modifier Decimate makes it lighter")

glb = os.path.join(tempfile.mkdtemp(), "model.glb")
bpy.ops.export_scene.gltf(
    filepath=glb, export_format="GLB", use_selection=True,
    export_yup=True, export_apply=True,                     # y up; modifiers carried out
    export_extras=True, export_lights=True,                 # custom properties; lamps
    export_animations=False, export_skins=False, export_morph=False, export_cameras=False,
    export_draco_mesh_compression_enable=False, export_image_format="AUTO")

pack = {"format": "sourhouse-models/1", **PACKAGE, "models": [{
    **MODEL, "size": {"width": size[0], "depth": size[1], "height": size[2]}, "glb": "model.glb",
    **({"surfaces": SURFACES} if SURFACES else {})}]}
out = OUT if os.path.isabs(OUT) else os.path.join(bpy.path.abspath("//") or os.getcwd(), OUT)
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("models.json", json.dumps(pack, ensure_ascii=False, indent=1))
    z.write(glb, "model.glb")
print("written:", out)
```

By hand: *File > Export > glTF 2.0*, format *glTF Binary*, *Limit to: Visible Objects*, *Transform: +Y Up*, *Mesh: Apply Modifiers*, *Include: Custom Properties* and *Punctual Lights*, *Compression* off.

## Checking

With Node 20.19 or newer:

```sh
npx sourhouse3d --check-model name.sourmodel --picture name.png
npx sourhouse3d --check-model name.sourmodel --picture open.png --set open=100 --set width=1200
```

It builds the smallest and largest size, each parameter at its ends and both together, and prints each problem with its place, what is wrong and what is right; warnings too are things a person will see. It takes `.sourmodel`, `.json` and `.glb`. It ends with 0 if the piece can be used (also with warnings), with 1 if it cannot, with 2 if it was not checked, as with a `--set` that is not possible.

**"No fault found" is not "good".** It finds wrong fields and formulas, lengths of nothing, sides that are not where the size says, unused surfaces, too many triangles, and parts that hang clearly in the air. It does **not** find slits between parts, parts inside each other, surfaces in the same plane (flicker), wrong proportions, or a door that opens the wrong way. For those **look at the pictures**: front, right side, three-quarter view, and from above, on a grid whose width it prints. Make at least these: usual size; smallest and largest size, each with the highest and the lowest numbers; everything open. The scale fits each picture anew, so measure with the grid. Wood is drawn in its plain colour, without grain, and there is no view from behind or below; give surfaces clearly different colours while you work. The line "shown" repeats what was set, not what your formulas made of it.

Without it, go through this list, because these are the usual mistakes:

- [ ] lengths in millimetres, `size` of a shape is `[width, height, depth]`
- [ ] `at` is the middle of the **underside**: a leg stands at y = 0, a top lies at `height - thickness`
- [ ] the outermost shapes end exactly at `±width / 2`, `0`, `height`, `±depth / 2`; round and slanted things too, and handles do not stick out in front
- [ ] the front looks to +z, the back panel lies at `-depth / 2`
- [ ] every `surface` of a shape is in `surfaces`, and every one there is used
- [ ] formulas are in quotes, and use only names that exist
- [ ] a door is hinged at its edge, not in its middle, and opens to the front
- [ ] valid JSON: double quotes, no comments, no comma before a closing bracket, nothing shortened with "…"

## Schema

The same as a JSON schema (draft 2020-12). The checker knows more than it: formulas, sizes, names.

```json schema
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "SourHouse3D model package, sourhouse-models/1",
  "type": "object",
  "required": ["format", "id", "author", "license", "models"],
  "additionalProperties": false,
  "properties": {"format": {"const": "sourhouse-models/1"}, "id": {"$ref": "#/$defs/id"}, "version": {"type": "string", "pattern": "^\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}$"}, "name": {"$ref": "#/$defs/name"}, "author": {"type": "string", "maxLength": 80}, "license": {"type": "string", "maxLength": 60}, "source": {"type": "string", "maxLength": 200}, "note": {"type": "string", "maxLength": 1000}, "models": {"type": "array", "items": {"$ref": "#/$defs/model"}, "minItems": 1, "maxItems": 100}},
  "$defs": {
    "id": {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$", "maxLength": 60},
    "variable": {"type": "string", "pattern": "^[a-z][a-z0-9_]{0,29}$"},
    "name": {"description": "one name, or one for each language", "anyOf": [{"type": "string", "maxLength": 80}, {"type": "object", "required": ["en", "de"], "additionalProperties": false, "properties": {"en": {"type": "string", "maxLength": 80}, "de": {"type": "string", "maxLength": 80}}}]},
    "num": {"description": "a number, or a formula in quotes", "anyOf": [{"type": "number"}, {"type": "string", "maxLength": 300}]},
    "vec": {"type": "array", "items": {"$ref": "#/$defs/num"}, "minItems": 3, "maxItems": 3},
    "color": {"type": "string", "pattern": "^#[0-9a-fA-F]{6}$"},
    "size": {"type": "object", "additionalProperties": false, "properties": {"width": {"type": "number", "minimum": 1, "maximum": 20000}, "depth": {"type": "number", "minimum": 1, "maximum": 20000}, "height": {"type": "number", "minimum": 1, "maximum": 20000}}, "required": ["width", "depth", "height"]},
    "someSize": {"type": "object", "additionalProperties": false, "properties": {"width": {"type": "number", "minimum": 1, "maximum": 20000}, "depth": {"type": "number", "minimum": 1, "maximum": 20000}, "height": {"type": "number", "minimum": 1, "maximum": 20000}}},
    "model": {"type": "object", "required": ["id", "name", "category", "size"], "additionalProperties": false, "properties": {"id": {"$ref": "#/$defs/id"}, "name": {"$ref": "#/$defs/name"}, "category": {"enum": ["living", "sleeping", "dining", "office", "storage", "kitchen", "bath", "laundry", "media", "lighting", "kids", "decor", "outdoor", "plants", "smarthome", "vehicles"]}, "keywords": {"type": "array", "items": {"type": "string", "maxLength": 40}, "maxItems": 20}, "note": {"type": "string", "maxLength": 500}, "size": {"$ref": "#/$defs/size"}, "resize": {"type": "array", "items": {"enum": ["width", "depth", "height"]}, "maxItems": 3}, "min": {"$ref": "#/$defs/someSize"}, "max": {"$ref": "#/$defs/someSize"}, "sizes": {"type": "array", "items": {"type": "object", "required": ["name"], "additionalProperties": false, "properties": {"name": {"$ref": "#/$defs/name"}, "size": {"$ref": "#/$defs/someSize"}, "parameters": {"type": "object"}}}, "maxItems": 12}, "place": {"enum": ["floor", "wall", "ceiling"]}, "elevation": {"type": "number", "minimum": 0, "maximum": 10000}, "backToWall": {"type": "boolean"}, "standOn": {"type": "number", "minimum": 0}, "parameters": {"type": "array", "items": {"$ref": "#/$defs/parameter"}, "maxItems": 12}, "surfaces": {"type": "array", "items": {"$ref": "#/$defs/surface"}, "maxItems": 16}, "values": {"type": "object", "propertyNames": {"$ref": "#/$defs/variable"}, "maxProperties": 40, "additionalProperties": {"$ref": "#/$defs/num"}}, "lights": {"type": "array", "items": {"type": "object", "required": ["at"], "additionalProperties": false, "properties": {"at": {"$ref": "#/$defs/vec"}, "kind": {"enum": ["around", "spot"]}, "color": {"$ref": "#/$defs/color"}, "power": {"type": "number", "minimum": 0.05, "maximum": 3}}}, "maxItems": 8}, "plan": {"type": "array", "items": {"$ref": "#/$defs/plan"}, "minItems": 1, "maxItems": 60}, "shapes": {"type": "array", "items": {"$ref": "#/$defs/shape"}, "minItems": 1, "maxItems": 400}, "glb": {"type": "string", "pattern": "\\.glb$"}, "keep": {"type": "object", "additionalProperties": false, "properties": {"width": {"type": "array", "items": {"type": "number", "minimum": 0, "maximum": 20000}, "minItems": 2, "maxItems": 2}, "depth": {"type": "array", "items": {"type": "number", "minimum": 0, "maximum": 20000}, "minItems": 2, "maxItems": 2}, "height": {"type": "array", "items": {"type": "number", "minimum": 0, "maximum": 20000}, "minItems": 2, "maxItems": 2}}}}, "oneOf": [{"required": ["shapes", "surfaces"]}, {"required": ["glb"]}]},
    "parameter": {"oneOf": [{"type": "object", "required": ["id", "name", "type", "default", "min", "max"], "additionalProperties": false, "properties": {"id": {"$ref": "#/$defs/variable"}, "name": {"$ref": "#/$defs/name"}, "type": {"const": "number"}, "default": {"type": "number"}, "min": {"type": "number"}, "max": {"type": "number"}, "step": {"type": "number"}, "unit": {"enum": ["mm", "degrees", "none"]}}}, {"type": "object", "required": ["id", "name", "type", "default"], "additionalProperties": false, "properties": {"id": {"$ref": "#/$defs/variable"}, "name": {"$ref": "#/$defs/name"}, "type": {"const": "switch"}, "default": {"type": "boolean"}}}, {"type": "object", "required": ["id", "name", "type", "default", "options"], "additionalProperties": false, "properties": {"id": {"$ref": "#/$defs/variable"}, "name": {"$ref": "#/$defs/name"}, "type": {"const": "choice"}, "default": {"$ref": "#/$defs/id"}, "options": {"type": "array", "items": {"type": "object", "required": ["id", "name"], "additionalProperties": false, "properties": {"id": {"$ref": "#/$defs/id"}, "name": {"$ref": "#/$defs/name"}}}, "minItems": 2, "maxItems": 20}}}]},
    "surface": {"type": "object", "required": ["id"], "additionalProperties": false, "properties": {"id": {"type": "string", "maxLength": 80}, "name": {"$ref": "#/$defs/name"}, "material": {"enum": ["wood", "lacquer", "paint", "plastic", "metal", "metal-painted", "glass", "glass-frosted", "mirror", "fabric", "fabric-sheer", "leather", "wicker", "carpet", "paper", "paper-crinkled", "cork", "marble", "granite", "concrete", "tiles-terrazzo", "ceramic", "screen", "rubber", "wax", "water", "soil", "foliage", "bark"]}, "color": {"$ref": "#/$defs/color"}, "settings": {"type": "object", "additionalProperties": {"type": "string"}}, "turnGrain": {"type": "boolean"}, "glows": {"type": "boolean"}}},
    "outline": {"anyOf": [{"type": "array", "items": {"type": "array", "items": {"$ref": "#/$defs/num"}, "minItems": 2, "maxItems": 3}, "minItems": 3, "maxItems": 200}, {"type": "object", "required": ["rectangle"], "additionalProperties": false, "properties": {"rectangle": {"type": "array", "items": {"$ref": "#/$defs/num"}, "minItems": 2, "maxItems": 2}, "round": {"$ref": "#/$defs/num"}}}, {"type": "object", "required": ["ellipse"], "additionalProperties": false, "properties": {"ellipse": {"type": "array", "items": {"$ref": "#/$defs/num"}, "minItems": 2, "maxItems": 2}}}]},
    "opens": {"oneOf": [{"type": "object", "required": ["how", "at", "angle", "share"], "additionalProperties": false, "properties": {"how": {"enum": ["turns", "tips"]}, "at": {"$ref": "#/$defs/vec"}, "angle": {"$ref": "#/$defs/num"}, "share": {"$ref": "#/$defs/num"}}}, {"type": "object", "required": ["how", "by", "share"], "additionalProperties": false, "properties": {"how": {"const": "slides"}, "by": {"$ref": "#/$defs/vec"}, "share": {"$ref": "#/$defs/num"}}}]},
    "plan": {"oneOf": [{"type": "object", "required": ["draw", "size"], "additionalProperties": false, "properties": {"draw": {"const": "rectangle"}, "style": {"enum": ["outline", "soft", "line", "hidden"]}, "if": {"$ref": "#/$defs/num"}, "note": {"type": "string", "maxLength": 200}, "at": {"type": "array", "items": {"$ref": "#/$defs/num"}, "minItems": 2, "maxItems": 2}, "size": {"type": "array", "items": {"$ref": "#/$defs/num"}, "minItems": 2, "maxItems": 2}, "round": {"$ref": "#/$defs/num"}}}, {"type": "object", "required": ["draw", "size"], "additionalProperties": false, "properties": {"draw": {"const": "ellipse"}, "style": {"enum": ["outline", "soft", "line", "hidden"]}, "if": {"$ref": "#/$defs/num"}, "note": {"type": "string", "maxLength": 200}, "at": {"type": "array", "items": {"$ref": "#/$defs/num"}, "minItems": 2, "maxItems": 2}, "size": {"type": "array", "items": {"$ref": "#/$defs/num"}, "minItems": 2, "maxItems": 2}}}, {"type": "object", "required": ["draw", "points"], "additionalProperties": false, "properties": {"draw": {"const": "line"}, "style": {"enum": ["outline", "soft", "line", "hidden"]}, "if": {"$ref": "#/$defs/num"}, "note": {"type": "string", "maxLength": 200}, "points": {"type": "array", "items": {"type": "array", "items": {"$ref": "#/$defs/num"}, "minItems": 2, "maxItems": 2}, "minItems": 2, "maxItems": 200}, "closed": {"type": "boolean"}}}]},
    "shape": {"oneOf": [{"type": "object", "required": ["shape", "surface", "size"], "additionalProperties": false, "properties": {"shape": {"const": "box"}, "surface": {"$ref": "#/$defs/id"}, "if": {"$ref": "#/$defs/num"}, "note": {"type": "string", "maxLength": 200}, "at": {"$ref": "#/$defs/vec"}, "turn": {"$ref": "#/$defs/num"}, "tilt": {"$ref": "#/$defs/num"}, "roll": {"$ref": "#/$defs/num"}, "size": {"$ref": "#/$defs/vec"}, "round": {"$ref": "#/$defs/num"}}}, {"type": "object", "required": ["shape", "surface", "size"], "additionalProperties": false, "properties": {"shape": {"const": "cushion"}, "surface": {"$ref": "#/$defs/id"}, "if": {"$ref": "#/$defs/num"}, "note": {"type": "string", "maxLength": 200}, "at": {"$ref": "#/$defs/vec"}, "turn": {"$ref": "#/$defs/num"}, "tilt": {"$ref": "#/$defs/num"}, "roll": {"$ref": "#/$defs/num"}, "size": {"$ref": "#/$defs/vec"}, "round": {"$ref": "#/$defs/num"}, "crown": {"$ref": "#/$defs/num"}}}, {"type": "object", "required": ["shape", "surface", "radius", "height"], "additionalProperties": false, "properties": {"shape": {"const": "cylinder"}, "surface": {"$ref": "#/$defs/id"}, "if": {"$ref": "#/$defs/num"}, "note": {"type": "string", "maxLength": 200}, "at": {"$ref": "#/$defs/vec"}, "turn": {"$ref": "#/$defs/num"}, "tilt": {"$ref": "#/$defs/num"}, "roll": {"$ref": "#/$defs/num"}, "radius": {"$ref": "#/$defs/num"}, "topRadius": {"$ref": "#/$defs/num"}, "height": {"$ref": "#/$defs/num"}, "round": {"$ref": "#/$defs/num"}, "oval": {"$ref": "#/$defs/num"}}}, {"type": "object", "required": ["shape", "surface", "size"], "additionalProperties": false, "properties": {"shape": {"const": "ball"}, "surface": {"$ref": "#/$defs/id"}, "if": {"$ref": "#/$defs/num"}, "note": {"type": "string", "maxLength": 200}, "at": {"$ref": "#/$defs/vec"}, "turn": {"$ref": "#/$defs/num"}, "tilt": {"$ref": "#/$defs/num"}, "roll": {"$ref": "#/$defs/num"}, "size": {"$ref": "#/$defs/vec"}}}, {"type": "object", "required": ["shape", "surface", "profile"], "additionalProperties": false, "properties": {"shape": {"const": "turned"}, "surface": {"$ref": "#/$defs/id"}, "if": {"$ref": "#/$defs/num"}, "note": {"type": "string", "maxLength": 200}, "at": {"$ref": "#/$defs/vec"}, "turn": {"$ref": "#/$defs/num"}, "tilt": {"$ref": "#/$defs/num"}, "roll": {"$ref": "#/$defs/num"}, "profile": {"type": "array", "items": {"type": "array", "items": {"$ref": "#/$defs/num"}, "minItems": 2, "maxItems": 2}, "minItems": 2, "maxItems": 200}, "smooth": {"type": "boolean"}, "oval": {"$ref": "#/$defs/num"}}}, {"type": "object", "required": ["shape", "surface", "outline", "thickness"], "additionalProperties": false, "properties": {"shape": {"const": "extruded"}, "surface": {"$ref": "#/$defs/id"}, "if": {"$ref": "#/$defs/num"}, "note": {"type": "string", "maxLength": 200}, "at": {"$ref": "#/$defs/vec"}, "turn": {"$ref": "#/$defs/num"}, "tilt": {"$ref": "#/$defs/num"}, "roll": {"$ref": "#/$defs/num"}, "outline": {"$ref": "#/$defs/outline"}, "thickness": {"$ref": "#/$defs/num"}, "faces": {"enum": ["up", "front", "side"]}, "holes": {"type": "array", "items": {"$ref": "#/$defs/outline"}, "maxItems": 20}, "round": {"$ref": "#/$defs/num"}}}, {"type": "object", "required": ["shape", "surface", "path"], "additionalProperties": false, "properties": {"shape": {"const": "tube"}, "surface": {"$ref": "#/$defs/id"}, "if": {"$ref": "#/$defs/num"}, "note": {"type": "string", "maxLength": 200}, "path": {"type": "array", "items": {"$ref": "#/$defs/vec"}, "minItems": 2, "maxItems": 200}, "radius": {"$ref": "#/$defs/num"}, "bar": {"type": "array", "items": {"$ref": "#/$defs/num"}, "minItems": 2, "maxItems": 2}, "bend": {"$ref": "#/$defs/num"}, "closed": {"type": "boolean"}}, "oneOf": [{"required": ["radius"]}, {"required": ["bar"]}]}, {"type": "object", "required": ["shape", "surface", "from", "to", "radius"], "additionalProperties": false, "properties": {"shape": {"const": "leg"}, "surface": {"$ref": "#/$defs/id"}, "if": {"$ref": "#/$defs/num"}, "note": {"type": "string", "maxLength": 200}, "from": {"$ref": "#/$defs/vec"}, "to": {"$ref": "#/$defs/vec"}, "radius": {"$ref": "#/$defs/num"}, "endRadius": {"$ref": "#/$defs/num"}, "square": {"type": "boolean"}}}, {"type": "object", "required": ["shape", "shapes"], "additionalProperties": false, "properties": {"shape": {"const": "group"}, "if": {"$ref": "#/$defs/num"}, "note": {"type": "string", "maxLength": 200}, "at": {"$ref": "#/$defs/vec"}, "turn": {"$ref": "#/$defs/num"}, "tilt": {"$ref": "#/$defs/num"}, "roll": {"$ref": "#/$defs/num"}, "shapes": {"type": "array", "items": {"$ref": "#/$defs/shape"}, "minItems": 1, "maxItems": 400}, "opens": {"$ref": "#/$defs/opens"}}}, {"type": "object", "required": ["shape", "across", "shapes"], "additionalProperties": false, "properties": {"shape": {"const": "mirror"}, "if": {"$ref": "#/$defs/num"}, "note": {"type": "string", "maxLength": 200}, "across": {"enum": ["x", "z", "xz"]}, "shapes": {"type": "array", "items": {"$ref": "#/$defs/shape"}, "minItems": 1, "maxItems": 400}}}, {"type": "object", "required": ["shape", "count", "shapes"], "additionalProperties": false, "properties": {"shape": {"const": "repeat"}, "if": {"$ref": "#/$defs/num"}, "note": {"type": "string", "maxLength": 200}, "count": {"$ref": "#/$defs/num"}, "step": {"$ref": "#/$defs/vec"}, "turn": {"$ref": "#/$defs/num"}, "index": {"$ref": "#/$defs/variable"}, "shapes": {"type": "array", "items": {"$ref": "#/$defs/shape"}, "minItems": 1, "maxItems": 400}}}]}
  }
}
```
