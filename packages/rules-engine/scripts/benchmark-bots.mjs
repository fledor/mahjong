import { performance } from 'node:perf_hooks';
import {
  CANONICAL_WENZHOU_RULES, SIMPLIFIED_WENZHOU_RULES, applyAction, autoAction, autoActingSeats, createGame, currentWaits,
  getLegalActions, settleScore, wenzhouSettlement,
} from '../dist/index.js';
import { baselineAction } from './baseline-bot.mjs';

const usage = 'Usage: node benchmark-bots.mjs <hongkong|wenzhou|mcr> [deals=64] [candidate=current] [opponent=baseline] [canonical|simplified]';
const [ruleset, dealsArg = '64', candidateName = 'current', opponentName = 'baseline', wenzhouPreset = 'canonical'] = process.argv.slice(2);
const deals = Number(dealsArg);
if (!['hongkong', 'wenzhou', 'mcr'].includes(ruleset) || !Number.isInteger(deals) || deals < 1 || deals > 5000) throw new Error(usage);

// "current", "current:level=medium" or "current:payoffGrowth=2,planShare=0.6": the keys override the level's Hong Kong or Wenzhou style.
function parsePolicy(spec) {
  const [name, params = ''] = spec.split(':');
  if (name === 'baseline') return baselineAction;
  if (name !== 'current') throw new Error(`Unknown policy ${name}. Known: baseline, current`);
  const entries = params.split(',').filter(Boolean).map(pair => pair.split('='));
  const level = entries.find(([key]) => key === 'level')?.[1];
  const style = Object.fromEntries(entries.filter(([key]) => key !== 'level').map(([key, value]) => [key, Number(value)]));
  return (state, seat, rng) => autoAction(state, seat, { level, rng, hongKongStyle: style, wenzhouStyle: style });
}
const policies = { [candidateName]: parsePolicy(candidateName), [opponentName]: parsePolicy(opponentName) };

const MIN_FAN = 3;
const config = (seed) => ({
  ruleset, seed,
  ...(ruleset === 'hongkong' ? { minFan: MIN_FAN } : {}),
  ...(ruleset === 'wenzhou' ? { wenzhouRules: wenzhouPreset === 'simplified' ? SIMPLIFIED_WENZHOU_RULES : CANONICAL_WENZHOU_RULES } : {}),
});

