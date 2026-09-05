# Mahjong

Hong Kong and Wenzhou mahjong, playable solo against three bots or online
with friends. The web app includes desktop and mobile layouts and offline
solo play as an installable PWA. MCR is planned.

The deployed app is at [mahjong.fledor.com](https://mahjong.fledor.com).

## Layout

| Directory | Purpose |
| --- | --- |
| `packages/rules-engine` | Game state, legal actions, scoring, bots, and hidden-information redaction |
| `packages/protocol` | Shared match settings, pacing, and WebSocket messages |
| `apps/web` | Vite, React, and TypeScript client |
| `apps/server` | Node and WebSocket multiplayer server |

## Development

Use Node 20 or newer and pnpm. From the repository root:

```sh
pnpm install
pnpm --filter @mahjong/rules-engine build
pnpm --filter @mahjong/protocol build
pnpm --filter @mahjong/web dev
```

Vite defaults to port 5173. For online play, run the server in another terminal:

```sh
pnpm --filter @mahjong/server dev
```

The game server defaults to port 8080. The client uses the page's hostname,
so `pnpm --filter @mahjong/web dev --host` also supports testing over a LAN.

Both apps import the workspace packages from their built `dist/` directories.
Rebuild engine and protocol after changing them. Restart an existing Vite
server with `--force` to refresh its dependency cache.

## Verification

```sh
pnpm --filter @mahjong/rules-engine test
pnpm --filter @mahjong/rules-engine build
pnpm --filter @mahjong/protocol build
pnpm --filter @mahjong/web test
pnpm --filter @mahjong/web build
pnpm --filter @mahjong/web lint
pnpm --filter @mahjong/server build
```

Web unit tests cover utility functions. Component, visual, and multiplayer
integration tests are not part of the checked-in suite.

## Documentation

- [Architecture and UI constraints](docs/architecture.md)
- [Confirmed Wenzhou rules](docs/wenzhou-rules.md)
- [Contributor guidelines](AGENTS.md)

Tile-art and font licenses are retained in the notices under
[`apps/web/public`](apps/web/public).
