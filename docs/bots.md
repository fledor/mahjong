# Bots

Code: `packages/rules-engine/src/bot*.ts`, `hongkong-bot.ts`, `wenzhou-bot.ts`, `mcr-bot.ts`,
`classical-bot.ts`.
The match setting `botLevel` applies to solo bots and to empty and disconnected seats in online
rooms. Every ruleset offers easy, medium and hard; only Hong Kong also offers expert.

## Policies

- Hong Kong: each discard is valued by the hand plan it keeps open. Plans are flat, one-suit,
  all-chi and all-pengs hands. A plan's value is its chance of finishing in the draws left times
  its payoff, and plans that cannot reach the table's minimum fan are dropped. Ready hands use
  the exact winning tiles. Claims are taken when the claimed hand is worth clearly more than
  the hand as held.
- Wenzhou: the same valuation over three plans: using jokers as wildcards, a clean hand with no
  physical joker, and All Triplets. With scoring tiers a win is worth its tier, and with Caishen
  Qian each held joker adds its bounty. Maidi and Dingdi follow finishing-chance thresholds.
- MCR: discards minimize hand distance (standard form, seven pairs, knitted hands, thirteen
  orphans), preferring simple tiles. A ready hand counts only winning tiles that reach eight
  points, and a claim is taken only if the claimed hand has such a wait. There is no planning
  toward scoring patterns.
- Classical: each discard is valued by distance to a complete hand, the unseen tiles that improve
  it, and the hand's value: what it scores as it stands, which a losing hand also collects, grown
  by the concealed and one-suit multipliers still reachable. A claim is taken when the claimed
  hand is worth more than the hand as held, so a chi pays for the concealed multiplier it gives
  up. The discarder pays nothing extra, so there is no defensive play.
- Bots read only their own hand and public information. `bot-privacy.test.ts` compares each
  decision on the full state with the player's redacted view for every ruleset and level.

## Levels

Hard is the policy above. Medium and easy use the same evaluators with discard mistakes (a
choice among the next-best discards), passed claims, and a lower appetite for expensive hands.
Classical easy plays for speed alone. Expert exists for Hong Kong only (`botLevelsFor`); it re-ranks hard's six leading discards with
a linear model over 34 features of the hand after each discard, fitted on simulated outcomes
against hard bots. A saved or requested expert level in another ruleset becomes hard.

## Strength

Win rate per seat against a plain reference in the same ruleset (lowest-distance discards,
random peng and chi), 800 deals played twice with seats exchanged:

| Level | Hong Kong | Wenzhou (canonical) | MCR |
| --- | ---: | ---: | ---: |
| Easy | 11.3% vs 11.0% | 18.3% vs 23.5% | 8.8% vs 14.9% |
| Medium | 21.9% vs 8.1% | 27.4% vs 17.9% | 20.8% vs 11.8% |
| Hard | 22.6% vs 9.4% | 33.3% vs 14.5% | 27.9% vs 9.9% |
| Expert | 28.1% vs 8.7% | not offered | not offered |

Hard beats the reference by a similar factor (2.3 to 2.8) in all three. The reference's random
claims hurt it most in MCR. Hong Kong expert beats hard by 16 to 20 points per hand (standard error 3.4) in two
runs on different deals, and wins more of its hands on discards than hard does.

Classical, 600 deals (seeds 1001 to 1600) played twice with seats exchanged, points per hand
(standard error): hard beats the same policy without the value term by 12.5 (3.3), medium by
21.2 (3.2), and the reference by 41.6 (3.5); medium beats easy by 42.9 (3.1). The value weight
was tuned on seeds 1 to 300: gains peak near 0.8, and from 1.2 the bot gives up too many wins for
bigger hands.

Hong Kong medium wins about as often as hard but earns far fewer points, because it settles for
cheap hands.

## Open work

1. Level ladder: easy should sit near the reference in every game (it is below it in Wenzhou and
   MCR), and medium roughly halfway between easy and hard.
2. MCR pattern planning: plans for flushes, straights, triple chows, all pengs, dragon and wind
   sets, seven pairs and knitted hands, valued as finishing chance times (8 + points) because MCR
   pays linearly in points. Keep it only if points per hand beat the current MCR hard with clear
   error bars, and detune it if it becomes much stronger than Hong Kong hard.
3. MCR expert: repeat the headroom check below on the planning evaluator, and fit a learned
   model only if the headroom is large.
4. Wenzhou expert: discards show no headroom. Claims and stake decisions have not been checked.
5. Human playtest of hard in Wenzhou and MCR for "beatable, but not aimless". Bots cannot
   measure this.

## Tools and method

- `scripts/benchmark-bots.mjs <hongkong|wenzhou|mcr> [deals] [candidate] [opponent] [canonical|simplified]`
  plays each seeded deal twice with the two policies' seats exchanged, so deal luck and seat
  position cancel. Policies are `current` (`autoAction`, optionally `current:level=hard` or style
  overrides such as `current:payoffGrowth=2`), `baseline` (an older simple bot in
  `scripts/baseline-bot.mjs`), `structural` (the same simple bot in every ruleset) and `dummy`
  (never wins or claims, which isolates one bot's hand-building). The report gives win rate with
  an approximate 95% interval, points per hand with a standard error, deals-in, self-draw share,
  fan, wall left at a win and decision time. Judge strength by points per hand, not win rate
  alone, and use a few thousand hands to separate a change from noise. `BENCH_SEEDS=a-b` and
  `BENCH_JSON=1` shard a run.
- `scripts/label-discards.mjs <ruleset> <fromSeed> <toSeed> [rollouts] [candidates]` values the
  leading discards of positions from hard self-play by replaying the hand against three hard
  bots, redealing the tiles the seat cannot see on every replay. A replay is scored by the
  game's own settlement. Two labelings of the same positions agree only partly, so averages over
  thousands of positions are needed.
- Headroom check: choose each position's best discard from one labeling and score the choice on
  an independent labeling (`LABEL_OFFSET` changes the replays). The difference to hard's own pick
  is the gain available from re-ranking hard's candidates, without the inflation that picking the
  best of noisy values causes. Measured: Hong Kong +3.0 +- 1.4 points on a pick worth 15.4, Wenzhou
  -0.03 +- 0.06 on 1.6, MCR +0.68 +- 0.20 on 8.9.
- `scripts/fit-expert.mjs hongkong ...` fits the Hong Kong model and prints
  `src/hongkong-expert-weights.ts`. `scripts/fit-defense.mjs` fits the deal-in risk feature in
  `src/bot-defense.ts` from self-play. Refit both after changing the features or hard's evaluation.
