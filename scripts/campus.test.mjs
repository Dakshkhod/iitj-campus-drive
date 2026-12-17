import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { Campus } from '../dist/js/campus.js';
import { pointInPolygon, project, unproject } from '../dist/js/geo.js';

const readData = name => readFileSync(new URL('../dist/data/' + name, import.meta.url));
const details = JSON.parse(readData('campus-details.json'));
const footprints = JSON.parse(readData('footprints.json'));
const campus = new Campus(JSON.parse(readData('campus.json')), details, footprints);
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
const { Player, modes, defaultProfile, normalizeProfile, characterOptions, makeStudent, animateStudent, disposeStudent, randomProfile } = await import('../dist/js/player.js');
const { RpDirector } = await import('../dist/js/rp-scenes.js');
const { sanitizePose } = await import('../dist/js/protocol.js');
const { World, planModelFacades, realWorldPhase } = await import('../dist/js/scene.js');
const { StreetFleet } = await import('../dist/js/street.js');
const { Students } = await import('../dist/js/students.js');
const { Wildlife } = await import('../dist/js/animals.js');
const { CAREERS, buildJobUniformProfile, careerTier, claimEligibleContracts, createCareerShift, createCommunityServiceTask, defaultLifeState, ensureDailyContracts, karmaStanding, skillBonusSummary } = await import('../dist/js/campus-life.js');
const { SecurityForce } = await import('../dist/js/security.js');
const { Multiplayer } = await import('../dist/js/multiplayer.js');
const { buildVegetation } = await import('../dist/js/vegetation.js');
const { footprintBounds, footprintHits } = await import('../dist/js/footprint.js');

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

