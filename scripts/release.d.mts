export function plan(version: string): {npm: 'latest' | 'dev' | 'next'; prerelease: boolean; image: string[]};
export function notes(changelog: string, version: string): string;
export function problems(about: {pkg: {version: string; private?: boolean}; changelog: string; tag?: string}): string[];
export function desktopFiles(version: string): {win: string[]; mac: string[]; linux: string[]};
