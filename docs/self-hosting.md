# Self-hosting

The web app is a static build. Online play needs the Node game server,
reachable over a WebSocket. Solo play works without it.

## Build

Build the workspace packages first, then the apps:

```sh
pnpm install
pnpm --filter @mahjong/rules-engine build
pnpm --filter @mahjong/protocol build
pnpm --filter @mahjong/server build
VITE_SERVER_URL=wss://mahjong.example.com VITE_PUBLIC_URL=https://mahjong.example.com pnpm --filter @mahjong/web build
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_SERVER_URL` | `ws://<page hostname>:8080` | Game server socket used by the client |
| `VITE_PUBLIC_URL` | The page's origin and path | Base of invite links |
| `PORT` | `8080` | Game server listening port |

`VITE_*` values are compiled into the web build, so rebuild after changing
them.

## Serve

- Serve `apps/web/dist` as static files and fall back to `index.html` for
  unknown paths, so invite links resolve.
- Run the server with `node apps/server/dist/index.js` from
  `apps/server`. It needs only its runtime dependencies:
  `pnpm install --prod --filter @mahjong/server...`.
- Put both behind one HTTPS host and proxy WebSocket upgrade requests to the
  game server port. With Caddy:

  ```text
  mahjong.example.com {
  	header X-Clacks-Overhead "GNU Terry Pratchett"
  	@ws header Connection *Upgrade*
  	reverse_proxy @ws localhost:8080
  	root * /srv/mahjong/apps/web/dist
  	try_files {path} /index.html
  	file_server
  }
  ```

Rooms live in server memory. Restarting the server ends all running games.
Static web updates need no server restart.

## Small hosts

On machines with under 1 GB of memory, build locally and copy the `dist/`
directories of the engine, protocol, server and web app to the host.
Dependency installation can still exceed physical memory, so add swap. If
Node fails to allocate executable memory, start it with
`NODE_OPTIONS=--jitless`.

## Serving under a sub-path

The build uses root-relative asset paths. To serve the app at
`example.com/mahjong` through a proxy, route these paths to the app host
without rewriting them:

```text
/mahjong*
/assets/*
/fonts/*
/tiles/*
/sounds/*
/manifest.webmanifest
/sw.js
/favicon.svg
/apple-touch-icon.png
/icon-192.png
/icon-512.png
```

Set `VITE_PUBLIC_URL` to the sub-path URL so invite links use it, and keep
`VITE_SERVER_URL` pointing at the app host.