test('keeps trees, shrubs and grass off sports pitches, courts, tracks and car parks', () => {
  const vegetation = buildVegetation(new THREE.Scene(), campus);
  const playing = [
    ...campus.greens.filter(({ props }) => props.g === 'pitch'),
    ...campus.areas.filter(({ props }) => props.category === 'sports' || ['pitch', 'track', 'parking'].includes(props.area_type))
  ];
  assert.ok(playing.length >= 25);
  let planted = 0;
  for (const [species, points] of Object.entries(vegetation.placed)) {
    for (const [x, z] of points) {
      planted++;
      const field = playing.find(({ rings }) => pointInPolygon(x, z, rings));
      assert.equal(field, undefined, species + ' planted on ' + (field?.props.name || field?.props.g));
    }
  }
  assert.ok(planted > 1000);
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

test('spawns identical default fleet across players and syncs remote drive/park coordinates', () => {
  const fleetA = new StreetFleet(new THREE.Scene(), campus, home);
  const fleetB = new StreetFleet(new THREE.Scene(), campus, home);
  assert.equal(fleetA.vehicles.length, fleetB.vehicles.length);
  for (let i = 0; i < Math.min(12, fleetA.vehicles.length); i++) {
    assert.equal(fleetA.vehicles[i].id, fleetB.vehicles[i].id);
    assert.equal(fleetA.vehicles[i].x, fleetB.vehicles[i].x);
    assert.equal(fleetA.vehicles[i].z, fleetB.vehicles[i].z);
  }
  const starterB = fleetB.vehicles[0];
  fleetB.update({ x: starterB.x, z: starterB.z });
  assert.equal(starterB.mesh.visible, true);
  fleetB.applyRemoteVehicle({ id: 'vehicle-0', action: 'b', x: 10, z: 20, yaw: 1.2, driverId: 'web-a' });
  assert.equal(starterB.driverId, 'web-a');
  assert.equal(starterB.mesh.visible, false, 'parked mesh hides once remote driver boards');
  assert.equal(fleetB.nearby({ x: 10, z: 20 }), null);
  fleetB.applyRemoteVehicle({ id: 'vehicle-0', action: 'p', x: 55, z: 75, yaw: .5, driverId: 'web-a' });
  assert.equal(starterB.driverId, null);
  fleetB.update({ x: 55, z: 75 });
  assert.equal(starterB.mesh.visible, true, 'parked car appears at remote player drop-off spot');
  assert.equal(starterB.x, 55);
  assert.equal(starterB.z, 75);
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
  // Students are built one per frame ahead of time, so a group shows up within a few frames.
  for (let frame = 0; frame < 20 && !students.active.includes(couple); frame++) students.update(.3, couple.point, true);
  assert.ok(students.active.includes(couple));
  assert.ok(couple.members.every(member => member.mesh?.node.visible));
  const [m0, m1] = couple.members.map(m => m.mesh.node.position);
  assert.ok(Math.hypot(m0.x - couple.point.x, m0.z - couple.point.z) < 8, 'NPC student stayed at group site rather than origin');
  assert.ok(Math.hypot(m0.x - m1.x, m0.z - m1.z) > .2, 'paired NPC students do not overlap at same coordinates');
  students.update(.016, couple.point, false);
  assert.ok(couple.members.every(member => !member.mesh.node.visible));
});

test('a car driven into a wall while steering never gets wedged and can always reverse out', () => {
  // Hostel B1's long wall: approached at an angle and pushed with the wheel turned hard, the car used to
  // swing its nose or tail into the wall and end up unable to move either way.
  const ring = campus.buildings.find(({ props }) => props.name === 'Hostel B1').rings[0];
  const [ax, az] = ring[4], [bx, bz] = ring[5];
  const length = Math.hypot(bx - ax, bz - az);
  let cases = 0;
  for (const t of [.15, .5, .85]) for (const tilt of [-.5, .5]) for (const turn of [-1, 1]) {
    const mx = ax + (bx - ax) * t, mz = az + (bz - az) * t;
    let nx = -(bz - az) / length, nz = (bx - ax) / length;
    if (campus.blocked(mx + nx * 3, mz + nz * 3, .5)) { nx = -nx; nz = -nz; }
    const x = mx + nx * 8, z = mz + nz * 8, yaw = Math.atan2(-nx, nz) + tilt;
    const player = new Player(new THREE.Scene(), { x, z, yaw });
    player.setMode('car');
    Object.assign(player, { x, z, yaw, speed: 0, steer: 0, yawRate: 0, slip: 0 });
    for (let frame = 0; frame < 90; frame++) player.update(.016, { forward: true }, campus);
    for (let frame = 0; frame < 200; frame++) player.update(.016, { forward: true, right: turn > 0, left: turn < 0 }, campus);
    for (let frame = 0; frame < 60; frame++) player.update(.016, { brake: true }, campus);
    const travelled = player.travel;
    for (let frame = 0; frame < 180; frame++) player.update(.016, { back: true }, campus);
    const backed = player.travel - travelled;
    assert.ok(backed > 2, 'wedged at t ' + t + ' tilt ' + tilt + ' turn ' + turn + ' (reversed ' + backed.toFixed(2) + ' m)');
    cases++;
  }
  assert.equal(cases, 12);
});

test('3D building models collide where they are drawn, not where the map outline says', () => {
  let checked = 0, mismatched = 0;
  for (const fp of footprints) {
    if (/^berm-/.test(fp.id) || !fp.replaces.length) continue;
    const [left, top, right, bottom] = footprintBounds(fp);
    for (let z = top - 5; z < bottom + 5; z += 1.3) for (let x = left - 5; x < right + 5; x += 1.3) {
      const solid = footprintHits(fp, x, z, .01);
      // Another building, the roundabout or a berm may stand right next to this one; only count cells
      // where the model alone decides.
      const others = footprints.some(other => other !== fp && footprintHits(other, x, z, .01));
      if (others) continue;
      checked++;
      if (campus.blocked(x, z, .01) !== solid) mismatched++;
    }
  }
  assert.ok(checked > 10000);
  // Map-only obstacles (berms, the roundabout, plain buildings) can overlap a model's margin slightly.
  assert.ok(mismatched / checked < .01, mismatched + ' of ' + checked + ' sample points disagree with the models');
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

test('the packed models the game downloads match the models', async () => {
  // Stale after a model changes: run npm run pack-models.
  const { packModels, unpackModels } = await import('../dist/js/modelpack.js');
  const shipped = readData('models-packed.bin');
  assert.ok(Buffer.from(packModels(models, binary)).equals(shipped));
  const unpacked = unpackModels(models, shipped.buffer.slice(shipped.byteOffset, shipped.byteOffset + shipped.byteLength));
  for (const mesh of models.flatMap(model => model.meshes)) {
    const a = new Float32Array(binary, mesh.position, mesh.count * 3), b = new Float32Array(unpacked, mesh.position, mesh.count * 3);
    for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - b[i]) <= .0006);
    assert.deepEqual(new Int8Array(unpacked, mesh.normal, mesh.count * 3), new Int8Array(binary, mesh.normal, mesh.count * 3));
    const Index = mesh.wide ? Uint32Array : Uint16Array;
    assert.deepEqual(new Index(unpacked, mesh.index, mesh.length), new Index(binary, mesh.index, mesh.length));
  }
});

test('the shipped window layouts match the models', () => {
  // Stale after a model changes: run npm run facades.
  assert.deepEqual(planModelFacades(models, binary), JSON.parse(readData('facades.json')));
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
  world.setDayPhase(.25);
  assert.equal(world.night, false);
  world.setDayPhase(.75);
  assert.equal(world.night, true);
  world.setDayPhase(.02);
  assert.equal(world.night, false);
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
  // Poses cross-fade over about a fifth of a second, so let each one settle before checking it.
  const settle = () => { for (let i = 0; i < 24; i++) player.update(.016, {}, campus); };
  player.setEmote('hug');
  settle();
  assert.ok(player.assets.walk.arms[0].rotation.x > .8 && player.assets.walk.arms[0].userData.forearm.rotation.x > .5);
  player.setEmote('highfive');
  settle();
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
    for (let i = 0; i < 24; i++) player.sync(0, 0, null);
    assert.ok(player.assets.walk.legs[0].leg.rotation.x > .7 && player.assets.walk.legs[0].knee.rotation.x < -.9);
    assert.ok(player.assets.walk.arms[0].rotation.x > .5 && player.assets.walk.arms[0].userData.forearm.rotation.x > .3);
  }
  player.gesture = null;
  world.drawPreview(player, .3, 1);
  assert.ok(characterOptions.boyHair.includes('quiff') && characterOptions.girlHair.includes('waves'));
  // The diner is far from the start, so it is built just after the game opens.
  assert.ok(!world.scene.getObjectByName('Shamiyana Diner'));
  while (world.finishBuilding());
  assert.ok(world.scene.getObjectByName('Shamiyana Diner'));

  // Entering a building portal swaps its opaque exterior model out and mounts the furnished interior across verified landmarks
  for (const idCheck of ['773563507', '603120869', '765972769', '1266941057', '773587402', '1266941055', '1266941054']) {
    const portal = campus.interiors.portals.find(p => p.id === idCheck);
    assert.ok(portal, 'missing portal ' + idCheck);
    campus.enterInterior(portal);
    world.enterBuilding(portal);
    assert.ok(world.interiors.activeGroup, portal.name + ' interior mounted');
    const ext = world.modelByBuilding.get(String(portal.id));
    // Buildings are drawn through a merged mesh per district; the original only shows while a
    // neighbour is entered. Either way, what counts is whether the exterior is drawn.
    const drawn = model => model.userData.mergedCell ? model.visible || model.userData.mergedCell.group.visible : model.visible;
    if (ext) assert.equal(drawn(ext), false, portal.name + ' exterior hidden while inside');
    if (ext?.userData.mergedCell) {
      const others = ext.userData.mergedCell.members.filter(model => model !== ext);
      assert.ok(others.every(model => model.visible), portal.name + ' neighbours stay visible while inside');
    }
    campus.exitInterior();
    world.exitBuilding();
    assert.equal(world.interiors.activeGroup, null, portal.name + ' interior unmounted on exit');
    if (ext) assert.equal(drawn(ext), true, portal.name + ' exterior restored on exit');
  }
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
    assert.ok(pod.nx > 0.5, pod.name + ' opening must face ESE into Shamiyana courtyard');
    assert.equal(campus.blocked(pod.cx, pod.cz, .28, 0), false, pod.name + ' interior center should be walkable');
    assert.equal(campus.blocked(pod.cx - pod.nx * 1.25, pod.cz - pod.nz * 1.25, .28, 0), true, pod.name + ' closed rear berm should block');
    assert.equal(campus.blocked(pod.entry[0], pod.entry[1], .28, 0), false, pod.name + ' entry should be walkable');
  }

  // East Shamiyana alley between Amritsari Kulcha East stairs and Zorko / Patiyala Chicken must stay wide open (>= 2.0m)
  const kulchaEastGapWalk = [];
  for (let z = -454.5; z <= -449.5; z += 0.5) {
    let openX = null;
    for (let x = -46.5; x <= -40.5; x += 0.25) {
      if (!campus.blocked(x, z, .32, 0)) { openX = x; break; }
    }
    kulchaEastGapWalk.push({ z, openX });
    assert.notEqual(openX, null, 'East alley blocked at z=' + z);
  }
  assert.ok(kulchaEastGapWalk.length >= 10);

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
test('populates and moves campus wildlife without entering buildings', () => {
  const scene = new THREE.Scene();
  const wildlife = new Wildlife(scene, campus, 9);
  const kinds = {};
  for (const animal of wildlife.animals) kinds[animal.kind] = (kinds[animal.kind] || 0) + 1;
  for (const kind of ['deer', 'hare', 'cat', 'peafowl']) assert.ok(kinds[kind] > 3, kind + ' count ' + kinds[kind]);
  // March a walking player through a herd: nearby animals must bolt, and nobody may end up inside an obstacle.
  const deer = wildlife.animals.find(animal => animal.kind === 'deer');
  const player = { x: deer.x + 4, z: deer.z, mode: 'walk' };
  for (let frame = 0; frame < 600; frame++) wildlife.update(1 / 30, player, frame / 30);
  assert.ok(Math.hypot(deer.x - player.x, deer.z - player.z) > 10);
  for (const animal of wildlife.animals) {
    assert.ok(Number.isFinite(animal.x) && Number.isFinite(animal.z));
    assert.ok(!campus.blocked(animal.x, animal.z, 0), animal.kind + ' inside an obstacle');
  }
});

test('exposes only verified open walk-in venues (including New Tapri) and 7 landmark portals while keeping unverified buildings inaccessible', () => {
  const { openVenues, portals, bermKiosks, nearbyOpenVenue, nearbyPortal, nearExitDoor, inVenueClearing } = campus.interiors;
  assert.equal(openVenues.length, 5);
  assert.equal(bermKiosks.length, 0);
  assert.equal(portals.length, 7);
  for (const venue of openVenues) {
    assert.equal(campus.blocked(venue.counterPoint[0], venue.counterPoint[1], .28, 0), false, venue.name + ' counter blocked');
    const hit = nearbyOpenVenue(venue.counterPoint[0], venue.counterPoint[1], 4.6);
    assert.equal(hit?.venue.id, venue.id, venue.name + ' nearbyOpenVenue match');
  }
  const newTapri = openVenues.find(v => v.id === '1419313453');
  assert.ok(newTapri && newTapri.items.length >= 6);
  assert.equal(inVenueClearing(newTapri.counterPoint[0], newTapri.counterPoint[1], 0), true);
  assert.equal(campus.blocked(newTapri.center[0], newTapri.center[1], .28, 0), true, 'New Tapri enclosed kiosk blocks');
  for (const blockedId of ['603118184', '773563512', '765972767', '1516539950', '773690911', '1419313442', '1521877038', '1417522082']) {
    assert.equal(portals.some(p => p.id === blockedId), false, blockedId + ' must not have an entry portal');
    assert.equal(openVenues.some(v => v.id === blockedId), false, blockedId + ' must not be an open venue');
  }
  for (const portal of portals) {
    assert.equal(campus.blocked(portal.doorOut[0], portal.doorOut[1], .28, 0), false, portal.name + ' doorOut blocked');
    assert.ok(nearbyPortal(portal.doorOut[0], portal.doorOut[1], 4.8)?.portal.id === portal.id, portal.name + ' nearbyPortal match');
    campus.enterInterior(portal);
    assert.equal(campus.activeInterior, portal);
    assert.equal(campus.blocked(portal.doorIn[0], portal.doorIn[1], .28, 0), false, portal.name + ' doorIn blocked');
    assert.equal(campus.blocked(portal.center[0], portal.center[1], .28, 0), false, portal.name + ' center blocked');
    assert.equal(nearExitDoor(portal, portal.doorIn[0], portal.doorIn[1], 3.8), true, portal.name + ' nearExitDoor check');
    campus.exitInterior();
    assert.equal(campus.activeInterior, null);
  }
});

test('gives blank landmark walls windows and closes the campus wall beside the temple road', () => {
  // Every footprint a model replaces is drawn by that model.
  for (const model of models) if (model.replaces.length) assert.ok(model.meshes.length, model.id + ' is empty');
  const world = new World({ clientWidth: 1280, clientHeight: 720 }, null, campus, models, binary);
  for (const name of ['Library', 'Computer Centre', 'Dept. Maths']) {
    const model = world.scene.getObjectByName(name);
    const glazing = model.children.filter(child => child.material === world.facades.glass || child.material === world.facades.lit);
    assert.ok(glazing.reduce((total, mesh) => total + mesh.geometry.attributes.position.count, 0) > 300, name + ' has windows');
  }
  // Hostels already model their own windows and are left as they are.
  assert.ok(!world.scene.getObjectByName('Hostel B1').children.some(child => child.material === world.facades.detail));

  const nearestWall = (lng, lat) => {
    const [x, z] = project([lng, lat]);
    return Math.min(...world.boundary.pieces.map(({ a, b }) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
    }));
  };
  assert.ok(world.boundary.pieces.length > 1000);
  assert.ok(nearestWall(73.12425, 26.47981) < 3, 'wall closed where the temple-side service road met the highway');
  assert.ok(nearestWall(73.11552, 26.46648) > 4, 'main gate stays open');
  const [x, z] = project([73.12425, 26.47981]);
  assert.ok([[0, 0], [1.5, 0], [0, 1.5], [-1.5, 0], [0, -1.5]].some(([dx, dz]) => world.boundary.collides(x + dx, z + dz, .4)));
  const service = campus.roads.find(road => String(road.props.osm_id) === '767907669');
  const [, lat] = unproject(...service.points.at(-1));
  assert.ok(lat < 26.4799, 'service road stops at the perimeter road');
});

test('supports facial hair profiles and runs GTA-RP combat, romance, and carry animations cleanly', () => {
  assert.deepEqual(characterOptions.beards, ['none', 'stubble', 'beard', 'mustache']);
  const scene = new THREE.Scene();
  const actor = new Player(scene, home, { ...defaultProfile('boy'), beard: 'beard', outfit: 'hoodie' });
  actor.setMode('walk');
  actor.assets.walk.node.traverse(node => {
    if (!node.isMesh) return;
    const pos = node.geometry?.attributes?.position;
    assert.ok(pos && pos.count > 0, 'mesh must have vertices');
    for (let i = 0; i < Math.min(pos.count, 30); i++) {
      assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)));
    }
  });
  for (const emote of ['kiss', 'propose', 'punch', 'kick', 'slap', 'hit', 'ko']) {
    actor.gesture = null;
    actor.setEmote(emote);
    actor.emoteBeat = .45;
    actor.sync(0, 0, null);
    assert.equal(actor.emote, emote);
    assert.ok(Number.isFinite(actor.assets.walk.node.position.y));
  }
  // Verify propose kneel foot rests cleanly on ground & carry-host hand sits clear of carried pelvis
  actor.gesture = null;
  actor.setEmote('propose');
  actor.emoteBeat = .6;
  actor.sync(0, 0, null);
  actor.blendFrom = null;
  actor.sync(0, 0, null);
  actor.root.updateMatrixWorld(true);
  const propSole = new THREE.Vector3(0, -.473, -.02).applyMatrix4(actor.assets.walk.legs[0].knee.matrixWorld);
  assert.ok(propSole.y > -.02 && propSole.y < .06, 'propose supporting shoe stays grounded (' + propSole.y + ')');

  actor.setEmote('none');
  actor.gesture = 'carry-host';
  actor.sync(0, 0, null);
  actor.blendFrom = null;
  actor.sync(0, 0, null);
  actor.root.updateMatrixWorld(true);
  const carryHand = actor.assets.walk.node.worldToLocal(
    new THREE.Vector3(0, -.24, 0).applyMatrix4(actor.assets.walk.arms[1].userData.forearm.matrixWorld)
  );
  assert.ok(carryHand.y < 1.12 && carryHand.z < -.25, 'carry-host hand wraps around front of knees below pelvis (' + carryHand.y.toFixed(3) + ',' + carryHand.z.toFixed(3) + ')');

  // Verify realWorldPhase maps local wall-clock night/day accurately
  const atHour = (h, m = 0) => new Date(2026, 11, 13, h, m, 0);
  const noon = realWorldPhase(atHour(12, 30));
  const lateNight = realWorldPhase(atHour(22, 15));
  const earlyAm = realWorldPhase(atHour(2, 0));
  assert.ok(noon >= .1 && noon <= .45, 'noon maps to daylight phase');
  assert.ok(lateNight >= .67 && lateNight <= .93, '10:15 PM maps to night phase');
  assert.ok(earlyAm >= .67 && earlyAm <= .93, '2:00 AM maps to night phase');

  // Verify punch and kick remain active while walking/sprinting
  for (const melee of ['punch', 'kick', 'slap']) {
    actor.gesture = null;
    actor.setMode('walk');
    actor.moveTo({ x: 0, z: 0, yaw: 0 });
    actor.setEmote(melee);
    for (let f = 0; f < 10; f++) actor.update(.02, { forward: true, boost: true }, campus);
    assert.equal(actor.emote, melee, melee + ' stays active while sprinting');
    assert.ok(actor.speed > 1, 'player maintains running speed during ' + melee);
  }
  actor.setEmote('none');
  for (const gesture of ['carry-host', 'carry-back', 'carried-shoulder', 'piggyback']) {
    actor.gesture = gesture;
    actor.emoteBeat = .5;
    actor.sync(0, .1, null);
    assert.ok(Number.isFinite(actor.assets.walk.node.position.y));
  }
  for (const g of ['boy', 'girl']) {
    const hairs = g === 'boy' ? characterOptions.boyHair : characterOptions.girlHair;
    const bottoms = g === 'boy' ? characterOptions.boyBottoms : characterOptions.girlBottoms;
    for (let i = 0; i < 4; i++) {
      actor.setProfile({
        ...defaultProfile(g),
        outfit: characterOptions.outfits[i],
        hairStyle: hairs[i],
        bottomStyle: bottoms[i % bottoms.length],
        beard: g === 'boy' ? characterOptions.beards[i] : 'none',
        eyewear: characterOptions.eyewear[i % characterOptions.eyewear.length]
      });
      actor.sync(0, 0, null);
      assert.ok(actor.assets.walk.node.children.length > 0);
    }
  }
});

