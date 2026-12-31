// What a person has to put into which AI program so that it finds this SourHouse3D. Each form is from the documentation of that program (looked up on
// 2026-12-31): code.claude.com/docs/en/mcp, learn.chatgpt.com/docs/extend/mcp, lmstudio.ai/docs/app/mcp, code.visualstudio.com/docs/copilot/reference/mcp-configuration.
// Programs whose documentation does not say how a header is written there get none of their own: address and header fit every one.
import type {NewProgram} from '../mcp/contract.ts';

export type Kind = 'claude-desktop' | 'claude-code' | 'chatgpt' | 'lmstudio' | 'vscode' | 'http' | 'command';
export interface Setup {
    kind: Kind;
    /** a program's own name is the same in every language; without one: `mcp.kind.<kind>` */
    name?: string;
    /** a model on one's own machine is mostly a small one */
    set: NewProgram['set'];
    /** null: there is nothing to paste but the key */
    text: ((o: {address: string; key: string; between: string}) => string) | null;
}
const bearer = (key: string): string => `Bearer ${key}`, json = (x: unknown): string => JSON.stringify(x, null, 2);

export const SETUPS: readonly Setup[] = [
    {kind: 'claude-desktop', name: 'Claude Desktop', set: 'full', text: null},
    {kind: 'claude-code', name: 'Claude Code', set: 'full', text: o => `claude mcp add --transport http --scope user sourhouse3d ${o.address} --header "Authorization: ${bearer(o.key)}"`},
    {kind: 'chatgpt', name: 'ChatGPT, Codex', set: 'full', text: o => `[mcp_servers.sourhouse3d]\nurl = "${o.address}"\nhttp_headers = { "Authorization" = "${bearer(o.key)}" }`},
    {kind: 'lmstudio', name: 'LM Studio', set: 'short', text: o => json({mcpServers: {sourhouse3d: {url: o.address, headers: {Authorization: bearer(o.key)}}}})},
    {kind: 'vscode', name: 'VS Code', set: 'full', text: o => json({servers: {sourhouse3d: {type: 'http', url: o.address, headers: {Authorization: bearer(o.key)}}}})},
    {kind: 'http', set: 'full', text: o => `${o.address}\nAuthorization: ${bearer(o.key)}`},
    {kind: 'command', set: 'full', text: o => json({mcpServers: {sourhouse3d: {command: 'node', args: [o.between], env: {SOURHOUSE_KEY: o.key}}}})},
];
