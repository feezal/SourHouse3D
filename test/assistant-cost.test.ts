import {describe, expect, it} from 'vitest';
import {describe as tell, news, knownOf, overview} from '../src/assistant/describe.ts';
import {systemText} from '../src/assistant/knowledge.ts';
import {MATTERS, tokensOf} from '../src/assistant/recap.ts';
import {Refs} from '../src/assistant/refs.ts';
import {dollars, MODELS} from '../src/assistant/settings.ts';
import {LOOKS, planSize, TOOLS} from '../src/assistant/tools.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {demoHome} from '../src/model/demo.ts';
import {Store} from '../src/model/store.ts';

// What a long conversation costs, before and after the measures against it. Everything here is made up: the course of the conversation has the shape of a
// real one (somebody walks through the house and takes photos, then small wishes), the house is the example. No model is asked, so nothing here says
// whether its answers are as good.

/** one message: minutes since the one before, photos, the rounds of the answer: tokens said, characters of results, pictures looked at */
interface Message { gap: number; photo?: boolean; changed?: boolean; rounds: {out: number; results?: number; eye?: number; house?: number; plan?: number; reads?: boolean}[] }
const build = (gap: number, more: Partial<Message> = {}): Message => ({gap, ...more, rounds: [{out: 700, eye: 1, plan: 1}, {out: 5000, results: 2800, eye: 1, plan: 1}, {out: 2600, results: 1500, eye: 2}, {out: 600, results: 500, eye: 1}, {out: 500}]});
const small = (gap: number, house = false): Message => ({gap, rounds: [{out: 700, results: 200, ...(house ? {house: 2} : {eye: 1, plan: 1})}, {out: 300}]});
const talk: Message[] = [
    {gap: 0, rounds: [{out: 600}]}, build(9, {photo: true, changed: true}), {gap: 14, changed: true, rounds: [{out: 200, reads: true}, {out: 400, results: 400}, {out: 250}]}, build(4, {photo: true}),
    build(22, {photo: true, changed: true}), small(11), small(3), build(35, {changed: true}), small(2, true), build(3), small(4, true), small(3, true), small(4), small(2, true), small(100, true), small(3),
];

const store = new Store(demoHome());
store.addReconciler(reconcileRooms);
store.update('x', () => undefined);
const doc = store.doc, refs = new Refs(), level = doc.levels[0]!.id, patches = (w: number, h: number) => Math.ceil(w / 28) * Math.ceil(h / 28);
const whole = tokensOf(tell(doc, refs, level).length), first = tokensOf(overview(doc, refs, level).length), INSTRUCTIONS = tokensOf(systemText().length + JSON.stringify(TOOLS).length);
const known = knownOf(doc, refs);
const moved = store.derive(doc, d => { for (const i of Object.values(d.items).slice(0, 5)) i.x += 0.2; }), since = tokensOf(news(moved, refs, known)!.length);

interface Policy { hour: boolean; eye: number; plan: number; house: number; again: number; lookup: number; recap: boolean; looks: number }
const plan = planSize(12, 10);
const BEFORE: Policy = {hour: false, eye: patches(1200, 800), plan: patches(1400, 1167), house: whole, again: whole, lookup: whole, recap: false, looks: 1};
const AFTER: Policy = {hour: true, eye: patches(...LOOKS.normal), plan: patches(...plan), house: first, again: since, lookup: first, recap: true, looks: 1};

function cost(p: Policy, model = MODELS[0]!.id): {usd: number; read: number; write: number; size: number; recaps: number} {
    const out = {usd: 0, read: 0, write: 0, size: 0, recaps: 0}, holds = p.hour ? 60 : 5;
    let size = INSTRUCTIONS, cached = 0, words = 0, now = 0, last = -Infinity;
    for (const [i, m] of talk.entries()) {
        now += m.gap;
        if (now - last >= holds) {
            cached = 0;
            const fresh = INSTRUCTIONS + words + first, price = (n: number) => dollars(model, {in: 0, out: 0, read: 2 * n, write: n, long: n});
            if (p.recap && i && price(size) - price(fresh) >= MATTERS) {
                size = fresh;
                out.recaps++;
            }
        }
        size += 60 + (m.photo ? 3700 : 0) + (i ? (m.changed ? p.again : 0) : p.house);
        words += 60;
        for (const r of m.rounds) {
            const write = size - cached;
            out.usd += dollars(model, {in: 2, out: r.out, read: cached, write, long: p.hour ? write : 0});
            out.read += cached;
            out.write += write;
            cached = size;
            last = now;
            now += r.out / 5000;
            // without a look a round may be saved too, which is not counted here
            size += r.out + tokensOf(r.results ?? 0) + (r.reads ? p.lookup : 0) + Math.round(p.looks * (((r.eye ?? 0) + (r.house ?? 0)) * p.eye + (r.plan ?? 0) * p.plan));
        }
        words += 350;
    }
    return {...out, size};
}

describe('what a long conversation costs', () => {
    it('is much less than it was', () => {
        const rows: [string, Policy][] = [
            ['before', BEFORE], ['only: cache for an hour', {...BEFORE, hour: true}], ['only: smaller pictures', {...BEFORE, eye: AFTER.eye, plan: AFTER.plan}],
            ['only: less of the house', {...BEFORE, house: first, again: since, lookup: first}], ['5 minutes, recap after each pause', {...AFTER, hour: false}], ['an hour, no recap', {...AFTER, recap: false}],
            ['after', AFTER], ['after, and half the looks', {...AFTER, looks: 0.5}],
        ];
        const was = cost(BEFORE).usd;
        const table = rows.map(([name, p]) => ({name, ...cost(p), less: Math.round((1 - cost(p).usd / was) * 100)}));
        if (process.env['SH_COST']) console.table(table.map(r => ({...r, usd: r.usd.toFixed(2), less: `${r.less} %`})));
        expect(cost(AFTER).usd).toBeLessThan(was * 0.6);
        // an hour is the better choice also with a pause of more than that in it
        expect(cost(AFTER).usd).toBeLessThan(cost({...AFTER, hour: false, recap: false}).usd);
        expect(cost(AFTER).recaps).toBe(1);
    });
    it('is counted by the price list: an hour in the cache costs more, and so does a long request to the small model', () => {
        expect(dollars('claude-opus-5-6', {in: 0, out: 0, read: 1e6, write: 2e6, long: 1e6})).toBeCloseTo(0.2 + 5 + 8);
        expect(dollars('claude-haiku-5-5', {in: 1e5, out: 0, read: 0, write: 0})).toBeCloseTo(0.01);
        expect(dollars('claude-haiku-5-5', {in: 1e5, out: 0, read: 1, write: 0})).toBeCloseTo(0.05);
    });
});