function rngFor(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

const meetsMinimum = (fan) => fan === 'limit' || (typeof fan === 'number' && fan >= MIN_FAN);
const waitQualifies = (wait) => ruleset === 'mcr' ? wait.mcr?.discardEligible : meetsMinimum(wait.fan);

function newStats() {
  return { seatGames: 0, wins: 0, selfDraws: 0, points: 0, fanTotal: 0, drawReady: 0, drawReadyBelowMinimum: 0, decisions: 0, decisionMs: 0, maxDecisionMs: 0 };
}

function playHand(seed, swapped) {
  // Duplicate play: each deal is played twice with the groups' seats exchanged, so deal luck and seat
  // position cancel between candidate and opponent.
  const groupOf = (seat) => ((seat % 2 === 0) !== swapped ? 'candidate' : 'opponent');
  const rng = rngFor(seed * 2 + (swapped ? 1 : 0));
  const stats = { candidate: newStats(), opponent: newStats() };
  let game = createGame(config(seed));
  for (let turn = 0; turn < 2000 && game.phase !== 'won' && game.phase !== 'draw-game'; turn++) {
    const seat = autoActingSeats(game, () => true)[0];
    if (seat === undefined) throw new Error('Game stalled');
    const group = groupOf(seat);
    const policy = policies[group === 'candidate' ? candidateName : opponentName];
    const started = performance.now();
    const action = policy(game, seat, rng);
    const elapsed = performance.now() - started;
    const entry = stats[group];
    entry.decisions++; entry.decisionMs += elapsed; entry.maxDecisionMs = Math.max(entry.maxDecisionMs, elapsed);
    if (!getLegalActions(game, seat).some(legal => JSON.stringify(legal) === JSON.stringify(action))) {
      throw new Error(`Illegal action from ${group} at seed ${seed}: ${JSON.stringify(action)}`);
    }
    game = applyAction(game, seat, action);
  }
  if (game.phase !== 'won' && game.phase !== 'draw-game') throw new Error(`Turn limit reached at seed ${seed}`);
  for (const seat of [0, 1, 2, 3]) stats[groupOf(seat)].seatGames++;

  const settlement = ruleset === 'wenzhou' ? wenzhouSettlement(game) : settleScore(game);
  if (settlement) for (const seat of [0, 1, 2, 3]) stats[groupOf(seat)].points += settlement.deltas[seat];
  if (game.phase === 'won') {
    const entry = stats[groupOf(game.win.seat)];
    entry.wins++;
    if (game.win.type === 'zimo') entry.selfDraws++;
    entry.fanTotal += settlement?.fan === 'limit' ? 13 : (settlement?.fan ?? settlement?.tier?.multiplier ?? settlement?.base ?? 0);
  } else {
    for (const seat of [0, 1, 2, 3]) {
      const waits = currentWaits(game, seat);
      if (waits.length === 0) continue;
      stats[groupOf(seat)].drawReady++;
      if (ruleset !== 'wenzhou' && !waits.some(waitQualifies)) stats[groupOf(seat)].drawReadyBelowMinimum++;
    }
  }
  return { stats, draw: game.phase === 'draw-game' };
}

const total = { candidate: newStats(), opponent: newStats() };
let draws = 0, hands = 0;
for (let seed = 1; seed <= deals; seed++) {
  for (const swapped of [false, true]) {
    const result = playHand(seed, swapped);
    hands++; if (result.draw) draws++;
    for (const group of ['candidate', 'opponent']) for (const key of Object.keys(total[group])) {
      total[group][key] = key === 'maxDecisionMs' ? Math.max(total[group][key], result.stats[group][key]) : total[group][key] + result.stats[group][key];
    }
  }
}

const pct = (n, d) => d ? `${(100 * n / d).toFixed(1)}%` : '-';
// Normal-approximation 95% interval; seats within a hand are not independent, so treat it as a floor.
const pctCi = (n, d) => d ? `${pct(n, d)} +-${(196 * Math.sqrt(n / d * (1 - n / d) / d)).toFixed(1)}` : '-';
const fixed = (n, d, places = 2) => d ? (n / d).toFixed(places) : '-';
const rows = [
  ['', `${candidateName} (candidate)`, `${opponentName} (opponent)`],
  ['win rate per seat', pctCi(total.candidate.wins, total.candidate.seatGames), pctCi(total.opponent.wins, total.opponent.seatGames)],
  ['wins', total.candidate.wins, total.opponent.wins],
  ['self-draw share of wins', pct(total.candidate.selfDraws, total.candidate.wins), pct(total.opponent.selfDraws, total.opponent.wins)],
  ['average points per hand', fixed(total.candidate.points, total.candidate.seatGames), fixed(total.opponent.points, total.opponent.seatGames)],
  ['average fan / tier multiplier / points per win', fixed(total.candidate.fanTotal, total.candidate.wins), fixed(total.opponent.fanTotal, total.opponent.wins)],
  ['ready seats at a draw', total.candidate.drawReady, total.opponent.drawReady],
  ['ready seats below the minimum', ruleset === 'wenzhou' ? 'n/a' : total.candidate.drawReadyBelowMinimum, ruleset === 'wenzhou' ? 'n/a' : total.opponent.drawReadyBelowMinimum],
  ['average decision ms', fixed(total.candidate.decisionMs, total.candidate.decisions, 3), fixed(total.opponent.decisionMs, total.opponent.decisions, 3)],
  ['slowest decision ms', total.candidate.maxDecisionMs.toFixed(1), total.opponent.maxDecisionMs.toFixed(1)],
];
console.log(`${ruleset}: ${deals} deals, ${hands} hands (each deal played twice with seats swapped), ${pct(draws, hands)} drawn`);
const width = rows.reduce((w, r) => Math.max(w, String(r[0]).length), 0);
for (const row of rows) console.log(`${String(row[0]).padEnd(width)}  ${String(row[1]).padStart(22)}  ${String(row[2]).padStart(22)}`);