test('simulates multi-stage college career shifts, tier promotions, and daily contracts', () => {
  const life = defaultLifeState();
  for (const job of CAREERS) {
    const shift = createCareerShift(job.id, campus, life, home);
    assert.ok(shift && !shift.error, job.id + ' shift created');
    assert.ok(shift.stages.length >= 3, job.id + ' has >= 3 stages');
    for (const stage of shift.stages) {
      assert.ok(campus.inside(stage.stop.marker.x, stage.stop.marker.z), job.id + ' stage inside campus: ' + stage.stop.name);
      assert.equal(campus.blocked(stage.stop.marker.x, stage.stop.marker.z, .5), false, job.id + ' stop reachable');
    }
  }
  assert.equal(careerTier(0).title, 'Intern');
  assert.equal(careerTier(120).title, 'Junior');
  assert.equal(careerTier(650).title, 'Lead');

  // Cadet requires clean record and non-negative karma.
  life.record.unpaidFines = 120;
  const blockedCadet = createCareerShift('cadet', campus, life, home);
  assert.ok(blockedCadet.error);

  life.contracts.shifts = 2;
  life.contracts.cleanShifts = 1;
  life.contracts.depts = ['runner', 'ta'];
  const claimed = claimEligibleContracts(life);
  assert.equal(claimed.length, 3);
  assert.equal(claimEligibleContracts(life).length, 0);

  const svc = createCommunityServiceTask(campus);
  assert.ok(svc && campus.inside(svc.x, svc.z));

  // Jobs offer dedicated duty uniforms & service vehicles that cleanly apply and restore.
  const boyBase = defaultProfile('boy');
  const girlBase = defaultProfile('girl');
  for (const job of CAREERS) {
    assert.ok(job.dress?.label && job.vehicle?.mode && job.vehicle?.label, job.id + ' offers dress & vehicle');
    const uBoy = normalizeProfile(buildJobUniformProfile(boyBase, job.dress));
    const uGirl = normalizeProfile(buildJobUniformProfile(girlBase, job.dress));
    assert.equal(uBoy.hairStyle, boyBase.hairStyle);
    assert.equal(uGirl.hairStyle, girlBase.hairStyle);
    assert.equal(uGirl.top, job.dress.top);
    if (job.dress.bottomStyle === 'cargos') assert.equal(uGirl.bottomStyle, 'jeans');
  }

  const scene = new THREE.Scene();
  const fleet = new StreetFleet(scene, campus, home);
  const worker = new Player(scene, fleet.startOnFoot(home), boyBase);
  const medicShift = createCareerShift('medic', campus, defaultLifeState(), home);
  const startCount = fleet.vehicles.length;
  const ride = fleet.issueDutyVehicle(worker, medicShift.vehicle, home);
  assert.ok(ride && ride.duty && ride.localOnly);
  assert.equal(worker.mode, medicShift.vehicle.mode);
  assert.equal(worker.color, medicShift.vehicle.color);
  assert.equal(fleet.vehicles.length, startCount + 1);
  assert.equal(fleet.returnDutyVehicle(worker), true);
  assert.equal(worker.mode, 'walk');
  assert.equal(fleet.vehicles.length, startCount);
});

