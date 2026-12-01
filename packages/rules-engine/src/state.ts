import type { MCR_RULES_VERSION } from "./mcr-patterns.js";
import { TILE_TYPE_COUNT, Wind, type TileId, type WindName } from "./tiles.js";

export type Seat = 0 | 1 | 2 | 3;

export const SEATS: readonly Seat[] = [0, 1, 2, 3];

export function nextSeat(seat: Seat): Seat {
  return ((seat + 1) % 4) as Seat;
}

/* The dealer is East; seat winds follow turn order and move with the deal. */
export function seatWindOf(seat: Seat, dealer: Seat): WindName {
  return Wind[(seat - dealer + 4) % 4]!;
}

export type MeldKind = "chi" | "peng" | "gang";

export interface MeldedSet {
  kind: MeldKind;
  /* A concealed gang shows its first two tiles face up between two face-down ones. Redaction
   * leaves only those two in another player's Wenzhou gang. */
  tiles: TileId[];
  /* False only for a concealed gang. */
  exposed: boolean;
  claimedFrom?: Seat;
  claimedTile?: TileId;
  /* A concealed gang shown entirely face down, as MCR does; its tiles are placeholders when
   * redacted. */
  hidden?: boolean;
}

/* The tiles of another player's concealed gang that the table can identify. Two lie face up,
 * which fixes all four except in Wenzhou, where they may be jokers; MCR keeps the gang face down. */
export function knownConcealedGangTiles(ruleset: Ruleset, meld: MeldedSet): TileId[] {
  if (ruleset === "mcr") return [];
  return ruleset === "wenzhou" ? meld.tiles.slice(0, 2) : meld.tiles;
}

export interface PlayerState {
  /* Count per tile identity. */
  concealed: Uint8Array;
  melds: MeldedSet[];
  discards: TileId[];
  flowers: TileId[];
}

/* "maidi" is Wenzhou's pre-draw stake decision: the dealer's Maidi, then each non-dealer's Dingdi.
 * "flower" is MCR's choice to replace or discard a drawn flower. */
export type Phase = "maidi" | "flower" | "draw" | "discard" | "claim" | "won" | "draw-game";

export type Ruleset = "hongkong" | "wenzhou" | "mcr" | "classical";

/* Canonical Wenzhou options. The engine reads each flag; `simplified` only records the preset the
 * settings screen shows. See docs/rules.md. */
export interface WenzhouRules {
  simplified: boolean;
  /* A discard win needs a decomposition whose pair is two real tiles. */
  niuPairRestriction: boolean;
  /* Reserve the last 16 tiles. */
  deadWall: boolean;
  /* A held joker may be discarded only when it is the only kind of tile left. */
  noDiscardingWildcards: boolean;
  /* A held joker cannot fund a claimed meld or an added gang. */
  noWildcardClaims: boolean;
  /* House rule outside both presets: a held joker may promote an exposed peng. */
  allowWildcardGangUpgrade: boolean;
  /* Honors must be discarded before suited tiles. */
  discardPriority: boolean;
  /* Three held jokers win immediately. */
  threeWildcardAutowin: boolean;
  /* Soft, Hard and Double-Limit stakes on a dealer progression; required by the side payments. */
  scoringTiers: boolean;
  caishenQian: boolean;
  maidiDingdi: boolean;
  sanBei: boolean;
}

export const SIMPLIFIED_WENZHOU_RULES: WenzhouRules = {
  simplified: true,
  niuPairRestriction: false,
  deadWall: false,
  noDiscardingWildcards: false,
  noWildcardClaims: false,
  allowWildcardGangUpgrade: false,
  discardPriority: false,
  threeWildcardAutowin: false,
  scoringTiers: false,
  caishenQian: false,
  maidiDingdi: false,
  sanBei: false,
};

export const CANONICAL_WENZHOU_RULES: WenzhouRules = {
  simplified: false,
  niuPairRestriction: true,
  deadWall: true,
  noDiscardingWildcards: true,
  noWildcardClaims: true,
  allowWildcardGangUpgrade: false,
  discardPriority: true,
  threeWildcardAutowin: true,
  scoringTiers: true,
  caishenQian: true,
  maidiDingdi: true,
  sanBei: true,
};

export const WENZHOU_DEAD_WALL_SIZE = 16;

export const CLASSICAL_LIMITS = [300, 500, 1000] as const;
export type ClassicalLimit = (typeof CLASSICAL_LIMITS)[number];
export const DEFAULT_CLASSICAL_LIMIT: ClassicalLimit = 500;
/* The scoring policy of docs/rules.md "Classical"; a saved game with another version is rejected. */
export const CLASSICAL_RULES_VERSION = "dmjl-2005";
/* Seven stacks and two loose tiles, used only for gang replacements. */
export const CLASSICAL_DEAD_WALL_SIZE = 16;

export function isClassicalLimit(value: unknown): value is ClassicalLimit {
  return (CLASSICAL_LIMITS as readonly unknown[]).includes(value);
}

export type ClaimType = "hu" | "peng" | "chi" | "gang";

export interface Claim {
  seat: Seat;
  type: ClaimType;
}

export interface HongKongSettings {
  /* 0 means no minimum. */
  minFan: number;
  useFlowers: boolean;
  noFlowersBonus: boolean;
  /* 半辣: see `fanToPoints`. */
  halfSpicy: boolean;
  /* 連莊: one fan per prior consecutive dealer retention. */
  consecutiveDealerBonus: boolean;
  /* Payments cap at 2 ** fanCap. */
  fanCap: number;
}

