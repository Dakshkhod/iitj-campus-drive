import { closestOnSegment, heading, pointInPolygon, project } from './geo.js';
import { modes, parkedVehicle } from './player.js';

const T = globalThis.THREE;
const colors = [0xd25b4b, 0x50a7ae, 0xe0ab39, 0x58799e, 0xe4d5bc, 0x728554, 0x984f67, 0x343b46];
export const travelIcons = { car: 'car', cycle: 'cycle', scooter: 'scooter', walk: 'walk' };

export function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function placePoint(campus, name) {
  const place = campus.places.find(item => item.name.toLowerCase() === name.toLowerCase());
  if (!place) return null;
  const entrance = campus.entrances[place.name];
  const [x, z] = project(entrance ? [entrance.lng, entrance.lat] : [place.lng, place.lat]);
  return { x, z };
}

function isOpen(campus, x, z, radius) {
  return campus.inside(x, z) && !campus.blocked(x, z, radius);
}

export function roadsidePosition(campus, place, mode, random, occupied = []) {
  const accessMode = mode === 'cycle' || mode === 'walk' ? 'walk' : 'car';
  const access = campus.nearest(place.x, place.z, accessMode, true);
  if (!access) return null;
  const { a, b, road } = access.segment;
  const yaw = heading(b[0] - a[0], b[1] - a[1]);
  const xForward = Math.sin(yaw), zForward = -Math.cos(yaw), xSide = Math.cos(yaw), zSide = Math.sin(yaw);
  const padding = mode === 'car' ? 1.5 : 1.10;
  const side = random() < .5 ? -1 : 1;
  for (const setback of [0, 1.8, 3.4]) for (const fraction of [0, -.5, .5, 1, -1, 1.7, -1.7, 2.7, -2.7, 4, -4]) {
    for (const sign of [side, -side]) {
      const along = fraction * (mode === 'car' ? 9.5 : 6.2);
      const shoulder = sign * (road.width / 2 + setback + padding);
      const x = access.x + xForward * along + xSide * shoulder;
      const z = access.z + zForward * along + zSide * shoulder;
      if (!isOpen(campus, x, z, padding * .61) ||
        occupied.some(spot => Math.hypot(spot.x - x, spot.z - z) < (mode === 'car' || spot.mode === 'car' ? 4.6 : 1.5))) continue;
      if (mode !== 'walk' && campus.surface(x, z).segment?.road.drive) continue;
      if (mode === 'car' && [-1.38, 1.38].some(end => !isOpen(campus, x + xForward * end, z + zForward * end, .96))) continue;
      return { x, z, yaw: sign > 0 ? yaw : yaw + Math.PI };
    }
  }
  return null;
}

const stops = [
  ['LHC', 'cycle', 'cycle', 'cycle', 'scooter'],
  ['LHC 2', 'cycle', 'cycle', 'scooter'],
  ['Library and Computer Centre', 'cycle', 'cycle', 'scooter', 'car'],
  ['Hostel B1', 'cycle', 'cycle', 'scooter'],
  ['Hostel B2', 'cycle', 'scooter'],
  ['Hostel B5', 'cycle', 'cycle'],
  ['Hostel G1', 'cycle', 'cycle', 'scooter'],
  ['Hostel G4', 'cycle', 'scooter'],
  ['Hostel I2', 'cycle', 'cycle'],
  ['Hostel Y4', 'cycle', 'cycle', 'scooter'],
  ['Hostel O3', 'cycle', 'cycle', 'scooter'],
  ['Dept. CSE', 'cycle', 'cycle', 'scooter', 'car'],
  ['Dept. Civil', 'cycle', 'cycle', 'scooter', 'car'],
  ['Electrical Dept', 'cycle', 'scooter'],
  ['Department of Chemistry', 'cycle', 'cycle', 'scooter'],
  ['Department of Mechanical Engineering', 'cycle', 'scooter'],
  ['Dept. BB', 'cycle', 'scooter'],
  ['New Mess', 'cycle', 'cycle', 'scooter'],
  ['Shamiyana', 'cycle', 'cycle', 'scooter'],
  ['Neem Cafe', 'cycle', 'scooter', 'car'],
  ['Akash Complex', 'cycle', 'scooter', 'car']
];

export class StreetFleet {
  constructor(scene, campus, home, seed = 20260815) {
    this.scene = scene;
    this.campus = campus;
    this.vehicles = [];
    this.current = null;
    this.random = seededRandom(seed);
    this.add('car', home, 'Brain Tree approach', 0xe89c34);
    const nearHome = { x: home.x - 13, z: home.z - 8 };
    for (const mode of ['cycle', 'scooter']) {
      const slot = roadsidePosition(campus, nearHome, mode, this.random, this.vehicles);
      if (slot) this.add(mode, slot, 'Brain Tree approach');
    }
    for (const [name, ...mix] of stops) {
      const point = placePoint(campus, name);
      if (!point) continue;
      for (const mode of mix) {
        const slot = roadsidePosition(campus, point, mode, this.random, this.vehicles);
        if (slot) this.add(mode, slot, name);
      }
    }
  }

