// What the page and the main process of the desktop application say to each other about MCP: the way a person's own AI program works on the open house.
// The main process has the port, the keys and the settings, and checks key, host and origin of every request (desktop/main/). The page has the house, so the
// MCP server itself runs here (server.ts). Only whole questions and whole answers go over; nothing is streamed.

/** May the program change the house, or only read it? */
export type May = 'read' | 'change';
/** Which tools it is offered: all of them, or few with short descriptions for a small model on one's own machine. */
export type ToolSet = 'full' | 'short';

/** The program behind a request, by the key it came with. */
export interface Program {
    id: string;
    /** as the person has called it; it stands in the undo list and in the hint that something was changed */
    name: string;
    may: May;
    set: ToolSet;
}
/** One HTTP request. The main process has already checked its key, `Host` and `Origin`. */
export interface McpRequest {
    /** of this request; the answer carries it back */
    id: string;
    /** GET, POST, DELETE … */
    method: string;
    /** names in small letters; without `authorization` and `cookie`, which are nothing for the page */
    headers: Record<string, string>;
    body: string;
    program: Program;
}
export interface McpAnswer {
    id: string;
    status: number;
    headers: Record<string, string>;
    body: string;
}

/** A program in the settings. `last`: when it asked last (ms), 0 = never. */
export interface KnownProgram extends Program {
    last: number;
}
export interface McpState {
    on: boolean;
    /** 0: it is off, or the port could not be opened */
    port: number;
    /** why there is no port although it is on: 'taken' by another program, 'failed'; '' = nothing is wrong */
    error: string;
    programs: KnownProgram[];
    /** where the go-between lies, for programs that can only start a command (desktop/mcp) */
    between: string;
}
export type NewProgram = Pick<Program, 'name' | 'may' | 'set'>;

/** What `window.sourhouseDesktop` has for it (preload.cjs). */
export interface McpBridge {
    /** Takes the requests; there is one handler, set once at the start. Until then the main process answers 503. */
    onMcp(handler: (request: McpRequest) => void): void;
    /** Whoever asked has hung up or waited too long: no answer is wanted any more, and what has not begun is left undone. */
    onMcpGone(handler: (id: string) => void): void;
    /** An answer to a request that is gone is dropped without a word. */
    mcpAnswer(answer: McpAnswer): Promise<void>;
    mcp(what: 'state'): Promise<McpState>;
    /** gives the state after it, with `error` when the port cannot be had */
    mcp(what: 'on', on: boolean): Promise<McpState>;
    /** somebody else keeps the port: takes the next free one, and all programs have to be told the new address */
    mcp(what: 'port'): Promise<McpState>;
    /** lays the package for Claude Desktop into the folder for downloads and shows it there; gives its name */
    mcp(what: 'package'): Promise<{name: string}>;
    /** the key is given out this once; only a checksum of it is kept */
    mcp(what: 'add', program: NewProgram): Promise<{key: string; state: McpState}>;
    mcp(what: 'change', program: {id: string} & Partial<NewProgram>): Promise<McpState>;
    /** its key is worth nothing from this moment on */
    mcp(what: 'remove', id: string): Promise<McpState>;
}

/** The main process gives up on the page after so long and answers 504. The page itself waits up to 20 s for a hand that is dragging, and a 3D picture takes some seconds. */
export const LONGEST_ANSWER = 55_000;
/** A request larger than this is refused by the main process with 413 (bytes). */
export const LARGEST_REQUEST = 4 * 1024 * 1024;
/** The one path there is. */
export const MCP_PATH = '/mcp';