test('deploys uniformed campus security guards with violation detection, pursuit, invigilation, and hearing verdicts', () => {
  const scene = new THREE.Scene();
  const security = new SecurityForce(scene, campus, 12345);
  assert.ok(security.guards.length >= 6);
  const firstGuard = security.guards[0];
  assert.ok(campus.inside(firstGuard.x, firstGuard.z));

  // Driving fast on roads or across lawns / turf near a guard does not trigger violations.
  const lhcGuard = security.guards.find(g => g.post === 'LHC') || firstGuard;
  const roadSpot = campus.nearest(lhcGuard.x, lhcGuard.z, 'car', true);
  const fastRoad = security.update(.05, { x: roadSpot.x, z: roadSpot.z, speed: 18.0, mode: 'car' }, { night: false }, 10_000);
  assert.equal(fastRoad.violation, null, 'fast road driving does not trigger overspeeding');
  const lawnPoint = campus.areas.find(a => a.props?.area_type !== 'road')?.center || [lhcGuard.x + 12, lhcGuard.z + 12];
  const offroadDrive = security.update(.05, { x: lawnPoint[0], z: lawnPoint[1], speed: 14.0, mode: 'car' }, { night: false }, 12_000);
  assert.equal(offroadDrive.violation, null, 'driving vehicle on lawns / anywhere does not trigger a violation');

  const brawl = security.reportCombat({ x: lhcGuard.x + 1, z: lhcGuard.z + 1 }, null, 20_000);
  assert.ok(brawl, 'combat near guard/LHC triggers brawl citation');
  assert.ok(security.heat >= 1);

  // Guard pursues and catches slow player after grace window.
  const mockPlayer = { x: lhcGuard.x + 2, z: lhcGuard.z + 2, speed: 0, mode: 'walk' };
  let caught = null;
  for (let i = 0; i < 60 && !caught; i++) {
    const stepEv = security.update(.1, mockPlayer, { night: false }, 35_000 + i * 100);
    if (stepEv.caughtBy) caught = stepEv.caughtBy;
  }
  assert.ok(caught, 'pursuing guard catches player');
  assert.ok(caught.actor?.node.visible, 'guard 3D uniform actor built and visible');

  const life = defaultLifeState();
  const inv = security.buildInvigilationCase(caught, life, { name: 'Shamiyana & Tapri Runner' });
  assert.ok(inv.onSpotFine > 0 && inv.onSpotFine < inv.baseFine);

  const hearing = security.buildHearingCase(inv, life, 'Lv.2 Sophomore');
  const svcVerdict = security.resolveHearingChoice(hearing, 'service');
  assert.equal(svcVerdict.outcome, 'service');
  assert.ok(svcVerdict.fine < hearing.baseFine);
  const bustedVerdict = security.resolveHearingChoice(hearing, 'defy');
  assert.equal(bustedVerdict.outcome, 'busted');
});