  add(mode, point, place, color = colors[Math.floor(this.random() * colors.length)]) {
    const vehicle = { ...point, mode, place, color, driverId: null, id: 'vehicle-' + this.vehicles.length };
    this.vehicles.push(vehicle);
    return vehicle;
  }

  startOnFoot(home) {
    const starter = this.vehicles[0];
    const sideways = 1.60, back = 2.26;
    const x = home.x + Math.cos(home.yaw) * sideways - Math.sin(home.yaw) * back;
    const z = home.z + Math.sin(home.yaw) * sideways + Math.cos(home.yaw) * back;
    if (isOpen(this.campus, x, z, .37) && !this.collides(x, z, .37)) return { x, z, yaw: home.yaw };
    return this.findExit(starter) || { x: home.x + 3, z: home.z, yaw: home.yaw };
  }

  nearest(point, mode, maximum = Infinity) {
    let chosen = null;
    let range = maximum;
    for (const ride of this.vehicles) {
      if (ride === this.current || ride.driverId || (mode && ride.mode !== mode)) continue;
      const distance = Math.hypot(point.x - ride.x, point.z - ride.z);
      if (distance >= range) continue;
      chosen = ride;
      range = distance;
    }
    return chosen;
  }

  nearby(player, mode) {
    return this.nearest(player, mode, 3.25);
  }

  collides(x, z, radius, ignore = null) {
    for (const ride of this.vehicles) {
      if (ride === this.current || ride === ignore || ride.driverId) continue;
      if (Math.abs(ride.x - x) > 3.6 + radius || Math.abs(ride.z - z) > 3.6 + radius) continue;
      const length = ride.mode === 'car' ? 1.36 : .61;
      const ax = Math.sin(ride.yaw) * length, az = -Math.cos(ride.yaw) * length;
      const d = closestOnSegment(x, z, [ride.x - ax, ride.z - az], [ride.x + ax, ride.z + az]).d;
      if (d < radius + modes[ride.mode].radius) return true;
    }
    return false;
  }

  findExit(ride) {
    const standOff = ride.mode === 'car' ? 2.05 : 1.22;
    for (const backwards of [0, .8, -1.25, 2.1]) for (const side of [1, -1]) {
      const x = ride.x + side * Math.cos(ride.yaw) * standOff - Math.sin(ride.yaw) * backwards;
      const z = ride.z + side * Math.sin(ride.yaw) * standOff + Math.cos(ride.yaw) * backwards;
      if (!isOpen(this.campus, x, z, .37) || this.collides(x, z, .37, ride)) continue;
      return { x, z, yaw: heading(ride.x - x, ride.z - z) };
    }
    return null;
  }

  board(ride, player) {
    if (this.current || !ride || ride.driverId || !this.vehicles.includes(ride) || player.mode !== 'walk') return false;
    if (Math.hypot(player.x - ride.x, player.z - ride.z) >= 3.25) return false;
    this.current = ride;
    ride.driverId = 'self';
    player.vehicleId = ride.localOnly ? null : ride.id;
    if (ride.mesh) ride.mesh.visible = false;
    player.setMode(ride.mode, ride.color);
    player.moveTo(ride);
    return true;
  }

  park(player) {
    if (!this.current) return null;
    const parked = this.current;
    parked.x = player.x;
    parked.z = player.z;
    parked.yaw = player.yaw;
    parked.driverId = null;
    player.vehicleId = null;
    this.current = null;
    return parked;
  }

  applyRemoteVehicle({ id, action, x, z, yaw, driverId }) {
    const ride = this.vehicles.find(v => v.id === id);
    if (!ride || ride === this.current || ride.localOnly) return false;
    if (Number.isFinite(x) && Number.isFinite(z)) { ride.x = x; ride.z = z; }
    if (Number.isFinite(yaw)) ride.yaw = yaw;
    ride.driverId = action === 'b' ? (driverId || 'peer') : null;
    if (ride.driverId && ride.mesh) ride.mesh.visible = false;
    return true;
  }

  releaseDriver(driverId, parkPose = null) {
    for (const ride of this.vehicles) {
      if (ride === this.current || ride.driverId !== driverId) continue;
      ride.driverId = null;
      if (parkPose && Number.isFinite(parkPose.x) && Number.isFinite(parkPose.z)) {
        ride.x = parkPose.x;
        ride.z = parkPose.z;
        if (Number.isFinite(parkPose.yaw)) ride.yaw = parkPose.yaw;
      }
    }
  }

  releaseAllRemoteDrivers() {
    for (const ride of this.vehicles) {
      if (ride !== this.current && ride.driverId && ride.driverId !== 'self') ride.driverId = null;
    }
  }

