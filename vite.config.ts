import {defineConfig} from 'vitest/config';

export default defineConfig({
    // relative, so the build runs from any path (a sub-folder, Electron's file://)
    base: './',
    server: {host: true, port: 5273, strictPort: false},
    preview: {host: true, port: 5273, strictPort: false},
    build: {target: 'es2022', chunkSizeWarningLimit: 1600},
    test: {include: ['test/**/*.test.ts'], environment: 'node'},
});
