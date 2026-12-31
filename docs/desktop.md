# The desktop application

The same program as in the browser, in a window of its own, for Windows, macOS and Linux. Which file is for which computer, and the first start: [README](../README.md#install-it).

## Houses and files

- **A house lives in the application** ("My houses") and saves itself with every change, with its earlier states, as in the browser.
- **A `.sourhouse` file is a copy** that you keep, send, or take to another computer. The house remembers its file: `Ctrl+S` writes into it, *Save as* chooses another. A dot in the title
  of the window says that the file is behind the house.
- **Opening a file whose house is here already** goes on with that house, also when it is further than the file. If somebody has changed the file meanwhile, it comes as a house of its own, and yours stays.
- **On closing** you are asked only if the house has a file and that file is behind. Whatever you answer, the house itself is kept.
- A double click, "open with", a file dropped onto the window and *File → Recent files* do the same. A second start hands its file to the window that is open.
- **A `.sourmodel` file is furniture**, not a house: a double click shows what is in it and offers to install it ([models](models/README.md)). It does not appear among the recent files.
- **`.sh3d` stays with Sweet Home 3D.** SourHouse3D offers itself under "open with" (Windows, macOS) and in its own menu, and reads a copy; the file is never written.

## The assistant's key

The key is encrypted by the system: Keychain on macOS, the data protection of your account on Windows, the keyring (GNOME, KDE) on Linux. The page inside the application only learns that there is a key, and
its last four characters. Requests go from the application straight to `api.anthropic.com`.

A Linux without a keyring has no safe place for it. The application says so and lets you choose: remember it until you quit, save it unencrypted in your user folder, or not at all.

## A server of your own

*File → Your own server …* connects the application to a [server of yours](self-hosting.md). Signing in happens in a separate window on the pages of your provider; its title shows whose page it is. Then the
houses, conversations, installed models and the assistant's key are those of the server, the same as in a browser there. The houses and models that were in the application are added.

- Without a connection you go on building; it is sent when the server is back.
- *Disconnect* leaves a copy of all houses here and changes nothing on the server.
- An address without HTTPS is taken only in your own network. macOS asks once whether SourHouse3D may reach devices there; without that the server is "not reachable" (*System Settings → Privacy & Security → Local Network*).
- A provider that only knows passkeys may not work in this window: passkeys belong to browsers.

## Your own AI program

*File → Your own AI program …* lets Claude, ChatGPT, LM Studio and others work on the open house, without an API key: [mcp.md](mcp.md).

## 3D without a graphics card

If there is no usable graphics card, the application says so and offers to compute the picture itself, which is slow. *Help → Compute 3D without the graphics card* turns that on and off again. Otherwise it shows the plan only.

## New versions, and what lies where

Nothing is looked for, downloaded or installed by itself. *Help → Look for a newer version …* asks GitHub when you click it, and opens the release page in your browser. (It appears with the first public version.)

| | Houses and settings |
| --- | --- |
| Windows | `%APPDATA%\SourHouse3D` |
| macOS | `~/Library/Application Support/SourHouse3D` |
| Linux | `~/.config/SourHouse3D` |

They stay when the application is removed. The portable version keeps them there too, not beside itself.

On Linux the program is called `sourhouse3d-desktop`; `sourhouse3d` is the command of the [server](self-hosting.md). An AppImage needs FUSE, which every desktop has (`fuse3`); where it is missing, for instance under WSL,
start it with `APPIMAGE_EXTRACT_AND_RUN=1`.

---

## For those who build it

```sh
npm ci
npm --prefix desktop ci && npx --prefix desktop install-electron
npm run desktop                       # builds the page and starts the application
npm run desktop:test                  # its tests
npm run desktop:pack -- --linux       # --win, --mac; into desktop/out. --dir: only the folder, without an installer
SH_APP=$PWD/desktop/out/linux-unpacked/sourhouse3d-desktop npm run desktop:test -- packed      # tries what was packed
```

`desktop/` is a package of its own, so that nobody who builds the page, the npm package or the image downloads Electron.

**The tests open their windows on a screen nobody sees** (Xvfb, package `xvfb`; `SH_XVFB` names another one). `SH_SCREEN=real` shows them, but then the mouse and the keyboard of whoever works there get into them.

| | |
| --- | --- |
| `desktop/main/` | the main process, plain JavaScript without packages. `index.mjs` holds what needs Electron, the rest can be tested without it |
| `desktop/preload.cjs` | the few functions the page gets; `src/desktop/bridge.ts` describes them |
| `src/desktop/` | what the page does only in the application. `__DESKTOP__` keeps it out of every other build |
| `desktop/electron-builder.yml`, `desktop/scripts/` | packing, icons, the application's identity on macOS |

How it holds together:

- **The page has no Node and no Electron**, runs in the sandbox, and is served as `sourhouse://app`, never as `file://`: a stable address, so what a browser keeps (houses, settings) survives an update. It may load
  nothing from anywhere else, by its policy and by the session. Links open in the browser of the system, and only known ones.
- **`/api/…` at that address answers as the optional server does** (`desktop/main/api.mjs`): from the application itself, or from your own server, if there is one. So neither the page nor the server knows of a third case. A new
  question the page asks the server has to be added to the list there.
- **Files are numbers for the page.** Only what somebody has chosen, dropped or opened with the program gets one.
- **The menus are the actions of the page** (`src/desktop/menu.ts` only sorts them). A new action appears by itself.
- What Electron can do and this program does not need is turned off in the binary (`electronFuses`). So the packed application cannot be driven by Playwright's Electron support; `desktop/test/packed.e2e.ts` uses Chromium's own door.

### A program of the person's own (MCP)

`desktop/main/mcp.mjs` is the door, the MCP server behind it runs in the page (`src/mcp/`), and `src/mcp/contract.ts` says what goes to and fro.

- **The door** listens on 127.0.0.1 only, and only when it is switched on. In this order it looks at `Host` (a name bent to this computer), `Origin` (a web page), the path, the key, the method, the size, and how many ask at the same
  time. A key is 32 random bytes; `mcp.json` in the application's folder has its SHA-256. The page never sees it, and nothing writes it to a log.
- **The port** is the first free one from 28350 on, and stays from then on, because it stands in the settings of other programs. If somebody else has it, the application waits for it, and moves only when the person says so.
- **What cannot be answered** (the page is loading, the application is closing, 55 seconds are over) is said in words the model can read.
- **A window nobody sees.** Chromium slows it down: timers once a second or less, no frames. The 3D picture comes all the same, because it is drawn when it is asked for and not with the frames. While a request runs, and three seconds
  longer, the slowing down is lifted (`awake` in `index.mjs`); not all the time: a minimised window with the house in 3D would go on drawing as if it were seen.
- **The go-between** `desktop/mcp/sourhouse3d-mcp.mjs`, one file without packages, passes on for programs that can only start a command. It finds the port in `mcp.json`, and remembers the list of tools, so that a program that was started
  before SourHouse3D has them all the same. The application lays it into its folder whenever the door opens.
- **`SourHouse3D-<version>.mcpb`** (`desktop/scripts/mcpb.mjs`) is a zip of the go-between and a manifest, in an [open format](https://github.com/modelcontextprotocol/mcpb). It is packed into the application, and laid beside the files for
  Linux for the release.
- **The forms for the settings of other programs** are in `src/desktop/mcp-setups.ts`, each with where it is documented. They change; look there first when one no longer works.

**Icon.** All icons are made from one file, `desktop/build/icon.png` (1024 × 1024, transparent, the motif on its tile without room around it). Replace it and run `node desktop/scripts/icons.mjs`; packing does that by itself.
It writes the sizes and formats of all three systems to `desktop/made/`, and the icons of the files: a sheet of paper with the motif on it for `.sourhouse`, one with a chair for `.sourmodel`.
Beside it lie `mark.png`, the motif without its tile, for the sheet of paper, and `small/<size>.png` for 16 to 48 px, drawn for those sizes because a scaled tile is a blot there; without them everything comes from the one file.
All of them are written by the artwork's tools ([artwork.md](artwork.md)).

**Windows files made on Linux.** electron-builder needs Wine for the installer. In Debian 12 with `wine`, `wine32:i386` and `xvfb` it works; `xvfb-run node desktop/scripts/pack.mjs --win`. macOS can only be packed on a Mac.

### On GitHub

`.github/workflows/desktop.yml` builds all three systems, starts each result once, and lays the files down with the run. **It never publishes.** *Actions → Desktop application → Run workflow* gives files to try on real
machines before there is a release. A release calls the same workflow ([releasing.md](releasing.md)).

### Signing

Without certificates it all works, with the warnings the README explains.

- **macOS:** membership in the Apple Developer Program, a certificate "Developer ID Application" as `.p12`. With these secrets in the repository the application is signed and notarised, nothing else has to be changed:
  `APPLE_CERTIFICATE_P12` (base64), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`.
- **Windows:** a signing service; [SignPath](https://signpath.org) signs open-source projects free of charge. The step stands in `desktop.yml`, commented out.
- After either, take the matching lines out of the README.
