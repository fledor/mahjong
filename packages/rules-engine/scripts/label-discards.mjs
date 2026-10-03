import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const dist = resolve(process.env.ENGINE_DIST ?? new URL('../dist', import.meta.url).pathname);
const engine = await import(pathToFileURL(`${dist}/index.js`).href);
const { createGame, applyAction, autoAction, autoActingSeats, settleScore, rankHongKongDiscards, HONGKONG_LEVEL_STYLES } = engine;

const [from, to, rollouts = 40, candidates = 6] = process.argv.slice(2).map(Number);
const POINT_CAP = 256;
const FLOWER_START = 34;

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
}

function redeal(game, me, rng) {
  const copies = new Array(game.hongKong.useFlowers ? 42 : 34).fill(0).map((_, tile) => (tile < FLOWER_START ? 4 : 1));
  for (let tile = 0; tile < FLOWER_START; tile++) copies[tile] -= game.players[me].concealed[tile];
  for (const player of game.players) {
    for (const tile of player.discards) copies[tile]--;
    for (const tile of player.flowers) copies[tile]--;
    for (const meld of player.melds) for (const tile of meld.tiles) copies[tile]--;
  }
  const opponents = [0, 1, 2, 3].filter(seat => seat !== me);
  const handSizes = opponents.map(seat => game.players[seat].concealed.reduce((sum, n) => sum + n, 0));
  const segmentEnd = game.wall.length - game.replacementDraws;
  const wallSize = segmentEnd - game.wallIndex;
  const pool = [];
  for (let tile = 0; tile < copies.length; tile++) {
    if (copies[tile] < 0) return false;
    for (let n = 0; n < copies[tile]; n++) pool.push(tile);
  }
  if (pool.length !== handSizes.reduce((a, b) => a + b, 0) + wallSize) return false;
  const regular = pool.filter(tile => tile < FLOWER_START);
  const flowers = pool.filter(tile => tile >= FLOWER_START);
  shuffle(regular, rng);
  let at = 0;
  opponents.forEach((seat, i) => {
    const counts = new Uint8Array(34);
    for (let n = 0; n < handSizes[i]; n++) counts[regular[at++]]++;
    game.players[seat].concealed = counts;
  });
  const wall = [...regular.slice(at), ...flowers];
  shuffle(wall, rng);
  for (let i = 0; i < wallSize; i++) game.wall[game.wallIndex + i] = wall[i];
  return true;
}

function rollout(position, me, tile, seed) {
  let game = structuredClone(position);
  if (!redeal(game, me, mulberry(seed))) return null;
  game = applyAction(game, me, { type: 'discard', tile });
  for (let turn = 0; turn < 600 && game.phase !== 'won' && game.phase !== 'draw-game'; turn++) {
    const seat = autoActingSeats(game, () => true)[0];
    game = applyAction(game, seat, autoAction(game, seat, { level: 'hard' }));
  }
  const points = settleScore(game)?.deltas[me] ?? 0;
  return Math.max(-POINT_CAP, Math.min(POINT_CAP, points));
}

for (let seed = from; seed <= to; seed++) {
  let game = createGame({ ruleset: 'hongkong', seed, minFan: 3 });
  const rng = mulberry(seed * 31 + 7);
  const target = 3 + Math.floor(rng() * 12);
  let found = null;
  for (let turn = 0; turn < 1000 && game.phase !== 'won' && game.phase !== 'draw-game'; turn++) {
    const seat = autoActingSeats(game, () => true)[0];
    if (game.phase === 'discard' && game.players[seat].discards.length >= target) { found = { state: structuredClone(game), me: seat }; break; }
    game = applyAction(game, seat, autoAction(game, seat, { level: 'hard' }));
  }
  if (!found) continue;
  const { state, me } = found;
  const hand = state.players[me].concealed;
  const tiles = [...Array(34).keys()].filter(tile => hand[tile] > 0);
  const top = rankHongKongDiscards(state, me, tiles, HONGKONG_LEVEL_STYLES.hard).sort((a, b) => b.value - a.value).slice(0, candidates).map(entry => entry.tile);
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
  console.log(JSON.stringify({ seed, me, state: plain, values }));
}