test('renders remote peer avatars across campus distances and keeps active peers across brief pauses', () => {
  const prevCreate = globalThis.document.createElement;
  const prevRemove = globalThis.document.removeEventListener;
  globalThis.document.removeEventListener = () => {};
  globalThis.document.createElement = () => ({
    getContext: () => ({
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {}, fillRect() {}, createRadialGradient: () => ({ addColorStop() {} }),
      beginPath() {}, moveTo() {}, lineTo() {}, rect() {}, arc() {}, fill() {}, fillText() {}, stroke() {},
      measureText: () => ({ width: 50 })
    })
  });
  const scene = new THREE.Scene();
  const net = new Multiplayer(scene, Player, () => {});
  net.transport = 'cloud';
  net.session = { id: 'web-me', session: 'web-me', room: 'CAMPUS', name: 'Me', profile: defaultProfile('boy') };
  net.joinMeta = { room: 'CAMPUS', name: 'Me', profile: defaultProfile('boy') };
  net.emitBus = () => {};

  try {
    const farPose = { x: home.x + 600, z: home.z, yaw: 1.2, speed: 3, mode: 'car', color: 0x2b9aa0 };
    net.handleBusMessage({
      type: 'hello', id: 'web-far', name: 'FarFriend', profile: defaultProfile('girl'), pose: farPose
    });
    const peer = net.busPeers.get('web-far');
    peer.seen = 1000;
    net.tick(16_000, 0.016, { x: home.x, z: home.z, yaw: 0, speed: 0, mode: 'walk', profile: defaultProfile('boy') });
    const farState = net.peers.get('web-far');
    assert.ok(farState?.avatar, 'peer avatar instantiated at 600 m campus range');
    assert.equal(farState.avatar.root.visible, true, 'peer 600 m away remains visible');
    assert.equal(farState.avatar.mode, 'car');
    assert.equal(net.busPeers.has('web-far'), true, 'cloud peer survives 15 s pause without pruning');
  } finally {
    net.leave(false);
    globalThis.document.createElement = prevCreate;
    if (prevRemove === undefined) delete globalThis.document.removeEventListener;
    else globalThis.document.removeEventListener = prevRemove;
  }
});

