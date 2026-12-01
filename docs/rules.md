# Rules

The engine implements four rulesets. Code lives in `packages/rules-engine`:
`hongkong-scoring.ts`, `wenzhou.ts`, `classical-scoring.ts` and
`classical-settlement.ts`, and the `mcr-*.ts` modules, with shared
flow in `claims.ts`, `gang.ts`, `wall.ts`, `win.ts`, and `settlement.ts`.

## Shared rules

- Claims are prioritized by hu, then gang/peng, then chi, nearest seat first
  within a tier. Chi is available only from the preceding player. A submitted
  lower-priority claim stays provisional while a higher-priority claimant can
  still override it.
- Normal draws take the head of the wall. Flower and gang replacements take
  the tail. Hong Kong and MCR use the whole wall; classical keeps a dead wall
  for gang replacements.
- A gang requires a replacement tile to remain. A concealed or added gang is
  declared only on a turn that began with a draw, not directly after a chi or
  peng claim. Robbing an added gang is a win on the promoted tile. In Hong
  Kong and classical, a player completing Thirteen Orphans may also rob a
  concealed gang.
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
second fan: odd fan pays 1.5 times the fan below. The discarder pays double
the base for a discard win. On a self-draw each opponent pays the base, so
the winner collects three times the base.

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

## Classical

Implementation target: the classical Chinese rules of the Deutsche
Mah-Jongg Liga (DMJL). Every hand scores, and losers settle with each other
as well as with the winner. Where the DMJL leaves a point open, the decision
table records the choice.

### Sources

