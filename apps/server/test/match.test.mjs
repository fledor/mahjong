import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, nextHandConfig } from '@mahjong/rules-engine';
import { matchIsOver } from '@mahjong/protocol';

test('MCR ends at exactly four hands per wind round', () => {
  let game = createGame({ ruleset: 'mcr' });
  for (let hand = 1; hand <= 16; hand++) {
    game.phase = 'draw-game';
    assert.equal(matchIsOver(game, 4), hand === 16);
    assert.equal(matchIsOver(game, 0), false);
    if (hand < 16) game = createGame(nextHandConfig(game, hand));
  }
});

test('Hong Kong retains a final dealer on a draw', () => {
  const game = createGame({ dealerTermsThisRound: 4, roundsCompleted: 3 });
  game.phase = 'draw-game';
  assert.equal(matchIsOver(game, 4), false);
});
