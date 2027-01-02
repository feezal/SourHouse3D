# Changelog

What changes for those who use SourHouse3D, newest first. How versions are counted: [docs/releasing.md](docs/releasing.md).

## 1.0.0-beta.2 (2027-01-02)

- **The assistant reads less before each word:** operations it seldom needs (pipes and cables, attic stairs, the look of a stair, copying from another house) it looks up when it needs them. Every conversation gets a little cheaper, and there is
  room for what it will learn about the garden. Your own AI program finds them the same way.
- **Trees and shrubs by species.** 55 kinds that grow in German gardens, from *Felsenbirne* to *Zuckerhutfichte*, each with its own crown, leaves, bark, flowers and fruit; no two in a row are the same. The search finds them by German, English and
  botanical names. They are placed as large as one buys them, the plan shows dashed how large they will be, and *Beim Pflanzen*, *Halb gewachsen* and *Ausgewachsen* set the size. *Wuchsform* makes a *Hochstamm*, a *Spalier*, a *Kopfbaum* or a
  *Dach* of them; trunk, density, flowers and fruit are yours too. The panel tells the botanical name, the place they like and whether they are *giftig*; *Pflanzennamen* under *Ansicht* writes the names on the plan. Older trees stay in your
  houses as they are.
- **The garden in ten years.** Under *Ansicht*, *Pflanzen* shows the garden *Wie gepflanzt*, *In 5 Jahren*, *In 10 Jahren* or *Ausgewachsen*: each plant as large as its species will be by then. It is only a look ahead: no measure changes, the
  status bar says so and brings you back with a click. Gardens with many plants turn smoothly: those far away are drawn with fewer leaves.
- **Conifers, trunks and cut shrubs look like their models:** spruces and firs carry tiers of boughs with light between them, old trunks swell gently at the foot and go on into the crown, balls are round and spirals have body. What is selected gets
  a calm outline instead of one around every leaf.
- **A house with a large garden opens without standing still.** The picture is prepared beside the page, and the plants appear one after the other.
- **Hedges, beds and clipped shrubs.** A hedge has a *Heckenpflanze*, from *Hainbuche* and *Eibe* to a flowering *Blütenhecke, gemischt*, a *Schnitt* (*Kasten*, *Trapez*, *Runde Krone*, *Wellen*, *Freiwachsend*) and its width, and says how many
  plants it needs. A bed gets a *Bepflanzung*: a mix such as *Sonnig und trocken*, or your own species by their share; the plants stand in groups, are counted, and *In einzelne Pflanzen auflösen* makes each one a thing of its own. In the catalogue there
  are fifty perennials, grasses, ferns, bulbs, herbs, vegetables and water plants, eight climbers for wall, *Rankgitter* and *Rosenbogen*, and shrubs cut as ball, cone, pillar, spiral or clouds. The assistant plants hedges and beds too. Hedges and beds
  you have drawn before stay as they are until you choose a species.
- **The ground can slope.** *Garten → Gelände* sets a *Höhenpunkt*: click, type -1,20, and the ground falls from the house to there. A *Höhenlinie* is as high everywhere, a *Geländekante* has a height at each corner, and *Gelände neigen* slopes the
  whole plot in one pull. In 3D heights are pulled up and down. Lawn, beds, paths, fences, hedges, trees and furniture go along, outer walls reach down, and one walks up and down the slope. The plan shows contour lines and how steep it is;
  *Gelände* under *Ansicht* switches them, and each height says whether it is *Gemessen* or *Geschätzt*. The ground is in the exports for feezal, GLB and Sweet Home 3D, and the assistant can set heights.
- **Terraces lie level in the slope.** Paving, decks, pools and ponds lie flat, and the ground beside them is filled up or dug away with a bank (*Böschung 1 : 2*, or whatever one types or pulls). *Im Hang* says *Liegt eben* or *Folgt dem Gelände*, and
  *2 % vom Haus weg* lets the rain run off. *Plateau* makes lawn level, or a hollow. Hints say where a bank is too steep or leans against the house; the plan draws banks with strokes.
