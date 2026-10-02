import { afterEach, expect, it, vi } from 'vitest';
import { createGame } from '@mahjong/rules-engine';
import { DEFAULT_MATCH_CONFIG, jsonReplacer } from '@mahjong/protocol';
import { loadStoredSolo } from './useGame';

afterEach(() => vi.unstubAllGlobals());

it('restores a saved session with concealed counts as typed arrays', () => {
  const game = createGame({ seed: 4 });
  const saved = JSON.stringify({ config: DEFAULT_MATCH_CONFIG, game, started: true }, jsonReplacer);
  vi.stubGlobal('sessionStorage', { getItem: () => saved });
  const restored = loadStoredSolo()!;
  expect(restored.game.players[0]!.concealed).toEqual(game.players[0]!.concealed);
  expect(restored.game.players[0]!.concealed).toBeInstanceOf(Uint8Array);
});

it('discards a session whose settings no longer validate', () => {
  const saved = JSON.stringify({ config: { ...DEFAULT_MATCH_CONFIG, fanCap: undefined }, game: createGame(), started: true }, jsonReplacer);
  vi.stubGlobal('sessionStorage', { getItem: () => saved });
  expect(loadStoredSolo()).toBeNull();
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
