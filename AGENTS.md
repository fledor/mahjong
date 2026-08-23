# Agent guidelines

## Naming

- Tile names are pinyin: `wan`/`tiao`/`tong` (suits), `dong`/`nan`/`xi`/`bei`
  (winds), `zhong`/`fa`/`bai` (dragons). Parse shorthand is `w`/`t`/`o`.
- Meld and claim terms are pinyin: `chi` (吃), `peng` (碰), `gang` (杠).
- Win types are pinyin: `hu` (胡), `zimo` (自摸).
- No Japanese or Cantonese terms in code.
- Scoring-entry display strings stay English ("All Pungs", "Win by Kong",
  "Red Dragon"); `DRAGON_LABEL` keeps tile identity (pinyin) separate from the
  English label.
- `apps/web/src/tileArt.ts` filenames (`Man/Sou/Pin`, `Ton/Nan/Shaa/Pei`,
  `Chun/Hatsu/Haku`) are vendored assets and are not renamed.

## Code style

- Comments explain why, not what. Don't restate self-evident code.
- No editorializing: don't reference the development or audit process
  ("the audit caught", "verified against", "cross-checked", "for time reasons").
- No filler words ("simply", "just", "importantly", "essentially", "note that").
- Docstrings only when the name and signature aren't enough.
- No emoji in code, comments, or docs.

## Docs

- Factual, plain prose. Bold only genuine warnings. No emoji. No
  "source of truth" preambles.

## Commits

- Concise messages. Push to `main` after
  committing.

## Verification

```
pnpm --filter @mahjong/rules-engine test
pnpm --filter @mahjong/rules-engine build
pnpm --filter @mahjong/web test
pnpm --filter @mahjong/web build
pnpm --filter @mahjong/web lint
```

`apps/web` imports `@mahjong/rules-engine` from its built `dist/`, so rebuild
the engine before building or serving the web app.
