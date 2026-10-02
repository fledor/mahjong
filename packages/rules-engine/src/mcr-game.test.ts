import { describe, expect, it } from "vitest";
import { applyAction, createGame, getLegalActions, nextHandConfig, settleScore, type GameState, type Seat, type WinRecord } from "./index.js";
import { prospectiveMcrScore, scoreMcrWinner } from "./mcr-game.js";
import { parseHand, parseTile, type TileId } from "./tiles.js";
import { redactGameStateFor } from "./redact.js";

function ready(tiles: string, win = "bei"): GameState {
  const state = createGame({ ruleset: "mcr", seed: 5 });
  state.players.forEach(player => { player.concealed.fill(0); player.flowers = []; });
  state.players[0]!.concealed = parseHand(tiles);
  return { ...state, phase: "discard", drewThisTurn: true, lastDraw: parseTile(win), discards: 10 };
}
function winRecord(seat: Seat, tile: TileId, discarder: Seat): WinRecord {
  return { seat, type: "hu", tile, discarder, robbingGang: false, byGang: false, byDoubleGang: false, lastCatch: false, heavenly: false, earthly: false, flowerHand: false, eightImmortals: false };
}
const low = "2w 3w 4w 4t 5t 6t 7o 8o 9o 1t 2t 3t bei bei";
const high = "1w 2w 3w 4w 5w 6w 7w 8w 9w 2t 3t 4t bei bei";

describe("MCR gameplay", () => {
  it("enforces eight non-flower points regardless of flowers", () => {
    const state = ready(low);
    state.players[0]!.flowers = [34, 35, 36, 37, 38, 39, 40, 41];
    expect(getLegalActions(state, 0).some(action => action.type === "zimo")).toBe(false);
    expect(getLegalActions(state, 0).some(action => action.type === "flower-win")).toBe(false);
  });
  it("uses the same score for eligibility and the finished hand", () => {
    const state = ready(high);
    const prospective = prospectiveMcrScore(state, 0, state.players[0]!, true, state.lastDraw);
    expect(getLegalActions(state, 0)).toContainEqual({ type: "zimo" });
    const won = applyAction(state, 0, { type: "zimo" });
    expect(scoreMcrWinner(won)).toEqual(prospective);
    expect(won).toMatchObject({ ruleset: "mcr", mcrRulesVersion: "wmo-2014" });
  });
  it("pays eight plus the hand value from each opponent on self-draw, without dealer doubling", () => {
    const won = applyAction(ready(high), 0, { type: "zimo" });
    const result = settleScore(won)!;
    const value = scoreMcrWinner(won)!.totalPoints;
    expect(result.deltas).toEqual([3 * (8 + value), -8 - value, -8 - value, -8 - value]);
    expect(result.payments.every(payment => !payment.dealerDoubled)).toBe(true);
    expect(result.deltas.reduce((sum, value) => sum + value, 0)).toBe(0);
    expect(nextHandConfig(won).scores).toEqual(result.deltas);
  });
  it("takes the hand value only from the discarder and eight from all opponents", () => {
    const state = ready(high);
    state.players[0]!.concealed[parseTile("bei")]!--;
    state.players[2]!.discards.push(parseTile("bei"));
    const won: GameState = { ...state, phase: "won", win: winRecord(0, parseTile("bei"), 2) };
    const result = settleScore(won)!;
    const value = scoreMcrWinner(won)!.totalPoints;
    expect(result.deltas).toEqual([24 + value, -8, -8 - value, -8]);
  });
  it("advances the dealer on both dealer wins and draws", () => {
    expect(nextHandConfig(applyAction(ready(high), 0, { type: "zimo" })).dealer).toBe(1);
    expect(nextHandConfig({ ...ready(high), phase: "draw-game" }).dealer).toBe(1);
  });
  it("offers replacement or discard for a flower without an eight-flower autowin", () => {
    const state = ready(low);
    state.players[0]!.concealed[parseTile("bei")]!--;
    state.players[0]!.flowers = [34, 35, 36, 37, 38, 39, 40];
    const drawn = applyAction({ ...state, phase: "draw", wall: [41, parseTile("bei")], wallIndex: 0, replacementDraws: 0 }, 0, { type: "draw" });
    expect(drawn.phase).toBe("flower");
    expect(getLegalActions(drawn, 0)).toEqual([{ type: "replace-flower" }, { type: "discard-flower" }]);
    const replaced = applyAction(drawn, 0, { type: "replace-flower" });
    expect(replaced.phase).toBe("discard");
    expect(replaced.players[0]!.flowers).toHaveLength(8);
    expect(replaced.drawProvenance).toBe("flower");
    const discarded = applyAction(drawn, 0, { type: "discard-flower" });
    expect(discarded.current).toBe(1);
    expect(discarded.players[0]!.discards).toEqual([41]);
    expect(discarded.players[0]!.flowers).toHaveLength(7);
  });
  it("allows discarding a flower when no replacement remains", () => {
    const state = ready(low);
    const drawn = applyAction({ ...state, phase: "draw", wall: [34], wallIndex: 0, replacementDraws: 0 }, 0, { type: "draw" });
    expect(getLegalActions(drawn, 0)).toEqual([{ type: "discard-flower" }]);
    const discarded = applyAction(drawn, 0, { type: "discard-flower" });
    expect(applyAction(discarded, 1, { type: "draw" }).phase).toBe("draw-game");
  });
  it("does not inherit gang-replacement scoring through a flower replacement", () => {
    const state = ready("1w 1w 1w 1w 2t 3t 4t 5o 6o 7o dong dong dong bei", "1w");
    const drawn = applyAction({ ...state, wall: [parseTile("bei"), 34], wallIndex: 0, replacementDraws: 0 }, 0, { type: "gang", tile: parseTile("1w"), added: false });
    expect(drawn.phase).toBe("flower");
    const replaced = applyAction(drawn, 0, { type: "replace-flower" });
    expect(replaced.drawProvenance).toBe("flower");
    expect(prospectiveMcrScore(replaced, 0, replaced.players[0]!, true, replaced.lastDraw)?.entries.map(entry => entry.id)).not.toContain("replacement-win");
  });
  it("forbids self gangs after a claim or without a replacement", () => {
    const state = ready("1w 1w 1w 1w 2t 3t 4t 5o 6o 7o dong dong dong bei", "1w");
    expect(getLegalActions(state, 0).some(action => action.type === "gang")).toBe(true);
    expect(getLegalActions({ ...state, drewThisTurn: false }, 0).some(action => action.type === "gang")).toBe(false);
    expect(getLegalActions({ ...state, wallIndex: state.wall.length }, 0).some(action => action.type === "gang")).toBe(false);
  });
  it("redacts concealed-gang identities and excludes them from public last-copy counts", () => {
    const state = ready(high);
    state.players[1]!.melds = [{ kind: "gang", tiles: Array(4).fill(parseTile("fa")), exposed: false }];
    const view = redactGameStateFor(state, 0);
    expect(view.players[1]!.melds[0]).toMatchObject({ kind: "gang", tiles: [0, 0, 0, 0], hidden: true });
    expect(state.players[1]!.melds[0]!.tiles).toEqual(Array(4).fill(parseTile("fa")));
  });
});

