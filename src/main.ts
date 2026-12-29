import {Editor} from './app/editor.ts';
import {boot} from './app/boot.ts';
import './ui/app-shell.ts';

const editor = new Editor();
declare global {
    interface Window { sourhouse: {editor: Editor} }
}
window.sourhouse = {editor};

await boot(editor);
const app = document.createElement('sh-app');
app.editor = editor;
document.body.append(app);
