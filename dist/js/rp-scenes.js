import { heading, turnTo } from './geo.js';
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

const LABELS = {
  'delivery-handoff': 'Handing over campus delivery...',
  'kitchen-prep': 'Collecting sealed kitchen parcel...',
  'cafe-order': 'Grabbing fresh campus order...',
  'ta-session': 'Mentoring lab students...',
  'shuttle-stop': 'Shuttle passenger stop in progress...',
  'tech-repair': 'Diagnosing & fixing fault unit...',
  'medic-triage': 'Treating student & checking vitals...',
  'cadet-patrol': 'Mediating gate & courtyard check...',
  'community-service': 'Completing campus cleanup duty...',
  'study-quiz': 'Reviewing lecture notes...',
  'badminton-drill': 'Warming up court rally...'
};

const ON_FOOT_SCENES = new Set([
  'delivery-handoff', 'kitchen-prep', 'ta-session', 'tech-repair',
  'medic-triage', 'cadet-patrol', 'community-service'
]);

export class RpDirector {
  /**
   * Coordinates GTA-style 3D roleplay interactions, prop handoffs, and NPC micro-cutscenes.
   */
  constructor(scene, campus, player, fleet, onVehicleChange) {
    this.scene = scene;
    this.campus = campus;
    this.player = player;
    this.fleet = fleet;
    this.onVehicleChange = onVehicleChange;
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
    if (!p || p.mode === 'walk') return false;
    p.speed = 0;
    p.yawRate = 0;
    p.slip = 0;
    if (!this.fleet?.exit?.(p)) {
      this.fleet?.park?.(p);
      p.setMode('walk');
    }
    this.onVehicleChange?.();
    return true;
  }

  _clearPoint(originX, originZ, angle, dist) {
    const fallback = { x: originX, z: originZ };
    const offsets = [0, 0.38, -0.38, 0.78, -0.78, 1.3, -1.3];
    for (const off of offsets) {
      const a = angle + off;
      const px = originX + Math.sin(a) * dist;
      const pz = originZ - Math.cos(a) * dist;
      const clear = standClear(this.campus, px, pz, null);
      if (clear) return clear;
    }
    return fallback;
  }

