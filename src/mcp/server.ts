// The MCP server itself: one HTTP request as text in, one answer as text out. The protocol is the official SDK's, in its present version and in those before
// (`initialize`); nothing is remembered between two requests. Is loaded with the first request, and only in the desktop application (page.ts).
import {createMcpHandler, Server, type CallToolResult, type ListToolsResult} from '@modelcontextprotocol/server';
import type {McpAnswer, McpRequest, Program} from './contract.ts';
import {instructions} from './guide.ts';
import {specsFor} from './specs.ts';
import type {Reply, Work} from './work.ts';

/** what goes back; the rest of the SDK's headers is about a line that is not ours */
const HEADERS = ['content-type', 'allow', 'cache-control', 'mcp-protocol-version'];

/** Where the request says it came to does not matter any more: the main process has checked that. */
const HERE = 'http://127.0.0.1/mcp';

export function mcpServer(work: Pick<Work, 'call'>, version: string): (r: McpRequest, signal?: AbortSignal) => Promise<McpAnswer> {
    const handler = createMcpHandler(({authInfo}) => {
        const program = authInfo!.extra!['program'] as Program, signal = authInfo!.extra!['signal'] as AbortSignal | undefined;
        const server = new Server({name: 'sourhouse3d', title: 'SourHouse3D', version}, {capabilities: {tools: {}}, instructions: instructions(program)});
        server.setRequestHandler('tools/list', () => ({
            tools: specsFor(program).map(s => ({
                name: s.name, title: s.title, description: s.description, inputSchema: s.input,
                annotations: {title: s.title, readOnlyHint: s.reads, destructiveHint: !s.reads, idempotentHint: s.reads, openWorldHint: false},
            })),
        }) as unknown as ListToolsResult);
        server.setRequestHandler('tools/call', async ({params}) => result(await work.call(program, params.name, params.arguments, signal)));
        return server;
    }, {onerror: e => console.warn('mcp:', e.message)});
    return async (r, signal) => {
        const answer = (status: number, body: string, headers: Record<string, string> = {'content-type': 'application/json'}): McpAnswer => ({id: r.id, status, headers, body});
        // it would be a stream that stays open, and there is nothing that would be told in it
        const listens = r.method === 'POST' && listening(r.body);
        if (listens) return answer(200, JSON.stringify({jsonrpc: '2.0', id: listens.id, error: {code: -32601, message: 'there are no subscriptions here'}}));
        const body = r.method === 'GET' || r.method === 'HEAD' ? {} : {body: r.body};
        const got = await handler.fetch(new Request(HERE, {method: r.method, headers: r.headers, ...body, ...(signal ? {signal} : {})}), {authInfo: {token: '', clientId: r.program.id, scopes: [], extra: {program: r.program, signal}}});
        const headers = Object.fromEntries([...got.headers].filter(([k]) => HEADERS.includes(k))), text = await got.text(), one = headers['content-type']?.startsWith('text/event-stream') ? single(text) : null;
        return one === null ? answer(got.status, text, headers) : answer(got.status, one, {...headers, 'content-type': 'application/json'});
    };
}

function result({content, failed}: Reply): CallToolResult {
    return {
        content: content.flatMap((c): CallToolResult['content'] => (c.kind === 'text' ? [{type: 'text' as const, text: c.text}] : c.kind === 'picture' ? [{type: 'image' as const, data: c.data, mimeType: 'image/jpeg'}] : [])),
        ...(failed ? {isError: true} : {}),
    };
}
function listening(body: string): {id: unknown} | null {
    if (!body.includes('subscriptions/listen')) return null;
    try {
        const m = JSON.parse(body) as {method?: unknown; id?: unknown} | null;
        return m?.method === 'subscriptions/listen' ? {id: m.id ?? null} : null;
    } catch {
        return null;
    }
}
/** An answer that came as a stream of one message, as that message. null: there are several, then it stays as it is. */
function single(stream: string): string | null {
    const events = stream.split(/\r?\n\r?\n/).map(e => e.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n')).filter(Boolean);
    return events.length === 1 ? events[0]! : null;
}
