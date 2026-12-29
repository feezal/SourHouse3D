export interface Step { run?: string[]; folder?: string; file?: string; remove?: string; mode?: number; owner?: string; group?: string; text?: string; keep?: boolean }
export interface About { node: string; cli: string; version: string; wanted?: string; purge?: boolean; user?: boolean }
export type What = 'install' | 'update' | 'status' | 'uninstall';
export function unit(about: {node: string; cli: string}): string;
export function settings(): string;
export function channel(version: string): 'dev' | 'next' | 'latest';
export function steps(what: What, about: About): Step[];
export function say(step: Step): string;
export function perform(what: What, about: About & {dry?: boolean}): number;
