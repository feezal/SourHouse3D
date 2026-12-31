// Claude, straight from the browser with the person's own key; or through their server, where there is one that keeps the key.
import type Anthropic from '@anthropic-ai/sdk';
import type {Content, Dump, Hearing, Provider, Result, Session, ToolSpec, Turn, Usage} from './provider.ts';
import {ProviderError} from './provider.ts';
import {answers, findServer, OURS, signedOut} from '../io/server.ts';
import {dollars, reachedHere, spendHere, type AssistantSettings} from './settings.ts';

type Beta = Anthropic.Beta.Messages.BetaMessageParam;
type Block = Anthropic.Beta.Messages.BetaContentBlockParam;
type Part = Anthropic.Beta.Messages.BetaTextBlockParam | Anthropic.Beta.Messages.BetaImageBlockParam | Anthropic.Beta.Messages.BetaRequestDocumentBlock;
type Stream = Anthropic.Beta.Messages.MessageCreateParams;

const ROOM = 64_000;
/** a tool input that is no JSON at all, or a line that broke in the middle of an answer: asked again this often */
const AGAIN = 2;
/** a phone that was locked: so long after waking up nothing need come before the line counts as dead (ms) */
const SILENCE = 30_000, TICK = 5000;

/**
 * People look at what was built, walk through a room, take a photo: minutes pass between two messages, and after five of them the whole conversation would be
 * written into the cache once more. For an hour writing costs 2x instead of 1.25x of the input price, but each word is written once.
 */
const CACHE = {type: 'ephemeral', ttl: '1h'} as const;

/** What a conversation is held with. The words and tools stay from the first to the last. Model and effort may be changed between two messages: thoughts the next model cannot read are left out on the other side. */
interface Head { system: string; tools: ToolSpec[]; model: AssistantSettings['model']; effort: AssistantSettings['effort'] }

const part = (c: Content): Part =>
    c.kind === 'text' ? {type: 'text', text: c.text}
        : c.kind === 'picture' ? {type: 'image', source: {type: 'base64', media_type: 'image/jpeg', data: c.data}}
            : {type: 'document', title: c.name, source: {type: 'base64', media_type: 'application/pdf', data: c.data}};

/**
 * What of an answer goes back into the conversation. When another model has taken over in the middle, the first one's
 * thinking and half-made tool calls are no part of what the second one said.
 */
export function kept(content: readonly Block[]): Block[] {
    const over = content.findLastIndex(b => b.type === 'fallback');
    return content.filter((b, i) => i > over || !['thinking', 'redacted_thinking', 'tool_use'].includes(b.type));
}

