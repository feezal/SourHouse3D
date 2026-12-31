// Programs of the person's own (MCP) ask the page through the main process. What answers them is loaded when the first one asks: most people never have one.
import type {Editor} from '../app/editor.ts';
import type {McpAnswer, McpBridge, McpRequest} from '../mcp/contract.ts';

export function answerPrograms(desktop: McpBridge, editor: Editor): void {
    // a main process of before there was this
    if (!('onMcp' in desktop)) return;
    /** what is being worked on, to be able to stop it */
    const going = new Map<string, AbortController>();
    let server: Promise<(r: McpRequest, signal: AbortSignal) => Promise<McpAnswer>> | null = null;
    const answer = async (r: McpRequest): Promise<void> => {
        const stop = new AbortController();
        going.set(r.id, stop);
        try {
            const serve = await (server ??= import('../mcp/page.ts').then(m => m.start(editor)));
            const a = await serve(r, stop.signal);
            if (!stop.signal.aborted) await desktop.mcpAnswer(a);
        } catch (e) {
            if (stop.signal.aborted) return;
            // the next one tries it anew
            server = null;
            console.error('mcp', e);
            await desktop.mcpAnswer({id: r.id, status: 500, headers: {'content-type': 'text/plain; charset=utf-8'}, body: 'SourHouse3D could not answer this\n'});
        } finally {
            going.delete(r.id);
        }
    };
    desktop.onMcp(r => void answer(r));
    desktop.onMcpGone(id => going.get(id)?.abort());
}
