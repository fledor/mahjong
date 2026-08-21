# Mahjong

A mahjong web app: Hong Kong rules first, Wenzhou and MCR (Chinese Official) rules to follow, as a mobile-first PWA.

**Status: complete playable MVP (Hong Kong rules, solo vs. three shanten-minimizing bots).** The rules engine (tile model, hand decomposition, turn state machine, full Hong Kong scoring including gangs/flowers/limit hands, shanten calculation, and a shanten-minimizing bot heuristic) is built and tested; the web app is a 4-player hotseat game with a mobile-first PWA shell. Still ahead: Wenzhou/MCR rulesets and live multiplayer.

## Layout

```
packages/rules-engine/   pure TypeScript game logic — no UI or network dependencies
apps/web/                Vite + React + TypeScript client
```

## Getting started

```
pnpm install
pnpm --filter @mahjong/rules-engine build   # apps/web imports rules-engine's built dist/, not its source
pnpm --filter @mahjong/rules-engine test
pnpm --filter @mahjong/web dev
```