  exit(player) {
    if (!this.current || Math.abs(player.speed) > 1.1) return false;
    const pose = { x: player.x, z: player.z, yaw: player.yaw, mode: this.current.mode };
    const point = this.findExit(pose);
    if (!point) return false;
    this.park(player);
    player.setMode('walk');
    player.moveTo(point);
    return true;
  }

  spawnClear(point, mode, yaw) {
    const center = this.campus.spawn(point, mode, yaw);
    const sine = Math.sin(center.yaw), cosine = Math.cos(center.yaw);
    const config = modes[mode];
    for (const offset of [0, 3.1, -3.1, 6.4, -6.4, 10.7, -10.7]) {
      const from = { x: center.x + sine * offset, z: center.z - cosine * offset };
      const candidate = offset ? this.campus.spawn(from, mode, yaw) : center;
      if (this.collides(candidate.x, candidate.z, config.radius)) continue;
      if (mode === 'car' && [-1.2, 1.2].some(end => {
        const x = candidate.x + Math.sin(candidate.yaw) * end, z = candidate.z - Math.cos(candidate.yaw) * end;
        return this.collides(x, z, .86) || this.campus.blocked(x, z, .86);
      })) continue;
      return candidate;
    }
    return center;
  }

  trialCar(player, point) {
    if (this.current) this.park(player);
    const ride = this.trialRide || this.add('car', point, 'Time trial', 0xdf9634);
    ride.localOnly = true;
    this.trialRide = ride;
    Object.assign(ride, point);
    player.setMode('walk');
    player.moveTo(point);
    this.board(ride, player);
  }

  /**
   * Issue a dedicated duty vehicle for an active campus career shift and board the player onto it.
   */
  issueDutyVehicle(player, spec, anchor = null) {
    if (!spec?.mode) return null;
    if (this.current) {
      if (this.current === this.dutyRide) this.returnDutyVehicle(player);
      else this.park(player);
    } else if (this.dutyRide) {
      this.returnDutyVehicle(player);
    }
    const point = this.spawnClear(anchor || player, spec.mode, player.yaw);
    const ride = this.add(spec.mode, point, spec.label || 'Duty vehicle', spec.color ?? 0x2b9aa0);
    ride.localOnly = true;
    ride.duty = true;
    this.dutyRide = ride;
    player.setMode('walk');
    player.moveTo(point);
    this.board(ride, player);
    return ride;
  }

  /**
   * Return and despawn the active duty vehicle when a campus job shift concludes.
   */
  returnDutyVehicle(player) {
    const ride = this.dutyRide;
    if (!ride) return false;
    let exited = false;
    if (this.current === ride) {
      const point = this.findExit({ x: player.x, z: player.z, yaw: player.yaw, mode: ride.mode }) ||
        this.spawnClear(player, 'walk', player.yaw);
      this.park(player);
      player.setMode('walk');
      player.moveTo(point);
      exited = true;
    }
    if (ride.mesh) {
      ride.mesh.removeFromParent();
      ride.mesh.traverse(node => { if (node.geometry) node.geometry.dispose(); });
      ride.mesh = null;
    }
    const idx = this.vehicles.indexOf(ride);
    if (idx !== -1) this.vehicles.splice(idx, 1);
    this.dutyRide = null;
    return exited;
  }

  update(player) {
    const visibleLimit = 115;
    const focus = this.vehicles.filter(ride => {
      if (ride === this.current || ride.driverId) return false;
      ride.distance = Math.hypot(ride.x - player.x, ride.z - player.z);
      return ride.distance < visibleLimit;
    }).sort((a, b) => a.distance - b.distance);
    const visible = new Set(focus.slice(0, 22));
    for (const ride of this.vehicles) {
      if (!visible.has(ride) || ride.driverId) {
        if (ride.mesh) ride.mesh.visible = false;
        continue;
      }
      if (!ride.mesh) {
        ride.mesh = parkedVehicle(ride.mode, ride.color);
        this.scene.add(ride.mesh);
      }
      ride.mesh.position.set(ride.x, .085, ride.z);
      ride.mesh.rotation.set(0, -ride.yaw, ride.mode === 'car' ? 0 : -.10);
      ride.mesh.visible = true;
    }
  }

  mapPins() {
    return this.vehicles.filter(ride => ride !== this.current && ride !== this.trialRide && !ride.driverId);
  }
}

export function standClear(campus, x, z, fallback) {
  if (isOpen(campus, x, z, .43)) return { x, z };
  return fallback;
}

export function parkCenter(area) {
  const [ring] = area.rings;
  const distinct = ring.slice(0, -1);
  if (!distinct.length) return null;
  const x = distinct.reduce((sum, point) => sum + point[0], 0) / distinct.length;
  const z = distinct.reduce((sum, point) => sum + point[1], 0) / distinct.length;
  return pointInPolygon(x, z, area.rings) ? { x, z } : null;
}