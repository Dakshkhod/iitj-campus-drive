import { Wildlife } from './animals.js';
import { Campus } from './campus.js';
import {
  CAREERS, DAILY_CONTRACTS, buildJobUniformProfile, careerTier, claimEligibleContracts,
  createCareerShift, createCommunityServiceTask, defaultLifeState, ensureDailyContracts,
  karmaStanding, pushIncident, pushLifeEvent, skillBonusSummary
} from './campus-life.js';
import { clamp, heading, project, turnTo, unproject } from './geo.js';
import { CampusMap } from './minimap.js';
import { unpackModels } from './modelpack.js';
import { createBubbleSprite, cssColor, Multiplayer, peerColor, seatOffset } from './multiplayer.js';
import { parsePing } from './protocol.js';
import { RpDirector } from './rp-scenes.js';
import { RULES_CATALOG, SecurityForce } from './security.js';

const $ = id => document.getElementById(id);
// The touch layout (joystick, pedals, slim HUD) follows the pointer actually in use, so a
// touchscreen laptop flips back to the keyboard layout as soon as the mouse is used.
const rootClass = document.documentElement.classList;
const isTouch = () => rootClass.contains('touch');
rootClass.toggle('touch', matchMedia('(pointer: coarse)').matches ||
  (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches));