- **Garden walls hold the slope, and steps lead up it.** *Garten → Gartenmauer* draws a wall of nine kinds, from *Trockenmauer* over *Gabionen* to *Verputzt*, stone by stone; where it stands the bank ends, and *Mit Mauer halten* puts walls round a
  terrace with one click. Its top goes along with the ground, lies level or goes down in steps. *Gartentreppe* goes from below to above in one pull: the height comes from the ground and the terrace, the number of steps from that, and walls open for
  it. *Sitzmauer* is a low one with a wooden top. Hints tell when a wall needs a structural design or a railing.
- **Gardens may have curves.** Pull the small round handle at a side of a lawn, a bed, a hedge, a fence or a garden wall and it bends; a double click on a corner rounds it, with a radius one can type; a double click on a side adds a corner.
  *Garten → Weg* draws a path along a line: it swings through its bends by itself, opens towards a door, and its paving goes round with it; *Trittsteine* lays single slabs, one a step.
- **Edging and raised beds.** *Einfassung* borders an area with *Kantensteine*, *Stahlband*, *Pflasterzeile*, *Klinker*, *Holzschwellen*, *Holzbretter*, *Findlinge* or *Gabionen*, set piece by piece; where two areas touch there is one border and not two. Every bed
  can be a *Hochbeet* built of the same things, as a rectangle, round the corner, round, or of any shape.
- Columnar conifers look dense from close by, garden steps take the plants of a bed away under them, and a raised bed of dry stone shows stone in its joints.
- **What to order for the garden.** *Mengen* lists areas, base courses, edging, walls, steps, water and plants as they are drawn, with weights and waste; a click on a row shows where it lies. *Als Tabelle* saves a
  CSV, *Drucken* a page with the plan. Paving has a *Nutzung* (*Weg und Terrasse* or *Einfahrt*) and an *Aufbau* whose layers can be typed; densities and depths nobody measured stand under *Annahmen*.
- **Today's garden next to the planned one.** *Bestand festhalten* in *Mengen* records the garden as it is drawn. From then on you plan the new one, and *Bestand | Planung | Vergleich* above the drawing shows either, or what goes, what is new and
  where how much earth is dug off (*Abtrag*) or filled up (*Auftrag*). *Mengen* then also lists the earthworks, firm and loose, with what has to be brought and carted away and how uncertain it is, and *Abbruch und Rückbau*.
  *Geländeschnitt* cuts both grounds open along a line. *Bestand korrigieren* changes today's garden, and the plan where it is still the same. The printed page of quantities now shows the whole plot.
- **Ponds and pools have an inside.** A pond has *Zonen* (*Sumpfzone, Flachwasser, Tiefwasser*) whose widths and depths can be typed, with banks between them. A pool has a *Wassertiefe*, a *Tiefe am anderen Ende*, an *Einstieg*
  (*Ecktreppe, Treppe über die Breite, Römische Treppe, Leiter*), a *Sitzbank*, an *Abdeckung* and a *Sonnendeck* that goes along when the pool is pulled, as wide at each side as you like. The inspector and *Mengen* say how much water
  there is and how much liner. *Bachlauf* lets water run down the slope between stones. Ponds and pools you already have stay as they are.
- **Today's garden from a scan or from photos.** *Höhen aus einem Scan* reads OBJ, GLB, PLY and XYZ files in the browser,
  finds the ground between trees, cars and the house, and shows how many heights it would take, how exact they are and
  where data is missing before you take them; *Hier messen* in *Mengen* names up to three places where one measured
  height makes the amounts of earth most certain; the assistant knows how to rebuild a garden from photos, with every
  height marked as estimated, and asks for the two or three measures that matter most. This is new and has been tried with made-up gardens only: check
  the amounts before you order, and tell us how it does with yours.

## 1.0.0-beta.1 (2027-01-02)

