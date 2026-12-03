import { clamp, turnTo } from './geo.js';

const T = globalThis.THREE;
export const modes = {
  walk: { speed: 3.4, boost: 6.4, reverse: 2.2, accel: 13, brake: 16, drag: 12, radius: .32, name: 'On foot' },
  cycle: { speed: 11.4, boost: 14.8, reverse: 2.2, accel: 7.6, brake: 11.5, drag: 1.5, radius: .38, base: 1.24, steering: .57, grip: 8, wheel: .347, name: 'Cycle' },
  scooter: { speed: 19.2, boost: 22.5, reverse: 2.5, accel: 9.8, brake: 14.0, drag: 1.7, radius: .42, base: 1.28, steering: .56, grip: 7.5, wheel: .265, name: 'Scooter' },
  car: { speed: 23.6, boost: 27.2, reverse: 5.2, accel: 11.6, brake: 16.0, drag: 1.85, radius: 1.0, base: 2.49, steering: .65, grip: 5.6, wheel: .415, name: 'Car' }
};

const material = (color, roughness = .78, metalness = .04) => new T.MeshStandardMaterial({ color, roughness, metalness });
const gold = material(0xf8a71a, .34, .13);
const goldDark = material(0xb95820, .49, .16);
const rubber = material(0x222725);
const black = material(0x272e2d, .49, .13);
const grey = material(0x727a76, .39, .38);
const glass = material(0x354a52, .23, .28);
const chrome = material(0xd5d8c7, .44, .35);
const whiteLight = new T.MeshStandardMaterial({ color: 0xfff7d5, emissive: 0xffe6af, emissiveIntensity: .32 });
const redLight = new T.MeshStandardMaterial({ color: 0xd73525, emissive: 0xe23624, emissiveIntensity: .56 });
const red = material(0xf04e4d, .48, .14);
const shirt = material(0x4ed2b0);
const pants = material(0x354e55);
const skin = material(0xb98061);
const box = new T.BoxGeometry(1, 1, 1);
const ball = new T.SphereGeometry(1, 12, 8);
const rod = new T.CylinderGeometry(1, 1, 1, 8);
const axle = new T.Vector3(0, 1, 0);

