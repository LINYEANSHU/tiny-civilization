import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { Scene } from 'three';
import { CHUNK } from '../src/core/config.js';
import { Scene3D } from '../src/render/scene.js';
import { Settlement } from '../src/sim/settlement.js';
import { B } from '../src/world/blocks.js';
import { ChunkManager } from '../src/world/chunkManager.js';
import { meshChunk } from '../src/world/mesher.js';

test('buried faces are skipped without losing the walls of an underground cavity', () => {
  const getBlock = (x, y, z) => y >= 38 || (x === 4 && z === 7 && y === 9) ? B.AIR : B.STONE;
  const { solid } = meshChunk(getBlock, 0, 0, [], 123, 38);
  assert.equal(solid.idx.length / 6, CHUNK * CHUNK + 6);
  assert.equal(Math.min(...solid.pos.filter((_, i) => i % 3 === 1)), 9);
});

test('crop restoration clips to the loaded chunk and changes only at ripening and harvest', () => {
  const settlement = new Settlement();
  settlement.nearCamera = true;
  const farm = { x0: -3, z0: 1, wd: 7, dp: 5, g: 32, cells: 10, growth: 38, ripe: false };
  settlement.farms.push(farm);
  const edits = [];
  const cm = { applyPlantEdits(batch, opts) { assert.equal(opts.journal, false); edits.push(batch); } };
  settlement.syncCrops(cm, { cx: -1, cz: 0 });
  settlement.syncCrops(cm, { cx: 0, cz: 0 });
  assert.deepEqual(edits.map(batch => batch.length), [4, 6]);
  assert.ok(edits[0].every(([x]) => x < 0));
  assert.ok(edits[1].every(([x]) => x >= 0));
  const env = { cm, clock: { season: 0, day: 1 }, weather: { stateAt: () => 0 }, history: { add() {} } };
  settlement.tickHour(env);
  assert.equal(edits.length, 2);
  settlement.tickHour(env);
  assert.equal(edits.length, 3);
  assert.ok(edits[2].every(edit => edit[3] === B.WHEAT));
  settlement.harvestFarm(farm, 1, env);
  assert.ok(edits[3].every(edit => edit[3] === B.WHEAT_YOUNG));
  farm.destroyed = true;
  settlement.syncCrops(cm);
  assert.ok(edits[4].every(edit => edit[4] === 1));
});

test('the Worker acknowledges unchanged crops without remeshing and refreshes edited chunks once', async t => {
  const requests = [], replies = [];
  const { self: previousSelf, Worker: previousWorker } = globalThis;
  t.after(() => { globalThis.self = previousSelf; globalThis.Worker = previousWorker; });
  globalThis.Worker = class { postMessage(msg) { requests.push(msg); } };
  globalThis.self = { postMessage(msg) { replies.push(msg); } };
  await import('../src/world/workers/gen.worker.js');
  const cm = new ChunkManager(new Scene(), undefined, undefined, 'emerald-isles-42');
  const processRequests = async () => {
    for (const data of requests.splice(0)) self.onmessage({ data });
    await delay(5); // Let the Worker's zero-delay batch finish.
    const batch = replies.splice(0);
    for (const message of batch) {
      assert.equal(message.error, undefined);
      cm._onMsg(message);
    }
    return batch.filter(msg => msg.t === 'chunk');
  };
  cm.maxInflight = 1;
  let ready = 0;
  cm.onChunkReady = () => { ready++; };
  const crop = [[32, 81, -32, B.WHEAT_YOUNG, 0]];
  cm.applyPlantEdits(crop);
  cm.applyBlockEdits([[32, 77, -32, B.STONE], [32, 80, -32, B.WATER]]);
  cm.update(32, -32);
  const [generated] = await processRequests();
  assert.equal(generated.wmap[0], 80);
  assert.equal(generated.hmap[0], 77);
  const [[key, record]] = cm.loaded;
  assert.deepEqual(record.meshW.position.toArray(), [32, 0, -32]);
  assert.equal(ready, 1);
  cm.applyPlantEdits(crop, { journal: false });
  assert.equal((await processRequests()).length, 0);
  assert.equal(cm._setRids.size, 0);
  cm.applyPlantEdits([[32, 81, -32, B.WHEAT, 0]], { journal: false });
  cm.applyBlockEdits([[32, 80, -32, B.AIR]]);
  const [updated] = await processRequests();
  assert.equal(updated.wmap[0], 0);
  assert.equal(ready, 1, 'a remesh must not trigger the crop restoration callback again');
  cm._unload(key, record);
  cm.update(32, -32);
  cm._onMsg(generated);
  assert.equal(cm.loaded.get(key).state, 'loading', 'ignore packets from the previous visit');
  const [regenerated] = await processRequests();
  assert.equal(regenerated.wmap[0], 0);
  assert.equal(ready, 2);
});

test('a stationary camera stops scanning when the load queue is complete and movement resumes it', t => {
  const previous = globalThis.Worker;
  t.after(() => { globalThis.Worker = previous; });
  globalThis.Worker = class { postMessage() {} };
  const cm = new ChunkManager(new Scene(), undefined, undefined, 'region');
  cm.maxInflight = 200;
  cm.update(0, 0);
  assert.equal(cm.loaded.size, 177);
  cm._genRids.clear();
  const has = t.mock.method(cm.loaded, 'has');
  cm.update(15, 15);
  assert.equal(has.mock.callCount(), 0);
  cm.update(CHUNK, 0);
  assert.ok(cm._genRids.size > 0);
});

test('Lite mode limits the drawing buffer, releases shadows and restores native scaling', t => {
  const previous = globalThis.window;
  t.after(() => { globalThis.window = previous; });
  globalThis.window = { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 2 };
  const scene = Object.create(Scene3D.prototype);
  const dispose = t.mock.fn();
  scene.sun = { shadow: { map: { dispose } } };
  scene.renderer = { shadowMap: {}, setDrawingBufferSize(w, h, ratio) { this.pixels = w * ratio * h * ratio; } };
  scene.setLite(true);
  assert.equal(scene.renderer.pixels, 1280 * 720);
  assert.equal(scene.renderer.shadowMap.enabled, false);
  assert.equal(dispose.mock.callCount(), 1);
  scene.setLite(false);
  assert.equal(scene.renderer.pixels, 1920 * 1080 * 1.75 ** 2);
  assert.equal(scene.sun.castShadow, true);
});
