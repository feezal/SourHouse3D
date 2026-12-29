import {Editor} from './app/editor.ts';
import {boot} from './app/boot.ts';
import {findServer} from './io/server.ts';
import './ui/app-shell.ts';
import {enter} from './ui/sign-in.ts';

const editor = new Editor();
declare global {
    interface Window { sourhouse: {editor: Editor} }
}
window.sourhouse = {editor};

// left out of the page for browsers: vite.config.ts
const desktop = __DESKTOP__ ? await import('./desktop/index.ts') : null;
await desktop?.prepare(editor);
void findServer();
await boot(editor);
void enter(editor);
const app = document.createElement('sh-app');
app.editor = editor;
document.body.append(app);
desktop?.arrive(editor);