function block(group, mat, x, y, z, w, h, d, geometry = box) {
  const mesh = new T.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function bar(group, mat, a, b, radius) {
  const sub = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const mesh = block(group, mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2,
    radius, sub.length(), radius, rod);
  mesh.quaternion.setFromUnitVectors(axle, sub.normalize());
  return mesh;
}

function bodyProfile(group, mat, points, width) {
  const shape = new T.Shape(points.map(([z, y]) => new T.Vector2(z, y)));
  const geometry = new T.ExtrudeGeometry(shape, {
    depth: width - .06, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 2, steps: 1
  });
  geometry.translate(0, 0, -(width - .06) / 2);
  geometry.rotateY(-Math.PI / 2);
  const mesh = new T.Mesh(geometry, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function makeCar() {
  const model = new T.Group();
  const paint = gold.clone();
  const trim = goldDark.clone();
  const tail = redLight.clone();
  bodyProfile(model, paint, [[-2.03, .53], [-2.09, .86], [-1.85, 1.13], [-.87, 1.24], [1.70, 1.21], [1.98, 1.13], [2.04, .55], [1.77, .41], [-1.78, .41]], 1.99);
  bodyProfile(model, trim, [[-.95, 1.20], [-.54, 1.72], [-.27, 1.81], [1.22, 1.80], [1.67, 1.66], [1.85, 1.18]], 1.77);
  bodyProfile(model, glass, [[-.81, 1.26], [-.44, 1.72], [1.19, 1.73], [1.58, 1.60], [1.67, 1.26]], 1.80);
  block(model, black, 0, 1.82, .48, 1.64, .11, 1.77);
  block(model, black, 0, .55, -2.025, 1.9, .25, .23);
  block(model, black, 0, .52, 2.00, 1.97, .24, .19);
  block(model, black, 0, .86, -2.045, 1.14, .27, .065);
  block(model, grey, 0, .82, -2.085, 1.11, .03, .055);
  block(model, chrome, 0, .77, 2.025, .48, .18, .025);
  block(model, black, 0, .77, 2.041, .28, .016, .008);
  block(model, rubber, 0, 1.08, 2.025, .35, .35, .125, ball);
  const wheels = [];
  for (const sign of [-1, 1]) {
    block(model, black, sign * .916, 1.49, .37, .035, .56, .105);
    block(model, black, sign * .904, 1.48, 1.13, .041, .58, .09);
    block(model, black, sign * 1.014, 1.28, -.78, .24, .14, .18);
    block(model, grey, sign * 1.142, 1.275, -.77, .025, .09, .13);
    block(model, whiteLight, sign * .72, .93, -2.035, .35, .16, .076);
    block(model, tail, sign * .833, .94, 2.009, .19, .19, .054);
    block(model, black, sign * .65, 1.907, .52, .075, .08, 1.60);
    block(model, black, sign * .993, .58, .0, .11, .13, 2.65);
    for (const z of [-1.25, 1.24]) {
      const holder = new T.Group();
      holder.position.set(sign * .965, .414, z);
      model.add(holder);
      const wheel = new T.Group();
      const tire = block(wheel, rubber, 0, 0, 0, .415, .32, .415, rod);
      tire.rotation.z = Math.PI / 2;
      const rim = block(wheel, grey, sign * .166, 0, 0, .25, .035, .25, rod);
      rim.rotation.z = Math.PI / 2;
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * 2 / 5;
        block(wheel, chrome, sign * .189, Math.cos(angle) * .135, Math.sin(angle) * .135, .032, .040, .04, ball);
      }
      holder.add(wheel);
      wheels.push({ holder, wheel, front: z < 0 });
    }
  }
  return { node: model, wheels, body: model, paint, trim, tail, owned: [paint, trim, tail] };
}

function limb(parent, mat, x, y, z, length, width) {
  const joint = new T.Group();
  joint.position.set(x, y, z);
  block(joint, mat, 0, -length / 2, 0, width, length * .54, width, ball);
  parent.add(joint);
  return joint;
}

const studentMaterials = new Map();

function clothing(color, fallback) {
  if (color === undefined) return fallback;
  if (!studentMaterials.has(color)) studentMaterials.set(color, material(color));
  return studentMaterials.get(color);
}

function person(pose = 'walk', profile = {}) {
  const model = new T.Group();
  const cycling = pose === 'cycle';
  const seated = pose === 'scooter';
  const base = cycling ? 1.10 : seated ? .87 : .89;
  const top = clothing(profile.top, shirt), bottom = clothing(profile.pants, pants);
  const face = clothing(profile.skin, skin), hair = clothing(profile.hair, black);
  const spine = new T.Group();
  spine.position.y = base;
  if (cycling) spine.rotation.x = -.31;
  model.add(spine);
  block(spine, bottom, 0, .04, .025, .217, .132, .136, ball);
  block(spine, top, 0, .285, 0, profile.narrow ? .199 : .223, .272, .136, ball);
  block(spine, face, 0, .59, -.028, .059, .073, .058, ball);
  block(spine, face, 0, .681, -.026, .115, .139, .110, ball);
  block(spine, face, 0, .669, -.129, .034, .036, .029, ball);
  block(spine, cycling || seated ? gold : hair, 0, .747, -.013, .121, .077, .117, ball);
  if (profile.style === 'ponytail' && !cycling && !seated) {
    block(spine, hair, 0, .712, .077, .089, .096, .066, ball);
    block(spine, hair, 0, .610, .119, .063, .139, .054, ball);
  } else if (profile.style === 'bun' && !cycling && !seated) {
    block(spine, hair, 0, .754, .108, .071, .066, .062, ball);
  }
  if (profile.backpack !== false) {
    const bag = clothing(profile.backpack, black);
    block(spine, bag, 0, .260, .125, .151, .19, .081, ball);
    for (const x of [-.104, .104]) block(spine, bag, x, .32, -.111, .020, .27, .020);
  }
  const legs = [], arms = [];
  for (const sign of [-1, 1]) {
    const leg = limb(model, bottom, sign * .105, base + .02, .02, .44, .076);
    const knee = limb(leg, bottom, 0, -.42, 0, .39, .061);
    block(knee, black, 0, -.37, -.055, .077, .058, .125, ball);
    legs.push({ leg, knee });
    const arm = limb(spine, top, sign * .203, .428, 0, .26, .061);
    const forearm = limb(arm, face, 0, -.23, 0, .249, .050);
    forearm.rotation.x = cycling || seated ? .66 : .19;
    arm.userData.forearm = forearm;
    arms.push(arm);
  }
  model.scale.setScalar(profile.height || 1);
  return { node: model, spine, legs, arms, base };
}

export function makeStudent(profile) {
  return person('walk', profile);
}

export function animateStudent(actor, phase, motion, gesture = 'idle', beat = 0, side = 1) {
  const moving = motion > .06;
  const sway = Math.sin(beat * 1.7 + phase) * .026;
  actor.spine.rotation.set(0, sway * .65, moving ? Math.cos(phase) * .036 : sway);
  actor.spine.position.y = actor.base;
  actor.node.position.y = moving ? Math.abs(Math.cos(phase)) * .035 : 0;
  for (const [i, { leg, knee }] of actor.legs.entries()) {
    const swing = moving ? Math.sin(phase + i * Math.PI) * Math.min(.67, motion * .38) : 0;
    leg.rotation.set(swing, 0, 0);
    knee.rotation.x = moving ? Math.max(.04, -swing * .69) : .035;
    const arm = actor.arms[i];
    arm.rotation.set(-swing * .62, 0, (i ? 1 : -1) * .09);
    arm.userData.forearm.rotation.x = moving ? -.19 : -.11;
  }
  const hand = actor.arms[side > 0 ? 0 : 1];
  if (gesture === 'chat') {
    hand.rotation.x = -.24 - Math.max(0, Math.sin(beat * 3.1)) * .34;
    hand.userData.forearm.rotation.x = -.61;
  }
  if (gesture === 'tea') {
    hand.rotation.x = -.27 - Math.pow(Math.max(0, Math.sin(beat * 1.9)), 3) * .60;
    hand.userData.forearm.rotation.x = -.84;
  }
  if (gesture === 'pair') hand.rotation.z = side * .19;
  if (gesture === 'hug') {
    actor.spine.rotation.z = side * .12;
    hand.rotation.x = -.68;
    hand.rotation.z = side * .59;
    hand.userData.forearm.rotation.x = -.53;
  }
  if (gesture === 'sit') {
    actor.spine.position.y -= .42;
    for (const { leg, knee } of actor.legs) {
      leg.position.y = actor.base - .39;
      leg.rotation.x = -1.30;
      knee.rotation.x = 1.31;
    }
  } else {
    for (const { leg } of actor.legs) leg.position.y = actor.base + .02;
  }
}

function makeCycle(parked = false) {
  const model = new T.Group();
  const paint = red.clone();
  const wheels = [];
  for (const z of [-.61, .61]) {
    const holder = new T.Group();
    holder.position.set(0, .347, z);
    const wheel = new T.Group();
    holder.add(wheel);
    model.add(holder);
    const tire = new T.Mesh(new T.TorusGeometry(.315, .026, 7, 23), rubber);
    tire.rotation.y = Math.PI / 2;
    wheel.add(tire);
    const rim = new T.Mesh(new T.TorusGeometry(.286, .014, 6, 20), grey);
    rim.rotation.y = Math.PI / 2;
    wheel.add(rim);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      bar(wheel, chrome, [0, 0, 0], [0, Math.cos(a) * .286, Math.sin(a) * .286], .0045);
    }
    wheels.push({ holder, wheel, front: z < 0 });
  }
  const frame = [[0, .42, .07], [0, .88, .26], [0, .78, -.43], [0, .347, .61]];
  for (const [a, b] of [[0, 1], [0, 2], [1, 2], [1, 3], [0, 3]]) bar(model, paint, frame[a], frame[b], .025);
  bar(model, grey, frame[2], [0, .347, -.61], .025);
  bar(model, grey, frame[2], [0, .98, -.51], .021);
  bar(model, black, [-.26, .99, -.53], [.26, .99, -.53], .025);
  block(model, black, 0, .91, .25, .21, .045, .27, ball);
  const rider = parked ? null : person('cycle');
  if (rider) model.add(rider.node);
  else bar(model, black, [0, .36, .19], [.21, .026, .25], .014);
  return { node: model, wheels, rider, body: model, paint, owned: [paint] };
}

function makeScooter(parked = false) {
  const model = new T.Group();
  const paint = material(0x35a3a1, .29, .22);
  const tail = redLight.clone();
  const wheels = [];
  for (const z of [-.64, .64]) {
    const holder = new T.Group();
    holder.position.set(0, .26, z);
    const wheel = new T.Group();
    const tire = block(wheel, rubber, 0, 0, 0, .258, .115, .258, rod);
    tire.rotation.z = Math.PI / 2;
    const rim = block(wheel, chrome, 0, 0, 0, .157, .122, .157, rod);
    rim.rotation.z = Math.PI / 2;
    holder.add(wheel);
    model.add(holder);
    wheels.push({ holder, wheel, front: z < 0 });
  }
  bodyProfile(model, paint, [[-.88, .49], [-.74, .74], [-.49, 1.01], [-.31, 1.03],
    [-.25, .39], [.65, .35], [.86, .43], [.83, .27], [-.68, .25]], .38);
  bodyProfile(model, paint, [[.11, .51], [.28, .76], [.68, .77], [.86, .65], [.91, .48]], .56);
  block(model, black, 0, .81, .40, .42, .13, .66, ball);
  block(model, black, 0, .38, -.09, .38, .055, .55);
  block(model, whiteLight, 0, 1.01, -.568, .24, .112, .071, ball);
  block(model, tail, 0, .64, .856, .23, .071, .06, ball);
  block(model, chrome, 0, .52, .89, .16, .075, .025);
  bar(model, grey, [.0, .36, -.56], [.0, 1.10, -.45], .047);
  bar(model, black, [-.30, 1.09, -.43], [.30, 1.09, -.43], .028);
  for (const sign of [-1, 1]) {
    bar(model, grey, [sign * .24, 1.09, -.43], [sign * .31, 1.29, -.45], .014);
    block(model, black, sign * .33, 1.30, -.45, .089, .046, .038, ball);
  }
  const rider = parked ? null : person('scooter');
  if (rider) {
    rider.node.position.z = .22;
    model.add(rider.node);
  } else {
    bar(model, black, [0, .32, .20], [.27, .02, .30], .017);
  }
  return { node: model, wheels, rider, body: model, paint, tail, owned: [paint, tail] };
}

function applyVehicleColor(asset, color) {
  if (color === undefined || !asset.paint) return;
  asset.paint.color.setHex(color);
  if (asset.trim) asset.trim.color.copy(asset.paint.color).multiplyScalar(.67);
}

export function parkedVehicle(mode, color) {
  const asset = mode === 'car' ? makeCar() : mode === 'scooter' ? makeScooter(true) : makeCycle(true);
  applyVehicleColor(asset, color);
  return asset.node;
}

function contactShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(22,18,12,.68)');
  gradient.addColorStop(.47, 'rgba(24,20,14,.44)');
  gradient.addColorStop(1, 'rgba(24,20,14,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({
    map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
  }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = .101;
  return mesh;
}

