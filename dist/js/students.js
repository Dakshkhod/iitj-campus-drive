import { heading, turnTo } from './geo.js';
import { animateStudent, makeStudent, randomProfile, setDetail } from './player.js';
import { parkCenter, placePoint, roadsidePosition, seededRandom, standClear } from './street.js';

const T = globalThis.THREE;
const tops = [0xe8cdb2, 0x36577d, 0xa05564, 0xd3a241, 0x517f6c, 0x6b668c, 0xd66955, 0x7c93ac, 0xe4e0d5];
const trousers = [0x343d46, 0x3e5b79, 0x887764, 0x3f4541, 0x61758b];
const skin = [0x9e6550, 0xc08968, 0xad7256, 0x825845, 0xc69375, 0x715044];
const bags = [0x39363f, 0x3d5753, 0x775343, 0x464a59, 0x586478];
const benchMat = new T.MeshStandardMaterial({ color: 0xa9754d, roughness: .88 });
const benchBase = new T.MeshStandardMaterial({ color: 0x545358, roughness: .76 });
const cupMat = new T.MeshStandardMaterial({ color: 0xe2be84, roughness: .73 });
const box = new T.BoxGeometry(1, 1, 1);
const cupGeometry = new T.CylinderGeometry(.032, .022, .085, 10);
const ballGeometry = new T.SphereGeometry(.105, 10, 7);
const ballMaterial = new T.MeshStandardMaterial({ color: 0xf5b258, roughness: .73 });
const pick = (list, random) => list[Math.floor(random() * list.length)];

const classes = [
  ['Hostel B1', 'LHC', 3], ['Hostel G1', 'LHC', 3], ['Library and Computer Centre', 'LHC', 2],
  ['Hostel G4', 'Dept. CSE', 3], ['Hostel Y4', 'Basic Lab', 2], ['Hostel O3', 'Department of Chemistry', 3],
  ['Electrical Dept', 'LHC 2', 2], ['Dept. Civil', 'LHC 2', 3],
  ['Hostel B2', 'New Mess', 3], ['New Mess', 'Hostel O4', 2],
  ['IITJ Fountain', 'Library and Computer Centre', 2], ['Neem Cafe', 'Fresh and Green', 2],
  ['Akash Complex', 'Skatepark', 3], ['Dept. BB', 'Shamiyana', 2],
  ['Brain Tree', 'IITJ Fountain', 3], ['Brain Tree', 'Neem Cafe', 2]
];

const hangouts = [
  ['Tapri', 'tea', 4], ['New Tapri', 'tea', 4], ['Shamiyana', 'tea', 4], ['Neem Cafe', 'tea', 3],
  ['LHC', 'chat', 4], ['Hostel G1', 'chat', 3], ['Hostel B2', 'chat', 3],
  ['Akash Complex', 'chat', 4], ['Skatepark', 'chat', 3], ['IITJ Fountain', 'chat', 4],
  ['Library and Computer Centre', 'chat', 3], ['Brain Tree', 'chat', 3],
  ['G6 Ground', 'play', 3], ['B5 Ground', 'play', 3], ['Pronite Ground', 'play', 4]
];

function profile(random, gender = null, behavior = 'class') {
  const chosen = randomProfile(gender || (random() < .48 ? 'girl' : 'boy'), random);
  if (behavior === 'pair' || behavior === 'play') chosen.backpack = false;
  if (behavior === 'play' && chosen.outfit === 'kurti') chosen.outfit = 'tee';
  return chosen;
}

function routeLength(points) {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return length;
}

function linePoint(points, distance) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dx = b[0] - a[0], dz = b[1] - a[1], size = Math.hypot(dx, dz);
    if (distance > size || size < .01) { distance -= size; continue; }
    const t = Math.max(0, distance / size);
    return { x: a[0] + dx * t, z: a[1] + dz * t, yaw: heading(dx, dz) };
  }
  const [x, z] = points.at(-1);
  return { x, z, yaw: 0 };
}

