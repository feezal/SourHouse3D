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
export const tx = (x: Text | string): string => (typeof x === 'string' ? x : x[lang]);
/** 3.456 → "3,46 m" / "3.46 m" */
export function fmtLength(m: number, digits = 2): string {
    return `${m.toLocaleString(lang, {minimumFractionDigits: digits, maximumFractionDigits: digits})} m`;
}
export const fmtArea = (m2: number): string => `${m2.toLocaleString(lang, {minimumFractionDigits: 2, maximumFractionDigits: 2})} m²`;
/** "today, 14:20"; the year only when it is another one */
export function fmtWhen(time: number, now = new Date()): string {
    const d = new Date(time), lang = language();
    const clock = d.toLocaleTimeString(lang, {hour: '2-digit', minute: '2-digit'});
    const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const days = Math.round((midnight(now) - midnight(d)) / 86_400_000);
    const day = days === 0 || days === 1
        ? new Intl.RelativeTimeFormat(lang, {numeric: 'auto'}).format(-days, 'day')
        : d.toLocaleDateString(lang, {day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : {year: 'numeric'})});
    return `${day}, ${clock}`;
}
