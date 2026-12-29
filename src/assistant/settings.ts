// Key, model and thoroughness. They belong to this browser: not to the house, not to any file, not to an export.
// The key is empty here where a server keeps it (io/server.ts).
import type {Usage} from './provider.ts';

/** Dollars per million tokens. `write`: kept for five minutes, `long`: for an hour. */
export interface Price { in: number; out: number; read: number; write: number; long: number }
export type ModelId = 'claude-opus-5-6' | 'claude-sonnet-5-6' | 'claude-haiku-5-5';
/** `above`: a request with more tokens than that going in has another price, all of it */
interface Model { id: ModelId; name: string; /** so many tokens it can have before it at once */ room: number; price: Price; above?: {tokens: number; price: Price} }
export const MODELS: readonly Model[] = [
    {id: 'claude-opus-5-6', name: 'Claude Opus 5.6', room: 1_000_000, price: {in: 4, out: 20, read: 0.2, write: 5, long: 8}},
    {id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', room: 1_000_000, price: {in: 2, out: 10, read: 0.1, write: 2.5, long: 4}},
    {id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', room: 1_000_000, price: {in: 0.1, out: 0.5, read: 0.01, write: 0.125, long: 0.2}, above: {tokens: 100_000, price: {in: 0.5, out: 2.5, read: 0.05, write: 0.625, long: 1}}},
];
/** What one request costs, in dollars. An unknown model is billed as the dearest one. */
export function dollars(model: string, u: Usage): number {
    const m = MODELS.find(x => x.id === model) ?? MODELS[0]!, long = u.long ?? 0;
    const p = m.above && u.in + u.read + u.write > m.above.tokens ? m.above.price : m.price;
    return (u.in * p.in + u.out * p.out + u.read * p.read + (u.write - long) * p.write + long * p.long) / 1e6;
}
export const EFFORTS = ['low', 'medium', 'high'] as const;
export type Effort = (typeof EFFORTS)[number];

export interface AssistantSettings { key: string; model: ModelId; effort: Effort; /** the person does not want the key on the server */ here: boolean; /** an answer stops and asks when it has cost so much (dollars); 0: never */ ask: number; /** so much in a month from this browser, where no server keeps the key; 0: no limit */ month: number }

const ENTRY = 'sh.assistant';
const DEFAULTS: AssistantSettings = {key: '', model: 'claude-opus-5-6', effort: 'medium', here: false, ask: 0, month: 0};

const amount = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

export function readSettings(): AssistantSettings {
    try {
        const s = JSON.parse(localStorage.getItem(ENTRY) ?? '{}') as Partial<AssistantSettings>;
        return {
            key: typeof s.key === 'string' ? s.key : '',
            model: MODELS.find(m => m.id === s.model)?.id ?? DEFAULTS.model,
            effort: EFFORTS.find(e => e === s.effort) ?? DEFAULTS.effort,
            here: s.here === true,
            ask: amount(s.ask),
            month: amount(s.month),
        };
    } catch {
        return {...DEFAULTS};
    }
}
export function writeSettings(patch: Partial<AssistantSettings>): AssistantSettings {
    const s = {...readSettings(), ...patch};
    try {
        localStorage.setItem(ENTRY, JSON.stringify(s));
    } catch { /* private mode: it holds until the page is closed, and then it is asked for again */ }
    return s;
}

// What was spent from this browser in this month, for the limit. Where the key lies on the server, the server does this for everybody (server/spent.mjs).
const SPENT = 'sh.assistant.spent';
const thisMonth = (at = new Date()): string => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}`;
/** in private mode: as long as the page is there */
let aside = {month: '', usd: 0};
export function spentHere(): number {
    let s: {month?: unknown; usd?: unknown} = aside;
    try {
        s = JSON.parse(localStorage.getItem(SPENT) ?? 'null') as typeof s | null ?? aside;
    } catch { /* what this page knows itself */ }
    return s.month === thisMonth() ? amount(s.usd) : 0;
}
export function spendHere(usd: number): void {
    aside = {month: thisMonth(), usd: spentHere() + usd};
    try {
        localStorage.setItem(SPENT, JSON.stringify(aside));
    } catch { /* see above */ }
}
export function reachedHere(): boolean {
    const {month} = readSettings();
    return month > 0 && spentHere() >= month;
}
