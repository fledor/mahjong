import { performance } from 'node:perf_hooks';
import { applyAction, autoAction, autoActingSeats, bestDiscard, createGame, currentlyOfferedClaims, tilesRemaining, getLegalActions, scoreMcrWinner } from '../dist/index.js';

const games = Number(process.argv[2] ?? 32);
if (!Number.isInteger(games) || games < 1 || games > 10000) throw new Error('Expected a game count from 1 to 10000');
const results = [];
for (const policy of ['structural', 'mcr']) {
  let wins = 0, draws = 0, winsBeforeLastTile = 0, winningWallTiles = 0, decisions = 0, decisionMs = 0, maximumMs = 0;
  const qualifyingScores = [];
  for (let seed = 1; seed <= games; seed++) {
    let game = createGame({ ruleset: 'mcr', seed });
    let rng = seed;
    const random = () => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return rng / 4294967296; };
    for (let turn = 0; turn < 1000 && game.phase !== 'won' && game.phase !== 'draw-game'; turn++) {
      const seat = autoActingSeats(game, () => true)[0];
      if (seat === undefined) throw new Error('Game stalled');
      const legal = getLegalActions(game, seat);
      const started = performance.now();
      let action;
      if (policy === 'mcr') action = autoAction(game, seat);
      else if (game.phase === 'discard') {
        action = legal.find(a => a.type === 'zimo') ?? legal.find(a => a.type === 'gang');
        if (!action) {
          const tile = bestDiscard(game.players[seat], 'hongkong', null, legal.filter(a => a.type === 'discard').map(a => a.tile));
          action = { type: 'discard', tile };
        }
      } else if (game.phase === 'claim') {
        const claim = currentlyOfferedClaims(game.openClaims).find(c => c.seat === seat);
        const choices = legal.filter(a => a.type === 'claim');
        action = claim.type === 'hu' || claim.type === 'gang' || random() < .5 ? choices[Math.floor(random() * choices.length)] : { type: 'pass' };
      } else action = legal.find(a => a.type === 'replace-flower') ?? legal[0];
      const elapsed = performance.now() - started;
      decisions++; decisionMs += elapsed; maximumMs = Math.max(maximumMs, elapsed);
      if (!legal.some(candidate => JSON.stringify(candidate) === JSON.stringify(action))) throw new Error('Illegal bot action');
      game = applyAction(game, seat, action);
    }
    if (game.phase === 'won') {
      const score = scoreMcrWinner(game);
      if (!score?.canWin) throw new Error('Unqualified win');
      wins++; qualifyingScores.push(score.qualifyingPoints);
      if (!score.entries.some(entry => entry.id === "last-tile-draw" || entry.id === "last-tile-claim")) winsBeforeLastTile++;
      winningWallTiles += tilesRemaining(game);
    } else if (game.phase === 'draw-game') draws++;
    else throw new Error('Turn limit reached');
  }
  results.push({ policy, games, wins, draws, winsBeforeLastTile, averageWinningWallTiles: winningWallTiles / wins, decisions, averageDecisionMs: decisionMs / decisions, maximumDecisionMs: maximumMs, qualifyingScores });
}
console.log(JSON.stringify(results, null, 2));
