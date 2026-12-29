// Texts in German and English. Every area registers its own dictionary (a `strings.ts` next to its code):
//   register({'plan.wall': {de: 'Wand', en: 'Wall'}});   t('plan.wall')   t('ui.items', {n: 3})
import type {Text} from '../catalog/types.ts';

export type Lang = 'de' | 'en';
const dict = new Map<string, Text>();
const listeners = new Set<() => void>();
let lang: Lang = 'de';

const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem('sh.lang');
if (stored === 'de' || stored === 'en') lang = stored;
else if (typeof navigator !== 'undefined' && navigator.language) lang = navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en';

export function register(entries: Record<string, Text>): void {
    for (const [k, v] of Object.entries(entries)) dict.set(k, v);
}
export const language = (): Lang => lang;
export function setLanguage(l: Lang): void {
    lang = l;
    if (typeof localStorage !== 'undefined') localStorage.setItem('sh.lang', l);
    for (const fn of listeners) fn();
}
export function onLanguage(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
}
export function t(key: string, vars?: Record<string, string | number>): string {
    let s = dict.get(key)?.[lang] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
}
/** A catalogue text in the current language. */
export const tx = (x: Text): string => x[lang];
/** 3.456 → "3,46 m" / "3.46 m" */
export function fmtLength(m: number, digits = 2): string {
    return `${m.toLocaleString(lang, {minimumFractionDigits: digits, maximumFractionDigits: digits})} m`;
}
export const fmtArea = (m2: number): string => `${m2.toLocaleString(lang, {minimumFractionDigits: 2, maximumFractionDigits: 2})} m²`;