test('supports daily contract resets, skill & rank RP scaling, surrender discounts, and melee guard filters', () => {
  const life = defaultLifeState({
    skills: { academics: 40, logistics: 40, engineering: 30, wellness: 50 },
    karma: 70,
    record: { unpaidFines: 200 },
    contracts: { dayKey: '2026-01-01', shifts: 2, cleanShifts: 1, depts: ['runner', 'ta'], claimed: ['c-shifts', 'c-clean', 'c-variety'] }
  });
  const reset = ensureDailyContracts(life, '2026-01-02');
  assert.equal(reset, true);
  assert.equal(life.contracts.dayKey, '2026-01-02');
  assert.equal(life.contracts.claimed.length, 0);

  const perks = skillBonusSummary(life);
  assert.equal(perks.academicsBonusCash, 40);
  assert.ok(perks.logisticsMult > 1.05 && perks.wellnessRegenMult > 1.3);
  assert.equal(karmaStanding(70).label, 'Model Citizen');
  assert.equal(karmaStanding(-40).label, 'Campus Outlaw');

  // Shifts expose varied multi-stage RP scenarios including skill/uniform choices.
  const taShift = createCareerShift('ta', campus, life, home);
  assert.ok(taShift.stages.filter(s => s.scenario).length >= 2, 'TA shift offers multiple scenario stops');
  const techShift = createCareerShift('tech', campus, life, home);
  assert.ok(techShift.stages.some(s => s.scenario?.choices.some(c => c.reqSkill === 'engineering')));

  // Security: solo shadowboxing away from guards/academic zones does not invent brawl heat;
  // forced evade bypasses cooldown, Checkpost surrender applies 25% discount, and Rank lifts hearing defense.
  const sec = new SecurityForce(new THREE.Scene(), campus, 999);
  const isolatedSpot = { x: home.x, z: home.z };
  assert.equal(sec.reportCombat(isolatedSpot, null, 10_000, { hitPeer: false }), null, 'solo swing far from guards causes no brawl citation');

  const guard = sec.guards.find(g => g.post === 'LHC') || sec.guards[0];
  assert.ok(sec.reportCombat({ x: guard.x + 1, z: guard.z + 1 }, null, 20_000, { hitPeer: false }), 'swing right next to guard flags brawl');
  const evade = sec.addViolation('evade', 'Bolted', 20_500, { force: true });
  assert.ok(evade && sec.heat >= 3, 'forced evade escalates wanted heat immediately');

  const surrender = sec.buildSurrenderSummary(life);
  assert.equal(surrender.hasCharges, true);
  assert.ok(surrender.surrenderFine > 0 && surrender.surrenderFine < surrender.activeFine, 'surrender applies 25% challan discount');

  const inv = sec.buildInvigilationCase(guard, life, taShift);
  const lowRank = sec.buildHearingCase(inv, life, 'Lv.1 Fresher');
  const highRank = sec.buildHearingCase(inv, life, 'Lv.5 Campus Legend');
  assert.ok(highRank.defenseOddsPct > lowRank.defenseOddsPct, 'higher student RP rank boosts DoSA defense credibility');
});

