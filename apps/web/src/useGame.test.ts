import { afterEach, expect, it, vi } from 'vitest';
import { createGame } from '@mahjong/rules-engine';
import { DEFAULT_MATCH_CONFIG, jsonReplacer } from '@mahjong/protocol';
import { loadStoredSolo } from './useGame';

afterEach(() => vi.unstubAllGlobals());

it('restores the eight-fan limit of sessions saved before configurable caps', () => {
  const game = createGame();
  const saved = JSON.stringify({
    config: { ...DEFAULT_MATCH_CONFIG, fanCap: undefined },
    game: { ...game, fanCap: undefined },
    started: true,
  }, jsonReplacer);
  vi.stubGlobal('sessionStorage', { getItem: () => saved });
  const restored = loadStoredSolo()!;
  expect(restored.config.fanCap).toBe(8);
  expect(restored.game.fanCap).toBe(8);
  expect(restored.game.players[0]!.concealed).toEqual(game.players[0]!.concealed);
});
