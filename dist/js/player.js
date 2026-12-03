import { clamp, turnTo } from './geo.js';

const T = globalThis.THREE;
export const modes = {
  walk: { speed: 2.22, boost: 4.8, reverse: 1.45, accel: 11, radius: .33, turn: 2.9, name: 'Walk' },
  cycle: { speed: 10.3, boost: 12.5, reverse: 1.7, accel: 4.1, radius: .44, turn: 1.83, name: 'Cycle' },
  car: { speed: 23.5, boost: 23.5, reverse: 5.0, accel: 6.8, radius: 1.0, turn: 1.52, name: 'Drive' }
};

const material = (color, roughness = .78, metalness = .04) => new T.MeshStandardMaterial({ color, roughness, metalness });
const gold = material(0xe6aa32, .40, .17);
const goldDark = material(0xae761e, .55, .16);
const rubber = material(0x222725);
const black = material(0x272e2d, .49, .13);
const grey = material(0x727a76, .39, .38);
const glass = material(0x354a52, .23, .28);
const chrome = material(0xd5d8c7, .44, .35);
const whiteLight = new T.MeshStandardMaterial({ color: 0xfff7d5, emissive: 0xffe6af, emissiveIntensity: .32 });
const redLight = new T.MeshStandardMaterial({ color: 0xd73525, emissive: 0xe23624, emissiveIntensity: .56 });
const red = material(0xcf5940, .57, .18);
const shirt = material(0xa7c5ad);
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
  bodyProfile(model, gold, [[-2.03, .53], [-2.09, .86], [-1.85, 1.13], [-.87, 1.24], [1.70, 1.21], [1.98, 1.13], [2.04, .55], [1.77, .41], [-1.78, .41]], 1.99);
  bodyProfile(model, goldDark, [[-.95, 1.20], [-.54, 1.72], [-.27, 1.81], [1.22, 1.80], [1.67, 1.66], [1.85, 1.18]], 1.77);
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
    block(model, redLight, sign * .833, .94, 2.009, .19, .19, .054);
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
  return { node: model, wheels, body: model };
}

function limb(parent, mat, x, y, z, length, width) {
  const joint = new T.Group();
  joint.position.set(x, y, z);
  block(joint, mat, 0, -length / 2, 0, width, length * .54, width, ball);
  parent.add(joint);
  return joint;
}

function person(cycling) {
  const model = new T.Group();
  const base = cycling ? 1.10 : .89;
  const spine = new T.Group();
  spine.position.y = base;
  if (cycling) spine.rotation.x = -.31;
  model.add(spine);
  block(spine, pants, 0, .04, .025, .24, .15, .15, ball);
  block(spine, shirt, 0, .29, 0, .246, .285, .135, ball);
  block(spine, skin, 0, .65, -.03, .123, .16, .115, ball);
  block(spine, cycling ? gold : black, 0, .726, -.02, .152, .087, .137, ball);
  block(spine, black, 0, .25, .121, .17, .22, .096, ball);
  const legs = [], arms = [];
  for (const sign of [-1, 1]) {
    const leg = limb(model, pants, sign * .12, base + .02, .02, .44, .082);
    const knee = limb(leg, pants, 0, -.42, 0, .39, .065);
    block(knee, black, 0, -.37, -.055, .077, .058, .125, ball);
    legs.push({ leg, knee });
    const arm = limb(spine, shirt, sign * .22, .43, 0, .26, .064);
    const forearm = limb(arm, skin, 0, -.23, 0, .255, .054);
    forearm.rotation.x = cycling ? .68 : .24;
    arms.push(arm);
  }
  return { node: model, spine, legs, arms };
}