export function anthropic(settings: () => AssistantSettings): Provider {
    return {
        open(o, dump?: Dump): Session {
            const history = [...(dump?.said ?? [])] as Beta[], now = settings();
            let head: Head = (dump?.head as Head | undefined) ?? {...o, model: now.model, effort: now.effort};
            const {system, tools} = head;
            const body = ({model, effort}: Head, small = model.includes('haiku')): Stream => ({
                model, max_tokens: ROOM, messages: [SAID as unknown as Beta],
                // marked by itself: the next conversation, or this one begun anew, finds the instructions still there
                system: [{type: 'text', text: system, cache_control: CACHE}],
                tools: tools.map(({name, description, input}: ToolSpec) => ({name, description, input_schema: input as unknown as Anthropic.Beta.Messages.BetaTool.InputSchema, eager_input_streaming: true})),
                cache_control: CACHE,
                output_config: {effort},
                // the notes between two tools are shown as they come; the small model has none
                thinking: small ? {type: 'adaptive'} : {type: 'adaptive', display: 'updates'},
                // what a safety check stops by mistake is taken over by another model instead of ending in nothing
                ...(small ? {} : {betas: ['server-side-fallback-2026-07-01', 'thinking-display-updates-2026-08-18'], fallbacks: 'default' as const}),
            });
            return {
                say: content => void history.push({role: 'user', content: content.map(part)}),
                answer: (results: Result[]) => void history.push({
                    role: 'user',
                    content: results.map(r => ({type: 'tool_result', tool_use_id: r.id, content: r.content.map(part) as Anthropic.Beta.Messages.BetaToolResultBlockParam['content'], ...(r.failed ? {is_error: true} : {})})),
                }),
                mark: () => history.length,
                back: to => void history.splice(to),
                dump: () => ({head, said: history}),
                rounds: () => {
                    const spoke = history.findLastIndex(m => m.role === 'user' && Array.isArray(m.content) && !m.content.some(b => b.type === 'tool_result'));
                    return history.slice(spoke + 1).filter(m => m.role === 'assistant').length;
                },
                price: (u: Usage, next = false) => dollars(next ? settings().model : head.model, u),
                get switched() {
                    const s = settings();
                    return s.model !== head.model || s.effort !== head.effort;
                },
                adopt() {
                    const {model, effort} = settings();
                    head = {...head, model, effort};
                },
                async turn(hear, signal): Promise<Turn> {
                    const {default: Claude} = await import('@anthropic-ai/sdk');
                    const line = new Line(history), server = await findServer(), {model} = head;
                    // with the key on the server the server counts, for everybody who uses it; an older one and the desktop application do not
                    const own = !server?.key || !server.spent;
                    if (own && reachedHere()) throw new ProviderError('limit', '');
                    // the server puts its own key in the place of this one
                    const client = new Claude({...(server?.key ? {apiKey: 'on-the-server', baseURL: server.base, defaultHeaders: OURS} : {apiKey: settings().key}), dangerouslyAllowBrowser: true, fetch: line.fetch});
                    for (let tried = 0; ; tried++) {
                        try {
                            const turn = await line.watched(signal, s => once(client, body(head), history, hear, s, broken => { if (own) spendHere(dollars(model, broken)); })), usd = dollars(model, turn.usage);
                            if (own) spendHere(usd);
                            return {...turn, usage: {...turn.usage, usd}};
                        } catch (e) {
                            if (signal.aborted) throw new DOMException('stopped', 'AbortError');
                            // an abort that is not the person's: the line was dead
                            const dead = e instanceof Claude.APIUserAbortError;
                            if ((e instanceof Claude.APIError && !dead) || tried >= AGAIN) throw await explained(Claude, e, Boolean(server?.key));
                            hear.again();
                        }
                    }
                },
            };
        },
    };
}

/** stands in what the SDK writes for all that was said */
const SAID = 'sourhouse:said';
/**
 * The conversation as one body. With photos it is tens of megabytes, and it goes out with every step: written as one text each time it would need three times
 * that for a moment, more than a phone has left. So every message is turned into bytes once, which the browser keeps outside the page's memory, and a
 * request is put together from them. Messages never change once they are said.
 */
const bytes = new WeakMap<object, Blob>();
export function bodyOf(text: string, said: readonly object[]): Blob {
    const mark = JSON.stringify([SAID]), at = text.indexOf(mark), parts: (string | Blob)[] = [text.slice(0, at), '['];
    said.forEach((m, i) => {
        let b = bytes.get(m);
        if (!b) bytes.set(m, b = new Blob([JSON.stringify(m)]));
        if (i) parts.push(',');
        parts.push(b);
    });
    return new Blob([...parts, ']', text.slice(at + mark.length)], {type: 'application/json'});
}

/**
 * A locked phone, or another app in front, freezes the page: the connection dies, and not every browser says so. The bytes tell,
 * also those the SDK keeps to itself (the server's signs of life while the model thinks).
 */
