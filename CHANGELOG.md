# Changelog

What changes for those who use SourHouse3D, newest first. How versions are counted: [docs/releasing.md](docs/releasing.md).

## 1.0.0-dev.1 (2026-12-31)

The first version for everybody, as an application, on npm and as a container image. A development version: the file format may still change, so keep an exported copy of what you care about.

- **An application for Windows, macOS and Linux:** the same program in a window of its own, with real files (`.sourhouse` and `.sourmodel`, double click, recent files), the system's menus, and the
  assistant's key in the system's keyring. It works for itself or connects to your own server. It is not signed yet; the [README](README.md#the-first-start) says how to start it.
- **Houses:** walls, storeys, cellar, rooms with their living area, doors and windows, stairs, and real roofs (gable, hip, half-hip, pyramid, shed, mansard, flat)
  with dormers, roof windows and solar panels. Sloped ceilings follow by themselves. Downpipes are drawn when they are switched on at the roof, and only
  outside on a wall that goes down to the ground or to a lower roof.
  A stair that comes up at the edge of a terrace or beside the house no longer has a strip of slab hanging over it: the sides of its hole and the edge of the terrace end where the floor does.
- **The outside of a house:** chimney (brick, plaster, slate or sheet metal, with a plate, a hood or open flues; put over a roof it comes out of it, gets sheet metal around it and
  goes along when the roof changes), awning with striped cloth, folding arms and a straight or scalloped valance, glazed porch and terrace roof of slim profiles, satellite dish and
  TV aerial, and snow guards as a property of the roof beside gutters and downpipes. For every shape there is no piece for: a plain block and a cylinder, with a finish for each face.
  The awning goes to feezal in parts that can be moved: bar, cloth and arms, with the numbers to run it in and out.
  A new awning under a low eave starts below it and falls less, instead of cutting through the roof; a height one has given stays.
  The roof of a porch or terrace roof can stand out over its frame, to the left, the right and the front.
  It can also be closed instead of glazed ("Dach: Geschlossen"): a panel nothing shows through, with a finish of its own.
  A garden gate ("Gartentor") for the gap between two fence ends: one or two leaves of upright bars, horizontal slats or a closed panel, with or without posts and lock, in metal or wood. Its leaves
  open, on the plan and in 3D, and go to feezal as parts that turn about their hinges.
  Lounge seats also come on a slim metal frame, with a low table; railings can be closed with solid panels.
- **Refuse bins:** the wheeled bins of 60 to 360 litres and the containers of 660 to 1100 litres in the measures of the standard, coloured by what goes in (residual waste, paper, organic,
  packaging, glass; body and lid apart, and any colour of one's own), with a lid that opens; yellow bags, bottle bank, street container, food caddy and recycling box; from the USA the
  roll-out cart, the round metal can and the front-load dumpster. They are modelled with what one knows them by: the collar and its comb, the lid's skirt and raised field, bar, axle and spoked wheels, ribs, castors with brakes, the folds of a tied bag. The bin store comes in sizes that fit them. The file for feezal says what each bin holds, so that it can show the collection days.
  Wheels are a part of their own there, so a level painted on the bin leaves them dark.
- **Dormers with several windows:** up to eight side by side with plaster between them, spread evenly or each at a place of its own, with its own size, sill, frame, bars and shutter; in a gable
  also above the eaves. What does not fit into the front is built smaller, and the panel says so. **Flared eaves:** the slopes of a gable or hip dormer, or of a whole roof, end flatter
  below, so the gable curves outwards. Verge boards and overhangs of a dormer can be chosen. The assistant can change a dormer that is there.
- **A window goes into a dormer as into a wall:** the window tool sets it into the front, in 3D and on the plan, with the same snapping. It is then clicked, slid, pulled at its sides, sill and head, measured,
  copied and deleted like any other. Where a front is full of evenly spread windows they move together.
- **Walls that hang from the ceiling:** a wall has a lower edge ("Unterkante") at its height and, if it slopes, another one at its end. "Lower edge along the roof" takes both from the roof beside the wall,
  so the cheek of a bay ends in the line of the sloped ceiling. The room goes on under it, the plan draws it dashed, and one walks through where there is head room.
- **The assistant on a phone:** a large house needs less than half of the memory it did, so the phone no longer throws the page away while the assistant looks at it; should that
  happen all the same, the answer goes on by itself. An answer is stopped by holding the button, and the button to send stays clear of the tabs and the keyboard.
- **Empty rooms with one press:** a button in the 3D view beside sun and walk hides the furniture and shows it again; "Furniture" in the view menu is the same switch. What belongs to the house stays
  (chimney, awning, porch, aerials, solar panels, garden gate, wall box, blocks), kitchen, bath and lamps go too, and the light of the lamps stays. It works on foot as well, and nobody bumps into
  what is not there. The plan follows. Whoever takes a new piece of furniture sees it all again.
- **Measures:** every length can be clicked and typed, in the plan and in 3D, and is kept to 0.1 mm.
- **The catalogue is a table of contents:** the tool that was called "Furniture" is the "Catalogue", because cars, plants, chimneys and bins are in it too. Instead of one row of tabs that
  ran out of sight it shows seven areas with their groups at once (Furniture, Kitchen & bath, Light & technology, Decor & house plants, Garden, On the house, Vehicles). A group opens its
  area as one list whose heading stays in sight, with the groups as marks to jump to. A tile says when a piece comes in ready-made sizes. The last eight pieces are first, the catalogue
  opens again where it was (on a phone after every piece), and the roof and garden tools lead to their things. `/` goes to the search, the arrow keys from tile to tile.
- **One search for the catalogue**, in its panel and under `Ctrl+K`: it reads measures ("bed 180" shows every bed that comes in 180, each in that size; "shelf up to 60"), finds things by
  where they hang or go ("wall", "ceiling", "outside", "bath"), by what their group is called and by other words for them ("waste-paper basket", "telly", "pillar"), and no longer by
  the middle of some other word. What is found stands under the name of its group.
- **Furniture, finishes, garden**, all drawn by the program itself; a walk through the house; daylight by the hour.
- **Modular metal furniture and a desk with a metal frame:** a sideboard, a shelf, a TV bench or a mobile pedestal is one piece. Click a compartment in the front
  view and give it a door, a flap, drawers, glass or a colour of its own; add columns and rows, or leave compartments out for a stepped shelf.
- **Flat-pack furniture in the common sizes of shops**, together under "Flat-pack" in the catalogue: a modular sofa, sofa beds and a day
  bed that are pulled out by one switch, a wing chair, a reversible children's bed, a shelf with wire baskets, a toy bench, a picture ledge for pictures of your own,
  a folding table, a nest of tables, a trolley, a clothes rack, toy storage, a folding screen and other small pieces, and many more sizes and looks for beds (with storage below), sofas,
  desks, drawer units, sideboards, shelves, mirrors and boxes.
- **Furniture in the taste of the 1920s to 1960s**, together under "Modern & mid-century" in the catalogue: cantilever chairs with and without arms, a bent
  plywood chair, a swivel chair in leather and metal with a low or a high back, a steel tube armchair, a lounge chair with its footstool, a sofa on slim legs, a day-bed,
  a sideboard with sliding doors, a kidney table, wall shelving on rails, a bed with a wide headboard, and lamps with cone shades and of opal glass. All of them are
  designs of our own of general types; none follows a particular piece of furniture.
- **Four older pieces have a form of their own now:** the shell chair (a folded shell with a slot, on a frame of square wood), the cantilever chair (two skids, legs that lean
  as the back does, a bow as a grip, pads for seat and back), the arc lamp (a rod that bends from a round foot, its shade hanging from the tip) and the one foot in the middle of
  the round and the oval dining table (a turned column on crossed feet). In houses that have them they stand where they stood, in their size and their finishes, and the lamp
  lights the same place; only the form is another.
- **Models from others, or from an AI:** furniture comes as a file (`.sourmodel`), as pasted text or as GLB from Blender, is shown before it is taken, and is then in the
  catalogue of every house. The app has [instructions](docs/models/for-ai.md) to copy into a chat with any AI, `sourhouse3d --check-model` checks a package and draws it,
  and your own models can be passed on with author and licence ([how](docs/models/README.md)). Doors and drawers of a GLB open, by the names of its objects.
- **Add-on sets:** whoever runs the server can add further looks for furniture as files of data; the app fetches them after the login
  ([how](docs/addon-sets.md)).
- **Cars in their real size:** twenty of them, from a small electric car, hatchbacks, saloons and estates through SUVs, an off-roader, a family van, a small bus and a camper
  to sports cars, a roadster and a four-seat convertible with the hood up or down. Each with an outline, mirrors and the reach of its open doors in the plan, so one sees whether
  it fits into the garage; paint, wheels in four designs, glass and seats can be chosen. They are designs of their class with an emblem of their own, not models of a certain make.
- **Wall boxes that charge:** on the wall or on a post, for one car or two, with a cable of 5 or 7.5 m or a socket only. Switch on "Plugged in" ("Eingesteckt") in the panel, or click the plug beside the selected box
  in the plan or in 3D: the cable goes to the nearest electric car or plug-in hybrid, along the floor and around what stands there, and follows when the car or the box is moved. When it is too short,
  the panel says by how much. The light on the box shows free, connected, charging or a fault. Every car can now be electric or a plug-in hybrid ("Drive"), which gives it a charging port;
  cars that are already in a house stay as they are. The export for feezal has the cable in both states and the line it lies on.
- **Bicycles, e-bikes and scooters:** a city bike with a low step-through, a trekking bike, a mountain bike, a road bike, a children's bike with 12 to 24 inch wheels, a city e-bike with
  its battery in the carrier, a trekking e-bike with the battery in its down tube, a folding bike, a cargo bike with a box before the rider, a classic scooter and a modern one;
  and what goes with them: a child trailer, an electric kick scooter, a rack for two to ten bicycles and a hook for the wall. In three frame sizes, on the stand, leaning on a wall or upright;
  with a basket, a child seat and a lock where they belong. The plan shows the handlebar in its true width and the room a leaning bicycle takes. Designs of their kind, not of a make.
- **Wood and metal for doors, windows and garage doors**, and for handles, railings and the boards along the roof's edge: light and dark wood and the usual
  colours come first, by name; every other material and any colour of your own are there too.
- **Your own pictures on the wall:** a photo in the frame, as a poster or on canvas, chosen, dropped, pasted or taken with the phone. It stays on your devices and in your files.
- **Lock the building while furnishing:** the lock beside the storeys, or `Ctrl+Shift+L`. Walls, doors, floors, stairs, roofs and the garden no longer light up and cannot be clicked or moved by accident; furniture, lamps and
  plants are easier to take, and still find the walls. Whoever takes a tool for walls has unlocked it. A setting of the device; panels, undo and the assistant change everything as before.
- **A menu on right click**, or with the menu key, on everything in the plan and in 3D and in the lists. It only doubles what the panels, the tools and the search
  offer, so nothing depends on a right mouse button.
- **Ramps and drives** are sloped areas of their own ("Ramp, drive" in the garden's tools): start at a garage door and pull to the street, as wide as the door, or drag a rectangle. The ends take the
  heights of what lies there: the floor of the garage, the street, the ground. Both heights, the length, the rise in per cent and in degrees and a cross fall can be typed; in 3D both ends can be lifted. The
  sides go straight down to the ground in a finish of their own, and a ramp into the cellar cuts its way through the lawn. Cars and bicycles lean with it, fences and railings drawn along it rise with it, and
  the plan shows an arrow with the rise. Any dry area can be given a slope ("Sloped").
- **A drive that was drawn as a flat roof** begins at the ground and belongs to the garden: it stays when a storey is chosen or the roofs are hidden. "Turn into a ramp" makes a sloped area of it and deletes the
  steps of soil under it; how many, the panel says before.
- **Files:** its own project file, Sweet Home 3D (reads and writes), OBJ and GLB furniture, GLB for feezal and other programs, plans as SVG and PNG;
  a picture or a PDF can be traced.
- **The house in feezal** (6.1.0 or later) has its floors, roofs, shutters and moving parts as drawn: [the format](docs/feezal-format.md).
- **What stands in the house, once more:** the catalogue lists the things of the open house ("In this house"), each with its measures, settings and colours, and a click takes another one just
  like it. The same from a piece itself: "One more" in its panel and in the command search.
- **The catalogue suggests what fits:** with a room selected, its first page begins with things for that room, read from the room's name ("Wohnen, Essen, Kochen" is a living room, a
  dining room and a kitchen; a name that says nothing gets no guess). With a piece selected it shows what goes on the wall above it and pieces like it. The contents stay below.
- **The catalogue on a phone is a sheet from below:** the plan stays in sight above it. A chosen piece folds it to a strip with what is in hand and what was taken last, so the piece is put
  down with a tap and the next one is a tap away; the arrow makes it large for a long list, and the search does that by itself.
- **The assistant knows every thing of the catalogue for less:** its instructions list all of them by group with their sizes, and it looks up colours' slots, settings and ready-made sizes only for
  what it works on, and searches the catalogue the way you do, among your own models too. That is about a third less to read with every request, and the list can grow without the bill
  growing with it. A colour given for a part of a piece is taken without naming its material again.
- **Assistant:** builds from words, photos and plans, with an Anthropic API key of your own. It can look things up in another of your houses and take a storey or
  single things over from it ("the attic as in that house"); that other house is never changed.
- **Optional server:** keeps the key, the houses and the conversations for all devices, with a login over OpenID Connect. It now delivers the page too, so no
  web server is needed to try it.
  Whoever is refused while a large house is still on its way (signed out meanwhile, say) gets the answer now instead of a broken connection.
- **On a server of your own:** installation as an npm package with the command `sourhouse3d`, as a systemd service, as a container, or as plain files on any web server.
- The version stands at the end of the menu at the top right, with the licences of everything that is built in.

## 1.0.0-dev.0 (2026-12-31)

Only on npm: the container image could not be built, so there was no release. The program is the same as in 1.0.0-dev.1.
