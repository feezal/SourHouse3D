import {readFileSync} from 'node:fs';
import {defineConfig} from 'vitest/config';
import {licencePlugins} from './scripts/licences.mjs';

const program = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {version: string; private?: boolean; repository: {url: string}};
const {page, worker} = licencePlugins();

export default defineConfig({
    // relative, so the build runs from any path (a sub-folder, Electron's file://)
    base: './',
    define: {
        __VERSION__: JSON.stringify(program.version),
        // "private" goes with the first release (docs/releasing.md): until then the address leads nowhere
        __SOURCE__: JSON.stringify(program.private ? '' : program.repository.url.replace(/^git\+|\.git$/g, '')),
    },
    plugins: [page],
    worker: {plugins: () => [worker]},
    server: {host: true, port: 5273, strictPort: false},
    preview: {host: true, port: 5273, strictPort: false},
    build: {target: 'es2022', chunkSizeWarningLimit: 1600},
    test: {include: ['test/**/*.test.ts'], environment: 'node'},
});
