import { afterEach, expect, it, vi } from 'vitest';
import { createGame } from '@mahjong/rules-engine';
import { DEFAULT_MATCH_CONFIG, jsonReplacer } from '@mahjong/protocol';
import { loadStoredSolo, soloMatchConfig } from './useGame';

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
  expect(restored.game).toMatchObject({ ruleset: 'mcr', mcrRulesVersion: 'wmo-2014' });
  expect(restored.config.minFan).toBe(8);
});

it('does not reinterpret an unknown saved MCR edition', () => {
  const game = { ...createGame({ ruleset: 'mcr' }), mcrRulesVersion: 'unknown' };
  const saved = JSON.stringify({ config: { ...DEFAULT_MATCH_CONFIG, ruleset: 'mcr' }, game, started: true }, jsonReplacer);
  vi.stubGlobal('sessionStorage', { getItem: () => saved });
  expect(loadStoredSolo()).toBeNull();
});

it('gives a session saved before bot levels the default level', () => {
  const { botLevel: _omitted, ...legacy } = DEFAULT_MATCH_CONFIG;
  const saved = JSON.stringify({ config: legacy, game: createGame({ seed: 4 }), started: true }, jsonReplacer);
  vi.stubGlobal('sessionStorage', { getItem: () => saved });
  expect(loadStoredSolo()!.config.botLevel).toBe(DEFAULT_MATCH_CONFIG.botLevel);
});

it('keeps a saved bot level and rejects an unknown one', () => {
  const game = createGame({ seed: 4 });
  const save = (botLevel: string) => JSON.stringify({ config: { ...DEFAULT_MATCH_CONFIG, botLevel }, game, started: true }, jsonReplacer);
  vi.stubGlobal('sessionStorage', { getItem: () => save('easy') });
  expect(loadStoredSolo()!.config.botLevel).toBe('easy');
  vi.stubGlobal('sessionStorage', { getItem: () => save('godlike') });
  expect(loadStoredSolo()).toBeNull();
});

it('limits a saved expert level to the rulesets that offer it', () => {
  const save = (ruleset: string) => JSON.stringify({ config: { ...DEFAULT_MATCH_CONFIG, ruleset, botLevel: 'expert' }, game: createGame({ ruleset: ruleset as 'hongkong' | 'wenzhou', seed: 4 }), started: true }, jsonReplacer);
  vi.stubGlobal('sessionStorage', { getItem: () => save('hongkong') });
  expect(loadStoredSolo()!.config.botLevel).toBe('expert');
  vi.stubGlobal('sessionStorage', { getItem: () => save('wenzhou') });
  expect(loadStoredSolo()!.config.botLevel).toBe('hard');
});

it('starts each solo match with a random dealer, so the player can begin on any seat wind', () => {
  const dealers = [0, 0.3, 0.6, 0.9].map((r) => soloMatchConfig({ ...DEFAULT_MATCH_CONFIG, ruleset: 'classical' }, () => r).dealer);
  expect(dealers).toEqual([0, 1, 2, 3]);
  expect(createGame(soloMatchConfig(DEFAULT_MATCH_CONFIG, () => 0.6)).dealer).toBe(2);
});
