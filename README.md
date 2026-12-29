# SourHouse3D

Model your own house in the browser: storeys, walls, real roofs with sloped ceilings, stairs, doors and windows, furniture, finishes and the
garden. Exact enough to draw a floor plan to scale, quick enough to have a house standing in a minute.

![The example house: the ground floor as a plan with its measures, and beside it in 3D](docs/images/example-plan-and-3d.jpg)

It is made for smart-home people. A finished house can go to the 3D house element of [feezal](https://github.com/feezal/feezal), where lamps,
blinds and doors come to life. Everything runs in your browser; it needs no server and no account.

If you like, an assistant builds with you, from words, photos of a room or a house, or a scanned plan. It is Claude, used with an Anthropic API key of
your own, and it is off until you enter one. It can look things up in another of your houses and copy from it. What then leaves your browser: [Privacy](#privacy).

On a phone the assistant comes first: take photos right in the chat, and switch to the 3D view or the plan at the bottom.

**Status: a development version (1.0.0-dev).** It is used and tested in Chromium; Firefox was tried only briefly, Safari and real touch devices hardly at all.
The file format may still change; keep an exported copy of anything you care about. [What is new](CHANGELOG.md)

## Installation

There is no released version yet: no npm package and no container image. Until then every way below starts with a checkout of this repository
and Node.js 22.12 or later (24 is fine). Afterwards the program itself runs with Node.js 20.19, 22.12, 24 or later.

```sh
npm ci
npm start          # builds it and serves it at http://localhost:5273
```

The welcome card offers an example house; or drag a rectangle and type its size.

| | |
| --- | --- |
| **npm** | `npm pack` makes `sourhouse3d-<version>.tgz`; `npm install -g ./sourhouse3d-<version>.tgz` installs the command. `sourhouse3d` then serves the page and the [optional server](server/README.md) at <http://localhost:5274>, `sourhouse3d --help` says what else it can do. |
| **systemd** | Install it with npm as above, as root and for the whole system, then `sudo sourhouse3d --install`. See [below](#as-a-service). |
| **Docker** | `docker build -t sourhouse3d .`, then `docker compose -f docs/examples/compose.yaml up -d`. Look into [the file](docs/examples/compose.yaml) first: it decides who may use it. |
| **Static files** | `npm run build` writes the page to `dist/`. Any web server delivers it, from any folder. It has to deliver `.mjs` files as `text/javascript`. |

Once it is released, `npm install -g sourhouse3d` and `ghcr.io/feezal/sourhouse3d` take the place of the first step.

### As a service

`sudo sourhouse3d --install` creates the system user `sourhouse3d`, the folder `/var/lib/sourhouse3d` for its data, the settings
`/etc/sourhouse3d/sourhouse3d.env` (readable for root and the service only) and a locked-down unit, and starts it on `127.0.0.1:5274`.
`--dry-run` shows all of it without doing anything. Its steps are tested, but it is new: tell us how it went on your machine.

```sh
sudo sourhouse3d --status
sudo sourhouse3d --update              # newer version from npm, once there is one
sudo sourhouse3d --install             # after an update by hand
sudo sourhouse3d --uninstall           # houses and settings stay; --purge removes them too
```

### Who may use it

Out of the box the server listens on this machine only, and houses stay in the browser. To use it from several devices, either put it behind a web
server with HTTPS and give it a login with your OpenID Connect provider, or, in a network you trust, say that everybody may use it (`SH_OPEN=yes`).
Then it keeps the houses and conversations too. All settings: [server/README.md](server/README.md).

```sh
SH_URL=https://house.example.org/
SH_OIDC_ISSUER=https://auth.example.org/application/o/house/
SH_OIDC_CLIENT_ID=house
SH_OIDC_CLIENT_SECRET_FILE=/etc/sourhouse3d/oidc-client-secret
```

## What it does

- **House from one drag.** Width, `Tab`, depth, `Enter`: outer walls, storeys and roof. Pull walls, eaves and ridge into shape; a second block
  docks onto the first and shares its wall.
- **Measures one click away.** Click a number in the plan or in 3D, type, `Enter`. What you type is what is stored, to 0.1 mm. Fields calculate:
  `3,8+0,365`, `420cm`, `4m20`.
- **Changes that think along.** Make one wall longer and the opposite wall, the partitions, the storey above and the roof follow, and so do
  furniture and stairs that stand at the wall, in one undo step.
- **Roofs.** Gable, hip, half-hip, pyramid, shed, mansard and flat, also over L, T and U shapes; several roofs run into each other. Walls and
  ceilings below follow the slope. Dormers and roof windows.
- **Windows and doors.** One to six sashes, glazing bars, sliding and terrace doors, shutters, blinds and awnings.
- **Stairs.** Straight, quarter and half turns, winders, a plain rectangle with turned ends, spirals; the hole in the floor above comes by itself.
- **Furniture.** Sofas, tables, beds, kitchen, bath, screens and projectors, lamps, smart-home devices, and shelving and wardrobes in common sizes.
- **Finishes.** Parquet and planks with their real width, tiles, stone, plaster, wood, roof tiles; outside lawn, terraces, beds, hedges, trees.
- **Trace a plan.** Put a picture or a PDF under the drawing and give it its scale with two clicks.

![The same house from outside, with its roof and the garden](docs/images/example-house.jpg)

## Files

| | Reads | Writes |
| --- | --- | --- |
| SourHouse3D's own file | ✓ | ✓ |
| Sweet Home 3D (`.sh3d`) | ✓ | ✓ |
| Furniture (`.sh3f`, OBJ, GLB) | ✓ | |
| House for feezal (GLB, [its format](docs/feezal-format.md)) | | ✓ |
| 3D model (GLB) | | ✓ |
| Floor plan (SVG 1:100, PNG) | | ✓ |

Your houses are saved in the browser as you work. Clearing the site's data deletes them, so save a file (`Ctrl+S`) now and then.
With the [optional server](server/README.md) and its login they are there too, with the conversation about them, and open on all your devices.

## Privacy

- Without the assistant nothing leaves the browser. The page loads nothing from other servers, there are no statistics and no telemetry.
- **With the assistant** each message goes to Anthropic (`api.anthropic.com`), under your key and [their terms](https://www.anthropic.com/legal): your words, the
  photos and plans you attach (made smaller, without their metadata), a description of the house, pictures of it, and the conversation so far.
- When you mention another of your houses ("the attic as in that house"), the assistant may look it up: the names of your houses and who changed them when, a description of that house and
  a picture of its plan then go to Anthropic too. Of houses that do not come up nothing but the name is sent. The other house is only read, never changed.
- The key lies in your browser, or on your own server, which never gives it out again and passes the requests on to Anthropic only.
- Every house has its own conversation. It and its photos are kept in your browser until you start a new one, and, if your server keeps the houses, there too.

## Keys worth knowing

`H` house · `W` wall · `D` door or window · `T` stair · `O` roof · `I` furniture · `P` paint · `M` measure · `V` select · `Tab` plan/3D ·
`Home` show everything · `Page Up`/`Page Down` storey · `Ctrl+K` find any command · `?` all shortcuts

## Development

```sh
npm run dev        # with live reload
npm run check      # types, lint, unit tests
npm run test:e2e   # Playwright
```

TypeScript, Vite, Lit and three.js. Start with [docs/architecture.md](docs/architecture.md) and [AGENTS.md](AGENTS.md), the rules for people and
coding agents alike; much of this program was written with one. How a version comes out: [docs/releasing.md](docs/releasing.md).

## Licence

[AGPL-3.0-only](LICENSE). Furniture and textures are generated by this project's own code. The packages that are built in keep their own licences; the build
writes them to `licences.txt` beside the page, and the menu at the top right links to them.

Sweet Home 3D is a separate project by eTeks; SourHouse3D is not affiliated with it.
