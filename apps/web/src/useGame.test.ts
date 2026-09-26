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

it('restores the pinned MCR version without applying Hong Kong settings', () => {
  const game = createGame({ ruleset: 'mcr', seed: 2 });
  const saved = JSON.stringify({ config: { ...DEFAULT_MATCH_CONFIG, ruleset: 'mcr' }, game, started: true }, jsonReplacer);
  vi.stubGlobal('sessionStorage', { getItem: () => saved });
  const restored = loadStoredSolo()!;
  expect(restored.game.ruleset).toBe('mcr');
  expect(restored.game.mcrRulesVersion).toBe('wmo-2014');
  expect(restored.config.minFan).toBe(8);
});

it('does not reinterpret an unknown saved MCR edition', () => {
  const game = { ...createGame({ ruleset: 'mcr' }), mcrRulesVersion: 'unknown' };
  const saved = JSON.stringify({ config: { ...DEFAULT_MATCH_CONFIG, ruleset: 'mcr' }, game, started: true }, jsonReplacer);
  vi.stubGlobal('sessionStorage', { getItem: () => saved });
  expect(loadStoredSolo()).toBeNull();
});
