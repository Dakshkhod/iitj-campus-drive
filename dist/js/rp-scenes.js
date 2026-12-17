import { closestOnSegment, heading, turnTo } from './geo.js';
import { animateStudent, disposeStudent, makeStudent, randomProfile, setDetail } from './player.js';
import { standClear } from './street.js';

let propMats = null;

function mats() {
  const T = globalThis.THREE;
  if (!T) return null;
  if (!propMats) {
    propMats = {
      steel: new T.MeshStandardMaterial({ color: 0x5c6b78, roughness: .52, metalness: .35 }),
      crate: new T.MeshStandardMaterial({ color: 0xa67346, roughness: .82, metalness: .04 }),
      cone: new T.MeshStandardMaterial({ color: 0xf97316, roughness: .48, metalness: .05 }),
      stripe: new T.MeshStandardMaterial({ color: 0xf8fafc, roughness: .42, metalness: .05 }),
      debris: new T.MeshStandardMaterial({ color: 0x475569, roughness: .88, metalness: .04 }),
      amberLed: new T.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 1.35, roughness: .25 }),
      greenLed: new T.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.45, roughness: .25 })
    };
  }
  return propMats;
}

function makeProp(kind) {
  const T = globalThis.THREE;
  const m = mats();
  if (!T || !m) return null;
  const group = new T.Group();
  const box = (mat, w, h, d, x, y, z) => {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  if (kind === 'terminal') {
    box(m.steel, .46, .92, .30, 0, .46, 0);
    box(m.crate, .40, .28, .04, 0, .62, .16);
    const led = box(m.amberLed, .12, .10, .05, 0, .80, .16);
    group.userData.led = led;
  } else if (kind === 'cone') {
    const cone = new T.Mesh(new T.CylinderGeometry(.06, .20, .48, 10), m.cone);
    cone.position.y = .24;
    group.add(cone);
    const band = new T.Mesh(new T.CylinderGeometry(.10, .14, .10, 10), m.stripe);
    band.position.y = .27;
    group.add(band);
    box(m.cone, .38, .04, .38, 0, .02, 0);
  } else if (kind === 'crate') {
    box(m.crate, .68, .58, .44, 0, .29, 0);
    box(m.steel, .72, .05, .48, 0, .59, 0);
  } else if (kind === 'debris') {
    box(m.debris, .24, .14, .20, -.12, .07, .06);
    box(m.crate, .18, .10, .18, .14, .05, -.05);
  }
  return group;
}

function disposeProp(group) {
  if (!group) return;
  group.removeFromParent?.();
  group.traverse?.(node => {
    if (node.geometry && typeof node.geometry.dispose === 'function') node.geometry.dispose();
  });
}

const ease = u => {
  const c = Math.max(0, Math.min(1, u));
  return c * c * (3 - 2 * c);
};

const LABELS = {
  'delivery-handoff': 'Handing over campus delivery...',
  'kitchen-prep': 'Collecting sealed kitchen parcel...',
  'cafe-order': 'Grabbing fresh campus order...',
  'ta-session': 'Mentoring lab students...',
  'shuttle-stop': 'Shuttle passenger stop in progress...',
  'tech-repair': 'Diagnosing & fixing fault unit...',
  'medic-triage': 'Treating student & checking vitals...',
  'phc-checkup': 'PHC medical checkup in progress...',
  'cadet-patrol': 'Mediating gate & courtyard check...',
  'community-service': 'Completing campus cleanup duty...',
  'study-quiz': 'Reviewing lecture notes...',
  'badminton-drill': 'Warming up court rally...'
};

const ON_FOOT_SCENES = new Set([
  'delivery-handoff', 'kitchen-prep', 'ta-session', 'tech-repair',
  'medic-triage', 'phc-checkup', 'cadet-patrol', 'community-service'
]);

const TIMED_GESTURES = new Set([
  'handoff', 'namaste', 'fistbump', 'highfive', 'injured', 'treat', 'repair', 'cheer', 'clap', 'study'
]);

export class RpDirector {
  /**
   * Coordinates GTA-style 3D roleplay interactions, prop handoffs, and NPC micro-cutscenes.
   */
  constructor(scene, campus, player, fleet, onVehicleChange, onFocusCamera = null) {
    this.scene = scene;
    this.campus = campus;
    this.player = player;
    this.fleet = fleet;
    this.onVehicleChange = onVehicleChange;
    this.onFocusCamera = onFocusCamera;
    this._scene = null;
    this._lingering = [];
    this._seed = 101;
  }

  get active() {
    return this._scene;
  }

  get blocking() {
    return Boolean(this._scene?.blocking);
  }

  get statusLabel() {
    return this._scene?.label || '';
  }

  _nextRandom() {
    this._seed = (Math.imul(this._seed, 1664525) + 1013904223) >>> 0;
    return this._seed / 4294967296;
  }

  _ensureOnFoot() {
    const p = this.player;
    if (!p || p.mode === 'walk') return null;
    const prevRide = this.fleet?.current || this.fleet?.nearest?.(p, null, 4.5) || null;
    p.speed = 0;
    p.yawRate = 0;
    p.slip = 0;
    if (!this.fleet?.exit?.(p)) {
      this.fleet?.park?.(p);
      p.setMode('walk');
    }
    this.onVehicleChange?.();
    return prevRide || { x: p.x, z: p.z };
  }

  _elevation() {
    return this.player?.elevation || 0;
  }

  _vehicleBlocksSegment(x1, z1, x2, z2, extra = 0) {
    const vehicles = this.fleet?.vehicles;
    if (!vehicles?.length) return false;
    const activeRide = this.fleet.current;
    for (const ride of vehicles) {
      if (ride === activeRide || ride.driverId) continue;
      const reach = (ride.mode === 'car' ? 2.15 : 1.32) + extra;
      if (closestOnSegment(ride.x, ride.z, [x1, z1], [x2, z2]).d < reach) return true;
    }
    return false;
  }

  _spotClear(x, z, r = 0.48) {
    if (!this.campus) return true;
    const elev = this._elevation();
    if (!this.campus.inside?.(x, z)) return false;
    if (this.campus.blocked?.(x, z, r, elev)) return false;
    if (this.fleet?.collides?.(x, z, r + 0.42)) return false;
    if (!this.campus.activeInterior && this.player?.obstacleAt?.(x, z, r)) return false;
    return true;
  }

  _corridorClear(x1, z1, x2, z2, r = 0.46) {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(2, Math.ceil(dist / 0.55));
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const sx = x1 + (x2 - x1) * u;
      const sz = z1 + (z2 - z1) * u;
      if (!this._spotClear(sx, sz, r)) return false;
    }
    if (this._vehicleBlocksSegment(x1, z1, x2, z2)) return false;
    return true;
  }

  _nearestParkedVehicle(originX, originZ, maxDist = 5.2) {
    if (this.fleet?.nearest) {
      return this.fleet.nearest({ x: originX, z: originZ }, null, maxDist);
    }
    return null;
  }

  /**
   * Pick a staging yaw (and relocate player one step out if hemmed in) so no parked Jeep/car
   * or building sits between the player and the scene or behind the chase camera.
   */
  _pickOpenStage(preferredYaw, radii = [1.25, 2.25], allowRelocate = true, ignoreVehicles = false) {
    const p = this.player;
    const originX = p?.x || 0;
    const originZ = p?.z || 0;
    const nearVeh = ignoreVehicles ? null : this._nearestParkedVehicle(originX, originZ, 5.2);

    const buildAngles = (cx, cz, baseYaw) => {
      const sweep = [0, 0.45, -0.45, 0.92, -0.92, 1.38, -1.38, 1.85, -1.85, 2.35, -2.35, Math.PI];
      if (!nearVeh) return sweep.map(off => baseYaw + off);
      const toVeh = heading(nearVeh.x - cx, nearVeh.z - cz);
      const ranked = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const vehDiff = Math.abs(turnTo(a, toVeh));
        const awayDiff = Math.abs(turnTo(a, toVeh + Math.PI));
        // Best angles face sideways (~65-115 deg) from a parked Jeep so it is neither
        // between the people nor directly behind the player in front of the chase camera.
        let penalty = Math.abs(turnTo(a, baseYaw)) * 0.15;
        if (vehDiff < 1.05) penalty += 10 + (1.05 - vehDiff) * 5;
        else if (awayDiff < 0.65) penalty += 4 + (0.65 - awayDiff) * 3;
        ranked.push({ a, penalty });
      }
      ranked.sort((u, v) => u.penalty - v.penalty);
      return ranked.map(item => item.a);
    };

    const testOrigin = (cx, cz, angles) => {
      for (const a of angles) {
        const forwardOk = radii.every(d => this._corridorClear(cx, cz, cx + Math.sin(a) * d, cz - Math.cos(a) * d, 0.46));
        if (!forwardOk) continue;
        if (!ignoreVehicles) {
          const camX = cx - Math.sin(a) * 2.7;
          const camZ = cz + Math.cos(a) * 2.7;
          if (this._vehicleBlocksSegment(cx, cz, camX, camZ, -0.15)) continue;
        }
        return { x: cx, z: cz, yaw: a };
      }
      // Relax rear camera segment check while still strictly protecting the player-to-NPC corridor.
      for (const a of angles) {
        const forwardOk = radii.every(d => this._corridorClear(cx, cz, cx + Math.sin(a) * d, cz - Math.cos(a) * d, 0.44));
        if (forwardOk) return { x: cx, z: cz, yaw: a };
      }
      return null;
    };

    if (this._spotClear(originX, originZ, 0.40)) {
      const hit = testOrigin(originX, originZ, buildAngles(originX, originZ, preferredYaw));
      if (hit) return hit;
    }

    if (allowRelocate && !this.campus?.activeInterior) {
      const candidates = [];
      for (const stepDist of [1.5, 2.4, 3.3]) {
        for (let i = 0; i < 12; i++) {
          const a = preferredYaw + (i / 12) * Math.PI * 2;
          const cx = originX + Math.sin(a) * stepDist;
          const cz = originZ - Math.cos(a) * stepDist;
          if (!this._spotClear(cx, cz, 0.48)) continue;
          candidates.push({ cx, cz, dist: stepDist });
        }
      }
      for (const { cx, cz } of candidates) {
        const hit = testOrigin(cx, cz, buildAngles(cx, cz, preferredYaw));
        if (hit) return hit;
      }
    }

    return { x: originX, z: originZ, yaw: buildAngles(originX, originZ, preferredYaw)[0] ?? preferredYaw };
  }

  _clearPoint(originX, originZ, angle, dist, r = 0.46) {
    const fallback = standClear(this.campus, originX + Math.sin(angle) * dist, originZ - Math.cos(angle) * dist, { x: originX, z: originZ });
    const distScales = [1.0, 0.86, 0.72];
    const offsets = [0, 0.35, -0.35, 0.72, -0.72, 1.15, -1.15, 1.65, -1.65, 2.2, -2.2];
    for (const scale of distScales) {
      const d = dist * scale;
      for (const off of offsets) {
        const a = angle + off;
        const px = originX + Math.sin(a) * d;
        const pz = originZ - Math.cos(a) * d;
        if (this._corridorClear(originX, originZ, px, pz, r)) return { x: px, z: pz };
      }
    }
    return fallback;
  }

  _clearDepartYaw(x, z, preferredYaw) {
    const offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.1, -2.1];
    for (const off of offsets) {
      const a = preferredYaw + off;
      if (this._corridorClear(x, z, x + Math.sin(a) * 2.4, z - Math.cos(a) * 2.4, 0.42)) return a;
    }
    return preferredYaw;
  }

  _spawnActor(x, z, yaw, gender = null, customProfile = null) {
    const rand = () => this._nextRandom();
    const chosenGender = gender || (rand() < 0.55 ? 'boy' : 'girl');
    const baseProf = randomProfile(chosenGender, rand);
    const prof = customProfile ? { ...baseProf, ...customProfile } : baseProf;
    const actor = makeStudent(prof);
    actor.node.position.set(x, this._elevation(), z);
    actor.node.rotation.y = -yaw;
    this.scene?.add?.(actor.node);
    return {
      actor,
      x,
      z,
      yaw,
      phase: rand() * 5,
      beat: rand() * 6,
      gestureTime: 0,
      motion: 0,
      gesture: 'idle',
      startPt: null,
      meetPt: null,
      departYaw: yaw,
      lingerSec: 1.5,
      lingerGesture: 'idle',
      lingerSpeed: 1.15,
      despawnOnFinish: false
    };
  }

  _spawnProp(kind, x, z, yaw) {
    const prop = makeProp(kind);
    if (!prop) return null;
    prop.position.set(x, this._elevation(), z);
    prop.rotation.y = -yaw;
    this.scene?.add?.(prop);
    return prop;
  }

  /**
   * Launch an animated 3D roleplay scene (`delivery-handoff`, `kitchen-prep`, `phc-checkup`,
   * `ta-session`, `shuttle-stop`, `tech-repair`, `medic-triage`, `cadet-patrol`, etc.).
   */
  play(kind, options = {}) {
    if (this._scene) this._teardownScene(this._scene, true);
    const onFoot = options.onFoot ?? ON_FOOT_SCENES.has(kind);
    const exitedFrom = onFoot ? this._ensureOnFoot() : null;
    if (!onFoot && kind === 'shuttle-stop' && this.player) {
      this.player.speed = 0;
      this.player.yawRate = 0;
      this.player.slip = 0;
    }

    const p = this.player;
    const rawYaw = Number.isFinite(p?.yaw) ? p.yaw : 0;
    const blocking = options.blocking ?? (kind !== 'cafe-order' && kind !== 'study-quiz' && kind !== 'badminton-drill');
    const duration = options.duration ?? (
      kind === 'medic-triage' ? 2.5 :
      kind === 'tech-repair' ? 2.4 :
      kind === 'ta-session' || kind === 'cadet-patrol' ? 2.3 :
      kind === 'delivery-handoff' ? 2.25 :
      kind === 'community-service' ? 2.2 :
      kind === 'phc-checkup' || kind === 'shuttle-stop' ? 2.15 : 2.0
    );
    const midpoint = options.midpoint ?? duration * 0.52;

    const reqRadii = kind === 'shuttle-stop' ? []
      : kind === 'delivery-handoff' || kind === 'cafe-order' ? [1.15, 2.25, 3.1]
      : kind === 'kitchen-prep' || kind === 'phc-checkup' ? [1.2, 2.1]
      : [1.18, 2.0];

    let stageYaw = rawYaw;
    if (onFoot && p) {
      const stage = this._pickOpenStage(rawYaw, reqRadii, true, false);
      if (Math.hypot(stage.x - p.x, stage.z - p.z) > 0.05) {
        p.moveTo({ x: stage.x, z: stage.z, yaw: stage.yaw });
      } else if (exitedFrom || Math.abs(turnTo(p.yaw, stage.yaw)) > 0.9) {
        p.yaw = stage.yaw;
      }
      stageYaw = stage.yaw;
    } else if (p && kind !== 'shuttle-stop') {
      const stage = this._pickOpenStage(rawYaw, reqRadii, false, false);
      stageYaw = stage.yaw;
    }

    const sceneState = {
      kind,
      blocking,
      label: options.label || LABELS[kind] || 'Roleplay interaction...',
      elapsed: 0,
      duration,
      midpoint,
      midFired: false,
      doneFired: false,
      onMidpoint: options.onMidpoint || null,
      onComplete: options.onComplete || null,
      keepEmote: options.keepEmote || (kind === 'kitchen-prep' ? 'parcel' : kind === 'cafe-order' ? (options.itemGesture || 'tea') : 'none'),
      itemGesture: options.itemGesture || 'tea',
      action: options.action || 'exchange',
      supplyMode: Boolean(options.supply),
      targetYaw: stageYaw,
      actors: [],
      props: [],
      terminalProp: null,
      debrisProp: null
    };

    if (blocking && onFoot && p) {
      this.onFocusCamera?.(stageYaw, Boolean(exitedFrom || Math.abs(turnTo(rawYaw, stageYaw)) > 0.75));
    }

    const baseYaw = stageYaw;
    const doctorProfile = { outfit: 'jacket', top: 0xf4f7fa, bottom: 0x2c4a5e };

    if (kind === 'delivery-handoff' || kind === 'cafe-order') {
      const meetPt = this._clearPoint(p.x, p.z, baseYaw + (kind === 'cafe-order' ? -0.14 : 0.10), 1.18);
      const approachYaw = heading(meetPt.x - p.x, meetPt.z - p.z) || baseYaw;
      const startPt = this._clearPoint(p.x, p.z, approachYaw + 0.12, 3.25);
      const npc = this._spawnActor(startPt.x, startPt.z, heading(p.x - startPt.x, p.z - startPt.z));
      npc.startPt = startPt;
      npc.meetPt = meetPt;
      npc.departYaw = this._clearDepartYaw(meetPt.x, meetPt.z, heading(startPt.x - meetPt.x, startPt.z - meetPt.z) + 0.45);
      npc.lingerGesture = kind === 'delivery-handoff' ? 'parcel' : 'namaste';
      npc.lingerSec = 1.6;
      sceneState.actors.push(npc);
      sceneState.targetYaw = heading(meetPt.x - p.x, meetPt.z - p.z);
    } else if (kind === 'kitchen-prep') {
      const cratePt = this._clearPoint(p.x, p.z, baseYaw, 1.24, 0.42);
      const counterYaw = heading(cratePt.x - p.x, cratePt.z - p.z) || baseYaw;
      const meetPt = this._clearPoint(p.x, p.z, counterYaw, 2.08);
      const startPt = this._clearPoint(p.x, p.z, counterYaw + 0.28, 2.65);
      const vendor = this._spawnActor(startPt.x, startPt.z, heading(p.x - startPt.x, p.z - startPt.z));
      vendor.startPt = startPt;
      vendor.meetPt = meetPt;
      vendor.departYaw = this._clearDepartYaw(meetPt.x, meetPt.z, counterYaw);
      vendor.lingerGesture = 'clap';
      vendor.lingerSec = 1.1;
      vendor.lingerSpeed = 0;
      const crate = this._spawnProp('crate', cratePt.x, cratePt.z, counterYaw);
      sceneState.actors.push(vendor);
      if (crate) sceneState.props.push(crate);
      sceneState.targetYaw = counterYaw;
    } else if (kind === 'phc-checkup') {
      const meetPt = this._clearPoint(p.x, p.z, baseYaw + 0.1, 1.26);
      const docYaw = heading(meetPt.x - p.x, meetPt.z - p.z) || baseYaw;
      const startPt = this._clearPoint(p.x, p.z, docYaw + 0.2, 2.45);
      const doctor = this._spawnActor(startPt.x, startPt.z, heading(p.x - startPt.x, p.z - startPt.z), null, doctorProfile);
      doctor.startPt = startPt;
      doctor.meetPt = meetPt;
      doctor.departYaw = this._clearDepartYaw(meetPt.x, meetPt.z, docYaw + 0.5);
      doctor.lingerGesture = 'namaste';
      doctor.lingerSec = 1.3;
      sceneState.actors.push(doctor);
      sceneState.targetYaw = docYaw;
    } else if (kind === 'ta-session') {
      const leftMeet = this._clearPoint(p.x, p.z, baseYaw - 0.38, 1.72);
      const rightMeet = this._clearPoint(p.x, p.z, baseYaw + 0.38, 1.78);
      const leftStart = this._clearPoint(p.x, p.z, baseYaw - 0.50, 2.32);
      const rightStart = this._clearPoint(p.x, p.z, baseYaw + 0.50, 2.38);
      const stuA = this._spawnActor(leftStart.x, leftStart.z, heading(p.x - leftStart.x, p.z - leftStart.z), 'boy');
      const stuB = this._spawnActor(rightStart.x, rightStart.z, heading(p.x - rightStart.x, p.z - rightStart.z), 'girl');
      stuA.startPt = leftStart; stuA.meetPt = leftMeet;
      stuB.startPt = rightStart; stuB.meetPt = rightMeet;
      stuA.departYaw = this._clearDepartYaw(leftMeet.x, leftMeet.z, heading(leftMeet.x - p.x, leftMeet.z - p.z) - 0.45);
      stuB.departYaw = this._clearDepartYaw(rightMeet.x, rightMeet.z, heading(rightMeet.x - p.x, rightMeet.z - p.z) + 0.45);
      stuA.lingerGesture = 'study';
      stuB.lingerGesture = 'namaste';
      sceneState.actors.push(stuA, stuB);
    } else if (kind === 'shuttle-stop') {
      const sideOrder = [baseYaw + Math.PI * 0.5, baseYaw - Math.PI * 0.5];
      let doorAngle = sideOrder[0];
      for (const cand of sideOrder) {
        if (this._spotClear(p.x + Math.sin(cand) * 1.55, p.z - Math.cos(cand) * 1.55, 0.45)) {
          doorAngle = cand;
          break;
        }
      }
      const doorPt = this._clearPoint(p.x, p.z, doorAngle, 1.52, 0.42);
      if (sceneState.action === 'drop' || sceneState.action === 'exchange') {
        const dropper = this._spawnActor(doorPt.x, doorPt.z, heading(p.x - doorPt.x, p.z - doorPt.z));
        dropper.role = 'drop';
        dropper.departYaw = this._clearDepartYaw(doorPt.x, doorPt.z, heading(doorPt.x - p.x, doorPt.z - p.z));
        dropper.lingerGesture = 'idle';
        dropper.lingerSec = 1.7;
        sceneState.actors.push(dropper);
      }
      if (sceneState.action === 'board' || sceneState.action === 'exchange') {
        const waitPt = this._clearPoint(doorPt.x, doorPt.z, doorAngle + 0.35, 2.35, 0.42);
        const boarder = this._spawnActor(waitPt.x, waitPt.z, heading(doorPt.x - waitPt.x, doorPt.z - waitPt.z));
        boarder.role = 'board';
        boarder.startPt = waitPt;
        boarder.meetPt = doorPt;
        boarder.despawnOnFinish = true;
        sceneState.actors.push(boarder);
      }
    } else if (kind === 'tech-repair') {
      const boxPt = this._clearPoint(p.x, p.z, baseYaw, 1.15, 0.40);
      const boxYaw = heading(boxPt.x - p.x, boxPt.z - p.z) || baseYaw;
      const wardenMeet = this._clearPoint(p.x, p.z, boxYaw + 0.56, 1.98);
      const wardenStart = this._clearPoint(p.x, p.z, boxYaw + 0.72, 2.60);
      const terminal = this._spawnProp('terminal', boxPt.x, boxPt.z, heading(p.x - boxPt.x, p.z - boxPt.z));
      const warden = this._spawnActor(wardenStart.x, wardenStart.z, heading(boxPt.x - wardenStart.x, boxPt.z - wardenStart.z));
      warden.startPt = wardenStart;
      warden.meetPt = wardenMeet;
      warden.departYaw = this._clearDepartYaw(wardenMeet.x, wardenMeet.z, heading(wardenMeet.x - p.x, wardenMeet.z - p.z));
      warden.lingerGesture = 'clap';
      warden.lingerSpeed = 0.8;
      if (terminal) {
        sceneState.props.push(terminal);
        sceneState.terminalProp = terminal;
      }
      sceneState.actors.push(warden);
      sceneState.targetYaw = boxYaw;
    } else if (kind === 'medic-triage') {
      const patientPt = this._clearPoint(p.x, p.z, baseYaw, 1.24);
      const patYaw = heading(patientPt.x - p.x, patientPt.z - p.z) || baseYaw;
      const allyMeet = this._clearPoint(p.x, p.z, patYaw - 0.54, 1.95);
      const allyStart = this._clearPoint(p.x, p.z, patYaw - 0.68, 2.55);
      const conePt = this._clearPoint(p.x, p.z, patYaw + 0.68, 1.48, 0.35);
      const patient = this._spawnActor(patientPt.x, patientPt.z, heading(p.x - patientPt.x, p.z - patientPt.z));
      const ally = this._spawnActor(allyStart.x, allyStart.z, heading(patientPt.x - allyStart.x, patientPt.z - allyStart.z));
      ally.startPt = allyStart;
      ally.meetPt = allyMeet;
      patient.departYaw = this._clearDepartYaw(patientPt.x, patientPt.z, heading(patientPt.x - p.x, patientPt.z - p.z));
      ally.departYaw = this._clearDepartYaw(allyMeet.x, allyMeet.z, patient.departYaw - 0.35);
      patient.lingerGesture = 'cheer';
      ally.lingerGesture = 'clap';
      const cone = this._spawnProp('cone', conePt.x, conePt.z, patYaw);
      sceneState.actors.push(patient, ally);
      if (cone) sceneState.props.push(cone);
      sceneState.targetYaw = patYaw;
    } else if (kind === 'cadet-patrol') {
      const leftMeet = this._clearPoint(p.x, p.z, baseYaw - 0.34, 1.82);
      const rightMeet = this._clearPoint(p.x, p.z, baseYaw + 0.34, 1.82);
      const leftStart = this._clearPoint(p.x, p.z, baseYaw - 0.48, 2.30);
      const rightStart = this._clearPoint(p.x, p.z, baseYaw + 0.48, 2.30);
      const a = this._spawnActor(leftStart.x, leftStart.z, heading(rightMeet.x - leftStart.x, rightMeet.z - leftStart.z), 'boy');
      const b = this._spawnActor(rightStart.x, rightStart.z, heading(leftMeet.x - rightStart.x, leftMeet.z - rightStart.z), 'girl');
      a.startPt = leftStart; a.meetPt = leftMeet;
      b.startPt = rightStart; b.meetPt = rightMeet;
      a.departYaw = this._clearDepartYaw(leftMeet.x, leftMeet.z, heading(leftMeet.x - p.x, leftMeet.z - p.z) - 0.4);
      b.departYaw = this._clearDepartYaw(rightMeet.x, rightMeet.z, heading(rightMeet.x - p.x, rightMeet.z - p.z) + 0.4);
      a.lingerGesture = 'idle';
      b.lingerGesture = 'idle';
      sceneState.actors.push(a, b);
    } else if (kind === 'community-service') {
      const debrisPt = this._clearPoint(p.x, p.z, baseYaw, 1.12, 0.38);
      const cleanYaw = heading(debrisPt.x - p.x, debrisPt.z - p.z) || baseYaw;
      const supMeet = this._clearPoint(p.x, p.z, cleanYaw + 0.44, 2.05);
      const supStart = this._clearPoint(p.x, p.z, cleanYaw + 0.56, 2.65);
      const sup = this._spawnActor(supStart.x, supStart.z, heading(p.x - supStart.x, p.z - supStart.z));
      sup.startPt = supStart;
      sup.meetPt = supMeet;
      sup.departYaw = this._clearDepartYaw(supMeet.x, supMeet.z, heading(supMeet.x - p.x, supMeet.z - p.z));
      sup.lingerGesture = 'clap';
      const debris = this._spawnProp('debris', debrisPt.x, debrisPt.z, cleanYaw);
      sceneState.actors.push(sup);
      if (debris) {
        sceneState.props.push(debris);
        sceneState.debrisProp = debris;
      }
      sceneState.targetYaw = cleanYaw;
    } else if (kind === 'study-quiz' || kind === 'badminton-drill') {
      const peerMeet = this._clearPoint(p.x, p.z, baseYaw + 0.24, 2.05);
      const peerStart = this._clearPoint(p.x, p.z, baseYaw + 0.35, 2.55);
      const peer = this._spawnActor(peerStart.x, peerStart.z, heading(p.x - peerStart.x, p.z - peerStart.z));
      peer.startPt = peerStart;
      peer.meetPt = peerMeet;
      peer.departYaw = this._clearDepartYaw(peerMeet.x, peerMeet.z, heading(peerMeet.x - p.x, peerMeet.z - p.z));
      peer.lingerGesture = 'clap';
      peer.lingerSec = 1.1;
      sceneState.actors.push(peer);
      sceneState.targetYaw = heading(peerMeet.x - p.x, peerMeet.z - p.z);
    }

    this._scene = sceneState;
    this._applyStep(sceneState, 0, 0);
    return true;
  }

  _poseActor(item, x, z, yaw, gesture, motion, dt, time) {
    const blend = 1 - Math.exp(-Math.max(dt, 0.016) * 8);
    item.x = x;
    item.z = z;
    item.yaw += turnTo(item.yaw, yaw) * blend;
    item.motion = motion;
    if (item.gesture !== gesture) {
      item.gesture = gesture;
      item.gestureTime = 0;
    } else {
      item.gestureTime = (item.gestureTime || 0) + dt;
    }
    if (motion > 0.05) item.phase += dt * motion * 5.6;
    item.actor.node.position.set(x, this._elevation(), z);
    item.actor.node.rotation.y = -item.yaw;
    const dist = this.player ? Math.hypot(x - this.player.x, z - this.player.z) : 3;
    setDetail(item.actor, dist);
    const animBeat = TIMED_GESTURES.has(gesture) ? item.gestureTime : (time + item.beat);
    animateStudent(item.actor, item.phase, motion, gesture, animBeat, 1);
  }

  _walkProgress(item, t, walkWindow = 0.48) {
    if (!item.startPt || !item.meetPt) return { x: item.x, z: item.z, moving: false };
    const raw = Math.min(1, t / Math.max(0.25, walkWindow));
    const u = ease(raw);
    return {
      x: item.startPt.x + (item.meetPt.x - item.startPt.x) * u,
      z: item.startPt.z + (item.meetPt.z - item.startPt.z) * u,
      moving: raw < 0.96
    };
  }

  _applyStep(scene, dt, time) {
    const p = this.player;
    const t = scene.elapsed;
    const mid = scene.midpoint;
    const beforeMid = t < mid;

    if (p && p.mode === 'walk' && (scene.blocking || Math.abs(p.speed) < 0.2)) {
      p.yaw += turnTo(p.yaw, scene.targetYaw) * (1 - Math.exp(-Math.max(dt, 0.016) * 9));
      if (scene.blocking) this.onFocusCamera?.(scene.targetYaw, false);
    }

    const setWalkEmote = emote => {
      if (p && p.mode === 'walk' && p.emote !== emote) p.setEmote(emote);
    };

    if (scene.kind === 'delivery-handoff') {
      const npc = scene.actors[0];
      const step = this._walkProgress(npc, t, Math.max(0.65, mid * 0.72));
      const reaching = !step.moving && t < mid;
      this._poseActor(npc, step.x, step.z, heading(p.x - step.x, p.z - step.z),
        step.moving ? 'wave' : reaching ? 'handoff' : t < mid + 0.45 ? 'parcel' : 'cheer',
        step.moving ? 1.2 : 0, dt, time);
      setWalkEmote(t < 0.45 ? 'parcel' : beforeMid ? 'handoff' : 'namaste');
    } else if (scene.kind === 'kitchen-prep') {
      const vendor = scene.actors[0];
      const step = this._walkProgress(vendor, t, 0.45);
      this._poseActor(vendor, step.x, step.z, heading(p.x - step.x, p.z - step.z),
        step.moving ? 'wave' : beforeMid ? 'handoff' : 'clap', step.moving ? 1.0 : 0, dt, time);
      setWalkEmote(t < 0.5 ? 'chat' : beforeMid ? 'handoff' : 'parcel');
    } else if (scene.kind === 'phc-checkup') {
      const doc = scene.actors[0];
      const step = this._walkProgress(doc, t, 0.62);
      const medBeat = scene.supplyMode ? (t < mid ? 'handoff' : 'clap')
        : t < mid - 0.1 ? 'inspect' : t < mid + 0.25 ? 'handoff' : 'namaste';
      this._poseActor(doc, step.x, step.z, heading(p.x - step.x, p.z - step.z),
        step.moving ? 'wave' : medBeat, step.moving ? 1.15 : 0, dt, time);
      setWalkEmote(beforeMid ? 'chat' : scene.supplyMode ? 'parcel' : 'tea');
    } else if (scene.kind === 'cafe-order') {
      const barista = scene.actors[0];
      const step = this._walkProgress(barista, t, Math.max(0.55, mid * 0.78));
      this._poseActor(barista, step.x, step.z, heading(p.x - step.x, p.z - step.z),
        step.moving ? 'handoff' : beforeMid ? 'handoff' : 'namaste', step.moving ? 1.15 : 0, dt, time);
      if (p.mode === 'walk' && Math.abs(p.speed) < 0.35) {
        setWalkEmote(beforeMid ? 'chat' : scene.itemGesture);
      }
    } else if (scene.kind === 'ta-session') {
      const [stuA, stuB] = scene.actors;
      const stepA = this._walkProgress(stuA, t, 0.44);
      const stepB = this._walkProgress(stuB, t, 0.48);
      this._poseActor(stuA, stepA.x, stepA.z, heading(p.x - stepA.x, p.z - stepA.z),
        stepA.moving ? 'wave' : beforeMid ? 'chat' : 'clap', stepA.moving ? 1.0 : 0, dt, time);
      this._poseActor(stuB, stepB.x, stepB.z, heading(p.x - stepB.x, p.z - stepB.z),
        stepB.moving ? 'idle' : beforeMid ? 'study' : 'namaste', stepB.moving ? 0.95 : 0, dt, time);
      setWalkEmote(beforeMid ? 'inspect' : 'cheer');
    } else if (scene.kind === 'shuttle-stop') {
      for (const npc of scene.actors) {
        if (npc.role === 'drop') {
          const walkOut = !beforeMid;
          let nx = npc.x, nz = npc.z;
          if (walkOut && dt > 0) {
            const tx = npc.x + Math.sin(npc.departYaw) * 1.15 * dt;
            const tz = npc.z - Math.cos(npc.departYaw) * 1.15 * dt;
            if (this._spotClear(tx, tz, 0.38)) {
              nx = tx; nz = tz;
            }
          }
          this._poseActor(npc, nx, nz, walkOut ? npc.departYaw : heading(p.x - npc.x, p.z - npc.z),
            beforeMid ? 'namaste' : 'idle', walkOut ? 1.15 : 0, dt, time);
        } else {
          const step = this._walkProgress(npc, t, Math.max(0.65, mid * 0.95));
          this._poseActor(npc, step.x, step.z, heading(p.x - step.x, p.z - step.z),
            step.moving ? 'wave' : 'namaste', step.moving ? 1.18 : 0, dt, time);
        }
      }
    } else if (scene.kind === 'tech-repair') {
      const warden = scene.actors[0];
      const step = this._walkProgress(warden, t, 0.5);
      this._poseActor(warden, step.x, step.z, heading(p.x - step.x, p.z - step.z),
        step.moving ? 'wave' : beforeMid ? 'chat' : 'clap', step.moving ? 1.05 : 0, dt, time);
      setWalkEmote(beforeMid ? 'repair' : 'cheer');
      const led = scene.terminalProp?.userData?.led;
      const m = mats();
      if (led && m) {
        led.material = beforeMid ? m.amberLed : m.greenLed;
        if (beforeMid) led.visible = Math.sin(time * 10) > -0.2;
        else led.visible = true;
      }
    } else if (scene.kind === 'medic-triage') {
      const [patient, ally] = scene.actors;
      const stepAlly = this._walkProgress(ally, t, 0.48);
      this._poseActor(patient, patient.x, patient.z, heading(p.x - patient.x, p.z - patient.z),
        beforeMid ? 'injured' : 'cheer', 0, dt, time);
      this._poseActor(ally, stepAlly.x, stepAlly.z, heading(patient.x - stepAlly.x, patient.z - stepAlly.z),
        stepAlly.moving ? 'wave' : beforeMid ? 'wave' : 'clap', stepAlly.moving ? 1.1 : 0, dt, time);
      setWalkEmote(beforeMid ? 'treat' : 'namaste');
    } else if (scene.kind === 'cadet-patrol') {
      const [a, b] = scene.actors;
      const stepA = this._walkProgress(a, t, 0.42);
      const stepB = this._walkProgress(b, t, 0.42);
      const yawA = beforeMid ? heading(stepB.x - stepA.x, stepB.z - stepA.z) : heading(p.x - stepA.x, p.z - stepA.z);
      const yawB = beforeMid ? heading(stepA.x - stepB.x, stepA.z - stepB.z) : heading(p.x - stepB.x, p.z - stepB.z);
      this._poseActor(a, stepA.x, stepA.z, yawA, beforeMid ? 'chat' : 'namaste', stepA.moving ? 0.95 : 0, dt, time);
      this._poseActor(b, stepB.x, stepB.z, yawB, beforeMid ? 'wave' : 'namaste', stepB.moving ? 0.95 : 0, dt, time);
      setWalkEmote(beforeMid ? 'inspect' : 'clap');
    } else if (scene.kind === 'community-service') {
      const sup = scene.actors[0];
      const step = this._walkProgress(sup, t, 0.48);
      this._poseActor(sup, step.x, step.z, heading(p.x - step.x, p.z - step.z),
        step.moving ? 'wave' : beforeMid ? 'inspect' : 'clap', step.moving ? 1.0 : 0, dt, time);
      setWalkEmote(beforeMid ? 'cleanup' : 'namaste');
      if (scene.debrisProp) {
        if (!beforeMid) scene.debrisProp.visible = false;
        else {
          const shrink = Math.max(0.45, 1 - (t / Math.max(0.2, mid)) * 0.55);
          scene.debrisProp.scale.set(shrink, shrink, shrink);
        }
      }
    } else if (scene.kind === 'study-quiz') {
      const peer = scene.actors[0];
      const step = this._walkProgress(peer, t, 0.45);
      this._poseActor(peer, step.x, step.z, heading(p.x - step.x, p.z - step.z),
        step.moving ? 'wave' : beforeMid ? 'study' : 'clap', step.moving ? 0.95 : 0, dt, time);
      if (p.mode === 'walk' && Math.abs(p.speed) < 0.35) setWalkEmote(beforeMid ? 'study' : 'cheer');
    } else if (scene.kind === 'badminton-drill') {
      const partner = scene.actors[0];
      const step = this._walkProgress(partner, t, 0.45);
      this._poseActor(partner, step.x, step.z, heading(p.x - step.x, p.z - step.z),
        step.moving ? 'wave' : beforeMid ? 'badminton' : 'cheer', step.moving ? 1.0 : 0, dt, time);
      if (p.mode === 'walk' && Math.abs(p.speed) < 0.35) setWalkEmote(beforeMid ? 'badminton' : 'clap');
    }
  }

  /**
   * Advance active roleplay scenes and lingering departing NPCs each animation frame.
   */
  update(dt, time) {
    const step = Math.min(0.08, Math.max(0, dt || 0));
    if (this._scene) {
      const scene = this._scene;
      scene.elapsed += step;
      if (!scene.midFired && scene.elapsed >= scene.midpoint) {
        scene.midFired = true;
        scene.onMidpoint?.();
      }
      this._applyStep(scene, step, time);
      if (scene.elapsed >= scene.duration) {
        this._completeScene(scene);
      }
    }
    for (let i = this._lingering.length - 1; i >= 0; i--) {
      const item = this._lingering[i];
      item.lingerElapsed = (item.lingerElapsed || 0) + step;
      if (item.lingerElapsed >= item.lingerSec) {
        disposeStudent(item.actor);
        this._lingering.splice(i, 1);
        continue;
      }
      let nextX = item.x;
      let nextZ = item.z;
      if (item.lingerSpeed > 0.05) {
        for (const steer of [0, 0.65, -0.65]) {
          const tryYaw = item.departYaw + steer;
          const nx = item.x + Math.sin(tryYaw) * item.lingerSpeed * step;
          const nz = item.z - Math.cos(tryYaw) * item.lingerSpeed * step;
          if (this._spotClear(nx, nz, 0.40)) {
            item.departYaw = tryYaw;
            nextX = nx;
            nextZ = nz;
            break;
          }
        }
      }
      this._poseActor(item, nextX, nextZ, item.departYaw, item.lingerGesture, item.lingerSpeed, step, time);
    }
  }

  _completeScene(scene) {
    if (!scene.midFired) {
      scene.midFired = true;
      scene.onMidpoint?.();
    }
    for (const item of scene.actors) {
      if (item.despawnOnFinish || item.lingerSec <= 0) {
        disposeStudent(item.actor);
      } else {
        item.lingerElapsed = 0;
        this._lingering.push(item);
      }
    }
    for (const prop of scene.props) disposeProp(prop);
    if (this.player?.mode === 'walk') {
      this.player.setEmote(scene.keepEmote || 'none');
    }
    this._scene = null;
    if (!scene.doneFired) {
      scene.doneFired = true;
      scene.onComplete?.();
    }
  }

  _teardownScene(scene, runCallbacks = false) {
    if (runCallbacks && !scene.midFired) {
      scene.midFired = true;
      scene.onMidpoint?.();
    }
    for (const item of scene.actors) disposeStudent(item.actor);
    for (const prop of scene.props) disposeProp(prop);
    if (this.player?.mode === 'walk') {
      this.player.setEmote(runCallbacks ? (scene.keepEmote || 'none') : 'none');
    }
    this._scene = null;
    if (runCallbacks && !scene.doneFired) {
      scene.doneFired = true;
      scene.onComplete?.();
    }
  }

  /**
   * Immediately finish the active roleplay cutscene and restore player control.
   */
  skip() {
    if (!this._scene) return false;
    this._teardownScene(this._scene, true);
    return true;
  }

  /**
   * Cancel and clean up all active scenes, NPC actors, and temporary props.
   */
  clear() {
    if (this._scene) this._teardownScene(this._scene, false);
    while (this._lingering.length) {
      const item = this._lingering.pop();
      disposeStudent(item.actor);
    }
  }
}
