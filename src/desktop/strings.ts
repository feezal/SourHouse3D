import {register} from '../i18n/index.ts';
import '../assistant/strings.ts';
import '../io/strings.ts';
import '../ui/strings.ts';

register({
    'desktop.export': {de: 'Exportieren', en: 'Export'},
    'desktop.align': {de: 'Ausrichten', en: 'Align'},
    'desktop.distribute': {de: 'Verteilen', en: 'Distribute'},
    'desktop.levels': {de: 'Geschosse in 3D', en: 'Storeys in 3D'},
    'desktop.walls': {de: 'Wände in 3D', en: 'Walls in 3D'},
    'desktop.about': {de: 'Über SourHouse3D', en: 'About SourHouse3D'},
    'desktop.no3d': {de: 'Für 3D fehlt hier eine Grafikkarte. Im Menü „Hilfe“ lässt sich einschalten, dass die App das Bild selbst berechnet.', en: '3D needs a graphics card, which is missing here. The “Help” menu has a way to let the app compute the picture itself.'},
    'desktop.opened.newer': {de: '„{name}“ geöffnet, mit den Änderungen, die noch nicht in der Datei stehen', en: '“{name}” opened, with the changes that are not in the file yet'},
    'desktop.opened.other': {de: '„{file}“ wurde außerhalb geändert und kommt als eigenes Haus dazu. Das bisherige liegt weiter in „Meine Häuser“.', en: '“{file}” was changed elsewhere and comes as a house of its own. The one from before is still in “My houses”.'},
    'desktop.why.gone': {de: 'sie ist nicht mehr da oder nicht lesbar', en: 'it is gone or cannot be read'},
    'desktop.why.full': {de: 'der Datenträger ist voll', en: 'the disk is full'},
    'desktop.why.denied': {de: 'an diesem Ort darf nicht geschrieben werden', en: 'writing is not allowed in this place'},

    'desktop.server': {de: 'Eigener Server …', en: 'Your own server …'},
    'desktop.server.words': {de: 'verbinden anmelden Adresse Geräte teilen', en: 'connect sign in address devices share'},
    'desktop.server.title': {de: 'Eigener Server', en: 'Your own server'},
    'desktop.server.about': {
        de: 'Wer SourHouse3D auf einem eigenen Server betreibt, kann die App damit verbinden. Häuser, Gespräche und der Schlüssel des Assistenten sind dann dieselben wie dort im Browser.',
        en: 'If you run SourHouse3D on a server of your own, you can connect the app to it. Houses, conversations and the assistant’s key are then the same as in the browser there.',
    },
    'desktop.server.brings': {
        de: 'Deine Häuser aus der App kommen auf den Server dazu. Wer sich dort anmelden kann, sieht sie.',
        en: 'Your houses from the app are added to the server. Whoever can sign in there sees them.',
    },
    'desktop.server.address': {de: 'Adresse', en: 'Address'},
    'desktop.server.connect': {de: 'Verbinden', en: 'Connect'},
    'desktop.server.at': {de: 'Verbunden mit {address}', en: 'Connected to {address}'},
    'desktop.server.leaves': {
        de: 'Nach dem Trennen arbeitet die App wieder für sich. Alle Häuser, die sie vom Server geholt hat, bleiben auch hier; geändert wird auf dem Server nichts.',
        en: 'After disconnecting the app works on its own again. All houses it has fetched from the server stay here too; nothing is changed on the server.',
    },
    'desktop.server.leave': {de: 'Trennen', en: 'Disconnect'},
    'desktop.server.close': {de: 'Schließen', en: 'Close'},
    'desktop.server.why.address': {de: 'Das ist keine Adresse. Sie sieht zum Beispiel so aus: https://haus.example.org', en: 'That is no address. One looks like this, for example: https://house.example.org'},
    'desktop.server.why.http': {de: 'Ohne https könnte unterwegs jemand mitlesen. Das geht nur im eigenen Netz.', en: 'Without https somebody on the way could read along. That only works in your own network.'},
    'desktop.server.why.away': {de: 'Dort antwortet niemand. Stimmt die Adresse, und ist der Server von hier aus erreichbar?', en: 'Nobody answers there. Is the address right, and can the server be reached from here?'},
    'desktop.server.why.other': {de: 'Dort antwortet etwas anderes als der Server von SourHouse3D.', en: 'Something other than the server of SourHouse3D answers there.'},
    'desktop.server.why.closed': {de: 'Dieser Server bewahrt keine Häuser auf: Dafür braucht er eine Anmeldung.', en: 'This server keeps no houses: for that it needs a login.'},
});

