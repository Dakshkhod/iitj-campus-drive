import { heading, turnTo } from './geo.js';
import { animateStudent, makeStudent, setDetail } from './player.js';
import { placePoint, roadsidePosition, seededRandom, standClear } from './street.js';

const T = globalThis.THREE;

const GUARD_POSTS = [
  { name: 'Security Checkpost', officer: 'Head Guard Rajendra Singh', badge: 'SEC-01', patrolTo: 'Security Checking' },
  { name: 'Exit Gate 2', officer: 'Guard Vikram Rathore', badge: 'SEC-04', patrolTo: 'Hostel G1' },
  { name: 'Brain Tree', officer: 'Guard Mahendra Patel', badge: 'SEC-07', patrolTo: 'IITJ Fountain' },
  { name: 'LHC', officer: 'Guard Suresh Bishnoi', badge: 'SEC-11', patrolTo: 'Library and Computer Centre' },
  { name: 'Admin wing', officer: 'Chief Officer R.K. Sharma', badge: 'SEC-02', patrolTo: 'Office of Administration' },
  { name: 'Shamiyana', officer: 'GuardHarish Gehlot', badge: 'SEC-14', patrolTo: 'New Tapri' },
  { name: 'Hostel B1', officer: 'Guard Rameshwar', badge: 'SEC-18', patrolTo: 'New Mess' },
  { name: 'Akash Complex', officer: 'Guard Devendra', badge: 'SEC-21', patrolTo: 'Pronite Ground' }
];

const RESTRICTED_ZONES = ['Director Bungalow', 'Ess 09 Sub Station', 'Admin wing'];
const ZERO_TOLERANCE_ZONES = ['LHC', 'Library and Computer Centre', 'Admin wing', 'PHC', 'Security Checkpost'];

const capCrownGeo = new T.CylinderGeometry(.096, .102, .058, 16);
const capBrimGeo = new T.CylinderGeometry(.112, .112, .012, 16, 1, false, -Math.PI * .38, Math.PI * .76);
const badgeGeo = new T.BoxGeometry(.026, .030, .010);
const beltGeo = new T.BoxGeometry(.315, .036, .195);
const vestStripGeo = new T.BoxGeometry(.305, .045, .192);
const batonGeo = new T.CylinderGeometry(.014, .017, .34, 10);
const alertGeo = new T.OctahedronGeometry(.11, 0);

const capMat = new T.MeshStandardMaterial({ color: 0x1a2b44, roughness: .55 });
const brimMat = new T.MeshStandardMaterial({ color: 0x0e1520, roughness: .28, metalness: .18 });
const goldMat = new T.MeshStandardMaterial({ color: 0xf6ca4c, roughness: .28, metalness: .65 });
const neonMat = new T.MeshStandardMaterial({ color: 0xdff248, emissive: 0x4b5c08, roughness: .42 });
const batonMat = new T.MeshStandardMaterial({ color: 0x161a20, roughness: .42, metalness: .25 });