function bench(scene, x, z, yaw) {
  const root = new T.Group();
  const part = (material, px, py, pz, w, h, d) => {
    const mesh = new T.Mesh(box, material);
    mesh.position.set(px, py, pz);
    mesh.scale.set(w, h, d);
    root.add(mesh);
  };
  part(benchMat, 0, .445, 0, 1.67, .071, .42);
  for (const offset of [-.61, .61]) part(benchBase, offset, .214, 0, .105, .40, .35);
  root.position.set(x, .06, z);
  root.rotation.y = -yaw;
  scene.add(root);
  return root;
}

export class Students {
  constructor(scene, campus, home, seed = Date.now()) {
    this.scene = scene;
    this.campus = campus;
    this.random = seededRandom(seed ^ 0xc4b5bd);
    this.groups = [];
    this.time = 0;
    this.lastSelection = -Infinity;
    this.active = [];
    this.night = false;
    for (const [from, to, count] of classes) {
      this.addWalkers(placePoint(campus, from), placePoint(campus, to), count, 'class');
    }
    for (const [name, behavior, number] of hangouts) {
      const place = placePoint(campus, name);
      if (place) this.addHangout(place, behavior, number);
    }
    const first = { x: home.x - 9, z: home.z - 21 };
    const second = { x: home.x - 6, z: home.z - 62 };
    this.addWalkers(first, second, 3, 'roam', .12);
    this.addHangout({ x: home.x + 13, z: home.z - 25 }, 'chat', 3);
    this.groups.push(
      { point: { x: -50.6, z: -448.6, yaw: .4 }, behavior: 'tea', sit: false, members: this.people(2, 'tea'), phase: 2.1 },
      { point: { x: -49.5, z: -461.8, yaw: 1.1 }, behavior: 'tea', sit: false, members: this.people(3, 'tea'), phase: 5.4 },
      { point: { x: -33.4, z: -454.8, yaw: -1.4 }, behavior: 'chat', sit: false, members: this.people(2, 'chat'), phase: 8.2 }
    );
    this.addPairs(home);
  }

  addWalkers(start, end, count, behavior, initial) {
    if (!start || !end) return;
    const points = this.campus.route(start, end, 'walk');
    const length = routeLength(points);
    if (length < 19) return;
    const phase = this.random() * 30;
    this.groups.push({
      behavior, points, length, phase, offset: (initial ?? this.random()) * length,
      pace: behavior === 'class' ? 1.40 + this.random() * .38 : 1.0 + this.random() * .20,
      members: this.people(count, behavior)
    });
  }

  people(count, behavior) {
    return Array.from({ length: count }, (_, i) => ({
      profile: profile(this.random, behavior === 'pair' ? (i % 2 === 0 ? 'boy' : 'girl') : null, behavior),
      phase: this.random() * 7, index: i, yaw: null, visible: false, mesh: null
    }));
  }

  addHangout(place, behavior, count) {
    const point = roadsidePosition(this.campus, place, 'walk', this.random);
    if (!point) return;
    const members = this.people(count, behavior);
    // A few hangouts have a low bench for seated conversations.
    const sit = behavior === 'chat' && this.random() > .63;
    if (sit) {
      const front = 1.16;
      bench(this.scene, point.x + Math.sin(point.yaw) * front, point.z - Math.cos(point.yaw) * front, point.yaw + Math.PI);
    }
    const group = { point, behavior, sit, members, phase: this.random() * 30 };
    if (behavior === 'play') {
      group.ball = new T.Mesh(ballGeometry, ballMaterial);
      group.ball.visible = false;
      this.scene.add(group.ball);
    }
    this.groups.push(group);
  }

