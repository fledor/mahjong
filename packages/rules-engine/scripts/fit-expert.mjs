import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

/* Fits the Hong Kong expert discard model from label-discards.mjs output.
 *
 *   node fit-expert.mjs <hongkong> <labels.jsonl ...>            holds out every fifth position
 *   node fit-expert.mjs <ruleset> --all <labels.jsonl ...>                   fits on everything, prints weights
 *   node fit-expert.mjs <ruleset> --test test.jsonl <labels.jsonl ...>       fits on the labels, reports on test.jsonl
 *
 * Features are centred within each position, so only differences between candidate discards
 * matter. ENGINE_DIST points at the built engine and defaults to ../dist. */
const dist = resolve(process.env.ENGINE_DIST ?? new URL('../dist', import.meta.url).pathname);
const engine = await import(pathToFileURL(`${dist}/index.js`).href);
const {
  hongKongDiscardFeatures, DISCARD_FEATURES, HONGKONG_LEVEL_STYLES,
} = engine;

const ADAPTERS = {
  hongkong: { names: DISCARD_FEATURES, features: (state, me, tiles) => hongKongDiscardFeatures(state, me, tiles, HONGKONG_LEVEL_STYLES.hard), prefix: 'EXPERT' },
};
const adapter = ADAPTERS[process.argv[2]];
if (!adapter) throw new Error('Usage: fit-expert.mjs <hongkong> [--all | --test test.jsonl] <labels.jsonl ...>');
const FEATURE_NAMES = adapter.names;

const args = process.argv.slice(3);
const fitAll = args[0] === '--all';
const testFile = args[0] === '--test' ? args[1] : null;
const files = args.slice(fitAll ? 1 : testFile ? 2 : 0);
const RIDGE = Number(process.env.RIDGE ?? 5);

function load(path) {
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => {
    const row = JSON.parse(line);
    const state = { ...row.state, players: row.state.players.map((p) => ({ ...p, concealed: Uint8Array.from(p.concealed) })) };
    const tiles = Object.keys(row.values).map(Number);
    const features = adapter.features(state, row.me, tiles);
    return { seed: row.seed, rows: features.map((f) => ({ tile: f.tile, x: f.features, y: row.values[f.tile] })) };
  });
}

function solve(matrix, vector) {
  const n = vector.length;
  const a = matrix.map((row, i) => [...row, vector[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    for (let r = col + 1; r < n; r++) {
      const factor = a[r][col] / a[col][col];
      for (let c = col; c <= n; c++) a[r][c] -= factor * a[col][c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = a[r][n];
    for (let c = r + 1; c < n; c++) sum -= a[r][c] * x[c];
    x[r] = sum / a[r][r];
  }
  return x;
}

const positions = files.flatMap(load).filter((p) => p.rows.length >= 2);
const test = testFile ? load(testFile).filter((p) => p.rows.length >= 2) : fitAll ? [] : positions.filter((_, i) => i % 5 === 4);
const train = testFile || fitAll ? positions : positions.filter((_, i) => i % 5 !== 4);
const d = FEATURE_NAMES.length;

function centred(position) {
  const mean = new Array(d).fill(0);
  for (const r of position.rows) for (let i = 0; i < d; i++) mean[i] += r.x[i] / position.rows.length;
  const meanY = position.rows.reduce((s, r) => s + r.y, 0) / position.rows.length;
  return position.rows.map((r) => ({ x: r.x.map((v, i) => v - mean[i]), y: r.y - meanY }));
}

const scale = new Array(d).fill(0);
let count = 0;
const trainRows = train.flatMap(centred);
for (const r of trainRows) { for (let i = 0; i < d; i++) scale[i] += r.x[i] ** 2; count++; }
for (let i = 0; i < d; i++) { scale[i] = Math.sqrt(scale[i] / count); if (!(scale[i] > 1e-6)) scale[i] = 1; }

const xtx = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => (i === j ? RIDGE * count / 1000 : 0)));
const xty = new Array(d).fill(0);
for (const r of trainRows) {
  const z = r.x.map((v, i) => v / scale[i]);
  for (let i = 0; i < d; i++) { xty[i] += z[i] * r.y; for (let j = 0; j < d; j++) xtx[i][j] += z[i] * z[j]; }
}
const w = solve(xtx, xty);
const score = (x) => x.reduce((s, v, i) => s + w[i] * v / scale[i], 0);

function evaluate(label, set) {
  if (set.length === 0) return;
  const pick = (position, scorer) => position.rows.reduce((best, r) => (scorer(r) > scorer(best) ? r : best)).y;
  const hard = (r) => r.x[0];
  const learned = (r) => score(r.x);
  const diffs = set.map((p) => pick(p, learned) - pick(p, hard));
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const m = mean(diffs);
  const se = Math.sqrt(mean(diffs.map((v) => (v - m) ** 2)) / (diffs.length - 1));
  console.error(`${label}: ${set.length} positions; hard pick ${mean(set.map((p) => pick(p, hard))).toFixed(2)}, learned pick ${mean(set.map((p) => pick(p, learned))).toFixed(2)}, best label ${mean(set.map((p) => Math.max(...p.rows.map((r) => r.y)))).toFixed(2)}, average candidate ${mean(set.map((p) => mean(p.rows.map((r) => r.y)))).toFixed(2)}; learned minus hard ${m.toFixed(2)} +- ${se.toFixed(2)}`);
}
evaluate('train', train);
evaluate('held out', test);
FEATURE_NAMES.forEach((name, i) => console.error(`  ${name.padEnd(18)} ${w[i].toFixed(3)}  (scale ${scale[i].toFixed(3)})`));
console.log(`export const ${adapter.prefix}_SCALES: readonly number[] = [${scale.map((v) => v.toFixed(4)).join(', ')}];`);
console.log(`export const ${adapter.prefix}_WEIGHTS: readonly number[] = [${w.map((v) => v.toFixed(4)).join(', ')}];`);