/** Where the page speaks of itself or of the browser, the application is meant. */
export const speakAsApp = (): void => register({
    'io.noSave': {de: 'Die App kann hier gerade nicht speichern. Sichere das Haus bitte als Datei.', en: 'The app cannot save here at the moment. Please save the house as a file.'},
    'io.noAsset': {
        de: 'Ein Modell oder Bild passt nicht mehr in den Speicher der App. Sichere das Haus bitte als Datei, darin ist alles enthalten.',
        en: 'A model or picture no longer fits into the app’s storage. Please save the house as a file, which holds everything.',
    },
    'io.saved.incomplete': {
        de: '„{name}“ gespeichert, aber ohne Modelle oder Bilder, die in dieser App fehlen: {n}',
        en: '“{name}” saved, but without models or pictures this app does not have: {n}',
    },
    'io.newer': {
        de: '„{name}“ stammt aus einer neueren Version von SourHouse3D und bleibt unverändert liegen. Mit der neuen Version der App lässt es sich öffnen.',
        en: '“{name}” comes from a newer version of SourHouse3D and stays as it is. The new version of the app can open it.',
    },
    'io.why.picture': {de: 'dieses Bild lässt sich nicht lesen', en: 'this picture cannot be read'},
    'io.projects.where': {
        de: 'Deine Häuser liegen in der App auf diesem Computer und werden von selbst gespeichert. Eine Datei ist die beste Sicherung.',
        en: 'Your houses are in the app on this computer and are saved by themselves. A file is the best backup.',
    },
    'ui.save.saved': {de: 'In der App gespeichert', en: 'Saved in the app'},
    'picture.clipboard.no': {de: 'Die Zwischenablage lässt sich gerade nicht lesen.', en: 'The clipboard cannot be read just now.'},
    'picture.no.heic': {de: '„{name}“: HEIC lässt sich hier nicht lesen. Speichere das Foto als JPEG.', en: '“{name}”: HEIC cannot be read here. Save the photo as JPEG.'},
    'ai.photo.heic': {de: '{name}: HEIC lässt sich hier nicht lesen. Bitte als JPEG speichern.', en: '{name}: HEIC cannot be read here. Please save it as JPEG.'},
    'ai.limit.month.here': {de: 'Diesen Monat bisher etwa {sum}\u00a0$ aus dieser App. Die Grenze gilt nur hier.', en: 'About ${sum} so far this month from this app. The limit is for this app only.'},
    'ai.limit.ask.more': {de: 'Hat eine Antwort so viel gekostet, hält der Assistent an und fragt, ob er weitermachen soll. Das gilt in dieser App.', en: 'When an answer has cost that much, the assistant stops and asks whether to go on. This holds for this app.'},
    'ai.empty.once': {de: 'Das Gespräch bleibt in dieser App, bis du ein neues anfängst.', en: 'The conversation stays in this app until you start a new one.'},
    'ai.setup.private.here': {
        de: 'Das Gespräch und die Fotos bleiben in der App auf diesem Computer, auch wenn du sie beendest. „Neues Gespräch“ löscht sie; zurückholen kannst du sie, bis du etwas Neues schreibst oder die App beendest. Jedes Haus hat sein eigenes Gespräch.',
        en: 'The conversation and the photos stay in the app on this computer, also when you quit it. “New conversation” deletes them; you can bring them back until you write something new or quit the app. Every house has a conversation of its own.',
    },
});
/** The page takes the application itself for its server (desktop/main/api.mjs). As long as there is no real one, no sentence may speak of one. */
export const speakWithoutServer = (): void => register({
    'ai.key.there': {de: 'Ist gespeichert und endet auf „{ends}“.', en: 'Is stored and ends in “{ends}”.'},
    'ai.key.none': {de: 'Er kommt in den Schlüsselbund deines Systems. Hat es keinen, fragt die App zuerst.', en: 'It goes into the keyring of your system. If there is none, the app asks first.'},
    'ai.key.store': {de: 'Speichern', en: 'Store'},
    'ai.key.drop': {de: 'Entfernen', en: 'Remove'},
    'ai.key.drop.sure': {de: 'Danach geht der Assistent nicht mehr, bis wieder ein Schlüssel eingetragen ist.', en: 'After that the assistant does not work until a key is entered again.'},
    'ai.key.failed': {de: 'Der Schlüssel wurde nicht gespeichert.', en: 'The key was not stored.'},
    'ai.setup.private.sent.server': {
        de: 'Deine Nachrichten, die angehängten Fotos, die Beschreibung des Hauses und Bilder davon gehen direkt von dieser App an Anthropic, an niemanden sonst.',
        en: 'Your messages, the photos you attach, the description of the house and pictures of it go straight from this app to Anthropic and to nobody else.',
    },
    'ai.setup.private.key.server': {
        de: 'Der Schlüssel liegt nur auf diesem Computer, geschützt vom Schlüsselbund deines Systems. Hat es keinen, fragt die App, bevor sie ihn speichert. Er steht nicht im Projekt und in keinem Export.',
        en: 'The key is on this computer only, protected by the keyring of your system. If it has none, the app asks before storing the key. It is not in the project and not in any export.',
    },
});
