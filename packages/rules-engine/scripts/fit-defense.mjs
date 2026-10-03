import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

/* Fits the weights in src/bot-defense.ts. Hard-bot self-play supplies one row per discard and
 * opponent, labelled with whether that opponent could win on the discard.
 *
 *   node fit-defense.mjs collect <fromSeed> <toSeed> > rows.json
 *   node fit-defense.mjs fit rows.json [more.json ...]
 *
 * ENGINE_DIST points at the built engine and defaults to ../dist. */
const dist = resolve(process.env.ENGINE_DIST ?? new URL('../dist', import.meta.url).pathname);
const engine = await import(pathToFileURL(`${dist}/index.js`).href);
const defense = await import(pathToFileURL(`${dist}/bot-defense.js`).href);

const [mode, ...args] = process.argv.slice(2);

function collect(from, to) {
  const rows = [];
  for (let seed = from; seed <= to; seed++) {
    let game = engine.createGame({ ruleset: 'hongkong', seed, minFan: 3 });
    for (let turn = 0; turn < 1000 && game.phase !== 'won' && game.phase !== 'draw-game'; turn++) {
      const seat = engine.autoActingSeats(game, () => true)[0];
      const action = engine.autoAction(game, seat, { level: 'hard' });
      if (action.type !== 'discard') { game = engine.applyAction(game, seat, action); continue; }
      const unseen = defense.unseenCopies(game, game.players[seat].concealed, action.tile);
      const features = [0, 1, 2, 3].filter(o => o !== seat).map(o => [o, defense.defenseFeatures(game, o, action.tile, unseen)]);
      game = engine.applyAction(game, seat, action);
      if (unseen === 0) continue;
      for (const [o, f] of features) rows.push([game.openClaims.some(c => c.type === 'hu' && c.seat === o) ? 1 : 0, ...f]);
    }
  }
  process.stdout.write(JSON.stringify(rows));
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

function fit(files) {
  const rows = files.flatMap(file => JSON.parse(readFileSync(file, 'utf8')));
  const d = defense.DEFENSE_FEATURES.length + 1;
  const lambda = 1;
  const w = new Array(d).fill(0);
  const x = rows.map(r => [1, ...r.slice(1)]);
  const y = rows.map(r => r[0]);
  const predict = (row) => 1 / (1 + Math.exp(-row.reduce((s, v, i) => s + v * w[i], 0)));
  for (let iteration = 0; iteration < 25; iteration++) {
    const grad = w.map(v => -lambda * v);
    const hess = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => (i === j ? lambda : 0)));
    for (let k = 0; k < x.length; k++) {
      const p = predict(x[k]);
      const weight = p * (1 - p);
      for (let i = 0; i < d; i++) {
        if (!x[k][i]) continue;
        grad[i] += (y[k] - p) * x[k][i];
        for (let j = 0; j < d; j++) if (x[k][j]) hess[i][j] += weight;
      }
    }
    const step = solve(hess, grad);
    for (let i = 0; i < d; i++) w[i] += step[i];
    if (Math.max(...step.map(Math.abs)) < 1e-6) break;
  }
  let loss = 0, predicted = 0;
  const buckets = Array.from({ length: 8 }, () => ({ n: 0, p: 0, hit: 0 }));
  for (let k = 0; k < x.length; k++) {
    const p = predict(x[k]);
    loss -= y[k] ? Math.log(p) : Math.log(1 - p);
    predicted += p;
    const b = buckets[Math.min(7, Math.floor(p * 200))];
    b.n++; b.p += p; b.hit += y[k];
  }
  const positives = y.reduce((s, v) => s + v, 0);
  console.error(`rows ${rows.length}, positives ${positives}, log loss ${(loss / rows.length).toFixed(5)}, mean predicted ${(predicted / rows.length).toFixed(5)}, actual ${(positives / rows.length).toFixed(5)}`);
  buckets.forEach((b, i) => b.n && console.error(`  p ${(i / 200).toFixed(3)}+: ${b.n} rows, predicted ${(b.p / b.n).toFixed(4)}, actual ${(b.hit / b.n).toFixed(4)}`));
  defense.DEFENSE_FEATURES.forEach((name, i) => console.error(`  ${name.padEnd(12)} ${w[i + 1].toFixed(3)}`));
  console.log(`export const DEFENSE_WEIGHTS: readonly number[] = [${w.map(v => v.toFixed(3)).join(', ')}];`);
}

if (mode === 'collect') collect(Number(args[0]), Number(args[1]));
else if (mode === 'fit' && args.length > 0) fit(args);
else throw new Error('Usage: fit-defense.mjs collect <fromSeed> <toSeed> | fit <rows.json...>');
