// Claude, straight from the browser with the person's own key; or through their server, where there is one that keeps the key.
import type Anthropic from '@anthropic-ai/sdk';
import type {Content, Dump, Hearing, Opening, Provider, Result, Session, ToolSpec, Turn, Usage} from './provider.ts';
import {ProviderError} from './provider.ts';
import {answers, findServer, OURS, signedOut} from '../io/server.ts';
import {dollars, type AssistantSettings} from './settings.ts';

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

/** what a conversation is held with from its first word to its last: changed in between, the model's own thoughts would no longer be valid */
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
    const provider: Provider = {
        open(o, dump?: Dump): Session {
            const history = [...(dump?.said ?? [])] as Beta[], now = settings();
            // the model is held for a conversation: what it thought is readable to itself only
            const head = (dump?.head as Head | undefined) ?? {...o, model: now.model, effort: now.effort};
            const {system, tools, model, effort} = head, small = model.includes('haiku');
            const body = (): Stream => ({
                model, max_tokens: ROOM, messages: history,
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
                price: (u: Usage) => dollars(model, u),
                anew: (next: Opening) => provider.open(next, {head: {...next, model, effort} satisfies Head, said: []}),
                async turn(hear, signal): Promise<Turn> {
                    const {default: Claude} = await import('@anthropic-ai/sdk');
                    const line = new Line(), server = await findServer();
                    // the server puts its own key in the place of this one
                    const client = new Claude({...(server?.key ? {apiKey: 'on-the-server', baseURL: server.base, defaultHeaders: OURS} : {apiKey: settings().key}), dangerouslyAllowBrowser: true, fetch: line.fetch});
                    for (let tried = 0; ; tried++) {
                        try {
                            const turn = await line.watched(signal, s => once(client, body(), history, hear, s));
                            return {...turn, usage: {...turn.usage, usd: dollars(model, turn.usage)}};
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
    return provider;
}

/**
 * A locked phone, or another app in front, freezes the page: the connection dies, and not every browser says so. The bytes tell,
 * also those the SDK keeps to itself (the server's signs of life while the model thinks).
 */
class Line {
    #heard = 0;
    fetch: typeof fetch = async (input, init) => {
        const r = await fetch(input, init);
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

async function once(client: Anthropic, body: Stream, history: Beta[], hear: Hearing, signal: AbortSignal): Promise<Turn> {
    const stream = client.beta.messages.stream(body, {signal});
    let asked: {id: string; name: string} | null = null;
    stream.on('text', delta => hear.text(delta));
    stream.on('streamEvent', e => {
        if (e.type !== 'content_block_start') return;
        asked = e.content_block.type === 'tool_use' ? {id: e.content_block.id, name: e.content_block.name} : null;
        if (asked) hear.call(asked.id, asked.name, {});
    });
    stream.on('inputJson', (_, soFar) => { if (asked) hear.call(asked.id, asked.name, soFar); });
    stream.on('contentBlock', b => { if (b.type === 'thinking' && b.thinking.trim()) hear.note(b.thinking.trim()); });
    const m = await stream.finalMessage(), u = m.usage;
    const usage = {in: u.input_tokens, out: u.output_tokens, read: u.cache_read_input_tokens ?? 0, write: u.cache_creation_input_tokens ?? 0, long: u.cache_creation?.ephemeral_1h_input_tokens ?? 0};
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
