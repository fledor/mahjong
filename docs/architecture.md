# Architecture

## Game and match state

`packages/rules-engine` is pure TypeScript without React or transport
state. `getLegalActions` describes legal choices; `applyAction` applies a
chosen action. Network callers validate actions before applying them.

| Module | Responsibility |
| --- | --- |
| `state.ts` | Game state types, presets and seat helpers |
| `setup.ts` | Shuffling and dealing |
| `wall.ts` | Draws, replacements and flowers |
| `win.ts` | Win shapes, qualification and the win record |
| `claims.ts`, `gang.ts` | Claim priority and resolution, gangs |
| `actions.ts` | Acting seats, legal actions and dispatch |
| `hints.ts` | Waits and the best reachable fan, or MCR or classical points |
| `settlement.ts` | Payments and next-hand configuration |
| `hongkong-scoring.ts`, `wenzhou.ts`, `classical-scoring.ts`, `classical-settlement.ts`, `mcr-*.ts` | Ruleset scoring and rules |
| `bot.ts`, `bot-levels.ts`, `hongkong-bot.ts`, `wenzhou-bot.ts`, `classical-bot.ts`, `mcr-bot.ts`, `bot-support.ts`, `shanten.ts` | Bot policies, difficulty levels and hand distance |
| `bot-defense.ts`, `hongkong-expert-weights.ts` | Fitted deal-in risk and expert discard weights |
| `redact.ts` | Per-seat views for the server |

A `GameState` describes one hand. Fields shared by every ruleset sit at the
top level; Hong Kong settings live in `hongKong`, Wenzhou hand state in
`wenzhou`, the classical limit, dead-wall draws and East's win count in
`classical`, and the MCR rules version in `mcrRulesVersion`, keyed by
`ruleset`. `win` records the winner and win conditions once a hand is won.
`nextHandConfig` carries settlement, dealer succession, and round progress
into the next hand. Seat wind is relative to the current dealer; physical
seat identity stays fixed.

`packages/protocol` shares match defaults, match-completion checks, pacing,
wire types, and typed-array serialization. Match length is enforced after
a hand ends; zero rounds means endless play.

Bots value each discard by the hand plans it keeps open: the chance of
finishing a plan in the draws left, times what the finished hand pays. Hong
Kong plans cover flat, one-suit, all-chi and all-pengs hands and must reach the
table's minimum fan; Wenzhou plans cover joker use, joker-free Hard hands and
All Triplets, plus the Caishen Qian bounty. Classical bots weigh hand distance
against the hand's value, which a losing hand also collects. `shapedDistance` caches the
restricted hand-distance searches they share. Levels below hard lower the
same evaluators' ambition and add discard mistakes and missed claims; Hong
Kong expert re-ranks hard's leading discards with a fitted model. Bots read
only their own hand and public information, which `bot-privacy.test.ts`
checks by comparing each decision on the full state with the player's
redacted view.

Game rules, including claim priority, walls and gangs, are described in
[rules.md](rules.md). Drivers recheck current state before a delayed
automatic action.

## Solo and multiplayer

`useGame` owns local game state and bot timers. `useMultiplayerGame` receives
authoritative server state and exposes a similar interface to the board.
Both hooks run unconditionally; the online hook connects only on a room
creation, join, or reconnect request.

The server stores rooms in memory. An empty seat is bot-controlled at the match's bot level. A
disconnected seat retains its token and becomes bot-controlled until its
owner reconnects. An explicit leave vacates the seat. Joining during a
match can replace an unclaimed bot seat. Only the seat's current socket can
act or disconnect it; reconnect closes the replaced socket. Incoming
messages and configuration are validated before handling. Messages are
limited to 8 KiB and 100 per connection per 10 seconds; the server caps
rooms at 1,000. Heartbeats detect lost connections.

Seats are assigned at random on creation and on each join, so turn and
dealer order do not follow join order. `hostSeat` identifies the host for
both server authorization and the client. When the host leaves, or
disconnects before the game starts, hosting passes to the earliest connected
joiner and stays there after a reconnect. `joinOrder` lists occupied seats
in join order for the lobby display; a leave removes a seat from it, a
disconnect does not.

