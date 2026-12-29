// Is there a newer version? Asked only when somebody chooses it in the menu, and nothing is fetched or installed: the page of the release is
// opened in the browser. As long as nothing has been released there is no address to ask, and the entry is not in the menu.
const VERSION = /^v?(\d+)\.(\d+)\.(\d+)(?:-(dev|beta|rc)\.(\d+))?$/, KINDS = ['dev', 'beta', 'rc'];
const parts = v => {
    const m = VERSION.exec(v);
    // a final version comes after all of its trial versions
    return m && [Number(m[1]), Number(m[2]), Number(m[3]), m[4] ? KINDS.indexOf(m[4]) : KINDS.length, Number(m[5] ?? 0)];
};
export function compare(a, b) {
    const [x, y] = [parts(a), parts(b)];
    if (!x || !y) return 0;
    const i = x.findIndex((n, k) => n !== y[k]);
    return i < 0 ? 0 : x[i] - y[i];
}
/** The newest of these releases if it is newer than this one; trial versions only for whoever has one. */
export function newest(releases, now) {
    const trial = now.includes('-');
    const fit = releases.filter(r => parts(r?.tag_name ?? '') && !r.draft && (trial || !r.prerelease)).toSorted((a, b) => compare(b.tag_name, a.tag_name))[0];
    return fit && compare(fit.tag_name, now) > 0 ? fit.tag_name.replace(/^v/, '') : null;
}
/** @param source 'https://github.com/owner/name' */
export async function look(source, now, fetch) {
    const repository = new URL(source).pathname.replace(/^\/|\/$/g, '');
    const r = await fetch(`https://api.github.com/repos/${repository}/releases?per_page=30`, {credentials: 'omit', headers: {accept: 'application/vnd.github+json'}, signal: AbortSignal.timeout(10_000)});
    if (!r.ok) throw new Error(`GitHub says ${r.status}`);
    const version = newest(await r.json(), now);
    return version && {version, page: `${source}/releases/tag/v${version}`};
}
