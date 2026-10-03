# Rules

The engine implements three rulesets. Code lives in `packages/rules-engine`:
`hongkong-scoring.ts`, `wenzhou.ts`, and the `mcr-*.ts` modules, with shared
flow in `claims.ts`, `gang.ts`, `wall.ts`, `win.ts`, and `settlement.ts`.

## Shared rules

- Claims are prioritized by hu, then gang/peng, then chi, nearest seat first
  within a tier. Chi is available only from the preceding player. A submitted
  lower-priority claim stays provisional while a higher-priority claimant can
  still override it.
- Normal draws take the head of the wall. Flower and gang replacements take
  the tail. Hong Kong and MCR use the whole wall.
- A gang requires a replacement tile to remain. A concealed or added gang is
  declared only on a turn that began with a draw, not directly after a chi or
  peng claim. Robbing an added gang is a win on the promoted tile. In Hong
  Kong, a player completing Thirteen Orphans may also rob a concealed gang.
- A concealed gang lies with its two outer tiles face down and two face up,
  so the table knows its tile. MCR keeps all four face down.
- A seat holding three copies of a discard is offered both peng and gang.
- Declared melds are never repartitioned when scoring.
- Seat wind is relative to the dealer. A round is four distinct dealers;
  the prevalent wind then advances. Matches last a configurable number of
  wind rounds, or are endless.

## Hong Kong

Hong Kong old style: fan-only scoring, and only the winner scores.

- A win needs the table's minimum fan (0 to 5; default 3). Limit hands
  always qualify. Seven Pairs is not a winning shape; Thirteen Orphans is.
- The dealer keeps the deal on a dealer win or an exhaustive draw. The dealer
  pays and receives at the same rate as everyone else.
- Flowers are on by default and can be turned off. They are set aside and
  replaced. Holding all eight, including when dealt, wins immediately
  (Eight Immortals, 8 fan).
  Holding seven offers a Flower Hand win worth 3 fan when that meets the
  minimum.

### Fan

| Pattern | Fan |
| --- | ---: |
| Great Three Dragons, Win by Double Gang, Four Concealed Pengs | 8 |
| All One Suit | 7 |
| Small Four Winds | 6 |
| Small Three Dragons | 5 |
| Mixed One Suit, All Pengs | 3 |
| Win by Gang, Complete Flowers, Complete Seasons | 2 |
| Zimo, Robbing the Gang, Win by Last Catch, Fully Concealed Hand | 1 |
| All Chi, Flower (own seat), Dragon Peng, Seat Wind, Prevalent Wind | 1 |
| Mixed Orphans (no chi, so it comes with All Pengs or Four Concealed Pengs) | 1 |
| No Flowers (optional) | 1 |
| Consecutive Dealer (optional) | 1 per prior retention |

Fan adds up to the table cap. The dragon and wind hands replace the fan of
their own honor pengs, Win by Gang and Win by Double Gang replace Zimo, and a
complete flower set replaces its own-seat flower. Four Concealed Pengs needs
a self-draw with every set a concealed peng or gang, and replaces the All
Pengs, Zimo, and Fully Concealed Hand fan it implies; won on a discard, the
hand scores as All Pengs. Where a hand has several decompositions, the
highest total is scored.

