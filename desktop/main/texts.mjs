// What the application itself says, outside the page: the parts of the menu that belong to the system, and the questions in the system's own windows.
const TEXTS = {
    'menu.file': ['Datei', 'File'], 'menu.edit': ['Bearbeiten', 'Edit'], 'menu.object': ['Objekt', 'Object'], 'menu.view': ['Ansicht', 'View'], 'menu.level': ['Geschoss', 'Storey'],
    'menu.tool': ['Werkzeuge', 'Tools'], 'menu.help': ['Hilfe', 'Help'], 'menu.window': ['Fenster', 'Window'],
    'recent': ['Zuletzt geöffnet', 'Open recent'], 'recent.none': ['Noch keine Datei', 'No file yet'], 'recent.forget': ['Liste leeren', 'Clear the list'],
    'quit': ['Beenden', 'Quit'], 'quit.mac': ['SourHouse3D beenden', 'Quit SourHouse3D'], 'hide': ['SourHouse3D ausblenden', 'Hide SourHouse3D'], 'hideOthers': ['Andere ausblenden', 'Hide others'],
    'unhide': ['Alle einblenden', 'Show all'], 'services': ['Dienste', 'Services'], 'minimize': ['Im Dock ablegen', 'Minimise'], 'zoom': ['Zoomen', 'Zoom'], 'front': ['Alle nach vorne bringen', 'Bring all to front'],
    'fullscreen': ['Vollbild', 'Full screen'], 'larger': ['Oberfläche größer', 'Larger interface'], 'smaller': ['Oberfläche kleiner', 'Smaller interface'], 'normal': ['Oberfläche in normaler Größe', 'Interface at normal size'],
    'about': ['Über SourHouse3D', 'About SourHouse3D'], 'update': ['Nach neuer Version sehen …', 'Look for a newer version …'], 'software': ['3D ohne Grafikkarte berechnen (langsam)', 'Compute 3D without the graphics card (slow)'],
    'devtools': ['Entwicklerwerkzeuge', 'Developer tools'], 'folder': ['Ordner der App zeigen', 'Show the app’s folder'],

    'house.kind': ['SourHouse3D-Haus', 'SourHouse3D house'], 'open.kind': ['Häuser, Modelle, Grundrisse', 'Houses, models, plans'],
    'replace': ['„{name}“ gibt es dort schon', '“{name}” is already there'], 'replace.more': ['Soll die vorhandene Datei ersetzt werden?', 'Replace the existing file?'], 'replace.yes': ['Ersetzen', 'Replace'],
    'cancel': ['Abbrechen', 'Cancel'], 'ok': ['OK', 'OK'], 'close': ['Schließen', 'Close'],

    'behind': ['Änderungen an „{name}“ auch in die Datei „{file}“ speichern?', 'Save the changes to “{name}” in the file “{file}” too?'],
    'behind.more': ['Verloren geht nichts: In „Meine Häuser“ sind sie schon. Nur die Datei ist noch auf dem alten Stand.', 'Nothing gets lost: they are already kept in “My houses”. Only the file still has the old state.'],
    'behind.save': ['Datei speichern', 'Save the file'], 'behind.leave': ['Datei so lassen', 'Leave the file as it is'],
    'unsaved': ['„{name}“ lässt sich gerade nicht in der App speichern', '“{name}” cannot be saved in the app just now'],
    'unsaved.more': ['Speichere das Haus als Datei, sonst gehen die letzten Änderungen verloren.', 'Save the house as a file, or the last changes will be lost.'],
    'unsaved.save': ['Als Datei speichern …', 'Save as a file …'], 'unsaved.leave': ['Ohne Speichern schließen', 'Close without saving'],
    'silent': ['SourHouse3D antwortet nicht', 'SourHouse3D does not answer'],
    'silent.more': ['Vielleicht rechnet es noch. Was bis vor wenigen Sekunden gezeichnet wurde, ist gespeichert.', 'It may still be computing. What was drawn until a few seconds ago is saved.'],
    'silent.wait': ['Warten', 'Wait'], 'silent.leave': ['Trotzdem schließen', 'Close anyway'],
    'gone': ['Das Fenster ist abgestürzt', 'The window has crashed'], 'gone.more': ['Dein Haus ist gespeichert, bis auf vielleicht die letzte Sekunde.', 'Your house is saved, except perhaps for the last second.'], 'gone.again': ['Neu laden', 'Load again'],

    'graphics': ['Die 3D-Ansicht braucht eine Grafikkarte mit WebGL 2', 'The 3D view needs a graphics card with WebGL 2'],
    'graphics.more': [
        'Hier ist keine zu finden, oder ihr Treiber ist dafür zu alt. Oft hilft es, den Grafiktreiber zu aktualisieren.\n\nOhne Grafikkarte kann SourHouse3D das Haus auch selbst berechnen. Das ist deutlich langsamer, zeigt aber dasselbe. Im Menü „Hilfe“ lässt sich das wieder abschalten.\n\nDer Grundriss geht in jedem Fall.',
        'None can be found here, or its driver is too old for that. Updating the graphics driver often helps.\n\nWithout a graphics card SourHouse3D can also compute the picture itself. That is much slower, but shows the same. It can be switched off again in the “Help” menu.\n\nThe plan works in any case.',
    ],
    'graphics.software': ['Selbst berechnen und neu starten', 'Compute it and restart'], 'graphics.leave': ['Nur mit dem Grundriss weiter', 'Go on with the plan only'],
    'graphics.still': ['Auch ohne Grafikkarte ließ sich kein 3D-Bild berechnen. Der Grundriss geht.', 'Even without the graphics card no 3D picture could be computed. The plan works.'],

    'key': ['Dieses System hat keinen Schlüsselbund, den SourHouse3D benutzen kann', 'This system has no keyring that SourHouse3D can use'],
    'key.more': [
        'Der API-Schlüssel lässt sich hier deshalb nicht geschützt ablegen. Unverschlüsselt gespeichert, kann ihn jedes Programm lesen, das unter deinem Namen läuft.\n\nMit GNOME-Schlüsselbund oder KWallet geht es geschützt.',
        'So the API key cannot be stored in a protected way here. Saved without encryption, every program that runs under your name can read it.\n\nWith GNOME Keyring or KWallet it can be protected.',
    ],
    'key.session': ['Nur bis zum Beenden merken', 'Remember until I quit'], 'key.plain': ['Unverschlüsselt speichern', 'Save without encryption'],

    'about.more': [
        'Version {version}\nElectron {electron}, Chromium {chrome}\n\n© 2026 Sebastian Raff\nFreie Software unter der GNU Affero General Public License, nur Version 3. Ohne jede Gewährleistung.',
        'Version {version}\nElectron {electron}, Chromium {chrome}\n\n© 2026 Sebastian Raff\nFree software under the GNU Affero General Public License, version 3 only. Without any warranty.',
    ],
    'about.licences': ['Lizenzen der Bausteine', 'Licences of the parts'], 'about.chromium': ['Lizenzen von Chromium', 'Licences of Chromium'],
    'update.none': ['Du hast die neueste Version', 'You have the newest version'], 'update.there': ['Version {version} ist da', 'Version {version} is out'],
    'update.there.more': ['Du hast {now}. Heruntergeladen und installiert wird nichts von selbst.', 'You have {now}. Nothing is downloaded or installed by itself.'], 'update.show': ['Im Browser zeigen', 'Show in the browser'],
    'update.failed': ['GitHub ist gerade nicht zu erreichen', 'GitHub cannot be reached just now'],

    'login': ['Anmelden bei {host}', 'Sign in at {host}'],
    'broken': ['SourHouse3D konnte nicht starten', 'SourHouse3D could not start'],
};
export const KEYS = Object.keys(TEXTS);
export const say = lang => (key, vars = {}) => {
    let s = TEXTS[key][lang === 'de' ? 0 : 1];
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
};
