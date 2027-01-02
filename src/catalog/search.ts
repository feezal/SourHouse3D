// Looking for things of the catalogue by what somebody types or asks for. One search for the panel, the command palette and the assistant. Pure.
import {freshOf, sizesFor} from './index.ts';
import {GROUPS, PLACE_WORDS, areaOf, groupOf, groupsOf, isOutdoor, placesOf, type AreaId, type Place} from './groups.ts';
import {spreadOut} from './spread.ts';
import type {ItemSize, ItemType} from './types.ts';

export const MARKS = ['modern', 'flatpack'] as const;
export type Mark = typeof MARKS[number];
/** what people call the things of a mark, both languages */
export const MARK_WORDS: Record<Mark, string> = {
    modern: 'moderne klassische mid-century midcentury fünfziger sechziger zwanziger 50er 60er retro vintage modern modernist fifties sixties twenties 50s 60s',
    flatpack: 'mitnahmemöbel selbstaufbau möbelhaus modular flatpack flat-pack self-assembly',
};
type Mount = ItemType['mount'];
const MOUNT_WORDS: Record<Mount, string> = {wall: 'wand wandmontage wall wall-mounted', ceiling: 'decke deckenmontage ceiling', floor: 'boden stehend floor'};
const OUTDOOR_WORDS = 'draußen außen aussen outdoor outdoors outside exterior', INDOOR_WORDS = 'drinnen innen indoor indoors inside';
/** before a number they make it a limit: "bis 60" */
const LIMIT_WORDS = new Set(['bis', 'max', 'maximal', 'hochstens', 'unter', 'under', 'most', 'to', 'below']);

export interface Query {
    /** words, measures ("180", "1,8 m", "90x200") and limits ("bis 60") as somebody types them */
    text?: string;
    /** a group of catalog/groups.ts; its guests count */
    group?: string;
    area?: AreaId;
    place?: Place;
    mount?: Mount;
    outdoor?: boolean;
    mark?: Mark;
    /** it, or one of its ready-made sizes, is at most so large (metres) */
    maxWidth?: number;
    maxDepth?: number;
    maxHeight?: number;
}
export interface Hit {
    type: ItemType;
    /** smaller is better */
    score: number;
    /** the ready-made size (index into `sizesFor`) that is what was asked for */
    size?: number;
}

export const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
const split = (s: string): string[] => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
const set = (s: string): Set<string> => new Set(split(s));

/** what was typed, taken apart */
export interface Understood {
    words: string[];
    /** lengths that have to be one of its measures (metres) */
    measures: number[];
    /** "bis 60": its width at most (metres) */
    limit?: number;
}
/** A number as a length in metres: who types 180 means centimetres, who types 1,8 metres. */
const metres = (n: number, unit: string): number => (unit === 'mm' ? n / 1000 : unit === 'cm' ? n / 100 : unit === 'm' ? n : n >= 10 ? n / 100 : n);
export function understand(text: string): Understood {
    const out: Understood = {words: [], measures: []};
    // "90x200" and "90 × 200" are two measures
    const tokens = fold(text).replace(/(\d)\s*[x×]\s*(?=\d)/g, '$1 ').split(/\s+/).filter(Boolean);
    let limit = false;
    for (const token of tokens) {
        const m = /^(\d+(?:[.,]\d+)?)(mm|cm|m)?$/.exec(token);
        if (m) {
            const v = metres(Number(m[1]!.replace(',', '.')), m[2] ?? '');
            if (limit) out.limit = v;
            else out.measures.push(v);
            limit = false;
            continue;
        }
        if (LIMIT_WORDS.has(token)) {
            limit = true;
            continue;
        }
        limit = false;
        // units and fillers that stand alone say nothing
        if (['cm', 'mm', 'm', 'breit', 'wide', 'x'].includes(token)) continue;
        out.words.push(...split(token));
    }
    return out;
}