  _spawnActor(x, z, yaw, gender = null) {
    const rand = () => this._nextRandom();
    const chosenGender = gender || (rand() < 0.55 ? 'boy' : 'girl');
    const actor = makeStudent(randomProfile(chosenGender, rand));
    actor.node.position.set(x, 0, z);
    actor.node.rotation.y = -yaw;
    this.scene?.add?.(actor.node);
    return {
      actor,
      x,
      z,
      yaw,
      phase: rand() * 5,
      beat: rand() * 6,
      motion: 0,
      gesture: 'idle',
      route: null,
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
    prop.position.set(x, 0, z);
    prop.rotation.y = -yaw;
    this.scene?.add?.(prop);
    return prop;
  }

  /**
   * Launch an animated 3D roleplay scene (`delivery-handoff`, `kitchen-prep`, `ta-session`,
   * `shuttle-stop`, `tech-repair`, `medic-triage`, `cadet-patrol`, `community-service`, etc.).
   */
  play(kind, options = {}) {
    if (this._scene) this._teardownScene(this._scene, true);
    const onFoot = options.onFoot ?? ON_FOOT_SCENES.has(kind);
    if (onFoot) this._ensureOnFoot();
    else if (kind === 'shuttle-stop' && this.player) {
      this.player.speed = 0;
      this.player.yawRate = 0;
      this.player.slip = 0;
    }

    const p = this.player;
    const baseYaw = Number.isFinite(p?.yaw) ? p.yaw : 0;
    const blocking = options.blocking ?? (kind !== 'cafe-order' && kind !== 'study-quiz' && kind !== 'badminton-drill');
    const duration = options.duration ?? (
      kind === 'medic-triage' ? 2.4 :
      kind === 'tech-repair' ? 2.3 :
      kind === 'ta-session' || kind === 'cadet-patrol' ? 2.2 :
      kind === 'community-service' ? 2.15 :
      kind === 'shuttle-stop' || kind === 'delivery-handoff' ? 2.05 : 1.9
    );
    const midpoint = options.midpoint ?? duration * 0.52;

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
      targetYaw: baseYaw,
      actors: [],
      props: [],
      terminalProp: null,
      debrisProp: null
    };

    const focusPt = this._clearPoint(p.x, p.z, baseYaw + 0.12, 1.15);
    sceneState.targetYaw = heading(focusPt.x - p.x, focusPt.z - p.z) || baseYaw;

    if (kind === 'delivery-handoff' || kind === 'cafe-order') {
      const startPt = this._clearPoint(p.x, p.z, baseYaw + (kind === 'cafe-order' ? -0.35 : 0.22), 3.4);
      const meetPt = this._clearPoint(p.x, p.z, baseYaw + (kind === 'cafe-order' ? -0.18 : 0.12), 1.16);
      const npc = this._spawnActor(startPt.x, startPt.z, heading(p.x - startPt.x, p.z - startPt.z));
      npc.startPt = startPt;
      npc.meetPt = meetPt;
      npc.departYaw = heading(startPt.x - meetPt.x, startPt.z - meetPt.z);
      npc.lingerGesture = kind === 'delivery-handoff' ? 'parcel' : 'namaste';
      npc.lingerSec = 1.6;
      sceneState.actors.push(npc);
      sceneState.targetYaw = heading(meetPt.x - p.x, meetPt.z - p.z);
    } else if (kind === 'kitchen-prep') {
      const vendorPt = this._clearPoint(p.x, p.z, baseYaw, 2.05);
      const cratePt = this._clearPoint(p.x, p.z, baseYaw, 1.25);
      const vendor = this._spawnActor(vendorPt.x, vendorPt.z, heading(p.x - vendorPt.x, p.z - vendorPt.z));
      vendor.lingerGesture = 'clap';
      vendor.lingerSec = 1.1;
      vendor.lingerSpeed = 0;
      const crate = this._spawnProp('crate', cratePt.x, cratePt.z, baseYaw);
      sceneState.actors.push(vendor);
      if (crate) sceneState.props.push(crate);
      sceneState.targetYaw = heading(vendorPt.x - p.x, vendorPt.z - p.z);
    } else if (kind === 'ta-session') {
      const leftPt = this._clearPoint(p.x, p.z, baseYaw - 0.38, 1.75);
      const rightPt = this._clearPoint(p.x, p.z, baseYaw + 0.36, 1.85);
      const stuA = this._spawnActor(leftPt.x, leftPt.z, heading(p.x - leftPt.x, p.z - leftPt.z), 'boy');
      const stuB = this._spawnActor(rightPt.x, rightPt.z, heading(p.x - rightPt.x, p.z - rightPt.z), 'girl');
      stuA.departYaw = heading(leftPt.x - p.x, leftPt.z - p.z) - 0.5;
      stuB.departYaw = heading(rightPt.x - p.x, rightPt.z - p.z) + 0.5;
      stuA.lingerGesture = 'study';
      stuB.lingerGesture = 'namaste';
      sceneState.actors.push(stuA, stuB);
    } else if (kind === 'shuttle-stop') {
      const doorAngle = baseYaw + Math.PI * 0.5;
      const doorPt = this._clearPoint(p.x, p.z, doorAngle, 1.48);
      if (sceneState.action === 'drop' || sceneState.action === 'exchange') {
        const dropper = this._spawnActor(doorPt.x, doorPt.z, heading(p.x - doorPt.x, p.z - doorPt.z));
        dropper.role = 'drop';
        dropper.departYaw = heading(doorPt.x - p.x, doorPt.z - p.z);
        dropper.lingerGesture = 'idle';
        dropper.lingerSec = 1.7;
        sceneState.actors.push(dropper);
      }
      if (sceneState.action === 'board' || sceneState.action === 'exchange') {
        const waitPt = this._clearPoint(p.x, p.z, doorAngle + 0.28, 3.6);
        const boarder = this._spawnActor(waitPt.x, waitPt.z, heading(doorPt.x - waitPt.x, doorPt.z - waitPt.z));
        boarder.role = 'board';
        boarder.startPt = waitPt;
        boarder.meetPt = doorPt;
        boarder.despawnOnFinish = true;
        sceneState.actors.push(boarder);
      }
    } else if (kind === 'tech-repair') {
      const boxPt = this._clearPoint(p.x, p.z, baseYaw, 1.15);
      const wardenPt = this._clearPoint(p.x, p.z, baseYaw + 0.55, 2.05);
      const terminal = this._spawnProp('terminal', boxPt.x, boxPt.z, heading(p.x - boxPt.x, p.z - boxPt.z));
      const warden = this._spawnActor(wardenPt.x, wardenPt.z, heading(boxPt.x - wardenPt.x, boxPt.z - wardenPt.z));
      warden.departYaw = heading(wardenPt.x - p.x, wardenPt.z - p.z);
      warden.lingerGesture = 'clap';
      warden.lingerSpeed = 0.7;
      if (terminal) {
        sceneState.props.push(terminal);
        sceneState.terminalProp = terminal;
      }
      sceneState.actors.push(warden);
      sceneState.targetYaw = heading(boxPt.x - p.x, boxPt.z - p.z);
    } else if (kind === 'medic-triage') {
      const patientPt = this._clearPoint(p.x, p.z, baseYaw, 1.2);
      const allyPt = this._clearPoint(p.x, p.z, baseYaw - 0.52, 2.05);
      const conePt = this._clearPoint(p.x, p.z, baseYaw + 0.65, 1.45);
      const patient = this._spawnActor(patientPt.x, patientPt.z, heading(p.x - patientPt.x, p.z - patientPt.z));
      const ally = this._spawnActor(allyPt.x, allyPt.z, heading(patientPt.x - allyPt.x, patientPt.z - allyPt.z));
      patient.departYaw = heading(patientPt.x - p.x, patientPt.z - p.z);
      ally.departYaw = patient.departYaw - 0.3;
      patient.lingerGesture = 'cheer';
      ally.lingerGesture = 'clap';
      const cone = this._spawnProp('cone', conePt.x, conePt.z, baseYaw);
      sceneState.actors.push(patient, ally);
      if (cone) sceneState.props.push(cone);
      sceneState.targetYaw = heading(patientPt.x - p.x, patientPt.z - p.z);
    } else if (kind === 'cadet-patrol') {
      const leftPt = this._clearPoint(p.x, p.z, baseYaw - 0.34, 1.85);
      const rightPt = this._clearPoint(p.x, p.z, baseYaw + 0.34, 1.85);
      const a = this._spawnActor(leftPt.x, leftPt.z, heading(rightPt.x - leftPt.x, rightPt.z - leftPt.z), 'boy');
      const b = this._spawnActor(rightPt.x, rightPt.z, heading(leftPt.x - rightPt.x, leftPt.z - rightPt.z), 'girl');
      a.departYaw = heading(leftPt.x - p.x, leftPt.z - p.z);
      b.departYaw = heading(rightPt.x - p.x, rightPt.z - p.z);
      a.lingerGesture = 'idle';
      b.lingerGesture = 'idle';
      sceneState.actors.push(a, b);
    } else if (kind === 'community-service') {
      const debrisPt = this._clearPoint(p.x, p.z, baseYaw, 1.1);
      const supPt = this._clearPoint(p.x, p.z, baseYaw + 0.42, 2.15);
      const sup = this._spawnActor(supPt.x, supPt.z, heading(p.x - supPt.x, p.z - supPt.z));
      sup.departYaw = heading(supPt.x - p.x, supPt.z - p.z);
      sup.lingerGesture = 'clap';
      const debris = this._spawnProp('debris', debrisPt.x, debrisPt.z, baseYaw);
      sceneState.actors.push(sup);
      if (debris) {
        sceneState.props.push(debris);
        sceneState.debrisProp = debris;
      }
      sceneState.targetYaw = heading(debrisPt.x - p.x, debrisPt.z - p.z);
    } else if (kind === 'study-quiz' || kind === 'badminton-drill') {
      const peerPt = this._clearPoint(p.x, p.z, baseYaw + 0.25, 2.1);
      const peer = this._spawnActor(peerPt.x, peerPt.z, heading(p.x - peerPt.x, p.z - peerPt.z));
      peer.lingerGesture = 'clap';
      peer.lingerSec = 1.1;
      sceneState.actors.push(peer);
      sceneState.targetYaw = heading(peerPt.x - p.x, peerPt.z - p.z);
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
    item.gesture = gesture;
    if (motion > 0.05) item.phase += dt * motion * 5.6;
    item.actor.node.position.set(x, 0, z);
    item.actor.node.rotation.y = -item.yaw;
    const dist = this.player ? Math.hypot(x - this.player.x, z - this.player.z) : 3;
    setDetail(item.actor, dist);
    animateStudent(item.actor, item.phase, motion, gesture, time + item.beat, 1);
  }

  _applyStep(scene, dt, time) {
    const p = this.player;
    const t = scene.elapsed;
    const mid = scene.midpoint;
    const beforeMid = t < mid;

    if (p && p.mode === 'walk' && (scene.blocking || Math.abs(p.speed) < 0.2)) {
      p.yaw += turnTo(p.yaw, scene.targetYaw) * (1 - Math.exp(-Math.max(dt, 0.016) * 9));
    }

    const setWalkEmote = emote => {
      if (p && p.mode === 'walk' && p.emote !== emote) p.setEmote(emote);
    };

    if (scene.kind === 'delivery-handoff') {
      const npc = scene.actors[0];
      const walkU = Math.min(1, t / Math.max(0.55, mid * 0.85));
      const x = npc.startPt.x + (npc.meetPt.x - npc.startPt.x) * walkU;
      const z = npc.startPt.z + (npc.meetPt.z - npc.startPt.z) * walkU;
      const walking = walkU < 0.99;
      this._poseActor(npc, x, z, heading(p.x - x, p.z - z),
        walking ? 'wave' : beforeMid ? 'wave' : t < mid + 0.4 ? 'parcel' : 'cheer',
        walking ? 1.18 : 0, dt, time);
      setWalkEmote(beforeMid ? 'handoff' : 'namaste');
    } else if (scene.kind === 'kitchen-prep') {
      const vendor = scene.actors[0];
      this._poseActor(vendor, vendor.x, vendor.z, heading(p.x - vendor.x, p.z - vendor.z),
        beforeMid ? 'handoff' : 'clap', 0, dt, time);
      setWalkEmote(beforeMid ? 'chat' : 'parcel');
    } else if (scene.kind === 'cafe-order') {
      const barista = scene.actors[0];
      const walkU = Math.min(1, t / Math.max(0.5, mid * 0.85));
      const x = barista.startPt.x + (barista.meetPt.x - barista.startPt.x) * walkU;
      const z = barista.startPt.z + (barista.meetPt.z - barista.startPt.z) * walkU;
      const walking = walkU < 0.99;
      this._poseActor(barista, x, z, heading(p.x - x, p.z - z),
        walking ? 'handoff' : beforeMid ? 'handoff' : 'namaste', walking ? 1.1 : 0, dt, time);
      if (p.mode === 'walk' && Math.abs(p.speed) < 0.35) {
        setWalkEmote(beforeMid ? 'chat' : scene.itemGesture);
      }
    } else if (scene.kind === 'ta-session') {
      const [stuA, stuB] = scene.actors;
      this._poseActor(stuA, stuA.x, stuA.z, heading(p.x - stuA.x, p.z - stuA.z), beforeMid ? 'chat' : 'clap', 0, dt, time);
      this._poseActor(stuB, stuB.x, stuB.z, heading(p.x - stuB.x, p.z - stuB.z), beforeMid ? 'study' : 'namaste', 0, dt, time);
      setWalkEmote(beforeMid ? 'inspect' : 'cheer');
    } else if (scene.kind === 'shuttle-stop') {
      for (const npc of scene.actors) {
        if (npc.role === 'drop') {
          const walkOut = !beforeMid;
          const stepDist = walkOut ? Math.min(1.6, (t - mid) * 1.15) : 0;
          const x = npc.x + (walkOut ? Math.sin(npc.departYaw) * 1.15 * dt : 0);
          const z = npc.z + (walkOut ? -Math.cos(npc.departYaw) * 1.15 * dt : 0);
          const clear = stepDist > 0 ? standClear(this.campus, x, z, { x: npc.x, z: npc.z }) : { x: npc.x, z: npc.z };
          this._poseActor(npc, clear.x, clear.z, walkOut ? npc.departYaw : heading(p.x - npc.x, p.z - npc.z),
            beforeMid ? 'namaste' : 'idle', walkOut ? 1.15 : 0, dt, time);
        } else {
          const walkU = Math.min(1, t / Math.max(0.65, mid * 0.95));
          const x = npc.startPt.x + (npc.meetPt.x - npc.startPt.x) * walkU;
          const z = npc.startPt.z + (npc.meetPt.z - npc.startPt.z) * walkU;
          const walking = walkU < 0.99;
          this._poseActor(npc, x, z, heading(p.x - x, p.z - z), walking ? 'wave' : 'namaste', walking ? 1.18 : 0, dt, time);
        }
      }
    } else if (scene.kind === 'tech-repair') {
      const warden = scene.actors[0];
      this._poseActor(warden, warden.x, warden.z, heading(p.x - warden.x, p.z - warden.z),
        beforeMid ? 'chat' : 'clap', 0, dt, time);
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
      this._poseActor(patient, patient.x, patient.z, heading(p.x - patient.x, p.z - patient.z),
        beforeMid ? 'injured' : 'cheer', 0, dt, time);
      this._poseActor(ally, ally.x, ally.z, heading(patient.x - ally.x, patient.z - ally.z),
        beforeMid ? 'wave' : 'clap', 0, dt, time);
      setWalkEmote(beforeMid ? 'treat' : 'namaste');
    } else if (scene.kind === 'cadet-patrol') {
      const [a, b] = scene.actors;
      const yawA = beforeMid ? heading(b.x - a.x, b.z - a.z) : heading(p.x - a.x, p.z - a.z);
      const yawB = beforeMid ? heading(a.x - b.x, a.z - b.z) : heading(p.x - b.x, p.z - b.z);
      this._poseActor(a, a.x, a.z, yawA, beforeMid ? 'chat' : 'namaste', 0, dt, time);
      this._poseActor(b, b.x, b.z, yawB, beforeMid ? 'wave' : 'namaste', 0, dt, time);
      setWalkEmote(beforeMid ? 'inspect' : 'clap');
    } else if (scene.kind === 'community-service') {
      const sup = scene.actors[0];
      this._poseActor(sup, sup.x, sup.z, heading(p.x - sup.x, p.z - sup.z),
        beforeMid ? 'inspect' : 'clap', 0, dt, time);
      setWalkEmote(beforeMid ? 'cleanup' : 'namaste');
      if (scene.debrisProp && !beforeMid) scene.debrisProp.visible = false;
    } else if (scene.kind === 'study-quiz') {
      const peer = scene.actors[0];
      this._poseActor(peer, peer.x, peer.z, heading(p.x - peer.x, p.z - peer.z),
        beforeMid ? 'study' : 'clap', 0, dt, time);
      if (p.mode === 'walk' && Math.abs(p.speed) < 0.35) setWalkEmote('study');
    } else if (scene.kind === 'badminton-drill') {
      const partner = scene.actors[0];
      this._poseActor(partner, partner.x, partner.z, heading(p.x - partner.x, p.z - partner.z),
        beforeMid ? 'badminton' : 'clap', 0, dt, time);
      if (p.mode === 'walk' && Math.abs(p.speed) < 0.35) setWalkEmote('badminton');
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
        const dx = Math.sin(item.departYaw) * item.lingerSpeed * step;
        const dz = -Math.cos(item.departYaw) * item.lingerSpeed * step;
        const clear = standClear(this.campus, item.x + dx, item.z + dz, null);
        if (clear) {
          nextX = clear.x;
          nextZ = clear.z;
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
