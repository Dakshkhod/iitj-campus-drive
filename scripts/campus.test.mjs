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
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {}, fillRect() {}, createRadialGradient: () => ({ addColorStop() {} }),
      beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}
    })
  })
};
const { Player, modes, defaultProfile, characterOptions } = await import('../dist/js/player.js');
const { World } = await import('../dist/js/scene.js');
const { StreetFleet } = await import('../dist/js/street.js');
const { Students } = await import('../dist/js/students.js');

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
  assert.ok(campus.crossings.length >= 6);
  assert.ok(campus.roads.some(road => road.props.osm_id === '1541337084'));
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
  for (const mode of ['walk', 'cycle', 'scooter', 'car']) {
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
  assert.ok(distance.get('car') > distance.get('scooter'));
  assert.ok(distance.get('scooter') > distance.get('cycle'));
  assert.ok(distance.get('cycle') > distance.get('walk'));
  assert.ok(modes.walk.speed >= 3.2 && modes.cycle.speed >= 11 && modes.scooter.speed >= 18 && modes.car.speed >= 23);
});

test('parked campus vehicles can be entered, parked, and picked up again', () => {
  const scene = new THREE.Scene();
  const fleet = new StreetFleet(scene, campus, home, 42);
  const player = new Player(scene, fleet.startOnFoot(home));
  assert.equal(player.mode, 'walk');
  assert.ok(fleet.vehicles.filter(ride => ride.mode === 'scooter').length >= 10);
  for (const place of ['LHC', 'Hostel B1', 'Dept. CSE']) {
    assert.ok(fleet.vehicles.some(ride => ride.place === place && ride.mode === 'cycle'), place);
  }

  const car = fleet.nearby(player);
  assert.equal(car.mode, 'car');
  const remoteCycle = fleet.vehicles.find(ride => ride.mode === 'cycle' && ride.place === 'LHC');
  assert.equal(fleet.board(remoteCycle, player), false);
  assert.equal(fleet.board(car, player), true);
  assert.equal(player.mode, 'car');
  player.speed = 7;
  assert.equal(fleet.exit(player), false);
  player.speed = 0;
  assert.equal(fleet.exit(player), true);
  assert.equal(player.mode, 'walk');
  assert.equal(fleet.nearby(player), car);
  assert.equal(fleet.board(car, player), true);
  assert.equal(player.mode, 'car');
  assert.equal(fleet.exit(player), true);

  for (const mode of ['cycle', 'scooter']) {
    const ride = fleet.vehicles.find(entry => entry.mode === mode && entry.place === 'LHC');
    assert.ok(ride);
    player.moveTo(fleet.findExit(ride));
    assert.equal(fleet.board(ride, player), true);
    assert.equal(player.mode, mode);
    fleet.update(player);
    assert.equal(fleet.exit(player), true);
  }
});

test('walking follows the camera and vehicle steering responds to motion and speed', () => {
  const flat = { surface: () => ({ name: 'ROAD' }), inside: () => true, blocked: () => false };
  const player = new Player(new THREE.Scene(), { x: 0, z: 0, yaw: 0 });
  for (let i = 0; i < 30; i++) player.update(.02, { right: true, walkHeading: 0 }, flat);
  assert.ok(player.x > .6);
  assert.ok(Math.abs(player.z) < .001);
  for (const mode of ['cycle', 'scooter', 'car']) {
    player.setMode(mode);
    player.moveTo({ x: 0, z: 0, yaw: 0 });
    player.update(.016, { right: true }, flat);
    assert.equal(player.yaw, 0);
    for (let i = 0; i < 48; i++) player.update(.02, { right: true, forward: true }, flat);
    assert.ok(player.yaw > .18);
    const before = player.speed;
    player.update(.02, { back: true }, flat);
    assert.ok(player.speed > 0 && player.speed < before);
    for (let i = 0; i < 65; i++) player.update(.02, { back: true }, flat);
    assert.ok(player.speed < 0);
  }
});

