import { Campus } from './campus.js';
import { clamp, heading, project, turnTo, unproject } from './geo.js';
import { CampusMap } from './minimap.js';
import { Multiplayer } from './multiplayer.js';

const $ = id => document.getElementById(id);
const vectorIcon = name => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const storageKey = 'iitj-campus-drive-v1';
const courses = [
  { id: 'academic', name: 'Academic Sprint', checkpoints: ['brain', 'fountain', 'library', 'lhc'] },
  { id: 'cross', name: 'Cross-Campus Run', checkpoints: ['neem', 'brain', 'mess', 'akash', 'civil'] }
];
const displayDistance = distance => distance >= 1000 ? (distance / 1000).toFixed(2) + ' km' : Math.round(distance) + ' m';
const displayTime = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0') +
  '.' + Math.floor(seconds * 10 % 10);

function readProgress() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return {
      stamps: new Set(Array.isArray(data.stamps) ? data.stamps : []),
      distance: Number.isFinite(data.distance) ? Math.max(0, data.distance) : 0,
      best: data.best && typeof data.best === 'object' ? data.best : {}
    };
  } catch {
    return { stamps: new Set(), distance: 0, best: {} };
  }
}

class DriveAudio {
  enabled = false;

  async toggle() {
    if (this.enabled) {
      this.enabled = false;
      this.volume.gain.setTargetAtTime(0, this.context.currentTime, .04);
      return false;
    }
    if (!this.context) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) throw new Error('Audio is unavailable in this browser.');
      this.context = new Audio();
      this.volume = this.context.createGain();
      this.volume.gain.value = 0;
      this.volume.connect(this.context.destination);
      this.lowpass = this.context.createBiquadFilter();
      this.lowpass.type = 'lowpass';
      this.lowpass.frequency.value = 130;
      this.lowpass.connect(this.volume);
      this.oscillator = this.context.createOscillator();
      this.oscillator.type = 'triangle';
      this.oscillator.frequency.value = 41;
      this.oscillator.connect(this.lowpass);
      this.oscillator.start();
    }
    await this.context.resume();
    this.enabled = true;
    return true;
  }

  update(speed, mode, paused) {
    if (!this.enabled) return;
    const now = this.context.currentTime, rpm = Math.abs(speed);
    this.oscillator.frequency.setTargetAtTime((mode === 'car' ? 35 : mode === 'scooter' ? 59 : 47) + rpm * 4.5, now, .11);
    this.lowpass.frequency.setTargetAtTime(100 + rpm * 18, now, .11);
    const gain = paused ? 0 : mode === 'car' ? .036 + rpm * .0026 : mode === 'scooter' ? .025 + rpm * .0022 : mode === 'cycle' ? rpm * .0012 : 0;
    this.volume.gain.setTargetAtTime(gain, now, .12);
  }

  bump(strength) {
    if (!this.enabled) return;
    const now = this.context.currentTime;
    const note = this.context.createOscillator(), level = this.context.createGain();
    note.frequency.setValueAtTime(65, now);
    note.frequency.exponentialRampToValueAtTime(28, now + .16);
    level.gain.setValueAtTime(Math.min(.08, strength * .006), now);
    level.gain.exponentialRampToValueAtTime(.0001, now + .17);
    note.connect(level);
    level.connect(this.context.destination);
    note.start(now);
    note.stop(now + .18);
  }

  chime() {
    if (!this.enabled) return;
    const start = this.context.currentTime;
    for (const [index, pitch] of [587, 784, 1047].entries()) {
      const note = this.context.createOscillator(), level = this.context.createGain();
      const when = start + index * .085;
      note.frequency.value = pitch;
      level.gain.setValueAtTime(.0001, when);
      level.gain.exponentialRampToValueAtTime(.095, when + .018);
      level.gain.exponentialRampToValueAtTime(.0001, when + .30);
      note.connect(level);
      level.connect(this.context.destination);
      note.start(when);
      note.stop(when + .32);
    }
  }
}

const buttons = new Map([
  ['KeyW', 'forward'], ['ArrowUp', 'forward'], ['KeyS', 'back'], ['ArrowDown', 'back'],
  ['KeyA', 'left'], ['ArrowLeft', 'left'], ['KeyD', 'right'], ['ArrowRight', 'right'],
  ['Space', 'brake'], ['ShiftLeft', 'boost'], ['ShiftRight', 'boost']
]);
const blockedMessage = 'The game needs a browser with WebGL enabled.';

