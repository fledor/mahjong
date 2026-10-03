import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

/* Labels discards by simulation. Positions come from hard-bot self-play. For each position the
 * leading candidate discards are replayed many times against three hard bots, with the tiles the
 * seat cannot see redealt at random each time, so the value is an average over what the seat does
 * not know. Rollout r uses the same redeal for every candidate. A replay is scored by the game's
 * own settlement, so Wenzhou without scoring tiers values a win at one point.
 *
 *   node label-discards.mjs <hongkong|wenzhou|mcr> <fromSeed> <toSeed> [rollouts=40] [candidates=6] > labels.jsonl
 *
 * Wenzhou alternates the simplified and canonical rules by seed. Positions where another seat holds
 * a concealed gang are skipped outside Hong Kong, where the table cannot see all of its tiles.
 * ENGINE_DIST points at the built engine and defaults to ../dist. Output is one JSON line per
 * position: { ruleset, seed, me, state, values: { tile: mean points } }, with typed arrays as
 * plain arrays. */
const dist = resolve(process.env.ENGINE_DIST ?? new URL('../dist', import.meta.url).pathname);
const engine = await import(pathToFileURL(`${dist}/index.js`).href);
const { rankMcrDiscards } = await import(pathToFileURL(`${dist}/mcr-bot.js`).href);
const {
  createGame, applyAction, autoAction, autoActingSeats, getLegalActions, nextHandConfig, rankHongKongDiscards, rankWenzhouDiscards,
  HONGKONG_LEVEL_STYLES, WENZHOU_LEVEL_STYLES, SIMPLIFIED_WENZHOU_RULES, CANONICAL_WENZHOU_RULES, WENZHOU_DEAD_WALL_SIZE,
} = engine;

const [ruleset, from, to, rollouts = 40, candidates = 6] = [process.argv[2], ...process.argv.slice(3).map(Number)];
const FLOWER_START = 34;

const RULESETS = {
  hongkong: {
    config: () => ({ ruleset: 'hongkong', minFan: 3 }),
    rank: (state, me, tiles) => rankHongKongDiscards(state, me, tiles, HONGKONG_LEVEL_STYLES.hard),
    cap: 256,
    turns: [3, 12],
  },
  wenzhou: {
    config: (seed) => ({ ruleset: 'wenzhou', wenzhouRules: seed % 2 ? SIMPLIFIED_WENZHOU_RULES : CANONICAL_WENZHOU_RULES }),
    rank: (state, me, tiles) => rankWenzhouDiscards(state, me, tiles, WENZHOU_LEVEL_STYLES.hard),
    cap: 200,
    turns: [2, 9],
  },
  mcr: {
    config: () => ({ ruleset: 'mcr' }),
    rank: (state, me, tiles) => rankMcrDiscards(state, me, tiles),
    cap: 300,
    turns: [3, 11],
  },
};
const adapter = RULESETS[ruleset];
if (!adapter) throw new Error('Usage: label-discards.mjs <hongkong|wenzhou|mcr> <fromSeed> <toSeed> [rollouts] [candidates]');

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
}

/* Redeal everything `me` cannot see: the other hands, the live wall and any unseen reserved tail.
 * Returns false when the counts do not add up. */