class Line {
    #heard = 0;
    readonly #said: readonly object[];
    constructor(said: readonly object[]) {
        this.#said = said;
    }
    fetch: typeof fetch = async (input, init) => {
        const r = await fetch(input, typeof init?.body === 'string' && init.body.includes(SAID) ? {...init, body: bodyOf(init.body, this.#said)} : init);
        this.#heard = Date.now();
        if (!r.body) return r;
        const body = r.body.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
            transform: (piece, to) => {
                this.#heard = Date.now();
                to.enqueue(piece);
            },
        }));
        return new Response(body, {status: r.status, statusText: r.statusText, headers: r.headers});
    };
    async watched<T>(signal: AbortSignal, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
        const own = new AbortController(), stop = () => own.abort();
        let tick = Date.now(), woke = 0;
        const timer = setInterval(() => {
            const now = Date.now();
            // the clock stood still: the page did too
            if (now - tick > 3 * TICK) woke = now;
            tick = now;
            if (woke && this.#heard > woke) woke = 0;
            if (woke && now - woke > SILENCE) stop();
        }, TICK);
        signal.addEventListener('abort', stop);
        if (signal.aborted) stop();
        try {
            return await work(own.signal);
        } finally {
            clearInterval(timer);
            signal.removeEventListener('abort', stop);
        }
    }
}

const used = (u: Anthropic.Beta.Messages.BetaUsage): Usage => ({in: u.input_tokens, out: u.output_tokens, read: u.cache_read_input_tokens ?? 0, write: u.cache_creation_input_tokens ?? 0, long: u.cache_creation?.ephemeral_1h_input_tokens ?? 0});

/** `broken`: told what an answer has used that did not come to its end; what had been written until then is estimated */
async function once(client: Anthropic, body: Stream, history: Beta[], hear: Hearing, signal: AbortSignal, broken: (u: Usage) => void): Promise<Turn> {
    const stream = client.beta.messages.stream(body, {signal});
    let asked: {id: string; name: string} | null = null;
    stream.on('text', delta => hear.text(delta));
    let begun: Usage | null = null, letters = 0;
    stream.on('streamEvent', e => {
        if (e.type === 'message_start') begun = used(e.message.usage);
        else if (e.type === 'content_block_delta') letters += (e.delta.type === 'text_delta' ? e.delta.text : e.delta.type === 'thinking_delta' ? e.delta.thinking : e.delta.type === 'input_json_delta' ? e.delta.partial_json : '').length;
        if (e.type !== 'content_block_start') return;
        asked = e.content_block.type === 'tool_use' ? {id: e.content_block.id, name: e.content_block.name} : null;
        if (asked) hear.call(asked.id, asked.name, {});
    });
    stream.on('inputJson', (_, soFar) => { if (asked) hear.call(asked.id, asked.name, soFar); });
    stream.on('contentBlock', b => { if (b.type === 'thinking' && b.thinking.trim()) hear.note(b.thinking.trim()); });
    const m = await stream.finalMessage().catch((e: unknown) => {
        if (begun) broken({...begun, out: Math.max(begun.out, Math.ceil(letters / 3))});
        throw e;
    }), usage = used(m.usage);
    const stop = m.stop_reason;
    // half an answer that nobody stands behind does not go into the conversation
    if (stop === 'refusal') return {calls: [], stop: 'refused', usage};
    if (stop === 'model_context_window_exceeded') return {calls: [], stop: 'full', usage};
    if (stop === 'schema_enforcement_failed') throw new Error('the answer did not fit its schema');
    const content = kept(m.content as Block[]);
    history.push({role: 'assistant', content});
    const calls = content.flatMap(b => (b.type === 'tool_use' ? [{id: b.id, name: b.name, input: b.input}] : []));
    // only what was asked for to the end is carried out; the caller answers the rest all the same
    return {calls, stop: stop === 'tool_use' && calls.length ? 'tools' : stop === 'max_tokens' || calls.length ? 'cut' : 'done', usage};
}

/** `through`: the way goes over the person's own server */
async function explained(Claude: typeof Anthropic, e: unknown, through: boolean): Promise<ProviderError> {
    const text = e instanceof Error ? e.message : String(e);
    if (e instanceof Claude.APIConnectionError || e instanceof Claude.APIUserAbortError || e instanceof TypeError) {
        return new ProviderError(navigator.onLine === false ? 'nonet' : !through ? 'offline' : await answers() ? 'line' : 'server', text);
    }
    if (e instanceof Claude.AuthenticationError && text.includes('login_required')) {
        signedOut();
        return new ProviderError('login', text);
    }
    if (e instanceof Claude.PermissionDeniedError && text.includes('limit_reached')) return new ProviderError('limit', '');
    if (e instanceof Claude.AuthenticationError || e instanceof Claude.PermissionDeniedError) return new ProviderError('key', text);
    if (e instanceof Claude.RateLimitError) return new ProviderError('rate', text);
    if (e instanceof Claude.NotFoundError) return new ProviderError('model', text);
    if (e instanceof Claude.APIError) {
        if (/credit balance|billing/i.test(text)) return new ProviderError('credit', text);
        // also in the middle of an answer, where there is no status any more
        if (e.status === 529 || e.type === 'overloaded_error') return new ProviderError('busy', text);
        if (e.status === 502 && text.includes('cannot reach')) return new ProviderError('offline', text);
        if (e.status === 413) return new ProviderError('large', text);
        // the server marks what it only passes on; without the mark it is its own trouble, or that of the web server before it
        if (e.status !== undefined && e.status >= 500) return new ProviderError(through && !e.headers?.has('x-sourhouse-from') && !e.headers?.has('request-id') ? 'server' : 'busy', text);
    }
    return new ProviderError('other', text);
}
