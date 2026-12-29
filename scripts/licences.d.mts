import type {Plugin} from 'vite';
export function licences(files: string[]): string;
export function licencePlugins(): {page: Plugin; worker: Plugin};
