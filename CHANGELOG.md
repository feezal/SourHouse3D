# Changelog

What changes for those who use SourHouse3D, newest first. How versions are counted: [docs/releasing.md](docs/releasing.md).

## 1.0.0-dev.0 (not released yet)

The first version with a number. A development version: the file format may still change, so keep an exported copy of what you care about.

- **An application for Windows, macOS and Linux:** the same program in a window of its own, with real files (`.sourhouse` and `.sourmodel`, double click, recent files), the system's menus, and the
  assistant's key in the system's keyring. It works for itself or connects to your own server. It is not signed yet; the [README](README.md#the-first-start) says how to start it.
- **Houses:** walls, storeys, cellar, rooms with their living area, doors and windows, stairs, and real roofs (gable, hip, half-hip, pyramid, shed, mansard, flat)
  with dormers, roof windows and solar panels. Sloped ceilings follow by themselves. Downpipes are drawn when they are switched on at the roof, and only
  outside on a wall that goes down to the ground or to a lower roof.
- **Walls that hang from the ceiling:** a wall has a lower edge ("Unterkante") at its height and, if it slopes, another one at its end. "Lower edge along the roof" takes both from the roof beside the wall,
  so the cheek of a bay ends in the line of the sloped ceiling. The room goes on under it, the plan draws it dashed, and one walks through where there is head room.
- **Measures:** every length can be clicked and typed, in the plan and in 3D, and is kept to 0.1 mm.
- **Furniture, finishes, garden**, all drawn by the program itself; a walk through the house; daylight by the hour.
- **Modular metal furniture and a desk with a metal frame:** a sideboard, a shelf, a TV bench or a mobile pedestal is one piece. Click a compartment in the front
  view and give it a door, a flap, drawers, glass or a colour of its own; add columns and rows, or leave compartments out for a stepped shelf.
- **Flat-pack furniture in the common sizes of shops**, together under "Flat-pack" at the end of the catalogue's row of groups: a modular sofa, sofa beds and a day
  bed that are pulled out by one switch, a wing chair, a reversible children's bed, a shelf with wire baskets, a toy bench, a picture ledge for pictures of your own,
  a folding table, a nest of tables, a trolley, a clothes rack, toy storage, a folding screen and other small pieces, and many more sizes and looks for beds (with storage below), sofas,
  desks, drawer units, sideboards, shelves, mirrors and boxes.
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
- **Assistant:** builds from words, photos and plans, with an Anthropic API key of your own. It can look things up in another of your houses and take a storey or
  single things over from it ("the attic as in that house"); that other house is never changed.
- **Optional server:** keeps the key, the houses and the conversations for all devices, with a login over OpenID Connect. It now delivers the page too, so no
  web server is needed to try it.
- **On a server of your own:** installation as an npm package with the command `sourhouse3d`, as a systemd service, as a container, or as plain files on any web server.
- The version stands at the end of the menu at the top right, with the licences of everything that is built in.