test('animates all roleplay task gestures, props, director cutscenes, and security citation state', () => {
  const rpEmotes = ['parcel', 'handoff', 'repair', 'treat', 'inspect', 'cleanup', 'study', 'badminton'];
  for (const emote of rpEmotes) {
    const clean = sanitizePose({ x: 0, z: 0, yaw: 0, speed: 0, mode: 'walk', emote });
    assert.ok(clean, `${emote} pose should sanitize cleanly`);
    assert.equal(clean.emote, emote, `${emote} is allowed in multiplayer pose sync`);
  }

  const propExpectation = {
    parcel: 'parcel',
    handoff: 'parcel',
    repair: 'wrench',
    treat: 'medkit',
    inspect: 'clipboard',
    cleanup: 'broom',
    study: 'book',
    badminton: 'racket',
    injured: null
  };
  const testScene = new THREE.Scene();
  const actor = makeStudent(randomProfile('boy'));
  testScene.add(actor.node);
  for (const [gesture, expectedProp] of Object.entries(propExpectation)) {
    animateStudent(actor, 1.2, gesture === 'injured' ? 0 : 0.4, gesture, 2.3, 1);
    for (const [propName, mesh] of Object.entries(actor.props)) {
      assert.equal(mesh.visible, propName === expectedProp, `${gesture} expects only ${expectedProp || 'no'} prop`);
    }
    assert.ok(Number.isFinite(actor.spine.rotation.x), `${gesture} produces finite spine pitch`);
    assert.ok(Number.isFinite(actor.arms[0].rotation.x), `${gesture} produces finite arm rotation`);
  }
  disposeStudent(actor);
  assert.equal(testScene.children.length, 0, 'disposeStudent removes actor from scene');

  // RpDirector orchestrates vehicle exit, handoff progression, prop transitions, skip(), and clear().
  const scene = new THREE.Scene();
  const fleet = new StreetFleet(scene, campus, home);
  const player = new Player(scene, fleet.startOnFoot(home), defaultProfile('boy'));
  let vehicleChanges = 0;
  const director = new RpDirector(scene, campus, player, fleet, () => { vehicleChanges += 1; });
  const baselineChildren = scene.children.length;

  fleet.issueDutyVehicle(player, { mode: 'scooter', color: 0xf97316, label: 'Delivery Scooter' }, player);
  assert.equal(player.mode, 'scooter');

  let midCalls = 0;
  let doneCalls = 0;
  director.play('delivery-handoff', {
    onMidpoint: () => { midCalls += 1; },
    onComplete: () => { doneCalls += 1; }
  });
  assert.equal(player.mode, 'walk', 'delivery-handoff dismounts duty ride cleanly');
  assert.ok(vehicleChanges >= 1);
  assert.equal(director.blocking, true);
  assert.equal(midCalls, 0);
  assert.equal(player.emote, 'parcel');
  assert.ok(scene.children.length > baselineChildren, 'spawns customer NPC in scene');

  // Step into handoff reach (t ~0.65 s), then past midpoint (~1.17 s) into namaste + cheer.
  for (let i = 0; i < 13; i++) director.update(0.05, 9 + i * 0.05);
  assert.equal(player.emote, 'handoff', 'extends parcel cleanly as customer approaches');
  for (let i = 0; i < 17; i++) director.update(0.05, 10 + i * 0.05);
  assert.equal(midCalls, 1, 'midpoint reward fires once mid-scene');
  assert.equal(player.emote, 'namaste');
  for (let i = 0; i < 30; i++) director.update(0.05, 12 + i * 0.05);
  assert.equal(doneCalls, 1, 'completion callback fires cleanly');
  assert.equal(director.blocking, false);
  for (let i = 0; i < 45; i++) director.update(0.05, 14 + i * 0.05);
  assert.equal(scene.children.length, baselineChildren, 'lingering NPC cleans up completely');

  // Shuttle stop keeps player inside driver seat.
  fleet.issueDutyVehicle(player, { mode: 'car', color: 0x0f766e, label: 'Campus EV Shuttle' }, player);
  player.speed = 6.5;
  director.play('shuttle-stop', { action: 'exchange' });
  assert.equal(player.mode, 'car', 'shuttle-stop keeps driver seated in EV shuttle');
  assert.equal(player.speed, 0, 'shuttle-stop brakes shuttle cleanly');
  assert.equal(director.skip(), true, 'skip() completes active blocking scene immediately');
  assert.equal(director.blocking, false);
  director.clear();

  // Exercise all remaining RP scene types cleanly including tech fault LED & kitchen parcel persistence.
  const otherScenes = [
    ['kitchen-prep', { keepEmote: 'parcel' }],
    ['phc-checkup', {}],
    ['phc-checkup', { supply: true }],
    ['cafe-order', { itemGesture: 'tea', keepEmote: 'tea', blocking: false }],
    ['ta-session', {}],
    ['tech-repair', {}],
    ['medic-triage', {}],
    ['cadet-patrol', {}],
    ['community-service', {}],
    ['study-quiz', { blocking: false }],
    ['badminton-drill', { blocking: false }]
  ];
  for (const [kind, opts] of otherScenes) {
    fleet.park(player);
    player.setMode('walk');
    let mid = false, done = false;
    director.play(kind, { ...opts, onMidpoint: () => { mid = true; }, onComplete: () => { done = true; } });
    for (let s = 0; s < 55; s++) director.update(0.05, 30 + s * 0.05);
    assert.equal(mid, true, `${kind} fires midpoint`);
    assert.equal(done, true, `${kind} fires complete`);
  }
  director.clear();
  assert.equal(scene.children.length, baselineChildren, 'all scene props and actors cleanly disposed');

  // Vehicle obstruction regression: driving a Jeep right into a stop and launching PHC/Medic scenes
  // rotates away from the parked Jeep so no vehicle stands between the player and NPCs or camera.
  let focusedSnaps = 0;
  const phcDirector = new RpDirector(scene, campus, player, fleet, () => { vehicleChanges += 1; }, (_yaw, snap) => {
    if (snap) focusedSnaps += 1;
  });
  fleet.issueDutyVehicle(player, { mode: 'car', color: 0xf4f7fa, label: 'PHC Medic Jeep' }, player);
  const jeep = fleet.current;
  phcDirector.play('phc-checkup', { supply: true });
  assert.equal(player.mode, 'walk');
  assert.ok(focusedSnaps >= 1, 'camera snaps toward open stage away from exited Jeep');
  const activeActors = phcDirector.active.actors;
  assert.ok(activeActors.length >= 1);
  for (const npc of activeActors) {
    assert.equal(fleet.collides(npc.x, npc.z, 0.35), false, 'PHC doctor never spawns inside parked Jeep');
    // Verify Jeep midpoint projection does not block the player -> doctor sightline.
    const abx = npc.x - player.x, abz = npc.z - player.z;
    const lenSq = abx * abx + abz * abz || 1;
    const proj = Math.max(0, Math.min(1, ((jeep.x - player.x) * abx + (jeep.z - player.z) * abz) / lenSq));
    const cx = player.x + abx * proj, cz = player.z + abz * proj;
    assert.ok(Math.hypot(jeep.x - cx, jeep.z - cz) >= 1.9, 'parked Jeep does not come between player and PHC NPC');
  }
  phcDirector.clear();

  // Leg rest position resets cleanly after kneeling/injured animations finish.
  const legActor = makeStudent(randomProfile('girl'));
  animateStudent(legActor, 0, 0, 'injured', 0.4, 1);
  assert.ok(legActor.legs[0].leg.position.y < legActor.base);
  animateStudent(legActor, 0, 0, 'cheer', 0.2, 1);
  assert.ok(Math.abs(legActor.legs[0].leg.position.y - (legActor.base + 0.018)) < 1e-6, 'leg Y resets when recovering upright');

  // Verify inward hand grip signs for held props and finite poses across social/sit/idle emotes.
  for (const gripEmote of ['parcel', 'handoff', 'inspect', 'study']) {
    animateStudent(legActor, 0, 0, gripEmote, 0.45, 1);
    assert.ok(legActor.arms[0].rotation.y < 0 && legActor.arms[1].rotation.y > 0, `${gripEmote} rotates hands inward to grip prop`);
  }
  for (const emote of ['idle', 'chat', 'tea', 'coffee', 'snack', 'wave', 'cheer', 'namaste', 'clap', 'laugh', 'sit']) {
    animateStudent(legActor, 0.4, 0, emote, 0.85, 1);
    assert.ok(Number.isFinite(legActor.spine.rotation.x) && Number.isFinite(legActor.arms[1].rotation.x), `${emote} animates cleanly`);
  }
  assert.ok(legActor.arms[0].userData.forearm.rotation.x > 0.5, 'sitting bends forearms naturally onto lap');
  disposeStudent(legActor);

  // Security guard enters inspecting clipboard pose during invigilation/hearing.
  const secScene = new THREE.Scene();
  const sec = new SecurityForce(secScene, campus, 777);
  const g = sec.guards[0];
  sec.update(0.05, { x: g.x + 1.5, z: g.z }, { inspectingGuardId: g.id, inspectTarget: { x: g.x + 1.5, z: g.z }, inActivity: true }, 1000);
  assert.equal(g.state, 'inspect');
  assert.equal(g.actor.props.clipboard.visible, true);
  assert.equal(g.actor.baton.visible, false);
  sec.update(0.05, { x: g.x + 1.5, z: g.z }, { inspectingGuardId: null, inActivity: false }, 1100);
  assert.equal(g.state, 'patrol');
  assert.equal(g.actor.baton.visible, true);
});