export class Player {
  constructor(scene, spawn) {
    this.root = new T.Group();
    this.shadow = contactShadow();
    this.assets = { car: makeCar(), cycle: makeCycle(), scooter: makeScooter(), walk: person() };
    for (const asset of Object.values(this.assets)) this.root.add(asset.node);
    this.root.add(this.shadow);
    scene.add(this.root);
    this.phase = 0;
    this.stride = 0;
    this.travel = 0;
    this.hit = 0;
    this.setMode(spawn.mode || 'walk');
    this.moveTo(spawn);
  }

  setMode(mode, color) {
    this.mode = mode;
    this.speed = this.steer = this.slip = 0;
    this.color = color;
    for (const [id, { node }] of Object.entries(this.assets)) node.visible = id === mode;
    applyVehicleColor(this.assets[mode], color);
    this.shadow.scale.set(mode === 'car' ? 3.7 : 1.48, mode === 'car' ? 5.9 : mode === 'walk' ? 1.43 : 2.65, 1);
  }

  moveTo(point) {
    this.x = point.x;
    this.z = point.z;
    this.yaw = point.yaw;
    this.walkDirection = point.yaw;
    this.speed = this.steer = this.slip = 0;
    this.stride = 0;
    this.sync(0, 0, false);
  }

  update(dt, input, campus) {
    const config = modes[this.mode];
    const motion = Number(!!input.forward) - Number(!!input.back);
    const steer = Number(!!input.right) - Number(!!input.left);
    const onFoot = this.mode === 'walk';
    const intent = onFoot ? Math.min(1, Math.hypot(motion, steer)) : motion;
    const surface = campus.surface(this.x, this.z).name;
    const size = Math.abs(this.speed);
    const hard = this.mode === 'car' || this.mode === 'scooter';
    const offroad = surface === 'DESERT' ? hard ? .52 : .74 : surface === 'TRACK' ? .78 : 1;
    const traction = onFoot ? 1 : surface === 'PATH' && hard ? .40 : offroad;
    const max = (input.boost ? config.boost : config.speed) * traction;
    const directionChange = !onFoot && intent * this.speed < -.34;
    const target = input.brake || directionChange ? 0 : intent > 0 ? max : intent < 0 ? -config.reverse : 0;
    const power = Math.max(.24, 1 - size / Math.max(max, .1) * .70);
    const rate = input.brake || directionChange ? config.brake :
      intent ? Math.abs(target) < size ? config.drag + 2 : config.accel * (onFoot ? 1 : power) : config.drag;
    this.speed += clamp(target - this.speed, -rate * dt, rate * dt);

    if (onFoot) {
      if (intent) this.walkDirection = (input.walkHeading ?? this.yaw) + Math.atan2(steer, motion);
      this.yaw += turnTo(this.yaw, this.walkDirection) * (1 - Math.exp(-dt * 13));
    } else {
      this.steer += (steer - this.steer) * (1 - Math.exp(-dt * (this.mode === 'car' ? 8.2 : 11)));
      const grip = config.grip * (surface === 'DESERT' ? .72 : 1);
      const speedSteerDrop = this.mode === 'car' ? .014 : .017;
      const angle = this.steer * config.steering / (1 + size * size * speedSteerDrop);
      const rotation = clamp(this.speed / config.base * Math.tan(angle), -1.72, 1.72);
      this.yaw += rotation * dt * (input.brake && this.mode === 'car' ? 1.13 : 1);
      const lateral = -rotation * size * (input.brake && this.mode === 'car' ? .10 : .035);
      this.slip += (lateral - this.slip) * (1 - Math.exp(-dt * grip));
    }

    const direction = onFoot ? this.walkDirection : this.yaw;
    const sine = Math.sin(direction), cosine = Math.cos(direction);
    const dx = (sine * this.speed + cosine * this.slip) * dt;
    const dz = (-cosine * this.speed + sine * this.slip) * dt;
    const canMove = (x, z) => {
      if (!campus.inside(x, z) || campus.blocked(x, z, config.radius) || this.obstacleAt?.(x, z, config.radius)) return false;
      if (this.mode !== 'car') return true;
      for (const sign of [-1, 1]) {
        const offset = sign * 1.17;
        const tx = x + sine * offset, tz = z - cosine * offset;
        if (campus.blocked(tx, tz, .84) || this.obstacleAt?.(tx, tz, .84)) return false;
      }
      return true;
    };
    let moved = 0;
    if (Math.abs(dx) + Math.abs(dz) > 0.0001) {
      if (canMove(this.x + dx, this.z + dz)) {
        this.x += dx;
        this.z += dz;
        moved = Math.hypot(dx, dz);
      } else if (canMove(this.x + dx, this.z)) {
        this.x += dx;
        moved = Math.abs(dx);
      } else if (canMove(this.x, this.z + dz)) {
        this.z += dz;
        moved = Math.abs(dz);
      } else {
        if (Math.abs(this.speed) > 2) this.hit = Math.abs(this.speed);
        this.speed *= .18;
        this.slip = 0;
      }
      if (!onFoot && moved < Math.hypot(dx, dz) * .85) this.speed *= .9;
      this.travel += moved;
    }
    this.phase += moved * (this.speed < 0 ? -1 : 1);
    if (onFoot && moved > 0) this.stride += dt * (4.2 + Math.abs(this.speed) * 1.15);
    this.sync(onFoot ? steer : this.steer, moved, input.brake || directionChange);
  }