test('adult student groups occupy campus routes and night-only pairs appear after dark', () => {
  const scene = new THREE.Scene();
  const students = new Students(scene, campus, home, 42);
  assert.ok(students.groups.some(group => group.behavior === 'class' && group.length > 100));
  assert.ok(students.groups.some(group => group.behavior === 'tea'));
  assert.ok(students.groups.some(group => group.behavior === 'play'));
  const couple = students.groups.find(group => group.nightOnly);
  assert.ok(couple);
  students.update(.016, couple.point, false);
  assert.ok(!students.active.includes(couple));
  students.update(.016, couple.point, true);
  assert.ok(students.active.includes(couple));
  assert.ok(couple.members.every(member => member.mesh?.node.visible));
  students.update(.016, couple.point, false);
  assert.ok(couple.members.every(member => !member.mesh.node.visible));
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
  assert.equal(world.setLight(3), 'Night');
  assert.equal(world.night, true);
  world.draw(player, { type: 'chase', orbit: 0, pitch: 0 }, 1, .016, true);
  assert.equal(world.renderer.frames, 1);
  assert.ok(world.scene.getObjectByName('Brain Tree'));
  assert.ok(world.screenPosition(marker.x, 5, marker.z));

  player.setMode('scooter');
  player.moveTo(home);
  player.speed = 18;
  player.yaw = home.yaw + .75;
  const startFov = world.camera.fov;
  for (let frame = 0; frame < 12; frame++) world.draw(player, { type: 'chase', orbit: 0, pitch: 0 }, 1 + frame * .016, .016);
  assert.ok(world.chaseYaw > home.yaw && world.chaseYaw < player.yaw);
  assert.ok(world.camera.fov > startFov);

  const girlProfile = { ...defaultProfile('girl'), outfit: 'kurti', bottomStyle: 'skirt', hairStyle: 'braids', eyewear: 'shades' };
  player.setMode('walk');
  player.setProfile(girlProfile);
  assert.equal(player.profile.gender, 'girl');
  assert.equal(player.profile.hairStyle, 'braids');
  assert.equal(player.profile.bottomStyle, 'skirt');
  player.setEmote('hug');
  player.update(.016, {}, campus);
  assert.ok(player.assets.walk.arms[0].rotation.x > .8 && player.assets.walk.arms[0].userData.forearm.rotation.x > .5);
  player.setEmote('highfive');
  player.update(.016, {}, campus);
  assert.ok(player.assets.walk.arms[1].rotation.x > 1.0 && player.assets.walk.arms[1].userData.forearm.rotation.x > .5);
  player.setMode('scooter');
  player.update(.016, { forward: true, right: true }, campus);
  assert.ok(player.assets.scooter.rider.arms[0].rotation.x > .7);
  assert.ok(player.assets.scooter.rider.legs[0].leg.rotation.x > .7 && player.assets.scooter.rider.legs[0].knee.rotation.x < -.7);
  player.setMode('cycle');
  player.update(.016, { forward: true }, campus);
  assert.ok(player.assets.cycle.rider.arms[0].rotation.x > .7);
  assert.ok(player.assets.cycle.rider.legs[0].leg.rotation.x > .2 && player.assets.cycle.rider.legs[0].knee.rotation.x < -.4);
  player.setMode('walk');
  for (const gesture of ['pillion', 'cycle-pillion', 'car-seat']) {
    player.gesture = gesture;
    player.sync(0, 0, null);
    assert.ok(player.assets.walk.legs[0].leg.rotation.x > .7 && player.assets.walk.legs[0].knee.rotation.x < -.9);
    assert.ok(player.assets.walk.arms[0].rotation.x > .5 && player.assets.walk.arms[0].userData.forearm.rotation.x > .3);
  }
  player.gesture = null;
  world.drawPreview(player, .3, 1);
  assert.ok(characterOptions.boyHair.includes('quiff') && characterOptions.girlHair.includes('waves'));
  assert.ok(world.scene.getObjectByName('Shamiyana Diner'));
});

test('makes all 8 Shamiyana stores, pipe pods, and East-stair rooftop accessible with curated menus', () => {
  const layout = campus.shamiyana;
  assert.ok(layout && layout.stores.length === 8);
  assert.equal(layout.stores.some(s => s.id === '1412504068'), false, 'West berm 1412504068 must have pods, not a stall');
  for (const store of layout.stores) {
    assert.ok(store.items.length >= 5, store.name);
    for (const item of store.items) {
      assert.ok(item.price > 0 && ['tea', 'coffee', 'snack'].includes(item.prop), item.name);
    }
    const [bx, bz] = store.insideBayPoint;
    assert.equal(campus.blocked(bx, bz, .32, 0), false, store.name + ' bay should be walkable');
    assert.equal(campus.blocked(store.center[0], store.center[1], .28, 0), true, store.name + ' kitchen core should block');
    const hit = layout.nearestStore(bx, bz, 4.2, 0);
    assert.equal(hit?.store.id, store.id, store.name + ' counter prompt match');
  }
  assert.equal(layout.pods.length, 5);
  for (const pod of layout.pods) {
    assert.equal(campus.blocked(pod.cx, pod.cz, .28, 0), false, pod.name + ' interior should be walkable');
  }

  // Test Amritsari Kulcha East-end exterior staircase climbing (NE -> South -> SE landing -> Rooftop)
  const kulcha = layout.stores.find(s => s.hasRooftop);
  assert.ok(kulcha);
  const stairMidV = (kulcha.stair.startV + kulcha.stair.endV) / 2;
  const midX = kulcha.center[0] + kulcha.t[0] * kulcha.stair.sideU + kulcha.n[0] * stairMidV;
  const midZ = kulcha.center[1] + kulcha.t[1] * kulcha.stair.sideU + kulcha.n[1] * stairMidV;
  const midY = campus.elevation(midX, midZ, 0);
  assert.ok(midY > 1.0 && midY < 2.5);
  const topV = kulcha.stair.endV - .3;
  const topX = kulcha.center[0] + kulcha.t[0] * kulcha.stair.sideU + kulcha.n[0] * topV;
  const topZ = kulcha.center[1] + kulcha.t[1] * kulcha.stair.sideU + kulcha.n[1] * topV;
  const topY = campus.elevation(topX, topZ, midY);
  assert.equal(topY, kulcha.height);
  assert.equal(campus.blocked(topX, topZ, .32, topY), false);
  assert.equal(campus.elevation(kulcha.center[0], kulcha.center[1], topY), kulcha.height);
  assert.equal(campus.blocked(kulcha.center[0], kulcha.center[1], .32, kulcha.height), false);

  // Test handheld tea/coffee/snack props stay active while strolling on foot
  const drinker = new Player(new THREE.Scene(), { x: -50, z: -458, yaw: 0 });
  for (const kind of ['tea', 'coffee', 'snack']) {
    drinker.setEmote(kind);
    drinker.update(.016, { forward: true }, campus);
    assert.equal(drinker.emote, kind);
    assert.equal(drinker.assets.walk.props[kind].visible, true);
  }
});