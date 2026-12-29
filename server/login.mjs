// Signing in at an OpenID Connect provider: authorization code with PKCE, state and nonce. What the provider says about somebody is
// checked by openid-client (signature, issuer, audience, time); nothing of the provider's tokens is kept.
// A session is a random number in a cookie no script can read; the server keeps only its hash.
import {createHash, randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {whole} from './files.mjs';

const DAY = 86_400_000;
/** signed in for so long after the last visit, and at most so long at all; the cookie is renewed once a day */
const IDLE = 60 * DAY, LONGEST = 365 * DAY;
/** an attempt has to be finished in this time; a provider that did not answer is left alone for a moment; its addresses are asked for again */
const ATTEMPT = 10 * 60_000, PAUSE = 10_000, KNOWN = DAY;

const hash = token => createHash('sha256').update(token).digest('base64url');
const cookies = req => new Map((req.headers.cookie ?? '').split(';').map(c => {
    const i = c.indexOf('=');
    return [c.slice(0, i).trim(), c.slice(i + 1).trim()];
}));

export async function makeLogin({url, issuer, client, secret, data, now = Date.now}) {
    const oidc = await import('openid-client');
    const page = new URL(url), folder = page.pathname, back = new URL('api/callback', page).href;
    const name = 'sourhouse', attempt = 'sourhouse_login';
    const cookie = (key, value, path, age) => `${key}=${value}; Path=${path}; Max-Age=${Math.floor(age / 1000)}; HttpOnly; SameSite=Lax${page.protocol === 'https:' ? '; Secure' : ''}`;

    const file = join(data, 'sessions.json');
    let sessions = new Map();
    try {
        sessions = new Map(Object.entries(JSON.parse(readFileSync(file, 'utf8'))));
    } catch (e) {
        // unreadable: everybody signs in once more
        if (e.code !== 'ENOENT') console.error('the sessions could not be read:', e.code ?? e.name);
    }
    let writing = Promise.resolve();
    const over = s => now() - s.seen > IDLE || now() - s.since > LONGEST;
    function keep() {
        for (const [id, s] of sessions) if (over(s)) sessions.delete(id);
        writing = writing.catch(() => undefined).then(() => whole(file, JSON.stringify(Object.fromEntries(sessions))));
        return writing;
    }

    let found = null, asked = 0, failed = 0;
    /** the provider as it describes itself; it need not be there when this server starts */
    async function provider() {
        if (found && now() - asked < KNOWN) return found;
        if (now() - failed < PAUSE) throw new Error('the provider did not answer just now');
        try {
            const c = await oidc.discovery(new URL(issuer), client, undefined, oidc.ClientSecretPost(secret), {
                timeout: 15,
                // the library trusts the line to the provider and leaves the signature alone unless it is told to look
                execute: [oidc.enableNonRepudiationChecks, ...(new URL(issuer).protocol === 'http:' ? [oidc.allowInsecureRequests] : [])],
            });
            asked = now();
            return found = c;
        } catch (e) {
            failed = now();
            if (found) return found;
            throw e;
        }
    }
    const go = (res, to, cookie) => {
        res.writeHead(302, {location: to, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...(cookie ? {'set-cookie': cookie} : {})});
        res.end();
    };
    /** back to the page, which has a sentence for each reason; the log gets the library's word for it, never what was sent */
    function refuse(res, why, e, cookie) {
        console.error(`sign-in failed (${why})${e ? `: ${e.code ?? e.name}${e.error ? ` ${String(e.error).slice(0, 60)}` : ''}` : ''}`);
        const to = new URL(page);
        to.searchParams.set('login', why);
        go(res, to.href, cookie);
    }

    return {
        /** who asks, or null */
        who(req, res) {
            const token = cookies(req).get(name), id = token && hash(token), s = id && sessions.get(id);
            if (!s || over(s)) return null;
            if (now() - s.seen > DAY) {
                s.seen = now();
                res.setHeader('set-cookie', cookie(name, token, folder, IDLE));
                keep().catch(e => console.error('the sessions could not be written:', e.code ?? e.name));
            }
            return {id: s.id, name: s.name};
        },
        async start(req, res) {
            let c;
            try {
                c = await provider();
            } catch (e) {
                return refuse(res, 'unavailable', e);
            }
            const state = oidc.randomState(), nonce = oidc.randomNonce(), verifier = oidc.randomPKCECodeVerifier();
            const to = oidc.buildAuthorizationUrl(c, {
                redirect_uri: back, scope: 'openid profile', state, nonce, code_challenge: await oidc.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256',
            });
            go(res, to.href, cookie(attempt, [state, nonce, verifier].join('.'), new URL(back).pathname, ATTEMPT));
        },
        async back(req, res, url) {
            const gone = cookie(attempt, '', new URL(back).pathname, 0);
            const [state, nonce, verifier] = (cookies(req).get(attempt) ?? '').split('.');
            // the second of two windows, or "back" in the browser: whoever is signed in already has what they wanted
            if (!verifier || url.searchParams.get('state') !== state) return this.who(req, res) ? go(res, page.href, gone) : refuse(res, 'state', null, gone);
            if (url.searchParams.has('error')) return refuse(res, 'denied', {name: String(url.searchParams.get('error')).replace(/[^\w-]/g, '').slice(0, 60)}, gone);
            let c, claims;
            try {
                c = await provider();
            } catch (e) {
                return refuse(res, 'unavailable', e, gone);
            }
            try {
                const tokens = await oidc.authorizationCodeGrant(c, new URL(`${back}${url.search}`), {pkceCodeVerifier: verifier, expectedState: state, expectedNonce: nonce, idTokenExpected: true});
                claims = tokens.claims();
                // some providers tell the name only when asked
                if (!claims.name && !claims.preferred_username && c.serverMetadata().userinfo_endpoint) {
                    claims = {...await oidc.fetchUserInfo(c, tokens.access_token, claims.sub).catch(() => ({})), ...claims};
                }
            } catch (e) {
                return refuse(res, 'failed', e, gone);
            }
            const token = randomBytes(32).toString('base64url'), t = now();
            const old = cookies(req).get(name);
            if (old) sessions.delete(hash(old));
            sessions.set(hash(token), {id: claims.sub, name: String(claims.name || claims.preferred_username || claims.sub).slice(0, 120), since: t, seen: t});
            try {
                await keep();
            } catch (e) {
                sessions.delete(hash(token));
                return refuse(res, 'failed', e, gone);
            }
            go(res, page.href, [gone, cookie(name, token, folder, IDLE)]);
        },
        async end(req, res) {
            const token = cookies(req).get(name);
            res.setHeader('set-cookie', cookie(name, '', folder, 0));
            if (token && sessions.delete(hash(token))) await keep();
        },
    };
}