The host's lobby settings are sent to the server as they change, and each
lobby broadcast carries them so other players see the room's ruleset and
settings. A reconnecting host adopts the room's settings. After the match
ends, any player can return the room to its lobby: seats, tokens and
settings stay, and the host can start a rematch.

After a hand ends, the next hand starts once every connected player has
asked for it; bots and disconnected seats do not hold it up, and each
state broadcast reports who is ready. The redacted claim phase still shows
that a claim window is open; hiding it would need a window on every discard
and slow every hand, so it is accepted.

Bot and timeout turns run from timers outside the message handler. A
failing automatic turn is logged and replaced by another legal action, so
an engine error cannot stop the process and lose every room.

A minute sweep expires rooms after 30 minutes without a connected player
and cancels their timers. Reconnecting resets that grace period. Rooms
remain temporary and require no accounts.

Before broadcasting, the server redacts each recipient's view separately:
other players' concealed tiles and private claim options are unavailable.
Another player's concealed gang carries only its face-up tiles (none in
MCR), and completion hints count only those. Each recipient receives only their own decision deadline. Concealed counts
travel as JSON arrays and are revived as `Uint8Array` values.

Decision clocks reset each hand and are capped at twice the starting bank.
Elapsed decision time drains the bank; completing a timed bank decision
credits the increment, including on timeout.
Rescheduling for membership changes or another seat does not award an
increment, and existing human provisional-claim deadlines are preserved.
Each player's first discard of the hand is untimed. A timed-out human still
takes an available win but otherwise passes claims, skips stake raises,
replaces a flower and plays the bot's discard. Provisional claims use a fixed
response window, while bot and draw delays do not consume a human bank.
Scheduling precedes broadcasting so clients receive the new deadlines.

Solo games and room reconnect tokens use `sessionStorage`, scoped to the
tab. The player's last name uses `localStorage`. Restoring a page may resume
an otherwise empty room; returning to the online screen during the same
visit offers a fresh lobby when no other player is present. Lost connections show
status and retry up to five times with bounded exponential delays, followed
by a manual reconnect action. A replaced tab does not reclaim the seat.
An expired room returns the client to the lobby with an explanation.

## Completion hints and winning results

`currentWaits` and `waitsAfterDiscard` return completing tile identities and
remaining unseen copies. Hong Kong hints include fan; MCR and classical hints
include discard-win and self-draw points. Wenzhou hints use
its five-meld completion rules, joker substitution, and White Dragon proxy
without fan values. The desktop `READY` hover lists Wenzhou discard options
and their waits, or the current waits between turns. Hovering a legal
discard shows its waits beside the hand.

Remaining counts exclude the player's original concealed hand, all public
melds and discards, and Wenzhou's revealed joker indicator. A hypothetical
discard remains visible. Opponents' concealed tiles are not inspected, so
these counts are upper bounds rather than exact live-wall counts.

Winning results separate fan from points, show the full/half spicy base
calculation, and list negative payer amounts and the winner's positive
total. Wenzhou scoring tiers show the tier and its reason, the stake, each
payment, and Caishen Qian and Dingdi; an exhaustive draw shows Caishen Qian.
`wenzhouSettlement` supplies these parts and the score totals alike.
Classical results list the winner's points and multipliers, every player's
hand total and net result, and the payments between players; a losing hand
opens to show its tiles and scoring. `classicalSettlement` supplies both the
card and the score totals. Hovering a fan row highlights its contributing tiles and dims the
others. The tooltip
portals above the interface without resizing the window and avoids the
winning hand and hovered row. `winningPattern.ts` selects physical tile
copies, including when a pair and a chi share a tile identity.

## Web modules

