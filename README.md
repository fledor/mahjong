# Mahjong

Hong Kong, Wenzhou, and MCR (Mahjong Competition Rules) mahjong, playable
solo against three bots or online with friends. The web app includes desktop
and mobile layouts and offline solo play as an installable PWA.

The deployed app is at [mahjong.fledor.com](https://mahjong.fledor.com).

## Hand hints

Hover a discard to see the tiles that would complete your hand and their
remaining unseen copies. Hong Kong hints show fan and MCR hints show points
for a discard win and a self-draw. Wenzhou hints handle jokers and White
Dragon; its desktop `READY` hover lists discard options and waits. Counts
exclude visible tiles but cannot account for opponents’ concealed
hands.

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
pnpm --filter @mahjong/web dev --host
```

Vite defaults to port 5173. For online play, run the server in another terminal:

```sh
pnpm --filter @mahjong/server dev
```

The game server defaults to port 8080. The client uses the page's hostname.
Always start the web development server with `--host` to support testing
from other devices on the local network.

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
pnpm --filter @mahjong/server test
pnpm --filter @mahjong/web exec playwright install chromium firefox webkit
pnpm --filter @mahjong/web test:e2e
```

Web unit tests cover utility functions. Server tests use local WebSockets.
Playwright starts isolated game and preview servers on ports 18080 and 4173,
builds the web app, and exercises solo play, multiplayer reconnect, and
offline reload. Engine, protocol, and server must be built first. Browser
tests run Chromium, Firefox, WebKit, and portrait/landscape touch emulation;
offline service-worker coverage runs in Chromium. CI installs browser OS
dependencies with Playwright's `--with-deps` option.

Physical-device checks use the [manual matrix](docs/device-checks.md).
Rooms require no accounts and expire after 30 minutes with no connected
players, checked once per minute. A server restart also clears all rooms.

## Documentation

- [Architecture and UI constraints](docs/architecture.md)
- [Rules for Hong Kong, Wenzhou, and MCR](docs/rules.md)
- [Manual device checks](docs/device-checks.md)
- [Contributor guidelines](AGENTS.md)

Tile-art and font licenses are retained in the notices under
[`apps/web/public`](apps/web/public).
