// What a person reads when a program of theirs works on the house.
import {register} from '../i18n/index.ts';

register({
    'mcp.changed': {de: '{program} hat das Haus geändert: {what}', en: '{program} has changed the house: {what}'},
    'mcp.changed.plain': {de: '{program} hat das Haus geändert', en: '{program} has changed the house'},
    'mcp.undo': {de: 'Rückgängig', en: 'Undo'},
    'mcp.undo.late': {de: 'Seitdem wurde schon wieder etwas geändert. Nimm es mit „Rückgängig“ Schritt für Schritt zurück.', en: 'Something else has been changed since then. Take it back step by step with “Undo”.'},
});
