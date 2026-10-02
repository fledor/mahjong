# Agent guidelines

## Naming

- Tile names are pinyin: `wan`/`tiao`/`tong` (suits), `dong`/`nan`/`xi`/`bei`
  (winds), `zhong`/`fa`/`bai` (dragons). Parse shorthand is `w`/`t`/`o`.
- Melds/claims: `chi` (吃), `peng` (碰), `gang` (杠). Wins: `hu` (胡), `zimo` (自摸).
- No Japanese or Cantonese terms in code.
- Scoring labels are English with pinyin meld terms ("All Pengs", "Win by Gang",
  "Red Dragon").
  `DRAGON_LABEL` separates pinyin tile identity from its English label.
- Preserve vendored tile filenames (`Man/Sou/Pin`, `Ton/Nan/Shaa/Pei`,
  `Chun/Hatsu/Haku`).

## Style

- Comments explain non-obvious reasons. Omit comments and docstrings that
  restate names, signatures, or code.
- Use factual, plain prose without filler, development/audit narratives,
  or "source of truth" preambles.
- No emoji in code, comments, or docs. In docs, reserve bold for warnings.

## Commits

- Concise messages. Push to `main` after
  committing.

## Development server

Always start the web development server with `--host` so it is accessible
from other devices on the local network:

```sh
pnpm --filter @mahjong/web dev --host
```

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
pnpm --filter @mahjong/web test:e2e
```

Both apps import the engine and protocol from built `dist/` directories.
Rebuild those packages before building or serving either app.