it("offers both peng and gang when holding three copies, preserving claim provenance", () => {
  const state = ready(high);
  state.players[1]!.concealed = parseHand("1w 1w 1w 2t 3t 5t 6o 6o 7o 8o 9o dong bei");
  const discarded = applyAction(state, 0, { type: "discard", tile: parseTile("1w") });
  const actions = getLegalActions(discarded, 1).filter(action => action.type === "claim");
  expect(actions.map(action => action.meld.length).sort()).toEqual([3, 4]);
  const claimed = applyAction(discarded, 1, actions.find(action => action.meld.length === 3)!);
  expect(claimed.players[1]!.melds[0]).toMatchObject({ kind: "peng", claimedFrom: 0, claimedTile: parseTile("1w") });
  const next = applyAction(claimed, 1, { type: "discard", tile: parseTile("bei") });
  expect(next.players[1]!.melds[0]).toMatchObject({ claimedFrom: 0, claimedTile: parseTile("1w") });
  const exhausted = applyAction({ ...state, wallIndex: state.wall.length }, 0, { type: "discard", tile: parseTile("1w") });
  expect(getLegalActions(exhausted, 1).filter(action => action.type === "claim").map(action => action.meld.length)).toEqual([3]);
});

it("counts public copies before the incoming discard, consistently with final scoring", () => {
  const state = ready(high);
  const win = parseTile("bei");
  state.players[0]!.melds = [{ kind: "peng", tiles: [win, win, win], exposed: true }];
  state.players[0]!.concealed = parseHand("2w 3w 4t 5t 6t 6o 7o 8o 5w 5w");
  const tile = parseTile("4w");
  state.players[2]!.discards = [tile, tile, tile];
  const prospective = prospectiveMcrScore(state, 0, state.players[0]!, false, tile)!;
  expect(prospective.entries.map(entry => entry.id)).toContain("last-tile");
  state.players[1]!.discards = [tile];
  const finished: GameState = { ...state, phase: "won", win: winRecord(0, tile, 1) };
  expect(scoreMcrWinner(finished)).toEqual(prospective);
});