interface Card { name: string[]; more: Set<string>; group: Set<string>; places: Set<string> }
const cards = new WeakMap<ItemType, Card>();
const PLACE_SETS = new Map((Object.keys(PLACE_WORDS) as Place[]).map(p => [p, set(PLACE_WORDS[p])]));
/** What a type can be found by: its names; its keywords and id; what its groups, its marks and where it goes are called. */
function cardOf(x: ItemType): Card {
    let c = cards.get(x);
    if (c) return c;
    const groups = groupsOf(x);
    c = {
        name: [...split(x.name.de), ...split(x.name.en)],
        more: set(`${x.keywords?.join(' ') ?? ''} ${x.id.replace(/^asset:.*/, '')}`),
        group: set(`${groups.map(g => `${g.name.de} ${g.name.en} ${g.words}`).join(' ')} ${areaOf(groups[0]!).name.de} ${areaOf(groups[0]!).name.en} ${MARKS.filter(k => x[k]).map(k => MARK_WORDS[k]).join(' ')}`),
        places: new Set([...placesOf(x).flatMap(p => [...PLACE_SETS.get(p)!]), ...split(MOUNT_WORDS[x.mount]), ...split(isOutdoor(x) ? OUTDOOR_WORDS : INDOOR_WORDS)]),
    };
    cards.set(x, c);
    return c;
}
const starts = (words: Iterable<string>, w: string): boolean => { for (const x of words) if (x.startsWith(w)) return true; return false; };
/**
 * How well a word fits a type, or -1. A name is also found by the end of a compound ("tonne" in Mülltonne) and, with four letters or more,
 * by its middle; everything else only by the beginning of a word, or "pv" finds a van and "auto" a coffee machine.
 */
function fits(c: Card, w: string): number {
    if (c.name.includes(w)) return 0;
    if (starts(c.name, w)) return 1;
    if (w.length >= 3 && c.name.some(x => x.endsWith(w))) return 2;
    if (c.more.has(w)) return 2;
    if (w.length >= 2 && starts(c.more, w)) return 3;
    if (w.length >= 4 && c.name.some(x => x.includes(w))) return 4;
    if (w.length >= 3 && starts(c.group, w)) return 5;
    if (w.length >= 3 && starts(c.places, w)) return 6;
    return -1;
}

const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.0051;
const numbers = (label: string): number[] => [...label.matchAll(/\d+(?:[.,]\d+)?/g)].map(m => Number(m[0].replace(',', '.')) / 100);
const labelOf = (l: string | {de: string; en: string}): string => (typeof l === 'string' ? l : l.de);
/** Whether a size has all these measures: as its width, depth or height, or in what it is called ("180 × 200" is the mattress of a bed that is 186 wide). */
const measured = (size: ItemSize, label: string, measures: readonly number[]): boolean =>
    measures.every(m => near(size.w, m) || near(size.d, m) || near(size.h, m) || numbers(label).some(n => near(n, m)));
const within = (size: ItemSize, q: Query, limit: number | undefined): boolean =>
    size.w <= Math.min(q.maxWidth ?? Infinity, limit ?? Infinity) + 1e-6 && size.d <= (q.maxDepth ?? Infinity) + 1e-6 && size.h <= (q.maxHeight ?? Infinity) + 1e-6;

/** The types that fit, the best first; without a text all that pass the other conditions, in their order. */
export function findItems(types: readonly ItemType[], q: Query, lang: 'de' | 'en' = 'de'): Hit[] {
    const said = understand(q.text ?? ''), sized = said.measures.length > 0 || said.limit !== undefined || q.maxWidth !== undefined || q.maxDepth !== undefined || q.maxHeight !== undefined;
    const group = q.group === undefined ? undefined : GROUPS.find(g => g.id === q.group);
    const hits: (Hit & {at: number})[] = [];
    spreadOut(types).forEach((type, at) => {
        if (q.group !== undefined && !(group && groupsOf(type).includes(group))) return;
        if (q.area !== undefined && groupOf(type).area !== q.area) return;
        if (q.place !== undefined && !placesOf(type).some(p => p === q.place || p === 'anywhere')) return;
        if (q.mount !== undefined && type.mount !== q.mount) return;
        if (q.outdoor !== undefined && isOutdoor(type) !== q.outdoor) return;
        if (q.mark !== undefined && !type[q.mark]) return;
        const card = cardOf(type);
        let score = 0;
        for (const w of said.words) {
            const s = fits(card, w);
            if (s < 0) return;
            score += s;
        }
        // the name in the language one reads comes before the same word in the other
        if (said.words.length && !split(type.name[lang]).some(x => x.includes(said.words[0]!))) score += 0.5;
        let size: number | undefined;
        if (sized) {
            const fresh = freshOf(type).size, ok = (s: ItemSize, label: string) => measured(s, label, said.measures) && within(s, q, said.limit);
            // a measure somebody typed is shown as the ready-made size that has it; a limit alone leaves a piece that fits as it comes
            const preset = sizesFor(type).findIndex(s => ok(s.size, labelOf(s.label)));
            if (preset >= 0 && (said.measures.length || !ok(fresh, ''))) size = preset;
            else if (!ok(fresh, '')) return;
        }
        hits.push({type, score, at, ...(size === undefined ? {} : {size})});
    });
    return hits.sort((a, b) => a.score - b.score || a.at - b.at).map(h => ({type: h.type, score: h.score, ...(h.size === undefined ? {} : {size: h.size})}));
}
