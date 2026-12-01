import { Fragment, useState } from "react";
import type { GameState, WenzhouHand } from "@mahjong/rules-engine";
import { McrReference } from "./McrReference";
import { InlinePatternDetail, PatternTooltip } from "./PatternTooltip";
import {
  CLASSICAL_EVERY_HAND_DOUBLES,
  CLASSICAL_GOING_OUT_ROWS,
  CLASSICAL_LIMIT_HANDS,
  CLASSICAL_PATTERN_INFO,
  CLASSICAL_SET_ROWS,
  CLASSICAL_WINNING_DOUBLES,
  type ClassicalRow,
} from "./classicalReferenceData";
import { CAISHEN_TILE, FAN_VALUES_SORTED, LIMIT_HANDS, PATTERN_INFO, WENZHOU_OPTIONS, WENZHOU_RULE_GROUPS, type PatternInfo } from "./referenceData";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";

/* Rows show their example on hover; a tap pins it, and mobile shows it inline. Inside a scrolling
 * list, tooltips open below the row in a portal so the list cannot clip them. */
function PatternRows({ names, fan, isMobile, limit, patterns = PATTERN_INFO, scrolling = false }: {
  names: readonly string[];
  fan?: Record<string, number | string>;
  isMobile: boolean;
  limit?: boolean;
  patterns?: Record<string, PatternInfo>;
  scrolling?: boolean;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const toggle = (name: string) => setPinned((p) => (p === name ? null : name));
  return (
    <ul className="rules-list" onWheel={scrolling ? () => setHovered(null) : undefined}>
      {names.map((name) => {
        const info = patterns[name];
        return (
          <Fragment key={name}>
            <li className="rules-row">
              <button
                type="button"
                className="rules-row-button"
                aria-expanded={pinned === name}
                onMouseEnter={() => setHovered(name)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => toggle(name)}
              >
                <span className={`rules-name${limit ? " rules-name--limit" : ""}`}>{name}</span>
                {fan && <span className="rules-fan">{fan[name]}</span>}
              </button>
              {!isMobile && (hovered === name || pinned === name) && info && <PatternTooltip {...info} placement={scrolling ? "below" : "left"} />}
            </li>
            {isMobile && pinned === name && info && <InlinePatternDetail {...info} />}
          </Fragment>
        );
      })}
    </ul>
  );
}

function FanValues({ noFlowersBonus, isMobile }: { noFlowersBonus: boolean; isMobile: boolean }) {
  const values = FAN_VALUES_SORTED.filter((entry) => entry.name !== "No Flowers" || noFlowersBonus);
  return (
    <>
      <PatternRows names={values.map((v) => v.name)} fan={Object.fromEntries(values.map((v) => [v.name, v.fan]))} isMobile={isMobile} />
      <div className="rules-divider" />
      <div className="rules-title">LIMIT HANDS</div>
      <PatternRows names={LIMIT_HANDS} isMobile={isMobile} limit />
    </>
  );
}

function ClassicalRows({ rows, isMobile }: { rows: ClassicalRow[]; isMobile: boolean }) {
  return (
    <PatternRows
      names={rows.map((r) => r.name)}
      fan={Object.fromEntries(rows.map((r) => [r.name, r.value]))}
      isMobile={isMobile}
      patterns={CLASSICAL_PATTERN_INFO}
      scrolling={!isMobile}
    />
  );
}

function ClassicalReference({ limit, isMobile }: { limit: number; isMobile: boolean }) {
  return (
    <div className={isMobile ? undefined : "classical-reference"}>
      <p className="classical-note">A hand scores its points times every multiplier, up to the limit. Every hand scores, not only the winner's.</p>
      <div className="rules-title">POINTS · EXPOSED / CONCEALED</div>
      <ClassicalRows rows={CLASSICAL_SET_ROWS} isMobile={isMobile} />
      <div className="rules-divider" />
      <div className="rules-title">POINTS FOR GOING OUT</div>
      <ClassicalRows rows={CLASSICAL_GOING_OUT_ROWS} isMobile={isMobile} />
      <div className="rules-divider" />
      <div className="rules-title">MULTIPLIERS · EVERY HAND</div>
      <ClassicalRows rows={CLASSICAL_EVERY_HAND_DOUBLES} isMobile={isMobile} />
      <div className="rules-divider" />
      <div className="rules-title">MULTIPLIERS · WINNER ONLY</div>
      <ClassicalRows rows={CLASSICAL_WINNING_DOUBLES} isMobile={isMobile} />
      <div className="rules-divider" />
      <div className="rules-title">LIMIT HANDS · {limit}</div>
      <PatternRows names={CLASSICAL_LIMIT_HANDS} isMobile={isMobile} limit patterns={CLASSICAL_PATTERN_INFO} scrolling={!isMobile} />
    </div>
  );
}

function JokerAndCaishen({ wenzhou }: { wenzhou: WenzhouHand }) {
  const { noDiscardingWildcards, noWildcardClaims } = wenzhou.rules;
  return (
    <ul className="rules-list rules-list--text">
      <li className="rules-row rules-row--wildcard">
        <Tile face={tileFace(wenzhou.jokerTile)} w={22} h={30} style={{ flex: "none" }} />
        <span className="rules-wildcard-text">
          <span className="rules-wildcard-name">Joker</span>: the revealed wildcard. It fills in for any tile in any
          meld or the pair. You can hold more than one.
          {noDiscardingWildcards
            ? " It can't be discarded — unless it's the only tile left in your hand."
            : " It can be discarded like any other tile."}
          {noWildcardClaims &&
            " A held joker can't fund a claimed peng/chi/gang or an upgrade from peng to gang — only your own concealed hand or the final win."}
        </span>
      </li>
      <li className="rules-row rules-row--wildcard">
        <Tile face={tileFace(CAISHEN_TILE)} w={22} h={30} style={{ flex: "none" }} />
        <span className="rules-wildcard-text">
          <span className="rules-wildcard-name">Caishen</span> (White Dragon): also wild, but only in place of the
          joker tile specifically, whatever that is this hand.
          {noDiscardingWildcards
            ? " Standing in for the joker, the same discard restriction applies to it."
            : " It can be discarded like any other tile."}
          {noWildcardClaims && " The same claim restriction applies to it as to the joker — no funding an exposed meld."}
        </span>
      </li>
    </ul>
  );
}

function TurnOrderAndScoring({ game }: { game: GameState }) {
  if (game.ruleset === "classical") {
    return (
      <ul className="rules-list rules-list--text">
        <li className="rules-row rules-row--text">East keeps the deal after an East win or a draw; any other win passes it. A round lasts until each seat has dealt.</li>
        <li className="rules-row rules-row--text">Every hand scores: its points times every multiplier (×2, ×4, ×8), capped at {game.classical.limit}. Limit hands score the limit.</li>
        <li className="rules-row rules-row--text">The winner collects its score from each player. The others then pay each other the differences between their scores. Every payment with East is doubled.</li>
        <li className="rules-row rules-row--text">The last 16 tiles are the dead wall, used only for gang replacements. A drawn hand pays nothing.</li>
      </ul>
    );
  }
  if (game.ruleset === "mcr") {
    return (
      <ul className="rules-list rules-list--text">
        <li className="rules-row rules-row--text">Dealer advances after every hand, including wins and draws. Four hands make one wind round.</li>
        <li className="rules-row rules-row--text">Eight points before flowers are required to win. Points add directly, with no cap or dealer multiplier.</li>
        <li className="rules-row rules-row--text">Every opponent pays eight points. On a discard win, the discarder also pays the hand value; on self-draw, all three also pay it.</li>
        <li className="rules-row rules-row--text">Drawn flowers may be replaced or discarded. A flower replacement does not earn a gang-replacement bonus.</li>
      </ul>
    );
  }
  return (
    <ul className="rules-list rules-list--text">
      <li className="rules-row rules-row--text">Dealer is East (dong); the other three seats follow in order.</li>
      <li className="rules-row rules-row--text">
        Dealer keeps the deal after their own win or a draw. Otherwise it passes to the next seat, not the winner.
      </li>
      <li className="rules-row rules-row--text">
        A round is four dealer terms, each seat dealing once. Holding the deal still counts as one term, so a round
        can run past four hands. Wind moves on after each round; a match is four rounds unless set otherwise.
      </li>
      {game.ruleset === "wenzhou" ? (
        <li className="rules-row rules-row--text">
          {game.wenzhou.rules.scoringTiers
            ? "Scoring tiers on: wins score Soft/Hard/Double-Limit multipliers on a rising dealer-progression stake — see Scoring Tiers below."
            : "No fan or points here — each win just adds one to that seat's tally."}
        </li>
      ) : (
        <>
          {game.hongKong.consecutiveDealerBonus && (
            <li className="rules-row rules-row--text">
              With the consecutive-dealer bonus on, each extra hand a dealer holds the deal adds +1 fan to the winner.
            </li>
          )}
          <li className="rules-row rules-row--text">
            {game.hongKong.halfSpicy
              ? `Fan converts to points as 2^fan through 4 fan, then doubles every two fan (half spicy), capped at ${2 ** game.hongKong.fanCap} points. Limit hands pay that maximum.`
              : `Fan converts to points as 2^fan, capped at ${2 ** game.hongKong.fanCap} (${game.hongKong.fanCap}+ fan or a limit hand).`}{" "}
            On a discard win the discarder pays double; on a self-draw each opponent pays the points once. The dealer pays
            and collects the same as everyone else.
          </li>
        </>
      )}
    </ul>
  );
}

type RuleGroup = (typeof WENZHOU_RULE_GROUPS)[number];

function RuleGroupRules({ group, wenzhou }: { group: RuleGroup; wenzhou: WenzhouHand }) {
  return (
    <ul className="rules-list rules-list--text">
      {group.options.filter((option) => wenzhou.rules[option]).map((option) => (
        <li className="rules-row rules-row--text" key={option}>
          <span className="rules-wildcard-name">{WENZHOU_OPTIONS[option].label}</span>: {WENZHOU_OPTIONS[option].description}
        </li>
      ))}
    </ul>
  );
}

/* The content of one reference topic from `referenceTopicList`. */
export function ReferenceTopicContent({ topic, game, isMobile }: { topic: string; game: GameState; isMobile: boolean }) {
  if (topic === "turnOrder") return <TurnOrderAndScoring game={game} />;
  if (game.ruleset === "wenzhou") {
    if (topic === "joker") return <JokerAndCaishen wenzhou={game.wenzhou} />;
    const group = WENZHOU_RULE_GROUPS.find((g) => g.groupKey === topic);
    return group ? <RuleGroupRules group={group} wenzhou={game.wenzhou} /> : null;
  }
  if (game.ruleset === "mcr") return <McrReference isMobile={isMobile} />;
  if (game.ruleset === "classical") return <ClassicalReference limit={game.classical.limit} isMobile={isMobile} />;
  return <FanValues noFlowersBonus={game.hongKong.noFlowersBonus} isMobile={isMobile} />;
}