- **Building services: what runs in the walls, under the floor and through the garden.** A house can now have its pipes, hoses and cables, and the things they join: from the service head to the solar panels, from the water meter to the
  sprinkler, from the street to the television. The example house has all of it. [How it works](docs/installations.md)
  - **Drawing:** the tool *Leitung* (`L`) lays hoses, pipes, cables, air ducts and wireless links, click by click, in the plan and in 3D right on walls, floor and ceiling. Lengths and heights are typed. They go round corners by themselves, lie *Auf der Wand*
    or *In der Wand*, go through a wall with *Hindurch* and to the next storey with *Bild auf/ab*. *Leitung anschließen* in the panel of a device begins at its free connection, and a click on the other device joins the two; they stay joined when one is moved. Every length, every height and the distance to corner and ceiling of a
    selected line can be clicked and typed. Pull at a wall or give the storey another height, and the lines on it go along.
  - **Out of sight until you want them:** pipes and cables are hidden at first, devices are shown. The button *Haustechnik* in the storey bar brings them all (`Shift+T`); its card switches lines and devices of each category, and says how many metres and
    devices the house has.
  - **The flow view** (*Fluss* in the same card, `Shift+F` for the next one) lets one category stand out, through walls and ground, while the house pales, and shows what runs as it is drawn: marks move along the lines, sprinklers spray, and a click opens a tap
    or a valve. When nothing runs, the line above the drawing says why. It is a picture of how things hang together, not a calculation.
  - **The catalogue** has an area *Haustechnik* with eighty-five devices for electricity, water, gas and heating, network, garden watering, pool and ventilation, all in real sizes. Sprinklers show on the plan what they wet, as far as the house lets
    them, and one pulls at their reach; router and access point show how far they send. Levers, taps and lids open, and each valve of a box and each channel of a switching actuator has its own switch.
  - **Pool and growing** (*Haustechnik*, group *Pool & Anzucht*): skimmer, inlet, pool pump and sand filter, and for plants a nutrient tank, submersible pump, grow channel and ebb-and-flow table. Skimmer and inlet go into the edge of the pool by
    themselves, a submersible pump to the bottom of its tank, and in the flow view the water runs in a circle as soon as the pump is on. Ventilation ducts end at kitchen hoods and dryers, too.
  - **More for garden, pool, growing and network:** cistern and domestic waterworks, tap timer and distributor, hose cart, drippers and micro-sprayers, rain sensor; an above-ground pool, pool heat pump, solar absorber, salt chlorinator and dosing
    unit; grow tower, grow tent and plant lamp; repeater, server, uninterruptible power supply and satellite multiswitch. Skimmer and inlet stay in the edge of the pool when you move or reshape it, and a pump stays in its tank.
  - **The assistant and your own AI program** lay lines too: "Lege einen Schlauch vom Außenwasserhahn zum Regner und schließe ihn an" is enough. The way goes along the walls or over the ground to the right connection.
  - **A list for the shop:** *Materialliste als CSV* in the file menu has the metres of every sort of pipe and cable and the number of devices, ready for a spreadsheet.
  - **In the exports:** lines are in the GLB and Sweet Home 3D files. The one for feezal also says what each line joins and what the meters, valves, pumps and sprinklers are; their levers, discs and lights are parts of their own there.
- **Glass blocks:** *Tür, Fenster → Glasbausteine* sets square blocks in mortar straight into a wall, without a frame and with nothing to open: a small one beside the cellar stair as well as a partition for the shower, up to the height of the
  wall. An existing window becomes one under *Ausführung → Art* and keeps its place and size. Blocks of 19 × 19, 24 × 24 or 19 × 9.4 cm, clear, wavy or frosted, with any colour of glass and joints. How many there are follows from the opening. A size
  that does not come out even stays as you typed it: the panel says how much more mortar there is at the edges, and offers the nearest sizes that do. Daylight comes through, and in the evening the light of the room. In the plan, the exports and
  for the assistant they are there like every other window; those of a Sweet Home 3D file are recognised by their name.