Limit hands pay the cap and nothing else stacks on them: Heavenly Hand (the
dealer's dealt hand is complete), Earthly Hand (a non-dealer wins on the
dealer's first discard, before any gang), Thirteen Orphans, Great Four Winds,
All Honors, All Terminals, Nine Gates, and All Gangs.

### Payments

Base points are 2^fan, capped at 2^cap with a cap of 5, 8, 10 (default) or 13
fan; a limit pays the cap. With half spicy (半辣), fan above four double every
second fan: odd fan pays 1.5 times the fan below. The discarder pays the full
base for a discard win. On a self-draw each opponent pays half the base, so
the winner collects 1.5 times the base.

## Wenzhou

A simplified baseline with ten optional canonical rules. These are the
game's own rules and differ in places from other published Wenzhou variants.

### Simplified baseline

- Use 136 tiles without flowers or seasons. A complete hand has five melds
  and a pair: 17 tiles.
- Reveal the wall's literal last tile after shuffling, before dealing. Its
  exact identity is the hand's joker; the same rank in another suit is not
  wild. The indicator stays face-up and out of play for the whole hand.
- A physical joker can substitute in a meld or the pair. Multiple jokers
  may be held. A discarded joker can be claimed.
- Bai (White Dragon), called Caishen here, is a fixed proxy for the revealed
  joker's identity. It does not substitute for arbitrary identities. If
  bai itself is revealed, it is the joker and there is no separate proxy.
- There is no minimum fan requirement. Standard completion wins, and
  simplified settlement records win counts without stake multipliers.
- Claims follow Hong Kong priority: hu, then gang/peng, then chi, nearest
  seat first. Chi is available only from the immediately preceding player.
- Dealer succession, prevalent wind, and configurable game length follow
  Hong Kong conventions. The app defaults to four wind rounds and also
  offers an endless match.
- Normal and replacement draws consume opposite ends of the same wall.
  There is no reserved dead wall in this preset; replacements start from the
  tile before the indicator.
- A gang requires a replacement tile to remain. A concealed or added gang is
  declared only on a turn that began with a draw, not directly after a chi
  or peng claim. A seat holding three copies of a discard may peng or gang.
- A discarded joker may complete a meld whose identity is anchored by a real
  tile in the claimant's hand. A discarded Caishen may be claimed as bai or
  as the revealed identity. A claim funded entirely by wildcards is not
  allowed.

### Canonical options

The ten canonical options default off. The Simplified switch turns them off
together; turning Simplified off enables them together. Each option remains
independently adjustable. The engine reads the individual flags, not the
`simplified` UI marker.

A separate house rule, `allowWildcardGangUpgrade`, lets a held joker promote
an exposed peng to a gang. It is off in both presets and has no effect while
`noWildcardClaims` is on.

| Option | Rule |
| --- | --- |
| `niuPairRestriction` | A discard win requires a decomposition with two real matching tiles as its pair. A pair completed by a joker can still win by self-draw. |
| `deadWall` | Reserve the final 16 tiles, or eight stacks. Neither normal nor replacement draws consume the reserve. |
| `noDiscardingWildcards` | A held joker cannot be discarded unless every concealed tile is a joker. |
| `noWildcardClaims` | A held joker cannot fund a claimed chi/peng/gang or an exposed peng upgrade. Concealed melds and the winning declaration remain eligible. Claiming a discarded joker is unaffected. |
| `discardPriority` | Discard an honor before a suited tile while any honor remains in hand. |
| `threeWildcardAutowin` | Holding three physical jokers gives an immediate win regardless of hand shape. |
| `scoringTiers` | Use Soft, Hard, and Double-Limit stakes, including canonical special shapes and dealer stake progression. |
| `caishenQian` | Settle a physical-joker bounty between seats at the end of the hand. Requires scoring tiers. |
| `maidiDingdi` | Allow the dealer's opening stake raise and other seats' counter-raises. Requires scoring tiers. |
| `sanBei` | Make a seat responsible for the table's loss after feeding the winning dealer three San Bei points. Requires scoring tiers. |

### Shapes and stakes

Soft hands score 1×, Hard hands 2×, and Double-Limit hands 4×. Hard means
the completion needs no physical joker, including in exposed or concealed
melds. White Dragon proxies do not count as physical jokers when
distinguishing Hard from Soft. Self-draw and
robbing an added gang score at least Hard, even when a joker is needed.
Hard Eight Pairs scores Double-Limit; Soft Eight Pairs uses the ordinary
Soft/Hard distinction.

Canonical shapes include Eight Pairs, All Triplets, Single Wait All Melded,
and Heavenly/Earthly Hand. Eight Pairs is represented as seven pairs and
one triplet, accounting for all 17 tiles; eight clean pairs would account
for only 16. All Triplets requires five triplets/quads and a pair, no chi,
and no physical joker in any meld or the concealed tiles. Wenzhou's Earthly
Hand also recognizes any non-dealer's self-draw on their first turn, before
any claim or gang.

The dealer's base stake starts at 2 and increases by 2 per consecutive
retention, capped at 8. A dealer win or an exhaustive draw retains the
dealer. With scoring tiers, an exhaustive draw with an exposed gang advances
the deal instead. Dealer streak and prevalent wind are carried between hands.

Self-draw payment comes from all three opponents; a discard win is paid
by the discarder, subject to San Bei.

### Side payments

Maidi raises the hand's effective base stake by one step, 2. After the
dealer raises, each non-dealer may choose Dingdi, a bet of one step
against the dealer alone. If the dealer wins, each countering seat pays the
dealer that step; if a countering seat wins, the dealer pays that seat the
step. A win by any other seat, or an exhaustive draw, voids the bet.

Caishen Qian settles on wins and exhaustive draws. Each physical joker
held collects one effective base stake from each other seat, doubled
when the winning hand is Double-Limit. Count concealed and melded jokers,
including the winner's claimed winning tile when it is a joker.

San Bei points accumulate per seat for the whole hand. When the dealer claims
a seat's discard, that seat gains one point for a chi or peng and two for a
gang; it gains one more when the dealer promotes such a peng. A seat with
three or more points is responsible: if the dealer wins, it pays everything
the non-dealers would otherwise owe (three stakes on a self-draw, one on a
discard win), and the other non-dealers pay nothing for the hand. Two
responsible seats split that amount equally. Side payments are unaffected.

## MCR

Implementation target: WMO Mahjong Competition Rules, second edition (2014), with the decisions below. Tournament administration is outside the game engine.

### Sources

The publisher serves these documents over HTTP. The hashes identify the copies the implementation follows.

| Document | SHA-256 |
| --- | --- |
| [English publisher PDF](http://www.mindmahjong.com/adobe/MCR201408e.pdf) | `a6b5097557883043451a459075e6dbf2c6839f0929301ed16171b9be6c8940cf` |
| [Publisher's Chinese, English, and Japanese compilation](http://www.mindmahjong.com/adobe/MCR2021.pdf) | `2a6e42709f6c935391d44ca82375cc90a0e3b1f8b24aa1d9b32d1ff4c94613f3` |

The compilation's title page identifies the second edition as December 2014. Its URL does not by itself establish a new 2021 rules edition. Chinese definitions take precedence over translations. Use the detailed scoring appendix to resolve omissions in the summary table; record a concrete fixture whenever an interpretation affects a score.

The [summerinsects comparison implementation](https://github.com/summerinsects/mahjong-algorithm/tree/44a178af08bf11f82a8993fddbe2fe8876ddd8f3) is an independent test aid, not the rules authority. Its default values and exclusions differ from this edition in some cases. Any adapted code or fixtures must retain its MIT attribution. Do not silently change our rules to make a differential comparison pass.

### Decisions and required examples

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

### Versioning

Use `wmo-2014` as the scoring-policy version in persisted MCR games and result evidence. Corrections to implementation bugs do not redefine the chosen rule edition. Any later rule-edition migration must be explicit and must not reinterpret a live saved hand silently.

## Rule checks

- Engine unit tests cover each ruleset's scoring, claims, gangs, walls,
  settlement, hints, bots, and redaction. Wenzhou cases are in
  `wenzhou.test.ts`, Hong Kong scoring in `hongkong-scoring.test.ts`.
- `invariants.test.ts` plays seeded random games through legal actions in
  every ruleset and preset. After each action it checks tile conservation,
  hand sizes, zero-sum scores, and that redaction hides concealed hands and
  draws.
- `mcr-fixtures.test.ts` has a positive and a near-miss case for each
  numbered MCR pattern. `mcr-scoring.test.ts` covers overlapping
  combinations, qualification, winning-tile placement, and edition-specific
  exclusions. Seeded MCR bot games check legal actions, qualifying wins, and
  conservation of all 144 physical tiles.

### MCR comparison harness

An optional harness compares MCR totals against the pinned [summerinsects implementation](https://github.com/summerinsects/mahjong-algorithm/tree/44a178af08bf11f82a8993fddbe2fe8876ddd8f3). It generates ordinary hands with fixed exposed melds and concealed/exposed gangs. The comparison implementation is checked out separately; no third-party scoring code is bundled with the game. Build its bridge with:

```sh
c++ -O2 -std=c++14 -I /tmp/mahjong-mcr-oracle packages/rules-engine/scripts/mcr-oracle-bridge.cpp /tmp/mahjong-mcr-oracle/fan_calculator.cpp /tmp/mahjong-mcr-oracle/shanten.cpp /tmp/mahjong-mcr-oracle/stringify.cpp -o /tmp/mahjong-mcr-compare
pnpm --filter @mahjong/rules-engine build
node packages/rules-engine/scripts/check-mcr-oracle.mjs /tmp/mahjong-mcr-compare
```

The fixed seed produces 16,235 valid hands. There are 1,556 explained differences and zero unexplained total-score differences. The harness explicitly adjusts only the pinned edition's gang values, concealed-gang stacking, Fully Concealed Hand with four concealed pengs, and unique waits whose alternative requires a fifth owned tile. It verifies that the impossible alternative actually decomposes before allowing that wait difference. It does not establish special-hand correctness; those forms have separate appendix fixtures.

A tie can select a different equally valuable winning-tile placement, such as Single Wait instead of Edge Wait. The game retains its selected decomposition and evidence consistently through the results display.

### Bot levels and benchmark

The match's `botLevel` is easy, medium or hard. Hard plays each evaluator at full strength. Medium and easy keep the same evaluators but make discard mistakes (choosing among the next-best discards), pass some worthwhile claims, and settle for cheaper hands. Easy plays at about the strength of the original bot.

Expert is Hong Kong only; in the other rulesets it plays like hard. It re-ranks the plan evaluation's six leading discards with a linear model over 34 features of the hand after each discard, all computed from the seat's own tiles and public information. `scripts/label-discards.mjs` values each candidate discard in thousands of positions by replaying the hand against three hard bots, redealing the tiles the seat cannot see on every replay; `scripts/fit-expert.mjs` fits the model and prints `src/hongkong-expert-weights.ts`. The deal-in risk feature comes from `scripts/fit-defense.mjs` in the same way. Refit after changing the features or the hard evaluation.

After building the engine, run `node packages/rules-engine/scripts/benchmark-bots.mjs <hongkong|wenzhou|mcr> [deals] [candidate] [opponent] [canonical|simplified]`. Each seeded deal is played twice with the two policies' seats exchanged, so deal luck and seat position cancel. Bot randomness comes from a seeded generator, so runs reproduce exactly.

Policies are `baseline` (a fixed copy of a simple bot in `scripts/baseline-bot.mjs`: lowest-distance discards and random peng and chi, with MCR on its shipped policy) and `current` (`autoAction`). The report lists win rate per seat with an approximate 95% interval, self-draw share, average points per hand, average fan, tier or points per win, ready seats at a draw (and how many of them cannot reach the minimum), and decision time. Every action is checked against the legal action list. Hong Kong style variants can be compared directly, for example `current:payoffGrowth=2 current:payoffGrowth=1.2`, or levels with `current:level=hard current:level=medium`; the keys are the fields of `HongKongStyle` or `WenzhouStyle`. The last argument selects the Wenzhou rule preset and defaults to canonical. Use at least a few hundred deals to separate a change from noise.
