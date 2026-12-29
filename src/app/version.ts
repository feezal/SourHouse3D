// Put in by vite.config.ts, from package.json: the one place that knows it.
declare const __VERSION__: string;
declare const __SOURCE__: string;
export const VERSION: string = __VERSION__;
/** where the source of this very program is to be had, as its licence asks for; empty as long as it is not public */
export const SOURCE: string = __SOURCE__;
/** the licences of what is built in (scripts/licences.mjs), beside the page; only a build has it */
export const LICENCES = 'licences.txt';