function redeal(game, me, rng) {
  const usesFlowers = game.ruleset === 'mcr' || (game.ruleset === 'hongkong' && game.hongKong.useFlowers);
  const copies = new Array(usesFlowers ? 42 : 34).fill(0).map((_, tile) => (tile < FLOWER_START ? 4 : 1));
  for (let tile = 0; tile < FLOWER_START; tile++) copies[tile] -= game.players[me].concealed[tile];
  for (const [seat, player] of game.players.entries()) {
    for (const tile of player.discards) copies[tile]--;
    for (const tile of player.flowers) copies[tile]--;
    for (const meld of player.melds) {
      if (!meld.exposed && seat !== me && game.ruleset !== 'hongkong') return false;
      for (const tile of meld.tiles) copies[tile]--;
    }
  }
  const wenzhou = game.ruleset === 'wenzhou';
  const reserved = wenzhou ? (game.wenzhou.rules.deadWall ? WENZHOU_DEAD_WALL_SIZE : 1) : 0;
  if (wenzhou) copies[game.wenzhou.jokerTile]--;
  const opponents = [0, 1, 2, 3].filter(seat => seat !== me);
  const handSizes = opponents.map(seat => game.players[seat].concealed.reduce((sum, n) => sum + n, 0));
  const slots = [];
  for (let i = game.wallIndex; i < game.wall.length - reserved - game.replacementDraws; i++) slots.push(i);
  for (let i = game.wall.length - reserved; i < game.wall.length - 1; i++) slots.push(i);
  const pool = [];
  for (let tile = 0; tile < copies.length; tile++) {
    if (copies[tile] < 0) return false;
    for (let n = 0; n < copies[tile]; n++) pool.push(tile);
  }
  if (pool.length !== handSizes.reduce((a, b) => a + b, 0) + slots.length) return false;
  const regular = pool.filter(tile => tile < FLOWER_START);
  const flowers = pool.filter(tile => tile >= FLOWER_START);
  shuffle(regular, rng);
  let at = 0;
  opponents.forEach((seat, i) => {
    const counts = new Uint8Array(34);
    for (let n = 0; n < handSizes[i]; n++) counts[regular[at++]]++;
    game.players[seat].concealed = counts;
  });
  const rest = [...regular.slice(at), ...flowers];
  shuffle(rest, rng);
  slots.forEach((slot, i) => { game.wall[slot] = rest[i]; });
  return true;
}

function rollout(position, me, tile, seed) {
  let game = structuredClone(position);
  if (!redeal(game, me, mulberry(seed))) return null;
  const before = game.scores[me];
  game = applyAction(game, me, { type: 'discard', tile });
  for (let turn = 0; turn < 600 && game.phase !== 'won' && game.phase !== 'draw-game'; turn++) {
    const seat = autoActingSeats(game, () => true)[0];
    game = applyAction(game, seat, autoAction(game, seat, { level: 'hard' }));
  }
  const points = nextHandConfig(game).scores[me] - before;
  return Math.max(-adapter.cap, Math.min(adapter.cap, points));
}

for (let seed = from; seed <= to; seed++) {
  let game = createGame({ ...adapter.config(seed), seed });
  const rng = mulberry(seed * 31 + 7);
  const target = adapter.turns[0] + Math.floor(rng() * (adapter.turns[1] - adapter.turns[0] + 1));
  let found = null;
  for (let turn = 0; turn < 1000 && game.phase !== 'won' && game.phase !== 'draw-game'; turn++) {
    const seat = autoActingSeats(game, () => true)[0];
    if (game.phase === 'discard' && game.players[seat].discards.length >= target) { found = { state: structuredClone(game), me: seat }; break; }
    game = applyAction(game, seat, autoAction(game, seat, { level: 'hard' }));
  }
  if (!found) continue;
  const { state, me } = found;
  const hand = state.players[me].concealed;
  const tiles = getLegalActions(state, me).filter(action => action.type === 'discard').map(action => action.tile);
  const top = adapter.rank(state, me, tiles).sort((a, b) => b.value - a.value).slice(0, candidates).map(entry => entry.tile);
  const values = {};
  let usable = true;
  for (const tile of top) {
    let total = 0;
    for (let r = 0; r < rollouts; r++) {
      const points = rollout(state, me, tile, seed * 1000 + r + Number(process.env.LABEL_OFFSET ?? 0));
      if (points === null) { usable = false; break; }
      total += points;
    }
    if (!usable) break;
    values[tile] = total / rollouts;
  }
  if (!usable) continue;
  const plain = { ...state, wall: state.wall, players: state.players.map(p => ({ ...p, concealed: Array.from(p.concealed) })) };
  console.log(JSON.stringify({ ruleset, seed, me, state: plain, values }));
}