function routeLength(points) {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return len;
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

function makeGuardActor(random) {
  const skinTones = [0x9e6550, 0xad7256, 0x8d5a45, 0xb88162];
  const beards = ['mustache', 'stubble', 'none', 'beard'];
  const actor = makeStudent({
    gender: 'boy',
    outfit: 'jacket',
    bottomStyle: 'cargos',
    top: 0x203756,
    bottom: 0x18212d,
    hairStyle: 'fade',
    hairColor: 0x1a1715,
    beard: beards[Math.floor(random() * beards.length)],
    eyewear: random() < .25 ? 'shades' : 'none',
    skin: skinTones[Math.floor(random() * skinTones.length)],
    shoes: 0x16181c,
    backpack: false,
    height: 1.04
  });

  // Peaked security cap mounted onto the head height of spine.
  const cap = new T.Group();
  cap.position.set(0, .618 + .078, -.012);
  const crown = new T.Mesh(capCrownGeo, capMat);
  const band = new T.Mesh(new T.CylinderGeometry(.098, .098, .016, 16), goldMat);
  band.position.y = -.018;
  const brim = new T.Mesh(capBrimGeo, brimMat);
  brim.position.set(0, -.026, -.025);
  brim.rotation.y = Math.PI;
  const emblem = new T.Mesh(badgeGeo, goldMat);
  emblem.position.set(0, .005, -.098);
  cap.add(crown, band, brim, emblem);
  actor.spine.add(cap);

  // Reflective tactical belt & chest security strip.
  const belt = new T.Mesh(beltGeo, brimMat);
  belt.position.set(0, .085, 0);
  const vest = new T.Mesh(vestStripGeo, neonMat);
  vest.position.set(0, .25, 0);
  const chestBadge = new T.Mesh(badgeGeo, goldMat);
  chestBadge.position.set(-.072, .34, -.098);
  actor.spine.add(belt, vest, chestBadge);

  // Security baton / night torch on right forearm.
  const baton = new T.Mesh(batonGeo, batonMat);
  baton.position.set(.005, -.22, -.12);
  baton.rotation.x = Math.PI * .42;
  actor.arms[1].userData.forearm.add(baton);
  actor.baton = baton;

  // Overhead alert diamond (visible when guard spots violation / pursues).
  const alertMat = new T.MeshBasicMaterial({ color: 0xffb347 });
  const alertMarker = new T.Mesh(alertGeo, alertMat);
  alertMarker.position.set(0, 2.02, 0);
  alertMarker.visible = false;
  actor.node.add(alertMarker);
  actor.alertMarker = alertMarker;
  return actor;
}

export const RULES_CATALOG = [
  { id: 'brawl', label: 'Campus Brawl / Public Assault', fine: 160, heat: 1, severity: 'moderate' },
  { id: 'trespass', label: 'Restricted Block Entry', fine: 100, heat: 1, severity: 'minor' },
  { id: 'evade', label: 'Evading Campus Security Inspection', fine: 120, heat: 2, severity: 'moderate' }
];

const RULE_BY_ID = new Map(RULES_CATALOG.map(r => [r.id, r]));

/**
 * Campus Security patrol, rule monitoring, invigilation, hearing, and busted simulation.
 */
export class SecurityForce {
  constructor(scene, campus, seed = 202612) {
    this.scene = scene;
    this.campus = campus;
    this.random = seededRandom(seed);
    this.time = 0;
    this.guards = [];
    this.heat = 0;
    this.charges = [];
    this.evadeCooldown = 0;
    this.lastViolationAt = new Map();
    this.alertGraceUntil = 0;
    this.detainedUntil = 0;
    this.bustedCooldownUntil = 0;
    this.lastAlertMsg = '';
    this.lastAlertAt = 0;

    this.restrictedSpots = RESTRICTED_ZONES.map(n => placePoint(campus, n)).filter(Boolean);
    this.zeroToleranceSpots = ZERO_TOLERANCE_ZONES.map(n => placePoint(campus, n)).filter(Boolean);
    this.checkpost = placePoint(campus, 'Security Checkpost') || placePoint(campus, 'Security Checking') || { x: 0, z: 0 };

    for (const spec of GUARD_POSTS) {
      const start = placePoint(campus, spec.name);
      const end = placePoint(campus, spec.patrolTo);
      if (!start) continue;
      const anchor = roadsidePosition(campus, start, 'walk', this.random) || { ...start, yaw: 0 };
      const points = end ? campus.route(start, end, 'walk') : [];
      const len = routeLength(points);
      this.guards.push({
        id: spec.badge,
        officer: spec.officer.replace('GuardHarish', 'Guard Harish'),
        post: spec.name,
        home: anchor,
        points: len > 12 ? points : null,
        length: len,
        offset: this.random() * Math.max(1, len),
        pace: 1.25 + this.random() * .2,
        x: anchor.x,
        z: anchor.z,
        yaw: anchor.yaw || 0,
        phase: this.random() * 8,
        state: 'patrol', // patrol | warn | chase
        actor: null,
        visible: false
      });
    }
  }

  ensureGuard(guard) {
    if (guard.actor) return guard.actor;
    const actor = makeGuardActor(this.random);
    actor.node.position.set(guard.x, 0, guard.z);
    actor.node.visible = false;
    this.scene.add(actor.node);
    guard.actor = actor;
    return actor;
  }

  patrolTarget(guard, time) {
    if (!guard.points) return { x: guard.home.x, z: guard.home.z, yaw: guard.home.yaw, motion: 0 };
    const dist = (time * guard.pace + guard.offset) % (2 * guard.length + 12);
    const backward = dist >= guard.length + 6;
    const along = backward ? 2 * guard.length + 6 - dist : dist;
    const pos = linePoint(guard.points, Math.max(0, Math.min(along, guard.length)));
    const waiting = along < 0 || along > guard.length;
    return { ...pos, yaw: pos.yaw + (backward ? Math.PI : 0), motion: waiting ? 0 : guard.pace };
  }

  nearestGuard(x, z) {
    let best = null, bestDist = Infinity;
    for (const guard of this.guards) {
      const d = Math.hypot(guard.x - x, guard.z - z);
      if (d < bestDist) { bestDist = d; best = guard; }
    }
    return best ? { guard: best, distance: bestDist } : null;
  }

  addViolation(ruleId, note, nowMs = performance.now(), { force = false } = {}) {
    const rule = RULE_BY_ID.get(ruleId);
    if (!rule) return null;
    const cooldown = ruleId === 'evade' ? 12000 : 18000;
    const prev = this.lastViolationAt.get(ruleId) || -Infinity;
    if (!force && nowMs - prev < cooldown) return null;
    this.lastViolationAt.set(ruleId, nowMs);

    const existing = this.charges.find(c => c.id === ruleId);
    if (existing) {
      existing.count += 1;
      existing.fine += Math.round(rule.fine * .5);
      if (note) existing.note = note;
    } else {
      this.charges.push({ id: ruleId, label: rule.label, fine: rule.fine, count: 1, note: note || rule.label, severity: rule.severity });
    }
    this.heat = Math.min(3, this.heat + rule.heat);
    this.evadeCooldown = 8;
    this.alertGraceUntil = nowMs + 3400;
    return { rule, heat: this.heat };
  }

  reportCombat(player, activeJobId, nowMs = performance.now(), options = {}) {
    if (activeJobId === 'cadet') return null;
    const near = this.nearestGuard(player.x, player.z);
    const inZeroZone = this.zeroToleranceSpots.some(s => Math.hypot(s.x - player.x, s.z - player.z) < 24);
    if (options?.hitPeer === false && (!near || near.distance > 7) && !inZeroZone) return null;
    if ((!near || near.distance > 26) && !inZeroZone) return null;
    return this.addViolation('brawl', inZeroZone ? 'Altercation inside academic/admin block' : 'Public scuffle witnessed by Guard', nowMs);
  }

  /**
   * Evaluate live movement/position for casual campus security warnings (vehicles may drive freely anywhere).
   */
  evaluateRules(player, context = {}, nowMs = performance.now()) {
    if (nowMs < this.bustedCooldownUntil || context.paused || context.inActivity || context.inTrial || context.inInterior) return null;
    const near = this.nearestGuard(player.x, player.z);
    const nearDist = near ? near.distance : Infinity;
    const onCadetShift = context.activeJobId === 'cadet';
    const onTechOrMedic = context.activeJobId === 'tech' || context.activeJobId === 'medic';

    // Restricted utility/admin core when entered deeply right near a patrol guard without a duty shift.
    if (!onCadetShift && !onTechOrMedic) {
      const trespass = this.restrictedSpots.find(s => Math.hypot(s.x - player.x, s.z - player.z) < 9.5);
      if (trespass && nearDist < 32) {
        return this.addViolation('trespass', 'Entered restricted utility/admin core without duty pass', nowMs);
      }
    }

    return null;
  }

  /**
   * Step guard patrols, alert/chase AI, evasion cooldown, and check if a guard catches the player.
   */
  update(dt, player, context = {}, nowMs = performance.now()) {
    this.time += dt;
    const time = this.time;
    const events = { violation: null, caughtBy: null, evaded: false };

    const viol = this.evaluateRules(player, context, nowMs);
    if (viol) events.violation = viol;

    const activePursuit = this.heat > 0 && !context.inInterior && !context.inActivity && nowMs >= this.bustedCooldownUntil;
    const ranked = this.guards.map(g => ({ guard: g, dist: Math.hypot(g.x - player.x, g.z - player.z) }))
      .sort((a, b) => a.dist - b.dist);

    const chasers = new Set();
    if (activePursuit) {
      const maxChasers = this.heat >= 2 ? 2 : 1;
      for (const item of ranked) {
        if (chasers.size >= maxChasers) break;
        if (item.dist < 72) chasers.add(item.guard);
      }
    }

    let closestPursuerDist = Infinity;
    for (const { guard, dist } of ranked) {
      const inspecting = context.inspectingGuardId === guard.id;
      const chasing = !inspecting && chasers.has(guard);
      guard.state = inspecting ? 'inspect' : chasing ? (this.heat >= 2 ? 'chase' : 'warn') : 'patrol';

      let tx, tz, tyaw, speed;
      if (inspecting) {
        const target = context.inspectTarget || player;
        const dx = target.x - guard.x, dz = target.z - guard.z;
        if (Math.hypot(dx, dz) > 0.05) {
          guard.yaw += turnTo(guard.yaw, heading(dx, dz)) * Math.min(1, Math.max(dt, 0.016) * 8);
        }
        speed = 0;
      } else if (chasing) {
        closestPursuerDist = Math.min(closestPursuerDist, dist);
        const targetPos = standClear(this.campus, player.x, player.z, { x: guard.x, z: guard.z });
        tx = targetPos.x;
        tz = targetPos.z;
        const dx = tx - guard.x, dz = tz - guard.z;
        const gap = Math.hypot(dx, dz) || 1;
        tyaw = heading(dx, dz);
        speed = this.heat === 3 ? 5.2 : this.heat === 2 ? 4.4 : 3.2;
        const step = Math.min(gap, speed * dt);
        const nx = guard.x + (dx / gap) * step;
        const nz = guard.z + (dz / gap) * step;
        if (!this.campus.blocked(nx, nz, .32)) {
          guard.x = nx;
          guard.z = nz;
        } else {
          // Slide around minor corners while pursuing.
          if (!this.campus.blocked(nx, guard.z, .32)) guard.x = nx;
          else if (!this.campus.blocked(guard.x, nz, .32)) guard.z = nz;
        }
        guard.yaw += turnTo(guard.yaw, tyaw) * Math.min(1, dt * 8);
      } else {
        const pose = this.patrolTarget(guard, time);
        speed = pose.motion;
        if (Math.hypot(pose.x - guard.x, pose.z - guard.z) > 12) {
          guard.x = pose.x;
          guard.z = pose.z;
          guard.yaw = pose.yaw;
        } else {
          const blend = 1 - Math.exp(-dt * 4.5);
          guard.x += (pose.x - guard.x) * blend;
          guard.z += (pose.z - guard.z) * blend;
          guard.yaw += turnTo(guard.yaw, pose.yaw) * blend;
        }
      }

      const dPlayer = Math.hypot(guard.x - player.x, guard.z - player.z);
      const shouldShow = dPlayer < (context.night ? 86 : 112);
      if (shouldShow) {
        const actor = this.ensureGuard(guard);
        actor.node.visible = true;
        guard.visible = true;
        setDetail(actor, dPlayer);
        actor.node.position.set(guard.x, 0, guard.z);
        actor.node.rotation.y = -guard.yaw;
        guard.phase += dt * speed * 5.8;
        if (actor.baton) actor.baton.visible = !inspecting;
        const guardGesture = inspecting ? 'inspect' : chasing && dPlayer < 7 ? 'wave' : 'idle';
        animateStudent(actor, guard.phase, speed, guardGesture, time + guard.offset, 1);
        if (actor.alertMarker) {
          actor.alertMarker.visible = chasing;
          if (chasing) {
            actor.alertMarker.rotation.y = time * 4.2;
            actor.alertMarker.material.color.setHex(this.heat >= 2 ? 0xff4f5e : 0xffbe4a);
          }
        }
      } else if (guard.actor) {
        guard.actor.node.visible = false;
        guard.visible = false;
      }

      // Catch condition: guard reaches close enough when player is slow or cornered.
      const catchRadius = player.mode === 'walk' ? 2.4 : 3.8;
      const slowEnough = player.mode === 'walk' || Math.abs(player.speed) * 3.6 < 10;
      if (chasing && !events.caughtBy && nowMs > this.alertGraceUntil && dPlayer <= catchRadius && slowEnough) {
        events.caughtBy = guard;
      }
    }

    // Cooldown when player gets clear of all pursuing guards.
    if (this.heat > 0) {
      if (closestPursuerDist > 34 || context.inInterior) {
        this.evadeCooldown -= dt;
        if (this.evadeCooldown <= 0) {
          this.clearHeat(false);
          events.evaded = true;
        }
      } else {
        this.evadeCooldown = Math.min(8, this.evadeCooldown + dt * .3);
      }
    }

    return events;
  }

  collides(x, z, radius) {
    for (const guard of this.guards) {
      if (!guard.visible) continue;
      if (Math.hypot(guard.x - x, guard.z - z) < radius + .26) return true;
    }
    return false;
  }

  clearHeat(clearCharges = true) {
    this.heat = 0;
    this.evadeCooldown = 0;
    if (clearCharges) this.charges = [];
    for (const g of this.guards) {
      g.state = 'patrol';
      if (g.actor?.alertMarker) g.actor.alertMarker.visible = false;
    }
  }

  totalFine() {
    return this.charges.reduce((sum, c) => sum + c.fine, 0);
  }

  /**
   * Build Stage 2 Invigilation docket when a guard catches the player.
   */
  buildInvigilationCase(guard, life, activeJob = null) {
    const baseFine = Math.max(80, this.totalFine());
    const discounted = Math.round(baseFine * .8);
    return {
      stage: 'invigilation',
      guard,
      officer: guard?.officer || 'Campus Security Officer',
      badge: guard?.badge || 'SEC-01',
      post: guard?.post || 'Security Checkpost',
      charges: this.charges.length ? [...this.charges] : [{ id: 'check', label: 'Routine Security Verification', fine: 80, count: 1, note: 'Spot inspection', severity: 'minor' }],
      baseFine,
      onSpotFine: discounted,
      heat: this.heat,
      hasJobPass: !!activeJob,
      jobName: activeJob?.name || '',
      karma: life.karma,
      canBolt: this.heat < 3
    };
  }

  /**
   * Compute voluntary surrender challan summary when turning oneself in at Security Checkpost.
   */
  buildSurrenderSummary(life) {
    const activeFine = this.totalFine();
    const surrenderFine = activeFine > 0 ? Math.round(activeFine * .75) : 0;
    return {
      heat: this.heat,
      activeFine,
      surrenderFine,
      unpaidFines: life?.record?.unpaidFines || 0,
      hasCharges: this.heat > 0 || activeFine > 0
    };
  }

  /**
   * Build Stage 3 Disciplinary Hearing (DISCO / DoSA Tribunal).
   */
  buildHearingCase(invigilation, life, playerRankTitle) {
    const total = invigilation.baseFine;
    const rankMatch = /Lv\.(\d+)/.exec(String(playerRankTitle || ''));
    const rankLevel = rankMatch ? Math.max(1, Number(rankMatch[1])) : 1;
    const rankBonus = Math.min(0.14, (rankLevel - 1) * 0.035);
    const karmaBonus = life.karma >= 65 ? 0.26 : life.karma >= 25 ? 0.2 : life.karma >= 0 ? 0.1 : -0.12;
    const defenseOdds = Math.max(0.2, Math.min(0.94, 0.46 + rankBonus + karmaBonus + (invigilation.hasJobPass ? 0.14 : 0) - (life.record.offenses * 0.05)));
    return {
      stage: 'hearing',
      guard: invigilation.guard,
      officer: invigilation.officer,
      badge: invigilation.badge,
      post: invigilation.post,
      charges: invigilation.charges,
      baseFine: total,
      playerRankTitle,
      karma: life.karma,
      priorOffenses: life.record.offenses,
      defenseOddsPct: Math.round(defenseOdds * 100),
      defenseOdds,
      severe: this.heat >= 3 || invigilation.charges.some(c => c.severity === 'severe')
    };
  }

  resolveHearingChoice(hearing, choiceId, roll = Math.random()) {
    if (choiceId === 'defend') {
      if (roll <= hearing.defenseOdds && !hearing.severe) {
        return { outcome: 'dismissed', fine: 0, karmaDelta: 2, summary: 'Disciplinary Committee accepted your explanation & Campus ID pass. Charges dismissed with a verbal caution.' };
      }
      if (roll <= hearing.defenseOdds + 0.25) {
        const reduced = Math.round(hearing.baseFine * 0.5);
        return { outcome: 'reduced', fine: reduced, karmaDelta: -2, summary: `Committee granted partial leniency due to your campus standing. Fine reduced 50% to ₹${reduced}.` };
      }
      return { outcome: 'fine', fine: hearing.baseFine, karmaDelta: -6, summary: `Defense overruled against security logs. Full ₹${hearing.baseFine} fine ordered.` };
    }
    if (choiceId === 'service') {
      const reduced = Math.round(hearing.baseFine * 0.25);
      return {
        outcome: 'service',
        fine: reduced,
        karmaDelta: -2,
        summary: `Guilty plea accepted. Nominal ₹${reduced} processing fee plus mandatory Campus Community Service assigned.`
      };
    }
    // 'defy' -> Contempt / Busted!
    const penalty = hearing.baseFine + 150;
    return {
      outcome: 'busted',
      fine: penalty,
      karmaDelta: -15,
      summary: `Non-cooperation before IITJ Disciplinary Committee! Security detained you with ₹${penalty} bail/fine.`
    };
  }

  mapPins() {
    return this.guards.map(g => ({ id: g.id, x: g.x, z: g.z, state: g.state }));
  }
}