| Document | Use |
| --- | --- |
| [DMJL scoring table](https://dmjl.de/wp-content/uploads/2009/05/DMJL_CC_Wertung_2005.pdf) (10/2005), SHA-256 `6b3e83e8e1be969a9edd0ecb92185c2a3eb3fa5ee2874d5189d5bd61e4233d20` | Points, doubles, limit hands |
| [DMJL classical rules](https://dmjl.de/mah-jongg/klassische-regeln/) | Payments, claims, dead wall, dealer, match length |
| [DMJL basic rules](https://dmjl.de/mah-jongg/grundregeln/) | Exposed and concealed sets, robbing a gang |
| [Mah-Jongg Mainz](https://mah-jongg-mainz.de/wertungen/wertungen-grundregeln/), [Wikibooks](https://de.wikibooks.org/wiki/Mahjong), [Four Winds](https://4windsmj.com/kb/rules/chinese_classical/rules05.htm) | Only for points the DMJL does not settle |

The Mainz club publishes the same table item for item.

### Play

- Use all 144 tiles. Flowers and seasons are set aside and replaced; bonus
  tiles 1 to 4 belong to East, South, West and North.
- A complete hand is four sets and a pair, or Thirteen Orphans with 14
  tiles. Seven pairs is not a winning shape. There is no minimum score.
- Claims follow the shared rules. A discard completes a pair only for a win.
- The dead wall holds 16 tiles, seven stacks and two loose tiles. Only gang
  replacements come from it, and it is not replenished. Flower replacements
  come from the end of the live wall. The hand is drawn when the live wall
  is empty and nobody claims the last discard.
- Only an added gang can be robbed, except that a player completing
  Thirteen Orphans may also rob a concealed gang.
- East keeps the deal after an East win or a draw; any other win passes it.
  A round lasts until each seat has lost the deal once, and a match has four
  rounds, or is endless.

### Points for sets

These count in every hand, the winner's and the losers'.

| Set | Exposed | Concealed |
| --- | ---: | ---: |
| Chi | 0 | 0 |
| Peng of 2 to 8 | 2 | 4 |
| Peng of 1, 9 or honors | 4 | 8 |
| Gang of 2 to 8 | 8 | 16 |
| Gang of 1, 9 or honors | 16 | 32 |

A pair of dragons, of the seat wind or of the prevalent wind scores 2; a
pair of a wind that is both scores 4. Each flower or season scores 4.

### Points for going out

| Condition | Points |
| --- | ---: |
| Going out | 20 |
| Winning tile from the wall | 2 |
| Winning tile is the only possible tile | 2 |
| Winning tile completes a pair of 2 to 8 | 2 |
| Winning tile completes a pair of 1, 9 or honors | 4 |

The winning-tile bonuses add up.

### Doubles for every hand

| Pattern | Doubles |
| --- | ---: |
| Own flower and own season | 1 |
| All four flowers | 1 |
| All four seasons | 1 |
| Peng or gang of dragons, each | 1 |
| Peng or gang of the seat wind | 1 |
| Peng or gang of the prevalent wind | 1 |
| Three concealed pengs | 1 |
| Small Three Dragons: two dragon pengs or gangs and a dragon pair | 1 |
| Great Three Dragons, when not a limit hand | 2 |
| Small Four Winds: three wind pengs or gangs and a wind pair | 1 |
| Great Four Winds, when not a limit hand | 2 |

The dragon and wind hands add to the doubles of their own pengs: Small Three
Dragons totals 3, and Great Three Dragons that is not a limit hand totals 5.

### Doubles for the winning hand

| Pattern | Doubles |
| --- | ---: |
| Zero-point hand | 1 |
| No chi | 1 |
| All sets concealed | 1 |
| One suit with honors | 1 |
| One suit only | 3 |
| Only 1, 9 and honors | 1 |
| Winning tile from the dead wall | 1 |
| Winning tile is the last tile of the live wall | 1 |
| Winning tile is the discard after the live wall is empty | 1 |
| Robbing the Gang | 1 |

### Limit hands

A winning limit hand scores the limit and nothing else.

| Hand | Condition |
| --- | --- |
| Heavenly Hand | East is complete with the dealt 14 tiles. |
| Earthly Hand | Another seat wins on East's first discard. |
| Concealed Pure One Suit | One suit only, all sets concealed. |
| Hidden Treasure | Four concealed pengs or gangs, winning tile from the wall. |
| All Honors | Only winds and dragons. |
| All Terminals | Only 1s and 9s. |
| Twisting Snake | One suit: pengs or gangs of 1 and 9, a pair of 2, 5 or 8, and two chi of the remaining ranks. |
| All Gangs | Four gangs. |
| Great Three Dragons | Three dragon pengs or gangs, another peng or gang, and any pair. |
| Great Four Winds | Four wind pengs or gangs and any pair. |
| All Green | Only 2, 3, 4, 6 and 8 tiao and fa. |
| Nine Gates | Concealed 1112345678999 of one suit, completed by any tile of that suit from the wall or a discard. |
| Thirteen Orphans | One of each 1, 9 and honor, plus a pair of one of them. |
| Gang on Gang | Winning on the replacement of a second gang declared in one turn. |
| Plum Blossom on the Roof | Winning on a gang replacement that is 5 tong. |
| Moon from the Bottom of the Sea | Self-drawing the last tile of the live wall when it is 1 tong. |
| Scratching a Carrying Pole | Robbing a gang of 2 tiao. |
| Nine Successive Wins | East's ninth consecutive win; the deal then passes. |

### Total and payments

A hand's total is its points times 2 to the power of its doubles, capped at
the limit. The limit is 300, 500 (default) or 1000.

The winner collects its total from each loser. The losers then pay each
other the differences between their totals. Every payment involving East is
doubled, between losers as well. A drawn hand has no payments.

### Decisions and required examples

| Topic | Decision | Reference / required fixture |
| --- | --- | --- |
| Limit | 500 by default, 300 and 1000 selectable. It caps every hand, losing hands included. | The DMJL states no value. Fixture: a hand above the limit pays the limit, and East pays twice that. |
| Settlement | Winner from all, then pairwise differences between losers, doubled with East. | DMJL classical rules. Fixture: North wins with 52, East has 18, West 70, South 50; deltas North +208, East −272, West +72, South −8. |
| Drawn hand | No payments; East keeps the deal. | Mainz, Wikibooks, Four Winds. |
| Set completed by the winning discard | Scores as exposed, but the hand still counts as all sets concealed. | DMJL basic rules. Fixture: the same peng completed by a discard and by a self-draw. |
| Losing hands | Exposed melds, declared gangs, concealed pengs in the hand, the highest-scoring single pair, flowers, and the doubles for every hand. Four undeclared identical tiles count as a concealed peng. | Mainz, Wikibooks; one pair by decision. Fixture: a losing hand with two dragon pairs counts one. |
| Great Three Dragons and Great Four Winds | A limit for the winner when complete as the limit hand; otherwise 2 doubles, as in every hand. Great Three Dragons with a chi as the fourth set is no limit hand. | Both appear twice in the DMJL table. Fixture: three dragon pengs, a chi and a pair score 5 doubles. |
| All Honors | A limit; the table's 2 doubles for honors-only applies only where the limit is not used, so it is unused. | DMJL table note. |
| Only possible tile | Judged by the hand's shape: exactly one tile type completes it, whatever copies are visible. | Fixture: an edge wait whose other copies are all exposed still scores. |
| Zero-point hand | No points from sets, pairs or flowers. Going-out points do not count against it. | Not defined by the DMJL. Fixture: an all-chi hand with one flower scores no double. |
| Three concealed pengs | Concealed gangs count; a peng completed by a discard does not. | Follows the exposed-set decision. |
| Moon from the Bottom of the Sea | Self-drawn only. | The DMJL wording names the live wall's last tile. |
| Nine Successive Wins | Counts East's wins as East; a drawn hand neither counts nor resets the count. | Fixture: eight East wins, a draw, then a ninth win scores the limit and passes the deal. |
| Gang on Gang | A flower replacement between the two gangs does not break it. | Matches Hong Kong's Win by Double Gang. |
| Original call | Not implemented. | Its DMJL rules are not published. |

### Versioning

Use `dmjl-2005` as the scoring-policy version in persisted classical games.

## Rule checks

- Engine unit tests cover each ruleset's scoring, claims, gangs, walls,
  settlement, hints, bots, and redaction. Wenzhou cases are in
  `wenzhou.test.ts`, Hong Kong scoring in `hongkong-scoring.test.ts`.
- `invariants.test.ts` plays seeded random games through legal actions in
  every ruleset and preset. After each action it checks tile conservation,
  hand sizes, zero-sum scores, and that redaction hides concealed hands and
  draws.
- `classical-scoring.test.ts` covers every row of the classical tables, each
  limit hand with near misses, and the decision fixtures above;
  `classical-settlement.test.ts` covers payments, dealer progression, the
  hand reveal and hints, and `classical.test.ts` the dead wall and robbing.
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
