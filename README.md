<p align="center">
  <img src="docs/images/tiles.png" alt="A row of mahjong tiles: terminals, winds, dragons and flowers" width="720">
</p>

<h1 align="center">Mahjong</h1>

<p align="center">
  Hong Kong, Wenzhou, classical, and MCR mahjong in the browser, solo against bots or online with friends.<br>
  <a href="https://mahjong.fledor.com">Play at mahjong.fledor.com</a>
</p>

<p align="center">
  <img src="docs/images/board-desktop.jpg" alt="A Hong Kong hand in progress on the desktop board" width="860">
</p>

<p align="center">
  <img src="docs/images/board-portrait.jpg" alt="A Hong Kong hand on a phone in portrait" height="460">
  &nbsp;
  <img src="docs/images/score-card.jpg" alt="A score card listing fan, points and payments" height="460">
</p>

## Features

- Four rulesets: Hong Kong old-style fan scoring, Wenzhou with a joker and
  17-tile hands, classical Chinese rules of the German Mah-Jongg League,
  where every hand scores and the losers also settle with each other, and
  MCR (Mahjong Competition Rules) with its 81 patterns and eight-point
  minimum. See [the rules](docs/rules.md).
- Solo play against three bots, and online rooms with invite links,
  reconnects, bot-filled seats, and optional decision clocks. Rooms need no
  accounts and expire after 30 minutes without a connected player.
- Match settings per ruleset, such as minimum fan, flowers, fan cap, the
  classical limit, match length, bot level (easy, medium or hard, and expert
  in Hong Kong), and the Wenzhou canonical options.
- Hand hints: hover a discard to see the tiles that would complete the hand
  and their unseen copies, with fan (Hong Kong) or points (classical, MCR).
- Score breakdowns that highlight the tiles behind each pattern, an in-game
  rule reference, and a tutorial for each ruleset.
- Desktop, mobile portrait, and mobile landscape layouts. Installed as a PWA,
  solo play works offline.

<p align="center">
  <img src="docs/images/board-wenzhou.jpg" alt="A Wenzhou hand with 17 tiles and the revealed joker" width="860">
</p>

## Repository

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

## Documentation

- [Architecture and UI constraints](docs/architecture.md)
- [Rules for Hong Kong, Wenzhou, classical, and MCR](docs/rules.md)
- [Bots: policies, levels, measurements and open work](docs/bots.md)
- [Manual device checks](docs/device-checks.md)
- [Self-hosting](docs/self-hosting.md)
- [Contributor guidelines](AGENTS.md)

The code is licensed under the [MIT License](LICENSE). Tile-art, sound and
font licenses are retained in the notices under
[`apps/web/public`](apps/web/public). The screenshots include the flower
and season art by Cangjie6 (Dewclouds), CC BY-SA 4.0, via Wikimedia Commons.
