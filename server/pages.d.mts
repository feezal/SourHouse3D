import type {IncomingMessage, ServerResponse} from 'node:http';
export function makePages(www: string, folder?: string): (req: IncomingMessage, res: ServerResponse, pathname: string) => Promise<void>;
export function homely(host?: string): boolean;
