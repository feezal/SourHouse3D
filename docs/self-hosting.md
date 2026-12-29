# On a server of your own

What it is good for: [README](../README.md#why-run-a-server-of-your-own). To draw a house on one computer you do not need any of this; take the
[desktop application](desktop.md).

The program is a page for the browser, and a small server beside it that delivers the page and can keep the assistant's key, the houses and the conversations.
Every way below brings both. It runs with Node.js 20.19, 22.12, 24 or later; the container brings its own.

## npm

```sh
npm install -g sourhouse3d@dev
sourhouse3d                    # http://localhost:5274
sourhouse3d --help
```

Trial versions have the tag `dev` or `next`, finished ones come with plain `sourhouse3d` ([how versions are counted](releasing.md#counting)).

## Docker

`ghcr.io/feezal/sourhouse3d`, for amd64 and arm64. Look into [compose.yaml](examples/compose.yaml) before you use it: it decides who may use the program.

```sh
docker compose -f docs/examples/compose.yaml up -d
```

## As a service with systemd

Install the npm package as root and for the whole system, then:

```sh
sudo sourhouse3d --install             # --dry-run shows everything it would do
sudo sourhouse3d --status
sudo sourhouse3d --update              # newer version from npm
sudo sourhouse3d --uninstall           # houses and settings stay; --purge removes them too
```

This creates the system user `sourhouse3d`, the folder `/var/lib/sourhouse3d` for its data, the settings `/etc/sourhouse3d/sourhouse3d.env` (readable for root and
the service only) and a locked-down unit, and starts it on `127.0.0.1:5274`. After an update by hand, run `--install` again. Its steps are tested, but it is new: tell us how it went on your machine.

## Plain files

`npm run build` in a checkout writes the page to `dist/`, and every release has it as `sourhouse3d-page-<tag>.tar.gz`. Any web server delivers it, from any folder; `.mjs` files have to come as
`text/javascript`. Without the server the houses and the key stay in each browser.

## Who may use it

Out of the box the server listens on this machine only, and houses stay in the browser. To use it from several devices there are two ways; with either, it keeps the houses and conversations too:

- **In a network you trust:** `SH_OPEN=yes`, and `SH_LISTEN=0.0.0.0` so that others reach it. Whoever can open the page sees and changes all houses and uses the assistant at your expense. HTTPS is not needed
  for anything, also not for the phone's camera.
- **With a login**, at an OpenID Connect provider such as authentik, and behind a web server with HTTPS. This is the way if you want to reach it from outside.

```sh
SH_URL=https://house.example.org/
SH_OIDC_ISSUER=https://auth.example.org/application/o/house/
SH_OIDC_CLIENT_ID=house
SH_OIDC_CLIENT_SECRET_FILE=/etc/sourhouse3d/oidc-client-secret
```

All settings, the login step by step, nginx, backups: [server/README.md](../server/README.md).

## With the desktop application

*File → Your own server …* takes the address and opens the sign-in. From then on the application has the houses, the conversations and the key of the server, and what is in
the application is added there. Without a connection it goes on with its own copy. More: [desktop.md](desktop.md#a-server-of-your-own).
