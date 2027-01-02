// The hints are written for a mouse and a keyboard. Where a finger points, what only keys can do is left out, and the rest is said in a finger's words.
import {language, type Lang} from '../i18n/index.ts';

/** Does the head of a hint name keys ("Alt", "Umschalt+F", "R", "Pfeil hoch/runter", "4,2 ↵") and not a gesture? */
export const KEY = /^(?:(?:Alt|Pos1|Home|Umschalt|Shift|Strg|Ctrl|Esc|Enter|Eingabe|Tab|Entf|Del|Leertaste|Space|Rücktaste|Backspace|Zahl|Number|Bild auf|Page up|Pfeile?|Arrows?|[A-Z]|F\d+|[↵⇥⇧←→↑↓]|\d[\d.,]*)(?:[ +/]|$)|.*[↵⇥])/;
/** in English they begin small within a line */
const SMALL = /^(?:number|arrows?|type a number)\b/;

const WORDS: Record<Lang, [RegExp, string][]> = {
    de: [
        [/^Klicken zum Auswählen$/, 'Tippen: auswählen'], [/^Klick aufs Haus\b/, 'Aufs Haus tippen'], [/ halten und klicken$/, ' tippen'], [/^(Auf .*) klicken\b/, '$1 tippen'],
        [/^Doppelklick\b/, 'Zweimal tippen'], [/^(?:Klick|Klicken)\b/, 'Tippen'], [/\banklicken\b/g, 'antippen'], [/\bklicken\b/g, 'antippen'], [/^(?:Rad|Mausrad)\b/, 'Zwei Finger'],
    ],
    en: [[/^Point at (.*) and click$/, 'Tap $1'], [/^double click\b/, 'tap twice'], [/\bClick\b/g, 'Tap'], [/\bclick\b/g, 'tap'], [/^(?:Wheel|wheel)\b/, 'Two fingers']],
};

/** `text`: a hint, its parts set apart by " · ", each perhaps with what one does before a colon. '' when only keys were in it. */
export function touchHint(text: string, lang: Lang = language()): string {
    return text.split(' · ').filter(part => {
        const i = part.indexOf(': '), head = i > 0 && i < 24 ? part.slice(0, i) : '';
        return !(head && (KEY.test(head) || SMALL.test(head))) && !/^(?:Zahl tippen|type a number)\b/.test(part);
    }).map(part => WORDS[lang].reduce((s, [from, to]) => s.replace(from, to), part)).join(' · ');
}