  sync(steer, moved, braking) {
    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = -this.yaw;
    const asset = this.assets[this.mode];
    if (asset.wheels) {
      const radius = modes[this.mode].wheel;
      for (const { holder, wheel, front } of asset.wheels) {
        wheel.rotation.x = -this.phase / radius;
        if (front) holder.rotation.y = -steer * modes[this.mode].steering / (1 + Math.abs(this.speed) * .08);
      }
    }
    if (asset.tail && braking !== null) asset.tail.emissiveIntensity = braking ? 2.4 : .56;
    if (this.mode === 'car') asset.body.rotation.z = steer * Math.min(.045, Math.abs(this.speed) * .0035);
    if (this.mode === 'cycle') {
      asset.body.rotation.z = steer * Math.min(.19, Math.abs(this.speed) * .025);
      asset.rider.arms.forEach(arm => { arm.rotation.x = -.9; });
      asset.rider.legs.forEach(({ leg, knee }, i) => {
        const cycle = Math.sin(this.phase * 1.4 + i * Math.PI);
        leg.rotation.x = -.48 + cycle * .34;
        knee.rotation.x = .72 - cycle * .29;
      });
    }
    if (this.mode === 'scooter') {
      asset.body.rotation.z = steer * Math.min(.22, Math.abs(this.speed) * .023);
      asset.rider.arms.forEach(arm => { arm.rotation.x = -.83; });
      asset.rider.legs.forEach(({ leg, knee }) => {
        leg.rotation.x = -.86;
        knee.rotation.x = 1.25;
      });
    }
    if (this.mode === 'walk') animateStudent(asset, this.stride, moved ? Math.abs(this.speed) : 0);
  }