addEventListener('pointerdown', event => {
  if (event.pointerType === 'touch') rootClass.add('touch');
  else if (event.pointerType === 'mouse') rootClass.remove('touch');
}, true);
const vectorIcon = name => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const storageKey = 'iitj-campus-drive-v1';
const profileKey = 'iitj-campus-drive-profile-v1';
const hairNames = {
  fade: 'Fade', quiff: 'Quiff', parted: 'Side Part', curly: 'Curly',
  waves: 'Waves', ponytail: 'Ponytail', braids: 'Braids', bun: 'Bun'
};
const bottomNames = {
  jeans: 'Jeans', cargos: 'Cargos', shorts: 'Shorts', skirt: 'Skirt', palazzo: 'Palazzo'
};
const beardNames = { none: 'Clean', stubble: 'Stubble', beard: 'Beard', mustache: 'Mustache' };
const outfitLabels = {
  boy: { jacket: 'Varsity', hoodie: 'Hoodie', tee: 'Street Tee', kurti: 'Kurta' },
  girl: { jacket: 'Cropped', hoodie: 'Hoodie', tee: 'Fitted Top', kurti: 'Kurti' }
};
const hexCss = hex => '#' + hex.toString(16).padStart(6, '0');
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
      best: data.best && typeof data.best === 'object' ? data.best : {},
      cash: Number.isFinite(data.cash) ? Math.max(0, Math.round(data.cash)) : 500,
      xp: Number.isFinite(data.xp) ? Math.max(0, Math.round(data.xp)) : 0,
      autoOpenServer: !!data.autoJoinServer,
      passive: !!data.passive,
      life: defaultLifeState(data.life)
    };
  } catch {
    return { stamps: new Set(), distance: 0, best: {}, cash: 500, xp: 0, autoOpenServer: false, passive: false, life: defaultLifeState() };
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

  whistle() {
    if (!this.enabled) return;
    const start = this.context.currentTime;
    for (const [idx, freq] of [2150, 2480].entries()) {
      const note = this.context.createOscillator(), level = this.context.createGain();
      const when = start + idx * .11;
      note.type = 'sine';
      note.frequency.setValueAtTime(freq, when);
      level.gain.setValueAtTime(.0001, when);
      level.gain.exponentialRampToValueAtTime(.06, when + .015);
      level.gain.exponentialRampToValueAtTime(.0001, when + .09);
      note.connect(level);
      level.connect(this.context.destination);
      note.start(when);
      note.stop(when + .10);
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

  const downloads = Promise.all([
    import('./player.js'), import('./street.js'), import('./students.js'),
    loadFile('data/campus.json'), loadFile('data/campus-details.json'),
    loadFile('data/models.json'), loadFile('data/models-packed.bin', 'arrayBuffer'), loadFile('data/footprints.json'),
    // Window layouts are precomputed (npm run facades); without them the game still works them out itself.
    loadFile('data/facades.json').catch(() => null)
  ]);
  downloads.catch(() => {});
  // Paint the surface textures while the campus is still downloading, instead of after.
  const [{ World, DAY_CYCLE_SECONDS, realWorldPhase, prepareSurfaces }, { VoiceChat }] = await Promise.all([
    import('./scene.js'),
    import('./voice.js')
  ]);
  const surfaces = prepareSurfaces();
  const [{ Player, modes, characterOptions, defaultProfile, normalizeProfile, randomProfile },
    { StreetFleet, travelIcons }, { Students }, data, details, models, packed, footprints, facadePlans] = await downloads;
  const meshes = unpackModels(models, packed);

  function readSavedIdentity() {
    try {
      const stored = JSON.parse(localStorage.getItem(profileKey) || '{}');
      const fallbackName = localStorage.getItem('iitj-campus-drive-name') || '';
      return {
        name: typeof stored.name === 'string' && stored.name.trim() ? stored.name.trim().slice(0, 18) : fallbackName,
        profile: normalizeProfile(stored.profile || defaultProfile('boy'))
      };
    } catch {
      return { name: '', profile: defaultProfile('boy') };
    }
  }

  let identity = readSavedIdentity();
  const campus = new Campus(data, details, footprints);
  const home = campus.spawn({ x: -39, z: 449 }, 'car', 0);
  const world = new World(canvas, context, campus, models, meshes, { facadePlans, surfaces });
  const fleet = new StreetFleet(world.scene, campus, home);
  const player = new Player(world.scene, fleet.startOnFoot(home), identity.profile);
  const students = new Students(world.scene, campus, home);
  const security = new SecurityForce(world.scene, campus);
  const wildlife = new Wildlife(world.scene, campus);
  const rpDirector = new RpDirector(world.scene, campus, player, fleet, () => afterVehicleChange(), (yaw, snap) => {
    if (player.mode !== 'walk') return;
    if (snap) {
      view.walkYaw = yaw;
      resetLook(view.type === 'first');
      forceCamera = true;
    } else if (!drag && performance.now() - view.lastLook > 400 && view.type === 'chase') {
      view.walkYaw += turnTo(view.walkYaw, yaw) * .16;
      view.targetOrbit *= .85;
    }
  });
  // Local development only: a handle for inspecting the running game from the console.
  if (['127.0.0.1', 'localhost'].includes(location.hostname)) globalThis.__campusDebug = { player, wildlife, world, campus, students, security, fleet, rpDirector };
  player.obstacleAt = (x, z, radius) => !campus.activeInterior &&
    (fleet.collides(x, z, radius) || students.collides(x, z, radius) || security.collides(x, z, radius) ||
      world.roadside.collides(x, z, radius) || world.boundary.collides(x, z, radius));
  const map = new CampusMap(campus, $('mini'), $('full-map'));
  const audio = new DriveAudio();
  let voice = null;
  const network = new Multiplayer(world.scene, Player, updateRoom, {
    onChat: msg => handleChat(msg),
    onInteraction: evt => handleInteraction(evt),
    onSignal: sig => voice?.handleSignal(sig)
  });
  function toggleVoiceDock(force) {
    const dock = $('voice-dock');
    const modeBtn = $('voice-mode-btn');
    if (!dock || !modeBtn) return;
    const open = force ?? dock.hidden;
    if (open) closeTouchPopovers('voice');
    dock.hidden = !open;
    modeBtn.setAttribute('aria-expanded', String(open));
    scheduleTouchLayout();
  }
  function nearestVoiceDistance() {
    let min = Infinity;
    for (const state of network.peers.values()) {
      const pose = network.poseOf(state);
      if (!pose) continue;
      const d = Math.hypot(pose.x - player.x, pose.z - player.z);
      if (d < min) min = d;
    }
    return min;
  }

  function updateVoiceUi() {
    const btn = $('toggle-voice');
    const modeBtn = $('voice-mode-btn');
    if (!btn || !modeBtn || !voice) return;
    const online = !!network.session;
    btn.hidden = !online;
    modeBtn.hidden = !online;
    if (!online) {
      toggleVoiceDock(false);
      return;
    }
    const liveMic = !!voice.micTrack && !voice.effectivelyMuted;
    $('voice-mic-use').setAttribute('href', liveMic ? '#i-mic' : '#i-mic-off');
    btn.setAttribute('aria-pressed', String(liveMic));
    btn.dataset.talking = String(voice.localSpeaking);
    btn.dataset.deaf = String(voice.deafened);
    btn.title = voice.deafened ? 'Deafened (Z to unmute)'
      : voice.ptt ? 'Push-to-Talk active (Hold Z)'
        : liveMic ? 'Mic Live · Press Z to Mute' : 'Mic Muted · Press Z to Unmute';
    $('voice-mode-label').textContent = voice.mode === 'all' ? 'Room' : 'Prox';
    modeBtn.dataset.mode = voice.mode;
    for (const pill of document.querySelectorAll('[data-vmode]')) {
      pill.setAttribute('aria-pressed', String(pill.dataset.vmode === voice.mode));
    }
    for (const pill of document.querySelectorAll('[data-vptt]')) {
      pill.setAttribute('aria-pressed', String(voice.ptt === (pill.dataset.vptt === 'ptt')));
    }
    $('voice-mode-hint').textContent = voice.mode === 'all'
      ? 'Room radio (Valorant / PUBG): talk to and hear everyone in this room at full range.'
      : 'Proximity audio (GTA RP): talk to and hear nearby players, clear within 7 m and silent past 36 m.';
    $('voice-vol').value = String(voice.masterVolume);
    $('voice-vol-val').textContent = Math.round(voice.masterVolume * 100) + '%';
    $('voice-deafen').checked = voice.deafened;
    const peerCount = voice.conns.size;
    const p2pLinks = voice.connectedPeerCount();
    const relayLinks = voice.relayPeerCount();
    const liveLinks = p2pLinks + relayLinks;
    const viaTag = p2pLinks > 0 && relayLinks > 0 ? ' (P2P + Relay)' : relayLinks > 0 ? ' (Relay)' : p2pLinks > 0 ? ' (P2P)' : '';
    const minDist = voice.mode === 'proximity' && peerCount > 0 ? nearestVoiceDistance() : Infinity;
    const farHint = Number.isFinite(minDist) && minDist >= 36
      ? ` · Nearest friend ${Math.round(minDist)} m away (tap Prox -> Room Radio)`
      : '';
    $('voice-status').textContent = voice.hasBlockedAudio()
      ? 'Tap anywhere or press a key to unlock voice playback.'
      : voice.deafened
        ? 'Speakers deafened — incoming voices muted.'
        : !voice.micTrack
          ? `Voice ${liveLinks}/${peerCount}${viaTag}. Tap Mic or press Z to talk.${farHint}`
          : voice.ptt
            ? `Voice ${liveLinks}/${peerCount}${viaTag} · ${voice.pttHeld ? 'Transmitting (Push-to-Talk)...' : 'Push-to-Talk armed — hold Z.'}${farHint}`
            : `Voice ${liveLinks}/${peerCount}${viaTag} · ${voice.micMuted ? 'Mic muted (Z).' : 'Mic live.'}${farHint}`;
    renderMicPicker();
  }
  function renderMicPicker() {
    $('voice-mic-sec').hidden = !voice.micTrack;
    if (!voice.micTrack) { micHeardAt = 0; return; }
    const select = $('voice-mic-select');
    const key = voice.micDevices.map(device => device.id + device.label).join('|');
    if (select.dataset.key !== key) {
      select.dataset.key = key;
      select.replaceChildren(...voice.micDevices.map(device => new Option(device.label, device.id)));
    }
    select.hidden = voice.micDevices.length < 2;
    if (document.activeElement !== select) select.value = voice.currentMicId;
  }
  let micHeardAt = 0;
  function updateMicMeter(time) {
    if (!voice.micTrack) return;
    const live = !voice.effectivelyMuted;
    if (!micHeardAt || !live || voice.micLevel > .004) micHeardAt = time;
    $('voice-meter').style.transform = 'scaleX(' + Math.min(1, Math.sqrt(voice.micLevel) * 1.9).toFixed(3) + ')';
    const hint = !live ? 'Turn the mic on to test it.'
      : time - micHeardAt > 6000 ? 'No sound from this mic. Check its mute switch' + (voice.micDevices.length > 1 ? ' or pick another one above.' : '.')
        : 'Speak: the bar should move.';
    if ($('voice-mic-hint').textContent !== hint) $('voice-mic-hint').textContent = hint;
  }
  function renderVoiceSpeakers() {
    const strip = $('voice-speakers');
    if (!strip || !voice) return;
    if (!network.session) {
      strip.hidden = true;
      strip.dataset.sig = '';
      if (strip.childElementCount) strip.replaceChildren();
      return;
    }
    const list = voice.activeSpeakers(network.peers, player);
    strip.hidden = list.length === 0;
    if (!list.length) {
      strip.dataset.sig = '';
      if (strip.childElementCount) strip.replaceChildren();
      return;
    }
    const sig = list.map(s => `${s.id}:${voice.mode}:${s.distance ?? ''}`).join('|');
    if (strip.dataset.sig === sig) return;
    strip.dataset.sig = sig;
    strip.replaceChildren(...list.map(s => {
      const chip = document.createElement('span');
      chip.className = 'voice-spk' + (s.self ? ' self' : '');
      const tag = s.self ? 'You' : (voice.mode === 'proximity' && s.distance != null ? s.distance + 'm' : 'Room');
      const small = document.createElement('small');
      small.textContent = tag;
      chip.append(document.createTextNode(s.name + ' '), small);
      return chip;
    }));
  }
  voice = new VoiceChat(network, {
    onState: () => { updateVoiceUi(); renderVoiceSpeakers(); renderMembers(false); },
    onToast: msg => say(msg),
    onSpeaking: (id, talking) => { network.setSpeaking(id, talking); renderVoiceSpeakers(); updateVoiceUi(); }
  });
  if (globalThis.__campusDebug) Object.assign(globalThis.__campusDebug, { network, map, voice });
  const save = readProgress();
  if (globalThis.__campusDebug) globalThis.__campusDebug.save = save;
  const validStamps = new Set(campus.destinations.map(place => place.id));
  for (const id of save.stamps) if (!validStamps.has(id)) save.stamps.delete(id);
  const panel = $('panel');
  const held = new Set();
  const touches = new Map();
  // Left-thumb joystick: x right, y down, each -1…1 after the dead zone.
  const stick = { id: null, x: 0, y: 0 };
  let sprint = false;
  const main = $('game');
  const view = {
    type: 'chase', orbit: 0, pitch: 0, targetOrbit: 0, targetPitch: 0, walkYaw: player.yaw, lastLook: -Infinity,
    zoom: 1, targetZoom: 1
  };
  if (globalThis.__campusDebug) globalThis.__campusDebug.view = view;
  const lookKey = 'iitj-campus-look';
  const look = (() => {
    try {
      const stored = JSON.parse(localStorage.getItem(lookKey) || '{}');
      return {
        sensitivity: clamp(Number(stored.sensitivity) || 1, .25, 3),
        steering: clamp(Number(stored.steering) || 1, .5, 1.6),
        invertY: !!stored.invertY
      };
    } catch { return { sensitivity: 1, steering: 1, invertY: false }; }
  })();
  const saveLook = () => { try { localStorage.setItem(lookKey, JSON.stringify(look)); } catch {} };
  const UI = {
    speed: $('speed'), speedBar: $('speed-meter'), surface: $('surface'), distanceDriven: $('distance-driven'),
    kicker: $('objective-kicker'), title: $('objective-title'), detail: $('objective-body'),
    distance: $('objective-distance'), stamp: $('stamp-count'), progress: $('stamp-progress'),
    location: $('location-name'), coords: $('coordinates'), heading: $('heading'), ticks: $('compass-ticks'),
    marker: $('world-label')
  };
  const basePhaseNow = (((Date.now() / 1000) % DAY_CYCLE_SECONDS) + DAY_CYCLE_SECONDS) % DAY_CYCLE_SECONDS / DAY_CYCLE_SECONDS;
  let waypoint = null, target = null, route = [], trial = null, dayOffsetSec = (realWorldPhase() - basePhaseNow) * DAY_CYCLE_SECONDS;
  let lastTrackedVehicle = null;
  const syncedVehicles = new Map();
  const knownPeers = new Set();
  let activePanel = '', toastTimer = 0, drag = null, forceCamera = true, contextLost = false;
  let lookHintShown = false, lookReleasedAt = -Infinity;
  let passportGuidance = false;
  let rideTarget = null;
  let lastRideLabel = '';
  let lastStoreLabel = '';
  let activeStoreId = campus.shamiyana?.stores?.[0]?.id || null;
  let activeStoreCategory = 'all';
  let recentOrder = null;
  let lanAvailability;
  let lanSecurePort = 0;
  let creatorOpen = false, firstStart = true, previewOrbit = .32, creatorDrag = null, pendingInviteSpawn = null;
  let riding = null, carrying = null, pendingInvite = null, peerRace = null, lastPeerUi = '';
  let selfBubble = null, selfBubbleUntil = 0, emoteResetTimer = 0;
  let chatVisible = false, roomWelcomed = false, chatPeekTimer = 0, peerMenuFor = '';
  let mapSelection = null, lastMini = 0, lastFull = 0, lastTrack = 0, lastMembers = 0, mapPeerKey = '';
  let tag = null, selfie = null, pairMove = null;
  let hp = 100, energy = 100, lastHitAt = -Infinity, koUntil = -Infinity, meleeCooldownUntil = -Infinity;
  let energyBuffUntil = -Infinity, wellFedUntil = -Infinity;
  let delivery = null, activeActivity = null, activeShift = null, activeSecurityCase = null, lifeTab = 'jobs';
  const pings = new Map();
  const T3 = globalThis.THREE;
  const TAG_SECONDS = 120;
  let shownAt = Infinity;
  let previous = performance.now(), lastMap = 0, lastReadout = 0, lastSave = 0, lastRoute = 0;
  let lastRoutePosition = { x: Infinity, z: Infinity };
  let lastHeading = Infinity;
  const points = new Map(campus.destinations.map(place => [place.id, place]));
  const list = [...campus.destinations];
  const placeKeys = new Set(list.map(place => place.id));
  for (const place of campus.places) {
    if (placeKeys.has(place.id) || /^(?:[WE]\s*-?\s*\d+|Building\s+\d+|Indian Institute of Technology Jodhpur|Parking)$/i.test(place.name)) continue;
    const [x, z] = project([place.lng, place.lat]);
    if (!campus.inside(x, z)) continue;
    const entry = { ...place, x, z };
    placeKeys.add(place.id);
    list.push(entry);
  }
  const byId = new Map(list.map(place => [String(place.id), place]));
  for (const place of campus.destinations) place.landmark = true;
  map.places = list;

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
        stamps: [...save.stamps], distance: save.distance + player.travel, best: save.best,
        cash: save.cash, xp: save.xp, autoJoinServer: !!save.autoOpenServer, passive: save.passive,
        life: save.life
      }));
    } catch { /* Play can continue when local storage is disabled. */ }
  }

  function rankTitle(xp) {
    if (xp >= 900) return 'Lv.5 Campus Legend';
    if (xp >= 500) return 'Lv.4 GSec';
    if (xp >= 240) return 'Lv.3 Senior';
    if (xp >= 90) return 'Lv.2 Sophomore';
    return 'Lv.1 Fresher';
  }

  let lastRpKey = '';
  function updateRpHud() {
    const rankEl = $('rp-rank'), cashEl = $('rp-cash'), enEl = $('rp-energy'), hpEl = $('rp-hp');
    if (!rankEl) return;
    const now = performance.now();
    const rank = rankTitle(save.xp);
    const eInt = Math.round(energy);
    const eBuff = energyBuffUntil > now;
    const hpBuff = wellFedUntil > now;
    const hpStr = koUntil > now ? '💫KO' : '❤️' + Math.round(hp);
    const heat = security?.heat || 0;
    const key = rank + '|' + save.cash + '|' + eInt + '|' + hpStr + '|' + heat + '|' + eBuff + '|' + hpBuff;
    if (key === lastRpKey) return;
    lastRpKey = key;
    rankEl.textContent = rank;
    cashEl.textContent = '₹' + save.cash;
    enEl.textContent = (eBuff ? '⚡+' : '⚡') + eInt;
    enEl.classList.toggle('low', eInt < 20);
    enEl.classList.toggle('buff', eBuff && eInt >= 20);
    enEl.style.setProperty('--pct', Math.max(0, Math.min(100, eInt)) + '%');
    hpEl.textContent = hpStr;
    hpEl.classList.toggle('low', hp < 35);
    hpEl.classList.toggle('buff', hpBuff && hp >= 35 && koUntil <= now);
    hpEl.style.setProperty('--pct', (koUntil > now ? 0 : Math.max(0, Math.min(100, Math.round(hp)))) + '%');
    const heatEl = $('rp-heat');
    if (heatEl) {
      heatEl.hidden = heat <= 0;
      if (heat > 0) heatEl.textContent = '★'.repeat(heat);
    }
  }

  function spawnFloatFx(text, color = '#72e6c7') {
    const host = $('rp-fx');
    if (!host) return;
    const node = document.createElement('div');
    node.className = 'rp-float';
    node.style.color = color;
    node.textContent = text;
    host.append(node);
    setTimeout(() => node.remove(), 1450);
  }

  function awardRp(cashDelta, xpDelta, label = '') {
    save.cash = Math.max(0, Math.round(save.cash + cashDelta));
    save.xp = Math.max(0, Math.round(save.xp + xpDelta));
    updateRpHud();
    persist();
    if (label) spawnFloatFx(label, cashDelta >= 0 ? '#ffca56' : '#ff9ba8');
  }

  function activeShiftStop() {
    if (!activeShift) return null;
    const stage = activeShift.stages[activeShift.index];
    if (!stage) return null;
    return { id: 'shift', name: stage.label, marker: stage.stop.marker, description: stage.label };
  }

  function activeServiceStop() {
    const svc = save.life.record.communityService;
    if (!svc) return null;
    return { id: 'service', name: svc.title + ' · ' + svc.place, marker: { x: svc.x, z: svc.z }, description: 'Report for Community Service' };
  }

  function nearActiveJobStop() {
    if (!activeShift) return false;
    const stage = activeShift.stages[activeShift.index];
    if (!stage) return false;
    const limit = (activeShift.requiresVehicle || fleet.current?.duty) && player.mode !== 'walk' ? 14 : 9.5;
    return Math.hypot(player.x - stage.stop.marker.x, player.z - stage.stop.marker.z) <= limit;
  }

  function nearCommunityServiceStop() {
    const svc = save.life.record.communityService;
    if (!svc) return false;
    return Math.hypot(player.x - svc.x, player.z - svc.z) <= 10;
  }

  function nearCheckpostDesk() {
    if (campus.activeInterior || player.mode !== 'walk') return false;
    if (security.heat <= 0 && save.life.record.unpaidFines <= 0) return false;
    return Math.hypot(player.x - security.checkpost.x, player.z - security.checkpost.z) <= 11.5;
  }

  function selectTarget() {
    const shiftTarget = activeShiftStop();
    const serviceTarget = activeServiceStop();
    const next = trial ? points.get(trial.course.checkpoints[trial.index])
      : delivery ? { id: 'delivery', name: 'Deliver · ' + delivery.dest.name, marker: delivery.dest.marker || delivery.dest, description: 'Deliver ' + delivery.item + ' for ₹' + delivery.pay }
      : shiftTarget || serviceTarget
      || (rideTarget ? { id: rideTarget.id, name: modes[rideTarget.mode].name + ' near ' + rideTarget.place, marker: rideTarget } : null)
      || waypoint || (passportGuidance ? campus.destinations.find(place => !save.stamps.has(place.id)) : null);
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
    const svc = save.life.record.communityService;
    // Free roam needs no briefing: shrink the card so the view stays clear.
    $('mission').classList.toggle('compact', !trial && !delivery && !activeShift && !svc && !rideTarget && !waypoint && !passportGuidance && !tag);
    UI.kicker.textContent = trial ? trial.course.name.toUpperCase()
      : delivery ? 'CAMPUS DELIVERY · ₹' + delivery.pay
      : activeShift ? `${activeShift.name.toUpperCase()} · STEP ${activeShift.index + 1}/${activeShift.stages.length}`
      : svc ? 'COMMUNITY SERVICE'
      : rideTarget ? 'PARKED VEHICLE' : waypoint ? 'WAYPOINT'
      : passportGuidance ? 'CAMPUS PASSPORT' : 'OPEN WORLD';
    UI.title.textContent = target?.name || (passportGuidance ? 'Passport complete' : 'Free roam');
    UI.detail.textContent = trial ? 'Checkpoint ' + (trial.index + 1) + ' of ' + trial.course.checkpoints.length
      : delivery ? 'Drop ' + delivery.item + ' at ' + delivery.dest.name + ' to earn ₹' + delivery.pay
      : activeShift ? `${activeShift.tier.title} Shift · Est. ₹${activeShift.basePay + activeShift.bonusCash} (${activeShift.stages[activeShift.index]?.actionText || 'Complete'})`
      : svc ? `Report to ${svc.place} to clear disciplinary record.`
      : rideTarget ? (isTouch() ? 'Walk up to the vehicle and tap Enter to get in.' : 'Walk up to the vehicle and press Enter to get in.')
      : waypoint ? 'Follow the marker or use the campus map.'
      : target?.description || 'Explore on foot or find a parked ride.';
    readObjectiveDistance();
    UI.progress.style.width = (trial ? trial.index / trial.course.checkpoints.length
      : activeShift ? activeShift.index / activeShift.stages.length
      : save.stamps.size / campus.destinations.length) * 100 + '%';
    updateRpHud();
  }

  function readObjectiveDistance() {
    UI.distance.textContent = target ? displayDistance(Math.hypot(player.x - target.marker.x, player.z - target.marker.z)) : 'Explore';
    UI.stamp.textContent = trial ? displayTime(trial.time)
      : activeShift ? `STEP ${activeShift.index + 1}/${activeShift.stages.length}`
      : save.stamps.size + ' / ' + campus.destinations.length + ' STAMPS';
  }

  function resetLook(snap = true) {
    view.targetOrbit = view.targetPitch = 0;
    if (snap) view.orbit = view.pitch = 0;
    view.walkYaw = player.yaw;
  }

  function broadcastVehicleState(ride, action) {
    if (!ride || ride.localOnly) return;
    const snap = {
      id: ride.id, action,
      x: Number(ride.x.toFixed(2)), z: Number(ride.z.toFixed(2)), yaw: Number(ride.yaw.toFixed(2))
    };
    syncedVehicles.delete(ride.id);
    syncedVehicles.set(ride.id, snap);
    if (syncedVehicles.size > 6) syncedVehicles.delete(syncedVehicles.keys().next().value);
    if (!network.session) return;
    const label = `${snap.id},${snap.action},${snap.x},${snap.z},${snap.yaw}`;
    network.sendInteraction('all', 'veh', label).catch(() => {});
  }

  function syncFleetToRoom() {
    if (!network.session) return;
    for (const snap of syncedVehicles.values()) {
      const live = snap.id === fleet.current?.id
        ? { id: snap.id, action: 'b', x: Number(player.x.toFixed(2)), z: Number(player.z.toFixed(2)), yaw: Number(player.yaw.toFixed(2)) }
        : snap;
      network.sendInteraction('all', 'veh', `${live.id},${live.action},${live.x},${live.z},${live.yaw}`).catch(() => {});
    }
  }

  function afterVehicleChange() {
    if (fleet.current && !fleet.current.localOnly) {
      broadcastVehicleState(fleet.current, 'b');
      lastTrackedVehicle = fleet.current;
    } else if (lastTrackedVehicle) {
      if (fleet.current?.localOnly) broadcastVehicleState(lastTrackedVehicle, 'p');
      else broadcastVehicleState(lastTrackedVehicle, 'p');
      lastTrackedVehicle = null;
    }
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

  function triggerBuildingOrStoreAction() {
    if (trial || koUntil > performance.now() || riding || rpDirector.blocking) return false;
    if (nearActiveJobStop() && (player.mode === 'walk' || activeShift?.requiresVehicle || fleet.current?.duty)) {
      completeShiftStage();
      return true;
    }
    if (player.mode === 'walk' && nearCommunityServiceStop()) {
      completeCommunityService();
      return true;
    }
    if (nearCheckpostDesk()) {
      openSecurityDesk();
      return true;
    }
    if (player.mode !== 'walk') return false;
    if (campus.activeInterior) {
      if (campus.interiors.nearExitDoor(campus.activeInterior, player.x, player.z)) {
        exitBuildingPortal();
        return true;
      }
      if (campus.activeInterior.kind === 'library' || campus.activeInterior.kind === 'lhc') {
        startCampusActivity('quiz');
        return true;
      }
      if (campus.activeInterior.kind === 'sports') {
        startCampusActivity('badminton');
        return true;
      }
      if (campus.activeInterior.kind === 'phc') {
        healAtPhc();
        return true;
      }
      if (!campus.activeInterior.items) {
        exitBuildingPortal();
        return true;
      }
      openStorePanel(campus.activeInterior);
      return true;
    }
    const openHit = campus.interiors?.nearbyOpenVenue(player.x, player.z);
    if (openHit) { openStorePanel(openHit.venue); return true; }
    const storeHit = campus.shamiyana?.nearestStore(player.x, player.z, 4.2, player.elevation);
    if (storeHit) { openStorePanel(storeHit.store); return true; }
    const portalHit = campus.interiors?.nearbyPortal(player.x, player.z);
    if (portalHit) { enterBuildingPortal(portalHit.portal); return true; }
    return false;
  }

  function interactWithVehicle(preferredMode) {
    if (trial) { say('End the time trial to get out.'); return; }
    if (koUntil > performance.now()) { say('Recovering from knockout…'); return; }
    if (riding) { stopRiding(); return; }
    if (fleet.current) {
      if (Math.abs(player.speed) > 1.1) { say('Brake before getting out.'); return; }
      if (!fleet.exit(player)) { say('Move the vehicle to clear the doors.'); return; }
      afterVehicleChange();
      return;
    }
    const available = fleet.nearby(player, preferredMode);
    if (!available) {
      if (triggerBuildingOrStoreAction()) return;
      say('Walk closer to a parked vehicle.');
      return;
    }
    if (fleet.board(available, player)) afterVehicleChange();
  }

  function enterBuildingPortal(portal) {
    if (!portal) return;
    if (player.mode !== 'walk') {
      say('Step out on foot before entering ' + portal.name + '.');
      return;
    }
    resetInput();
    world.enterBuilding(portal);
    player.moveTo({ x: portal.doorIn[0], z: portal.doorIn[1], yaw: portal.inYaw });
    view.walkYaw = player.yaw;
    forceCamera = true;
    audio.chime();
    say('Entered ' + portal.name + (isTouch() ? ' · Tap Exit at the door to leave' : ' · Walk around or press E at door to exit'));
  }

  function exitBuildingPortal() {
    const prev = world.exitBuilding();
    if (!prev) return;
    resetInput();
    player.moveTo({ x: prev.doorOut[0], z: prev.doorOut[1], yaw: prev.frontYaw });
    view.walkYaw = player.yaw;
    forceCamera = true;
    say('Exited ' + prev.name);
  }

  function chooseTransport(mode) {
    if (trial) { say('End the time trial to switch vehicles.'); return; }
    if (campus.activeInterior && mode !== 'walk') { say('Step outside before using a vehicle.'); return; }
    if (riding) {
      if (mode === 'walk') stopRiding();
      else say('Hop off before picking another vehicle.');
      return;
    }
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
    button.hidden = !available || !!trial || rpDirector.blocking;
    if (!available || text === lastRideLabel) return;
    lastRideLabel = text;
    button.setAttribute('aria-label', text);
    button.innerHTML = vectorIcon(travelIcons[available.mode]) + '<span></span><kbd>Enter</kbd>';
    button.querySelector('span').textContent = text;
  }

  function updateStorePrompt() {
    const button = $('store-action');
    if (rpDirector.blocking) {
      const text = rpDirector.statusLabel || 'Action in progress · Skip';
      const label = 'rp:' + text;
      button.hidden = false;
      button.onclick = () => { rpDirector.skip(); updateStorePrompt(); };
      if (label !== lastStoreLabel) {
        lastStoreLabel = label;
        button.setAttribute('aria-label', text);
        button.innerHTML = vectorIcon('briefcase') + '<span></span><kbd>Space</kbd>';
        button.querySelector('span').textContent = text;
      }
      return;
    }
    const nearJob = !trial && !riding && nearActiveJobStop() && (player.mode === 'walk' || activeShift?.requiresVehicle || fleet.current?.duty);
    const nearSvc = !trial && !riding && player.mode === 'walk' && nearCommunityServiceStop();
    const nearDesk = !trial && !riding && nearCheckpostDesk();
    if (nearJob || nearSvc || nearDesk) {
      const text = nearJob
        ? `${activeShift.stages[activeShift.index].actionText} (${activeShift.index + 1}/${activeShift.stages.length})`
        : nearSvc ? 'Complete Campus Service'
        : security.heat > 0 ? 'Security Desk · Surrender (-25%)' : 'Security Desk · Pay Fines';
      const label = 'job:' + text;
      button.hidden = false;
      button.onclick = () => triggerBuildingOrStoreAction();
      if (label !== lastStoreLabel) {
        lastStoreLabel = label;
        button.setAttribute('aria-label', text);
        button.innerHTML = vectorIcon(nearDesk ? 'shield' : 'briefcase') + '<span></span><kbd>E</kbd>';
        button.querySelector('span').textContent = text;
      }
      return;
    }
    if (trial || riding || player.mode !== 'walk') {
      button.hidden = true;
      lastStoreLabel = '';
      return;
    }
    if (campus.activeInterior) {
      const portal = campus.activeInterior;
      const atDoor = campus.interiors.nearExitDoor(portal, player.x, player.z);
      const actText = portal.kind === 'library' || portal.kind === 'lhc' ? 'Study Quiz · +₹120'
        : portal.kind === 'sports' ? 'Badminton Drill · +₹110'
        : portal.kind === 'phc' ? 'Full Checkup · ₹30' : '';
      const canOrder = !!portal.items && !atDoor;
      const text = !atDoor && actText ? actText : canOrder ? 'Order · ' + portal.name : 'Exit ' + portal.name;
      const label = text + ':E';
      button.hidden = false;
      button.onclick = () => {
        if (!atDoor && actText) triggerBuildingOrStoreAction();
        else if (canOrder) openStorePanel(portal);
        else exitBuildingPortal();
      };
      if (label === lastStoreLabel) return;
      lastStoreLabel = label;
      button.setAttribute('aria-label', text);
      button.innerHTML = vectorIcon(canOrder || (!atDoor && actText) ? 'cup' : 'pin') + '<span></span><kbd>E</kbd>';
      button.querySelector('span').textContent = text;
      return;
    }
    const nearOpen = campus.interiors?.nearbyOpenVenue(player.x, player.z);
    const nearStore = campus.shamiyana?.nearestStore(player.x, player.z, 4.2, player.elevation);
    const nearPortal = !nearOpen && !nearStore ? campus.interiors?.nearbyPortal(player.x, player.z) : null;
    const inPlaza = campus.shamiyana?.insidePlaza(player.x, player.z);
    if (!nearOpen && !nearStore && !nearPortal && !inPlaza) {
      button.hidden = true;
      lastStoreLabel = '';
      return;
    }
    const keyHint = (nearOpen || nearStore || nearPortal) ? 'E' : 'B';
    const text = nearOpen ? 'Order · ' + nearOpen.venue.name
      : nearStore ? 'Order · ' + nearStore.store.name
      : nearPortal ? 'Enter · ' + nearPortal.portal.name
      : 'Shamiyana menus';
    const label = text + ':' + keyHint;
    button.hidden = false;
    button.onclick = () => {
      if (nearOpen) openStorePanel(nearOpen.venue);
      else if (nearStore) openStorePanel(nearStore.store);
      else if (nearPortal) enterBuildingPortal(nearPortal.portal);
      else openStorePanel(null);
    };
    if (label === lastStoreLabel) return;
    lastStoreLabel = label;
    button.setAttribute('aria-label', text);
    button.innerHTML = vectorIcon(nearPortal ? 'pin' : 'cup') + '<span></span><kbd>' + keyHint + '</kbd>';
    button.querySelector('span').textContent = text;
  }

  function orderableStores() {
    const shamiyanaStores = campus.shamiyana?.stores || [];
    const openStores = (campus.interiors?.openVenues || []).filter(v => v.items);
    const extraStores = [
      ...(campus.interiors?.bermKiosks || []).filter(k => k.items),
      ...(campus.interiors?.portals || []).filter(p => p.items && p.id === campus.activeInterior?.id)
    ];
    if (campus.shamiyana?.insidePlaza(player.x, player.z) && !extraStores.some(s => s.id === activeStoreId)) {
      return shamiyanaStores;
    }
    return [...shamiyanaStores, ...openStores, ...extraStores];
  }

  function renderStorePanel() {
    const stores = orderableStores();
    if (!stores.length) return;
    const current = stores.find(s => s.id === activeStoreId) || stores[0];
    activeStoreId = current.id;
    const tabsHost = $('store-tabs');
    tabsHost.replaceChildren();
    for (const store of stores) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'store-tab';
      tab.role = 'tab';
      tab.textContent = store.name;
      tab.setAttribute('aria-selected', String(store.id === current.id));
      tab.onclick = () => { activeStoreId = store.id; renderStorePanel(); };
      tabsHost.append(tab);
    }
    $('store-name').textContent = current.name;
    const inShamiyana = campus.shamiyana?.insidePlaza(player.x, player.z);
    const isShamiyanaStore = (campus.shamiyana?.stores || []).some(s => s.id === current.id);
    const canServeHere = isShamiyanaStore ? inShamiyana : (campus.activeInterior?.id === current.id ||
      !!campus.interiors?.nearbyOpenVenue(player.x, player.z, 18)?.venue ||
      !!campus.interiors?.isInsideOpenVenue(player.x, player.z));
    $('store-meta').textContent = (current.subtitle || '') + (current.hours ? ' · Open ' + current.hours : '') +
      (current.hasRooftop ? ' · East rooftop stairs open' : '');
    for (const pill of document.querySelectorAll('#store-filters [data-cat]')) {
      pill.setAttribute('aria-pressed', String(pill.dataset.cat === activeStoreCategory));
    }
    const itemsHost = $('store-items');
    itemsHost.replaceChildren();
    const visibleItems = (current.items || []).filter(item => activeStoreCategory === 'all' || item.category === activeStoreCategory);
    for (const item of visibleItems) {
      const card = document.createElement('article');
      card.className = 'store-item';
      const top = document.createElement('div');
      top.className = 'store-item-top';
      const title = document.createElement('b');
      title.textContent = item.name;
      const badge = document.createElement('span');
      badge.className = 'store-badge';
      badge.textContent = item.category;
      top.append(title, badge);
      const note = document.createElement('p');
      note.textContent = item.note;
      const foot = document.createElement('div');
      foot.className = 'store-item-foot';
      const price = document.createElement('span');
      price.className = 'store-price';
      price.textContent = '₹' + item.price;
      const orderBtn = document.createElement('button');
      orderBtn.type = 'button';
      orderBtn.className = 'action store-order-btn';
      orderBtn.textContent = canServeHere ? 'Order' : 'Go & Order';
      orderBtn.onclick = () => placeRefreshmentOrder(current, item, canServeHere);
      foot.append(price, orderBtn);
      card.append(top, note, foot);
      itemsHost.append(card);
    }
    if (canServeHere && !delivery && !activeShift) {
      const gigCard = document.createElement('article');
      gigCard.className = 'store-item';
      gigCard.innerHTML = '<div class="store-item-top"><b>Campus Delivery Gig</b><span class="store-badge">₹140</span></div><p>Grab a hot parcel here and ride across campus to deliver it!</p><div class="store-item-foot"><span class="store-price">+45 RP</span><button type="button" class="action store-order-btn">Accept Gig</button></div>';
      gigCard.querySelector('button').onclick = () => startDeliveryGig(current);
      itemsHost.append(gigCard);
    }
    $('store-order-status').textContent = recentOrder
      ? 'Last order: ' + recentOrder.item + ' from ' + recentOrder.store + ' (₹' + recentOrder.price + ')'
      : canServeHere ? 'Order tea, coffee, or snacks and stroll around while holding it!'
        : 'Walk up to this store counter to order fresh.';
  }

  function syncProfileToNetwork(profile) {
    if (network.joinMeta) network.setProfile(profile);
  }

  function applyShiftUniform(shift, enabled) {
    if (!shift) return;
    if (enabled && shift.dress) {
      const uniform = normalizeProfile(buildJobUniformProfile(identity.profile, shift.dress));
      shift.uniformProfile = uniform;
      player.setProfile(uniform);
      syncProfileToNetwork(uniform);
    } else {
      shift.uniformProfile = null;
      player.setProfile(identity.profile);
      syncProfileToNetwork(identity.profile);
    }
  }

  function issueShiftVehicle(shift) {
    if (!shift?.vehicle) return null;
    if (campus.activeInterior) exitBuildingPortal();
    const ride = fleet.issueDutyVehicle(player, shift.vehicle, player);
    if (ride) {
      shift.issuedVehicle = shift.vehicle.label;
      afterVehicleChange();
    }
    return ride;
  }

  function restoreShiftGear(ended) {
    if (!ended) return;
    if (ended.uniformProfile) {
      player.setProfile(identity.profile);
      syncProfileToNetwork(identity.profile);
    }
    const leftDutyVehicle = fleet.returnDutyVehicle(player);
    if (leftDutyVehicle || ended.issuedVehicle) {
      afterVehicleChange();
    }
  }

  function beginJobShift(created, { takeDress = true, takeVehicle = false } = {}) {
    activeShift = created;
    rideTarget = null;
    waypoint = null;
    delivery = null;
    if (takeDress && created.dress) applyShiftUniform(created, true);
    if (takeVehicle && created.vehicle) issueShiftVehicle(created);
    selectTarget();
    audio.chime();
    const step = activeShift.stages[activeShift.index];
    const gearNotes = [
      takeDress && created.dress ? created.dress.label : '',
      takeVehicle && created.vehicle ? created.vehicle.label : ''
    ].filter(Boolean);
    pushLifeEvent(save.life, 'job', `Clocked in: ${activeShift.name}`);
    persist();
    say(`Shift started: ${activeShift.name}${gearNotes.length ? ' · ' + gearNotes.join(' + ') : ''} · ${step.label}`);
  }

  function openShiftDispatchOffer(created) {
    releaseLook();
    resetInput();
    if (panel.open) panel.close();
    activeActivity = 'shift-offer';
    $('act-kicker').textContent = `${created.dept.toUpperCase()} · ON-DUTY DISPATCH`;
    $('act-title').textContent = created.name;
    const vehModeName = created.vehicle ? (modes[created.vehicle.mode]?.name || created.vehicle.mode) : '';
    $('act-prompt').textContent = `This campus role offers a duty dress (${created.dress?.label || 'Standard Uniform'}) and service vehicle (${created.vehicle?.label || 'Campus Ride'}${vehModeName ? ' · ' + vehModeName : ''}). Choose how to clock in:`;
    const choices = $('act-choices');
    choices.replaceChildren();
    const addOption = (label, cls, handler) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (cls) btn.className = cls;
      btn.textContent = label;
      btn.onclick = () => { closeActivity(); handler(); };
      choices.append(btn);
    };
    addOption(`Put On ${created.dress.label} + Issue ${created.vehicle.label}`, 'primary', () => beginJobShift(created, { takeDress: true, takeVehicle: true }));
    addOption(`Put On ${created.dress.label} Only (Walk / Own Ride)`, '', () => beginJobShift(created, { takeDress: true, takeVehicle: false }));
    addOption(`Issue ${created.vehicle.label} Only (Keep Personal Dress)`, '', () => beginJobShift(created, { takeDress: false, takeVehicle: true }));
    addOption('Keep Personal Dress & Own Transport', '', () => beginJobShift(created, { takeDress: false, takeVehicle: false }));
    addOption('Cancel Shift', '', () => say('Shift dispatch cancelled.'));
    $('activity-card').hidden = false;
  }

  function startCareerShift(careerId, preferredHq = null) {
    if (trial) { say('End the time trial before starting a shift.'); return; }
    if (energy < 8) { say('Too exhausted! Drink chai or eat at Tapri / Shamiyana first.'); return; }
    const created = createCareerShift(careerId, campus, save.life, player, preferredHq);
    if (!created) return;
    if (created.error) {
      say(created.error);
      lifeTab = 'record';
      if (panel.open && activePanel === 'life') renderLifePanel();
      return;
    }
    openShiftDispatchOffer(created);
  }

  function abandonShift() {
    if (!activeShift) return;
    rpDirector.clear();
    const ended = activeShift;
    activeShift = null;
    restoreShiftGear(ended);
    pushLifeEvent(save.life, 'job', `Left shift early: ${ended.name}`);
    persist();
    selectTarget();
    if (panel.open && activePanel === 'life') renderLifePanel();
    say('Clocked out from ' + ended.name + '. Personal gear restored.');
  }

  function shiftStageScene(shift, index) {
    const id = shift?.jobId;
    if (id === 'runner') {
      if (index === 0) return { kind: 'kitchen-prep', keepEmote: 'parcel', label: 'Packing hot order bag at counter...' };
      if (index === 1) return { kind: 'delivery-handoff', keepEmote: 'parcel', label: 'Handing over parcel 1...' };
      if (index === 2) return { kind: 'delivery-handoff', keepEmote: 'none', label: 'Handing over parcel 2...' };
      return { kind: 'kitchen-prep', keepEmote: 'none', label: 'Returning thermal bag & settling UPI...' };
    }
    if (id === 'ta') {
      if (index === 0) return { kind: 'kitchen-prep', keepEmote: 'inspect', label: 'Collecting quiz & lab scripts...' };
      if (index === 1) return { kind: 'ta-session', keepEmote: 'inspect', label: 'Invigilating & debugging student code...' };
      return { kind: 'ta-session', keepEmote: 'none', label: 'Archiving graded sheets with librarian...' };
    }
    if (id === 'shuttle') {
      if (index === 0) return { kind: 'shuttle-stop', action: 'board', label: 'Checking manifest & boarding riders...' };
      if (index === 1) return { kind: 'shuttle-stop', action: 'exchange', label: 'Dropping & boarding commuters...' };
      return { kind: 'shuttle-stop', action: 'drop', label: 'Disembarking shuttle commuters...' };
    }
    if (id === 'tech') {
      if (index === 0) return { kind: 'kitchen-prep', keepEmote: 'inspect', label: 'Picking up LAN & PDU diagnostic kit...' };
      if (index === 1 || index === 2) return { kind: 'tech-repair', keepEmote: 'inspect', label: 'Diagnosing & fixing fault unit...' };
      return { kind: 'ta-session', keepEmote: 'none', label: 'Filing CPWD completion order...' };
    }
    if (id === 'medic') {
      if (index === 0) return { kind: 'phc-checkup', supply: true, keepEmote: 'none', label: 'Stocking First-Aid & Electral kit at PHC...' };
      if (index === 1) return { kind: 'medic-triage', keepEmote: 'none', label: 'Treating injured student athlete...' };
      return { kind: 'phc-checkup', supply: false, keepEmote: 'none', label: 'Logging medical incident report with PHC doctor...' };
    }
    if (id === 'cadet') {
      if (index < 3) {
        return {
          kind: 'cadet-patrol',
          keepEmote: 'inspect',
          label: index === 0 ? 'Briefing & inspecting checkpost...' : index === 1 ? 'Verifying gate pass & visitor log...' : 'Mediating patrol incident...'
        };
      }
      return { kind: 'ta-session', keepEmote: 'none', label: 'Submitting shift log at Checkpost...' };
    }
    return { kind: 'ta-session', keepEmote: 'none', label: 'Completing shift duty...' };
  }

  function playStageSceneAndAdvance(shift, index, fxNote = null) {
    if (!shift) return;
    const spec = shiftStageScene(shift, index);
    say(spec.label);
    rpDirector.play(spec.kind, {
      ...spec,
      onMidpoint: () => {
        if (fxNote) spawnFloatFx(fxNote, '#72e6c7');
        audio.chime();
      },
      onComplete: () => {
        if (activeShift === shift) advanceShiftStage();
      }
    });
  }

  function advanceShiftStage() {
    if (!activeShift) return;
    activeShift.index += 1;
    if (activeShift.index >= activeShift.stages.length) {
      finishCareerShift();
      return;
    }
    audio.chime();
    selectTarget();
    const next = activeShift.stages[activeShift.index];
    say(`Step ${activeShift.index + 1}/${activeShift.stages.length}: ${next.label}`);
  }

  function completeShiftStage() {
    if (!activeShift || activeActivity || activeSecurityCase || rpDirector.blocking) return;
    const stage = activeShift.stages[activeShift.index];
    if (!stage) return;
    if (stage.scenario && !stage.done) {
      openShiftScenario(stage);
      return;
    }
    playStageSceneAndAdvance(activeShift, activeShift.index, null);
  }

  function openShiftScenario(stage) {
    releaseLook();
    resetInput();
    activeActivity = 'shift';
    const sc = stage.scenario;
    $('act-kicker').textContent = sc.kicker;
    $('act-title').textContent = sc.title;
    $('act-prompt').textContent = sc.prompt;
    const choices = $('act-choices');
    choices.replaceChildren();
    for (const opt of sc.choices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const curSkill = opt.reqSkill ? (save.life.skills[opt.reqSkill] || 0) : 0;
      const lockedSkill = opt.reqSkill && curSkill < (opt.minSkill || 0);
      const lockedUniform = opt.reqUniform && !activeShift?.uniformProfile;
      const locked = !!(lockedSkill || lockedUniform);
      btn.innerHTML = '<span></span>' + (locked ? '<small></small>' : '');
      btn.querySelector('span').textContent = opt.label;
      if (locked) {
        btn.disabled = true;
        btn.querySelector('small').textContent = lockedSkill
          ? `Requires ${opt.reqSkill} ${opt.minSkill}+ (current: ${curSkill})`
          : 'Requires equipping Duty Dress for this shift';
      } else {
        if (opt.reqSkill || opt.reqUniform) btn.className = 'primary';
        btn.onclick = () => {
          const shiftRef = activeShift;
          const stageIdx = shiftRef ? shiftRef.index : 0;
          stage.done = true;
          closeActivity();
          if (opt.bonusCash && shiftRef) shiftRef.bonusCash += opt.bonusCash;
          if (opt.bonusXp && shiftRef) shiftRef.bonusXp += opt.bonusXp;
          if (opt.karma && shiftRef) shiftRef.bonusKarma += opt.karma;
          if (opt.energy) energy = Math.max(4, energy + opt.energy);
          playStageSceneAndAdvance(shiftRef, stageIdx, opt.note);
        };
      }
      choices.append(btn);
    }
    $('activity-card').hidden = false;
  }

  function finishCareerShift() {
    const woreUniform = !!activeShift?.uniformProfile;
    const done = activeShift;
    activeShift = null;
    restoreShiftGear(done);
    const life = save.life;
    ensureDailyContracts(life);
    if (life.record.probationUntil && Date.now() > life.record.probationUntil) life.record.probationUntil = 0;

    const clean = done.violationsDuringShift === 0;
    life.cleanStreak = clean ? (life.cleanStreak || 0) + 1 : 0;
    life.bestStreak = Math.max(life.bestStreak || 0, life.cleanStreak);

    const bonusesCfg = skillBonusSummary(life);
    const skillMult = done.skill === 'logistics' ? bonusesCfg.logisticsMult
      : done.skill === 'engineering' ? bonusesCfg.engineeringMult : 1;
    const scaledBase = Math.round(done.basePay * skillMult);
    const cleanBonus = clean ? 35 : 0;
    const uniformBonus = woreUniform ? 25 : 0;
    const streakBonus = clean && life.cleanStreak >= 2 ? Math.min(60, (life.cleanStreak - 1) * 15) : 0;
    const totalPay = scaledBase + done.bonusCash + cleanBonus + uniformBonus + streakBonus;
    const totalXp = done.baseXp + done.bonusXp + (woreUniform ? 10 : 0);
    energy = Math.max(4, energy - done.energyCost);
    if (done.jobId === 'medic') hp = Math.min(100, hp + 15);

    const rec = life.careers[done.jobId];
    const oldTier = careerTier(rec.xp).level;
    rec.xp += totalXp;
    rec.shifts += 1;
    rec.earned += totalPay;
    const newTier = careerTier(rec.xp);
    life.totalEarned += totalPay;
    life.totalShifts += 1;
    if (done.skill && done.skill !== 'karma') {
      life.skills[done.skill] = Math.min(100, (life.skills[done.skill] || 10) + 6);
    }
    life.karma = Math.max(-100, Math.min(100, life.karma + (clean ? 3 : 0) + done.bonusKarma));
    life.contracts.shifts += 1;
    if (clean) life.contracts.cleanShifts += 1;
    if (!life.contracts.depts.includes(done.jobId)) life.contracts.depts.push(done.jobId);

    const bonuses = claimEligibleContracts(life);
    let contractCash = 0, contractXp = 0;
    for (const c of bonuses) {
      contractCash += c.rewardCash;
      contractXp += c.rewardXp;
      pushLifeEvent(life, 'contract', `Daily Contract "${c.title}" +₹${c.rewardCash}`);
    }
    const perks = [clean ? 'Clean' : '', woreUniform ? 'Uniform' : '', streakBonus ? `${life.cleanStreak}× Streak` : ''].filter(Boolean).join(', ');
    pushLifeEvent(life, 'job', `${done.name} shift (+₹${totalPay}${perks ? ' · ' + perks : ''})`);
    if (newTier.level > oldTier) {
      pushLifeEvent(life, 'promo', `Promoted to ${newTier.title} in ${done.name}!`);
    }

    awardRp(totalPay + contractCash, totalXp + contractXp, `+₹${totalPay + contractCash} Shift Paid!`);
    audio.chime();
    if (player.mode === 'walk' && !riding) triggerEmote('cheer', 2200);
    selectTarget();
    say(`Shift complete! +₹${totalPay}${perks ? ' (' + perks + ')' : ''}${newTier.level > oldTier ? ' · Promoted to ' + newTier.title + '!' : ''}`);
    if (network.session) network.sendChat(`Completed a ${done.name} shift on campus (+₹${totalPay})!`).catch(() => {});
  }

  function completeCommunityService() {
    const svc = save.life.record.communityService;
    if (!svc || rpDirector.blocking) return;
    save.life.record.communityService = null;
    rpDirector.play('community-service', {
      label: `Sweeping & cleaning at ${svc.place}...`,
      onMidpoint: () => {
        save.life.record.probationUntil = 0;
        const relief = svc.fineRelief ? Math.min(save.life.record.unpaidFines, svc.fineRelief) : 0;
        if (relief > 0) save.life.record.unpaidFines -= relief;
        save.life.karma = Math.min(100, save.life.karma + 10);
        energy = Math.max(5, energy - 12);
        pushLifeEvent(save.life, 'service', `Completed Community Service at ${svc.place} (+10 Karma${relief ? `, -₹${relief} fines` : ''})`);
        awardRp(20, 35, relief ? `✓ Duty Complete (-₹${relief} Debt)` : '✓ Duty Complete +10 Karma');
        audio.chime();
        selectTarget();
        say(`Community Service complete at ${svc.place}!${relief ? ` ₹${relief} challan debt cleared & ` : ' '}Probation cleared.`);
      }
    });
  }

  function openSecurityDesk() {
    if (activeActivity || activeSecurityCase) return;
    releaseLook();
    resetInput();
    if (panel.open) panel.close();
    const summary = security.buildSurrenderSummary(save.life);
    activeActivity = 'desk';
    $('act-kicker').textContent = 'SECURITY CHECKPOST · FRONT DESK';
    $('act-title').textContent = 'IITJ Security Desk';
    $('act-prompt').textContent = summary.hasCharges
      ? `Active Wanted Charges (${'★'.repeat(summary.heat)}): ₹${summary.activeFine}. Voluntarily surrender for a 25% honest-citizen challan reduction (₹${summary.surrenderFine}), or settle pending fines (₹${summary.unpaidFines}).`
      : `Outstanding Campus Fines Tab: ₹${summary.unpaidFines}. Pay your challans or request Community Service fine relief.`;
    const choices = $('act-choices');
    choices.replaceChildren();
    const addDeskBtn = (label, cls, fn) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (cls) btn.className = cls;
      btn.textContent = label;
      btn.onclick = () => { closeActivity(); fn(); };
      choices.append(btn);
    };
    if (summary.hasCharges) {
      addDeskBtn(`Voluntary Surrender & Clear Heat (₹${summary.surrenderFine} · +1 Karma)`, 'primary', () => {
        applyFineOrDebt(summary.surrenderFine, 'Voluntary Surrender at Security Checkpost');
        save.life.karma = Math.min(100, save.life.karma + 1);
        security.clearHeat(true);
        security.bustedCooldownUntil = performance.now() + 12_000;
        audio.chime();
        persist();
        updateRpHud();
        say(`Surrendered cleanly at Security Desk (₹${summary.surrenderFine}). Heat cleared!`);
        if (player.mode === 'walk' && !riding) triggerEmote('namaste', 1800);
      });
    }
    if (summary.unpaidFines > 0) {
      addDeskBtn(`Pay Pending Fines (Wallet ₹${save.cash} · Due ₹${summary.unpaidFines})`, summary.hasCharges ? '' : 'primary', () => payOutstandingFines());
      if (!save.life.record.communityService && summary.unpaidFines >= 100) {
        addDeskBtn('Accept Community Service Shift (-₹100 Fine Relief + 10 Karma)', '', () => {
          const task = createCommunityServiceTask(campus);
          task.fineRelief = 100;
          save.life.record.communityService = task;
          pushLifeEvent(save.life, 'service', `Took voluntary service at ${task.place} (-₹100 debt relief)`);
          persist();
          selectTarget();
          say(`Assigned Community Service at ${task.place}. Complete it to wipe ₹100 fines!`);
        });
      }
    }
    $('activity-card').hidden = false;
  }

  function payOutstandingFines() {
    const due = save.life.record.unpaidFines;
    if (due <= 0) { say('No outstanding fines.'); return; }
    if (save.cash <= 0) { say('Earn ₹ on campus shifts before paying fines.'); return; }
    const paid = Math.min(save.cash, due);
    save.life.record.unpaidFines -= paid;
    awardRp(-paid, 5, `-₹${paid} Challan Paid`);
    pushLifeEvent(save.life, 'fine', `Paid ₹${paid} campus security fine`);
    pushIncident(save.life, 'paid', `Settled ₹${paid} pending fine`, 0);
    persist();
    renderLifePanel();
    say(save.life.record.unpaidFines === 0 ? `All fines settled (₹${paid})!` : `Paid ₹${paid} · Remaining fine ₹${save.life.record.unpaidFines}.`);
  }

  function applyFineOrDebt(amount, reason) {
    const paidNow = Math.min(save.cash, amount);
    const debt = amount - paidNow;
    if (paidNow > 0) save.cash -= paidNow;
    if (debt > 0) save.life.record.unpaidFines += debt;
    save.life.record.offenses += 1;
    pushIncident(save.life, 'fine', reason, amount);
    pushLifeEvent(save.life, 'fine', `${reason} (₹${amount}${debt ? `, ₹${debt} on tab` : ''})`);
    updateRpHud();
    persist();
    return { paidNow, debt };
  }

  function closeSecurityCard() {
    activeSecurityCase = null;
    $('security-card').hidden = true;
    $('security-card').classList.remove('busted');
    resetInput();
  }

  function applyBustedVerdict(title, fineAmt, reason) {
    rpDirector.clear();
    const life = save.life;
    if (fleet.current) {
      player.speed = 0;
      if (!fleet.exit(player)) {
        fleet.park(player);
        player.setMode('walk');
      }
      afterVehicleChange();
    }
    if (riding) stopRiding(false);
    if (carrying) dropCarried(false);
    if (activeShift) {
      const interrupted = activeShift;
      activeShift = null;
      restoreShiftGear(interrupted);
      pushLifeEvent(life, 'job', `Shift aborted (Detained): ${interrupted.name}`);
    }
    const { paidNow, debt } = applyFineOrDebt(fineAmt, reason);
    life.record.bustedCount += 1;
    life.karma = Math.max(-100, life.karma - 12);
    security.clearHeat(true);
    security.bustedCooldownUntil = performance.now() + 14_000;
    const dropPoint = fleet.spawnClear(security.checkpost, 'walk', 0);
    player.moveTo(dropPoint);
    view.walkYaw = player.yaw;
    forceCamera = true;
    selectTarget();
    audio.bump(8);

    activeSecurityCase = { stage: 'busted' };
    const card = $('security-card');
    card.classList.add('busted');
    $('sec-stage').textContent = 'BUSTED · SECURITY CUSTODY';
    $('sec-stars').textContent = 'BUSTED';
    $('sec-title').textContent = title;
    $('sec-officer').textContent = 'Processed at Security Checkpost · Main Gate';
    const listEl = $('sec-charges');
    listEl.replaceChildren();
    for (const [lbl, val] of [
      ['Penalty / Bail Charged', '₹' + fineAmt],
      ['Paid from Wallet', '₹' + paidNow],
      ...(debt > 0 ? [['Added to Campus Fines Tab', '₹' + debt]] : []),
      ['Vehicle Status', 'Impounded / Returned to Campus Stand']
    ]) {
      const li = document.createElement('li');
      li.innerHTML = '<span></span><b></b>';
      li.querySelector('span').textContent = lbl;
      li.querySelector('b').textContent = val;
      listEl.append(li);
    }
    $('sec-body').textContent = 'Campus Security escorted you to Security Checkpost. Stay on campus roads and respect restricted zones and peaceful conduct.';
    const actions = $('sec-actions');
    actions.replaceChildren();
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'primary';
    okBtn.innerHTML = '<span>Acknowledge &amp; Step Out</span><small>14s security grace cooldown active</small>';
    okBtn.onclick = () => {
      closeSecurityCard();
      say('Released from Security Checkpost. Drive safe!');
    };
    actions.append(okBtn);
    card.hidden = false;
    updateRpHud();
    persist();
  }

  function renderSecurityCard(data) {
    releaseLook();
    resetInput();
    activeSecurityCase = data;
    const card = $('security-card');
    card.classList.remove('busted');
    const stars = '★'.repeat(Math.max(1, security.heat));
    $('sec-stars').textContent = stars;

    const listEl = $('sec-charges');
    listEl.replaceChildren();
    for (const ch of data.charges) {
      const li = document.createElement('li');
      li.innerHTML = '<span></span><b></b>';
      li.querySelector('span').textContent = ch.label + (ch.count > 1 ? ` (×${ch.count})` : '');
      li.querySelector('b').textContent = '₹' + ch.fine;
      listEl.append(li);
    }

    const actions = $('sec-actions');
    actions.replaceChildren();
    const addBtn = (title, sub, cls, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (cls) btn.className = cls;
      btn.innerHTML = '<span></span><small></small>';
      btn.querySelector('span').textContent = title;
      btn.querySelector('small').textContent = sub;
      btn.onclick = onClick;
      actions.append(btn);
    };

    if (data.stage === 'invigilation') {
      $('sec-stage').textContent = 'ON-SPOT INVIGILATION';
      $('sec-title').textContent = 'Halt! IITJ Security Inspection';
      $('sec-officer').textContent = `${data.officer} (${data.badge}) · Post: ${data.post}`;
      $('sec-body').textContent = data.hasJobPass
        ? `ID check shows active ${data.jobName} duty pass. Cooperate with Security or contest at a Disciplinary Hearing.`
        : 'Security Officer stopped you for campus rule verification. Choose how to respond:';

      addBtn(
        `Cooperate & Pay On-Spot Challan (₹${data.onSpotFine})`,
        save.cash >= data.onSpotFine ? '20% compliance discount · Clears wanted heat' : 'Adds remainder to Campus Fines tab · Clears heat',
        'primary',
        () => {
          applyFineOrDebt(data.onSpotFine, `On-spot Challan by ${data.officer}`);
          security.clearHeat(true);
          security.bustedCooldownUntil = performance.now() + 12_000;
          closeSecurityCard();
          audio.chime();
          say(`Settled on-spot challan (₹${data.onSpotFine}). Follow campus rules!`);
        }
      );

      addBtn(
        'Present ID & Contest -> Disciplinary Hearing',
        'Appear before DoSA / Chief Security panel (possible dismissal, reduction, or community service)',
        '',
        () => {
          const hearing = security.buildHearingCase(data, save.life, rankTitle(save.xp));
          renderSecurityCard(hearing);
        }
      );

      if (data.canBolt) {
        addBtn(
          'Bolt & Run Away!',
          'Warning: +1 Wanted Star & Evading Inspection charge if caught!',
          'danger',
          () => {
            closeSecurityCard();
            security.addViolation('evade', 'Fled during on-spot security inspection', performance.now(), { force: true });
            security.alertGraceUntil = performance.now() + 3600;
            if (activeShift) activeShift.violationsDuringShift += 1;
            audio.whistle();
            updateRpHud();
            say('You bolted from Security! Break line of sight (>48 m) to lose them!');
          }
        );
      }
    } else if (data.stage === 'hearing') {
      $('sec-stage').textContent = 'DISCIPLINARY HEARING · DISCO';
      $('sec-title').textContent = 'IITJ Security & DoSA Hearing';
      $('sec-officer').textContent = `Panel: Chief Security Officer & DoSA Rep · Record: ${data.priorOffenses} prior · Karma ${data.karma}`;
      $('sec-body').textContent = data.severe
        ? 'Severe offense or maximum Wanted Heat logged on campus CCTV. Committee review in session:'
        : `Hearing in session for ${data.playerRankTitle}. Current defense credibility: ${data.defenseOddsPct}%.`;

      addBtn(
        `Formal Defense & Duty Appeal (${data.severe ? 'Low odds' : data.defenseOddsPct + '% clean dismissal chance'})`,
        'Argue mitigating context / campus duty pass',
        'primary',
        () => resolveAndShowHearingVerdict(data, 'defend')
      );

      addBtn(
        `Plead Guilty & Accept Community Service (₹${Math.round(data.baseFine * 0.25)})`,
        '75% fine reduction + complete a short campus service task to restore +10 Karma',
        '',
        () => resolveAndShowHearingVerdict(data, 'service')
      );

      addBtn(
        'Refuse Committee Authority & Walk Out',
        'High risk of immediate BUSTED detention & full bail penalty',
        'danger',
        () => resolveAndShowHearingVerdict(data, 'defy')
      );
    }
    card.hidden = false;
  }

  function resolveAndShowHearingVerdict(hearing, choiceId) {
    const verdict = security.resolveHearingChoice(hearing, choiceId);
    const life = save.life;
    life.karma = Math.max(-100, Math.min(100, life.karma + verdict.karmaDelta));

    if (verdict.outcome === 'busted') {
      applyBustedVerdict('BUSTED · Disciplinary Detention', verdict.fine, 'Contempt at Security Hearing');
      return;
    }

    if (verdict.outcome === 'service') {
      applyFineOrDebt(verdict.fine, 'Hearing Fee + Community Service');
      life.record.communityService = createCommunityServiceTask(campus);
      life.record.probationUntil = Date.now() + 10 * 60_000;
      selectTarget();
    } else if (verdict.outcome === 'dismissed') {
      life.record.warnings += 1;
      pushIncident(life, 'dismissed', 'Hearing verdict: Charges dismissed with caution', 0);
      pushLifeEvent(life, 'hearing', 'Charges dismissed at Security Hearing');
    } else {
      applyFineOrDebt(verdict.fine, `Hearing Verdict (${verdict.outcome})`);
    }

    security.clearHeat(true);
    security.bustedCooldownUntil = performance.now() + 14_000;
    persist();
    updateRpHud();

    activeSecurityCase = { stage: 'verdict' };
    const card = $('security-card');
    $('sec-stage').textContent = 'HEARING VERDICT';
    $('sec-stars').textContent = verdict.outcome.toUpperCase();
    $('sec-title').textContent = verdict.outcome === 'dismissed' ? 'Charges Dismissed'
      : verdict.outcome === 'service' ? 'Community Service Assigned'
      : verdict.outcome === 'reduced' ? 'Fine Reduced' : 'Full Penalty Ordered';
    $('sec-officer').textContent = 'IITJ Student Disciplinary Committee';
    $('sec-charges').replaceChildren();
    $('sec-body').textContent = verdict.summary + (verdict.outcome === 'service' ? ` Report to ${life.record.communityService.place}.` : '');
    const actions = $('sec-actions');
    actions.replaceChildren();
    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'primary';
    doneBtn.innerHTML = '<span>Return to Campus</span><small>14s security grace active</small>';
    doneBtn.onclick = () => {
      closeSecurityCard();
      say(verdict.outcome === 'service' ? `Waypoint set for Community Service at ${life.record.communityService.place}.` : 'Hearing concluded.');
    };
    actions.append(doneBtn);
    card.hidden = false;
  }

  function renderLifePanel() {
    const life = save.life;
    ensureDailyContracts(life);
    if (life.record.probationUntil && Date.now() > life.record.probationUntil) life.record.probationUntil = 0;
    const standing = karmaStanding(life.karma);
    const perks = skillBonusSummary(life);
    for (const tabBtn of document.querySelectorAll('[data-lifetab]')) {
      tabBtn.setAttribute('aria-pressed', String(tabBtn.dataset.lifetab === lifeTab));
    }
    const banner = $('life-shift-banner');
    if (activeShift) {
      const step = activeShift.stages[activeShift.index];
      banner.hidden = false;
      banner.innerHTML = '<div class="life-banner-info"><b></b><small></small></div><div class="life-banner-actions"><button type="button" class="action" id="life-route-btn">Show on Map</button><button type="button" class="secondary" id="life-dress-btn"></button><button type="button" class="secondary" id="life-veh-btn"></button><button type="button" class="secondary" id="life-quit-btn">Clock Out</button></div>';
      banner.querySelector('b').textContent = `On Shift: ${activeShift.name} (Step ${activeShift.index + 1}/${activeShift.stages.length})`;
      banner.querySelector('small').textContent = `${step?.label || ''} · Est. Payout ₹${activeShift.basePay + activeShift.bonusCash}${activeShift.uniformProfile ? ' (+₹25 Uniform)' : ''}`;
      const dressBtn = $('life-dress-btn');
      if (activeShift.dress) {
        dressBtn.textContent = activeShift.uniformProfile ? 'Wear Personal Clothes' : `Put On ${activeShift.dress.label}`;
        dressBtn.onclick = () => {
          const next = !activeShift.uniformProfile;
          applyShiftUniform(activeShift, next);
          renderLifePanel();
          say(next ? `Equipped ${activeShift.dress.label}` : 'Switched back to personal outfit');
        };
      } else {
        dressBtn.hidden = true;
      }
      const vehBtn = $('life-veh-btn');
      if (activeShift.vehicle) {
        const drivingDuty = fleet.current?.duty;
        vehBtn.textContent = drivingDuty ? `Park ${activeShift.vehicle.label}` : `Issue ${activeShift.vehicle.label}`;
        vehBtn.onclick = () => {
          panel.close();
          if (fleet.current?.duty) {
            fleet.returnDutyVehicle(player);
            afterVehicleChange();
            say(`Returned ${activeShift.vehicle.label}`);
          } else {
            issueShiftVehicle(activeShift);
            say(`Issued ${activeShift.vehicle.label}`);
          }
        };
      } else {
        vehBtn.hidden = true;
      }
      $('life-route-btn').onclick = () => { panel.close(); openPanel('map'); };
      $('life-quit-btn').onclick = () => abandonShift();
    } else if (delivery) {
      banner.hidden = false;
      banner.innerHTML = '<div class="life-banner-info"><b></b><small></small></div><div class="life-banner-actions"><button type="button" class="action" id="life-del-map">Show on Map</button><button type="button" class="secondary" id="life-del-quit">Cancel Gig</button></div>';
      banner.querySelector('b').textContent = `Active Delivery: ${delivery.item} -> ${delivery.dest.name}`;
      banner.querySelector('small').textContent = `Picked up from ${delivery.store} · Payout ₹${delivery.pay} (+45 RP)`;
      $('life-del-map').onclick = () => { panel.close(); openPanel('map'); };
      $('life-del-quit').onclick = () => {
        delivery = null;
        selectTarget();
        renderLifePanel();
        say('Delivery gig cancelled.');
      };
    } else if (life.record.communityService) {
      const svc = life.record.communityService;
      banner.hidden = false;
      banner.innerHTML = '<div class="life-banner-info"><b></b><small></small></div><div class="life-banner-actions"><button type="button" class="action" id="life-svc-btn">Set Waypoint</button></div>';
      banner.querySelector('b').textContent = `Community Service Active: ${svc.title}`;
      banner.querySelector('small').textContent = `Report to ${svc.place} and press E / tap button to complete${svc.fineRelief ? ` (Wipes ₹${svc.fineRelief} fines)` : ''}.`;
      $('life-svc-btn').onclick = () => { selectTarget(); panel.close(); };
    } else {
      banner.hidden = true;
    }

    const host = $('life-body');
    host.replaceChildren();

    if (lifeTab === 'jobs') {
      const contractsWrap = document.createElement('div');
      contractsWrap.className = 'contract-list';
      const hdr = document.createElement('div');
      hdr.className = 'feed-row';
      hdr.innerHTML = '<span></span><small></small>';
      hdr.querySelector('span').textContent = `Daily Campus Contracts (${life.contracts.dayKey}) · Resets Daily`;
      hdr.querySelector('small').textContent = `Clean Streak: ${life.cleanStreak || 0} (Best: ${life.bestStreak || 0})`;
      contractsWrap.append(hdr);
      for (const c of DAILY_CONTRACTS) {
        const prog = c.kind === 'depts' ? life.contracts.depts.length : life.contracts[c.kind] || 0;
        const done = life.contracts.claimed.includes(c.id);
        const row = document.createElement('div');
        row.className = 'contract-row';
        row.innerHTML = '<div><b></b><small></small></div><span class="contract-badge"></span>';
        row.querySelector('b').textContent = `${c.title} (${Math.min(prog, c.target)}/${c.target})`;
        row.querySelector('small').textContent = c.desc;
        row.querySelector('.contract-badge').textContent = done ? 'CLAIMED ✓' : `+₹${c.rewardCash}`;
        contractsWrap.append(row);
      }
      host.append(contractsWrap);

      const grid = document.createElement('div');
      grid.className = 'career-grid';
      for (const job of CAREERS) {
        const rec = life.careers[job.id];
        const tier = careerTier(rec.xp);
        const pay = Math.round(job.basePay * tier.payMult);
        const card = document.createElement('article');
        card.className = 'career-card';
        card.innerHTML = `
          <div class="career-head"><div><b></b><small></small></div><span class="career-pay"></span></div>
          <p></p>
          <div class="career-gear"><span></span><span></span></div>
          <ol class="career-steps"></ol>
          <div class="career-foot"><small></small><button type="button" class="action"></button></div>`;
        card.querySelector('.career-head b').textContent = job.name;
        card.querySelector('.career-head small').textContent = `${job.dept} · ${tier.title} (Shifts: ${rec.shifts})`;
        card.querySelector('.career-pay').textContent = `₹${pay}+`;
        card.querySelector('p').textContent = job.summary;
        const gearChips = card.querySelectorAll('.career-gear span');
        gearChips[0].textContent = `Dress: ${job.dress?.label || 'Casual'}`;
        gearChips[1].textContent = `Vehicle: ${job.vehicle?.label || job.modeHint}`;
        const ol = card.querySelector('.career-steps');
        for (const s of job.steps) {
          const li = document.createElement('li');
          li.textContent = s;
          ol.append(li);
        }
        const blockedCadet = job.requiresCleanRecord && (life.karma < 0 || life.record.unpaidFines > 0);
        card.querySelector('.career-foot small').textContent = `⚡-${job.energyCost} · ${job.modeHint}`;
        const btn = card.querySelector('.career-foot button');
        const isCurrent = activeShift?.jobId === job.id;
        btn.textContent = isCurrent ? 'On Shift' : blockedCadet ? 'Clean Record Req.' : 'Start Shift';
        btn.disabled = isCurrent || !!activeShift || blockedCadet || !!trial;
        btn.onclick = () => startCareerShift(job.id);
        grid.append(card);
      }
      host.append(grid);
    } else if (lifeTab === 'stats') {
      const grid = document.createElement('div');
      grid.className = 'life-grid';
      for (const [k, v] of [
        ['Rank', rankTitle(save.xp)],
        ['Standing', `${standing.label} (${life.karma >= 0 ? '+' : ''}${life.karma})`],
        ['Wallet / Earned', `₹${save.cash} · ₹${life.totalEarned}`],
        ['Shifts / Deliveries', `${life.totalShifts} · ${life.totalDeliveries || 0}`],
        ['Clean Shift Streak', `${life.cleanStreak || 0} (Best ${life.bestStreak || 0})`],
        ['Stamps Collected', `${save.stamps.size} / ${campus.destinations.length}`]
      ]) {
        const box = document.createElement('div');
        box.className = 'life-stat';
        box.innerHTML = '<small></small><strong></strong>';
        box.querySelector('small').textContent = k;
        box.querySelector('strong').textContent = v;
        grid.append(box);
      }
      host.append(grid);

      const skills = document.createElement('div');
      skills.className = 'skill-list';
      for (const [label, val, caption] of [
        ['Academic Mastery', life.skills.academics, `+₹${perks.academicsBonusCash} Study Quiz stipend`],
        ['Logistics & Transit', life.skills.logistics, `+${Math.round((perks.logisticsMult - 1) * 100)}% Delivery & Transit Pay`],
        ['Campus Engineering', life.skills.engineering, `+${Math.round((perks.engineeringMult - 1) * 100)}% CPWD / IT Shift Pay`],
        ['Wellness & Athletics', life.skills.wellness, `+${Math.round((perks.wellnessRegenMult - 1) * 100)}% Stamina recovery${life.skills.wellness >= 30 ? ' · 50% PHC discount' : ''}`]
      ]) {
        const row = document.createElement('div');
        row.className = 'skill-row';
        row.innerHTML = '<div class="skill-top"><span></span><span></span></div><div class="progress-line"><div></div></div><small></small>';
        row.querySelector('.skill-top span:first-child').textContent = label;
        row.querySelector('.skill-top span:last-child').textContent = `${val}/100`;
        row.querySelector('.progress-line > div').style.width = val + '%';
        row.querySelector('small').textContent = caption;
        row.querySelector('small').style.cssText = 'display:block;margin-top:4px;font-size:.71rem;color:#9dc4ce';
        skills.append(row);
      }
      host.append(skills);

      const feed = document.createElement('div');
      feed.className = 'life-feed';
      for (const item of life.feed.length ? life.feed : [{ text: 'No campus shifts or events logged yet. Clock into a job!', time: 'Now' }]) {
        const row = document.createElement('div');
        row.className = 'feed-row';
        row.innerHTML = '<span></span><small></small>';
        row.querySelector('span').textContent = item.text;
        row.querySelector('small').textContent = item.time;
        feed.append(row);
      }
      host.append(feed);
    } else if (lifeTab === 'record') {
      const grid = document.createElement('div');
      grid.className = 'life-grid';
      const probLeftMin = life.record.probationUntil > Date.now() ? Math.ceil((life.record.probationUntil - Date.now()) / 60_000) : 0;
      const statusText = security.heat > 0 ? `WANTED ${'★'.repeat(security.heat)}`
        : life.record.communityService ? 'COMMUNITY SERVICE'
        : probLeftMin > 0 ? `PROBATION (${probLeftMin}m)`
        : life.record.unpaidFines > 0 ? 'FINES DUE' : 'CLEAN RECORD';
      for (const [k, v] of [
        ['Security Status', statusText],
        ['Unpaid Fines', '₹' + life.record.unpaidFines],
        ['Citations / Offenses', String(life.record.offenses)],
        ['Warnings / Dismissed', String(life.record.warnings)],
        ['Times Busted', String(life.record.bustedCount)],
        ['Campus Karma', `${life.karma >= 0 ? '+' : ''}${life.karma} · ${standing.label}`]
      ]) {
        const box = document.createElement('div');
        box.className = 'life-stat';
        box.innerHTML = '<small></small><strong></strong>';
        box.querySelector('small').textContent = k;
        box.querySelector('strong').textContent = v;
        grid.append(box);
      }
      host.append(grid);

      if (security.heat > 0 || life.record.unpaidFines > 0) {
        const payRow = document.createElement('div');
        payRow.className = 'contract-row';
        payRow.innerHTML = '<div><b></b><small></small></div><div style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="secondary" id="rec-cp-btn">Checkpost</button><button type="button" class="action" id="rec-pay-btn">Pay Fines</button></div>';
        payRow.querySelector('b').textContent = life.record.unpaidFines > 0 ? 'Settle Outstanding Campus Challans' : 'Active Security Notice';
        payRow.querySelector('small').textContent = 'Visit Security Checkpost to voluntarily surrender (-25% challan) or request fine-relief service';
        payRow.querySelector('#rec-cp-btn').onclick = () => {
          waypoint = { id: 'checkpost', name: 'Security Checkpost', x: security.checkpost.x, z: security.checkpost.z, marker: security.checkpost, description: 'IITJ Security Desk' };
          panel.close();
          selectTarget();
          say('Waypoint set to Security Checkpost.');
        };
        const payBtn = payRow.querySelector('#rec-pay-btn');
        payBtn.hidden = life.record.unpaidFines <= 0;
        payBtn.onclick = payOutstandingFines;
        host.append(payRow);
      }

      const incList = document.createElement('div');
      incList.className = 'life-feed';
      for (const inc of life.record.incidents.length ? life.record.incidents : [{ text: 'Clean student security dossier — 0 infractions on record.', fine: 0, time: 'Clean' }]) {
        const row = document.createElement('div');
        row.className = 'feed-row';
        row.innerHTML = '<span></span><small></small>';
        row.querySelector('span').textContent = inc.text + (inc.fine ? ` (₹${inc.fine})` : '');
        row.querySelector('small').textContent = inc.time;
        incList.append(row);
      }
      host.append(incList);
    } else if (lifeTab === 'rules') {
      const listEl = document.createElement('div');
      listEl.className = 'life-feed';
      for (const r of RULES_CATALOG) {
        const row = document.createElement('div');
        row.className = 'feed-row';
        row.innerHTML = '<span></span><small></small>';
        row.querySelector('span').textContent = r.label;
        row.querySelector('small').textContent = `₹${r.fine} · ${'★'.repeat(r.heat)}`;
        listEl.append(row);
      }
      const note = document.createElement('p');
      note.textContent = 'Uniformed IITJ Security Guards patrol gates, Shamiyana, LHC, Library, Hostels, and Sports grounds (shown as blue/red dots on your map). Vehicles can drive freely anywhere including lawns and grounds; Security mainly intervenes on brawls near patrols or deep restricted-block entry (On-Spot Invigilation -> DoSA Hearing). You can visit Security Checkpost anytime to surrender (-25% fine) or request Community Service fine relief.';
      host.append(listEl, note);
    }
  }

  const QUIZ_BANK = [
    { q: 'Which architectural material defines IIT Jodhpur\'s sandstone facade?', a: ['Jodhpur Pink/Buff Sandstone', 'Italian Marble', 'Bamboo Slate', 'Basalt'], ok: 0 },
    { q: 'What famous student cafe plaza sits near the sports & residential hub?', a: ['Tapri II', 'Shamiyana Institute Café', 'O-Lane Piazza', 'Clockhouse'], ok: 1 },
    { q: 'Which IITJ hostel block is also named after the Ashok tree?', a: ['Hostel B2', 'Hostel G1', 'Hostel Y3', 'Hostel O4'], ok: 1 },
    { q: 'In 3D graphics & shaders, what does PBR stand for?', a: ['Pixel Buffer Rendering', 'Physically Based Rendering', 'Perspective Bound Ray', 'Path Blend Ratio'], ok: 1 },
    { q: 'Which sports venue on campus houses wooden badminton & squash courts?', a: ['LHC Auditorium', 'New Mess', 'Akash Complex', 'Basic Lab'], ok: 2 },
    { q: 'What national highway passes right along IIT Jodhpur\'s main gate?', a: ['NH 44', 'NH 62 (Nagaur Road)', 'NH 8', 'NH 27'], ok: 1 },
    { q: 'Which iconic radial tree court marks the heart of the academic spine at IITJ?', a: ['Brain Tree (Fountain Hub)', 'Banyan Quadrangle', 'Pine Circle', 'Chinar Square'], ok: 0 },
    { q: 'Where does the campus primary healthcare & first-aid unit operate?', a: ['LHC 2', 'PHC (Primary Health Centre)', 'New Mess', 'CPWD Wing'], ok: 1 },
    { q: 'Which iconic chai & snack junction sits between the hostels and sports plaza?', a: ['Bermuda Square', 'Shamiyana & New Tapri', 'Library Annex', 'CETSD Hall'], ok: 1 },
    { q: 'In computer networking, which protocol resolves private IPs across public NAT relays?', a: ['ICE / STUN', 'SMTP', 'ARP', 'SNMP'], ok: 0 },
    { q: 'Which programming paradigm isolates state updates cleanly using immutable reductions?', a: ['Functional state flow', 'Global goto tables', 'Shared polling locks', 'Manual DMA jumps'], ok: 0 },
    { q: 'On campus roads at IIT Jodhpur, where is the main centralized student dining complex?', a: ['New Mess', 'Ess 09 Sub Station', 'Workshop Building', 'Gate 2 Hut'], ok: 0 },
    { q: 'Which campus wing coordinates facilities maintenance & power/network infrastructure?', a: ['Akash Sports Hall', 'CPWD Office & Computer Centre', 'Visitor\'s Hostel', 'IITJ Nursery'], ok: 1 }
  ];

  function healAtPhc() {
    if (rpDirector.blocking) return;
    if (hp >= 100 && energy >= 100) { say('You\'re already at full health & energy!'); return; }
    const fee = save.life.skills.wellness >= 30 ? 15 : 30;
    if (save.cash < fee && hp < 100) {
      rpDirector.play('phc-checkup', {
        label: 'PHC doctor checking vitals (Free Student Care)...',
        onMidpoint: () => {
          hp = 100;
          energy = Math.max(energy, 85);
          spawnFloatFx('❤️ Treated Free (Student Care)', '#72e6c7');
          audio.chime();
          say('PHC Free Student Care restored 100 HP!');
          updateRpHud();
        }
      });
      return;
    }
    if (save.cash < fee) { say(`Need ₹${fee} for PHC checkup (earn via Library Quiz or Delivery).`); return; }
    rpDirector.play('phc-checkup', {
      label: 'PHC doctor checkup & tonic relief...',
      onMidpoint: () => {
        awardRp(-fee, 15, '❤️ Healed 100 HP');
        hp = 100;
        energy = 100;
        save.life.skills.wellness = Math.min(100, (save.life.skills.wellness || 10) + 1);
        audio.chime();
        say(`PHC Checkup complete (-₹${fee}) · Full HP & Energy!`);
      }
    });
  }

  function closeActivity() {
    activeActivity = null;
    $('activity-card').hidden = true;
    resetInput();
  }

  function startCampusActivity(kind) {
    releaseLook();
    resetInput();
    const card = $('activity-card'), choices = $('act-choices');
    choices.replaceChildren();
    activeActivity = kind;
    if (kind === 'quiz') {
      const pick = QUIZ_BANK[Math.floor(Math.random() * QUIZ_BANK.length)];
      const bonus = skillBonusSummary(save.life).academicsBonusCash;
      const prize = 120 + bonus;
      $('act-kicker').textContent = (campus.activeInterior?.name || 'CAMPUS') + ' · STUDY SESSION';
      $('act-title').textContent = `Campus & Tech Quiz (+₹${prize})`;
      $('act-prompt').textContent = pick.q;
      pick.a.forEach((opt, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = opt;
        btn.onclick = () => {
          closeActivity();
          energy = Math.max(5, energy - 15);
          if (i === pick.ok) {
            save.life.skills.academics = Math.min(100, (save.life.skills.academics || 10) + 3);
            save.life.totalEarned += prize;
            pushLifeEvent(save.life, 'study', `Aced Study Quiz (+₹${prize}, +3 Academics)`);
            awardRp(prize, 40, `+₹${prize} Study Stipend!`);
            audio.chime();
            say(`Correct! Earned ₹${prize} stipend, +40 RP & +3 Academics.`);
          } else {
            save.life.skills.academics = Math.min(100, (save.life.skills.academics || 10) + 1);
            save.life.totalEarned += 25;
            awardRp(25, 10, '+₹25 Effort RP');
            say('Nice try! +₹25, +10 RP & +1 Academics.');
          }
          rpDirector.play('study-quiz', { blocking: false, onFoot: false, keepEmote: 'none', duration: 2.0 });
        };
        choices.append(btn);
      });
    } else if (kind === 'badminton') {
      let score = 0, round = 0;
      const total = 4;
      const shots = ['Smash Left 🏸', 'Drop Net 🏸', 'Clear Backhand 🏸'];
      const nextRally = () => {
        if (round >= total) {
          closeActivity();
          energy = 100; hp = Math.min(100, hp + 25);
          const cashWon = 70 + score * 15;
          save.life.skills.wellness = Math.min(100, (save.life.skills.wellness || 10) + 4);
          save.life.totalEarned += cashWon;
          pushLifeEvent(save.life, 'sport', `Akash Badminton Drill (${score}/${total} · +₹${cashWon})`);
          awardRp(cashWon, 30 + score * 8, '+₹' + cashWon + ' Akash Winner!');
          audio.chime();
          rpDirector.play('badminton-drill', { blocking: false, onFoot: false, keepEmote: 'none', duration: 2.1 });
          say(`Badminton Drill complete! Earned ₹${cashWon}, +4 Wellness & Energy refilled.`);
          return;
        }
        const targetShot = shots[Math.floor(Math.random() * shots.length)];
        $('act-kicker').textContent = 'AKASH SPORTS COMPLEX · RALLY ' + (round + 1) + '/' + total;
        $('act-title').textContent = 'Return the Shuttle!';
        $('act-prompt').textContent = 'Coach calls: ' + targetShot + ' — hit the matching return!';
        choices.replaceChildren();
        for (const s of shots) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = s;
          btn.onclick = () => {
            if (s === targetShot) { score++; audio.chime(); } else audio.bump(4);
            round++;
            nextRally();
          };
          choices.append(btn);
        }
      };
      nextRally();
    }
    card.hidden = false;
  }

  function startDeliveryGig(store) {
    if (trial) { say('End the time trial before starting a delivery.'); return; }
    if (activeShift || delivery) { say('Finish your current task before taking another gig.'); return; }
    const candidates = campus.destinations.filter(d =>
      d.name !== store.name && Math.hypot(d.x - player.x, d.z - player.z) >= 160
    );
    const pool = candidates.length ? candidates : campus.destinations.filter(d => d.name !== store.name);
    const dest = pool[Math.floor(Math.random() * pool.length)] || campus.destinations[0];
    const items = store.items?.length ? store.items : [{ name: 'Chai & Samosa Pack' }];
    const item = items[Math.floor(Math.random() * items.length)].name;
    const dist = Math.hypot((dest.marker?.x ?? dest.x) - player.x, (dest.marker?.z ?? dest.z) - player.z);
    const base = Math.max(125, Math.min(240, Math.round(115 + dist * 0.14)));
    const pay = Math.round(base * skillBonusSummary(save.life).logisticsMult);
    delivery = { store: store.name, item, dest, pay };
    if (panel.open) panel.close();
    selectTarget();
    audio.chime();
    say(`Picked up ${item} at ${store.name}! Deliver to ${dest.name} for ₹${pay}.`);
    if (player.mode === 'walk') {
      rpDirector.play('kitchen-prep', {
        blocking: false, onFoot: false, duration: 1.6, keepEmote: 'parcel',
        label: `Packing ${item} at ${store.name}...`
      });
    }
  }

  function placeRefreshmentOrder(store, item, canServeHere = true) {
    if (!canServeHere) {
      const pt = store.frontApronPoint || store.counterPoint || store.doorOut || [store.center?.[0] || store.x, store.center?.[1] || store.z];
      const storePlace = byId.get(store.id) || { id: store.id, name: store.name, x: pt[0], z: pt[1], marker: { x: pt[0], z: pt[1] } };
      rideTarget = null;
      waypoint = storePlace;
      panel.close();
      selectTarget();
      say('Waypoint set to ' + store.name);
      return;
    }
    if (player.mode !== 'walk') {
      say('Park and step off your ride to order.');
      return;
    }
    if (save.cash < item.price) {
      panel.close();
      say('Not enough ₹ (' + item.price + ' needed). Earn cash via Library Quiz, Delivery Gig, or Akash Drill!');
      return;
    }
    recentOrder = { store: store.name, item: item.name, price: item.price };
    panel.close();
    audio.chime();
    const now = performance.now();
    hp = Math.min(100, hp + (item.prop === 'snack' ? 35 : 22));
    energy = Math.min(100, energy + (item.prop === 'snack' ? 45 : 35));
    if (item.prop === 'snack') wellFedUntil = Math.max(wellFedUntil, now + 65_000);
    else energyBuffUntil = Math.max(energyBuffUntil, now + 55_000);
    awardRp(-item.price, 12, item.prop === 'snack' ? '❤️ +HP & Well-Fed Buff' : '⚡ +Energized Stamina');
    const itemEmote = item.prop || 'tea';
    rpDirector.play('cafe-order', {
      blocking: false, onFoot: false, itemGesture: itemEmote, keepEmote: itemEmote,
      label: `Serving ${item.name} at ${store.name}...`,
      onMidpoint: () => { if (player.mode === 'walk') triggerEmote(itemEmote, 32000); }
    });
    const bubbleText = (item.prop === 'tea' ? 'Sipping ' : item.prop === 'coffee' ? 'Enjoying ' : 'Grabbed ') + item.name + '!';
    showSelfBubble(bubbleText);
    say(`Ordered ${item.name} at ${store.name} · -₹${item.price} (${item.prop === 'snack' ? '65s HP Recovery Boost' : '55s Stamina Boost'})`);
    if (network.session) {
      network.sendChat('Ordered ' + item.name + ' from ' + store.name + '!').catch(() => {});
    }
  }

  function openStorePanel(preferredStore = null) {
    if (preferredStore?.items) activeStoreId = preferredStore.id;
    else {
      const nearOpen = campus.interiors?.nearbyOpenVenue(player.x, player.z);
      const nearShamiyana = campus.shamiyana?.nearestStore(player.x, player.z, 4.2, player.elevation);
      if (nearOpen) activeStoreId = nearOpen.venue.id;
      else if (nearShamiyana) activeStoreId = nearShamiyana.store.id;
    }
    if (panel.open && activePanel === 'store' && !preferredStore) { panel.close(); return; }
    openPanel('store');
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
    if (peerRace && Math.hypot(player.x - peerRace.dest.marker.x, player.z - peerRace.dest.marker.z) <= 14) {
      const finishedDest = peerRace.dest;
      peerRace = null;
      waypoint = null;
      selectTarget();
      audio.chime();
      say('You reached ' + finishedDest.name + ' first!');
      if (player.mode === 'walk') triggerEmote('cheer', 2600);
      network.sendInteraction('all', 'race-finish', finishedDest.id).catch(() => {});
    }
    if (delivery && !rpDirector.blocking) {
      const dm = delivery.dest.marker || delivery.dest;
      if (Math.hypot(player.x - dm.x, player.z - dm.z) <= 13 || Math.hypot(player.x - delivery.dest.x, player.z - delivery.dest.z) <= 16) {
        const done = delivery;
        delivery = null;
        selectTarget();
        say(`Customer coming out at ${done.dest.name}...`);
        rpDirector.play('delivery-handoff', {
          label: `Handing over ${done.item} at ${done.dest.name}...`,
          onMidpoint: () => {
            save.life.totalEarned += done.pay;
            save.life.totalDeliveries = (save.life.totalDeliveries || 0) + 1;
            save.life.skills.logistics = Math.min(100, (save.life.skills.logistics || 10) + 3);
            pushLifeEvent(save.life, 'delivery', `Delivered ${done.item} to ${done.dest.name} (+₹${done.pay})`);
            awardRp(done.pay, 45, '+₹' + done.pay + ' Delivered!');
            audio.chime();
            say('Delivered ' + done.item + ' to ' + done.dest.name + '! +₹' + done.pay + ', +45 RP & +3 Logistics');
            persist();
          }
        });
        collected = true;
      }
    }
    if (!trial) {
      const reach = waypoint?.trackId ? Math.min(9, Math.hypot(player.x - waypoint.x, player.z - waypoint.z)) : Infinity;
      if (!rideTarget && waypoint && target && (Math.hypot(player.x - target.marker.x, player.z - target.marker.z) < 9 || reach < 7)) {
        say(waypoint.trackId ? 'Caught up with ' + waypoint.name : 'Arrived · ' + target.name);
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
    if (campus.activeInterior) exitBuildingPortal();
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
    if (campus.activeInterior) { exitBuildingPortal(); return; }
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

  // A vehicle that is being driven but hasn't got anywhere for a second and a half is probably wedged:
  // offer a one-tap way back to the road. The button goes again as soon as the vehicle moves.
  let stuckAt = null;
  function watchStuck(time, pushing) {
    const button = $('t-recover');
    if (riding || campus.activeInterior || player.mode === 'walk') {
      stuckAt = null;
      button.hidden = true;
      return;
    }
    if (!stuckAt || Math.hypot(player.x - stuckAt.x, player.z - stuckAt.z) > 1.5) {
      stuckAt = { x: player.x, z: player.z, since: time };
      button.hidden = true;
    } else if (!pushing) stuckAt.since = time;
    else if (time - stuckAt.since > 1500) button.hidden = false;
  }

  function camera() {
    const types = ['chase', 'first', 'scenic'];
    view.type = types[(types.indexOf(view.type) + 1) % types.length];
    resetLook(true);
    player.hideAvatar(view.type === 'first');
    forceCamera = true;
    say({ chase: 'Chase camera', first: 'First-person camera', scenic: 'Scenic camera' }[view.type]);
  }

  const dayPhaseNow = () => (((Date.now() / 1000 + dayOffsetSec) % DAY_CYCLE_SECONDS) + DAY_CYCLE_SECONDS) % DAY_CYCLE_SECONDS / DAY_CYCLE_SECONDS;
  function formatClock(phase) {
    const mins = Math.floor((((phase * 24 + 6) % 24) * 60 + 1440) % 1440);
    const h24 = Math.floor(mins / 60), m = mins % 60;
    const h12 = h24 % 12 || 12;
    return h12 + ':' + String(m).padStart(2, '0') + (h24 >= 12 ? ' PM' : ' AM');
  }
  const dayStops = [.14, .32, .52, .61, .76];
  function changeLight() {
    const cur = dayPhaseNow();
    const next = dayStops.find(s => s > cur + .04) ?? dayStops[0];
    const base = (((Date.now() / 1000) % DAY_CYCLE_SECONDS) + DAY_CYCLE_SECONDS) % DAY_CYCLE_SECONDS / DAY_CYCLE_SECONDS;
    dayOffsetSec = (next - base) * DAY_CYCLE_SECONDS;
    const label = world.setDayPhase(dayPhaseNow());
    say(label + ' · ' + formatClock(dayPhaseNow()) + ' (28m cycle)');
  }

  function openPanel(kind) {
    closeTouchPopovers();
    rpDirector.skip();
    if (panel.open && kind === activePanel) { panel.close(); return; }
    releaseLook();
    resetInput();
    const names = { map: 'Campus map', life: 'Campus life & careers', passport: 'Campus passport', circuit: 'Time trials', online: 'Multiplayer rooms', store: 'Shamiyana Institute Café', help: 'Game controls' };
    for (const id of Object.keys(names)) $(id + '-panel').hidden = id !== kind;
    activePanel = kind;
    $('panel-title').textContent = names[kind];
    if (kind === 'life') renderLifePanel();
    if (kind === 'passport') fillPassport();
    if (kind === 'circuit') fillCourses();
    if (kind === 'store') renderStorePanel();
    if (kind === 'online') {
      updateRoom();
      checkRoomHost();
    }
    panel.classList.toggle('wide', kind === 'map' || kind === 'life');
    if (kind === 'map') {
      mapSelection = waypoint ? selectionForPlace(waypoint) : null;
      $('destination').value = mapSelection?.place ? String(mapSelection.place.id) : '';
    }
    if (kind === 'online') renderMembers(true);
    if (!panel.open) panel.showModal();
    if (kind === 'map') {
      map.resetView(player.x, player.z);
      renderMapPlayers(true);
      updateMapCard();
      redrawMaps();
    }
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
        .then(status => {
          lanSecurePort = status?.securePort || 0;
          return status?.transport === 'lan-host';
        })
        .catch(() => false);
    }
    const local = await lanAvailability;
    const canOnline = local || typeof WebSocket !== 'undefined' || typeof BroadcastChannel !== 'undefined';
    $('lan-setup').hidden = !canOnline;
    $('lan-guide').hidden = !local;
    $('join-room').hidden = !canOnline;
    if ($('auto-open-server')) $('auto-open-server').checked = !!save.autoOpenServer;
    if ($('passive-mode')) $('passive-mode').checked = !!save.passive;
    return local;
  }

  async function resolveTransport() {
    return (await checkRoomHost()) ? 'lan' : (typeof WebSocket !== 'undefined' ? 'cloud' : 'local');
  }

  async function joinRoomByCode(code, silent = false, fromInvite = false) {
    const clean = (code || 'CAMPUS').trim().toUpperCase();
    $('room-code').value = clean;
    const name = $('player-name').value.trim() || identity.name || 'Explorer';
    identity.name = name;
    try {
      localStorage.setItem('iitj-campus-drive-name', name);
      localStorage.setItem(profileKey, JSON.stringify({ name, profile: identity.profile }));
    } catch {}
    pendingInviteSpawn = fromInvite ? 'warp' : (player.travel < 2 ? 'unstack' : null);
    const transport = await resolveTransport();
    await network.join(clean, name, player.profile, transport);
    if (network.session) {
      if (!silent) say('Connected to server ' + clean);
    } else {
      pendingInviteSpawn = null;
      if (!silent) say('Could not connect to server ' + clean + '. Check Wi-Fi or firewall.');
    }
  }

  function updateRoom(error) {
    const { session, status, peers } = network;
    const online = status === 'online';
    const count = peers.size + (online ? 1 : 0);
    $('online').setAttribute('aria-pressed', String(online));
    $('online-count').hidden = !online;
    $('online-count').textContent = count;
    $('toggle-chat').hidden = !session;
    $('toggle-voice').hidden = !session;
    $('voice-mode-btn').hidden = !session;
    if (!session) {
      chatVisible = false;
      roomWelcomed = false;
      if (status !== 'joining') pendingInviteSpawn = null;
      $('chat-dock').hidden = true;
      $('toggle-chat').setAttribute('aria-pressed', 'false');
      toggleVoiceDock(false);
      voice.stopMic();
      voice.closeAllPeers();
      renderVoiceSpeakers();
      knownPeers.clear();
      fleet.releaseAllRemoteDrivers();
      if (riding) stopRiding(false);
      if (carrying) dropCarried(false);
    } else if (!roomWelcomed) {
      roomWelcomed = true;
      $('chat-log').replaceChildren();
      addChatLine('', 'Joined ' + session.room + (isTouch() ? '. Tap the chat icon to talk, or walk up to players to interact!' : '. Press Y to chat or F near players to interact!'), true);
    }
    $('active-room').hidden = !session;
    $('join-submit').disabled = status === 'joining';
    $('join-submit').textContent = status === 'joining' ? 'Joining…' : session ? 'Switch rooms' : 'Join room';
    const modeTag = network.transport === 'cloud' ? ' · online via ' + network.links + (network.links === 1 ? ' relay' : ' relays')
      : network.transport === 'lan' ? ' · LAN' : ' · browser tabs';
    $('room-status').textContent = error || (status === 'joining' ? 'Joining room…'
      : status === 'reconnecting' ? 'Reconnecting to the room…' : online
        ? session.room + ' · ' + count + (count === 1 ? ' explorer' : ' explorers') + modeTag : '');
    if (error && !panel.open) say(error);
    if (!session) {
      if (tag) endTag('You left the room, so the game of tag ended.');
      return;
    }
    renderMembers(true);
    voice.syncPeers(network.peers);
    updateVoiceUi();
    syncTagBadges();
    const joinedNames = [];
    let addedPeer = false;
    for (const [pid, state] of network.peers) {
      if (!knownPeers.has(pid)) {
        knownPeers.add(pid);
        addedPeer = true;
        if (state.peer?.name) joinedNames.push(state.peer.name);
      }
    }
    if (joinedNames.length && !creatorOpen) {
      say(joinedNames[0] + (joinedNames.length > 1 ? ` +${joinedNames.length - 1}` : '') + ' joined the room!');
    }
    for (const pid of [...knownPeers]) {
      if (!network.peers.has(pid)) {
        knownPeers.delete(pid);
        fleet.releaseDriver(pid);
      }
    }
    if (addedPeer && syncedVehicles.size) {
      syncFleetToRoom();
      setTimeout(() => syncFleetToRoom(), 800);
    }
    if (panel.open && activePanel === 'map') renderMapPlayers(true);
    $('room-link').value = network.invite;
    const activeCode = (session?.room || $('room-code').value || '').trim().toUpperCase();
    for (const btn of document.querySelectorAll('[data-server]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.server === activeCode && online));
    }
    updatePeerPrompt();
  }

  function addChatLine(sender, text, system = false, color = '') {
    const log = $('chat-log');
    const row = document.createElement('div');
    row.className = 'chat-line' + (system ? ' sys' : '');
    if (system) {
      row.textContent = text;
    } else {
      const name = document.createElement('b');
      name.textContent = sender + ': ';
      if (color) name.style.color = color;
      row.append(name, document.createTextNode(text));
    }
    log.append(row);
    while (log.children.length > 24) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
    peekChat();
  }

  function showSelfBubble(text) {
    if (selfBubble) {
      selfBubble.material.map.dispose();
      selfBubble.material.dispose();
      selfBubble.removeFromParent();
    }
    selfBubble = createBubbleSprite(text);
    selfBubbleUntil = performance.now() + 5200;
    player.root.add(selfBubble);
  }

  function handleChat(msg) {
    const mine = msg.senderId === network.session?.id;
    addChatLine(msg.senderName, msg.text, false, mine ? '#ffcb55' : cssColor(peerColor(msg.senderId)));
    if (msg.senderId === network.session?.id) showSelfBubble(msg.text);
  }

  // New messages fade in briefly over the game, then get out of the way; Y opens the full chat.
  function peekChat() {
    if (chatVisible || !network.session) return;
    const dock = $('chat-dock');
    dock.hidden = false;
    dock.classList.add('peek');
    clearTimeout(chatPeekTimer);
    chatPeekTimer = setTimeout(() => { if (!chatVisible) dock.hidden = true; }, 6500);
  }

  function triggerEmote(emote, autoClearMs = 0) {
    if (player.mode !== 'walk') {
      say('Step out on foot to use emotes.');
      return;
    }
    const next = player.emote === emote && !autoClearMs ? 'none' : emote;
    player.setEmote(next);
    clearTimeout(emoteResetTimer);
    if (autoClearMs && next !== 'none') {
      emoteResetTimer = setTimeout(() => {
        if (player.emote === next) player.setEmote('none');
        syncEmoteButtons();
      }, autoClearMs);
    }
    syncEmoteButtons();
  }

  function syncEmoteButtons() {
    for (const button of document.querySelectorAll('#emote-bar [data-emote]')) {
      button.setAttribute('aria-pressed', String(button.dataset.emote === player.emote));
    }
  }

  function toggleEmoteBar(force) {
    const next = force ?? $('emote-bar').hidden;
    if (next) closeTouchPopovers('emote');
    $('emote-bar').hidden = !next;
    $('toggle-emote').setAttribute('aria-pressed', String(next));
    scheduleTouchLayout();
  }

  function toggleChat(force) {
    if (!network.session) return;
    chatVisible = force ?? !chatVisible;
    if (chatVisible) closeTouchPopovers('chat');
    clearTimeout(chatPeekTimer);
    $('chat-dock').classList.toggle('peek', !chatVisible);
    $('chat-dock').hidden = !chatVisible;
    $('toggle-chat').setAttribute('aria-pressed', String(chatVisible));
    scheduleTouchLayout();
  }

  const rideSeats = new Set(['cycle', 'scooter', 'car']);

  function hopOnPeer(peer) {
    if (!peer?.pose || !rideSeats.has(peer.pose.mode)) return;
    if (fleet.current) {
      if (!fleet.exit(player)) return;
      afterVehicleChange();
    }
    const mode = peer.pose.mode;
    const seat = mode === 'scooter' ? 'pillion' : mode;
    riding = { hostId: peer.id, hostName: peer.name, mode, seat };
    player.setMode('walk');
    player.gesture = seat === 'pillion' ? 'pillion' : seat === 'cycle' ? 'cycle-pillion' : 'car-seat';
    view.ridingMode = mode;
    network.sendInteraction(peer.id, 'ride-request').catch(() => {});
    say('Riding with ' + peer.name + (isTouch() ? '. Tap Hop off to get down.' : '. Press F or Enter to hop off.'));
    updatePeerPrompt();
  }

  function stopRiding(notify = true) {
    if (!riding) return;
    const prev = riding;
    const isCarry = prev.seat === 'shoulder' || prev.seat === 'piggyback';
    riding = null;
    view.ridingMode = null;
    player.gesture = null;
    player.roll = 0;
    const clearPt = fleet.spawnClear(player, 'walk', player.yaw);
    clearPt.elevation = isCarry ? (livePeer(prev.hostId)?.pose?.elevation || 0) : 0;
    player.moveTo(clearPt);
    if (notify) network.sendInteraction(prev.hostId, isCarry ? 'carry-drop' : 'ride-leave').catch(() => {});
    updatePeerPrompt();
  }

  function dropCarried(notify = true) {
    if (!carrying) return;
    const prev = carrying;
    carrying = null;
    if (!riding && (player.gesture === 'carry-host' || player.gesture === 'carry-back')) player.gesture = null;
    if (notify) network.sendInteraction(prev.guestId, 'carry-drop').catch(() => {});
    updatePeerPrompt();
  }

  function startPeerRace(dest, opponentName) {
    if (!dest) return;
    rideTarget = null;
    waypoint = dest;
    peerRace = { dest, opponentName };
    selectTarget();
    audio.chime();
    say('Race to ' + dest.name + ' against ' + opponentName + ' · Go!');
    addChatLine('', 'Race started to ' + dest.name + '!', true);
  }

  // Paired moves: how close partners stand, and whether the other player mirrors the move.
  const pairedMoves = {
    highfive: { verb: 'high-fived', ideal: .82, mirror: true, ms: 2400 },
    fistbump: { verb: 'fist-bumped', ideal: .76, mirror: true, ms: 2200 },
    hug: { verb: 'hugged', ideal: .38, mirror: true, ms: 2600 },
    kiss: { verb: 'kissed', ideal: .44, mirror: true, ms: 2200 },
    propose: { verb: 'proposed to', ideal: .88, mirror: false, ms: 4800 },
    namaste: { verb: 'greeted', ideal: 1.25, mirror: true, ms: 2600 },
    wave: { verb: 'waved at', ideal: 0, mirror: false, ms: 2500 },
    dance: { verb: 'invited to dance with', ideal: 0, mirror: false, ms: 5000 },
    chai: { verb: 'shared chai with', ideal: 1.1, mirror: true, ms: 9000 },
    selfie: { verb: 'took a selfie with', ideal: 0, mirror: true, ms: 3900 }
  };

  function handleInteraction(evt) {
    const me = network.session?.id;
    const isMine = evt.fromId === me;
    const forMe = evt.targetId === me || evt.targetId === 'all';
    const fromPose = !isMine ? livePeer(evt.fromId)?.pose : null;
    const near = fromPose && Math.hypot(fromPose.x - player.x, fromPose.z - player.z) < 6.5;
    const move = pairedMoves[evt.kind];
    if (move) {
      const note = (isMine ? 'You' : evt.fromName) + ' ' + move.verb + ' ' + (evt.targetId === me ? 'you' : evt.targetName || 'everyone');
      addChatLine('', note, true);
      if (!isMine && forMe) {
        say(note);
        const canMirror = player.mode === 'walk' && !riding && near;
        if (move.mirror && canMirror) {
          if (evt.kind === 'selfie') {
            // Stand beside the photographer, facing the same way.
            const yaw = Number(evt.label);
            const faceYaw = Number.isFinite(yaw) ? yaw : fromPose.yaw;
            const rightX = Math.cos(faceYaw), rightZ = Math.sin(faceYaw);
            const side = (player.x - fromPose.x) * rightX + (player.z - fromPose.z) * rightZ >= 0 ? 1 : -1;
            approach(fromPose.x + rightX * .8 * side, fromPose.z + rightZ * .8 * side,
              fromPose.x + Math.sin(faceYaw) * 6, fromPose.z - Math.cos(faceYaw) * 6);
            startSelfie(faceYaw);
          } else {
            player.walkDirection = player.yaw = heading(fromPose.x - player.x, fromPose.z - player.z);
            triggerEmote(evt.kind === 'chai' ? 'tea' : evt.kind, move.ms);
          }
        }
        if (evt.kind === 'dance') {
          pendingInvite = { kind: 'dance', fromId: evt.fromId, fromName: evt.fromName, expires: performance.now() + 10_000 };
        }
        if (evt.kind === 'hug' || evt.kind === 'kiss') {
          spawnFloatFx(evt.kind === 'kiss' ? '❤️ 💋' : '❤️', '#ff94b8');
          if (isMine || evt.targetId === me) awardRp(0, 10, '');
        }
        if (evt.kind === 'propose') {
          spawnFloatFx('💐 💍', '#ffcb55');
          if (evt.targetId === me) {
            pendingInvite = { kind: 'propose', fromId: evt.fromId, fromName: evt.fromName, expires: performance.now() + 25_000 };
            audio.chime();
            say('💍 ' + evt.fromName + ' proposed to you! Accept, Reject, or Slap?');
          }
          if (isMine || evt.targetId === me) awardRp(0, 20, '');
        }
      }
    } else if (evt.kind === 'propose-accept' && evt.targetId === me) {
      spawnFloatFx('💍 ❤️ Accepted!', '#ff8fb8');
      awardRp(0, 35, '❤️ +35 RP');
      audio.chime();
      if (player.mode === 'walk' && !riding && !carrying) triggerEmote('hug', 2600);
      say('❤️ ' + evt.fromName + ' accepted your proposal!');
      addChatLine('', evt.fromName + ' accepted your proposal! 💍❤️', true);
    } else if (evt.kind === 'propose-reject' && evt.targetId === me) {
      if (player.emote === 'propose') player.setEmote('none');
      spawnFloatFx('💔 Rejected', '#b8c4cc');
      audio.bump(2.5);
      say('💔 ' + evt.fromName + ' turned down your proposal.');
      addChatLine('', evt.fromName + ' turned down your proposal. 💔', true);
    } else if (evt.kind === 'slap' && evt.targetId === me) {
      if (player.emote === 'propose') player.setEmote('none');
      const attacker = livePeer(evt.fromId);
      if (!save.passive && koUntil <= performance.now()) {
        hp = Math.max(1, hp - 10);
        lastHitAt = performance.now();
        if (attacker && player.mode === 'walk') {
          const dx = player.x - attacker.pose.x, dz = player.z - attacker.pose.z;
          const dist = Math.hypot(dx, dz) || 1;
          const nx = player.x + dx / dist * .42, nz = player.z + dz / dist * .42;
          if (!campus.blocked(nx, nz, .35, player.elevation) && !player.obstacleAt?.(nx, nz, .35)) {
            player.x = nx; player.z = nz;
          }
        }
        triggerEmote('hit', 520);
        audio.bump(7.0);
        spawnFloatFx('👋 SLAPPED! -10 ❤️', '#ff7b7b');
      } else {
        audio.bump(5.0);
        spawnFloatFx('👋 SLAP!', '#ff9282');
      }
      say('👋 ' + evt.fromName + ' slapped you!');
      addChatLine('', '👋 ' + evt.fromName + ' slapped ' + (evt.targetName || 'you') + '!', true);
    } else if (evt.kind === 'gift' && evt.targetId === me) {
      const amt = Math.max(10, Math.min(200, Number(evt.label) || 50));
      awardRp(amt, 15, '+₹' + amt + ' Gift 🎁');
      audio.chime();
      say(evt.fromName + ' gifted you ₹' + amt + '!');
      addChatLine('', evt.fromName + ' gifted you ₹' + amt + '!', true);
    } else if (evt.kind === 'carry-request' && evt.targetId === me) {
      const seat = evt.label === 'piggyback' ? 'piggyback' : 'shoulder';
      if (riding || carrying || player.mode !== 'walk') {
        network.sendInteraction(evt.fromId, 'carry-decline').catch(() => {});
      } else {
        pendingInvite = { kind: 'carry', seat, fromId: evt.fromId, fromName: evt.fromName, expires: performance.now() + 18_000 };
        say(evt.fromName + ' wants to give you a ' + (seat === 'piggyback' ? 'piggyback' : 'shoulder') + ' ride!' + (isTouch() ? ' Tap Hop on.' : ' Press F to hop on.'));
        addChatLine('', evt.fromName + ' offered a ' + (seat === 'piggyback' ? 'piggyback' : 'carry') + '.', true);
      }
    } else if (evt.kind === 'carry-accept' && evt.targetId === me) {
      const seat = evt.label === 'piggyback' ? 'piggyback' : 'shoulder';
      carrying = { guestId: evt.fromId, guestName: evt.fromName, seat };
      awardRp(0, 10, '🤝 Carrying!');
      audio.chime();
      say('Carrying ' + evt.fromName + (isTouch() ? ' · Tap Set down.' : ' · Press F to set down.'));
      addChatLine('', 'Now carrying ' + evt.fromName + '.', true);
    } else if (evt.kind === 'carry-decline' && evt.targetId === me) {
      say(evt.fromName + ' declined the carry invite.');
    } else if (evt.kind === 'carry-drop') {
      if (riding && riding.hostId === evt.fromId && evt.targetId === me) {
        stopRiding(false);
        say(evt.fromName + ' set you down.');
      } else if (carrying && carrying.guestId === evt.fromId) {
        dropCarried(false);
        say(evt.fromName + ' hopped off.');
      }
    } else if ((evt.kind === 'punch' || evt.kind === 'kick') && evt.targetId === me) {
      const attacker = livePeer(evt.fromId);
      if (save.passive) {
        say(evt.fromName + ' threw a ' + evt.kind + ' (blocked by Passive Mode).');
      } else if (koUntil <= performance.now() && (!attacker || Math.hypot(attacker.pose.x - player.x, attacker.pose.z - player.z) < 4.5)) {
        if (riding) stopRiding(true);
        if (carrying) dropCarried(true);
        const dmg = evt.kind === 'kick' ? 22 : 14;
        hp = Math.max(0, hp - dmg);
        lastHitAt = performance.now();
        audio.bump(6.5);
        if (attacker && player.mode === 'walk') {
          const dx = player.x - attacker.pose.x, dz = player.z - attacker.pose.z;
          const dist = Math.hypot(dx, dz) || 1;
          const nx = player.x + dx / dist * .45, nz = player.z + dz / dist * .45;
          if (!campus.blocked(nx, nz, .35, player.elevation) && !player.obstacleAt?.(nx, nz, .35)) {
            player.x = nx; player.z = nz;
          }
        }
        spawnFloatFx('-' + dmg + ' ❤️', '#ff8b7d');
        if (hp <= 0) {
          koUntil = performance.now() + 8500;
          triggerEmote('ko', 8600);
          network.sendInteraction(evt.fromId, 'ko').catch(() => {});
          say('Knocked out by ' + evt.fromName + '! Recovering in 8s (or get revived!).');
          addChatLine('', evt.fromName + ' knocked you out!', true);
        } else {
          triggerEmote('hit', 420);
          network.sendInteraction(evt.fromId, 'hit', String(dmg)).catch(() => {});
          say(evt.fromName + ' landed a ' + evt.kind + ' (-' + dmg + ' HP)!');
        }
      }
    } else if (evt.kind === 'hit' && evt.targetId === me) {
      const dmg = Number(evt.label) || 14;
      spawnFloatFx('💥 HIT -' + dmg, '#ffd478');
      awardRp(0, 8, '');
      audio.bump(4.5);
    } else if (evt.kind === 'ko' && evt.targetId === me) {
      spawnFloatFx('🥊 KNOCKOUT! +₹60', '#ffd478');
      awardRp(60, 45, '');
      audio.chime();
      say('Knocked out ' + evt.fromName + '! +₹60 & +45 RP');
      addChatLine('', 'Knocked out ' + evt.fromName + ' in a campus brawl!', true);
    } else if (evt.kind === 'revive' && evt.targetId === me) {
      hp = Math.max(hp, 55);
      koUntil = -Infinity;
      if (player.emote === 'ko') player.setEmote('none');
      spawnFloatFx('🩹 Revived +55 ❤️', '#72e6c7');
      audio.chime();
      say(evt.fromName + ' helped you up!');
      addChatLine('', evt.fromName + ' revived you!', true);
    } else if (evt.kind === 'ride-request' && evt.targetId === me) {
      addChatLine('', evt.fromName + ' hopped on with you!', true);
      say(evt.fromName + ' hopped on with you!');
    } else if (evt.kind === 'ride-leave' && evt.targetId === me) {
      addChatLine('', evt.fromName + ' hopped off.', true);
    } else if (evt.kind === 'veh' && !isMine && evt.label) {
      const [id, action, xs, zs, yaws] = evt.label.split(',');
      const x = Number(xs), z = Number(zs), yaw = Number(yaws);
      if (/^vehicle-\d{1,4}$/.test(id || '') && (action === 'b' || action === 'p') &&
        Number.isFinite(x) && Number.isFinite(z) && campus.inside(x, z)) {
        fleet.applyRemoteVehicle({ id, action, x, z, yaw, driverId: evt.fromId });
        if (action === 'b' || action === 'p') syncedVehicles.delete(id);
        fleet.update(player);
        updateRidePrompt();
      }
    } else if (evt.kind === 'race-invite' && evt.targetId === me) {
      const dest = points.get(evt.label) || campus.destinations[0];
      pendingInvite = { kind: 'race', fromId: evt.fromId, fromName: evt.fromName, dest, expires: performance.now() + 18_000 };
      say(evt.fromName + ' challenged you to race to ' + dest.name + '!' + (isTouch() ? ' Tap Accept.' : ' Press F to accept.'));
      addChatLine('', evt.fromName + ' challenged you to race to ' + dest.name + '.', true);
    } else if (evt.kind === 'race-accept' && (evt.targetId === me || isMine)) {
      const dest = points.get(evt.label) || campus.destinations[0];
      const opponentName = isMine ? evt.targetName : evt.fromName;
      pendingInvite = null;
      startPeerRace(dest, opponentName);
    } else if (evt.kind === 'race-decline' && evt.targetId === me) {
      say(evt.fromName + ' declined the race.');
    } else if (evt.kind === 'race-finish') {
      const dest = points.get(evt.label);
      const name = dest ? dest.name : 'the finish';
      peerRace = null;
      audio.chime();
      addChatLine('', evt.fromName + ' won the race to ' + name + '!', true);
      if (!isMine) say(evt.fromName + ' won the race to ' + name + '!');
    } else if (evt.kind === 'tag-invite' && evt.targetId === me) {
      pendingInvite = { kind: 'tag', fromId: evt.fromId, fromName: evt.fromName, expires: performance.now() + 18_000 };
      say(evt.fromName + ' wants to play tag!' + (isTouch() ? ' Tap Play tag.' : ' Press F to accept.'));
      addChatLine('', evt.fromName + ' wants to play tag.', true);
    } else if (evt.kind === 'tag-accept' && (evt.targetId === me || isMine)) {
      // The inviter starts as IT.
      const opponentId = isMine ? evt.targetId : evt.fromId;
      const opponentName = isMine ? evt.targetName : evt.fromName;
      startTag(opponentId, opponentName, evt.targetId);
    } else if (evt.kind === 'tag-decline' && evt.targetId === me) {
      say(evt.fromName + ' passed on tag this time.');
    } else if (evt.kind === 'tag-it') {
      const note = (isMine ? 'You' : evt.fromName) + ' tagged ' + (evt.targetId === me ? 'you' : evt.targetName || 'someone') + '!';
      addChatLine('', note, true);
      // Only the two players in this game of tag can pass IT between them.
      const inGame = tag && (isMine ? evt.targetId === tag.opponentId : evt.fromId === tag.opponentId && evt.targetId === me);
      if (inGame) {
        tag.it = evt.targetId;
        tag.graceUntil = performance.now() + 3000;
        syncTagBadges();
        audio.bump(6);
        say(isMine ? 'Tagged ' + tag.opponentName + '! Now run!' : evt.fromName + ' tagged you. You\'re IT!');
      }
    } else if (evt.kind === 'tag-end' && tag && (evt.fromId === tag.opponentId || isMine)) {
      if (!isMine) endTag(evt.fromName + ' ended the game of tag.');
    } else if (evt.kind === 'ping') {
      const spot = parsePing(evt.label);
      if (spot) {
        const { x, z, name } = spot;
        const who = isMine ? 'You' : evt.fromName;
        addPing({ id: 'ping:' + evt.fromId, x, z, name, fromName: who, fromId: evt.fromId, css: isMine ? '#ffcb55' : cssColor(peerColor(evt.fromId)) });
        addChatLine('', who + ' pinged ' + name + ' · ' + displayDistance(Math.hypot(x - player.x, z - player.z)) + ' away', true);
        if (!isMine) {
          say(evt.fromName + ' pinged ' + name + '. Open the map (M) to see it.');
          audio.chime();
        }
      }
    }
    updatePeerPrompt();
  }

  function reportSecurityCombat(hitPeer = true) {
    const secHit = security.reportCombat(player, activeShift?.jobId, performance.now(), { hitPeer });
    if (!secHit) return;
    if (activeShift) activeShift.violationsDuringShift += 1;
    audio.whistle();
    spawnFloatFx('🚨 ' + secHit.rule.label, '#ffbe4a');
    say('Campus Security spotted a brawl! (' + '★'.repeat(secHit.heat) + ')');
    updateRpHud();
  }

  function sendPeerAction(peer, kind) {
    if (!peer) return;
    const pose = livePeer(peer.id)?.pose || peer.pose;
    if (kind === 'ride') { hopOnPeer(peer); return; }
    if (kind === 'punch' || kind === 'kick') { triggerMelee(kind); return; }
    if (kind === 'slap') {
      if (player.mode !== 'walk' || riding || carrying) { say('Step out on foot first.'); return; }
      if (pose) player.walkDirection = player.yaw = heading(pose.x - player.x, pose.z - player.z);
      triggerEmote('slap', 600);
      audio.bump(6.0);
      spawnFloatFx('👋 SLAP!', '#ff8577');
      reportSecurityCombat();
      network.sendInteraction(peer.id, 'slap').catch(() => {});
      say('👋 Slapped ' + peer.name + '!');
      return;
    }
    if (kind === 'carry-shoulder' || kind === 'carry-piggyback') {
      if (player.mode !== 'walk' || riding || carrying) { say('Step out on foot first to carry someone.'); return; }
      if (pose?.mode !== 'walk') { say(peer.name + ' needs to be on foot.'); return; }
      const seat = kind === 'carry-piggyback' ? 'piggyback' : 'shoulder';
      network.sendInteraction(peer.id, 'carry-request', seat).catch(() => {});
      say('Invited ' + peer.name + ' for a ' + (seat === 'piggyback' ? 'piggyback' : 'shoulder') + ' carry.');
      return;
    }
    if (kind === 'revive') {
      network.sendInteraction(peer.id, 'revive').catch(() => {});
      awardRp(20, 20, '+₹20 +20 RP Rescued!');
      audio.chime();
      say('Revived ' + peer.name + '!');
      return;
    }
    if (kind === 'gift') {
      if (save.cash < 50) { say('Need ₹50 to gift.'); return; }
      awardRp(-50, 25, '-₹50 🎁 Gifted');
      network.sendInteraction(peer.id, 'gift', '50').catch(() => {});
      audio.chime();
      say('Sent ₹50 gift to ' + peer.name + ' (+25 RP)!');
      addChatLine('', 'Gifted ₹50 to ' + peer.name + '.', true);
      return;
    }
    if (kind === 'race') {
      const dest = campus.destinations.find(d => Math.hypot(d.x - player.x, d.z - player.z) > 180) || campus.destinations[0];
      network.sendInteraction(peer.id, 'race-invite', dest.id).catch(() => {});
      say('Race challenge sent to ' + peer.name + ' (' + dest.name + ')');
      addChatLine('', 'Challenged ' + peer.name + ' to race to ' + dest.name + '.', true);
      return;
    }
    if (kind === 'tag') {
      if (tag) {
        network.sendInteraction(tag.opponentId, 'tag-end').catch(() => {});
        endTag('You ended the game of tag.');
        return;
      }
      network.sendInteraction(peer.id, 'tag-invite').catch(() => {});
      say('Tag invite sent to ' + peer.name);
      addChatLine('', 'Invited ' + peer.name + ' to play tag.', true);
      return;
    }
    if (kind === 'selfie') {
      if (!startSelfie()) return;
      network.sendInteraction(peer.id, 'selfie', player.yaw.toFixed(3)).catch(() => {});
      return;
    }
    const move = pairedMoves[kind];
    if (player.mode === 'walk' && !riding) {
      if (pose && move?.ideal) approachPartner(pose, move.ideal);
      else if (pose && kind === 'wave') player.walkDirection = player.yaw = heading(pose.x - player.x, pose.z - player.z);
      triggerEmote(kind === 'chai' ? 'tea' : kind, move?.ms || 2500);
    }
    network.sendInteraction(peer.id, kind).catch(() => {});
  }

  function respondToProposal(kind) {
    if (!pendingInvite || pendingInvite.kind !== 'propose') return;
    const inv = pendingInvite;
    pendingInvite = null;
    const fromPose = livePeer(inv.fromId)?.pose;
    if (player.mode === 'walk' && !riding && !carrying && fromPose) {
      player.walkDirection = player.yaw = heading(fromPose.x - player.x, fromPose.z - player.z);
    }
    if (kind === 'propose-accept') {
      if (player.mode === 'walk' && !riding && !carrying) triggerEmote('hug', 2600);
      awardRp(0, 30, '💍 ❤️ Engaged! +30 RP');
      audio.chime();
      say('❤️ You accepted ' + inv.fromName + '\'s proposal!');
      addChatLine('', 'You accepted ' + inv.fromName + '\'s proposal! 💍❤️', true);
    } else if (kind === 'propose-reject') {
      if (player.mode === 'walk' && !riding && !carrying) triggerEmote('wave', 1400);
      audio.bump(2.5);
      say('💔 Turned down ' + inv.fromName + '\'s proposal.');
      addChatLine('', 'You turned down ' + inv.fromName + '\'s proposal. 💔', true);
    } else if (kind === 'slap') {
      if (player.mode === 'walk' && !riding && !carrying) triggerEmote('slap', 600);
      audio.bump(6.5);
      spawnFloatFx('👋 SLAP!', '#ff8577');
      say('👋 Slapped ' + inv.fromName + '!');
      addChatLine('', '👋 You slapped ' + inv.fromName + '!', true);
    }
    network.sendInteraction(inv.fromId, kind).catch(() => {});
    updatePeerPrompt();
  }

  function acceptPendingInvite() {
    if (!pendingInvite) return;
    if (pendingInvite.kind === 'propose') { respondToProposal('propose-accept'); return; }
    const inv = pendingInvite;
    pendingInvite = null;
    if (inv.kind === 'race') {
      network.sendInteraction(inv.fromId, 'race-accept', inv.dest.id).catch(() => {});
    } else if (inv.kind === 'tag') {
      network.sendInteraction(inv.fromId, 'tag-accept').catch(() => {});
    } else if (inv.kind === 'dance') {
      triggerEmote('dance', 5000);
      network.sendInteraction(inv.fromId, 'dance').catch(() => {});
    } else if (inv.kind === 'carry') {
      const host = livePeer(inv.fromId);
      if (!host || host.pose.mode !== 'walk' || player.mode !== 'walk') {
        say('Carry host moved away or switched vehicles.');
      } else {
        if (carrying) dropCarried(true);
        const seat = inv.seat === 'piggyback' ? 'piggyback' : 'shoulder';
        riding = { hostId: inv.fromId, hostName: inv.fromName, mode: 'walk', seat };
        player.setMode('walk');
        player.gesture = seat === 'piggyback' ? 'piggyback' : 'carried-shoulder';
        player.elevation = host.pose.y || 0;
        view.ridingMode = null;
        network.sendInteraction(inv.fromId, 'carry-accept', seat).catch(() => {});
        say('Hopped on ' + inv.fromName + '!' + (isTouch() ? ' Tap Hop off to get down.' : ' Press F or Enter to get down.'));
      }
    }
    updatePeerPrompt();
  }

  function updatePeerPrompt() {
    const box = $('peer-action');
    const now = performance.now();
    if (pendingInvite && now > pendingInvite.expires) pendingInvite = null;
    if (!network.session) { box.hidden = true; return; }
    let key = 'none', label = '', actions = [];
    if (carrying) {
      key = 'carrying:' + carrying.guestId;
      label = 'Carrying ' + carrying.guestName;
      actions = [{ text: 'Set down (F)', primary: true, run: () => dropCarried() }];
    } else if (riding) {
      const isCarry = riding.seat === 'shoulder' || riding.seat === 'piggyback';
      key = 'riding:' + riding.hostId + ':' + riding.seat;
      label = (isCarry ? 'Carried by ' : 'Riding with ') + riding.hostName;
      actions = [{ text: isCarry ? 'Get down (F)' : 'Hop off (F)', primary: true, run: () => stopRiding() }];
    } else if (pendingInvite?.kind === 'propose') {
      key = 'inv:propose:' + pendingInvite.fromId;
      label = '💍 ' + pendingInvite.fromName + ' proposed to you!';
      actions = [
        { text: 'Accept ❤️ (F)', primary: true, run: () => respondToProposal('propose-accept') },
        { text: 'Reject 💔', run: () => respondToProposal('propose-reject') },
        { text: 'Slap! 👋', run: () => respondToProposal('slap') }
      ];
    } else if (pendingInvite) {
      key = 'inv:' + pendingInvite.kind + ':' + pendingInvite.fromId;
      const inviteLabels = {
        race: pendingInvite.fromName + ' · Race to ' + pendingInvite.dest?.name,
        tag: pendingInvite.fromName + ' wants to play tag',
        dance: pendingInvite.fromName + ' is dancing!',
        carry: pendingInvite.fromName + ' · ' + (pendingInvite.seat === 'piggyback' ? 'Piggyback' : 'Shoulder carry')
      };
      const acceptLabels = { race: 'Accept race (F)', tag: 'Play tag (F)', dance: 'Join dance (F)', carry: 'Hop on (F)' };
      label = inviteLabels[pendingInvite.kind];
      actions = [
        { text: acceptLabels[pendingInvite.kind], primary: true, run: acceptPendingInvite },
        {
          text: 'Decline',
          run: () => {
            if (pendingInvite?.kind === 'race') network.sendInteraction(pendingInvite.fromId, 'race-decline').catch(() => {});
            if (pendingInvite?.kind === 'tag') network.sendInteraction(pendingInvite.fromId, 'tag-decline').catch(() => {});
            if (pendingInvite?.kind === 'carry') network.sendInteraction(pendingInvite.fromId, 'carry-decline').catch(() => {});
            pendingInvite = null;
            updatePeerPrompt();
          }
        }
      ];
    } else {
      const near = network.nearestPeer(player, 6.2);
      if (!near || near.peer.id !== peerMenuFor) peerMenuFor = '';
      if (near && !peerMenuFor) {
        // Just a small hint until the player asks for the full menu.
        key = 'chip:' + near.peer.id;
        label = '';
        actions = [{ text: 'Interact with ' + near.peer.name, primary: true, hint: 'F', run: () => { peerMenuFor = near.peer.id; updatePeerPrompt(); } }];
      } else if (near) {
        const { peer, pose } = near;
        const canRide = player.mode === 'walk' && rideSeats.has(pose?.mode);
        const bothFoot = player.mode === 'walk' && (!pose || pose.mode === 'walk');
        const isKo = pose?.emote === 'ko';
        key = 'near:' + peer.id + ':' + (pose?.mode || 'walk') + ':' + (isKo ? 'ko' : '') + ':' + (tag ? 'tag' : '') + ':' + (save.passive ? 'p' : '');
        label = peer.name;
        if (isKo && player.mode === 'walk') {
          actions.push({ group: 'RP', text: 'Revive 🩹', primary: true, run: () => sendPeerAction(peer, 'revive') });
        }
        if (canRide) {
          const rideText = pose.mode === 'car' ? 'Hop in car (F)'
            : pose.mode === 'scooter' ? 'Sit behind scooty (F)' : 'Sit on cycle (F)';
          actions.push({ text: rideText, primary: true, run: () => sendPeerAction(peer, 'ride') });
        }
        actions.push(
          { group: 'Greet', text: 'Wave', run: () => sendPeerAction(peer, 'wave') },
          { group: 'Greet', text: 'High-five', primary: !canRide && !isKo, run: () => sendPeerAction(peer, 'highfive') },
          { group: 'Greet', text: 'Fist bump', run: () => sendPeerAction(peer, 'fistbump') },
          { group: 'Greet', text: 'Hug 🤗', run: () => sendPeerAction(peer, 'hug') },
          { group: 'Greet', text: 'Namaste', run: () => sendPeerAction(peer, 'namaste') },
          { group: 'Spar', text: 'Slap 👋', run: () => sendPeerAction(peer, 'slap') },
          { group: 'RP', text: 'Kiss ❤️', run: () => sendPeerAction(peer, 'kiss') },
          { group: 'RP', text: 'Propose 💐', run: () => sendPeerAction(peer, 'propose') },
          ...(bothFoot ? [
            { group: 'RP', text: 'Carry', run: () => sendPeerAction(peer, 'carry-shoulder') },
            { group: 'RP', text: 'Piggyback', run: () => sendPeerAction(peer, 'carry-piggyback') }
          ] : []),
          { group: 'RP', text: 'Gift ₹50', run: () => sendPeerAction(peer, 'gift') },
          { group: 'Hang out', text: 'Selfie', run: () => sendPeerAction(peer, 'selfie') },
          { group: 'Hang out', text: 'Share chai', run: () => sendPeerAction(peer, 'chai') },
          { group: 'Hang out', text: 'Dance', run: () => sendPeerAction(peer, 'dance') },
          { group: 'Play', text: 'Race', run: () => sendPeerAction(peer, 'race') },
          { group: 'Play', text: tag ? 'End tag' : 'Tag', run: () => sendPeerAction(peer, 'tag') }
        );
      }
    }
    box.hidden = !actions.length;
    if (!actions.length || key === lastPeerUi) return;
    lastPeerUi = key;
    box.classList.toggle('compact', key.startsWith('chip:'));
    $('peer-label').textContent = label;
    $('peer-label').hidden = !label;
    const host = $('peer-buttons');
    host.replaceChildren();
    const rows = new Map();
    for (const action of actions) {
      const group = action.group || '';
      if (!rows.has(group)) {
        const row = document.createElement('div');
        row.className = 'peer-row';
        if (group) {
          const tagEl = document.createElement('span');
          tagEl.className = 'peer-group';
          tagEl.textContent = group;
          row.append(tagEl);
        }
        rows.set(group, row);
        host.append(row);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      if (action.primary) btn.className = 'primary';
      btn.textContent = isTouch() ? action.text.replace(/ \(F\)$/, '') : action.text;
      if (action.hint) {
        const kbd = document.createElement('kbd');
        kbd.textContent = action.hint;
        btn.prepend(kbd);
      }
      btn.onclick = () => {
        action.run();
        // Picking a move closes the menu again.
        if (!action.hint && peerMenuFor) { peerMenuFor = ''; updatePeerPrompt(); }
      };
      rows.get(group).append(btn);
    }
    if (key.startsWith('near:')) {
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'peer-close';
      close.setAttribute('aria-label', 'Close interactions');
      close.innerHTML = vectorIcon('close');
      close.onclick = () => { peerMenuFor = ''; updatePeerPrompt(); };
      host.append(close);
    }
  }

  function triggerPrimaryPeerAction() {
    if (!network.session) return false;
    if (carrying) { dropCarried(); return true; }
    if (riding) { stopRiding(); return true; }
    if (pendingInvite) { acceptPendingInvite(); return true; }
    const near = network.nearestPeer(player, 6.2);
    if (!near) return false;
    peerMenuFor = peerMenuFor === near.peer.id ? '' : near.peer.id;
    updatePeerPrompt();
    return true;
  }

  function triggerMelee(kind = 'punch') {
    if (creatorOpen || panel.open || activeActivity || activeSecurityCase || rpDirector.blocking) return;
    if (player.mode !== 'walk' || riding || carrying) {
      say('Step onto your feet before sparring.');
      return;
    }
    const now = performance.now();
    if (koUntil > now) { say('Still recovering from knockout!'); return; }
    if (now < meleeCooldownUntil) return;
    meleeCooldownUntil = now + (kind === 'kick' ? 620 : 520);
    if (energy < 6) { say('Out of stamina! Grab chai or rest.'); return; }
    energy = Math.max(0, energy - 6);
    triggerEmote(kind, kind === 'kick' ? 620 : 540);
    audio.bump(3.5);
    const near = network.nearestPeer(player, 2.65);
    const hittingPeer = !!(near && near.pose?.mode === 'walk' && near.pose?.emote !== 'ko' && !save.passive);
    reportSecurityCombat(hittingPeer);
    if (!near || near.pose?.mode !== 'walk') return;
    if (near.pose?.emote === 'ko') {
      say(near.peer.name + ' is already knocked out! Press F to Revive.');
      return;
    }
    if (save.passive) {
      say('Passive Mode is on — turn it off in Online to spar with players.');
      return;
    }
    if (Math.abs(player.speed) < 1.2) {
      player.walkDirection = player.yaw = heading(near.pose.x - player.x, near.pose.z - player.z);
    }
    network.sendInteraction(near.peer.id, kind).catch(() => {});
  }

  function cameraHeading() {
    return (world.chaseYaw ?? (player.mode === 'walk' ? view.walkYaw : player.yaw)) + (view.orbit || 0);
  }

  function peerBlips() {
    const blips = [];
    for (const state of network.peers.values()) {
      const pose = network.poseOf(state);
      if (!pose) continue;
      blips.push({ id: state.peer.id, name: state.peer.name, pose, css: cssColor(state.color), it: tag?.it === state.peer.id });
    }
    return blips;
  }

  function mapState() {
    return {
      player, heading: cameraHeading(), speed: player.speed, target, route, stamps: save.stamps,
      selected: mapSelection, peers: peerBlips(), rides: fleet.mapPins(), guards: security.mapPins(), pings: [...pings.values()],
      time: performance.now(), selfIt: !!tag && tag.it === network.session?.id
    };
  }

  function redrawMaps() {
    const state = mapState();
    map.render($('mini'), state);
    if (panel.open && activePanel === 'map') {
      map.render($('full-map'), state);
      updateMapCard();
    }
  }

  // ---- Full map: selection card, players list and actions ----

  function selectionForPlace(place) {
    if (place.trackId) return { kind: 'peer', id: place.trackId, name: place.name, x: place.x, z: place.z };
    if (place.custom) return { kind: 'point', name: place.name, x: place.x, z: place.z };
    return { kind: 'place', place, name: place.name, x: place.x, z: place.z };
  }

  function livePeer(id) {
    const state = network.peers.get(id);
    const pose = state && network.poseOf(state);
    return pose ? { state, pose, name: state.peer.name } : null;
  }

  function placeFromSelection(sel) {
    if (!sel) return null;
    if (sel.kind === 'place') return sel.place;
    let { x, z } = sel;
    if (sel.kind === 'peer') {
      const live = livePeer(sel.id);
      if (!live) return null;
      x = live.pose.x;
      z = live.pose.z;
    }
    const [lng, lat] = unproject(x, z);
    return {
      id: sel.kind === 'peer' ? 'peer:' + sel.id : 'pin', custom: sel.kind !== 'peer', trackId: sel.kind === 'peer' ? sel.id : null,
      name: sel.name, x, z, lng, lat,
      description: sel.kind === 'peer' ? 'Following ' + sel.name + ' live. The route updates as they move.' : 'Custom waypoint set on the campus map.'
    };
  }

  function selectOnMap(hit, fly = false) {
    if (!hit) return;
    if (hit.kind === 'peer') {
      const live = livePeer(hit.id);
      if (live) Object.assign(hit, { x: live.pose.x, z: live.pose.z, name: live.name });
    }
    mapSelection = hit;
    $('destination').value = hit.kind === 'place' ? String(hit.place.id) : '';
    if (fly) {
      const ratio = map.full.width / Math.max(1, map.full.clientWidth);
      map.flyTo(hit.x, hit.z, Math.max(map.view?.scale || 0, 2.4 * ratio));
    }
    updateMapCard();
    map.requestDraw();
  }

  function updateMapCard() {
    if (!panel.open || activePanel !== 'map') return;
    const sel = mapSelection;
    if (sel?.kind === 'peer') {
      const live = livePeer(sel.id);
      if (!live) mapSelection = null;
      else Object.assign(sel, { x: live.pose.x, z: live.pose.z });
    }
    const current = mapSelection;
    const kinds = {
      place: current?.place?.landmark ? 'LANDMARK' + (current.place.zone ? ' · ' + current.place.zone.toUpperCase() : '') : 'CAMPUS LOCATION',
      point: 'MAP MARKER', peer: 'PLAYER', ping: 'ROOM PING', self: 'YOU ARE HERE', outside: 'OUT OF BOUNDS'
    };
    $('map-card-kind').textContent = current ? kinds[current.kind] : 'CAMPUS MAP';
    $('map-card-title').textContent = current ? current.name : 'Select a destination';
    let meta = isTouch()
      ? 'Drag to pan · pinch to zoom · tap to select · double-tap for a waypoint · long-press to ping.'
      : 'Drag to pan · scroll or pinch to zoom · click to select · double-click to set a waypoint · right-click or long-press to ping.';
    if (current) {
      const distance = Math.hypot(current.x - player.x, current.z - player.z);
      const parts = [current.kind === 'self' ? 'Your position' : displayDistance(distance) + ' away'];
      if (current.kind === 'peer') {
        const live = livePeer(current.id);
        const mode = live?.pose.mode;
        if (mode) parts.push(mode === 'walk' ? 'on foot' : 'on a ' + (mode === 'scooter' ? 'scooty' : mode));
        if (live?.state.rtt != null) parts.push(Math.round(live.state.rtt) + ' ms ping');
        if (live?.pose.away) parts.push('away');
      }
      if (current.kind === 'ping' && current.from) parts.push('pinged by ' + current.from);
      if (current.kind === 'place' && current.place.landmark) parts.push(save.stamps.has(current.place.id) ? 'stamp collected' : 'passport stamp');
      if (waypoint?.trackId && current.kind === 'peer' && waypoint.trackId === current.id) parts.push('tracking');
      meta = parts.join(' · ');
    }
    $('map-card-meta').textContent = meta;
    const usable = current && current.kind !== 'self' && current.kind !== 'outside';
    const waypointButton = $('waypoint'), travel = $('fast-travel'), pingButton = $('map-ping');
    waypointButton.hidden = !usable;
    travel.hidden = !usable;
    waypointButton.disabled = travel.disabled = !!trial;
    waypointButton.textContent = current?.kind === 'peer' ? 'Track player' : 'Set waypoint';
    travel.textContent = current?.kind === 'peer' ? 'Go to player' : 'Fast travel';
    pingButton.hidden = !usable;
    pingButton.textContent = network.session ? 'Ping room' : 'Drop pin';
    $('clear-waypoint').hidden = (!waypoint && !rideTarget) || !!trial;
    if (performance.now() - lastMembers > 900) renderMapPlayers();
  }

  function setWaypointFromSelection() {
    if (trial) { say('End the time trial to set a new waypoint.'); return; }
    const place = placeFromSelection(mapSelection);
    if (!place) return;
    rideTarget = null;
    waypoint = place;
    selectTarget();
    say(place.trackId ? 'Tracking ' + place.name : 'Waypoint set · ' + place.name);
    map.requestDraw();
  }

  function travelToSelection() {
    if (trial) { say('End the time trial to fast travel.'); return; }
    const place = placeFromSelection(mapSelection);
    if (!place) return;
    if (riding) stopRiding();
    if (!place.trackId) waypoint = null;
    rideTarget = null;
    panel.close();
    jumpTo(place);
    selectTarget();
  }

  // Players list beside the full map: click a name to find that player.
  function renderMapPlayers(force = false) {
    lastMembers = performance.now();
    const host = $('map-player-list');
    const box = $('map-players');
    const states = [...network.peers.values()];
    box.hidden = !network.session;
    if (!network.session) return;
    const key = states.map(state => state.peer.id + state.peer.name).join('|');
    if (force || key !== mapPeerKey) {
      mapPeerKey = key;
      host.replaceChildren();
      const me = document.createElement('li');
      me.innerHTML = '<button type="button"><i style="background:#fff4b2"></i><b></b><small></small></button>';
      me.querySelector('b').textContent = network.session.name + ' (you)';
      me.querySelector('button').onclick = () => selectOnMap({ kind: 'self', name: 'You', x: player.x, z: player.z }, true);
      host.append(me);
      for (const state of states) {
        const item = document.createElement('li');
        item.dataset.id = state.peer.id;
        item.innerHTML = '<button type="button"><i></i><b></b><small></small></button>';
        item.querySelector('i').style.background = cssColor(state.color);
        item.querySelector('b').textContent = state.peer.name;
        item.querySelector('button').onclick = () => selectOnMap({ kind: 'peer', id: state.peer.id, name: state.peer.name, x: 0, z: 0 }, true);
        host.append(item);
      }
      if (!states.length) {
        const empty = document.createElement('li');
        empty.className = 'empty';
        empty.textContent = 'Share the invite link to bring friends here.';
        host.append(empty);
      }
    }
    for (const item of host.querySelectorAll('li[data-id]')) {
      const live = livePeer(item.dataset.id);
      item.querySelector('small').textContent = live ? displayDistance(Math.hypot(live.pose.x - player.x, live.pose.z - player.z)) +
        (tag?.it === item.dataset.id ? ' · IT' : live.pose.away ? ' · away' : '') : '';
    }
  }

  // ---- Pings shared with the room ----

  function makeBeacon(css) {
    const group = new T3.Group();
    const color = new T3.Color(css);
    const column = new T3.Mesh(new T3.CylinderGeometry(.32, .32, 70, 12, 1, true),
      new T3.MeshBasicMaterial({ color, transparent: true, opacity: .3, depthWrite: false, side: T3.DoubleSide, fog: false }));
    column.position.y = 35;
    const ring = new T3.Mesh(new T3.RingGeometry(1.35, 1.75, 40),
      new T3.MeshBasicMaterial({ color, transparent: true, opacity: .85, depthWrite: false, side: T3.DoubleSide, fog: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = .22;
    group.add(column, ring);
    group.userData = { column, ring };
    return group;
  }

  function removePing(id) {
    const ping = pings.get(id);
    if (!ping) return;
    ping.beacon.removeFromParent();
    ping.beacon.traverse(node => { node.geometry?.dispose(); node.material?.dispose(); });
    ping.labelEl.remove();
    pings.delete(id);
  }

  function addPing(ping) {
    for (const [id, other] of pings) if (other.fromId === ping.fromId) removePing(id);
    ping.expires = performance.now() + 90_000;
    ping.beacon = makeBeacon(ping.css);
    ping.beacon.position.set(ping.x, 0, ping.z);
    world.scene.add(ping.beacon);
    ping.labelEl = document.createElement('div');
    ping.labelEl.className = 'ping-label';
    ping.labelEl.style.setProperty('--ping', ping.css);
    ping.labelEl.innerHTML = '<span></span><b></b><small></small>';
    ping.labelEl.querySelector('b').textContent = ping.fromName + ' · ' + ping.name;
    ping.labelEl.hidden = true;
    $('game').append(ping.labelEl);
    pings.set(ping.id, ping);
    redrawMaps();
  }

  function sendPing(sel) {
    if (!sel || sel.kind === 'outside' || sel.kind === 'self') return;
    if (!network.session) {
      addPing({ id: 'local', x: sel.x, z: sel.z, name: sel.name, fromName: 'You', fromId: 'self', css: '#ffcb55' });
      say('Pin dropped. Join a room to share pings with friends.');
      return;
    }
    const name = sel.name.replace(/,/g, ' ').slice(0, 30);
    network.sendInteraction('all', 'ping', sel.x.toFixed(1) + ',' + sel.z.toFixed(1) + ',' + name).catch(() => say('Unable to send the ping.'));
  }

  function updatePings(time) {
    for (const [id, ping] of pings) {
      if (time > ping.expires) { removePing(id); continue; }
      const pulse = .5 + .5 * Math.sin(time / 260);
      ping.beacon.userData.ring.scale.setScalar(1 + pulse * .35);
      ping.beacon.userData.column.material.opacity = .18 + pulse * .16;
      const distance = Math.hypot(ping.x - player.x, ping.z - player.z);
      const screen = distance > 6 && distance < 700 && !panel.open ? world.screenPosition(ping.x, 7, ping.z) : null;
      ping.labelEl.hidden = !screen;
      if (screen) {
        ping.labelEl.style.left = screen[0] + 'px';
        ping.labelEl.style.top = screen[1] + 'px';
        ping.labelEl.lastElementChild.textContent = displayDistance(distance);
      }
    }
  }

  // ---- Game of tag ----

  function syncTagBadges() {
    for (const id of network.peers.keys()) network.setBadge(id, tag && tag.it === id ? 'IT' : '');
  }

  function startTag(opponentId, opponentName, itId) {
    const now = performance.now();
    tag = { opponentId, opponentName, it: itId, graceUntil: now + 3000, endsAt: now + TAG_SECONDS * 1000 };
    pendingInvite = null;
    syncTagBadges();
    const mine = itId === network.session?.id;
    say(mine ? 'Tag! You\'re IT. Catch ' + opponentName + '!' : 'Tag! ' + opponentName + ' is IT. Run!');
    addChatLine('', 'Game of tag with ' + opponentName + ' · 2 minutes on the clock.', true);
    audio.chime();
  }

  function endTag(reason = '') {
    if (!tag) return;
    const loser = tag.it === network.session?.id;
    const text = reason || (loser ? 'Time! You were IT. ' + tag.opponentName + ' wins.' : 'Time! ' + tag.opponentName + ' was IT. You win!');
    if (!reason && !loser && player.mode === 'walk' && !riding) triggerEmote('cheer', 2600);
    tag = null;
    syncTagBadges();
    say(text);
    addChatLine('', text, true);
    refreshObjective();
  }

  function updateTag(now) {
    if (!tag) return;
    const me = network.session?.id;
    const live = livePeer(tag.opponentId);
    if (!me || !live) { endTag(tag.opponentName + ' left the game of tag.'); return; }
    if (now >= tag.endsAt) { endTag(); return; }
    const distance = Math.hypot(live.pose.x - player.x, live.pose.z - player.z);
    if (tag.it === me && now > tag.graceUntil && !riding && distance < 1.9) {
      tag.graceUntil = now + 3000;
      network.sendInteraction(tag.opponentId, 'tag-it').catch(() => {});
    }
    $('mission').classList.remove('compact');
    const left = Math.max(0, (tag.endsAt - now) / 1000);
    UI.kicker.textContent = 'GAME OF TAG · ' + Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0');
    UI.title.textContent = tag.it === me ? 'You\'re IT. Catch ' + tag.opponentName : 'Run from ' + tag.opponentName + '!';
    UI.detail.textContent = (tag.it === me ? 'Get within arm\'s reach to tag them.' : 'Keep your distance until the clock runs out.') +
      (now < tag.graceUntil ? ' No tag-backs for a moment.' : '');
    UI.distance.textContent = displayDistance(distance);
  }

  // ---- Selfies and paired moves ----

  function startSelfie(faceYaw = null) {
    if (player.mode !== 'walk' || riding) { say('Step out on foot to take a selfie.'); return false; }
    const now = performance.now();
    const yaw = faceYaw ?? view.walkYaw;
    view.walkYaw = yaw;
    player.walkDirection = player.yaw = yaw;
    // Swing the camera round to the front, like holding the phone out.
    view.targetOrbit = Math.PI;
    view.targetPitch = -.04;
    view.lastLook = now;
    triggerEmote('selfie', 3900);
    selfie = { shootAt: now + 1500, restoreAt: now + 3700, captured: false };
    return true;
  }

  function captureSelfie() {
    const flash = $('flash');
    flash.classList.remove('go');
    void flash.offsetWidth;
    flash.classList.add('go');
    audio.chime();
    let url = '';
    try { url = canvas.toDataURL('image/jpeg', .9); } catch { url = ''; }
    if (!url || url.length < 2000) return;
    $('photo-img').src = url;
    $('photo-save').href = url;
    $('photo-save').download = 'iitj-campus-selfie-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.jpg';
    $('photo-card').hidden = false;
    clearTimeout(captureSelfie.timer);
    captureSelfie.timer = setTimeout(() => { $('photo-card').hidden = true; }, 9000);
  }

  // Walk a short way to meet a partner so paired moves line up instead of happening at a distance.
  function approach(x, z, faceX, faceZ) {
    if (player.mode !== 'walk' || riding) return;
    if (Math.hypot(x - player.x, z - player.z) < .12) {
      player.walkDirection = player.yaw = heading(faceX - player.x, faceZ - player.z);
      return;
    }
    pairMove = { x, z, faceX, faceZ, until: performance.now() + 1100 };
  }

  function approachPartner(pose, ideal) {
    const dx = player.x - pose.x, dz = player.z - pose.z;
    const distance = Math.hypot(dx, dz) || 1;
    if (distance > 5.5) return;
    approach(pose.x + dx / distance * ideal, pose.z + dz / distance * ideal, pose.x, pose.z);
  }

  function stepPairMove(dt, time, inputActive) {
    if (!pairMove) return;
    const dx = pairMove.x - player.x, dz = pairMove.z - player.z;
    const distance = Math.hypot(dx, dz);
    const face = () => { player.walkDirection = player.yaw = heading(pairMove.faceX - player.x, pairMove.faceZ - player.z); };
    if (inputActive || player.mode !== 'walk' || time > pairMove.until || distance < .05) {
      if (!inputActive && player.mode === 'walk') face();
      pairMove = null;
      return;
    }
    const step = Math.min(distance, 2.7 * dt);
    const nx = player.x + dx / distance * step, nz = player.z + dz / distance * step;
    if (campus.blocked(nx, nz, .32, player.elevation) || player.obstacleAt?.(nx, nz, .32)) { face(); pairMove = null; return; }
    player.x = nx;
    player.z = nz;
    player.stride += dt * 7;
    face();
  }

  function renderMembers(force = false) {
    lastMembers = performance.now();
    const members = $('room-members');
    if (!network.session) return;
    if (force || members.dataset.key !== [...network.peers.keys()].join('|')) {
      members.dataset.key = [...network.peers.keys()].join('|');
      members.replaceChildren();
      const self = document.createElement('li');
      self.innerHTML = '<i style="background:#fff4b2"></i><b></b><small>you</small>';
      self.querySelector('b').textContent = network.session.name;
      members.append(self);
      for (const state of network.peers.values()) {
        const item = document.createElement('li');
        item.dataset.id = state.peer.id;
        item.innerHTML = '<i></i><b></b><small></small><span class="member-actions"><button type="button" class="pill" data-act="vmute" aria-pressed="false">Mute</button><button type="button" class="pill" data-act="find">Find</button><button type="button" class="pill" data-act="go">Go to</button></span>';
        item.querySelector('i').style.background = cssColor(state.color);
        item.querySelector('b').textContent = state.peer.name;
        item.querySelector('[data-act="find"]').onclick = () => {
          openPanel('map');
          selectOnMap({ kind: 'peer', id: state.peer.id, name: state.peer.name, x: 0, z: 0 }, true);
        };
        item.querySelector('[data-act="vmute"]').onclick = () => voice.togglePeerMute(state.peer.id);
        item.querySelector('[data-act="go"]').onclick = () => {
          mapSelection = { kind: 'peer', id: state.peer.id, name: state.peer.name, x: 0, z: 0 };
          travelToSelection();
        };
        members.append(item);
      }
    }
    for (const item of members.querySelectorAll('li[data-id]')) {
      const live = livePeer(item.dataset.id);
      const parts = [];
      if (live) parts.push(displayDistance(Math.hypot(live.pose.x - player.x, live.pose.z - player.z)));
      if (voice.conns.get(item.dataset.id)?.speaking) parts.push('speaking');
      if (live?.state.rtt != null) parts.push(Math.round(live.state.rtt) + ' ms');
      if (live?.pose.away) parts.push('away');
      item.querySelector('small').textContent = parts.join(' · ') || 'connecting…';
      const vmute = item.querySelector('[data-act="vmute"]');
      if (vmute) {
        const muted = voice.peerMutes.has(item.dataset.id);
        vmute.textContent = muted ? 'Unmute' : 'Mute';
        vmute.setAttribute('aria-pressed', String(muted));
      }
    }
  }

  function inputState() {
    const active = new Set([...held].map(key => buttons.get(key)));
    for (const value of touches.values()) active.add(value);
    const state = Object.fromEntries(['forward', 'back', 'left', 'right', 'brake', 'boost'].map(key => [key, active.has(key)]));
    if (sprint && player.mode === 'walk') state.boost = true;
    let motion = Number(state.forward) - Number(state.back);
    let steer = Number(state.right) - Number(state.left);
    if (stick.id !== null) {
      // On foot the stick walks in any direction. In a vehicle it steers, and a firm push up or pull
      // down also drives or brakes-then-reverses, so the pedals are optional.
      steer = clamp(steer + stick.x, -1, 1);
      if (player.mode === 'walk') motion = clamp(motion - stick.y, -1, 1);
      else if (Math.abs(stick.y) > .55) motion = clamp(motion - Math.sign(stick.y), -1, 1);
    }
    if (koUntil > performance.now() || activeActivity || activeSecurityCase || rpDirector.blocking) {
      return { forward: false, back: false, left: false, right: false, brake: false, boost: false, motion: 0, steer: 0 };
    }
    state.motion = motion;
    state.steer = steer;
    return state;
  }

  function resetInput() {
    held.clear();
    touches.clear();
    drag = null;
    voice?.setPttHeld(false);
    releaseStick();
    for (const button of document.querySelectorAll('.t-btn.held')) button.classList.remove('held');
  }

  function setSprint(on) {
    sprint = on;
    $('t-sprint').setAttribute('aria-pressed', String(on));
  }

  function releaseStick() {
    stick.id = null;
    stick.x = stick.y = 0;
    const base = $('stick');
    base.classList.remove('active');
    base.style.left = base.style.top = '';
    $('stick-knob').style.transform = '';
    // Running stops when the thumb comes off, like most mobile games.
    if (sprint) setSprint(false);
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

  const brakeText = document.querySelector('.t-brake span');
  const hudCache = { speed: '', bar: '', surf: '', dist: '', loc: '', coords: '' };
  function readout() {
    const activeMode = riding ? riding.mode : player.mode;
    const hudMode = riding ? 'passenger' : player.mode;
    if (main.dataset.mode !== hudMode) {
      main.dataset.mode = hudMode;
      if (hudMode !== 'walk') setSprint(false);
    }
    const speedStr = String(Math.round(Math.abs(player.speed) * 3.6));
    if (hudCache.speed !== speedStr) { hudCache.speed = speedStr; UI.speed.textContent = speedStr; }
    const brakeLabel = player.speed > .6 ? 'Brake' : 'Reverse';
    if (brakeText.textContent !== brakeLabel) brakeText.textContent = brakeLabel;
    const barW = Math.min(100, Math.round(Math.abs(player.speed) / modes[activeMode].boost * 200) / 2) + '%';
    if (hudCache.bar !== barW) { hudCache.bar = barW; UI.speedBar.style.width = barW; }
    const surfStr = riding ? 'PASSENGER' : player.mode === 'walk' ? 'ON FOOT'
      : player.speed < -.1 && player.mode === 'car' ? 'REVERSE' : campus.surface(player.x, player.z).name;
    if (hudCache.surf !== surfStr) { hudCache.surf = surfStr; UI.surface.textContent = surfStr; }
    updateRidePrompt();
    updateStorePrompt();
    const distStr = displayDistance(save.distance + player.travel);
    if (hudCache.dist !== distStr) { hudCache.dist = distStr; UI.distanceDriven.textContent = distStr; }
    let locStr = 'IIT Jodhpur campus';
    if (campus.activeInterior) {
      locStr = 'Inside · ' + campus.activeInterior.name;
    } else if (campus.shamiyana?.insidePlaza(player.x, player.z)) {
      const hitStore = campus.shamiyana.nearestStore(player.x, player.z, 4.2, player.elevation);
      locStr = player.elevation >= 2.0 ? 'Shamiyana · Rooftop Deck'
        : hitStore ? 'Shamiyana · ' + hitStore.store.name : 'Shamiyana Institute Café';
    } else {
      const openV = campus.interiors?.isInsideOpenVenue(player.x, player.z);
      const nearP = !openV ? campus.interiors?.nearbyPortal(player.x, player.z, 7.5) : null;
      if (openV) locStr = openV.name;
      else if (nearP) locStr = 'Entrance · ' + nearP.portal.name;
      else {
        const closest = campus.destinations.reduce((best, item) => {
          const distance = Math.hypot(item.x - player.x, item.z - player.z);
          return distance < best.distance ? { item, distance } : best;
        }, { distance: Infinity });
        if (closest.distance < 120) locStr = closest.item.name + ' area';
      }
    }
    if (hudCache.loc !== locStr) { hudCache.loc = locStr; UI.location.textContent = locStr; }
    const [lng, lat] = unproject(player.x, player.z);
    const coordStr = lat.toFixed(4) + '° N · ' + lng.toFixed(4) + '° E · ' + formatClock(dayPhaseNow());
    if (hudCache.coords !== coordStr) { hudCache.coords = coordStr; UI.coords.textContent = coordStr; }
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
    updateRpHud();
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

  function syncRemoteStateAfterTick() {
    for (const state of network.peers.values()) {
      const p = state.peer?.pose;
      if (!p) continue;
      if (p.vid && p.mode !== 'walk') {
        fleet.applyRemoteVehicle({ id: p.vid, action: 'b', x: p.x, z: p.z, yaw: p.yaw, driverId: state.peer.id });
      } else {
        fleet.releaseDriver(state.peer.id, p);
      }
    }
    if (pendingInviteSpawn) {
      const travelLimit = pendingInviteSpawn === 'warp' ? 40 : 12;
      if (riding || trial || campus.activeInterior || activeShift || player.mode !== 'walk' || player.travel > travelLimit) {
        pendingInviteSpawn = null;
      } else {
        let checkedPose = false;
        for (const state of network.peers.values()) {
          const pose = network.poseOf(state);
          if (!pose) continue;
          checkedPose = true;
          const dist = Math.hypot(pose.x - player.x, pose.z - player.z);
          if (pendingInviteSpawn === 'warp' || dist < 1.4) {
            const cos = Math.cos(pose.yaw || 0), sin = Math.sin(pose.yaw || 0);
            const offset = pose.mode === 'car' ? 3.8 : 2.3;
            const nearSpot = [
              [pose.x + cos * offset, pose.z + sin * offset],
              [pose.x - cos * offset, pose.z - sin * offset],
              [pose.x - sin * offset, pose.z + cos * offset],
              [pose.x + sin * offset, pose.z - cos * offset]
            ].find(([cx, cz]) => campus.inside(cx, cz) && !campus.blocked(cx, cz, .45) && !fleet.collides(cx, cz, .45));
            const beside = nearSpot
              ? { x: nearSpot[0], z: nearSpot[1], yaw: pose.yaw || 0 }
              : fleet.spawnClear({ x: pose.x + offset, z: pose.z + offset }, 'walk', pose.yaw);
            if (pose.y && Math.abs(pose.y) < 12) beside.elevation = pose.y;
            player.moveTo(beside);
            view.walkYaw = player.yaw;
            forceCamera = true;
            refreshRoute();
            if (pendingInviteSpawn === 'warp') say('Spawned near ' + (state.peer?.name || 'friend') + '!');
            pendingInviteSpawn = null;
            break;
          }
        }
        if (pendingInviteSpawn === 'unstack' && checkedPose) pendingInviteSpawn = null;
      }
    }
  }

  function frame(time) {
    requestAnimationFrame(frame);
    if (contextLost) return;
    const elapsed = Math.max(0, (time - previous) / 1000);
    const dt = Math.min(.12, elapsed);
    previous = time;
    if (selfBubble && time > selfBubbleUntil) {
      selfBubble.material.map.dispose();
      selfBubble.material.dispose();
      selfBubble.removeFromParent();
      selfBubble = null;
    }
    // Finish start-up work in spare frames: far-off scenery, then the avatars not in use yet.
    if (time - shownAt > 400) { if (world.deferred.length) world.finishBuilding(); else player.prepare(); }
    if (creatorOpen) {
      world.setDayPhase(.24);
      player.emoteBeat += dt;
      player.sync(0, 0, false);
      students.update(dt, player, world.night);
      // The close-up camera can sit inside a vehicle parked beside the character (always so at the spawn
      // on wide, short screens like a phone held sideways); hide those. fleet.update() shows them again.
      for (const ride of fleet.vehicles) {
        if (ride.mesh && ride !== fleet.current) ride.mesh.visible = Math.hypot(ride.x - player.x, ride.z - player.z) > 5;
      }
      world.drawPreview(player, previewOrbit, time / 1000, previewFocus());
      return;
    }
    world.setDayPhase(dayPhaseNow());
    const paused = panel.open || document.hidden;
    if (!paused) {
      if (koUntil > time) {
        if (player.emote !== 'ko') player.setEmote('ko');
      } else if (hp <= 0) {
        hp = 50;
        if (player.emote === 'ko') player.setEmote('none');
        spawnFloatFx('Recovered ❤️', '#72e6c7');
      } else if (time - lastHitAt > (wellFedUntil > time ? 3000 : 7000) && hp < 100) {
        hp = Math.min(100, hp + dt * (wellFedUntil > time ? 3.0 : 1.8));
      }
      if (carrying && !network.peers.has(carrying.guestId)) {
        dropCarried(false);
        say('Carried friend disconnected.');
      }
      if (riding) {
        const hostState = network.peers.get(riding.hostId);
        const hostPose = hostState?.peer?.pose;
        const isCarry = riding.seat === 'shoulder' || riding.seat === 'piggyback';
        const validHost = hostPose && (isCarry ? hostPose.mode === 'walk' : rideSeats.has(hostPose.mode));
        if (!validHost) {
          stopRiding(false);
          say(isCarry ? 'Set down on the ground.' : 'Your ride ended.');
        } else {
          const hostRef = hostState?.avatar
            ? { x: hostState.avatar.x, z: hostState.avatar.z, y: hostState.avatar.elevation || hostPose.y || 0, yaw: hostState.avatar.yaw, mode: hostPose.mode }
            : hostPose;
          const seat = seatOffset(hostRef, riding.seat);
          riding.mode = hostPose.mode;
          riding.seat = isCarry ? riding.seat : (hostPose.mode === 'scooter' ? 'pillion' : hostPose.mode);
          view.ridingMode = isCarry ? null : hostPose.mode;
          player.x = seat.x;
          player.z = seat.z;
          player.elevation = isCarry ? (seat.y || 0) : 0;
          player.yaw = seat.yaw;
          player.speed = hostPose.speed || 0;
          player.gesture = seat.gesture;
          player.roll = (hostPose.mode === 'cycle' || hostPose.mode === 'scooter')
            ? (hostState?.avatar?.assets?.[hostPose.mode]?.body?.rotation?.z || 0) : 0;
          player.sync(0, 0, null);
        }
      }
      if (!riding) {
        player.gesture = carrying ? (carrying.seat === 'piggyback' ? 'carry-back' : 'carry-host') : null;
      }
      const input = inputState();
      const staminaRegen = (energyBuffUntil > time ? 1.45 : 1) * skillBonusSummary(save.life).wellnessRegenMult;
      if (player.mode === 'walk' && !riding) {
        const sprinting = input.boost && Math.abs(input.motion) > .05 && energy > 2;
        if (sprinting) energy = Math.max(0, energy - dt * (energyBuffUntil > time ? 7.2 : 11));
        else energy = Math.min(100, energy + dt * (Math.abs(input.motion) < .05 ? 11 : 4.5) * staminaRegen);
        if (energy <= 2) input.boost = false;
      } else {
        energy = Math.min(100, energy + dt * 6 * staminaRegen);
      }
      const motionInput = input.motion;
      const steerInput = input.steer;
      const lookIdle = time - view.lastLook;
      if (view.type === 'chase') {
        if (player.mode === 'walk' && !riding) {
          if (!drag && lookIdle > 450 && Math.abs(steerInput) > .05 && motionInput >= 0) {
            view.walkYaw += steerInput * (motionInput > 0 ? .95 : .48) * dt;
          }
        } else if ((riding || Math.abs(player.speed) > 1.2) && !drag && lookIdle > 1400) {
          const ease = Math.exp(-dt * (player.speed >= 0 ? 2.15 : .95));
          view.targetOrbit = turnTo(0, view.targetOrbit) * ease;
          view.targetPitch *= ease;
        }
      }
      if (document.pointerLockElement === canvas && (panel.open || creatorOpen)) releaseLook();
      // Light smoothing only: removes per-event jitter without making the camera feel laggy.
      const lookBlend = forceCamera ? 1 : 1 - Math.exp(-dt * 30);
      view.orbit = turnTo(0, view.orbit + turnTo(view.orbit, view.targetOrbit) * lookBlend);
      view.pitch += (view.targetPitch - view.pitch) * lookBlend;
      view.zoom += (view.targetZoom - view.zoom) * (forceCamera ? 1 : 1 - Math.exp(-dt * 12));
      input.walkHeading = view.walkYaw + view.orbit;
      input.steerSensitivity = look.steering;
      if (pairMove && !riding) stepPairMove(dt, time, Math.abs(motionInput) + Math.abs(steerInput) > .05);
      if (!riding) {
        const steps = Math.max(1, Math.ceil(dt / .023));
        for (let step = 0; step < steps; step++) player.update(dt / steps, input, campus);
      }
      if (player.hit) { audio.bump(player.hit); player.hit = 0; }
      watchStuck(time, Math.abs(motionInput) > .3);
      checkVisits(Math.min(.5, elapsed));
      if (time - lastRoute > 700 && Math.hypot(player.x - lastRoutePosition.x, player.z - lastRoutePosition.z) > 15) {
        lastRoute = time;
        refreshRoute();
      }
      network.tick(time, dt, player, riding ? { hostId: riding.hostId, seat: riding.seat } : null);
      syncRemoteStateAfterTick();
      if (voice.updateSpatial(player, cameraHeading(), network.peers, time) && !$('voice-dock').hidden) updateVoiceUi();
      if (!$('voice-dock').hidden) updateMicMeter(time);
      renderVoiceSpeakers();
      fleet.update(player);
      students.update(dt, player, world.night);
      rpDirector.update(dt, time / 1000);
      const secEvents = security.update(dt, player, {
        paused, inActivity: !!activeActivity || !!activeSecurityCase || panel.open || rpDirector.blocking,
        inspectingGuardId: (activeSecurityCase?.stage === 'invigilation' || activeSecurityCase?.stage === 'hearing')
          ? activeSecurityCase.guard?.id || null
          : null,
        inspectTarget: player,
        inTrial: !!trial, inInterior: !!campus.activeInterior, activeJobId: activeShift?.jobId, night: world.night
      }, time);
      if (secEvents.violation) {
        if (activeShift) activeShift.violationsDuringShift += 1;
        audio.whistle();
        spawnFloatFx('🚨 ' + secEvents.violation.rule.label, '#ffbe4a');
        say(`Campus Security Alert (${'★'.repeat(secEvents.violation.heat)}): ${secEvents.violation.rule.label}`);
        updateRpHud();
      }
      if (secEvents.evaded) {
        say('Clear of Campus Security! Heat cooled down.');
        updateRpHud();
      }
      if (secEvents.caughtBy && !activeSecurityCase && !activeActivity && !panel.open) {
        player.speed = 0;
        resetInput();
        audio.whistle();
        const inv = security.buildInvigilationCase(secEvents.caughtBy, save.life, activeShift);
        if (security.heat >= 3) {
          renderSecurityCard(security.buildHearingCase(inv, save.life, rankTitle(save.xp)));
        } else {
          renderSecurityCard(inv);
        }
      }
      wildlife.update(dt, player, time / 1000);
      world.draw(player, view, time / 1000, dt, forceCamera);
      if (!forceCamera) world.adapt(elapsed * 1000);
      forceCamera = false;
      // Read the frame straight after rendering, while the drawing buffer still holds it.
      if (selfie && !selfie.captured && time >= selfie.shootAt) {
        selfie.captured = true;
        captureSelfie();
      }
      updateMarker();
    }
    if (selfie && time >= selfie.restoreAt) {
      selfie = null;
      view.targetOrbit = 0;
      view.targetPitch = 0;
    }
    updatePings(time);
    if (paused && !document.hidden) {
      network.tick(time, dt, player, riding ? { hostId: riding.hostId, seat: riding.seat } : null);
      syncRemoteStateAfterTick();
    }
    // The radar redraws at ~30 fps so it turns smoothly with the camera; the open full map at ~16 fps.
    if (time - lastMini > (isTouch() ? 50 : 33)) {
      lastMini = time;
      const state = mapState();
      map.render($('mini'), state);
      if (panel.open && activePanel === 'map' && time - lastFull > 60) {
        lastFull = time;
        map.stepAnimation(time);
        map.render($('full-map'), state);
        if (time - lastMap > 300) { lastMap = time; updateMapCard(); }
      }
    }
    if (waypoint?.trackId && time - lastTrack > 1000) {
      lastTrack = time;
      const live = livePeer(waypoint.trackId);
      if (!live) {
        say(waypoint.name + ' left the room. Tracking stopped.');
        waypoint = null;
        selectTarget();
      } else if (Math.hypot(live.pose.x - waypoint.x, live.pose.z - waypoint.z) > 6) {
        const [lng, lat] = unproject(live.pose.x, live.pose.z);
        waypoint = { ...waypoint, x: live.pose.x, z: live.pose.z, lng, lat };
        selectTarget();
      }
    }
    if (time - lastReadout > 105) {
      lastReadout = time;
      readout();
      updateTag(time);
      if (panel.open && activePanel === 'online' && time - lastMembers > 1000) renderMembers();
      updatePeerPrompt();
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
  $('destination').onchange = event => {
    const place = byId.get(event.target.value);
    if (place) selectOnMap({ kind: 'place', place, name: place.name, x: place.x, z: place.z }, true);
  };
  map.provider = () => (panel.open && activePanel === 'map' ? mapState() : null);
  map.attach({
    onSelect: hit => selectOnMap(hit),
    onActivate: hit => {
      selectOnMap(hit);
      if (hit && hit.kind !== 'self' && hit.kind !== 'outside') setWaypointFromSelection();
    },
    onPing: hit => {
      if (!hit || hit.kind === 'outside' || hit.kind === 'self') return;
      selectOnMap(hit);
      sendPing(hit);
    },
    onHover: (hit, clientX, clientY) => {
      const tip = $('map-tip');
      tip.hidden = !hit;
      if (!hit) return;
      const rect = $('map-wrap').getBoundingClientRect();
      tip.textContent = hit.name + (hit.kind === 'self' ? '' : ' · ' + displayDistance(Math.hypot(hit.x - player.x, hit.z - player.z)));
      tip.style.left = clientX - rect.left + 'px';
      tip.style.top = clientY - rect.top + 'px';
    }
  });
  $('map-zoom-in').onclick = () => map.zoomBy(1.7, undefined, undefined, true);
  $('map-zoom-out').onclick = () => map.zoomBy(1 / 1.7, undefined, undefined, true);
  $('map-center').onclick = () => map.flyTo(player.x, player.z);
  $('map-fit').onclick = () => map.fitAll();
  $('map-ping').onclick = () => sendPing(mapSelection);
  $('waypoint').onclick = setWaypointFromSelection;
  $('fast-travel').onclick = travelToSelection;
  $('photo-close').onclick = () => { $('photo-card').hidden = true; };

  for (const id of ['open-map', 'mini-open', 'm-map']) if ($(id)) $(id).onclick = () => openPanel('map');
  for (const id of ['open-life', 'open-life-card', 'm-life']) {
    if ($(id)) $(id).onclick = () => openPanel('life');
  }
  $('rp-hud').onclick = () => openPanel('life');
  $('rp-hud').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPanel('life'); } };
  if ($('rp-heat')) {
    $('rp-heat').onclick = e => { e.stopPropagation(); lifeTab = 'record'; openPanel('life'); };
  }
  for (const tabBtn of document.querySelectorAll('[data-lifetab]')) {
    tabBtn.onclick = () => { lifeTab = tabBtn.dataset.lifetab; renderLifePanel(); };
  }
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
    selectTarget();
    updateMapCard();
    say('Waypoint cleared');
  };
  $('join-room').onsubmit = async event => {
    event.preventDefault();
    const room = $('room-code').value.trim().toUpperCase();
    await joinRoomByCode(room, false, false);
  };
  for (const btn of document.querySelectorAll('[data-server]')) {
    btn.onclick = () => {
      joinRoomByCode(btn.dataset.server).catch(() => say('Could not switch server.'));
    };
  }
  if ($('auto-open-server')) {
    $('auto-open-server').onchange = e => {
      save.autoOpenServer = !!e.target.checked;
      persist();
      say(save.autoOpenServer ? 'Auto-join Open Campus Server enabled.' : 'Auto-join disabled.');
    };
  }
  if ($('passive-mode')) {
    $('passive-mode').onchange = e => {
      save.passive = !!e.target.checked;
      persist();
      updatePeerPrompt();
      say(save.passive ? 'Passive Mode ON (no PvP hits).' : 'Passive Mode OFF (campus brawls allowed!).');
    };
  }
  if ($('act-close')) $('act-close').onclick = closeActivity;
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
  if (identity.name) $('player-name').value = identity.name;
  const invitedRoom = new URLSearchParams(location.search).get('room')?.toUpperCase();
  if (/^[A-Z0-9-]{2,16}$/.test(invitedRoom || '')) $('room-code').value = invitedRoom;
  $('passport').onclick = () => openPanel('passport');
  $('circuit').onclick = () => openPanel('circuit');
  $('stop-circuit').onclick = cancelCourse;
  $('close-panel').onclick = () => panel.close();
  const moreMenu = $('more-menu');
  var touchLayoutRaf = 0;
  function syncTouchLayout() {
    const rootStyle = document.documentElement.style;
    if (!isTouch() || creatorOpen) {
      rootStyle.removeProperty('--hud-top');
      rootStyle.removeProperty('--speakers-top');
      rootStyle.removeProperty('--top-dock');
      return;
    }
    const barRect = document.querySelector('.toolbar')?.getBoundingClientRect();
    const hudTop = barRect && barRect.height ? Math.ceil(barRect.bottom + 8) : 54;
    rootStyle.setProperty('--hud-top', hudTop + 'px');
    const missionRect = $('mission')?.getBoundingClientRect();
    const speakersTop = Math.ceil(Math.max(hudTop + 34, missionRect && missionRect.height ? missionRect.bottom + 8 : hudTop + 36));
    rootStyle.setProperty('--speakers-top', speakersTop + 'px');
    const modeEl = document.querySelector('.mode-list');
    const modeClosed = modeEl && !modeEl.classList.contains('open') ? modeEl.getBoundingClientRect() : null;
    const locRect = document.querySelector('.location')?.getBoundingClientRect();
    const leftFloor = Math.ceil(Math.max(modeClosed?.height ? modeClosed.bottom + 8 : 0, locRect?.height ? locRect.bottom + 8 : 0));
    const topDock = window.innerWidth <= 760 ? Math.max(speakersTop, leftFloor) : speakersTop;
    rootStyle.setProperty('--top-dock', topDock + 'px');
  }
  function scheduleTouchLayout() {
    if (touchLayoutRaf) return;
    touchLayoutRaf = requestAnimationFrame(() => {
      touchLayoutRaf = 0;
      syncTouchLayout();
    });
  }
  const setMore = open => {
    if (open) closeTouchPopovers('more');
    moreMenu.hidden = !open;
    $('more').setAttribute('aria-expanded', String(open));
    scheduleTouchLayout();
  };
  function closeTouchPopovers(except = '') {
    const more = $('more-menu');
    const modesEl = document.querySelector('.mode-list');
    if (except !== 'more' && more && !more.hidden) {
      more.hidden = true;
      $('more').setAttribute('aria-expanded', 'false');
    }
    if (except !== 'emote' && !$('emote-bar').hidden) {
      $('emote-bar').hidden = true;
      $('toggle-emote').setAttribute('aria-pressed', 'false');
    }
    if (except !== 'voice' && !$('voice-dock').hidden) {
      $('voice-dock').hidden = true;
      $('voice-mode-btn')?.setAttribute('aria-expanded', 'false');
    }
    if (except !== 'chat' && isTouch() && chatVisible) {
      chatVisible = false;
      $('chat-dock').hidden = true;
      $('toggle-chat')?.setAttribute('aria-pressed', 'false');
    }
    if (except !== 'mode') modesEl?.classList.remove('open');
  }
  $('more').onclick = event => { event.stopPropagation(); setMore(moreMenu.hidden); };
  moreMenu.addEventListener('click', event => { if (event.target.closest('button') && event.target.closest('#sound') === null) setMore(false); });
  document.addEventListener('touchend', () => voice?.unlockPlayback(), { passive: true, capture: true });
  document.addEventListener('click', () => voice?.unlockPlayback(), true);
  document.addEventListener('pointerdown', event => {
    voice?.unlockPlayback();
    if (!moreMenu.hidden && !event.target.closest('.more-wrap')) setMore(false);
    if (!$('voice-dock').hidden && !event.target.closest('#voice-dock, #voice-mode-btn')) toggleVoiceDock(false);
    if (!$('emote-bar').hidden && !event.target.closest('#emote-bar, #toggle-emote')) toggleEmoteBar(false);
    if (isTouch() && chatVisible && !event.target.closest('#chat-dock, #toggle-chat')) toggleChat(false);
    scheduleTouchLayout();
  });
  setTimeout(() => document.querySelector('.key-help')?.classList.add('faded'), 25_000);
  $('camera').onclick = camera;
  $('light').onclick = changeLight;
  $('recover').onclick = recover;
  $('help-recover').onclick = () => { panel.close(); recover(); };
  $('customize').onclick = () => openCreator(false);
  $('toggle-emote').onclick = () => toggleEmoteBar();
  if ($('act-punch')) $('act-punch').onclick = () => triggerMelee('punch');
  if ($('act-kick')) $('act-kick').onclick = () => triggerMelee('kick');
  $('toggle-chat').onclick = () => {
    toggleChat();
    if (chatVisible) $('chat-input').focus();
  };
  let secureHopAt = -Infinity;
  const handleMicToggle = async () => {
    voice.unlockPlayback();
    if (!globalThis.isSecureContext && lanSecurePort && !voice.micTrack) {
      const secure = new URL(network.invite || location.href);
      secure.protocol = 'https:';
      secure.port = lanSecurePort;
      if (performance.now() - secureHopAt < 12_000) { location.href = secure.href; return; }
      secureHopAt = performance.now();
      say('The mic needs the secure page. Tap the mic again to switch, then accept the certificate warning.');
      return;
    }
    const ok = await voice.toggleMic();
    if (ok && !voice.effectivelyMuted && voice.mode === 'proximity' && network.peers.size > 0) {
      const dist = nearestVoiceDistance();
      if (Number.isFinite(dist) && dist >= 36) {
        say(`Mic live! Friends are ${Math.round(dist)} m away — tap 'Prox' for Room Radio.`);
      }
    }
  };
  $('toggle-voice').onclick = handleMicToggle;
  $('voice-mode-btn').onclick = event => { event.stopPropagation(); voice.unlockPlayback(); toggleVoiceDock(); };
  $('voice-dock-close').onclick = () => toggleVoiceDock(false);
  for (const pill of document.querySelectorAll('[data-vmode]')) {
    pill.onclick = () => voice.setMode(pill.dataset.vmode);
  }
  for (const pill of document.querySelectorAll('[data-vptt]')) {
    pill.onclick = () => voice.setPtt(pill.dataset.vptt === 'ptt');
  }
  $('voice-vol').oninput = event => voice.setMasterVolume(event.target.value);
  $('voice-mic-select').onchange = event => voice.setMicDevice(event.target.value);
  $('voice-deafen').onchange = event => voice.setDeafened(event.target.checked);
  updateVoiceUi();
  for (const btn of document.querySelectorAll('#store-filters [data-cat]')) {
    btn.onclick = () => { activeStoreCategory = btn.dataset.cat; renderStorePanel(); };
  }
  for (const btn of document.querySelectorAll('#emote-bar [data-emote]')) {
    btn.onclick = () => (btn.dataset.emote === 'selfie' ? startSelfie() : triggerEmote(btn.dataset.emote));
  }
  $('chat-form').onsubmit = async event => {
    event.preventDefault();
    const input = $('chat-input');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    await network.sendChat(text).catch(() => say('Unable to send chat right now.'));
    input.blur();
    toggleChat(false);
    peekChat();
  };
  if (isTouch()) $('chat-input').placeholder = 'Say something…';
  for (const btn of document.querySelectorAll('#chat-quick [data-quick]')) {
    btn.onclick = () => network.sendChat(btn.dataset.quick).catch(() => {});
  }

  let draftProfile = normalizeProfile(identity.profile);
  function renderCreatorControls() {
    for (const btn of document.querySelectorAll('[data-gender]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.gender === draftProfile.gender));
    }
    const labels = outfitLabels[draftProfile.gender];
    for (const btn of document.querySelectorAll('[data-outfit]')) {
      btn.textContent = labels[btn.dataset.outfit] || btn.dataset.outfit;
      btn.setAttribute('aria-pressed', String(btn.dataset.outfit === draftProfile.outfit));
    }
    const bottomList = $('bottom-list');
    bottomList.replaceChildren();
    const bottoms = draftProfile.gender === 'girl' ? characterOptions.girlBottoms : characterOptions.boyBottoms;
    if (!bottoms.includes(draftProfile.bottomStyle)) draftProfile.bottomStyle = bottoms[0];
    for (const style of bottoms) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill';
      btn.textContent = bottomNames[style] || style;
      btn.setAttribute('aria-pressed', String(style === draftProfile.bottomStyle));
      btn.onclick = () => { draftProfile.bottomStyle = style; applyDraft(); };
      bottomList.append(btn);
    }
    for (const btn of document.querySelectorAll('[data-eyewear]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.eyewear === draftProfile.eyewear));
    }
    const beardGroup = $('beard-group');
    if (beardGroup) {
      beardGroup.hidden = draftProfile.gender !== 'boy';
      for (const btn of beardGroup.querySelectorAll('[data-beard]')) {
        btn.setAttribute('aria-pressed', String(btn.dataset.beard === (draftProfile.beard || 'none')));
      }
    }
    const hairList = $('hair-list');
    hairList.replaceChildren();
    const styles = draftProfile.gender === 'girl' ? characterOptions.girlHair : characterOptions.boyHair;
    if (!styles.includes(draftProfile.hairStyle)) draftProfile.hairStyle = styles[0];
    for (const style of styles) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill';
      btn.textContent = hairNames[style] || style;
      btn.setAttribute('aria-pressed', String(style === draftProfile.hairStyle));
      btn.onclick = () => { draftProfile.hairStyle = style; applyDraft(); };
      hairList.append(btn);
    }
    const buildSwatches = (hostId, colors, key) => {
      const host = $(hostId);
      host.replaceChildren();
      for (const hex of colors) {
        const swatch = document.createElement('button');
        swatch.type = 'button';
        swatch.className = 'swatch';
        swatch.style.background = hexCss(hex);
        swatch.setAttribute('aria-label', hexCss(hex));
        swatch.setAttribute('aria-pressed', String(draftProfile[key] === hex));
        swatch.onclick = () => { draftProfile[key] = hex; applyDraft(); };
        host.append(swatch);
      }
    };
    buildSwatches('top-colors', characterOptions.topColors, 'top');
    buildSwatches('bottom-colors', characterOptions.bottomColors, 'bottom');
    buildSwatches('hair-colors', characterOptions.hairColors, 'hairColor');
    buildSwatches('skin-colors', characterOptions.skinColors, 'skin');
  }

  function applyDraft() {
    draftProfile = normalizeProfile(draftProfile);
    player.setProfile(draftProfile);
    renderCreatorControls();
  }

  function openCreator(initial = false) {
    if (trial) { say('End the time trial before changing character.'); return; }
    rpDirector.clear();
    if (fleet.current) {
      if (Math.abs(player.speed) > 1.1) { say('Slow down before customizing.'); return; }
      fleet.exit(player);
      afterVehicleChange();
    }
    releaseLook();
    resetInput();
    firstStart = initial;
    creatorOpen = true;
    previewOrbit = .32;
    draftProfile = normalizeProfile(identity.profile);
    $('creator-name').value = identity.name || '';
    $('creator-close').hidden = initial;
    $('creator-start').textContent = initial ? 'Enter Campus' : 'Save Look';
    $('creator').hidden = false;
    main.classList.add('creating');
    applyDraft();
    // On a phone, focusing the name would throw the keyboard over the character preview.
    if (!isTouch()) setTimeout(() => $('creator-name').focus(), 40);
  }

  // Centre the preview character in the open space beside the setup card; a card along the bottom
  // (phones held upright) leaves it centred as usual.
  function previewFocus() {
    const card = $('creator-form').getBoundingClientRect();
    const width = canvas.clientWidth || innerWidth;
    if (!card.width || card.right > width * .8) return null;
    return (card.right + width) / width - 1;
  }

  function closeCreator() {
    creatorOpen = false;
    $('creator').hidden = true;
    main.classList.remove('creating');
    forceCamera = true;
    resetLook(true);
  }

  for (const btn of document.querySelectorAll('[data-gender]')) {
    btn.onclick = () => {
      const g = btn.dataset.gender;
      if (draftProfile.gender !== g) {
        draftProfile = defaultProfile(g);
      }
      applyDraft();
    };
  }
  for (const btn of document.querySelectorAll('[data-outfit]')) {
    btn.onclick = () => { draftProfile.outfit = btn.dataset.outfit; applyDraft(); };
  }
  for (const btn of document.querySelectorAll('[data-eyewear]')) {
    btn.onclick = () => { draftProfile.eyewear = btn.dataset.eyewear; applyDraft(); };
  }
  for (const btn of document.querySelectorAll('[data-beard]')) {
    btn.onclick = () => { draftProfile.beard = btn.dataset.beard; applyDraft(); };
  }
  $('creator-random').onclick = () => {
    draftProfile = randomProfile(draftProfile.gender);
    applyDraft();
  };
  $('creator-close').onclick = () => {
    player.setProfile(activeShift?.uniformProfile || identity.profile);
    closeCreator();
    scheduleTouchLayout();
  };
  $('creator-form').onsubmit = event => {
    event.preventDefault();
    const chosenName = $('creator-name').value.trim().slice(0, 18) || 'Explorer';
    identity = { name: chosenName, profile: normalizeProfile(draftProfile) };
    if (activeShift?.uniformProfile) activeShift.uniformProfile = null;
    player.setProfile(identity.profile);
    $('player-name').value = chosenName;
    syncProfileToNetwork(identity.profile);
    try {
      localStorage.setItem('iitj-campus-drive-name', chosenName);
      localStorage.setItem(profileKey, JSON.stringify(identity));
    } catch {}
    const wasFirst = firstStart;
    voice?.unlockPlayback();
    if (!soundMutedByUser && !audio.enabled) audio.toggle().then(() => syncSoundUi()).catch(() => {});
    closeCreator();
    scheduleTouchLayout();
    updateRpHud();
    say('Welcome to IITJ, ' + chosenName + '!');
    if (wasFirst && isTouch()) {
      if (innerHeight > innerWidth) setTimeout(() => say('Tip: turn your phone sideways for a wider view'), 3400);
    }
    if (wasFirst) {
      const targetRoom = invitedRoom || (save.autoOpenServer ? ($('room-code').value.trim().toUpperCase() || 'CAMPUS') : '');
      if (targetRoom && !network.session) {
        if (invitedRoom) say('Connecting to room ' + targetRoom + '…');
        joinRoomByCode(targetRoom, !invitedRoom, !!invitedRoom).then(() => {
          if (invitedRoom && !network.session) openPanel('online');
        }).catch(() => {
          if (invitedRoom) openPanel('online');
        });
      }
    }
  };
  let soundMutedByUser = false;
  function syncSoundUi(enabled = audio.enabled) {
    $('sound').setAttribute('aria-pressed', String(enabled));
    $('sound').setAttribute('aria-label', enabled ? 'Mute game audio' : 'Enable game audio');
    $('sound').innerHTML = vectorIcon(enabled ? 'sound' : 'mute') + '<span>' + (enabled ? 'Sound on' : 'Sound off') + '</span>';
  }
  $('sound').onclick = async () => {
    try {
      const enabled = await audio.toggle();
      soundMutedByUser = !enabled;
      syncSoundUi(enabled);
    } catch { say('Game audio is unavailable in this browser.'); }
  };
  $('ride-action').onclick = () => interactWithVehicle();
  // On touch the vehicle picker shows only the current mode; a tap opens the full row.
  const modeList = document.querySelector('.mode-list');
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.onclick = () => {
      if (isTouch() && !modeList.classList.contains('open')) {
        closeTouchPopovers('mode');
        modeList.classList.add('open');
        return;
      }
      modeList.classList.remove('open');
      chooseTransport(button.dataset.mode);
      scheduleTouchLayout();
    };
  }
  document.addEventListener('pointerdown', event => {
    if (modeList.classList.contains('open') && !event.target.closest('.mode-list')) modeList.classList.remove('open');
  });
  if (typeof ResizeObserver !== 'undefined') {
    const hudObserver = new ResizeObserver(scheduleTouchLayout);
    for (const el of [document.querySelector('.toolbar'), $('mission'), modeList, document.querySelector('.location')]) {
      if (el) hudObserver.observe(el);
    }
  }
  for (const button of document.querySelectorAll('[data-hold]')) {
    button.onpointerdown = event => {
      try { button.setPointerCapture(event.pointerId); } catch {}
      touches.set(event.pointerId, button.dataset.hold);
      button.classList.add('held');
      navigator.vibrate?.(8);
      event.preventDefault();
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, event => {
        touches.delete(event.pointerId);
        if (![...touches.values()].includes(button.dataset.hold)) button.classList.remove('held');
      });
    }
  }
  $('t-cam').onclick = camera;
  $('t-sprint').onclick = () => setSprint(!sprint);

  // Floating joystick: the base jumps to wherever the thumb lands in the left-hand zone.
  const stickZone = $('stick-zone'), stickBase = $('stick'), stickKnob = $('stick-knob');
  const STICK_RADIUS = 52, DEAD_ZONE = .14;
  let stickOrigin = null;
  stickZone.addEventListener('pointerdown', event => {
    if (stick.id !== null || panel.open || creatorOpen) return;
    event.preventDefault();
    try { stickZone.setPointerCapture(event.pointerId); } catch {}
    const rect = stickZone.getBoundingClientRect();
    // Keep the whole base on screen even when the thumb lands near an edge.
    const x = clamp(event.clientX - rect.left, 64, rect.width - 20);
    const y = clamp(event.clientY - rect.top, 20, rect.height - 64);
    stickOrigin = { x: rect.left + x, y: rect.top + y };
    stick.id = event.pointerId;
    stickBase.style.left = x + 'px';
    stickBase.style.top = y + 'px';
    stickBase.classList.add('active');
    moveStick(event);
  });
  function moveStick(event) {
    let dx = event.clientX - stickOrigin.x, dy = event.clientY - stickOrigin.y;
    if (player.mode !== 'walk') dy = 0;
    const length = Math.hypot(dx, dy);
    if (length > STICK_RADIUS) { dx *= STICK_RADIUS / length; dy *= STICK_RADIUS / length; }
    stickKnob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
    // Rescale past the dead zone so small, deliberate pushes still give fine control.
    const amount = Math.min(1, length / STICK_RADIUS);
    const live = amount < DEAD_ZONE ? 0 : (amount - DEAD_ZONE) / (1 - DEAD_ZONE);
    const scale = length > 0 ? live / Math.min(length, STICK_RADIUS) : 0;
    stick.x = dx * scale;
    stick.y = dy * scale;
  }
  stickZone.addEventListener('pointermove', event => {
    if (event.pointerId === stick.id) moveStick(event);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stickZone.addEventListener(type, event => { if (event.pointerId === stick.id) releaseStick(); });
  }
  for (const element of [stickZone, document.querySelector('.touch-pad'), $('combat-pad')].filter(Boolean)) {
    element.addEventListener('contextmenu', event => event.preventDefault());
  }

  // A tap from a second finger (say, the right thumb while the left one steers) does not always
  // produce a click, so fire it from pointerup for HUD buttons and ignore any duplicate click that follows.
  const secondTaps = new Map();
  let echo = null;
  const hudButton = target => target.closest?.('button:not([data-hold]), a.action');
  document.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || event.isPrimary) return;
    const button = hudButton(event.target);
    if (button && !button.closest('dialog')) secondTaps.set(event.pointerId, { button, x: event.clientX, y: event.clientY });
  }, true);
  document.addEventListener('pointerup', event => {
    const tap = secondTaps.get(event.pointerId);
    secondTaps.delete(event.pointerId);
    if (!tap || hudButton(event.target) !== tap.button || tap.button.disabled) return;
    if (Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 24) return;
    tap.button.click();
    echo = { button: tap.button, until: performance.now() + 500 };
  }, true);
  document.addEventListener('pointercancel', event => secondTaps.delete(event.pointerId), true);
  document.addEventListener('click', event => {
    if (!echo || performance.now() > echo.until || event.isTrusted === false) return;
    if (hudButton(event.target) === echo.button) { echo = null; event.stopPropagation(); event.preventDefault(); }
  }, true);

  // Touch-only menu items standing in for the desktop objective card and key shortcuts.
  $('m-passport').onclick = () => openPanel('passport');
  $('m-circuit').onclick = () => openPanel('circuit');
  $('m-recover').onclick = recover;
  $('t-recover').onclick = () => {
    $('t-recover').hidden = true;
    stuckAt = null;
    recover();
  };
  const fullscreenTarget = document.documentElement;
  const canFullscreen = !!(fullscreenTarget.requestFullscreen || fullscreenTarget.webkitRequestFullscreen);
  const inFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  function setFullscreen(on) {
    try {
      const request = on
        ? (fullscreenTarget.requestFullscreen || fullscreenTarget.webkitRequestFullscreen).call(fullscreenTarget, { navigationUI: 'hide' })
        : (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      request?.catch?.(() => {});
    } catch {}
  }
  // Entering full screen makes the browser show its own "swipe to exit" notice along the bottom for a few
  // seconds; a page cannot hide it. The game never goes full screen by itself, and when the player picks
  // it the bottom controls lift clear of the notice until it has gone.
  let noticeTimer = 0;
  const syncFullscreenItem = () => {
    $('m-fullscreen').querySelector('span').textContent = inFullscreen() ? 'Exit full screen' : 'Full screen';
    clearTimeout(noticeTimer);
    rootClass.toggle('fs-notice', inFullscreen() && isTouch());
    if (inFullscreen()) noticeTimer = setTimeout(() => rootClass.remove('fs-notice'), 6000);
  };
  $('m-fullscreen').hidden = !canFullscreen;
  $('m-fullscreen').onclick = () => setFullscreen(!inFullscreen());
  document.addEventListener('fullscreenchange', syncFullscreenItem);
  document.addEventListener('webkitfullscreenchange', syncFullscreenItem);
  function pointerPosition(event) {
    return { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  const fingers = new Map();
  let pinch = null;
  const pitchRange = () => view.type === 'first' ? [-1.4, 1.4] : [-.32, 1.05];
  const lookLocked = () => document.pointerLockElement === canvas;

  // Turn the camera by an angle delta (radians). Yaw is unbounded, so the view wraps a full 360°.
  function applyLook(yawDelta, pitchDelta) {
    const [minPitch, maxPitch] = pitchRange();
    view.targetOrbit = turnTo(0, view.targetOrbit + yawDelta);
    view.targetPitch = clamp(view.targetPitch + pitchDelta, minPitch, maxPitch);
    view.lastLook = performance.now();
  }

  function requestLook() {
    if (lookLocked() || !canvas.requestPointerLock) return;
    try {
      // Raw (unaccelerated) mouse deltas where supported; fall back to the plain request.
      const request = canvas.requestPointerLock({ unadjustedMovement: true });
      if (request?.catch) request.catch(() => { try { canvas.requestPointerLock()?.catch?.(() => {}); } catch {} });
    } catch {
      try { canvas.requestPointerLock(); } catch {}
    }
  }

  function capturePointer(id) {
    try { canvas.setPointerCapture(id); } catch {}
  }

  function releaseLook() {
    if (lookLocked()) document.exitPointerLock();
  }

  document.addEventListener('pointerlockchange', () => {
    const locked = lookLocked();
    document.body.classList.toggle('look-locked', locked);
    if (!locked) lookReleasedAt = performance.now();
    if (locked) {
      drag = null;
      if (!lookHintShown) { lookHintShown = true; say('Mouse look on · Esc frees the cursor'); }
    }
  });
  document.addEventListener('pointerlockerror', () => {
    if (!lookHintShown) { lookHintShown = true; say('Hold the mouse button and drag to look around'); }
  });
  document.addEventListener('focusin', event => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement ||
      event.target instanceof HTMLSelectElement) releaseLook();
  });

  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.onpointerdown = event => {
    if (creatorOpen && event.button === 0) {
      creatorDrag = pointerPosition(event);
      capturePointer(event.pointerId);
      return;
    }
    if (panel.open) return;
    if (event.pointerType === 'mouse') {
      if (drag) return;
      if (lookLocked()) return;
      if (event.button !== 0 && event.button !== 2) return;
      // Click captures the mouse for free 360° look; dragging works too if the browser refuses the lock.
      // Start the drag and capture first: capture throws once a lock request is pending.
      drag = { ...pointerPosition(event), mouse: true };
      capturePointer(event.pointerId);
      requestLook();
      return;
    }
    if (event.button !== 0) return;
    fingers.set(event.pointerId, pointerPosition(event));
    capturePointer(event.pointerId);
    if (fingers.size === 2) {
      // Two fingers on the view: pinch to zoom instead of looking around.
      const [a, b] = [...fingers.values()];
      pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y) };
      drag = null;
      return;
    }
    if (drag || pinch) return;
    drag = pointerPosition(event);
  };
  canvas.onpointermove = event => {
    if (creatorOpen) {
      if (!creatorDrag || creatorDrag.id !== event.pointerId) return;
      const next = pointerPosition(event);
      previewOrbit -= (next.x - creatorDrag.x) * .009;
      creatorDrag = next;
      return;
    }
    if (panel.open) return;
    const mouse = event.pointerType === 'mouse';
    const invert = look.invertY ? -1 : 1;
    if (mouse) {
      if (!lookLocked() && !(drag && drag.id === event.pointerId)) return;
      if (!lookLocked() && !(event.buttons & 3)) { drag = null; return; }
      // Locked: raw movement deltas. Dragging unlocked: cursor position deltas, which every browser reports reliably.
      const locked = lookLocked();
      let mx = locked ? event.movementX || 0 : event.clientX - drag.x;
      let my = locked ? event.movementY || 0 : event.clientY - drag.y;
      if (!mx && !my) return;
      // Guard against occasional bogus spikes some browsers emit right after locking.
      mx = clamp(mx, -260, 260);
      my = clamp(my, -260, 260);
      const rate = .0024 * look.sensitivity;
      applyLook(mx * rate, my * rate * invert);
      if (drag) drag = { ...drag, x: event.clientX, y: event.clientY };
      return;
    }
    if (fingers.has(event.pointerId)) fingers.set(event.pointerId, pointerPosition(event));
    if (pinch && fingers.size === 2) {
      const [a, b] = [...fingers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.distance > 20 && distance > 20 && view.type !== 'first') {
        view.targetZoom = clamp(view.targetZoom * pinch.distance / distance, .55, 2.4);
      }
      pinch.distance = distance;
      return;
    }
    if (!drag || drag.id !== event.pointerId) return;
    const next = pointerPosition(event);
    const dx = clamp(next.x - drag.x, -120, 120), dy = clamp(next.y - drag.y, -120, 120);
    drag = next;
    if (!dx && !dy) return;
    const rate = .0058 * look.sensitivity;
    applyLook(-dx * rate, -dy * rate * .8 * invert);
  };
  function endDrag(event) {
    if (creatorDrag?.id === event.pointerId) creatorDrag = null;
    if (drag?.id === event.pointerId) drag = null;
    if (!fingers.delete(event.pointerId)) return;
    if (fingers.size < 2) pinch = null;
    // Lifting one finger of a pinch carries on as a look drag with the other.
    if (fingers.size === 1 && !drag) {
      const [[id, at]] = fingers;
      drag = { id, x: at.x, y: at.y };
    }
  }
  canvas.onpointerup = endDrag;
  canvas.onpointercancel = endDrag;
  // A pointer-lock request can drop capture mid-click; mouse drags end on button release instead.
  canvas.onlostpointercapture = event => { if (event.pointerType !== 'mouse') endDrag(event); };
  canvas.addEventListener('wheel', event => {
    if (creatorOpen || panel.open) return;
    event.preventDefault();
    if (view.type === 'first') return;
    const step = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 400 : event.deltaY;
    view.targetZoom = clamp(view.targetZoom * Math.exp(clamp(step, -240, 240) * .0012), .55, 2.4);
  }, { passive: false });

  const sensitivityInput = $('look-sensitivity'), invertInput = $('look-invert');
  const showSensitivity = () => { $('look-sensitivity-value').textContent = look.sensitivity.toFixed(2) + '×'; };
  sensitivityInput.value = String(look.sensitivity);
  invertInput.checked = look.invertY;
  showSensitivity();
  sensitivityInput.oninput = () => {
    look.sensitivity = clamp(Number(sensitivityInput.value) || 1, .25, 3);
    showSensitivity();
    saveLook();
  };
  invertInput.onchange = () => { look.invertY = invertInput.checked; saveLook(); };
  const steeringInput = $('steer-sensitivity');
  const showSteering = () => { $('steer-sensitivity-value').textContent = look.steering.toFixed(2) + '×'; };
  steeringInput.value = String(look.steering);
  showSteering();
  steeringInput.oninput = () => {
    look.steering = clamp(Number(steeringInput.value) || 1, .5, 1.6);
    showSteering();
    saveLook();
  };
  $('world').addEventListener('webglcontextlost', event => {
    event.preventDefault();
    contextLost = true;
    $('loading').hidden = false;
    $('load-message').textContent = 'The browser lost the 3D connection. Reload to continue.';
    $('retry').hidden = false;
  });
  window.addEventListener('keydown', event => {
    voice?.unlockPlayback();
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const { code } = event;
    if (code === 'Escape' && creatorOpen && !firstStart) {
      player.setProfile(identity.profile);
      closeCreator();
      event.preventDefault();
      return;
    }
    if (panel.open && activePanel === 'map' && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)) {
      const pan = 110 * map.full.width / Math.max(1, map.full.clientWidth);
      const onButton = event.target instanceof HTMLButtonElement;
      const zoomIn = () => map.zoomBy(1.6, undefined, undefined, true);
      const zoomOut = () => map.zoomBy(1 / 1.6, undefined, undefined, true);
      const mapKeys = {
        Equal: zoomIn, NumpadAdd: zoomIn, Minus: zoomOut, NumpadSubtract: zoomOut, KeyE: zoomIn, KeyQ: zoomOut,
        ArrowUp: () => map.panBy(0, pan), KeyW: () => map.panBy(0, pan), ArrowDown: () => map.panBy(0, -pan), KeyS: () => map.panBy(0, -pan),
        ArrowLeft: () => map.panBy(pan, 0), KeyA: () => map.panBy(pan, 0), ArrowRight: () => map.panBy(-pan, 0), KeyD: () => map.panBy(-pan, 0),
        KeyC: () => map.flyTo(player.x, player.z), KeyF: () => map.fitAll(), KeyM: () => panel.close(),
        KeyP: () => sendPing(mapSelection), KeyX: () => $('clear-waypoint').hidden || $('clear-waypoint').click(),
        Enter: () => { if (!onButton) setWaypointFromSelection(); }
      };
      if (mapKeys[code] && !(onButton && (code === 'Enter' || code === 'Space'))) {
        mapKeys[code]();
        event.preventDefault();
        return;
      }
    }
    if (activeSecurityCase) {
      if ((activeSecurityCase.stage === 'verdict' || activeSecurityCase.stage === 'busted') && (code === 'Escape' || code === 'Enter')) {
        closeSecurityCard();
        event.preventDefault();
      }
      return;
    }
    if (panel.open || creatorOpen) return;
    if (rpDirector.blocking) {
      if (code === 'Space' || code === 'Enter' || code === 'Escape') {
        rpDirector.skip();
        updateStorePrompt();
        event.preventDefault();
      }
      return;
    }
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement ||
      event.target instanceof HTMLSelectElement) {
      if (code === 'Escape') event.target.blur();
      return;
    }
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
      Enter: () => interactWithVehicle(), NumpadEnter: () => interactWithVehicle(),
      KeyE: () => { if (!triggerBuildingOrStoreAction()) interactWithVehicle(); },
      Digit1: () => chooseTransport('walk'), Digit2: () => chooseTransport('cycle'),
      Digit3: () => chooseTransport('scooter'), Digit4: () => chooseTransport('car'),
      KeyM: () => openPanel('map'), KeyL: () => openPanel('life'), KeyG: () => openPanel('online'), KeyH: () => openPanel('help'),
      KeyB: () => openStorePanel(), KeyP: () => openCreator(false), KeyQ: () => toggleEmoteBar(),
      KeyY: () => { if (network.session) { toggleChat(true); $('chat-input').focus(); } else openPanel('online'); },
      KeyZ: () => {
        if (!network.session) { openPanel('online'); return; }
        voice.unlockPlayback();
        if (voice.ptt) voice.setPttHeld(true);
        else handleMicToggle();
      },
      Slash: () => { if (network.session) { toggleChat(true); $('chat-input').focus(); } },
      KeyF: () => { if (!triggerPrimaryPeerAction()) say('Walk closer to another player to interact.'); },
      KeyJ: () => triggerMelee('punch'),
      KeyK: () => triggerMelee('kick'),
      KeyC: camera, KeyT: changeLight, KeyR: recover,
      Escape: () => {
        if (!$('voice-dock').hidden) { toggleVoiceDock(false); return; }
        if (activeActivity) { closeActivity(); return; }
        if (peerMenuFor) { peerMenuFor = ''; updatePeerPrompt(); return; }
        if (performance.now() - lookReleasedAt > 250) resetLook(false);
      },
      KeyV: () => resetLook(false)
    };
    if (actions[code]) { actions[code](); event.preventDefault(); }
  });
  window.addEventListener('keyup', event => {
    held.delete(event.code);
    if (event.code === 'KeyZ' && voice.ptt) voice.setPttHeld(false);
  });
  window.addEventListener('blur', resetInput);
  window.addEventListener('pagehide', () => { voice?.destroy(); persist(); network.leave(false); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { resetInput(); persist(); }
    else voice?.unlockPlayback();
  });
  window.addEventListener('resize', () => { world.resize(); redrawMaps(); scheduleTouchLayout(); });
  panel.addEventListener('close', () => {
    activePanel = '';
    panel.classList.remove('wide');
    $('map-tip').hidden = true;
    resetInput();
  });
  panel.addEventListener('click', event => {
    if (event.target !== panel) return;
    const rect = panel.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) panel.close();
  });

  selectTarget();
  syncTouchLayout();
  world.setDayPhase(dayPhaseNow());
  fleet.update(player);
  students.update(0, player, world.night);
  security.update(0, player, { paused: true }, 0);
  // Compile every shader now, while the loading screen is up, instead of hitching mid-drive the first
  // time a far-off building or material comes into view.
  try { world.renderer.compile(world.scene, world.camera); } catch {}
  world.draw(player, view, 0, .016, true);
  readout();
  $('loading').hidden = true;
  openCreator(true);
  shownAt = performance.now();
  requestAnimationFrame(frame);
}

$('retry').onclick = () => location.reload();
start().catch(error => {
  console.error(error);
  $('load-message').textContent = error.message === blockedMessage ? blockedMessage : 'Campus data could not load. Try reloading the game.';
  $('retry').hidden = false;
});