import {readFileSync} from 'node:fs';
import {expect, test} from 'vitest';
import {touchHint} from '../src/ui/touch-hints.ts';

test('a finger taps, and has two for the zoom', () => {
    expect(touchHint('Klicken: auswählen · Ziehen: drehen · Rad: zoomen', 'de')).toBe('Tippen: auswählen · Ziehen: drehen · Zwei Finger: zoomen');
    expect(touchHint('Click: select · Drag: turn · Wheel: zoom', 'en')).toBe('Tap: select · Drag: turn · Two fingers: zoom');
    expect(touchHint('Etwas anklicken, um es zu ändern · Zahl tippen, um ein Maß zu setzen', 'de')).toBe('Etwas antippen, um es zu ändern');
    expect(touchHint('Auf eine Dachfläche halten und klicken · Umschalt+Klick: noch eine', 'de')).toBe('Auf eine Dachfläche tippen');
    expect(touchHint('Klick aufs Haus: Dach darüber · Aufziehen: eigenes Dach · Zahl: Dachneigung', 'de')).toBe('Aufs Haus tippen: Dach darüber · Aufziehen: eigenes Dach');
    expect(touchHint('Number: correct the measure · Tab: next measure · Ctrl+Z: undo', 'en')).toBe('');
});
test('no hint of the program speaks of a mouse or of keys to a finger', () => {
    const all = ['src/tools/strings.ts', 'src/ui/strings.ts'].flatMap(f => Array.from(readFileSync(f, 'utf8').matchAll(/'([\w.]*(?:hint|status)[\w.]*)':\s*\{\s*de: '([^']*)',\s*en: '([^']*)'/g)));
    expect(all.length).toBeGreaterThan(30);
    for (const [, key, de, en] of all) {
        expect(touchHint(de!, 'de'), key).not.toMatch(/[Kk]lick|\bRad\b|Mausrad|Umschalt|Strg|\bAlt\b|Esc|Enter|Tab\b|Rücktaste|Pfeil|Zahl/);
        expect(touchHint(en!, 'en'), key).not.toMatch(/[Cc]lick|[Ww]heel|Shift|Ctrl|\bAlt\b|Esc|Enter|Tab\b|Backspace|[Aa]rrow|[Nn]umber/);
    }
});