  followPose(pose, dt) {
    const oldX = this.x, oldZ = this.z;
    if (pose.mode !== this.mode || pose.color !== this.color) this.setMode(pose.mode, pose.color);
    const travel = Math.hypot(pose.x - oldX, pose.z - oldZ);
    const alpha = travel > 50 ? 1 : 1 - Math.exp(-dt * 13);
    this.x += (pose.x - oldX) * alpha;
    this.z += (pose.z - oldZ) * alpha;
    this.yaw += turnTo(this.yaw, pose.yaw) * alpha;
    this.speed = pose.speed;
    if (travel < 50) {
      this.phase += travel * alpha * Math.sign(this.speed);
      if (this.mode === 'walk' && travel * alpha > .008) this.stride += dt * (4.2 + Math.abs(this.speed) * 1.15);
    }
    this.sync(0, travel * alpha > .008, null);
  }

  destroy() {
    this.root.removeFromParent();
    this.root.traverse(node => {
      if (node.geometry && ![box, ball, rod].includes(node.geometry)) node.geometry.dispose();
    });
    for (const asset of Object.values(this.assets)) for (const mat of asset.owned || []) mat.dispose();
    this.shadow.material.map.dispose();
    this.shadow.material.dispose();
  }

  hideAvatar(hidden) {
    this.assets[this.mode].node.visible = !hidden;
  }
}