| Module | Responsibility |
| --- | --- |
| `App.tsx` | Mode and ruleset selection, game hooks, start transition and overlays |
| `SetupScreen.tsx`, `OnlineLobby.tsx`, `MatchSettings.tsx` | Mode picker, lobby and match settings |
| `TableBoard.tsx` | Desktop and portrait board |
| `MobileLandscapeBoard.tsx` | Fixed-design mobile landscape board |
| `boardView.ts` | Turn state, legal actions and status shared by both boards |
| `gameChrome.ts` | Shared board props, and the context for display preferences and screen actions |
| `ActionOverlay.tsx`, `BoardPieces.tsx`, `DiscardZone.tsx`, `OpponentPanel.tsx` | Board components |
| `useDiscardFlash.ts` | Discard animation and sound |
| `WinBanner.tsx`, `ClassicalScoreCard.tsx` | Hand and match results |
| `RuleReference.tsx`, `referenceTopics.ts`, `referenceData.ts`, `classicalReferenceData.ts` | Rule reference panels and their data |
| `tutorial.ts`, `tutorials/*.ts`, `TutorialCoach.tsx` | Scripted tutorial hands, one per ruleset |
| `useBoardScale.ts`, `useViewport.ts` | Board measurement, responsive queries and fullscreen |
| `PatternTooltip.tsx`, `keepTooltipsOnScreen.ts` | Pattern examples, hand hints and tooltip placement |

Below-placed tooltips (settings rows, the ruleset picker) portal to
`document.body` at fixed coordinates so they can escape short containers.
A first invisible render measures the anchored position and flips the
tooltip above when needed, then the portaled render takes over. The `left`
placement stays anchored in place. `keepTooltipsOnScreen` then checks every
open tooltip each frame: it moves it back inside the viewport and off the hand,
the claim box, the winning hand and the desktop side panels, taking the
smallest move that clears them. Areas under an overlay do not count.

## Layout constraints

Reserve the maximum hand, concealed rack, and exposed meld space before
those tiles appear. Drawing, discarding, or claiming must not resize the
surrounding board. Portrait reserves three full-width hand rows, then fits
the board into the remaining height. Portrait drops the opponents' racks: their
melds start at the felt corners, with gangs stacked and flowers collapsed into
one tile and a count. Seat labels are fixed outside the scaled board and placed
from the felt's measured corners by `layoutPortraitSeats`, clear of the header
and the hand box. Landscape uses a single hand row and
places opponents beside the felt.

Board scaling uses untransformed dimensions. On mobile portrait the hand
receives its own nested scale within its width and height budget. Mobile
landscape renders a fixed-design card scaled to fit the viewport.
Measurements must run when the board subtree mounts,
including after the menu's despawn phase. Content changes and viewport
changes both require measurement.

The setup flow renders as one column on desktop and portrait, where
`.setup-shell-stack` is `display: contents`. Mobile landscape turns the same
markup into two columns through the `(max-height: 500px) and (pointer:
coarse)` query, without layout branching in JS; the online name field moves
below the brand box there. Past the mode picker, the ruleset and status bar
reuses the picker's grid tracks so both bars have the same width at every
viewport size. Menus must not scroll to reach their own content; use a popup
or move content instead.

Keep CSS declaration order and responsive specificity intact when moving
styles. Several JS reservations correspond to CSS padding, gaps, and
borders. Update both sides when changing those dimensions.

A discard flash must end at the real tile's position, rotation, and size.
Hide the destination before paint, and stop the flash if a claim removes
that tile from the discard pile.

Fullscreen and orientation requests remain tied to explicit clicks.
Freeze shared safe-area insets at mount to prevent fixed controls from
moving when browser chrome changes; portrait fullscreen adds separate
clearance. The landscape mobile query uses device height so fullscreen
cannot switch the phone into the desktop layout.

## Offline assets

The service worker precaches tile art, sounds, fonts, icons, and the app shell
at `/mahjong/`. The vanity host redirects `/` and `/index.html` away from
the game, so neither path belongs in the precache list.
The Vite plugin adds content-hashed JS/CSS filenames and a build-specific cache
version to the worker. Navigation serves the cached shell immediately, without
waiting for network failure. Each new worker installs its shell and bundles
together before activation. Browser tests reopen a persisted profile after
closing the browser and stopping the server.
An offline load requires a prior completed online installation. Online
multiplayer still requires its server connection. The installed app requests
fullscreen display, with browser-dependent fallback to standalone mode.
On the first tap in an installed app, the client requests immersive fullscreen
with hidden navigation UI. Browser tabs keep fullscreen manual. An explicit
exit is respected for the rest of the session.

Keep the tile and font lists in `public/sw.js` aligned with the vendored
files when adding assets. Preserve their license notices.
