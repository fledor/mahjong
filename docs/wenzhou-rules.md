# Wenzhou rules

The simplified baseline and optional
canonical rules are separate presets; do not substitute a different
regional ruleset based on external references.

## Simplified baseline

- Use 136 tiles without flowers or seasons. A complete hand has five melds
  and a pair: 17 tiles.
- Reveal the wall's literal last tile after shuffling, before dealing. Its
  exact identity is the hand's joker; the same rank in another suit is not
  wild. The indicator stays visible throughout the hand.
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
  There is no reserved dead wall in this preset.

Wildcard-discard claims are supported: a discarded joker may
complete a meld whose identity is anchored by a real tile in the claimant's
hand. A discarded Caishen may be claimed as bai or as the revealed
identity. Entirely wildcard-funded claims without a real anchor are not
supported.

## Canonical options

All ten options default off. The Simplified switch turns them off together;
turning Simplified off enables them together. Each option remains
independently adjustable. The engine reads the individual flags, not the
`simplified` UI marker.

| Option | Rule |
| --- | --- |
| `niuPairRestriction` | A discard win requires a decomposition with two real matching tiles as its pair. A pair completed by a joker can still win by self-draw. |
| `deadWall` | Reserve the final 16 tiles, or eight stacks. Neither normal nor replacement draws consume the reserve. |
| `noDiscardingWildcards` | A held joker cannot be discarded unless it is the only concealed tile left. |
| `noWildcardClaims` | A held joker cannot fund a claimed chi/peng/gang or an exposed peng upgrade. Concealed melds and the winning declaration remain eligible. Claiming a discarded joker is unaffected. |
| `discardPriority` | Discard an honor before a suited tile while any honor remains in hand. |
| `threeWildcardAutowin` | Holding three physical jokers gives an immediate win regardless of hand shape. |
| `scoringTiers` | Use Soft, Hard, and Double-Limit stakes, including canonical special shapes and dealer stake progression. |
| `caishenQian` | Settle a physical-joker bounty between seats at the end of the hand. Requires scoring tiers. |
| `maidiDingdi` | Allow the dealer's opening stake raise and other seats' counter-raises. Requires scoring tiers. |
| `sanBei` | Make a seat responsible for the table's loss after repeatedly feeding the winning dealer. Requires scoring tiers. |

## Shapes and stakes

Soft hands score 1×, Hard hands 2×, and Double-Limit hands 4×. Hard means
the completion does not need a physical joker. White Dragon proxies do not
count as physical jokers when distinguishing Hard from Soft. Self-draw and
robbing an added gang score at least Hard, even when a joker is needed.
Hard Eight Pairs scores Double-Limit; Soft Eight Pairs uses the ordinary
Soft/Hard distinction.

Canonical shapes include Eight Pairs, All Triplets, Single Wait All Melded,
and Heavenly/Earthly Hand. Eight Pairs is represented as seven pairs and
one triplet, accounting for all 17 tiles; eight clean pairs would account
for only 16. All Triplets requires five triplets/quads and a pair, no chi,
and no physical joker spent. Wenzhou's Earthly Hand also recognizes a
non-dealer's first-turn self-draw.

The dealer's base stake starts at 2 and increases by 2 per consecutive
retention, capped at 8. A win retains the dealer. With scoring tiers, an
exhaustive draw with an exposed gang advances the deal instead of retaining
it. Dealer streak and prevalent wind are carried between hands.

Self-draw payment comes from all three opponents; a discard win is paid
by the discarder, subject to San Bei.

## Side payments

Maidi raises the hand's effective base stake by one step, 2. After the
dealer raises, each non-dealer may choose Dingdi. If the dealer loses,
each countering seat collects that step from the dealer. A dealer win or
an exhaustive draw creates no Dingdi side payment.

Caishen Qian settles on wins and exhaustive draws. Each physical joker
held collects one effective base stake from each other seat, doubled
when the winning hand is Double-Limit. Count concealed and melded jokers,
including the winner's claimed winning tile when it is a joker.

San Bei tracks each discarder independently. Three consecutive peng/gang
claims fed to the same dealer trigger responsibility for the rest of the
hand. If that dealer wins, the responsible seat pays the combined losses
that the non-dealers would otherwise owe. Unclaimed discards or claims
that do not feed the dealer break the untriggered streak.

Implementation lives in `packages/rules-engine/src/wenzhou.ts` and
`game.ts`; the Wenzhou and game tests cover shape, claim, and settlement
cases.
