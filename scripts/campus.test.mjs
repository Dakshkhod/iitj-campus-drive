import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { Campus } from '../dist/js/campus.js';
import { project, unproject } from '../dist/js/geo.js';

const readData = name => readFileSync(new URL('../dist/data/' + name, import.meta.url));
const details = JSON.parse(readData('campus-details.json'));
const campus = new Campus(JSON.parse(readData('campus.json')), details);
const models = JSON.parse(readData('models.json'));
const data = readData('models.bin');
const binary = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
const require = createRequire(import.meta.url);
const vendor = readFileSync(new URL('../dist/vendor/three.min.js', import.meta.url), 'utf8');
// The self-hosted vendor bundle uses UMD. Run its CommonJS branch for unit tests.
const threeModule = { exports: {} };
new Function('module', 'exports', 'require', vendor)(threeModule, threeModule.exports, require);

class TestRenderer {
  constructor({ canvas }) {
    this.domElement = canvas;
    this.shadowMap = {};
    this.frames = 0;
  }
  setPixelRatio() {}
  setSize() {}
  render(scene, camera) {
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    this.frames++;
  }
}

globalThis.THREE = { ...threeModule.exports, WebGLRenderer: TestRenderer };
globalThis.THREE.ColorManagement.legacyMode = false;
globalThis.devicePixelRatio = 1;
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = {
  createElement: () => ({
    getContext: () => ({
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {}, fillRect() {}, createRadialGradient: () => ({ addColorStop() {} })
    })
  })
};
const { Player, modes } = await import('../dist/js/player.js');
const { World } = await import('../dist/js/scene.js');

const find = id => campus.destinations.find(place => place.id === id);
const home = campus.spawn({ x: -39, z: 449 }, 'car', 0);

test('preserves mapped coordinates and campus limits', () => {
  for (const landmark of campus.destinations) {
    const restored = unproject(...project([landmark.lng, landmark.lat]));
    assert.ok(Math.abs(restored[0] - landmark.lng) < 1e-9);
    assert.ok(Math.abs(restored[1] - landmark.lat) < 1e-9);
    assert.ok(campus.inside(landmark.marker.x, landmark.marker.z));
    assert.equal(campus.blocked(landmark.marker.x, landmark.marker.z, 1), false);
    assert.ok(['ROAD', 'TRACK'].includes(campus.surface(landmark.marker.x, landmark.marker.z).name));
  }
  assert.equal(campus.inside(-5000, 0), false);
  assert.ok(campus.roads.some(road => road.type === 'cycleway' && road.cycle && !road.drive));
  assert.ok(campus.roads.some(road => road.type === 'footway' && road.foot && !road.drive));
});

test('keeps supplemental skatepark and crossing geometry on the campus map', () => {
  const skatepark = campus.areas.find(({ props }) => props.osm_id === '1525677939');
  assert.equal(skatepark?.props.sport, 'skateboard');
  assert.equal(campus.places.find(place => place.id === '1525677939')?.name, 'Skatepark');
  assert.ok(campus.crossings.length >= 5);
  for (const [x, z] of campus.crossings) {
    assert.ok(campus.inside(x, z));
    const road = campus.nearest(x, z, 'car');
    assert.ok(road && road.d < 12);
  }
});

test('routes all championship checkpoints and starts outside the first trigger', () => {
  const courses = [['brain', 'fountain', 'library', 'lhc'], ['neem', 'brain', 'mess', 'akash', 'civil']];
  for (const ids of courses) {
    const [first, second] = ids.map(find);
    const spawn = campus.trialSpawn(first.marker, second.marker);
    assert.ok(Math.hypot(spawn.x - first.marker.x, spawn.z - first.marker.z) > 10);
    assert.ok(campus.route(spawn, first.marker, 'car').length >= 2);
    for (let i = 1; i < ids.length; i++) {
      assert.ok(campus.route(find(ids[i - 1]).marker, find(ids[i]).marker, 'car').length >= 2, ids[i]);
    }
  }
  for (const mode of ['walk', 'cycle', 'car']) {
    assert.ok(campus.route(home, find('library').marker, mode).length > 1, mode);
  }
});

test('each travel mode moves, brakes and switches to an animated avatar', () => {
  const player = new Player(new THREE.Scene(), home);
  const distance = new Map();
  for (const mode of Object.keys(modes)) {
    player.setMode(mode);
    player.moveTo(home);
    const before = player.travel;
    for (let frame = 0; frame < 75; frame++) player.update(.016, { forward: true }, campus);
    distance.set(mode, player.travel - before);
    assert.ok(player.travel > before);
    assert.equal(player.assets[mode].node.visible, true);
    for (let frame = 0; frame < 65; frame++) player.update(.016, { brake: true }, campus);
    assert.equal(player.speed, 0);
  }
  assert.ok(distance.get('car') > distance.get('cycle'));
  assert.ok(distance.get('cycle') > distance.get('walk'));
});

test('solid footprints stop the player and keep walkway access', () => {
  const tree = campus.roundabout;
  assert.ok(campus.blocked(tree.x, tree.z));
  assert.equal(campus.blocked(home.x, home.z), false);
  const start = { x: tree.x, z: tree.z + tree.radius + 2, yaw: 0 };
  const player = new Player(new THREE.Scene(), start);
  player.setMode('walk');
  for (let frame = 0; frame < 170; frame++) player.update(.016, { forward: true, boost: true }, campus);
  assert.ok(Math.hypot(player.x - tree.x, player.z - tree.z) >= tree.radius + modes.walk.radius - .03);
});

test('builds and updates the 3D scene with the shipped geometry', () => {
  for (const { meshes } of models) for (const mesh of meshes) {
    assert.ok(mesh.position + mesh.count * 12 <= binary.byteLength);
    assert.ok(mesh.normal + mesh.count * 3 <= binary.byteLength);
    assert.ok(mesh.index + mesh.length * (mesh.wide ? 4 : 2) <= binary.byteLength);
  }
  const world = new World({ clientWidth: 1280, clientHeight: 720 }, null, campus, models, binary);
  const player = new Player(world.scene, home);
  const marker = find('brain').marker;
  world.setMarker(marker);
  assert.equal(world.setLight(2), 'Blue hour');
  world.draw(player, { type: 'chase', orbit: 0, pitch: 0 }, 1, .016, true);
  assert.equal(world.renderer.frames, 1);
  assert.ok(world.scene.getObjectByName('Brain Tree'));
  assert.ok(world.screenPosition(marker.x, 5, marker.z));
});