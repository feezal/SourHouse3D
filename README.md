<p align="right"><a href="README.de.md"><img alt="" src="docs/images/flag-de.svg" width="20" height="12"> Deutsch</a></p>

# SourHouse3D

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/header-dark.jpg">
  <img alt="SourHouse3D. Model your own house: exact as a plan, quick as a game. A lemon with a dry look holds a folding rule bent into a house; beside it the example house in 3D with its roof off." src="docs/images/header-light.jpg" width="830">
</picture>

Model your own house on your computer: walls, storeys, real roofs with sloped ceilings, stairs, furniture and the garden. Exact enough to draw a floor
plan to scale, quick enough to have a house standing in a minute.

![The example house: the ground floor as a plan with its measures, and beside it in 3D](docs/images/example-plan-and-3d.jpg)

If you like, an assistant builds with you, from words, photos of a room or a house, or a scanned plan. It is Claude, used with an Anthropic API key of your own, and it is off
until you enter one. Or let [an AI program you already have](docs/mcp.md) work on the open house: Claude, ChatGPT, or a model on your own machine. And if your home is a smart one, the finished house can go to [feezal](https://github.com/feezal/feezal), where its lamps, blinds and doors come to life.

What runs in the walls has its place too: [pipes, cables and the watering of the garden](docs/installations.md), out of sight until you ask for them.

And the garden can be planned, not only drawn: slopes, garden walls and steps, beds and trees as they will be in ten years, ponds and pools, with a list of what to order and how much earth has to be moved.

No account, no cloud: without an AI nothing leaves your computer. [What the assistant sends](#privacy)

**This is a beta.** The file format may still change; keep an exported copy of anything you care about. [What is new](CHANGELOG.md)

## Install it

Download the file for your computer from the [releases page](https://github.com/feezal/SourHouse3D/releases):

| Your computer | File |
| --- | --- |
| **Windows** 10 or 11 | `SourHouse3D-Setup-<version>.exe` |
| Windows, without installing anything | `SourHouse3D-<version>-portable-x64.exe`, or `SourHouse3D-<version>-portable-arm64.exe` for a computer with a Snapdragon processor |
| **macOS** 13 or later, any Mac | `SourHouse3D-<version>-universal.dmg` (or `SourHouse3D-<version>-universal-mac.zip`) |
| **Linux:** Debian, Ubuntu, Mint | `sourhouse3d_<version>_amd64.deb`, on ARM `sourhouse3d_<version>_arm64.deb` |
| **Linux:** any other | `SourHouse3D-<version>-x86_64.AppImage`, on ARM `SourHouse3D-<version>-arm64.AppImage` |

`SourHouse3D-<version>.mcpb` is no program of its own: it connects Claude Desktop, and the application has it with it ([your own AI program](docs/mcp.md)).

On npm, or looking for Docker? That is [the server for your home network](#on-a-server-of-your-own), and not needed for drawing a house.

It needs a graphics card; the one built into any computer of the last ten years will do. Without one it still works, but slowly.

### The first start

The files are not signed with a paid certificate yet, so Windows and macOS warn you, once. Only go on with a file you got from the page above.

- **Windows** says "Windows protected your PC": click **More info**, then **Run anyway**. If the browser already holds the file back, choose **Keep** in its list of downloads.
- **macOS:** open the `.dmg` and drag SourHouse3D onto *Applications*. Start it there; macOS says that it could not verify it: click **Done**. Then open **System Settings → Privacy &
  Security**, scroll down to the line about SourHouse3D and click **Open Anyway**. (On macOS 13 and 14 it is enough to right-click the application and choose **Open**.)
- **Linux, .deb:** `sudo apt install ./sourhouse3d_<version>_amd64.deb`. **AppImage:** allow it to be run (in the file's properties, or `chmod +x`) and double-click it.

A new version is installed the same way, over the old one. Your houses stay.

### Your houses and their files

A house is kept in the application, under *My houses*, and saves itself as you build. A `.sourhouse` file is a copy that you keep, back up or send to somebody: `Ctrl+S`
(`⌘S`) writes it, and a double click opens it. Files of Sweet Home 3D (`.sh3d`) can be opened too. [More about it](docs/desktop.md)

## Why run a server of your own?

You do not need one. But with it, **your phone becomes part of it**:

- **Walk through the house with the phone.** Take photos in the chat, say what is to happen, and the assistant works them into the house. Then go on at the computer, in the same conversation.
- **The same houses on every device**, in the browser or in the desktop application, which connects to your server (*File → Your own server …*).
- **Houses, conversations and the assistant's key stay on a machine of your own**; the key never goes back to a browser.
- **A login for the family**, if you have an OpenID Connect provider such as authentik. Everybody who may sign in sees and changes all houses.
<!-- Turn this into a sentence like the ones above when the import is there: -->
- *Planned: rooms scanned with the phone's LiDAR.*

It takes a machine that is always on, an Anthropic API key for the assistant, and a phone that reaches the server. At home its plain address in your network will do; from outside, use
HTTPS and the login. How to set it up: [npm, Docker or a service](#on-a-server-of-your-own).

## First steps

1. The first card offers an example house. Or drag a rectangle, type its width, `Tab`, its depth, `Enter`: outer walls, storeys and roof are there.
2. Pull at whatever you want to change: walls, eaves, the ridge.
3. Click any number, in the plan or in 3D, and type the right one. What you type is what is kept, to 0.1 mm. `3,8+0,365` and `4m20` work too.

What may surprise you:

- **Changes think along.** Make one wall longer and the opposite wall, the partitions, the storey above and the roof follow, and so does the furniture at the wall. `Alt` keeps them apart.
- **Roofs run into each other**, over L, T and U shapes, with dormers; walls and ceilings below follow the slope, and the living area is counted by the German rules.
- **Put a picture or a PDF of your plan under the drawing**, give it its scale with two clicks, and trace it.
- **Walk through it** at eye level, up the stairs and out into the garden, at any hour of the day.
- **A 3D mouse works too**, in the browser and in the desktop application: move its cap once, then find its settings in the menu `⋮`.

`Ctrl+K` finds any command, `?` shows all keys: `H` house · `W` wall · `D` door or window · `T` stair · `O` roof · `I` catalogue · `P` paint · `M` measure · `Tab` plan/3D · `Home` show everything.

![The same house from outside, with its roof and the garden](docs/images/example-house.jpg)

### Furniture from others, from an AI or from Blender

The catalogue is not the end of it. Furniture also comes as a file (`.sourmodel`): double-click it or drop it onto the window, look at the pictures, the author and the licence, and install it for all your houses. Such a file holds data only, no program.

You can have any AI build a piece: the program has the instructions to copy into the chat, and takes the answer as pasted text. Or make it in Blender or another 3D program and drop the GLB file.
What you have made you can pass on the same way. [How it works](docs/models/README.md)

| | Reads | Writes |
| --- | --- | --- |
| SourHouse3D's own file | ✓ | ✓ |
| Sweet Home 3D (`.sh3d`) | ✓ | ✓ |
| Furniture packages (`.sourmodel`) | ✓ | ✓ |
| Furniture (`.sh3f`, OBJ, GLB) | ✓ | |
| House for feezal (GLB, [its format](docs/feezal-format.md)) | | ✓ |
| 3D model (GLB) | | ✓ |
| Floor plan (SVG 1:100, PNG) | | ✓ |

## Privacy

- Without an AI nothing leaves your computer: nothing is loaded from other servers, there are no statistics and no telemetry. The desktop application looks for a newer version only when you choose that in the menu.
- **With the assistant** each message goes to Anthropic (`api.anthropic.com`), under your key and [their terms](https://www.anthropic.com/legal): your words, the
  photos and plans you attach (made smaller, without their metadata), a description of the house, pictures of it, and the conversation so far.
- When you mention another of your houses ("the attic as in that house"), the assistant may look it up: the names of your houses and who changed them when, a description of that house and
  a picture of its plan then go to Anthropic too. Of houses that do not come up nothing but the name is sent. The other house is only read, never changed.
- **With an AI program of your own** ([how](docs/mcp.md), desktop application only, off until you switch it on), what it reads of your houses goes to that program and to the provider of its model.
- In the desktop application the key is kept by the keyring of your system; if there is none, you are asked. In a browser it lies in that browser. On your own server it is never given
  out again, and requests are passed on to Anthropic only.
- Every house has its own conversation. It and its photos are kept in the application or your browser until you start a new one, and, if your server keeps the houses, there too.

## On a server of your own

The special case, for a machine at home that is always on. It gives every device in your network the program in its browser, and can keep the houses for all of them.
Details, the settings and the login: [docs/self-hosting.md](docs/self-hosting.md).

| | |
| --- | --- |
| **npm** (Node.js 20.19, 22.12, 24 or later) | `npm install -g sourhouse3d`, then `sourhouse3d`. It answers at <http://localhost:5274>; `sourhouse3d --help` says what else it can do. |
| **Docker** | `ghcr.io/feezal/sourhouse3d:latest`, with [this compose file](docs/examples/compose.yaml). |
| **systemd** | Install it with npm as root, then `sudo sourhouse3d --install`. |

Out of the box it listens on this machine only, and keeps no houses. For the phone, either set up the login, or, in a network you trust, say that everybody in it may use it, your
assistant included: `SH_OPEN=yes`.

## Building it yourself

With Node.js 22.12 or later:

```sh
npm ci
npm start                              # in the browser, at http://localhost:5273
npm --prefix desktop ci && npx --prefix desktop install-electron
npm run desktop                        # the desktop application
```

`npm run check` and `npm run test:e2e` test it. TypeScript, Vite, Lit, three.js and Electron: start with [docs/architecture.md](docs/architecture.md) and [AGENTS.md](AGENTS.md), the rules for
people and coding agents alike; much of this program was written with one. Packing the desktop application: [docs/desktop.md](docs/desktop.md). How a version comes out: [docs/releasing.md](docs/releasing.md).

## Licence

[AGPL-3.0-only](LICENSE). Furniture and textures are generated by this project's own code. The packages that are built in keep their own licences; the menu at the top right
and *About SourHouse3D* show them. The logo and the lemon are drawn by this project's own code too ([docs/artwork.md](docs/artwork.md)); the letters of the name are
Barlow by The Barlow Project Authors, under the SIL Open Font License 1.1, kept as outlines.

**Houses you build and export are yours.** The furniture, textures and other models that this project generates and that end up in your exported files may be used freely, for any purpose;
the AGPL does not apply to those files.

Sweet Home 3D is a separate project by eTeks; SourHouse3D is not affiliated with it.