  addPairs(home) {
    const parks = this.campus.areas.filter(({ props }) => ['park', 'garden'].includes(props.area_type))
      .map(parkCenter).filter(Boolean);
    for (let i = parks.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [parks[i], parks[j]] = [parks[j], parks[i]];
    }
    const approach = { x: home.x - 17, z: home.z - 38 };
    for (const place of [approach, ...parks.slice(0, 5)]) {
      const point = roadsidePosition(this.campus, place, 'walk', this.random);
      if (!point) continue;
      const phase = this.random() * 29;
      this.groups.push({ point, phase, behavior: 'pair', nightOnly: true, members: this.people(2, 'pair') });
    }
    this.addWalkers(placePoint(this.campus, 'Hostel I2'), placePoint(this.campus, 'New Mess'), 2, 'pair');
    this.addWalkers(placePoint(this.campus, 'Shamiyana'), placePoint(this.campus, 'Skatepark'), 2, 'pair');
  }

  poseGroup(group, time) {
    if (!group.points) return { ...group.point, motion: 0 };
    const distance = (time * group.pace + group.offset) % (2 * group.length + 10);
    const backward = distance >= group.length + 5;
    const along = backward ? 2 * group.length + 5 - distance : distance;
    const position = linePoint(group.points, Math.max(0, Math.min(along, group.length)));
    const waiting = along < 0 || along > group.length;
    return { ...position, yaw: position.yaw + (backward ? Math.PI : 0), motion: waiting ? 0 : group.pace };
  }

  ensureMesh(member, behavior) {
    if (member.mesh) return member.mesh;
    const actor = makeStudent(member.profile);
    if (behavior === 'tea') {
      const cup = new T.Mesh(cupGeometry, cupMat);
      cup.position.set(.004, -.218, -.027);
      cup.rotation.x = Math.PI * .33;
      actor.arms[1].userData.forearm.add(cup);
    }
    actor.node.visible = false;
    this.scene.add(actor.node);
    member.mesh = actor;
    return actor;
  }

  update(dt, player, night) {
    this.time += dt;
    const time = this.time;
    const rescan = time - this.lastSelection > .26 || night !== this.night || !this.active.length;
    if (rescan) {
      this.night = night;
      this.lastSelection = time;
      const reach = night ? 82 : 108;
      const groups = this.groups.filter(group => !group.nightOnly || night).map(group => ({
        group, pose: this.poseGroup(group, time)
      }));
      const ranked = groups.map(({ group, pose }) => ({
        group, d: Math.hypot(pose.x - player.x, pose.z - player.z)
      })).sort((a, b) => a.d - b.d);
      // Students are built ahead of time, one per frame, from a little beyond the reach, so a group
      // walking into view never stalls the game while several characters are put together at once.
      this.pending = ranked.filter(({ d }) => d < reach + 45)
        .flatMap(({ group }) => group.members.filter(member => !member.mesh).map(member => ({ member, behavior: group.behavior })));
      const near = ranked.filter(({ group, d }) => d < reach && group.members.every(member => member.mesh));
      const limit = 26;
      const old = new Set(this.active.flatMap(group => group.members));
      for (const group of this.active) if (group.ball) group.ball.visible = false;
      this.active = [];
      let count = 0;
      for (const { group } of near) {
        if (count + group.members.length > limit) continue;
        count += group.members.length;
        this.active.push(group);
        for (const member of group.members) {
          this.ensureMesh(member, group.behavior).node.visible = true;
          old.delete(member);
        }
      }
      for (const member of old) member.mesh.node.visible = false;
    }
    const next = this.pending?.shift();
    if (next && !next.member.mesh) this.ensureMesh(next.member, next.behavior);
    for (const group of this.active) {
      const pose = this.poseGroup(group, time);
      for (const member of group.members) this.poseMember(member, group, pose, player, dt);
      if (group.ball) this.animateBall(group);
    }
  }

  collides(x, z, radius) {
    for (const group of this.active) {
      for (const { mesh } of group.members) {
        const position = mesh.node.position;
        if (Math.hypot(position.x - x, position.z - z) < radius + .23) return true;
      }
    }
    return false;
  }

