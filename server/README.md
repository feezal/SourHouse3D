# The optional server

SourHouse3D works without a server: it is a folder of static files, and the assistant's Anthropic key lies in the browser it was entered in. If you
host it yourself and use it from several devices, `server.mjs` keeps the key once for all of them, and, behind a
login with your OpenID Connect provider, the houses too: what you change on one device is there on the next. It runs with Node 20 or later. The page finds it by itself.

The command `sourhouse3d` (npm, container, systemd: [self-hosting](https://github.com/feezal/SourHouse3D/blob/main/docs/self-hosting.md)) starts it together with the page. `node server.mjs` starts it alone, for a web
server that delivers the page itself.

- The key goes in and never comes out again: a browser only learns whether there is one, and its last four characters.
- The page's requests to the model go through it. It adds the key and passes them on to `https://api.anthropic.com/v1/messages`, nowhere else.
- It writes no requests, no answers, no photos and no key into its log.
- Other web pages cannot use it from your browser. Give the key a spending limit in the Anthropic Console all the same.
- It adds up what the key was used for in this month and can stop at an amount (assistant settings, *Cost limit*; off by default). See [below](#cost-limit).

| Variable | |
|---|---|
| `SH_DATA` | the folder it keeps things in, e.g. `/var/lib/sourhouse3d`; needed (the command has a default: `~/.local/share/sourhouse3d`). Everything in it is readable for the service only |
| `SH_URL` | the address the page is opened under, e.g. `https://house.example.org/`; requests under another name are refused. Needed for a login |
| `SH_PORT`, `SH_LISTEN` | default `5274` on `127.0.0.1` |
| `SH_OIDC_ISSUER`, `SH_OIDC_CLIENT_ID`, `SH_OIDC_CLIENT_SECRET_FILE` | the login, see below; all three or none |
| `SH_OPEN` | `yes`: without a login, listen on another address than localhost, and keep houses for whoever can open the page |
| `SH_WWW` | the folder of the built page, if it is to deliver that too; the command sets it |

The command takes the most common ones as options (`sourhouse3d --help`). When it delivers the page and `SH_URL` is not set, it answers only under an IP address, `localhost`,
a name without a dot, or one ending in `.local`, `.lan`, `.internal` or `.home.arpa`: a public name could be somebody else's, pointed here. With such a name, set `SH_URL`.

`GET /api/health` answers `{"status":"ok"}` to everybody, for whatever watches over the service.

## Login

**Without one, whoever can open the page can use the assistant at your expense, and replace or remove the key.** Then run it only in a network you
trust. With one, everybody the provider lets in may do everything; who may come in is decided there. It needs its packages: `npm ci --omit=dev` in this folder.

The provider needs a confidential client for the authorization code flow (PKCE is always sent) with the scopes `openid profile`, and this redirect
address, exactly: `SH_URL` followed by `api/callback`, e.g. `https://house.example.org/api/callback`. It has to sign with a key (RS256, ES256…), not
with the client secret: in authentik choose a *signing key* for the provider. The issuer is written as the provider writes it; for authentik it is
`https://auth.example.org/application/o/<slug>/`, with the slash at the end. If the provider's certificate comes from a CA of your own, name its root in
`NODE_EXTRA_CA_CERTS`.

A session lasts until nobody has come by for 60 days, and a year at most. It is a random number in a cookie that scripts and other sites cannot
read; `sessions.json` holds only its hash. Signing out ends it here, not at the provider. Somebody who is locked out at the provider keeps the
session until then: delete `sessions.json` and restart the service, and everybody signs in anew.

## Houses

**Everybody who can sign in sees and can change all houses.** (Who may do what is decided in `access.mjs` alone.) A browser keeps its own copy and works
without a connection; it sends what it saved a second or two later. The server never replaces a state the sender has not seen: when two devices have
changed the same house apart from each other, both stay, one of them under a new name. Earlier states stay, thinned out with time; a deleted house can be
brought back for 30 days. A house the program itself could not read is refused, and the last good state stays.

`SH_DATA` holds everything. For a copy while the server runs:

```sh
SH_DATA=/var/lib/sourhouse3d node backup.mjs /a/new/folder
# the same with the command
sourhouse3d --data-dir /var/lib/sourhouse3d --backup /a/new/folder
```

The copy can be used as `SH_DATA`. The key and the sessions are not in it. The server refuses to write when less than 300 MB are free.
From a checkout it needs `npm run build` once in the main folder, which writes `server/house.mjs` and `server/models.mjs`: the parts of the program that read and check houses and models.

## Add-on sets

A folder `sets` in `SH_DATA` may hold JSON files that add looks to the catalogue's furniture for everybody who can sign in here: [the format](../docs/addon-sets.md).
The server only reads them; there is no request that changes one. A browser keeps the last ones it got and shows them without a connection. A backup contains them.

## Models

[Model packages](../docs/models/README.md) somebody installs in the app are kept in `SH_DATA/models` and are there on all devices. Everybody who may see the houses here may install and
remove them, in the app. Each package is checked before it is kept, at most 32 MB each and 300 of them; nothing in it is ever run. Houses do not need this folder: they have in themselves what
they show. `sourhouse3d --check-model <file> [--picture <file.png>] [--set name=value]` looks at a package without a server.

## Conversations

The conversation with the assistant lies with its house, with its photos, and any device can go on with it. Everybody who sees the house sees it. Only one
device at a time lets the model answer; one that has gone away blocks the others for 45 seconds at most. A new conversation removes the old one at once and its
photos after about two days; until something new is said, the device that did it can bring the old one back.
A deleted house takes its conversation along. Project files contain nothing of it. `backup.mjs` copies it too.

## Cost limit

`SH_DATA/spent.json` has the limit for a month, the month, and what was spent in it, in dollars. The amount is an estimate: the tokens Anthropic reports with each answer, times the price list in
`spent.mjs`. It is checked before a request is passed on, never within an answer, so several answers at once can go a little beyond it. It counts everybody who uses the key through this server,
and nothing the key is used for elsewhere. A new month (by the clock of the server) begins at zero. Whoever may change the key may change the limit. Only the limit in the Anthropic Console is a hard one.

## Behind a web server

For others than this machine it belongs behind a web server with HTTPS. That delivers the page itself and passes on `api/` beside `index.html`, as below, or it passes on
everything (`location /`) to the command `sourhouse3d`.
Keep it out of the access log, the way back from the provider has a one-time code in its address:

```nginx
location /api/ {
    proxy_pass http://127.0.0.1:5274;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_buffering off;            # the answer is shown while it is written
    proxy_request_buffering off;    # photos do not go through a file on the disk
    proxy_read_timeout 15m;
    client_max_body_size 110m;      # a large model
    access_log off;
}
```
