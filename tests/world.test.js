import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { Simulation } from '../src/simulation.js';
import { baseColliders, buildings, floorHeight, places, stairs } from '../src/layout.js';
import { blocked, NavigationMesh, segmentClear } from '../src/navigation.js';
import { checkedSave, offlinePlan, RealityEditor, validatePlan } from '../src/editor.js';

test('front doors connect each interior while the side and back remain solid', () => {
  const mesh = new NavigationMesh(baseColliders);
  for (const b of buildings) {
    const interior = b.id === 'school' ? { x: b.x, z: b.z + 2.4 } : places[b.id];
    const front = { x: b.x, z: b.z + b.half + 2 };
    const side = { x: b.x + b.half + 2, z: b.z };
    const back = { x: b.x, z: b.z - b.half - 2 };
    assert(segmentClear(baseColliders, front, interior), b.id);
    assert(!segmentClear(baseColliders, side, interior), b.id);
    assert(!segmentClear(baseColliders, back, interior), b.id);
    const path = mesh.route(side, interior);
    assert(path.length > 1, b.id);
    let from = side;
    for (const to of path) {
      assert(segmentClear(baseColliders, from, to), b.id);
      from = to;
    }
  }
});

test('citizens commute to a workplace/school and never step inside wall/furniture colliders', () => {
  const sim = new Simulation();
  sim.state.speed = 5;
  for (let i = 0; i < 500; i++) {
    sim.tick(.06);
    for (const n of sim.state.citizens) assert(!blocked(sim.boxes, n.x, n.z), n.name);
  }
  assert.equal(sim.state.citizens.length, 15);
  for (const n of sim.state.citizens) {
    assert.equal(n.destination, n.work, n.name);
    const place = places[n.work];
    assert(n.arrived && Math.hypot(n.x - place.x, n.z - place.z) < (n.student ? 4 : 1.8), n.name + ': ' + JSON.stringify(n.route));
  }
  assert(sim.state.citizens.some(n => n.memory.length));
  assert.equal(new Set(sim.state.citizens.map(n => n.appearance)).size, 15);
  assert(checkedSave(JSON.parse(JSON.stringify(sim.snapshot()))));
});

test('stairs gain elevation and rewinding restores bounded earlier state', () => {
  assert.equal(floorHeight(stairs.x, stairs.z + stairs.depth / 2), 0);
  assert(floorHeight(stairs.x, stairs.z) > .6);
  assert(floorHeight(stairs.x, stairs.z - stairs.depth / 2 - .3) > 1.3);
  assert.equal(floorHeight(stairs.x + 3, stairs.z), 0);
  const sim = new Simulation();
  sim.state.citizens = [];
  for (let i = 0; i < 1000; i++) sim.tick(.1);
  assert.equal(sim.timeline.length, 35);
  const before = sim.state.seconds;
  assert(sim.rewind(10));
  assert(sim.state.seconds <= before - 10);
  assert(sim.undo());
  assert.equal(sim.state.seconds, before);
});

test('offline commands plan bounded operations and reject unsupported input', () => {
  const context = { population: 15 };
  for (const [command, key, value] of [
    ['Turn the sky purple', 'sky', '#8e56d8'], ['Turn gravity upside down', 'gravity', 9.81],
    ['Make the buildings transparent', 'opacity', .24], ['Freeze time', 'paused', true],
    ['Make the city look like the Matrix', 'matrix', true], ['Make it snow', 'weather', 'snow'],
  ]) assert.deepEqual(validatePlan(offlinePlan(command, context)), [{ type: 'set', key, value }]);
  assert.equal(offlinePlan('Spawn ten new NPCs', context)[0].count, 25);
  assert.equal(offlinePlan('Create a black hole above the city', context)[0].asset, 'black-hole');
  assert.equal(offlinePlan('Make a giant floating robot', context)[0].asset, 'robot');
  assert.throws(() => offlinePlan('summon a quabrillion', context), /Limited offline/);
  assert.throws(() => validatePlan([{ type: 'spawn', asset: 'https://arbitrary.test/asset.glb' }]), /Invalid/);
  assert.throws(() => validatePlan([{ type: 'set', key: '__proto__', value: {} }]), /Invalid/);
  assert.throws(() => validatePlan([{ type: 'set', key: 'speed', value: 10000 }]), /Invalid/);
  assert.throws(() => validatePlan([{ type: 'spawn', asset: 'cat', script: 'arbitrary text' }]), /Unexpected/);
});

test('editor transactions roll back after a failed scene verification', async () => {
  const sim = new Simulation();
  const view = { anchor: () => ({ x: 0, z: 0 }), prepare: async () => {}, syncWorld: () => {},
    verify: () => { if (sim.state.sky) throw new Error('test verification failure'); } };
  const editor = new RealityEditor(sim, view, () => {});
  await assert.rejects(editor.execute('Turn the sky purple'), /verification failure/);
  assert.equal(sim.state.sky, null);
  assert.equal(sim.history.length, 0);
  await editor.execute('Freeze time');
  assert.equal(sim.state.paused, true);
  assert(sim.undo());
  assert.equal(sim.state.paused, false);
  assert(sim.redo());
  assert.equal(sim.state.paused, true);
});

test('positive and negative gravity affect physics objects and pause holds their state', () => {
  const sim = new Simulation();
  sim.state.citizens = [];
  const object = { y: 1, vy: 0, physics: true };
  sim.state.objects.push(object);
  sim.tick(.1);
  assert(object.y < 1);
  const lowered = object.y;
  sim.state.paused = true;
  sim.tick(.1);
  assert.equal(object.y, lowered);
  sim.state.paused = false;
  sim.state.gravity = 10;
  sim.tick(.6);
  assert(object.y > 1);
});

test('all bundled GLBs have valid binary headers, embedded resources and scene nodes', async () => {
  const directory = new URL('../assets/models/', import.meta.url);
  for (const file of await readdir(directory)) {
    const raw = await readFile(new URL(file, directory));
    assert.equal(raw.subarray(0, 4).toString(), 'glTF', file);
    assert.equal(raw.readUInt32LE(4), 2, file);
    assert.equal(raw.readUInt32LE(8), raw.length, file);
    assert(raw.length < 4_000_000, file);
    const j = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)));
    assert(j.meshes.length > 0 && j.scenes.length > 0, file);
    assert(j.buffers.every(b => !b.uri) && (j.images ?? []).every(im => Number.isInteger(im.bufferView)), file);
  }
});