function makeCycle() {
  const model = new T.Group();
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
  for (const [a, b] of [[0, 1], [0, 2], [1, 2], [1, 3], [0, 3]]) bar(model, red, frame[a], frame[b], .025);
  bar(model, grey, frame[2], [0, .347, -.61], .025);
  bar(model, grey, frame[2], [0, .98, -.51], .021);
  bar(model, black, [-.26, .99, -.53], [.26, .99, -.53], .025);
  block(model, black, 0, .91, .25, .21, .045, .27, ball);
  const rider = person(true);
  model.add(rider.node);
  return { node: model, wheels, rider, body: model };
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
    this.assets = { car: makeCar(), cycle: makeCycle(), walk: person(false) };
    for (const asset of Object.values(this.assets)) this.root.add(asset.node);
    this.root.add(this.shadow);
    scene.add(this.root);
    this.mode = 'car';
    this.phase = 0;
    this.travel = 0;
    this.setMode('car');
    this.moveTo(spawn);
  }

  setMode(mode) {
    this.mode = mode;
    this.speed = 0;
    for (const [id, { node }] of Object.entries(this.assets)) node.visible = id === mode;
    this.shadow.scale.set(mode === 'car' ? 3.7 : 1.48, mode === 'car' ? 5.9 : mode === 'cycle' ? 2.35 : 1.43, 1);
  }

  moveTo(point) {
    this.x = point.x;
    this.z = point.z;
    this.yaw = point.yaw;
    this.speed = 0;
    this.sync(0, 0, false);
  }

  update(dt, input, campus) {
    const config = modes[this.mode];
    const motion = Number(!!input.forward) - Number(!!input.back);
    const steer = Number(!!input.right) - Number(!!input.left);
    const onFoot = this.mode === 'walk';
    const surface = campus.surface(this.x, this.z);
    let traction = 1;
    if (!onFoot) {
      if (surface.name === 'DESERT') traction = this.mode === 'car' ? .49 : .70;
      if (surface.name === 'PATH' && this.mode === 'car') traction = .31;
      if (surface.name === 'TRACK') traction = .68;
    }
    const max = (input.boost ? config.boost : config.speed) * traction;
    const target = input.brake ? 0 : motion > 0 ? max : motion < 0 ? -config.reverse : 0;
    const powered = motion && !input.brake;
    const rate = input.brake ? 20 : powered ? config.accel : onFoot ? 14 : this.mode === 'cycle' ? 2.9 : 3.3;
    this.speed += clamp(target - this.speed, -rate * dt, rate * dt);
    const turning = onFoot ? 1 : clamp(Math.abs(this.speed) / 2.3, .08, 1);
    const agile = onFoot ? 1 : 1 / (1 + Math.max(0, Math.abs(this.speed) - 6) * .045);
    this.yaw += steer * config.turn * dt * turning * agile * (this.speed < -.1 && !onFoot ? -1 : 1);
    const dx = Math.sin(this.yaw) * this.speed * dt;
    const dz = -Math.cos(this.yaw) * this.speed * dt;
    const canMove = (x, z) => {
      if (!campus.inside(x, z) || campus.blocked(x, z, config.radius)) return false;
      if (this.mode !== 'car') return true;
      for (const sign of [-1, 1]) {
        const offset = sign * 1.17;
        if (campus.blocked(x + Math.sin(this.yaw) * offset, z - Math.cos(this.yaw) * offset, .84)) return false;
      }
      return true;
    };
    let moved = 0;
    if (Math.abs(dx) + Math.abs(dz) > 0.0001) {
      if (canMove(this.x + dx, this.z + dz)) {
        this.x += dx;
        this.z += dz;
        moved = Math.hypot(dx, dz);
      } else if (onFoot && canMove(this.x + dx, this.z)) {
        this.x += dx;
        moved = Math.abs(dx);
      } else if (onFoot && canMove(this.x, this.z + dz)) {
        this.z += dz;
        moved = Math.abs(dz);
      } else {
        this.speed *= .15;
      }
      this.travel += moved;
    }
    this.phase += moved * (this.speed < 0 ? -1 : 1);
    this.sync(steer, moved, input.brake);
  }

  sync(steer, moved, braking) {
    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = -this.yaw;
    const asset = this.assets[this.mode];
    if (asset.wheels) {
      const radius = this.mode === 'car' ? .415 : .34;
      for (const { holder, wheel, front } of asset.wheels) {
        wheel.rotation.x = -this.phase / radius;
        if (front) holder.rotation.y = -steer * .23;
      }
    }
    if (this.mode === 'car' && braking !== null) redLight.emissiveIntensity = braking ? 1.7 : .56;
    if (this.mode === 'cycle') {
      asset.body.rotation.z = steer * Math.min(.19, Math.abs(this.speed) * .025);
      asset.rider.arms.forEach(arm => { arm.rotation.x = -.9; });
      asset.rider.legs.forEach(({ leg, knee }, i) => {
        const cycle = Math.sin(this.phase * 2.1 + i * Math.PI);
        leg.rotation.x = -.48 + cycle * .34;
        knee.rotation.x = .72 - cycle * .29;
      });
    }
    if (this.mode === 'walk') {
      const amplitude = moved ? Math.min(.82, .15 + Math.abs(this.speed) * .18) : 0;
      const gait = this.phase * 5.7;
      asset.legs.forEach(({ leg, knee }, i) => {
        const s = Math.sin(gait + i * Math.PI);
        leg.rotation.x = s * amplitude;
        knee.rotation.x = Math.max(0, -s * amplitude * .75);
        asset.arms[i].rotation.x = -s * amplitude * .66;
      });
      asset.node.position.y = moved ? Math.abs(Math.cos(gait)) * .051 : 0;
    }
  }

  followPose(pose, dt) {
    const oldX = this.x, oldZ = this.z;
    if (pose.mode !== this.mode) this.setMode(pose.mode);
    const travel = Math.hypot(pose.x - oldX, pose.z - oldZ);
    const alpha = travel > 50 ? 1 : 1 - Math.exp(-dt * 13);
    this.x += (pose.x - oldX) * alpha;
    this.z += (pose.z - oldZ) * alpha;
    this.yaw += turnTo(this.yaw, pose.yaw) * alpha;
    this.speed = pose.speed;
    if (travel < 50) this.phase += travel * alpha * Math.sign(this.speed);
    this.sync(0, travel * alpha > .008, null);
  }

  destroy() {
    this.root.removeFromParent();
    this.root.traverse(node => {
      if (node.geometry && ![box, ball, rod].includes(node.geometry)) node.geometry.dispose();
    });
    this.shadow.material.map.dispose();
    this.shadow.material.dispose();
  }

  hideAvatar(hidden) {
    this.assets[this.mode].node.visible = !hidden;
  }
}