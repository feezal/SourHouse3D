// An OpenID Connect provider as authentik is one, for tests: it knows two people, and can be told to lie.
import {createHash, createHmac, createSign, generateKeyPairSync, randomBytes, type KeyObject} from 'node:crypto';
import http from 'node:http';
import type {AddressInfo} from 'node:net';

export const CLIENT = 'house', SECRET = 'a-secret-for-tests-only';
export interface Provider {
    issuer: string;
    /** who is signed in there: asked for nothing, like somebody who came by before; null shows a page to choose */
    user: string | null;
    /** changes what the ID token says, or how it is signed */
    lie: {claims?: Record<string, unknown>; alg?: 'HS256' | 'none'; stranger?: boolean} | null;
    seen: {authorize: URLSearchParams[]; token: URLSearchParams[]};
    stop(): void;
}
const b64 = (x: unknown): string => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');

export async function provider(): Promise<Provider> {
    const mine = generateKeyPairSync('rsa', {modulusLength: 2048}), strange = generateKeyPairSync('rsa', {modulusLength: 2048});
    const codes = new Map<string, {q: URLSearchParams; user: string}>();
    const p: Provider = {issuer: '', user: 'Anna', lie: null, seen: {authorize: [], token: []}, stop: () => { s.closeAllConnections(); s.close(); }};
    const sign = (claims: Record<string, unknown>): string => {
        const alg = p.lie?.alg ?? 'RS256', text = `${b64({alg, kid: 'k1', typ: 'JWT'})}.${b64({...claims, ...p.lie?.claims})}`;
        const key: KeyObject = (p.lie?.stranger ? strange : mine).privateKey;
        return `${text}.${alg === 'none' ? '' : alg === 'HS256' ? createHmac('sha256', SECRET).update(text).digest('base64url') : createSign('RSA-SHA256').update(text).sign(key, 'base64url')}`;
    };
    const s = http.createServer((req, res) => {
        const url = new URL(req.url!, p.issuer), say = (body: unknown, status = 200): void => {
            res.writeHead(status, {'content-type': 'application/json'});
            res.end(JSON.stringify(body));
        };
        if (url.pathname.endsWith('/.well-known/openid-configuration')) {
            return say({issuer: p.issuer, authorization_endpoint: `${p.issuer}authorize`, token_endpoint: `${p.issuer}token`, jwks_uri: `${p.issuer}jwks`, userinfo_endpoint: `${p.issuer}userinfo`,
                response_types_supported: ['code'], subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'], code_challenge_methods_supported: ['S256']});
        }
        if (url.pathname.endsWith('/jwks')) return say({keys: [{...mine.publicKey.export({format: 'jwk'}), kid: 'k1', use: 'sig', alg: 'RS256'}]});
        if (url.pathname.endsWith('/authorize')) {
            const q = url.searchParams, user = q.get('as') ?? p.user;
            if (!user) {
                res.writeHead(200, {'content-type': 'text/html'});
                return void res.end(['Anna', 'Ben'].map(n => `<p><a id="${n}" href="?${String(q).replaceAll('&', '&amp;')}&amp;as=${n}">${n}</a>`).join(''));
            }
            p.seen.authorize.push(q);
            const code = randomBytes(8).toString('hex'), to = new URL(q.get('redirect_uri')!);
            codes.set(code, {q, user});
            to.searchParams.set('code', code);
            to.searchParams.set('state', q.get('state')!);
            res.writeHead(302, {location: to.href});
            return void res.end();
        }
        if (url.pathname.endsWith('/token')) {
            let text = '';
            req.on('data', x => { text += x; });
            return void req.on('end', () => {
                const q = new URLSearchParams(text), c = codes.get(q.get('code') ?? '');
                p.seen.token.push(q);
                codes.delete(q.get('code') ?? '');
                const right = c && q.get('client_id') === CLIENT && q.get('client_secret') === SECRET && q.get('redirect_uri') === c.q.get('redirect_uri')
                    && createHash('sha256').update(q.get('code_verifier') ?? '').digest('base64url') === c.q.get('code_challenge');
                if (!right) return say({error: 'invalid_grant'}, 400);
                const t = Math.floor(Date.now() / 1000);
                say({access_token: 'x', token_type: 'Bearer', expires_in: 300, id_token: sign({iss: p.issuer, aud: CLIENT, sub: `id-of-${c.user}`, name: c.user, preferred_username: c.user.toLowerCase(), iat: t, exp: t + 300, nonce: c.q.get('nonce')})});
            });
        }
        say({}, 404);
    });
    await new Promise<void>(go => s.listen(0, '127.0.0.1', go));
    p.issuer = `http://localhost:${(s.address() as AddressInfo).port}/application/o/house/`;
    return p;
}