  animateBall(group) {
    const phase = (this.time + group.phase) / 1.45;
    const handoff = Math.floor(phase) % group.members.length;
    const from = group.members[handoff].mesh.node.position;
    const to = group.members[(handoff + 1) % group.members.length].mesh.node.position;
    const t = Math.min(1, (phase % 1) * 1.5);
    group.ball.visible = true;
    group.ball.position.set(from.x + (to.x - from.x) * t, .90 + 1.4 * t * (1 - t), from.z + (to.z - from.z) * t);
  }

  poseMember(member, group, pose, player, dt) {
    const side = member.index % 2 === 0 ? -1 : 1;
    const { behavior, members } = group;
    const actor = member.mesh;
    const moment = this.time + group.phase;
    const hug = group.nightOnly && moment % 32 > 22 && moment % 32 < 26;
    const sitting = group.sit && member.index === 0;
    let x = pose.x, z = pose.z, yaw = pose.yaw;
    if (sitting) {
      x += Math.sin(yaw) * 1.16;
      z -= Math.cos(yaw) * 1.16;
      yaw += Math.PI;
    } else if (group.points || behavior === 'pair') {
      const width = behavior === 'pair' ? hug ? .26 : .42 : (members.length === 1 ? 0 : .52);
      const back = Math.floor(member.index / 2) * 1.23;
      const sway = group.nightOnly ? Math.sin(moment * .10) * 2.1 : 0;
      x += Math.cos(yaw) * side * width - Math.sin(yaw) * (back + sway);
      z += Math.sin(yaw) * side * width + Math.cos(yaw) * (back + sway);
      if (hug) yaw += side > 0 ? -1.10 : 1.10;
    } else {
      const angle = member.index / members.length * Math.PI * 2 + pose.yaw;
      const radius = behavior === 'play' ? 1.8 : members.length > 3 ? 1.11 : .78;
      x += Math.sin(angle) * radius;
      z += Math.cos(angle) * radius;
      yaw = heading(pose.x - x, pose.z - z);
    }
    let clear = standClear(this.campus, x, z, pose);
    if (clear === pose && Math.hypot(x - pose.x, z - pose.z) > .2) {
      clear = standClear(this.campus, (x + pose.x) * .5, (z + pose.z) * .5, pose);
    }
    x = clear.x;
    z = clear.z;
    const distance = Math.hypot(x - player.x, z - player.z);
    setDetail(actor, distance);
    if (distance < 2.7 && player.mode !== 'walk' && Math.abs(player.speed) > 1) {
      const push = Math.hypot(x - player.x, z - player.z) || 1;
      const away = standClear(this.campus, x + (x - player.x) / push * 1.6, z + (z - player.z) / push * 1.6, { x, z });
      x = away.x;
      z = away.z;
    }
    if (member.yaw === null || Math.hypot(x - actor.node.position.x, z - actor.node.position.z) > 8) {
      actor.node.position.set(x, 0, z);
      member.yaw = yaw;
    }
    const blend = 1 - Math.exp(-dt * 7.1);
    actor.node.position.x += (x - actor.node.position.x) * blend;
    actor.node.position.z += (z - actor.node.position.z) * blend;
    member.yaw += turnTo(member.yaw, yaw) * blend;
    actor.node.rotation.y = -member.yaw;
    const gait = pose.motion > 0 ? pose.motion : group.nightOnly && !hug ? .33 : 0;
    member.phase += dt * gait * 5.85;
    const gesture = sitting ? 'sit' : hug ? 'hug' : behavior === 'tea' ? 'tea' :
      behavior === 'pair' ? 'pair' : behavior === 'chat' || behavior === 'play' ? 'chat' : 'idle';
    animateStudent(actor, member.phase, gait, gesture, moment + member.index * .56, side);
  }
}