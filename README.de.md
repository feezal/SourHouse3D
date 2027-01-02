<p align="right"><a href="README.md"><img alt="" src="docs/images/flag-en.svg" width="20" height="12"> English</a></p>

# SourHouse3D

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/header-dark.jpg">
  <img alt="SourHouse3D. Das eigene Haus als Modell: genau wie ein Plan, schnell wie ein Spiel. Eine Zitrone mit trockenem Blick hält einen Zollstock, der zu einem Haus geknickt ist; daneben das Beispielhaus in 3D ohne Dach." src="docs/images/header-light.jpg" width="830">
</picture>

Bau dein eigenes Haus am Computer nach: Wände, Geschosse, richtige Dächer mit Dachschrägen, Treppen, Möbel und den Garten. Genau genug für einen maßstäblichen
Grundriss, und so schnell, dass nach einer Minute ein Haus steht.

![Das Beispielhaus: links das Erdgeschoss als Grundriss mit seinen Maßen, rechts in 3D](docs/images/example-plan-and-3d.jpg)

Wenn du magst, baut ein Assistent mit: nach deinen Worten, nach Fotos von einem Zimmer oder Haus oder nach einem eingescannten Plan. Es ist Claude, mit deinem eigenen API-Schlüssel von Anthropic,
und er ist aus, bis du einen einträgst. Oder du lässt [ein KI-Programm, das du schon hast](docs/mcp.md), am geöffneten Haus arbeiten: Claude, ChatGPT oder ein Modell auf deinem eigenen Rechner.
Und wenn du ein Smart Home hast, kann das fertige Haus zu [feezal](https://github.com/feezal/feezal) wandern, wo Lampen, Rollläden und Türen lebendig werden.

Auch was in den Wänden steckt, hat seinen Platz: [Rohre, Kabel und die Bewässerung im Garten](docs/installations.md) (englisch), unsichtbar, bis du sie sehen willst.

Und der Garten lässt sich richtig planen: Hänge, Gartenmauern und Treppen, Beete und Bäume, wie sie in zehn Jahren aussehen, Teiche und Pools, mit einer Liste, was zu bestellen und wie viel Erde zu bewegen ist.

Kein Konto, keine Cloud: Ohne KI verlässt nichts deinen Computer. [Was der Assistent verschickt](#datenschutz)

**Das ist eine Beta.** Das Dateiformat kann sich noch ändern. Heb dir von allem, was dir wichtig ist, eine exportierte Kopie auf. [Was ist neu?](CHANGELOG.md) (englisch)

Das Programm selbst gibt es auf Deutsch und Englisch. Die weiteren Anleitungen, auf die diese Seite verweist, sind bisher nur englisch.

## Installieren

Lade die Datei für deinen Computer von der [Release-Seite](https://github.com/feezal/SourHouse3D/releases):

| Dein Computer | Datei |
| --- | --- |
| **Windows** 10 oder 11 | `SourHouse3D-Setup-<version>.exe` |
| Windows, ohne etwas zu installieren | `SourHouse3D-<version>-portable-x64.exe`, oder `SourHouse3D-<version>-portable-arm64.exe` für einen Rechner mit Snapdragon-Prozessor |
| **macOS** 13 oder neuer, jeder Mac | `SourHouse3D-<version>-universal.dmg` (oder `SourHouse3D-<version>-universal-mac.zip`) |
| **Linux:** Debian, Ubuntu, Mint | `sourhouse3d_<version>_amd64.deb`, auf ARM `sourhouse3d_<version>_arm64.deb` |
| **Linux:** alle anderen | `SourHouse3D-<version>-x86_64.AppImage`, auf ARM `SourHouse3D-<version>-arm64.AppImage` |

`SourHouse3D-<version>.mcpb` ist kein eigenes Programm: Die Datei verbindet Claude Desktop, und die Anwendung bringt sie schon mit ([eigenes KI-Programm](docs/mcp.md)).

Du suchst npm oder Docker? Das ist [der Server für dein Heimnetz](#auf-einem-eigenen-server). Um ein Haus zu zeichnen, brauchst du ihn nicht.

Nötig ist eine Grafikkarte; die eingebaute in jedem Computer der letzten zehn Jahre genügt. Ohne geht es auch, aber langsam.

### Der erste Start

Die Dateien sind noch nicht mit einem bezahlten Zertifikat signiert. Deshalb warnen Windows und macOS einmal. Mach nur weiter, wenn die Datei von der Seite oben stammt.

- **Windows** meldet „Der Computer wurde durch Windows geschützt“: Klick auf **Weitere Informationen**, dann auf **Trotzdem ausführen**. Hält schon der Browser die Datei zurück, wähl in seiner
  Download-Liste **Beibehalten**.
- **macOS:** Öffne die `.dmg` und zieh SourHouse3D auf *Programme*. Starte es dort. macOS meldet, dass es das Programm nicht überprüfen konnte: Klick auf **Fertig**. Öffne dann
  **Systemeinstellungen → Datenschutz & Sicherheit**, scroll bis zur Zeile über SourHouse3D und klick auf **Dennoch öffnen**. (Unter macOS 13 und 14 reicht ein Rechtsklick auf das Programm und **Öffnen**.)
- **Linux, .deb:** `sudo apt install ./sourhouse3d_<version>_amd64.deb`. **AppImage:** Mach die Datei ausführbar (in ihren Eigenschaften oder mit `chmod +x`) und doppelklick sie.

Eine neue Version installierst du genauso, einfach über die alte. Deine Häuser bleiben erhalten.

### Deine Häuser und ihre Dateien

Ein Haus liegt in der Anwendung unter *Meine Häuser* und speichert sich beim Bauen von selbst. Eine `.sourhouse`-Datei ist eine Kopie zum Aufheben, Sichern oder Verschicken: `Strg+S`
(`⌘S`) schreibt sie, ein Doppelklick öffnet sie. Auch Dateien von Sweet Home 3D (`.sh3d`) lassen sich öffnen. [Mehr dazu](docs/desktop.md)

## Wozu ein eigener Server?

Du brauchst keinen. Aber mit ihm **gehört dein Handy dazu**:

- **Geh mit dem Handy durchs Haus.** Mach im Chat Fotos, sag, was passieren soll, und der Assistent baut es ein. Am Computer machst du dann im selben Gespräch weiter.
- **Dieselben Häuser auf jedem Gerät**, im Browser oder in der Desktop-Anwendung, die sich mit deinem Server verbindet (*Datei → Eigener Server …*).
- **Häuser, Gespräche und der Schlüssel des Assistenten bleiben auf deinem eigenen Rechner**; der Schlüssel geht nie an einen Browser zurück.
- **Eine Anmeldung für die Familie**, wenn du einen OpenID-Connect-Anbieter wie authentik hast. Wer sich anmelden darf, sieht und ändert alle Häuser.
- *Geplant: Räume, die mit dem LiDAR des Handys gescannt wurden.*

Dafür brauchst du einen Rechner, der immer läuft, einen API-Schlüssel von Anthropic für den Assistenten und ein Handy, das den Server erreicht. Zu Hause genügt seine normale Adresse im Netz;
für unterwegs nimm HTTPS und die Anmeldung. So richtest du ihn ein: [npm, Docker oder als Dienst](#auf-einem-eigenen-server).

## Die ersten Schritte

1. Die erste Karte bietet ein Beispielhaus an. Oder zieh ein Rechteck auf und tipp seine Breite, `Tab`, seine Tiefe, `Enter`: Außenwände, Geschosse und Dach stehen.
2. Zieh an allem, was du ändern willst: an Wänden, an der Traufe, am First.
3. Klick eine Zahl an, im Plan oder in 3D, und tipp die richtige. Was du eintippst, bleibt genau so stehen, auf 0,1 mm. `3,8+0,365` und `4m20` gehen auch.

Was dich überraschen könnte:

- **Änderungen denken mit.** Mach eine Wand länger, und die gegenüberliegende Wand, die Innenwände, das Geschoss darüber und das Dach ziehen mit, auch die Möbel an der Wand. Mit `Alt` bleibt der Rest, wo er ist.
- **Dächer wachsen ineinander**, über L-, T- und U-Formen, mit Gauben. Wände und Decken darunter folgen der Schräge, und die Wohnfläche wird nach der Wohnflächenverordnung gerechnet.
- **Leg ein Bild oder PDF deines Plans unter die Zeichnung**, gib ihm mit zwei Klicks den Maßstab und zeichne es nach.
- **Geh hindurch**, auf Augenhöhe, die Treppe hinauf und in den Garten, zu jeder Tageszeit.
- **Eine 3D-Maus geht auch**, im Browser und in der Desktop-Anwendung: Beweg einmal die Kappe, dann findest du ihre Einstellungen im Menü `⋮`.

`Strg+K` findet jeden Befehl, `?` zeigt alle Tasten: `H` Haus · `W` Wand · `D` Tür oder Fenster · `T` Treppe · `O` Dach · `I` Katalog · `P` Material · `M` Messen · `Tab` Plan/3D · `Pos1` alles zeigen.

![Dasselbe Haus von außen, mit Dach und Garten](docs/images/example-house.jpg)

### Möbel von anderen, von einer KI oder aus Blender

Mit dem Katalog ist nicht Schluss. Möbel gibt es auch als Datei (`.sourmodel`): Doppelklick sie oder zieh sie ins Fenster, sieh dir Bilder, Urheber und Lizenz an und installier sie für alle deine Häuser. So eine Datei enthält nur Daten, kein Programm.

Du kannst ein Möbelstück von jeder KI bauen lassen: Die Anleitung dafür kopierst du aus dem Programm in den Chat, die Antwort fügst du als Text wieder ein. Oder du baust es in Blender oder einem anderen 3D-Programm
und ziehst die GLB-Datei hinein. Was du gemacht hast, gibst du genauso weiter. [So geht es](docs/models/README.md)

| | Liest | Schreibt |
| --- | --- | --- |
| Eigene Datei von SourHouse3D | ✓ | ✓ |
| Sweet Home 3D (`.sh3d`) | ✓ | ✓ |
| Möbelpakete (`.sourmodel`) | ✓ | ✓ |
| Möbel (`.sh3f`, OBJ, GLB) | ✓ | |
| Haus für feezal (GLB, [sein Format](docs/feezal-format.md)) | | ✓ |
| 3D-Modell (GLB) | | ✓ |
| Grundriss (SVG 1:100, PNG) | | ✓ |

## Datenschutz

- Ohne KI verlässt nichts deinen Computer: Es wird nichts von anderen Servern geladen, es gibt keine Statistik und keine Telemetrie. Die Desktop-Anwendung sucht nur dann nach einer neueren Version, wenn du das im Menü auswählst.
- **Mit dem Assistenten** geht jede Nachricht an Anthropic (`api.anthropic.com`), unter deinem Schlüssel und zu [deren Bedingungen](https://www.anthropic.com/legal): deine Worte, die
  Fotos und Pläne, die du anhängst (verkleinert und ohne ihre Metadaten), eine Beschreibung des Hauses, Bilder davon und das bisherige Gespräch.
- Erwähnst du ein anderes deiner Häuser („das Dachgeschoss wie in dem Haus“), kann der Assistent dort nachsehen. Dann gehen auch die Namen deiner Häuser und wer sie wann geändert hat, eine Beschreibung dieses Hauses
  und ein Bild seines Plans an Anthropic. Von Häusern, um die es nicht geht, wird nur der Name verschickt. Das andere Haus wird nur gelesen, nie geändert.
- **Mit einem eigenen KI-Programm** ([so geht es](docs/mcp.md), nur in der Desktop-Anwendung, aus, bis du es einschaltest) geht das, was es von deinen Häusern liest, an dieses Programm und an den Anbieter seines Modells.
- In der Desktop-Anwendung liegt der Schlüssel im Schlüsselbund deines Systems; gibt es keinen, wirst du gefragt. Im Browser liegt er in diesem Browser. Dein eigener Server gibt ihn nie wieder
  heraus und reicht Anfragen nur an Anthropic weiter.
- Jedes Haus hat sein eigenes Gespräch. Es bleibt mit seinen Fotos in der Anwendung oder deinem Browser, bis du ein neues beginnst, und auch auf deinem Server, wenn der die Häuser aufbewahrt.

## Auf einem eigenen Server

Der Sonderfall, für einen Rechner zu Hause, der immer läuft. Er bringt das Programm auf jedes Gerät in deinem Netz, einfach im Browser, und kann die Häuser für alle aufbewahren.
Einzelheiten, Einstellungen und Anmeldung: [docs/self-hosting.md](docs/self-hosting.md).

| | |
| --- | --- |
| **npm** (Node.js 20.19, 22.12, 24 oder neuer) | `npm install -g sourhouse3d`, dann `sourhouse3d`. Es antwortet unter <http://localhost:5274>; `sourhouse3d --help` sagt, was es sonst noch kann. |
| **Docker** | `ghcr.io/feezal/sourhouse3d:latest`, mit [dieser Compose-Datei](docs/examples/compose.yaml). |
| **systemd** | Als root mit npm installieren, dann `sudo sourhouse3d --install`. |

Ohne weitere Einstellungen antwortet er nur auf diesem Rechner und bewahrt keine Häuser auf. Fürs Handy richtest du entweder die Anmeldung ein, oder du erlaubst in einem Netz, dem du vertraust, allen darin die
Benutzung, deinen Assistenten eingeschlossen: `SH_OPEN=yes`.

## Selbst bauen

Mit Node.js 22.12 oder neuer:

```sh
npm ci
npm start                              # im Browser, unter http://localhost:5273
npm --prefix desktop ci && npx --prefix desktop install-electron
npm run desktop                        # die Desktop-Anwendung
```

`npm run check` und `npm run test:e2e` testen es. TypeScript, Vite, Lit, three.js und Electron: Fang mit [docs/architecture.md](docs/architecture.md) und [AGENTS.md](AGENTS.md) an, den Regeln für
Menschen und KI-Agenten; ein großer Teil dieses Programms ist mit einem entstanden. Die Desktop-Anwendung packen: [docs/desktop.md](docs/desktop.md). Wie eine Version herauskommt: [docs/releasing.md](docs/releasing.md).

## Lizenz

[AGPL-3.0-only](LICENSE). Möbel und Texturen erzeugt der eigene Code dieses Projekts. Die eingebauten Pakete behalten ihre eigenen Lizenzen; das Menü oben rechts
und *Über SourHouse3D* zeigen sie. Auch das Logo und die Zitrone zeichnet eigener Code ([docs/artwork.md](docs/artwork.md)); die Buchstaben des Namens sind
Barlow von The Barlow Project Authors, unter der SIL Open Font License 1.1, als Umrisse abgelegt.

**Häuser, die du baust und exportierst, gehören dir.** Die Möbel, Texturen und anderen Modelle, die dieses Projekt erzeugt und die in deinen exportierten Dateien landen, darfst du frei und für jeden Zweck verwenden;
die AGPL gilt für diese Dateien nicht.

Sweet Home 3D ist ein eigenständiges Projekt von eTeks; SourHouse3D steht damit in keiner Verbindung.