- **Televisions on and off:** a television is black glass as before, and *Bildschirm an* in its panel, *Einschalten* in its context menu or the assistant switches it on. It then shows a morning at a lake, or a picture of your own (JPEG, PNG, WebP),
  chosen and cropped like those in frames, or simply dropped onto the television in 3D. **An animated GIF moves**, with its own times, up to 20 MB and 4 megapixels; a larger one shows its first picture. In a dark room the screen glows a little.
  Monitor and laptop can do the same. A GIF costs next to nothing: only the screen is drawn anew, and only while one sees it. Is the device set to less motion, the picture stands still until *Trotzdem abspielen*.
  3D files (feezal, GLB, Sweet Home 3D) get the first picture as a still one.
- **Lowered walls leave nothing in the air:** what stands on a wall shelf, imported pictures and curtains go with the wall they hang on. A television with its soundbar and wall lamps stay, and so does a camera or a wall tablet whose cable is shown.
- **Small models on your own machine** (the short set of tools, [docs/mcp.md](docs/mcp.md)) put things where there is room: a free place is no longer one inside another thing, and a table lamp "next to the desk" stands on it.
- **The assistant's pictures** are no longer empty on a computer without a graphics card.
- **Export for feezal:** rooms drawn by hand inside the house no longer count as outdoors, and a bin named "Papiertonne" or "Biotonne" is exported as one. Tilting parts of mirrored things turn the right way.
- **Two new cameras** under *Licht & Technik*, *Schalter & Sensoren*. The *Außenkamera mit Licht* (*Runde Säule* or *Kantige Säule*) hangs on the wall and lights like a lamp; its light is switched and named by itself and goes to feezal as a lamp of its own.
  The *Innenkamera* (*Schlank, drehbar* or *Kompakt*) stands on a shelf, and its head goes in when it shall not look.
