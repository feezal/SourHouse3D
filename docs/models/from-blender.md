# From Blender

SourHouse3D reads GLB files. It does not read `.blend` files: they are Blender's own and change with its versions. A usual export already gives a good piece. Other 3D programs work the same way as long as they write GLB (glTF 2.0, binary).

## Before the export

- **Real size.** One Blender unit is one metre. The unit Blender *shows* lengths in (*Scene > Units*) does not change the file.
- **It stands upright, and its front looks along −Y**, the side that *View > Viewpoint > Front* shows. Where it stands does not matter.
- **One material for each thing somebody may want to recolour**, with a clear name: "Seat", "Legs". These names are what people see.
- **Up to 20 000 triangles.** A house has hundreds of pieces. The modifier *Decimate* helps.
- Procedural materials do not arrive: bake them into a picture first.

Not needed: applying scale and rotation, joining objects, moving the origin of the whole piece.

## What more it can do

| You want | In Blender |
|---|---|
| glass | a material with an alpha below 1, or with transmission |
| something that glows, and light from it | a material with emission |
| a lamp at a certain place | a point or spot light in the scene, and *Punctual Lights* in the export |
| a door | an object of its own, closed, its origin at the hinge (*Object > Set Origin*), named `turns_100_door`: 100 degrees clockwise seen from above. Hinged on the right: `turns_-100_door` |
| a flap | origin at the hinge, `tips_-90_flap` (hinged below, falls to the front) or `tips_90_flap` (hinged above, swings up) |
| a drawer | `slides_350_drawer`: 350 mm to the front |
| your own symbol on the floor plan | an object named `plan`. It is not shown, its outline from above is the symbol |

Everything that moves is opened together with one setting, "Open". Instead of the name an object may have a custom property `turns`, `tips` or `slides` with the number (then tick *Custom Properties* in the export).

## The export

*File > Export > glTF 2.0*: format *glTF Binary (.glb)*, *Limit to: Visible Objects*, *+Y Up* ticked, *Apply Modifiers* ticked, *Compression* off. Then drop the file onto SourHouse3D.

Or run [blender-export.py](blender-export.py) in the *Scripting* tab: it measures and counts, warns, exports with these settings and writes a whole package with names, author and licence. The script was run with Blender 5.2; older versions were not tried.

## What arrives and what does not

- **Pictures:** the picture of the colour (PNG or JPEG), up to 4096 pixels, shown at up to 512. Those for bumps, roughness, metal and glow are left out. In the exports of SourHouse3D (feezal, GLB, Sweet Home 3D) such a surface has the average colour of its picture.
- **Animations, bones, shape keys, painted corners, further scenes** are left out. Apply the armature modifier if a pose has to stay.
- **Size:** a GLB is stretched as a whole when it is resized, so legs get thicker as well. In a package `keep` protects the ends of a side (see [for-ai.md](for-ai.md)). What should get more shelves when it grows is better described as a recipe.

## When something is wrong

| | |
|---|---|
| "it is compressed" | turn *Compression* off in the export |
| "larger than 20 metres", "a few millimetres" | the scene is in another unit: scale the model so that one unit is a metre |
| it lies on its back | tick *+Y Up*; if it is ticked, stand the model upright (Z up) in Blender |
| it shows its back | turn it by 180° in Blender: the front looks along −Y |
| everything is one colour | the material is procedural: bake it, or give it a plain base colour |
| the house gets slow | fewer triangles |

`npx sourhouse3d --check-model chair.glb --picture chair.png` says the same on the command line, with a picture.
