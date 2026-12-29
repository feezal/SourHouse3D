// The windows of the tests open on a screen nobody sees: they would take the mouse and the keyboard from whoever works at this computer, and
// what they click would get into the tests. On Linux that is Xvfb, one of our own for each run; SH_SCREEN=real shows them after all.
// (macOS and Windows have nothing like it; there the tests run on the machines of GitHub.)
import {spawn} from 'node:child_process';

export default async function screen(): Promise<(() => void) | void> {
    if (process.platform !== 'linux' || process.env['SH_SCREEN'] === 'real') return;
    const program = process.env['SH_XVFB'] ?? 'Xvfb', number = 100 + process.pid % 4000;
    // only the abstract socket: the folder of the others may be somebody else's (WSL). The number is ours alone, or it ends at once
    const x = spawn(program, [`:${number}`, '-screen', '0', '1600x1000x24', '-nolisten', 'tcp', '-nolisten', 'unix', '-listen', 'local', '-displayfd', '3'], {stdio: ['ignore', 'ignore', 'pipe', 'pipe']});
    let said = '';
    x.stderr!.on('data', d => { said += String(d); });
    await new Promise<void>((go, no) => {
        x.stdio[3]!.once('data', () => go());
        x.once('error', () => no(new Error(`there is no ${program}: install the package xvfb, or set SH_SCREEN=real to have the windows on your own screen`)));
        x.once('exit', code => no(new Error(`Xvfb ended with ${code}: ${said}`)));
    });
    process.env['DISPLAY'] = `:${number}`;
    for (const k of ['WAYLAND_DISPLAY', 'WAYLAND_SOCKET', 'DBUS_SESSION_BUS_ADDRESS', 'XAUTHORITY']) delete process.env[k];
    process.env['XDG_SESSION_TYPE'] = 'x11';
    return () => { x.kill(); };
}