- **Hinged shutters** (*Sonnenschutz → Klappläden* at a window, a terrace door or a dormer's window): louvred with panels, louvred, of boards, or of boards with a heart cut out, painted or of wood. They stand open on the wall, closed, or anywhere between,
  and go along with their window. In the file for feezal their leaves are parts that turn. *Sonnenschutz schließen* and *Sonnenschutz öffnen* work on all selected windows at once.
- **A billiard table and table football** in the new group *Spiel & Hobby* under *Möbel*: the *Billardtisch* for pool (7, 8 and 9 ft) or carom (2.10 and 2.84 m), with or without *Kugeln und Queues*; *Platz zum Spielen im Plan zeigen* draws the room a cue needs.
  The *Tischkicker* has two teams whose colours you choose.
- **Clothes rails, coat racks and clothes** under *Garderobe & Flur*: *Kleiderstange für die Wand*, *von der Decke* and *freistehend*, *Garderobenhaken*, *Garderobenpaneel* and *Offene Garderobe*. Jackets, coats, shirts and dresses hang there on hooks and hangers, at the older coat
  racks and in open wardrobes too; *Wie voll* and *Kleidung* say how much and what.
- **A room to train in:** the new group *Fitness* under *Möbel* has treadmill, exercise bike, cross trainer, rowing machine, weight bench, power rack, dumbbell rack, wall bars, punch bag and mat, in real sizes. Treadmill and rowing machine can be stowed away, the barbell loaded, and
  *Platz zum Trainieren im Plan zeigen* draws the room a person needs around a machine.
- **Sliding doors to choose from** in the new group *Schiebetüren* of *Tür, Fenster*: barn door, covered rail, running into the wall, loft door, several leaves for a wide passage, or the front of a niche; plain, panelled, glass, glass with bars, or boards. When there is too little wall beside
  the door, the panel says so with both measures. Doors you already have stay as they are.
- **Rooms from photos come tidied up:** the assistant leaves out what lies or stands about, such as a box in the living room, bags or laundry; what has its sensible place stays. Ask for it, and it builds the rest too.
- **For a garden party** under *Garten*: *Faltpavillon*, *Partyzelt*, *Gartenpavillon* and *Holzpavillon*, and the *Bierzeltgarnitur* with *Bierbank* and *Party-Stehtisch*. The tents take a wall on each side (*Geschlossen*, *Mit Fenster*, *Mit Eingang*) and say how high one can walk through.
- **The lock has three steps:** *Aus*, *Gebäude* (as before: walls, doors, floors, stairs, roofs and garden stay put, furniture can be moved) and *Alles*, with which one only looks, in the plan and in 3D, and nothing is selected, moved or changed by mistake. On a phone *Alles* is the default until you
  unlock it with the padlock beside the storeys.
- **Musical instruments** in a group of their own, *Musikinstrumente*: *Schlagzeug* (*Standard* or *Kompakt*, left-handed too), *Kontrabass* and *Cello* (on the stand, leaning on the wall or on the side, in four sizes), *Trompete*, *Posaune* and *Didgeridoo* (standing, lying or on the wall), and a
  *Notenständer*. Wood can be varnished now (*Glanz*).
- **Roofs that fit their walls:** a roof that floats above its walls says so in its panel, and *Wände ans Dach anschließen* takes the walls up to it. A lean-to roof with a notch, a step or a bay on its low side is one plane now. The assistant is told about gaps, walls through the
  tiles and blocked doors, can roof narrow strips, and hears the true reason when an outline cannot work.
- Fixed: a room lost a corner when a partition ended exactly on the joint of two outer walls; a leaf of a sliding window hung in the air after the number of leaves was changed.
- **Roof terraces:** *Dachterrasse anlegen* makes the roof of an annexe a terrace with floor and railing (bars, glass or parapet), or only a part of it that ends beside a door or a dormer; *Früheres Dach zurückholen* undoes it. A dormer can have a door that leads out, and *Dacheinschnitt* cuts a
  loggia into a slope. The assistant does all of this in one call and replaces a roof that was pieced together.

## 1.0.0-beta.0 (2026-12-31)

The first beta: walls, storeys, real roofs with sloped ceilings, stairs, furniture and the garden, exact enough for a plan to scale and quick enough to have a house standing in a minute.
It is believed to be ready for everybody, and wants to be tried. The file format may still change: keep an exported copy of what you care about.
[Install it](README.md#install-it) · [Auf Deutsch](README.de.md)

New since the last development version:

- **Your own AI program works on the open house (desktop application):** Claude, ChatGPT, LM Studio with a local model and others can read, build and look, without an API key. Under *File → Your own AI program …* you switch it on, add a
  program and copy its finished set-up; for Claude Desktop there is a package to double-click. It is off until then, answers only on your computer and only with a key, and for each program you say whether it may change the house. Every
  change is one step that *Undo* takes back. [How it works](docs/mcp.md)
- **3D mouse:** a controller with a cap that is pushed, lifted, tilted and twisted moves the house in 3D with one hand while the other one draws, pulls or selects. The harder the push, the faster it goes, and slower the nearer one is. On foot it
  walks, sidesteps, turns and looks up and down; in the plan alone it moves and zooms the drawing. Its two buttons show the house, and begin and end the walk. Speed, each direction and the buttons can be changed: menu "⋮" at the top right → *3D mouse*,
  which is there once the browser has seen one (move the cap or press a button once). It needs a browser that shows it as a gamepad with six axes, and usually the driver of its maker.
- **Walls in the way sink in steps:** a new button in the storey bar, beside the one for the furniture, shows the walls at full height, lowers those between you and the rooms by half (to 1.20 m), or down to the floor as before; Shift+W does the
  same. *Ansicht → Wände* has the same steps, *Volle Höhe*, *Halb abgesenkt* and *Ganz abgesenkt* (this was *Automatisch*), and still *Alle geschnitten*. With the whole house closed the button opens the storey as well. What hangs on a wall
  goes with it as soon as most of it would hang in the air.
- **Walls before rooms drawn by hand** give way like all others. Before, they stayed up while their neighbours sank, for example in an imported house.
- **Folding attic stair:** *Treppe → Bodentreppe* hangs a hatch into the ceiling, in the middle of a hallway by itself, and the opening above comes with it. A button folds the ladder out onto the floor or up into the ceiling, and one sees it move.
  The size of the hatch, the angle of the ladder and the distances are typed as everywhere; a handrail, a guard rail round the hatch, and the materials of ladder, lid and frame can be chosen. On foot one climbs it when it is out and walks under it
  when it is up. The panel says when the ladder meets a wall, stands before a door, or ends where there is too little headroom.
- **Roof windows in the attic:** a window in a roof that belongs to the storey below is now drawn, taken and measured on the plan of the attic too, and its sill counts from the floor there. Where roofs run into each other it goes into the one that is on top.
  The panel has its usual sizes, how far it is open, and how the opening goes through the roof; new ones go square through the slope, those of older houses stay as they were.
- **Roof windows from inside:** the sloped ceiling of a room was closed where a roof window is. Now one sees out, and the light comes in.
- **Dachluke:** a small hatch of sheet metal with one pane for a cold attic, hinged at the top, on the left or on the right.
- **Assistant, attics:** it can hang, change, open and close attic stairs, and change roof windows that are there.
- **Walls under a roof:** inner walls no longer run up through the storey above when a room beside them is not closed or a thin facing stands before them.
- **Dormers close to the facade:** the outer wall ends below the windows as a parapet instead of standing behind the panes.
- **Assistant:** a wall it gives a height is cut by the roof and does not stick out of the tiles; one that is meant to (a fire wall) still can, and it is told where and by how much. It can paint the part of a long wall
  that belongs to one room, says when a room is lost because a wall was taken away or moved, and can name the walls it draws.
- **Storeys lifted apart:** a roof that lies over several storeys is cut level at the floor of each of them, like a model in layers. The eaves with gutters, dormer fronts and windows stay with the storey they belong to, the top goes
  up with the attic, and high gable walls are cut in the same way. Chimney, aerial, solar panels and roof windows stay whole and go with the piece they are on. So one looks into every storey. A low roof beside the house stays
  as it is. Handles, measures and the pointer fit each piece.
- **The assistant on a phone, once more:** a long conversation about a large house needs much less memory. The patterns of the finishes are kept once instead of twice and share their relief, reflections are no finer
  than the screen can show, what is said goes out in pieces instead of as one long text, and while the chat is in front the 3D view gives back what only its next picture needs. Should the page be loaded anew all
  the same in the middle of an answer, the answer goes on as before, and now it says so. The time shown under an answer counts all its stretches, without the pauses.
- **A long conversation opens lighter:** of the assistant's pictures only those on the screen and near it are read, as small ones; a tap shows one in full as before. When a phone has loaded the page anew by itself soon after
  its start, it begins with the conversation alone and says so: nothing goes on by itself, and 3D is built when it is tapped. An answer that was cut off that way goes on by itself once, not three times.
- **3D after a pause:** when the graphics card had forgotten the pictures of a page in the background, the house came back too dark, without the light from all around. Now it comes back as it was.
- **Roof switched off:** only the slopes go, with what lies on them. The fronts, cheeks and windows of the dormers stay with their storey, and give way or are cut together with the outer wall under them. With a storey chosen that has another one
  above it, they end level at the floor of that, and so do high gable walls and inner walls; the gable over it belongs to the storey above.
- **Roof shown, one storey chosen:** a storey that has another one above it under the same roof now shows its own piece of that roof: the lower slopes with eaves, gutters and dormer fronts, cut level at the next floor, so one looks into the rooms from
  above. Before, only the roofs of the dormers stood there. With the attic chosen the whole roof is there, and gives way as soon as one works in the attic.
- **Roof see-through:** between shown and hidden there is a third state. The slopes are a light tint and their edges fine lines, so one sees how the roof lies over the rooms and still looks into them; the fronts and windows of dormers stay
  solid, gutters and what stands on the roof are out of the way. A click goes through to the room. The roof's button in the storey bar and Shift+D go from shown to see-through to hidden, and "Ansicht" offers all three.
- **Hiding the furniture:** the button is now in the storey bar, where the roof is switched too, instead of in the corner of the 3D view; so it is also there when only the plan is shown. The folded bar shows it while the
  furniture is hidden.
- **A house opens whole:** after loading the page and after opening another house one sees it from outside with its roof, all of it. Before, the storey and the switched off roof of the last time came back. What is changed on
  another device or by the assistant leaves the view as it is.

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
