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

Each file is subset with Google Fonts' `text=` parameter to the characters
the app renders: basic Latin, digits, punctuation, and every CJK character in
the web source. The full CDN files split CJK coverage into about 100 chunks
per weight, which the service worker could not precache. When the UI gains new
characters, list them with the command below and download the subsets again.

```sh
perl -CSD -ne 'print "$_\n" for /\p{Han}/g' $(git ls-files apps/web/src apps/web/index.html) | sort -u | tr -d '\n'
```
