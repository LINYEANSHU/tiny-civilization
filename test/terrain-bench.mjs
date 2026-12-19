// node test/terrain-bench.mjs 47a19f4
// Measure the real chunk queue and generation Worker without rendering or browser scheduling.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Scene } from 'three';

const root = resolve(import.meta.dirname, '..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const revision = git('rev-parse', '--verify', '--end-of-options', (process.argv[2] || 'HEAD') + '^{commit}').trim();
const seed = 'emerald-isles-42';
const iterations = 50000;

async function load(source) {
  const moduleAt = file => import(pathToFileURL(join(source, 'src', file)));
  globalThis.self = {};
  await moduleAt('world/workers/gen.worker.js');
  const handle = self.onmessage;
  const { ChunkManager } = await moduleAt('world/chunkManager.js');
  const { Sim } = await moduleAt('sim/sim.js');
  const requests = [];
  globalThis.Worker = class { postMessage(msg) { requests.push(msg); } };
  const cm = new ChunkManager(new Scene(), null, null, seed);
  const sim = new Sim(seed, cm);
  await sim.init();
  cm.syncClaimsToWorker();
  const { x, z } = sim.settlements[0];
  // Complete each batch before queuing the next. Keep the real edits and load order.
  let previous;
  do {
    previous = cm.loaded.size;
    cm.update(x, z);
    cm._genRids.clear();
  } while (previous !== cm.loaded.size);
  assert.equal(cm.loaded.size, 177);
  return {
    stationary() {
      const start = performance.now();
      for (let j = 0; j < iterations; j++) cm.update(x, z);
      return performance.now() - start;
    },
    generate(hash) {
      let count = 0;
      globalThis.self = { postMessage(msg) {
        if (msg.error) throw new Error(msg.error);
        if (msg.t !== 'chunk') return;
        count++;
        if (hash) {
          hash.update(msg.hmap).update(msg.wmap);
          for (const array of [...Object.values(msg.solid), ...Object.values(msg.water)]) hash.update(array);
        }
      } };
      const start = performance.now();
      for (const data of requests) handle({ data });
      assert.equal(count, 177);
      return performance.now() - start;
    },
  };
}

const baseline = mkdtempSync(join(root, '.terrain-bench-'));
try {
  for (const file of git('ls-tree', '-r', '--name-only', revision, '--', 'src').trim().split('\n')) {
    if (!file.endsWith('.js')) continue;
    const path = join(baseline, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, git('show', revision + ':' + file));
  }
  const runs = [await load(baseline), await load(root)];
  const hashes = runs.map(run => {
    const hash = createHash('sha256');
    run.generate(hash);
    return hash.digest('hex');
  });
  assert.equal(hashes[1], hashes[0], 'The mesh or height data differ from the reference');
  console.log({ revision, seed, chunks: 177, stationaryUpdates: iterations, sha256: hashes[0] });
  for (const name of ['stationary', 'generate']) {
    const samples = [[], []];
    for (const run of runs) run[name]();
    for (let trial = 0; trial < 5; trial++) {
      for (const index of trial % 2 ? [1, 0] : [0, 1]) samples[index].push(runs[index][name]());
    }
    const [before, after] = samples.map(list => list.sort((a, b) => a - b)[2]);
    console.log(name, { baselineMs: before.toFixed(2), currentMs: after.toFixed(2), speedup: (before / after).toFixed(2) });
  }
} finally {
  if (dirname(baseline) === root) rmSync(baseline, { recursive: true, force: true });
}
