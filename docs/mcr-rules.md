# MCR rules baseline

Implementation target: WMO Mahjong Competition Rules, second edition (2014), with the decisions below. Tournament administration is outside the game engine.

## Sources

The publisher serves these documents over HTTP; its HTTPS endpoint failed during retrieval. Both were retrieved on 2026-09-25.

| Document | SHA-256 |
| --- | --- |
| [English publisher PDF](http://www.mindmahjong.com/adobe/MCR201408e.pdf) | `a6b5097557883043451a459075e6dbf2c6839f0929301ed16171b9be6c8940cf` |
| [Publisher's Chinese, English, and Japanese compilation](http://www.mindmahjong.com/adobe/MCR2021.pdf) | `2a6e42709f6c935391d44ca82375cc90a0e3b1f8b24aa1d9b32d1ff4c94613f3` |

The compilation's title page identifies the second edition as December 2014. Its URL does not by itself establish a new 2021 rules edition. Chinese definitions take precedence over translations. Use the detailed scoring appendix to resolve omissions in the summary table; record a concrete fixture whenever an interpretation affects a score.

The [summerinsects comparison implementation](https://github.com/summerinsects/mahjong-algorithm/tree/44a178af08bf11f82a8993fddbe2fe8876ddd8f3) is an independent test aid, not the rules authority. Its default values and exclusions differ from this edition in some cases. Any adapted code or fixtures must retain its MIT attribution. Do not silently change our rules to make a differential comparison pass.

## Decisions and required examples

| Topic | Decision | Reference / required fixture |
| --- | --- | --- |
| Qualification | Require eight non-flower points. Keep flower points separate from eligibility. | §3.9.1, pattern 81; seven points plus any flowers is ineligible. |
| Payments | Apply the hand value and eight-point payments directly, without a doubling curve or cap. | §3.9.1; test discard and self-draw totals and zero-sum deltas. |
| Declared melds | Never repartition them, including concealed gangs. | §3.6, §3.9.1; fixed-chi regression shared with Hong Kong. |
| Ordinary ambiguity | Enumerate concealed decompositions and winning-tile placement; select the highest permitted total. | §3.9.1 counting principles; triplet/sequence ambiguity. |
| Reuse | Record pattern group membership. Repeated instances need disjoint groups; a new group may connect once to an already-used combination. Do not re-form a pattern entirely from already-consumed groups. | §3.9.1; overlapping two-, three-, and four-group patterns. |
| Exclusions | Apply explicit appendix exclusions and implication rules to individual instances. Wind/dragon groups need instance-level suppression. | Scoring appendix; unrelated groups must retain independent awards. |
| Special forms | Recognize ordinary, seven-pairs, orphans, honors-and-knitted, and knitted-straight structures. Compare alternatives where a hand fits several. Four identical tiles can supply two pairs. | §3.7.2 and appendix; natural duplicate-pair and mixed-form fixtures. |
| Wait awards | Derive the pre-win hand and enumerate structural alternatives, before the qualification gate. Do not eliminate an alternative using hidden information. A fifth physical copy in the player's own hand is impossible. | Patterns 77–79; multiple waits, alternative decomposition, own four-copy holdings, and externally exhausted waits. |
| Nine Gates | Test the pre-win concealed shape, not merely the final aggregate counts. No declared melds. | Pattern 4; one fixture per winning rank plus a final-count lookalike. |
| Concealed triplets | A triplet completed by a discard is exposed for triplet-count scoring, without turning the entire hand into an exposed hand. | Patterns 12, 33, 62, 66; same tiles won by discard and by self-draw. |
| Last-copy award | Count publicly exposed copies before the winning tile is received. Do not count private hands, hidden gangs, or the incoming tile itself. | Pattern 58; discard, claimed meld, and gang-robbery boundaries. |
| Replacement provenance | Distinguish direct gang replacements from subsequent flower replacements. The latter does not inherit a gang-replacement award. | Patterns 46 and 81; multiple flower replacements after a gang. |
| Gang timing | Permit self-declared gangs after a draw, not directly after a chi/peng claim. Require a replacement tile to remain. Robbery applies to promotion of an exposed peng. | §3.6.8, pattern 47; all three gang paths and exhausted-wall rejection. |
| Flowers | During ordinary play offer replacement or discard for a newly drawn flower. Initial deal replacements stay automatic. No Hong Kong flower-win shortcuts. | §3.5.7, pattern 81; initial deal, replacement chain, final flower, and discarded flower. |
| Two concealed gangs | Award eight points, not the comparison library's default six. | Pattern 48 in both pinned PDFs. |
| One concealed and one exposed gang | Award six points as the combined gang case. Treat it as a variant within the gang catalogue, not a new independently stackable pattern. | Pattern 57's explicit note. |
| Three gangs | Preserve eligible concealed-gang awards as specified by the appendix rather than adopting the comparison library's blanket suppression. | Pattern 17; enumerate all exposure combinations. |
| Four concealed triplets | Retain Fully Concealed Hand on self-draw. | Pattern 12 explicitly permits it; comparison library instead reduces this to Self-Drawn. |
| Chicken Hand | Apply only when the otherwise-valid interpretation has no non-flower award, not to rescue a one-to-seven-point hand. | Pattern 43; zero versus one-point boundaries. |
| Dealer and wins | Advance dealer on every completed hand; one discard winner resolved in seat order. | §3.4.8, §3.7.2; dealer win, other win, draw, and competing claims. |
| Table positions | Keep player identities and screen-relative positions stable; rotate logical seat winds and dealer. Do not implement tournament seat-exchange ceremonies. | Digital presentation decision; verify four complete wind rounds. |
| Tournament procedures | Automatically validate actions and calculate scores. Defer referee penalties, manual score declarations, session clocks, and multi-table ranking. | Product scope; invalid network actions must still be rejected. |

## Versioning

Use `wmo-2014` as the scoring-policy version in persisted MCR games and result evidence. Corrections to implementation bugs do not redefine the chosen rule edition. Any later rule-edition migration must be explicit and must not reinterpret a live saved hand silently.

## Comparison checks

`mcr-fixtures.test.ts` has a positive and a near-miss case for each numbered pattern. `mcr-scoring.test.ts` covers overlapping combinations, qualification, winning-tile placement, and edition-specific exclusions. Seeded bot games check legal actions, qualifying wins, and conservation of all 144 physical tiles after every action.

The optional comparison harness generates ordinary hands with fixed exposed melds and concealed/exposed gangs. It requires the pinned comparison implementation above, checked out separately; no third-party scoring code is bundled with the game. Build its bridge with:

```sh
c++ -O2 -std=c++14 -I /tmp/mahjong-mcr-oracle packages/rules-engine/scripts/mcr-oracle-bridge.cpp /tmp/mahjong-mcr-oracle/fan_calculator.cpp /tmp/mahjong-mcr-oracle/shanten.cpp /tmp/mahjong-mcr-oracle/stringify.cpp -o /tmp/mahjong-mcr-compare
pnpm --filter @mahjong/rules-engine build
node packages/rules-engine/scripts/check-mcr-oracle.mjs /tmp/mahjong-mcr-compare
```

The fixed seed produces 16,235 valid hands. There are 1,556 explained differences and zero unexplained total-score differences. The harness explicitly adjusts only the pinned edition's gang values, concealed-gang stacking, Fully Concealed Hand with four concealed pengs, and unique waits whose alternative requires a fifth owned tile. It verifies that the impossible alternative actually decomposes before allowing that wait difference. It does not establish special-hand correctness; those forms have separate appendix fixtures.

A tie can select a different equally valuable winning-tile placement, such as Single Wait instead of Edge Wait. The game retains its selected decomposition and evidence consistently through the results display.


## Bot baseline

Run `node packages/rules-engine/scripts/benchmark-mcr.mjs 128` after building the engine. The comparison keeps MCR legal actions and scoring for both policies. The structural baseline uses the existing discard heuristic and seeded random meld acceptance; the MCR policy evaluates qualifying waits and avoids opening the hand without a qualifying route.

| Seeds 1–128 | Structural baseline | MCR policy |
| --- | ---: | ---: |
| Hands ending in a legal win | 92 | 105 |
| Drawn hands | 36 | 23 |
| Wins without a last-tile bonus | 85 | 104 |
| Mean qualifying points | 11.47 | 14.13 |
| Mean wall tiles remaining at a win | 26.52 | 29.81 |

Every simulated action is checked against the legal action list, and every win is checked against the eight-point gate. These measurements are a regression corpus, not a claim of competitive-strength play. Decision timings depend on hardware and concurrent load; the script reports them separately.
