// What the key has been used for this month, for everybody who asks through this server, and where to stop. It is our own estimate: the tokens
// Anthropic reports with every answer, times the price list below. A hard limit is set in the Anthropic Console.
// In SH_DATA: spent.json, {limit, month, usd}. An amount is checked before a request, never in the middle of an answer.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {whole} from './files.mjs';

/** Dollars per million tokens, the same as in src/assistant/settings.ts (test/server-spent.test.ts compares them). `above`: for all of a request that is larger than that. */
const PRICES = {
    'claude-opus-5-6': {in: 4, out: 20, read: 0.2, write: 5, long: 8},
    'claude-sonnet-5-6': {in: 2, out: 10, read: 0.1, write: 2.5, long: 4},
    'claude-haiku-5-5': {in: 0.1, out: 0.5, read: 0.01, write: 0.125, long: 0.2, above: {tokens: 100_000, in: 0.5, out: 2.5, read: 0.05, write: 0.625, long: 1}},
};
/** What one answer cost. A model that is not in the list counts as the dearest. */
export function dollars(model, u) {
    const base = PRICES[Object.keys(PRICES).find(id => String(model).startsWith(id))] ?? PRICES['claude-opus-5-6'];
    const n = k => (Number.isFinite(u[k]) ? u[k] : 0), read = n('cache_read_input_tokens'), write = n('cache_creation_input_tokens'), long = Math.min(write, u.cache_creation?.ephemeral_1h_input_tokens ?? 0);
    const p = base.above && n('input_tokens') + read + write > base.above.tokens ? base.above : base;
    return (n('input_tokens') * p.in + n('output_tokens') * p.out + read * p.read + (write - long) * p.write + long * p.long) / 1e6;
}
const monthOf = (at = new Date()) => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}`;

/** Listens to an answer on its way to the page and says at its end what it cost, also when it was cut off. */
export function meter(type, done) {
    let rest = '', model = '', usage = null, over = false, said = 0;
    const line = text => {
        if (!text.startsWith('data:')) return;
        try {
            const e = JSON.parse(text.slice(5));
            if (e.type === 'message_start') ({model, usage} = e.message);
            // it repeats what the start said, with the final numbers; what it leaves out stays
            else if (e.type === 'message_delta' && e.usage) {
                over = true;
                usage = {...usage, ...Object.fromEntries(Object.entries(e.usage).filter(([, v]) => v !== null))};
            } else if (e.type === 'content_block_delta') said += (e.delta.text ?? e.delta.thinking ?? e.delta.partial_json ?? '').length;
        } catch { /* nothing we understand */ }
    };
    // several bytes of one letter may come in two pieces
    const text = new TextDecoder(), sse = String(type).includes('event-stream');
    let ended = false;
    return {
        hear(piece) {
            rest += text.decode(piece, {stream: true});
            if (!sse) return;
            const lines = rest.split('\n');
            rest = lines.pop();
            lines.forEach(line);
        },
        end() {
            if (ended) return;
            ended = true;
            if (!sse) {
                try {
                    ({model, usage} = JSON.parse(rest));
                } catch { /* an error of the way */ }
            }
            // stopped in the middle: nobody says how much had been written until then
            if (usage && sse && !over) usage = {...usage, output_tokens: Math.max(usage.output_tokens ?? 0, Math.ceil(said / 3))};
            if (usage) done(dollars(model, usage));
        },
    };
}

export function makeSpent(folder) {
    const file = join(folder, 'spent.json');
    let it = {limit: 0, month: monthOf(), usd: 0};
    try {
        const was = JSON.parse(readFileSync(file, 'utf8'));
        for (const k of ['limit', 'usd']) if (Number.isFinite(was[k]) && was[k] >= 0) it[k] = was[k];
        if (/^\d{4}-\d\d$/.test(was.month)) it.month = was.month;
    } catch (e) {
        if (e.code !== 'ENOENT') console.error('spent.json cannot be read:', e.code ?? e.name);
    }
    const now = () => {
        if (it.month !== monthOf()) it = {...it, month: monthOf(), usd: 0};
        return it;
    };
    let writing = Promise.resolve();
    const keep = () => (writing = writing.catch(() => undefined).then(() => whole(file, JSON.stringify(it))));
    return {
        state: () => ({limit: now().limit, usd: Math.round(it.usd * 1e4) / 1e4, month: it.month}),
        reached: () => now().limit > 0 && it.usd >= it.limit,
        add(usd) {
            now().usd += usd;
            keep().catch(e => console.error('what was spent could not be kept:', e.code ?? e.name));
        },
        async setLimit(limit) {
            now().limit = limit;
            await keep();
        },
    };
}
