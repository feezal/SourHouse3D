// What the desktop application offers its page (desktop/preload.cjs). Files are numbers here: the page never sees a path.
import type {McpBridge} from '../mcp/contract.ts';

export interface DeskFile { id: string; name: string }
export interface MenuItem { id: string; label: string; keys?: string; enabled: boolean; checked?: boolean }
/** null: a line between two groups */
export type MenuLine = MenuItem | {label: string; items: (MenuItem | null)[]} | {recent: true} | null;
export type MenuId = 'file' | 'edit' | 'object' | 'view' | 'level' | 'tool' | 'help';
export interface PageState {
    lang: string;
    theme: string;
    name: string;
    /** the file of the open house */
    file: string | null;
    /** the house has gone on since its file was written */
    behind: boolean;
    menus: Record<MenuId, MenuLine[]>;
}
export interface Desktop extends McpBridge {
    /** The page is there; gives the files the program was started with. */
    begin(): Promise<{files: DeskFile[]; server: string; software: boolean; platform: string}>;
    state(s: PageState): Promise<void>;
    pickOpen(endings: string[]): Promise<DeskFile | null>;
    pickSave(name: string): Promise<DeskFile | null>;
    read(id: string): Promise<{name: string; bytes: Uint8Array<ArrayBuffer>; modified: number}>;
    write(id: string, bytes: Uint8Array): Promise<{name: string; modified: number}>;
    /** null: it does not come from the disk, or is no house */
    dropped(file: File): Promise<DeskFile | null>;
    edit(what: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll' | 'delete'): Promise<void>;
    connect(address: string): Promise<{base: string; another: boolean} | {why: 'address' | 'http' | 'away' | 'other' | 'closed'}>;
    disconnect(): Promise<void>;
    about(): Promise<void>;
    noGraphics(): Promise<void>;
    bye(o: {saved: boolean; behind: boolean; asked: boolean}): Promise<'save' | 'leave' | 'stay'>;
    onOpen(fn: (file: DeskFile) => void): void;
    onRun(fn: (action: string) => void): void;
    onClosing(fn: () => void): void;
}
declare global { interface Window { sourhouseDesktop: Desktop } }
