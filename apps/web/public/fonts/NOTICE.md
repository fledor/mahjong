# Font licensing

Self-hosted, subset copies of three Google Fonts, all licensed under the
[SIL Open Font License 1.1](https://openfontlicense.org/) — free to embed and
redistribute, including subset/modified copies, no attribution required by
the license (kept here anyway for provenance).

- `silkscreen-400.woff2`, `silkscreen-700.woff2` —
  [Silkscreen](https://fonts.google.com/specimen/Silkscreen), Jason Kottke.
- `notoserifsc.woff2` —
  [Noto Serif SC](https://fonts.google.com/noto/specimen/Noto+Serif+SC), Google.
- `mashanzheng-400.woff2` —
  [Ma Shan Zheng](https://fonts.google.com/specimen/Ma+Shan+Zheng), Ma Shan
  Zheng Font Studio.

Each file is subset via Google Fonts' own `text=` parameter to exactly the
characters this app renders (see `fonts.css`) — not the general-purpose CDN files,
which split full CJK coverage into ~100 chunks per weight and would bloat the
service-worker precache for glyphs never actually used. Re-run the `text=`
query and re-download if new characters are ever added to the UI.
