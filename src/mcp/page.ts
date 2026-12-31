// The MCP server in the page of the desktop application: gives it the open house, the 3D view, the browser that draws the plan, and the place for the short
// names; and tells the person what a program has done.
import type {Editor} from '../app/editor.ts';
import {VERSION} from '../app/version.ts';
import {pictureOfSvg} from '../assistant/photos.ts';
import {session, sync} from '../io/index.ts';
import {library} from '../io/library.ts';
import type {McpAnswer, McpRequest} from './contract.ts';
import {kept} from './keep.ts';
import {tell} from './tell.ts';
import {Work} from './work.ts';

export async function start(editor: Editor): Promise<(r: McpRequest, signal: AbortSignal) => Promise<McpAnswer>> {
    // The policy of the page allows no code made from text. The SDK's schema library (zod) does without, but would try it first, and the browser reports that.
    const zod = globalThis as {__zod_globalConfig?: {jitless?: boolean}};
    zod.__zod_globalConfig = {...zod.__zod_globalConfig, jitless: true};
    const {mcpServer} = await import('./server.ts'), open = session()!;
    const work = new Work({
        editor, where: open, library: sync() && library(open, sync()!), names: kept(), draw: pictureOfSvg,
        photograph: (shot, w, h) => document.querySelector('sh-app')?.photograph(shot, w, h) ?? Promise.resolve(null),
        changed: (program, what, made) => tell(editor, program, what, made),
    });
    return mcpServer(work, VERSION);
}
