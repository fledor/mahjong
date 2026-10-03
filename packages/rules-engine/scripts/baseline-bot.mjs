import { bestMcrDiscard, mcrClaimHasQualifiedWait } from '../dist/mcr-bot.js';
import { calculateShanten, calculateWenzhouShanten, currentlyOfferedClaims, getLegalActions } from '../dist/index.js';

/* The bot as it played before the strength work: lowest-shanten discards with ties to the lowest
 * tile, random peng and chi, random stakes. Kept verbatim so later changes are measured against a
 * fixed opponent. MCR plays its shipped policy, which is not frozen. */
function discard(state, seat, tiles, structural) {
  if (state.ruleset === 'mcr' && !structural) return bestMcrDiscard(state, seat, tiles);
  const player = state.players[seat];
  const jokerTile = state.ruleset === 'wenzhou' ? state.wenzhou.jokerTile : null;
  let best = null, bestShanten = Infinity;
  for (const tile of tiles) {
    if (player.concealed[tile] === 0) continue;
    const reduced = Uint8Array.from(player.concealed);
    reduced[tile]--;
    const shanten = state.ruleset === 'wenzhou'
      ? calculateWenzhouShanten(reduced, jokerTile, player.melds.length)
      : calculateShanten(reduced, player.melds.length, state.ruleset === 'mcr');
    const keepsJoker = shanten === bestShanten && state.ruleset === 'wenzhou' && best === jokerTile && tile !== jokerTile;
    if (shanten < bestShanten || keepsJoker) { bestShanten = shanten; best = tile; }
  }
  return best;
}

/* The same simple bot in every ruleset: lowest-distance discards and random peng and chi, including MCR. */
export function structuralAction(state, seat, rng) {
  return baselineAction(state, seat, rng, true);
}

export function baselineAction(state, seat, rng, structural = false) {
  const legal = getLegalActions(state, seat);
  if (state.phase === 'flower') return legal.find(a => a.type === 'replace-flower') ?? legal[0];
  if (state.phase === 'maidi') {
    if (state.ruleset === 'wenzhou' && state.wenzhou.maidiActive === null) return rng() < 0.3 ? { type: 'maidi' } : { type: 'skip-maidi' };
    return rng() < 0.5 ? { type: 'dingdi' } : { type: 'skip-dingdi' };
  }
  if (state.phase === 'discard') {
    const win = legal.find(a => a.type === 'zimo') ?? legal.find(a => a.type === 'flower-win') ?? legal.find(a => a.type === 'gang');
    if (win) return win;
  }
  if (state.phase === 'claim') {
    const own = currentlyOfferedClaims(state.openClaims).find(c => c.seat === seat);
    const claims = legal.filter(a => a.type === 'claim');
    if (own && claims.length > 0) {
      if (own.type === 'hu' || own.type === 'gang') return claims[0];
      if (state.ruleset === 'mcr' && !structural) {
        const qualified = claims.find(a => mcrClaimHasQualifiedWait(state, seat, a.meld));
        if (qualified) return qualified;
      } else if (rng() < 0.5) return claims[Math.floor(rng() * claims.length)];
    }
    return legal.find(a => a.type === 'pass');
  }
  const draw = legal.find(a => a.type === 'draw');
  if (draw) return draw;
  const tiles = legal.filter(a => a.type === 'discard').map(a => a.tile);
  return { type: 'discard', tile: discard(state, seat, tiles, structural) ?? tiles[0] };
}
