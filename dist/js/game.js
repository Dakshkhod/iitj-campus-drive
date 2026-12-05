import { Wildlife } from './animals.js';
import { Campus } from './campus.js';
import { clamp, heading, project, turnTo, unproject } from './geo.js';
import { CampusMap } from './minimap.js';
import { createBubbleSprite, Multiplayer, seatOffset } from './multiplayer.js';

const $ = id => document.getElementById(id);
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

  const [{ World, lighting }, { Player, modes, characterOptions, defaultProfile, normalizeProfile, randomProfile },
    { StreetFleet, travelIcons }, { Students }, data, details, models, meshes] = await Promise.all([
    import('./scene.js'), import('./player.js'), import('./street.js'), import('./students.js'),
    loadFile('data/campus.json'), loadFile('data/campus-details.json'),
    loadFile('data/models.json'), loadFile('data/models.bin', 'arrayBuffer')
  ]);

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
  const campus = new Campus(data, details);
  const home = campus.spawn({ x: -39, z: 449 }, 'car', 0);
  const world = new World(canvas, context, campus, models, meshes);
  const fleet = new StreetFleet(world.scene, campus, home);
  const player = new Player(world.scene, fleet.startOnFoot(home), identity.profile);
  const students = new Students(world.scene, campus, home);
  const wildlife = new Wildlife(world.scene, campus);
  // Local development only: a handle for inspecting the running game from the console.
  if (['127.0.0.1', 'localhost'].includes(location.hostname)) globalThis.__campusDebug = { player, wildlife, world, campus };
  player.obstacleAt = (x, z, radius) => !campus.activeInterior &&
    (fleet.collides(x, z, radius) || students.collides(x, z, radius) || world.roadside.collides(x, z, radius) || world.boundary.collides(x, z, radius));
  const map = new CampusMap(campus, $('mini'), $('full-map'));
  const audio = new DriveAudio();
  const network = new Multiplayer(world.scene, Player, updateRoom, {
    onChat: msg => handleChat(msg),
    onInteraction: evt => handleInteraction(evt)
  });
  const save = readProgress();
  const validStamps = new Set(campus.destinations.map(place => place.id));
  for (const id of save.stamps) if (!validStamps.has(id)) save.stamps.delete(id);
  const panel = $('panel');
  const held = new Set();
  const touches = new Map();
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
  let waypoint = null, selected = null, target = null, route = [], trial = null, lightIndex = 0;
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
  let creatorOpen = false, firstStart = true, previewOrbit = .32, creatorDrag = null;
  let riding = null, pendingInvite = null, peerRace = null, lastPeerUi = '';
  let selfBubble = null, selfBubbleUntil = 0, emoteResetTimer = 0;
  let chatVisible = false, roomWelcomed = false;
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
    if (riding) { stopRiding(); return; }
    if (fleet.current) {
      if (Math.abs(player.speed) > 1.1) { say('Brake before getting out.'); return; }
      if (!fleet.exit(player)) { say('Move the vehicle to clear the doors.'); return; }
      afterVehicleChange();
      return;
    }
    const available = fleet.nearby(player, preferredMode);
    if (!available) {
      if (player.mode === 'walk') {
        if (campus.activeInterior) {
          if (campus.interiors.nearExitDoor(campus.activeInterior, player.x, player.z) || !campus.activeInterior.items) {
            exitBuildingPortal();
            return;
          }
          openStorePanel(campus.activeInterior);
          return;
        }
        const openHit = campus.interiors?.nearbyOpenVenue(player.x, player.z);
        if (openHit) { openStorePanel(openHit.venue); return; }
        const storeHit = campus.shamiyana?.nearestStore(player.x, player.z, 4.2, player.elevation);
        if (storeHit) { openStorePanel(storeHit.store); return; }
        const portalHit = campus.interiors?.nearbyPortal(player.x, player.z);
        if (portalHit) { enterBuildingPortal(portalHit.portal); return; }
      }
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
    say('Entered ' + portal.name + ' · Walk around or press E at door to exit');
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
    button.hidden = !available || !!trial;
    if (!available || text === lastRideLabel) return;
    lastRideLabel = text;
    button.setAttribute('aria-label', text);
    button.innerHTML = vectorIcon(travelIcons[available.mode]) + '<span></span><kbd>Enter</kbd>';
    button.querySelector('span').textContent = text;
  }

  function updateStorePrompt() {
    const button = $('store-action');
    if (trial || riding || player.mode !== 'walk') {
      button.hidden = true;
      lastStoreLabel = '';
      return;
    }
    if (campus.activeInterior) {
      const portal = campus.activeInterior;
      const atDoor = campus.interiors.nearExitDoor(portal, player.x, player.z);
      const canOrder = !!portal.items && !atDoor;
      const keyHint = 'E';
      const text = canOrder ? 'Order · ' + portal.name : 'Exit ' + portal.name;
      const label = text + ':' + keyHint;
      button.hidden = false;
      button.onclick = () => canOrder ? openStorePanel(portal) : exitBuildingPortal();
      if (label === lastStoreLabel) return;
      lastStoreLabel = label;
      button.setAttribute('aria-label', text);
      button.innerHTML = vectorIcon(canOrder ? 'cup' : 'pin') + '<span></span><kbd>E</kbd>';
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
    $('store-order-status').textContent = recentOrder
      ? 'Last order: ' + recentOrder.item + ' from ' + recentOrder.store + ' (₹' + recentOrder.price + ')'
      : canServeHere ? 'Order tea, coffee, or snacks and stroll around while holding it!'
        : 'Walk up to this store counter to order fresh.';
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
    recentOrder = { store: store.name, item: item.name, price: item.price };
    panel.close();
    audio.chime();
    triggerEmote(item.prop || 'tea', 32000);
    const bubbleText = (item.prop === 'tea' ? 'Sipping ' : item.prop === 'coffee' ? 'Enjoying ' : 'Grabbed ') + item.name + '!';
    showSelfBubble(bubbleText);
    say('Ordered ' + item.name + ' at ' + store.name + ' · ₹' + item.price);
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
    releaseLook();
    resetInput();
    const names = { map: 'Campus map', passport: 'Campus passport', circuit: 'Time trials', online: 'Multiplayer rooms', store: 'Shamiyana Institute Café', help: 'Game controls' };
    for (const id of Object.keys(names)) $(id + '-panel').hidden = id !== kind;
    activePanel = kind;
    $('panel-title').textContent = names[kind];
    if (kind === 'passport') fillPassport();
    if (kind === 'circuit') fillCourses();
    if (kind === 'store') renderStorePanel();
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
    const canOnline = local || typeof WebSocket !== 'undefined' || typeof BroadcastChannel !== 'undefined';
    $('lan-setup').hidden = local;
    $('lan-guide').hidden = !local;
    $('join-room').hidden = !canOnline;
  }

  function updateRoom(error) {
    const { session, status, peers } = network;
    const online = status === 'online';
    const count = peers.size + (online ? 1 : 0);
    $('online').setAttribute('aria-pressed', String(online));
    $('online-count').hidden = !online;
    $('online-count').textContent = count;
    $('toggle-chat').hidden = !session;
    if (!session) {
      chatVisible = false;
      roomWelcomed = false;
      $('chat-dock').hidden = true;
      $('toggle-chat').setAttribute('aria-pressed', 'false');
      if (riding) stopRiding(false);
    } else if (!roomWelcomed) {
      roomWelcomed = true;
      chatVisible = true;
      $('chat-dock').hidden = false;
      $('toggle-chat').setAttribute('aria-pressed', 'true');
      $('chat-log').replaceChildren();
      addChatLine('', 'Joined ' + session.room + '. Press Y to chat or F near players to interact!', true);
    }
    $('active-room').hidden = !session;
    $('join-submit').disabled = status === 'joining';
    $('join-submit').textContent = status === 'joining' ? 'Joining…' : session ? 'Switch rooms' : 'Join room';
    const modeTag = network.transport === 'cloud' ? ' (online)' : network.transport === 'lan' ? ' (LAN)' : ' (browser tabs)';
    $('room-status').textContent = error || (status === 'joining' ? 'Joining room…'
      : status === 'reconnecting' ? 'Reconnecting to the room…' : online
        ? session.room + ' · ' + count + (count === 1 ? ' explorer' : ' explorers') + modeTag : '');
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
    updatePeerPrompt();
  }

  function addChatLine(sender, text, system = false) {
    const log = $('chat-log');
    const row = document.createElement('div');
    row.className = 'chat-line' + (system ? ' sys' : '');
    if (system) {
      row.textContent = text;
    } else {
      const name = document.createElement('b');
      name.textContent = sender + ': ';
      row.append(name, document.createTextNode(text));
    }
    log.append(row);
    while (log.children.length > 24) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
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
    addChatLine(msg.senderName, msg.text);
    if (msg.senderId === network.session?.id) showSelfBubble(msg.text);
    if (!chatVisible && network.session) toggleChat(true);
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
    $('emote-bar').hidden = !next;
    $('toggle-emote').setAttribute('aria-pressed', String(next));
  }

  function toggleChat(force) {
    if (!network.session) return;
    chatVisible = force ?? !chatVisible;
    $('chat-dock').hidden = !chatVisible;
    $('toggle-chat').setAttribute('aria-pressed', String(chatVisible));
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
    say('Riding with ' + peer.name + '. Press F or Enter to hop off.');
    updatePeerPrompt();
  }

  function stopRiding(notify = true) {
    if (!riding) return;
    const prev = riding;
    riding = null;
    view.ridingMode = null;
    player.gesture = null;
    player.roll = 0;
    player.moveTo(fleet.spawnClear(player, 'walk', player.yaw));
    if (notify) network.sendInteraction(prev.hostId, 'ride-leave').catch(() => {});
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

  function handleInteraction(evt) {
    const me = network.session?.id;
    const isMine = evt.fromId === me;
    const forMe = evt.targetId === me || evt.targetId === 'all';
    const labels = {
      wave: 'waved at', highfive: 'high-fived', hug: 'hugged', dance: 'invited to dance with'
    };
    if (labels[evt.kind]) {
      const note = evt.fromName + ' ' + labels[evt.kind] + ' ' + (evt.targetId === me ? 'you' : evt.targetName || 'everyone');
      addChatLine('', note, true);
      if (!isMine && forMe) {
        say(note);
        if (player.mode === 'walk' && (evt.kind === 'highfive' || evt.kind === 'hug')) {
          const fromPeer = network.peers.get(evt.fromId)?.peer;
          if (fromPeer?.pose && Math.hypot(fromPeer.pose.x - player.x, fromPeer.pose.z - player.z) < 6) {
            player.walkDirection = player.yaw = heading(fromPeer.pose.x - player.x, fromPeer.pose.z - player.z);
            triggerEmote(evt.kind, 2400);
          }
        }
        if (evt.kind === 'dance') {
          pendingInvite = { kind: 'dance', fromId: evt.fromId, fromName: evt.fromName, expires: performance.now() + 10_000 };
        }
      }
    } else if (evt.kind === 'ride-request' && evt.targetId === me) {
      addChatLine('', evt.fromName + ' hopped on with you!', true);
      say(evt.fromName + ' hopped on with you!');
    } else if (evt.kind === 'ride-leave' && evt.targetId === me) {
      addChatLine('', evt.fromName + ' hopped off.', true);
    } else if (evt.kind === 'race-invite' && evt.targetId === me) {
      const dest = points.get(evt.label) || campus.destinations[0];
      pendingInvite = { kind: 'race', fromId: evt.fromId, fromName: evt.fromName, dest, expires: performance.now() + 18_000 };
      say(evt.fromName + ' challenged you to race to ' + dest.name + '! Press F to accept.');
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
    }
    updatePeerPrompt();
  }

  function sendPeerAction(peer, kind) {
    if (!peer) return;
    if (kind === 'ride') { hopOnPeer(peer); return; }
    if (kind === 'race') {
      const dest = campus.destinations.find(d => Math.hypot(d.x - player.x, d.z - player.z) > 180) || campus.destinations[0];
      network.sendInteraction(peer.id, 'race-invite', dest.id).catch(() => {});
      say('Race challenge sent to ' + peer.name + ' (' + dest.name + ')');
      addChatLine('', 'Challenged ' + peer.name + ' to race to ' + dest.name + '.', true);
      return;
    }
    if (player.mode === 'walk') {
      if (peer.pose && (kind === 'highfive' || kind === 'hug' || kind === 'wave')) {
        player.walkDirection = player.yaw = heading(peer.pose.x - player.x, peer.pose.z - player.z);
      }
      triggerEmote(kind, kind === 'dance' ? 5000 : 2500);
    }
    network.sendInteraction(peer.id, kind).catch(() => {});
  }

  function acceptPendingInvite() {
    if (!pendingInvite) return;
    const inv = pendingInvite;
    pendingInvite = null;
    if (inv.kind === 'race') {
      network.sendInteraction(inv.fromId, 'race-accept', inv.dest.id).catch(() => {});
    } else if (inv.kind === 'dance') {
      triggerEmote('dance', 5000);
      network.sendInteraction(inv.fromId, 'dance').catch(() => {});
    }
    updatePeerPrompt();
  }

  function updatePeerPrompt() {
    const box = $('peer-action');
    const now = performance.now();
    if (pendingInvite && now > pendingInvite.expires) pendingInvite = null;
    if (!network.session) { box.hidden = true; return; }
    let key = 'none', label = '', actions = [];
    if (riding) {
      key = 'riding:' + riding.hostId;
      label = 'Riding with ' + riding.hostName;
      actions = [{ text: 'Hop off (F)', primary: true, run: () => stopRiding() }];
    } else if (pendingInvite) {
      key = 'inv:' + pendingInvite.kind + ':' + pendingInvite.fromId;
      label = pendingInvite.kind === 'race'
        ? pendingInvite.fromName + ' · Race to ' + pendingInvite.dest.name
        : pendingInvite.fromName + ' is dancing!';
      actions = [
        { text: pendingInvite.kind === 'race' ? 'Accept (F)' : 'Join Dance (F)', primary: true, run: acceptPendingInvite },
        {
          text: 'Decline',
          run: () => {
            if (pendingInvite?.kind === 'race') network.sendInteraction(pendingInvite.fromId, 'race-decline').catch(() => {});
            pendingInvite = null;
            updatePeerPrompt();
          }
        }
      ];
    } else {
      const near = network.nearestPeer(player, 6.2);
      if (near) {
        const { peer } = near;
        const canRide = player.mode === 'walk' && rideSeats.has(peer.pose?.mode);
        key = 'near:' + peer.id + ':' + (canRide ? peer.pose.mode : 'foot');
        label = 'Near ' + peer.name + ' · Press F';
        if (canRide) {
          const rideText = peer.pose.mode === 'car' ? 'Hop in car (F)'
            : peer.pose.mode === 'scooter' ? 'Sit behind scooty (F)' : 'Sit on cycle (F)';
          actions.push({
            text: rideText,
            primary: true,
            run: () => sendPeerAction(peer, 'ride')
          });
        }
        actions.push(
          { text: 'Wave', run: () => sendPeerAction(peer, 'wave') },
          { text: 'High-five', primary: !canRide, run: () => sendPeerAction(peer, 'highfive') },
          { text: 'Hug', run: () => sendPeerAction(peer, 'hug') },
          { text: 'Dance', run: () => sendPeerAction(peer, 'dance') },
          { text: 'Race', run: () => sendPeerAction(peer, 'race') }
        );
      }
    }
    box.hidden = !actions.length;
    if (!actions.length || key === lastPeerUi) return;
    lastPeerUi = key;
    $('peer-label').textContent = label;
    const host = $('peer-buttons');
    host.replaceChildren();
    for (const action of actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (action.primary) btn.className = 'primary';
      btn.textContent = action.text;
      btn.onclick = action.run;
      host.append(btn);
    }
  }

  function triggerPrimaryPeerAction() {
    if (!network.session) return false;
    if (riding) { stopRiding(); return true; }
    if (pendingInvite) { acceptPendingInvite(); return true; }
    const near = network.nearestPeer(player, 6.2);
    if (!near) return false;
    const canRide = player.mode === 'walk' && rideSeats.has(near.peer.pose?.mode);
    sendPeerAction(near.peer, canRide ? 'ride' : 'highfive');
    return true;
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
    drag = null;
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
    const activeMode = riding ? riding.mode : player.mode;
    UI.speed.textContent = Math.round(Math.abs(player.speed) * 3.6);
    UI.speedBar.style.width = Math.min(100, Math.abs(player.speed) / modes[activeMode].boost * 100) + '%';
    UI.surface.textContent = riding ? 'PASSENGER' : player.mode === 'walk' ? 'ON FOOT'
      : player.speed < -.1 && player.mode === 'car' ? 'REVERSE' : campus.surface(player.x, player.z).name;
    updateRidePrompt();
    updateStorePrompt();
    UI.distanceDriven.textContent = displayDistance(save.distance + player.travel);
    const closest = campus.destinations.reduce((best, item) => {
      const distance = Math.hypot(item.x - player.x, item.z - player.z);
      return distance < best.distance ? { item, distance } : best;
    }, { distance: Infinity });
    if (campus.activeInterior) {
      UI.location.textContent = 'Inside · ' + campus.activeInterior.name;
    } else if (campus.shamiyana?.insidePlaza(player.x, player.z)) {
      const hitStore = campus.shamiyana.nearestStore(player.x, player.z, 4.2, player.elevation);
      UI.location.textContent = player.elevation >= 2.0 ? 'Shamiyana · Rooftop Deck'
        : hitStore ? 'Shamiyana · ' + hitStore.store.name : 'Shamiyana Institute Café';
    } else {
      const openV = campus.interiors?.isInsideOpenVenue(player.x, player.z);
      const nearP = !openV ? campus.interiors?.nearbyPortal(player.x, player.z, 7.5) : null;
      UI.location.textContent = openV ? openV.name
        : nearP ? 'Entrance · ' + nearP.portal.name
        : closest.distance < 120 ? closest.item.name + ' area' : 'IIT Jodhpur campus';
    }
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
    if (selfBubble && time > selfBubbleUntil) {
      selfBubble.material.map.dispose();
      selfBubble.material.dispose();
      selfBubble.removeFromParent();
      selfBubble = null;
    }
    if (creatorOpen) {
      player.emoteBeat += dt;
      player.sync(0, 0, false);
      students.update(dt, player, world.night);
      world.drawPreview(player, previewOrbit, time / 1000);
      return;
    }
    const paused = panel.open || document.hidden;
    if (!paused) {
      if (riding) {
        const hostState = network.peers.get(riding.hostId);
        const hostPose = hostState?.peer?.pose;
        if (!hostPose || !rideSeats.has(hostPose.mode)) {
          stopRiding(false);
          say('Your ride ended.');
        } else {
          const hostRef = hostState?.avatar
            ? { x: hostState.avatar.x, z: hostState.avatar.z, yaw: hostState.avatar.yaw, mode: hostPose.mode }
            : hostPose;
          const seat = seatOffset(hostRef, riding.seat);
          riding.mode = hostPose.mode;
          riding.seat = hostPose.mode === 'scooter' ? 'pillion' : hostPose.mode;
          view.ridingMode = hostPose.mode;
          player.x = seat.x;
          player.z = seat.z;
          player.yaw = seat.yaw;
          player.speed = hostPose.speed || 0;
          player.gesture = seat.gesture;
          player.roll = (hostPose.mode === 'cycle' || hostPose.mode === 'scooter')
            ? (hostState?.avatar?.assets?.[hostPose.mode]?.body?.rotation?.z || 0) : 0;
          player.sync(0, 0, null);
        }
      }
      const input = inputState();
      const motionInput = Number(!!input.forward) - Number(!!input.back);
      const steerInput = Number(!!input.right) - Number(!!input.left);
      const lookIdle = time - view.lastLook;
      if (view.type === 'chase') {
        if (player.mode === 'walk' && !riding) {
          if (!drag && lookIdle > 450 && steerInput !== 0 && motionInput >= 0) {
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
      if (!riding) {
        const steps = Math.max(1, Math.ceil(dt / .023));
        for (let step = 0; step < steps; step++) player.update(dt / steps, input, campus);
      }
      if (player.hit) { audio.bump(player.hit); player.hit = 0; }
      checkVisits(Math.min(.5, elapsed));
      if (time - lastRoute > 700 && Math.hypot(player.x - lastRoutePosition.x, player.z - lastRoutePosition.z) > 15) {
        lastRoute = time;
        refreshRoute();
      }
      network.tick(time, dt, player, riding ? { hostId: riding.hostId, seat: riding.seat } : null);
      fleet.update(player);
      students.update(dt, player, world.night);
      wildlife.update(dt, player, time / 1000);
      world.draw(player, view, time / 1000, dt, forceCamera);
      forceCamera = false;
      updateMarker();
    }
    if (paused && !document.hidden) network.tick(time, dt, player, riding ? { hostId: riding.hostId, seat: riding.seat } : null);
    if (time - lastMap > 110) {
      lastMap = time;
      redrawMaps();
    }
    if (time - lastReadout > 105) {
      lastReadout = time;
      readout();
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
    const name = $('player-name').value.trim() || identity.name || 'Explorer';
    const room = $('room-code').value.trim().toUpperCase();
    identity.name = name;
    try {
      localStorage.setItem('iitj-campus-drive-name', name);
      localStorage.setItem(profileKey, JSON.stringify({ name, profile: player.profile }));
    } catch {}
    const transport = (await lanAvailability) ? 'lan' : (typeof WebSocket !== 'undefined' ? 'cloud' : 'local');
    await network.join(room, name, player.profile, transport);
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
  if (identity.name) $('player-name').value = identity.name;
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
  $('customize').onclick = () => openCreator(false);
  $('toggle-emote').onclick = () => toggleEmoteBar();
  $('toggle-chat').onclick = () => {
    toggleChat();
    if (chatVisible) $('chat-input').focus();
  };
  for (const btn of document.querySelectorAll('#store-filters [data-cat]')) {
    btn.onclick = () => { activeStoreCategory = btn.dataset.cat; renderStorePanel(); };
  }
  for (const btn of document.querySelectorAll('#emote-bar [data-emote]')) {
    btn.onclick = () => triggerEmote(btn.dataset.emote);
  }
  $('chat-form').onsubmit = async event => {
    event.preventDefault();
    const input = $('chat-input');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    await network.sendChat(text).catch(() => say('Unable to send chat right now.'));
    input.blur();
  };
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
    draftProfile = normalizeProfile(player.profile);
    $('creator-name').value = identity.name || '';
    $('creator-close').hidden = initial;
    $('creator-start').textContent = initial ? 'Enter Campus' : 'Save Look';
    $('creator').hidden = false;
    applyDraft();
    setTimeout(() => $('creator-name').focus(), 40);
  }

  function closeCreator() {
    creatorOpen = false;
    $('creator').hidden = true;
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
  $('creator-random').onclick = () => {
    draftProfile = randomProfile(draftProfile.gender);
    applyDraft();
  };
  $('creator-close').onclick = () => {
    player.setProfile(identity.profile);
    closeCreator();
  };
  $('creator-form').onsubmit = event => {
    event.preventDefault();
    const chosenName = $('creator-name').value.trim().slice(0, 18) || 'Explorer';
    identity = { name: chosenName, profile: normalizeProfile(draftProfile) };
    player.setProfile(identity.profile);
    $('player-name').value = chosenName;
    if (network.joinMeta) network.joinMeta.profile = identity.profile;
    network.profileDirty = true;
    try {
      localStorage.setItem('iitj-campus-drive-name', chosenName);
      localStorage.setItem(profileKey, JSON.stringify(identity));
    } catch {}
    const wasFirst = firstStart;
    closeCreator();
    say('Welcome to IITJ, ' + chosenName + '!');
    if (wasFirst && invitedRoom && $('room-code').value === invitedRoom) openPanel('online');
  };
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
    if (panel.open || drag) return;
    if (event.pointerType === 'mouse') {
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
    drag = pointerPosition(event);
    capturePointer(event.pointerId);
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
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const { code } = event;
    if (code === 'Escape' && creatorOpen && !firstStart) {
      player.setProfile(identity.profile);
      closeCreator();
      event.preventDefault();
      return;
    }
    if (panel.open || creatorOpen) return;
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
      Enter: () => interactWithVehicle(), NumpadEnter: () => interactWithVehicle(), KeyE: () => interactWithVehicle(),
      Digit1: () => chooseTransport('walk'), Digit2: () => chooseTransport('cycle'),
      Digit3: () => chooseTransport('scooter'), Digit4: () => chooseTransport('car'),
      KeyM: () => openPanel('map'), KeyG: () => openPanel('online'), KeyH: () => openPanel('help'),
      KeyB: () => openStorePanel(), KeyP: () => openCreator(false), KeyQ: () => toggleEmoteBar(),
      KeyY: () => { if (network.session) { toggleChat(true); $('chat-input').focus(); } else openPanel('online'); },
      Slash: () => { if (network.session) { toggleChat(true); $('chat-input').focus(); } },
      KeyF: () => { if (!triggerPrimaryPeerAction()) say('Walk closer to another player to interact.'); },
      KeyC: camera, KeyT: changeLight, KeyR: recover,
      Escape: () => { if (performance.now() - lookReleasedAt > 250) resetLook(false); },
      KeyV: () => resetLook(false)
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
  openCreator(true);
  requestAnimationFrame(frame);
}

$('retry').onclick = () => location.reload();
start().catch(error => {
  console.error(error);
  $('load-message').textContent = error.message === blockedMessage ? blockedMessage : 'Campus data could not load. Try reloading the game.';
  $('retry').hidden = false;
});