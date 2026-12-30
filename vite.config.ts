import {readFileSync} from 'node:fs';
import {defineConfig} from 'vitest/config';
import {licencePlugins} from './scripts/licences.mjs';

const program = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {version: string; private?: boolean; repository: {url: string}};
const {page, worker} = licencePlugins();

export default defineConfig(({mode}) => ({
    // relative, so the build runs from any path, a sub-folder too
    base: './',
    define: {
        // the page of the desktop application is the same with src/desktop/ in it: vite build --mode desktop
        __DESKTOP__: JSON.stringify(mode === 'desktop'),
        __VERSION__: JSON.stringify(program.version),
        // as long as package.json says "private" there is no release, and the address leads nowhere (docs/releasing.md)
        __SOURCE__: JSON.stringify(program.private ? '' : program.repository.url.replace(/^git\+|\.git$/g, '')),
    },
    plugins: [page],
    worker: {plugins: () => [worker]},
    server: {host: true, port: 5273, strictPort: false},
    preview: {host: true, port: 5273, strictPort: false},
    build: {target: 'es2022', chunkSizeWarningLimit: 1600, ...(mode === 'desktop' ? {outDir: 'desktop/page', emptyOutDir: true} : {})},
    // no test is slow alone, but several build the whole catalogue, and on a busy machine that takes four times as long
    test: {include: ['test/**/*.test.ts'], environment: 'node', testTimeout: 20_000, setupFiles: ['test/settle.ts']},
}));
