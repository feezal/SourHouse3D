# The optional server

SourHouse3D works without a server: it is a folder of static files, and the assistant's Anthropic key lies in the browser it was entered in. If you
host it yourself and use it from several devices, `server.mjs` keeps the key once for all of them. It is one file without dependencies, for
Node 20 or later. The page finds it by itself.

- The key goes in and never comes out again: a browser only learns whether there is one, and its last four characters.
- The page's requests to the model go through it. It adds the key and passes them on to `https://api.anthropic.com/v1/messages`, nowhere else.
- It writes no requests, no answers and no key into its log.
- **It has no login.** Whoever can open the page can use the assistant at your expense, and replace or remove the key. Run it in a network you trust,
  or put a login in front of both, the page and the server. Other web pages cannot use it from your browser. Give the key a spending limit in the Anthropic Console.

| Variable | |
|---|---|
| `SH_DATA` | the folder it keeps things in, e.g. `/var/lib/sourhouse`; needed. The key is the file `anthropic-key` in it, mode 0600 |
| `SH_PORT`, `SH_LISTEN` | default `5274` on `127.0.0.1` |
| `SH_HOST` | the name the page is opened under, e.g. `house.example.org`; requests under another name are refused |

It belongs behind the web server that delivers the page (with HTTPS), under `api/` beside `index.html`:

```nginx
location /api/ {
    proxy_pass http://127.0.0.1:5274;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_buffering off;            # the answer is shown while it is written
    proxy_request_buffering off;    # photos do not go through a file on the disk
    proxy_read_timeout 15m;
    client_max_body_size 32m;
}
```