export interface WenzhouHand {
  /* The wall's last tile, revealed before dealing and kept out of play. */
  jokerTile: TileId;
  rules: WenzhouRules;
  /* Null until the dealer decides on Maidi. */
  maidiActive: boolean | null;
  dingdiPending: Seat[];
  dingdiSeats: Seat[];
  /* See `addSanBeiPoints`. */
  sanBeiPoints: number[];
}

export interface ClassicalHand {
  rulesVersion: typeof CLASSICAL_RULES_VERSION;
  limit: ClassicalLimit;
  /* Gang replacements taken from the dead wall, the wall's last 16 tiles. */
  deadWallDraws: number;
  /* East's consecutive wins before this hand; a drawn hand neither counts nor resets them. */
  dealerWins: number;
}

export interface WinRecord {
  seat: Seat;
  type: "hu" | "zimo";
  /* Null for a flower win. */
  tile: TileId | null;
  /* The seat whose discard or added gang supplied the tile. */
  discarder: Seat | null;
  robbingGang: boolean;
  byGang: boolean;
  byDoubleGang: boolean;
  lastCatch: boolean;
  heavenly: boolean;
  earthly: boolean;
  flowerHand: boolean;
  eightImmortals: boolean;
}

interface TableState {
  wall: TileId[];
  /* Next head tile to draw. */
  wallIndex: number;
  /* Replacement tiles taken from the tail. */
  replacementDraws: number;
  /* Consecutive gangs by the current player. */
  gangStreak: number;
  /* Discards made this hand, including claimed ones. */
  discards: number;
  /* The last drawable tile has been taken. */
  wallExhausted: boolean;
  players: PlayerState[];
  dealer: Seat;
  prevalentWind: WindName;
  current: Seat;
  phase: Phase;
  /* The current turn began with a draw or replacement, allowing self-draw wins and gangs. */
  drewThisTurn: boolean;
  lastDiscard: { seat: Seat; tile: TileId } | null;
  lastDraw: TileId | null;
  drawProvenance: "normal" | "gang" | "flower" | null;
  /* A drawn MCR flower awaiting replacement or discard. */
  pendingFlower: TileId | null;
  /* Undecided claims ordered by tier and seat distance. The first entry in each tier can act. */
  openClaims: Claim[];
  /* Best submitted claim, held until higher-priority decisions finish. */
  provisionalClaim: Claim | null;
  provisionalMeld: TileId[] | null;
  /* The robbing window of a gang. `addedTile` has already left the hand; a concealed gang's other
   * three copies stay in the hand until the window closes. */
  pendingGang: { seat: Seat; tile: TileId; addedTile: TileId; concealed: boolean } | null;
  win: WinRecord | null;
  /* Hands played in the match, starting at 1. */
  handNumber: number;
  /* Distinct dealers so far in the current prevalent-wind round (1-4). */
  dealerTermsThisRound: number;
  roundsCompleted: number;
  /* Consecutive hands the current dealer has held the deal. */
  dealerStreak: number;
  scores: number[];
}

export type GameState = TableState & (
  | { ruleset: "hongkong"; hongKong: HongKongSettings }
  | { ruleset: "wenzhou"; wenzhou: WenzhouHand }
  | { ruleset: "mcr"; mcrRulesVersion: typeof MCR_RULES_VERSION }
  | { ruleset: "classical"; classical: ClassicalHand }
);

export type WenzhouGameState = Extract<GameState, { ruleset: "wenzhou" }>;

export type Action =
  | { type: "replace-flower" }
  | { type: "discard-flower" }
  | { type: "draw" }
  | { type: "discard"; tile: TileId }
  | { type: "zimo" }
  | { type: "flower-win" }
  | { type: "gang"; tile: TileId; added: boolean }
  | { type: "claim"; meld: TileId[] }
  | { type: "pass" }
  | { type: "maidi" }
  | { type: "skip-maidi" }
  | { type: "dingdi" }
  | { type: "skip-dingdi" };

export interface GameConfig {
  seed?: number;
  /* A fixed wall order used instead of shuffling. */
  wall?: TileId[];
  dealer?: Seat;
  prevalentWind?: WindName;
  handNumber?: number;
  dealerTermsThisRound?: number;
  roundsCompleted?: number;
  dealerStreak?: number;
  scores?: number[];
  ruleset?: Ruleset;
  /* Hong Kong settings; the other rulesets ignore them. */
  minFan?: number;
  useFlowers?: boolean;
  noFlowersBonus?: boolean;
  halfSpicy?: boolean;
  consecutiveDealerBonus?: boolean;
  fanCap?: number;
  /* Wenzhou options, defaulting to the simplified preset. */
  wenzhouRules?: WenzhouRules;
  classicalLimit?: ClassicalLimit;
  /* Classical: East's consecutive wins carried into this hand. */
  dealerWins?: number;
}

/* Concealed tiles plus every meld tile, gangs counting four. */
export function fullHandCounts(player: PlayerState): Uint8Array {
  const counts = Uint8Array.from(player.concealed);
  for (const meld of player.melds) {
    for (const tile of meld.tiles) counts[tile]!++;
  }
  return counts;
}

export function clonePlayers(players: PlayerState[]): PlayerState[] {
  return players.map((p) => ({
    concealed: Uint8Array.from(p.concealed),
    melds: p.melds.map((m) => ({ ...m, tiles: [...m.tiles] })),
    discards: [...p.discards],
    flowers: [...p.flowers],
  }));
}

export function emptyPlayers(): PlayerState[] {
  return SEATS.map(() => ({
    concealed: new Uint8Array(TILE_TYPE_COUNT),
    melds: [],
    discards: [],
    flowers: [],
  }));
}

export function wenzhouRule(state: GameState, rule: keyof WenzhouRules): boolean {
  return state.ruleset === "wenzhou" && state.wenzhou.rules[rule];
}
