import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Sim } from '../src/sim/sim.js';
import { Settlement } from '../src/sim/settlement.js';
import { B } from '../src/world/blocks.js';

function drought(t) {
  const batches = [];
  const cm = {
    terrain: {},
    applyPlantEdits(edits, opts) {
      assert.equal(opts.journal, false);
      batches.push(edits);
    },
  };
  const sim = new Sim('drought', cm);
  const town = new Settlement();
  town.nearCamera = true;
  town.farms.push({ x0: -3, z0: 1, wd: 7, dp: 5, g: 32, cells: 10, growth: 0, ripe: false });
  sim.settlements.push(town);
  let draws = 0;
  const random = t.mock.method(Math, 'random', () => draws++ % 2 ? 0.8 : 0.2);
  assert.equal(sim.godDisaster('drought', 0, 0), true);
  assert.equal(random.mock.callCount(), 11, 'one duration draw and one per crop, skipping the canal');
  return { sim, town, batches, random };
}

test('drought survives chunk reload, save/load and harvest without rerolling crops', t => {
  const { sim, town, batches, random } = drought(t);
  const initial = batches.shift().filter(edit => edit[3] === B.DEADBUSH);
  assert.equal(initial.length, 5);
  sim.onChunkReady(-1, 0);
  sim.onChunkReady(0, 0);
  assert.deepEqual(batches.flat().filter(edit => edit[3] === B.DEADBUSH), initial);
  const restored = Settlement.deserialize(JSON.parse(JSON.stringify(town.serialize())));
  restored.nearCamera = true;
  restored.farms[0].ripe = true;
  restored.syncCrops(sim.cm);
  assert.deepEqual(batches.at(-1).filter(edit => edit[3] === B.DEADBUSH), initial);
  assert.equal(batches.at(-1).filter(edit => edit[3] === B.WHEAT).length, 5);
  restored.harvestFarm(restored.farms[0], 1, sim);
  assert.deepEqual(batches.at(-1).filter(edit => edit[3] === B.DEADBUSH), initial);
  restored.farms[0].destroyed = true;
  restored.syncCrops(sim.cm);
  assert.ok(batches.at(-1).every(edit => edit[4] === 1));
  assert.equal(batches.at(-1).filter(edit => edit[3] === B.DEADBUSH).length, 5);
  assert.equal(random.mock.callCount(), 11);
});

for (const relief of ['godFertile', 'godEnlighten', 'expiry']) {
  test(`${relief} restores only withered crops once`, t => {
    const { sim, town, batches } = drought(t);
    const initial = batches.shift().filter(edit => edit[3] === B.DEADBUSH);
    town.farms[0].ripe = true;
    if (relief === 'expiry') {
      t.mock.method(sim.disasters, 'dailyRoll', () => {});
      t.mock.method(sim.nations, 'dailyTick', () => {});
      t.mock.method(sim.weather, 'stateAt', () => 0);
      sim.clock.day = town.effects[0].untilDay - 1;
      sim._runHours(1);
      assert.equal(batches.length, 0);
      sim.clock.day++;
      sim._runHours(1);
      sim.clock.day++;
      sim._runHours(1);
    } else {
      sim[relief](0, 0);
      sim[relief](0, 0);
    }
    assert.equal(town.hasEffect('drought'), false);
    assert.deepEqual(batches, [initial.map(([x, y, z]) => [x, y, z, B.WHEAT, 0])]);
  });
}
