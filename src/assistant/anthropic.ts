// Claude, straight from the browser: there is no server in between, so the person's own key goes to Anthropic and nowhere else.
import type Anthropic from '@anthropic-ai/sdk';
import type {Content, Hearing, Provider, Result, Session, ToolSpec, Turn} from './provider.ts';
import {ProviderError} from './provider.ts';
import type {AssistantSettings} from './settings.ts';

type Beta = Anthropic.Beta.Messages.BetaMessageParam;
type Block = Anthropic.Beta.Messages.BetaContentBlockParam;
type Part = Anthropic.Beta.Messages.BetaTextBlockParam | Anthropic.Beta.Messages.BetaImageBlockParam | Anthropic.Beta.Messages.BetaRequestDocumentBlock;
type Stream = Anthropic.Beta.Messages.MessageCreateParams;

const ROOM = 64_000;
/** a tool input that is no JSON at all, or a line that broke in the middle of an answer: asked again this often */
const AGAIN = 2;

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
        open({system, tools}): Session {
            const history: Beta[] = [];
            // the model is held for a conversation: what it thought is readable to itself only
            const {model, effort} = settings(), small = model.includes('haiku');
            const body = (): Stream => ({
                model, max_tokens: ROOM, system, messages: history,
                tools: tools.map(({name, description, input}: ToolSpec) => ({name, description, input_schema: input as unknown as Anthropic.Beta.Messages.BetaTool.InputSchema, eager_input_streaming: true})),
                cache_control: {type: 'ephemeral'},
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
                async turn(hear, signal): Promise<Turn> {
                    const {default: Claude} = await import('@anthropic-ai/sdk');
                    const client = new Claude({apiKey: settings().key, dangerouslyAllowBrowser: true});
                    for (let tried = 0; ; tried++) {
                        try {
                            return await once(client, body(), history, hear, signal);
                        } catch (e) {
                            if (signal.aborted || e instanceof Claude.APIUserAbortError) throw new DOMException('stopped', 'AbortError');
                            if (e instanceof Claude.APIError || tried >= AGAIN) throw explained(Claude, e);
                            hear.again();
                        }
                    }
                },
            };
        },
    };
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
    const usage = {in: u.input_tokens, out: u.output_tokens, read: u.cache_read_input_tokens ?? 0, write: u.cache_creation_input_tokens ?? 0};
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

function explained(Claude: typeof Anthropic, e: unknown): ProviderError {
    const text = e instanceof Error ? e.message : String(e);
    if (e instanceof Claude.APIConnectionError || e instanceof TypeError) return new ProviderError('offline', text);
    if (e instanceof Claude.AuthenticationError || e instanceof Claude.PermissionDeniedError) return new ProviderError('key', text);
    if (e instanceof Claude.RateLimitError) return new ProviderError('rate', text);
    if (e instanceof Claude.NotFoundError) return new ProviderError('model', text);
    if (e instanceof Claude.APIError) {
        if (/credit balance|billing/i.test(text)) return new ProviderError('credit', text);
        if (e.status === 413) return new ProviderError('large', text);
        if (e.status !== undefined && e.status >= 500) return new ProviderError('busy', text);
    }
    return new ProviderError('other', text);
}
