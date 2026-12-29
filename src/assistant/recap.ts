// A conversation that was left for a while and has grown long: what it costs to go on with all of it, and what was said in it in short.
// The recap is put together here, from the words themselves: asking the model for one would mean to pay for the whole conversation once more
// (nothing of it is at hand any more), or to let it write from these same words, which costs more than sending them and loses some.
import {t} from '../i18n/index.ts';
import './strings.ts';
import type {Answer, End, Entry} from './chat.ts';
import type {Usage} from './provider.ts';

/** How to go on after a long pause: with a recap, with nothing, with everything as it was. */
export type Way = 'recap' | 'new' | 'all';
export const WAYS: readonly Way[] = ['recap', 'new', 'all'];
/** Below this nobody is asked (dollars): so much must be saved by leaving the old conversation behind. */
export const MATTERS = 0.25;
/** A recap is at most about so long (characters). The person's own words are never shortened for it. `noted`: where the notes of the house hold what matters. */
const LONGEST = 24_000, NOTED = 12_000, ENOUGH = 5;

/** Characters in a token, for what goes to the model from here: numbers, short names, German. Measured in a real conversation. */
const PER_TOKEN = 1.8;
export const tokensOf = (characters: number): number => Math.ceil(characters / PER_TOKEN);
/** What the next message is billed at least: everything written into the cache once, and read by the two rounds an answer usually takes after its first. */
export const firstWrite = (tokens: number): Usage => ({in: 0, out: 0, read: 2 * tokens, write: tokens, long: tokens});

const cut = (s: string, to: number): string => (s.length > to ? `${s.slice(0, to).trimEnd()} …` : s);

/** 0: everything that was to be read. 1: without what was thought aloud, answers cut. 2: of the older answers only what was done. */
function lines(e: Entry, how: 0 | 1 | 2): string[] {
    if (e.who === 'me') {
        const photos = e.photos.map(p => `${p.id} (${cut(p.name.replace(/\s+/g, ' '), 60)})`).join(', ');
        return [`${t('ai.recap.person')}: ${[e.text.trim(), photos && `[${photos}]`].filter(Boolean).join(' ')}`];
    }
    const out: string[] = [];
    for (const p of e.pieces) {
        if (p.kind === 'text' && how < 2) out.push(cut(p.text.trim(), how ? 500 : Infinity));
        else if (p.kind === 'note' && how < 1) out.push(`(${p.text})`);
        else if (p.kind === 'step' && p.tool === 'change_house' && (p.state === 'done' || p.state === 'partly')) out.push(`→ ${p.summary || t('ai.step.change_house')}${p.names?.length ? ` [${p.names.join(', ')}]` : ''}${p.state === 'partly' ? ` (${t('ai.step.partly')})` : ''}`);
    }
    if (e.undone) out.push(`→ ${t('ai.undone')}`);
    return out.length ? [`${t('ai.name')}: ${out.filter(Boolean).join('\n')}`] : [];
}

/** what was said is itself the trouble: it is taken back and put into the field again */
export const TAKEN_BACK: readonly (End | undefined)[] = ['refused', 'large', 'model', 'other'];
const takenBack = (e?: Entry): boolean => e?.who === 'it' && TAKEN_BACK.includes(e.end);

/** What was said since the last new beginning, in the words that were used: without pictures, results of tools and thoughts. */
export function recap(entries: readonly Entry[], notes = 0): string {
    const longest = notes >= ENOUGH ? NOTED : LONGEST;
    const from = entries.findLastIndex(e => e.who === 'me' && e.begins?.way === 'new'), said = entries.slice(Math.max(0, from)).filter((e, i, all) => !takenBack(e.who === 'me' ? all[i + 1] : e));
    const near = said.length - 6;
    let text = '';
    for (const how of [0, 1, 2] as const) {
        text = said.flatMap((e, i) => lines(e, i >= near ? (how ? 1 : 0) : how)).join('\n').replace(/<\/?(?:recap|state)>/gi, '');
        if (text.length <= longest) break;
    }
    return text;
}

/** How large the conversation is that the model has before it, in tokens; 0 when it has answered nothing since the last new beginning. */
export function sizeOf(entries: readonly Entry[], rounds: number): number {
    const a = entries.slice(entries.findLastIndex(e => e.who === 'me' && e.begins) + 1).findLast((e): e is Answer => e.who === 'it' && e.usage.out > 0 && !takenBack(e));
    if (!a) return 0;
    const last = a.rounds?.at(-1);
    if (last) return last.in + last.read + last.write + last.out;
    // from before each round was kept: the mean of its rounds
    return Math.round((a.usage.in + a.usage.read + a.usage.write + a.usage.out) / Math.max(1, rounds));
}
