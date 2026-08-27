# Mahjong

A mahjong web app: Hong Kong rules first, Wenzhou and MCR (Chinese Official) rules to follow, as a mobile-first PWA.

Status: Hong Kong rules are live at [mahjong.fledor.com](https://mahjong.fledor.com),
solo (vs. three shanten-minimizing bots) or online with friends over a room
code. The rules engine (tile model, decomposition, full HK scoring, shanten,
game state, settlement) is built and tested; the web app is a mobile-first
PWA shell with a persistent multiplayer server. Ahead: Wenzhou/MCR rulesets
and real mobile/tablet support.

## Layout

```
packages/rules-engine/   pure TypeScript game logic — no UI or network dependencies
packages/protocol/       shared WebSocket wire types between web and server
apps/web/                Vite + React + TypeScript client
apps/server/             Node + ws multiplayer server
```

## Getting started

```
pnpm install
pnpm --filter @mahjong/rules-engine build   # apps/web imports rules-engine's built dist/, not its source
pnpm --filter @mahjong/rules-engine test
pnpm --filter @mahjong/web dev              # :5173 — solo play works on its own
pnpm --filter @mahjong/server dev           # :8080 — needed for online play too
```