async function loadFile(path, type = 'json') {
  const res = await fetch(path);
  if (!res.ok) throw new Error('Unable to load ' + path + ' (' + res.status + ').');
  return res[type]();
}

async function start() {
  if (!globalThis.THREE) throw new Error('The 3D engine did not load.');
  // The palette uses sRGB hex values. Convert them before lighting the scene.
  globalThis.THREE.ColorManagement.legacyMode = false;
  const canvas = $('world');
  const settings = { antialias: true, alpha: false, powerPreference: 'high-performance' };
  const context = canvas.getContext('webgl2', settings) || canvas.getContext('webgl', settings);
  if (!context) throw new Error(blockedMessage);

  const [{ World, lighting }, { Player, modes }, { StreetFleet, travelIcons }, { Students }, data, details, models, meshes] = await Promise.all([
    import('./scene.js'), import('./player.js'), import('./street.js'), import('./students.js'),
    loadFile('data/campus.json'), loadFile('data/campus-details.json'),
    loadFile('data/models.json'), loadFile('data/models.bin', 'arrayBuffer')
  ]);

  const campus = new Campus(data, details);
  const home = campus.spawn({ x: -39, z: 449 }, 'car', 0);
  const world = new World(canvas, context, campus, models, meshes);
  const fleet = new StreetFleet(world.scene, campus, home);
  const player = new Player(world.scene, fleet.startOnFoot(home));
  const students = new Students(world.scene, campus, home);
  player.obstacleAt = (x, z, radius) => fleet.collides(x, z, radius) || students.collides(x, z, radius);
  const map = new CampusMap(campus, $('mini'), $('full-map'));
  const audio = new DriveAudio();
  const network = new Multiplayer(world.scene, Player, updateRoom);
  const save = readProgress();
  const validStamps = new Set(campus.destinations.map(place => place.id));
  for (const id of save.stamps) if (!validStamps.has(id)) save.stamps.delete(id);
  const panel = $('panel');
  const held = new Set();
  const touches = new Map();
  const view = { type: 'chase', orbit: 0, pitch: 0, targetOrbit: 0, targetPitch: 0, walkYaw: player.yaw, lastLook: -Infinity };
  const UI = {
    speed: $('speed'), speedBar: $('speed-meter'), surface: $('surface'), distanceDriven: $('distance-driven'),
    kicker: $('objective-kicker'), title: $('objective-title'), detail: $('objective-body'),
    distance: $('objective-distance'), stamp: $('stamp-count'), progress: $('stamp-progress'),
    location: $('location-name'), coords: $('coordinates'), heading: $('heading'), ticks: $('compass-ticks'),
    marker: $('world-label')
  };
  let waypoint = null, selected = null, target = null, route = [], trial = null, lightIndex = 0;
  let activePanel = '', toastTimer = 0, hover = null, drag = null, forceCamera = true, contextLost = false;
  let passportGuidance = false;
  let rideTarget = null;
  let lastRideLabel = '';
  let lanAvailability;
  let previous = performance.now(), lastMap = 0, lastReadout = 0, lastSave = 0, lastRoute = 0;
  let lastRoutePosition = { x: Infinity, z: Infinity };
  let lastHeading = Infinity;
  const points = new Map(campus.destinations.map(place => [place.id, place]));
  const list = [...campus.destinations];
  const placeKeys = new Set(list.map(place => place.id));
  for (const place of campus.places) {
    if (placeKeys.has(place.id) || /^(?:[WE]\s*-?\s*\d+|Indian Institute of Technology Jodhpur|Parking)$/i.test(place.name)) continue;
    const [x, z] = project([place.lng, place.lat]);
    if (!campus.inside(x, z)) continue;
    const entry = { ...place, x, z };
    placeKeys.add(place.id);
    list.push(entry);
  }
  const byId = new Map(list.map(place => [String(place.id), place]));

  function say(text) {
    const toast = $('toast');
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.hidden = true, 3200);
  }

  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        stamps: [...save.stamps], distance: save.distance + player.travel, best: save.best
      }));
    } catch { /* Play can continue when local storage is disabled. */ }
  }

  function selectTarget() {
    const next = trial ? points.get(trial.course.checkpoints[trial.index])
      : rideTarget ? { id: rideTarget.id, name: modes[rideTarget.mode].name + ' near ' + rideTarget.place, marker: rideTarget }
      : waypoint || (passportGuidance ? campus.destinations.find(place => !save.stamps.has(place.id)) : null);
    target = next ? next.marker ? next : campus.placeDestination(next, player.mode) : null;
    world.setMarker(target?.marker);
    refreshRoute();
    refreshObjective();
    redrawMaps();
  }

  function refreshRoute() {
    lastRoutePosition = { x: player.x, z: player.z };
    route = target ? campus.route(player, target.marker, player.mode) : [];
  }

  function refreshObjective() {
    UI.kicker.textContent = trial ? trial.course.name.toUpperCase() : rideTarget ? 'PARKED VEHICLE' : waypoint ? 'WAYPOINT'
      : passportGuidance ? 'CAMPUS PASSPORT' : 'OPEN WORLD';
    UI.title.textContent = target?.name || (passportGuidance ? 'Passport complete' : 'Free roam');
    UI.detail.textContent = trial ? 'Checkpoint ' + (trial.index + 1) + ' of ' + trial.course.checkpoints.length
      : rideTarget ? 'Walk up to the vehicle and press Enter to get in.'
      : waypoint ? 'Follow the marker or use the campus map.'
      : target?.description || 'Explore on foot or find a parked ride.';
    readObjectiveDistance();
    UI.progress.style.width = (trial ? trial.index / trial.course.checkpoints.length
      : save.stamps.size / campus.destinations.length) * 100 + '%';
  }

  function readObjectiveDistance() {
    UI.distance.textContent = target ? displayDistance(Math.hypot(player.x - target.marker.x, player.z - target.marker.z)) : 'Explore';
    UI.stamp.textContent = trial ? displayTime(trial.time) : save.stamps.size + ' / ' + campus.destinations.length + ' STAMPS';
  }

  function resetLook(snap = true) {
    view.targetOrbit = view.targetPitch = 0;
    if (snap) view.orbit = view.pitch = 0;
    view.walkYaw = player.yaw;
  }

  function afterVehicleChange() {
    resetInput();
    rideTarget = null;
    const first = view.type === 'first';
    resetLook(first);
    player.hideAvatar(first);
    for (const button of document.querySelectorAll('[data-mode]')) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === player.mode));
    }
    fleet.update(player);
    selectTarget();
    forceCamera = first;
    updateRidePrompt();
  }

  function interactWithVehicle(preferredMode) {
    if (trial) { say('End the time trial to get out.'); return; }
    if (fleet.current) {
      if (Math.abs(player.speed) > 1.1) { say('Brake before getting out.'); return; }
      if (!fleet.exit(player)) { say('Move the vehicle to clear the doors.'); return; }
      afterVehicleChange();
      return;
    }
    const available = fleet.nearby(player, preferredMode);
    if (!available) { say('Walk closer to a parked vehicle.'); return; }
    if (fleet.board(available, player)) afterVehicleChange();
  }

  function chooseTransport(mode) {
    if (trial) { say('End the time trial to switch vehicles.'); return; }
    if (mode === 'walk') {
      if (fleet.current) interactWithVehicle();
      else if (rideTarget) { rideTarget = null; selectTarget(); }
      return;
    }
    if (fleet.current) {
      if (player.mode !== mode) say('Get out before picking another vehicle.');
      return;
    }
    const nearby = fleet.nearby(player, mode);
    if (nearby) { interactWithVehicle(mode); return; }
    const parked = fleet.nearest(player, mode);
    if (!parked) return;
    rideTarget = parked;
    selectTarget();
    say('Nearest ' + modes[mode].name.toLowerCase() + ' marked on the map');
  }

  function updateRidePrompt() {
    const available = fleet.current || fleet.nearby(player);
    const verb = fleet.current ? 'Exit ' : 'Enter ';
    const text = available ? verb + modes[available.mode].name.toLowerCase() : '';
    const button = $('ride-action');
    button.hidden = !available || !!trial;
    if (!available || text === lastRideLabel) return;
    lastRideLabel = text;
    button.setAttribute('aria-label', text);
    button.innerHTML = vectorIcon(travelIcons[available.mode]) + '<span></span><kbd>Enter</kbd>';
    button.querySelector('span').textContent = text;
  }

  function checkVisits(dt) {
    let collected = false;
    for (const place of campus.destinations) {
      if (save.stamps.has(place.id)) continue;
      const marker = Math.hypot(player.x - place.marker.x, player.z - place.marker.z);
      if (marker <= 12 || Math.hypot(player.x - place.x, player.z - place.z) <= 16) {
        save.stamps.add(place.id);
        persist();
        audio.chime();
        say(save.stamps.size === campus.destinations.length ? 'Campus passport complete!' : 'Stamp collected · ' + place.name);
        collected = true;
      }
    }
    if (!trial) {
      if (!rideTarget && waypoint && target && Math.hypot(player.x - target.marker.x, player.z - target.marker.z) < 9) {
        say('Arrived · ' + target.name);
        waypoint = null;
        collected = true;
      }
      if (collected) selectTarget();
      return;
    }

    if (trial.started) trial.time += dt;
    if (Math.hypot(player.x - target.marker.x, player.z - target.marker.z) > 10) return;
    trial.started = true;
    trial.index++;
    if (trial.index < trial.course.checkpoints.length) {
      audio.chime();
      say(trial.index === 1 ? 'Time trial started' : 'Checkpoint cleared');
      selectTarget();
      return;
    }
    const { time, course } = trial;
    const personalBest = !save.best[course.id] || time < save.best[course.id];
    if (personalBest) save.best[course.id] = time;
    persist();
    trial = null;
    selectTarget();
    audio.chime();
    say((personalBest ? 'New personal best · ' : 'Time trial finished · ') + displayTime(time));
  }

  function jumpTo(place, announce = true) {
    const marker = place.marker || campus.placeDestination(place, player.mode).marker;
    const direction = heading(place.x - marker.x, place.z - marker.z);
    player.moveTo(fleet.spawnClear(marker, player.mode, direction));
    resetLook(true);
    forceCamera = true;
    redrawMaps();
    refreshRoute();
    if (announce) say('Fast travel · ' + place.name);
  }

  function beginCourse(course) {
    waypoint = null;
    rideTarget = null;
    trial = { course, index: 0, time: 0, started: false };
    const first = points.get(course.checkpoints[0]);
    const second = points.get(course.checkpoints[1]);
    fleet.trialCar(player, campus.trialSpawn(first.marker, second.marker));
    afterVehicleChange();
    resetLook(true);
    forceCamera = true;
    panel.close();
    selectTarget();
    say('Cross the first marker to start the timer');
  }

  function cancelCourse() {
    trial = null;
    selectTarget();
    if (panel.open) panel.close();
    say('Time trial ended');
  }

  function recover() {
    if (trial) {
      beginCourse(trial.course);
      say('Time trial restarted');
      return;
    }
    player.moveTo(fleet.spawnClear(player, player.mode, player.yaw));
    view.walkYaw = player.yaw;
    forceCamera = true;
    refreshRoute();
    say('Returned to the nearest accessible road');
  }

  function camera() {
    const types = ['chase', 'first', 'scenic'];
    view.type = types[(types.indexOf(view.type) + 1) % types.length];
    resetLook(true);
    player.hideAvatar(view.type === 'first');
    forceCamera = true;
    say({ chase: 'Chase camera', first: 'First-person camera', scenic: 'Scenic camera' }[view.type]);
  }

  function changeLight() {
    lightIndex = (lightIndex + 1) % lighting.length;
    say(world.setLight(lightIndex));
  }

  function openPanel(kind) {
    if (panel.open && kind === activePanel) { panel.close(); return; }
    resetInput();
    const names = { map: 'Campus map', passport: 'Campus passport', circuit: 'Time trials', online: 'Multiplayer rooms', help: 'Game controls' };
    for (const id of Object.keys(names)) $(id + '-panel').hidden = id !== kind;
    activePanel = kind;
    $('panel-title').textContent = names[kind];
    if (kind === 'passport') fillPassport();
    if (kind === 'circuit') fillCourses();
    if (kind === 'online') {
      updateRoom();
      checkRoomHost();
    }
    if (kind === 'map') {
      selected = target || campus.destinations[0];
      if (!byId.has(String(selected.id))) selected = campus.destinations[0];
      $('destination').value = String(selected.id);
      $('fast-travel').disabled = !!trial;
      $('waypoint').disabled = !!trial;
      $('clear-waypoint').hidden = (!waypoint && !rideTarget) || !!trial;
    }
    if (!panel.open) panel.showModal();
    if (kind === 'map') redrawMaps();
  }

  function fillPassport() {
    const host = $('stamp-grid');
    host.replaceChildren();
    $('guide-passport').textContent = passportGuidance ? 'Return to free roam' : 'Guide me to the next stamp';
    $('guide-passport').hidden = !passportGuidance && save.stamps.size === campus.destinations.length;
    for (const place of campus.destinations) {
      const button = document.createElement('button');
      const visited = save.stamps.has(place.id);
      button.className = 'stamp';
      button.innerHTML = vectorIcon(visited ? 'check' : 'pin') + '<b></b><small></small>';
      button.querySelector('b').textContent = place.name;
      button.querySelector('small').textContent = place.zone + (visited ? ' · Collected' : '');
      button.onclick = () => {
        if (trial) { panel.close(); say('End the time trial to set a new waypoint.'); return; }
        rideTarget = null;
        waypoint = place;
        panel.close();
        selectTarget();
      };
      host.append(button);
    }
  }

  function fillCourses() {
    const host = $('course-list');
    host.replaceChildren();
    for (const course of courses) {
      const entry = document.createElement('div');
      entry.className = 'course';
      entry.innerHTML = '<div><b></b><small></small></div><button class="action">Start</button>';
      entry.querySelector('b').textContent = course.name;
      const best = save.best[course.id];
      entry.querySelector('small').textContent = course.checkpoints.length + ' checkpoints' +
        (Number.isFinite(best) ? ' · Best ' + displayTime(best) : '');
      entry.querySelector('button').onclick = () => beginCourse(course);
      host.append(entry);
    }
    $('stop-circuit').hidden = !trial;
  }

  async function checkRoomHost() {
    if (!lanAvailability) {
      lanAvailability = fetch('multiplayer/status', { cache: 'no-store' })
        .then(response => response.ok ? response.json() : null)
        .then(status => status?.transport === 'lan-host')
        .catch(() => false);
    }
    const local = await lanAvailability;
    $('lan-setup').hidden = local;
    $('lan-guide').hidden = !local;
    $('join-room').hidden = !local;
  }

  function updateRoom(error) {
    const { session, status, peers } = network;
    const online = status === 'online';
    const count = peers.size + (online ? 1 : 0);
    $('online').setAttribute('aria-pressed', String(online));
    $('online-count').hidden = !online;
    $('online-count').textContent = count;
    $('active-room').hidden = !session;
    $('join-submit').disabled = status === 'joining';
    $('join-submit').textContent = status === 'joining' ? 'Joining…' : session ? 'Switch rooms' : 'Join room';
    $('room-status').textContent = error || (status === 'joining' ? 'Joining room…'
      : status === 'reconnecting' ? 'Reconnecting to the room…' : online ? session.room + ' · ' + count + (count === 1 ? ' explorer' : ' explorers') : '');
    if (!session) return;
    const members = $('room-members');
    members.replaceChildren();
    const names = [session.name + ' (you)', ...[...peers.values()].map(state => state.peer.name)];
    for (const name of names) {
      const item = document.createElement('li');
      item.textContent = name;
      members.append(item);
    }
    $('room-link').value = network.invite;
  }

  function redrawMaps() {
    const peers = [...network.peers.values()].map(state => state.peer);
    const rides = fleet.mapPins();
    map.render($('mini'), player, target, route, save.stamps, null, peers, rides);
    if (panel.open && activePanel === 'map') map.render($('full-map'), player, target, route, save.stamps, selected, peers, rides);
  }

  function inputState() {
    const active = new Set([...held].map(key => buttons.get(key)));
    for (const value of touches.values()) active.add(value);
    return Object.fromEntries(['forward', 'back', 'left', 'right', 'brake', 'boost'].map(key => [key, active.has(key)]));
  }

  function resetInput() {
    held.clear();
    touches.clear();
    hover = drag = null;
  }

  const compassPoints = new Map([[0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'], [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW']]);
  const compassTicks = [];
  for (let i = 0; i < 360; i += 10) {
    const span = document.createElement('span');
    const label = compassPoints.get(i) || '';
    span.textContent = label || '·';
    if (!label) span.className = 'small';
    span.setAttribute('aria-hidden', 'true');
    UI.ticks.append(span);
    compassTicks.push([i, span]);
  }
  for (const [azimuth, label] of compassPoints) {
    if (azimuth % 10 === 0) continue;
    const span = document.createElement('span');
    span.textContent = label;
    span.setAttribute('aria-hidden', 'true');
    UI.ticks.append(span);
    compassTicks.push([azimuth, span]);
  }

  function readout() {
    UI.speed.textContent = Math.round(Math.abs(player.speed) * 3.6);
    UI.speedBar.style.width = Math.min(100, Math.abs(player.speed) / modes[player.mode].boost * 100) + '%';
    UI.surface.textContent = player.mode === 'walk' ? 'ON FOOT'
      : player.speed < -.1 && player.mode === 'car' ? 'REVERSE' : campus.surface(player.x, player.z).name;
    updateRidePrompt();
    UI.distanceDriven.textContent = displayDistance(save.distance + player.travel);
    const closest = campus.destinations.reduce((best, item) => {
      const distance = Math.hypot(item.x - player.x, item.z - player.z);
      return distance < best.distance ? { item, distance } : best;
    }, { distance: Infinity });
    UI.location.textContent = closest.distance < 120 ? closest.item.name + ' area' : 'IIT Jodhpur campus';
    const [lng, lat] = unproject(player.x, player.z);
    UI.coords.textContent = lat.toFixed(4) + '° N · ' + lng.toFixed(4) + '° E';
    const yaw = player.mode === 'walk' ? view.walkYaw + view.orbit : player.yaw;
    const azimuth = ((yaw * 180 / Math.PI % 360) + 360) % 360;
    if (Math.abs(lastHeading - azimuth) > .6) {
      lastHeading = azimuth;
      UI.heading.textContent = String(Math.round(azimuth) % 360).padStart(3, '0') + '°';
      for (const [tick, element] of compassTicks) {
        const offset = (tick - azimuth + 540) % 360 - 180;
        element.hidden = Math.abs(offset) > 64;
        if (!element.hidden) element.style.left = 50 + offset * 100 / 112 + '%';
      }
    }
    readObjectiveDistance();
  }

  function updateMarker() {
    const point = target?.marker;
    if (!point) { UI.marker.hidden = true; return; }
    const distance = Math.hypot(point.x - player.x, point.z - player.z);
    const screen = distance <= 240 ? world.screenPosition(point.x, 5.0, point.z) : null;
    UI.marker.hidden = !screen;
    if (!screen) return;
    UI.marker.style.left = screen[0] + 'px';
    UI.marker.style.top = screen[1] + 'px';
    UI.marker.lastElementChild.textContent = target.name + ' · ' + displayDistance(distance);
  }

  function frame(time) {
    requestAnimationFrame(frame);
    if (contextLost) return;
    const elapsed = Math.max(0, (time - previous) / 1000);
    const dt = Math.min(.12, elapsed);
    previous = time;
    const paused = panel.open || document.hidden;
    if (!paused) {
      const input = inputState();
      const motionInput = Number(!!input.forward) - Number(!!input.back);
      const steerInput = Number(!!input.right) - Number(!!input.left);
      const lookIdle = time - view.lastLook;
      if (view.type === 'chase') {
        if (player.mode === 'walk') {
          if (!drag && lookIdle > 450 && steerInput !== 0 && motionInput >= 0) {
            view.walkYaw += steerInput * (motionInput > 0 ? .95 : .48) * dt;
          }
        } else if (Math.abs(player.speed) > 1.2 && !drag && lookIdle > 1050) {
          const ease = Math.exp(-dt * (player.speed > 0 ? 2.15 : .95));
          view.targetOrbit = turnTo(0, view.targetOrbit) * ease;
          view.targetPitch *= ease;
        }
      }
      const lookBlend = forceCamera ? 1 : 1 - Math.exp(-dt * 11);
      view.orbit = turnTo(0, view.orbit + turnTo(view.orbit, view.targetOrbit) * lookBlend);
      view.pitch += (view.targetPitch - view.pitch) * lookBlend;
      input.walkHeading = view.walkYaw + view.orbit;
      const steps = Math.max(1, Math.ceil(dt / .023));
      for (let step = 0; step < steps; step++) player.update(dt / steps, input, campus);
      if (player.hit) { audio.bump(player.hit); player.hit = 0; }
      checkVisits(Math.min(.5, elapsed));
      if (time - lastRoute > 700 && Math.hypot(player.x - lastRoutePosition.x, player.z - lastRoutePosition.z) > 15) {
        lastRoute = time;
        refreshRoute();
      }
      network.tick(time, dt, player);
      fleet.update(player);
      students.update(dt, player, world.night);
      world.draw(player, view, time / 1000, dt, forceCamera);
      forceCamera = false;
      updateMarker();
    }
    if (paused && !document.hidden) network.tick(time, dt, player);
    if (time - lastMap > 110) {
      lastMap = time;
      redrawMaps();
    }
    if (time - lastReadout > 105) {
      lastReadout = time;
      readout();
      audio.update(player.speed, player.mode, paused);
    }
    if (time - lastSave > 5000) {
      lastSave = time;
      persist();
    }
  }

  for (const place of list.slice(0, campus.destinations.length)) {
    $('destination').append(new Option(place.name, place.id));
  }
  const other = document.createElement('optgroup');
  other.label = 'More campus locations';
  for (const place of list.slice(campus.destinations.length).sort((a, b) => a.name.localeCompare(b.name))) {
    other.append(new Option(place.name, place.id));
  }
  $('destination').append(other);
  $('destination').onchange = event => { selected = byId.get(event.target.value); redrawMaps(); };
  $('full-map').onclick = event => {
    const point = map.fromClick(event);
    const picked = list.reduce((best, place) => {
      const distance = Math.hypot(point.x - place.x, point.z - place.z);
      return distance < best.distance ? { place, distance } : best;
    }, { distance: Infinity });
    selected = picked.place;
    $('destination').value = String(selected.id);
    redrawMaps();
  };
  $('waypoint').onclick = () => {
    if (!selected || trial) return;
    rideTarget = null;
    waypoint = selected;
    panel.close();
    selectTarget();
  };
  $('fast-travel').onclick = () => {
    if (!selected || trial) return;
    const place = selected;
    waypoint = null;
    rideTarget = null;
    panel.close();
    jumpTo(place);
    selectTarget();
  };

  for (const id of ['open-map', 'mini-open']) $(id).onclick = () => openPanel('map');
  $('help').onclick = () => openPanel('help');
  $('online').onclick = () => openPanel('online');
  $('guide-passport').onclick = () => {
    if (trial) { panel.close(); say('End the time trial to switch guidance.'); return; }
    waypoint = null;
    rideTarget = null;
    passportGuidance = !passportGuidance;
    panel.close();
    selectTarget();
  };
  $('clear-waypoint').onclick = () => {
    waypoint = null;
    rideTarget = null;
    panel.close();
    selectTarget();
  };
  $('join-room').onsubmit = async event => {
    event.preventDefault();
    const name = $('player-name').value.trim();
    const room = $('room-code').value.trim().toUpperCase();
    try { localStorage.setItem('iitj-campus-drive-name', name); } catch {}
    await network.join(room, name);
  };
  $('leave-room').onclick = () => {
    network.leave();
    $('room-status').textContent = 'You left the room.';
  };
  $('copy-room').onclick = async () => {
    const field = $('room-link');
    try {
      if (!navigator.clipboard) throw new Error();
      await navigator.clipboard.writeText(field.value);
      say('Invite link copied');
    } catch {
      field.focus();
      field.select();
      $('room-status').textContent = 'Invite link selected. Copy it and send it to players on your Wi-Fi.';
    }
  };
  try { $('player-name').value = localStorage.getItem('iitj-campus-drive-name') || ''; } catch {}
  const invitedRoom = new URLSearchParams(location.search).get('room')?.toUpperCase();
  if (/^[A-Z0-9-]{2,16}$/.test(invitedRoom || '')) $('room-code').value = invitedRoom;
  $('passport').onclick = () => openPanel('passport');
  $('circuit').onclick = () => openPanel('circuit');
  $('stop-circuit').onclick = cancelCourse;
  $('close-panel').onclick = () => panel.close();
  $('camera').onclick = camera;
  $('light').onclick = changeLight;
  $('recover').onclick = recover;
  $('help-recover').onclick = () => { panel.close(); recover(); };
  $('sound').onclick = async () => {
    try {
      const enabled = await audio.toggle();
      $('sound').setAttribute('aria-pressed', String(enabled));
      $('sound').setAttribute('aria-label', enabled ? 'Mute game audio' : 'Enable game audio');
      $('sound').innerHTML = vectorIcon(enabled ? 'sound' : 'mute');
    } catch { say('Game audio is unavailable in this browser.'); }
  };
  $('ride-action').onclick = () => interactWithVehicle();
  for (const button of document.querySelectorAll('[data-mode]')) button.onclick = () => chooseTransport(button.dataset.mode);
  for (const button of document.querySelectorAll('[data-hold]')) {
    button.onpointerdown = event => {
      button.setPointerCapture(event.pointerId);
      touches.set(event.pointerId, button.dataset.hold);
      event.preventDefault();
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, event => touches.delete(event.pointerId));
    }
  }
  function pointerPosition(event) {
    return { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  canvas.onpointerenter = event => {
    if (event.pointerType === 'mouse') hover = pointerPosition(event);
  };
  canvas.onpointerleave = event => {
    if (event.pointerType === 'mouse') hover = null;
  };
  canvas.onpointerdown = event => {
    if (event.pointerType === 'mouse' || event.button !== 0 || drag) return;
    canvas.setPointerCapture(event.pointerId);
    drag = pointerPosition(event);
  };
  canvas.onpointermove = event => {
    const mouse = event.pointerType === 'mouse';
    const from = mouse ? hover : drag;
    if (!mouse && (!from || from.id !== event.pointerId)) return;
    const next = pointerPosition(event);
    if (mouse) hover = next;
    else drag = next;
    if (!from || panel.open) return;
    const rawDx = next.x - from.x, rawDy = next.y - from.y;
    if (!rawDx && !rawDy) return;
    const dx = clamp(rawDx, -90, 90), dy = clamp(rawDy, -90, 90);
    const dist = Math.hypot(dx, dy);
    const minPitch = view.type === 'first' ? -.60 : -.27;
    const maxPitch = view.type === 'first' ? .60 : .45;
    if (mouse) {
      const pace = 1 + Math.min(.75, Math.max(0, dist - 7) * .025);
      view.targetOrbit = turnTo(0, view.targetOrbit + dx * .0016 * pace);
      view.targetPitch = clamp(view.targetPitch + dy * .0012 * pace, minPitch, maxPitch);
    } else {
      view.targetOrbit = turnTo(0, view.targetOrbit - dx * .0038);
      view.targetPitch = clamp(view.targetPitch - dy * .0028, minPitch, maxPitch);
    }
    if (dist >= 2.2 || !mouse) view.lastLook = performance.now();
  };
  function endDrag(event) {
    if (drag?.id === event.pointerId) drag = null;
  }
  canvas.onpointerup = endDrag;
  canvas.onpointercancel = endDrag;
  canvas.onlostpointercapture = endDrag;
  $('world').addEventListener('webglcontextlost', event => {
    event.preventDefault();
    contextLost = true;
    $('loading').hidden = false;
    $('load-message').textContent = 'The browser lost the 3D connection. Reload to continue.';
    $('retry').hidden = false;
  });
  window.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const { code } = event;
    if (panel.open) return;
    if (buttons.has(code)) {
      if ((code === 'Space' || code.startsWith('Arrow')) && event.target instanceof HTMLButtonElement) {
        if (code === 'Space') return;
        event.target.blur();
      }
      held.add(code);
      event.preventDefault();
      return;
    }
    if (event.repeat) return;
    if (code === 'Enter' && event.target instanceof HTMLButtonElement && event.target.matches(':focus-visible') &&
      event.target !== $('ride-action')) return;
    const actions = {
      Enter: () => interactWithVehicle(), NumpadEnter: () => interactWithVehicle(), KeyE: () => interactWithVehicle(),
      Digit1: () => chooseTransport('walk'), Digit2: () => chooseTransport('cycle'),
      Digit3: () => chooseTransport('scooter'), Digit4: () => chooseTransport('car'),
      KeyM: () => openPanel('map'), KeyG: () => openPanel('online'), KeyH: () => openPanel('help'),
      KeyC: camera, KeyT: changeLight, KeyR: recover,
      Escape: () => resetLook(false)
    };
    if (actions[code]) { actions[code](); event.preventDefault(); }
  });
  window.addEventListener('keyup', event => held.delete(event.code));
  window.addEventListener('blur', resetInput);
  window.addEventListener('pagehide', () => { persist(); network.leave(false); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { resetInput(); persist(); } });
  window.addEventListener('resize', () => { world.resize(); redrawMaps(); });
  panel.addEventListener('close', () => { activePanel = ''; resetInput(); });
  panel.addEventListener('click', event => {
    if (event.target !== panel) return;
    const rect = panel.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) panel.close();
  });

  selectTarget();
  fleet.update(player);
  students.update(0, player, world.night);
  world.draw(player, view, 0, .016, true);
  readout();
  $('loading').hidden = true;
  if (invitedRoom && $('room-code').value === invitedRoom) openPanel('online');
  requestAnimationFrame(frame);
}

$('retry').onclick = () => location.reload();
start().catch(error => {
  console.error(error);
  $('load-message').textContent = error.message === blockedMessage ? blockedMessage : 'Campus data could not load. Try reloading the game.';
  $('retry').hidden = false;
});