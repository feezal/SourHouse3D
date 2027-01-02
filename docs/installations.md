# Building services: pipes, hoses, cables, and what runs in them

A house can have what usually hides in its walls: electricity, water, gas and heating, network, ventilation, and the watering of the garden. You draw the lines and put down the devices; the program shows how they hang together.
German labels are in parentheses.

![The flow view of the garden: the house is pale, the hose from the tap to the valve box and the pipes in the ground stand out, and two sprinklers water the lawn](images/installations-garden.jpg)

## Look at it first

Open the example house (*File → Example house*, *Datei → Beispielhaus*; the button with the folder). It looks like any other house, because **pipes and cables are out of sight until you ask for them**.

1. Rest the pointer on the button with the pipes in the storey bar (*Haustechnik*), or tap it on a phone. A card slides out with a row per category.
2. In the row *Watering & pool* (*Bewässerung & Pool*) press **Flow** (*Fluss*). The house pales and the watering stands out, also in the ground.
3. Nothing runs yet. The line above the drawing says why: the tap is shut. Press **Open** (*Öffnen*) there, or click the tap itself. Now the back lawn is watered.
4. The other two valves are in the panel of the valve box: click the box and switch them on.

`Esc` ends the flow view.

## Show and hide

| | Pipes and cables | Devices |
| --- | --- | --- |
| At first | hidden | shown |
| All at once | `Shift+T`, or a click on the button in the storey bar | |
| One category | the left eye in its row | the right eye in its row |

The card also says how many metres of line and how many devices the house has. What is hidden is not in the plan you print either; the files of the house (project, feezal, GLB, Sweet Home 3D) always have everything.

## Put down the devices

They are in the catalogue under **Building services** (*Haustechnik*), in real sizes: service head, meters, distribution board, inverter; water entry, filter, valves; boiler, manifold, pump; router, switch, access point; tap, valve box, sprinklers; skimmer, pool pump, sand filter, nutrient tank.
What hangs on a wall takes the wall by itself, and a valve box or a pop-up sprinkler sits in the lawn.

A sprinkler shows on the plan what it wets. Pull at the edge of that area, or type the reach. Water does not go through the house.

## Draw a line

![A cable on two walls of a room in 3D with its lengths and heights as numbers](images/installations-line.jpg)

**The shortest way to connect two things:** click the first one, press **Connect a line** (*Leitung anschließen*) in its panel, or the name of the connection when it has several, and click the second one.

Or press `L` or take **Line** (*Leitung*) on the left and choose what it is: a hose, a water pipe, a power cable. Then click by click, in the plan or in 3D:

- **Begin and end at a device.** Near one its connections light up and the line snaps to them. Move the device later and the line follows.
- **Type while you draw.** Digits are the length of the piece, `Tab` goes to the height, `H` offers the usual heights. `Enter` or a double click ends the line, `Esc` takes back a point.
- **In 3D it stays on what you point at:** up the wall, round the corner, under the ceiling. `I` changes between *On the wall* (*Auf der Wand*) and *In the wall* (*In der Wand*).
- **Another height** is an upright piece. A line can also begin on another line: that is a branch.

**From the cellar to the upper floor:** draw to the place where it goes up, then press `Page up` (*Bild auf*) or choose the next storey in the storey bar, with the line still in your hand. It goes through the ceiling and on from there. Do that once for
each storey. `D` or **Through** (*Hindurch*) goes straight through what you point at, a wall for example; on a phone the buttons are at the bottom of the screen.

**Afterwards** click the line: every length, every height, and the distance to the corner and the ceiling can be clicked and typed. Pull at a point or a piece to lay it somewhere else; a click on the line adds a point. When you pull at a wall or change the
height of a storey, the lines on it go along.

Or let the assistant do it: "Lay a hose from the garden tap to the sprinkler and connect it."

## The flow view

![The flow view of the network: from the street over the router to the television, and through the air to the laptop](images/installations-network.jpg)

`Shift+F` goes from one category to the next. Marks run along every line that carries something, from what gives (the service head, the sun, the water entry) to what takes. Taps and valves are switched with a click.

When nothing runs, the line above the drawing says what is missing:

| It says | What to do |
| --- | --- |
| something is shut or off | the button beside it opens it |
| *No lines yet* | draw some; devices alone carry nothing |
| *A tap or a pump is missing*, and the like | nothing gives: put down what the medium comes from |
| *The lines are not joined all the way yet* | an end hangs in the air: select the line and pull its end onto the connection |
| *Nothing is connected at the end of the lines yet* | put a device there |

**It is a picture, not a calculation.** It shows whether there is an open way, as you have drawn it. It knows nothing of pressure, amounts, cross-sections or regulations, and is no plan for an electrician or a plumber to work from without checking.

## What goes out

- **Material list** (*Materialliste als CSV*) in the *File* menu: the metres of every sort of pipe and cable, rounded up to 10 cm, and the number of devices. Add something for waste and fittings yourself.
- **For [feezal](https://github.com/feezal/feezal):** the 3D house for feezal says where each line runs and what it joins, and what each meter, valve, pump, tank and sprinkler is, so that real values can be shown there. [The format](feezal-format.md#installations)
- **GLB and Sweet Home 3D:** the lines are in them as tubes.
