/*
 * Message validation shared by the LAN server (scripts/multiplayer.mjs) and the browser. Anything that
 * arrives from another player, whether through the LAN host, a public relay or another tab, passes
 * through these functions before it reaches game state, so a malformed or hostile message is dropped
 * instead of breaking the scene for everyone in the room.
 */

export const maxRoomSize = 16;
export const maxNameLength = 18;
export const maxChatLength = 160;
export const maxLabelLength = 48;
export const worldLimit = 2400;
export const roomPattern = /^[A-Z0-9-]{2,16}$/;

const modes = new Set(['walk', 'cycle', 'scooter', 'car']);
const emotes = new Set([
  'none', 'wave', 'dance', 'cheer', 'sit', 'tea', 'coffee', 'snack', 'hug', 'highfive',
  'namaste', 'clap', 'fistbump', 'selfie', 'laugh', 'kiss', 'propose', 'punch', 'kick', 'slap', 'hit', 'ko',
  'parcel', 'handoff', 'repair', 'treat', 'inspect', 'cleanup', 'study', 'badminton'
]);
export const interactionKinds = new Set([
  'wave', 'highfive', 'hug', 'kiss', 'propose', 'propose-accept', 'propose-reject', 'slap',
  'dance', 'fistbump', 'namaste', 'selfie', 'chai', 'gift', 'veh',
  'punch', 'kick', 'hit', 'ko', 'revive',
  'carry-request', 'carry-accept', 'carry-decline', 'carry-drop',
  'ride-request', 'ride-leave', 'race-invite', 'race-accept', 'race-decline', 'race-finish',
  'tag-invite', 'tag-accept', 'tag-decline', 'tag-it', 'tag-end', 'ping'
]);
export const signalKinds = new Set(['voice-offer', 'voice-answer', 'voice-ice', 'voice-state', 'voice-pcm']);
const genders = new Set(['boy', 'girl']);
const outfits = new Set(['jacket', 'hoodie', 'tee', 'kurti']);
const bottoms = new Set(['jeans', 'cargos', 'shorts', 'skirt', 'palazzo']);
const hairStyles = new Set(['fade', 'quiff', 'parted', 'curly', 'waves', 'ponytail', 'braids', 'bun']);
const beards = new Set(['none', 'stubble', 'beard', 'mustache']);
const eyewear = new Set(['none', 'shades', 'glasses']);
const seats = new Set(['pillion', 'cycle', 'car', 'shoulder', 'piggyback']);

// Control characters, bidirectional overrides and zero-width marks can disguise a name or garble the
// chat log; ordinary text in any script passes through.
const unsafeChars = /[\u0000-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g;

export function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  // Slice by code point so a cut never leaves half a surrogate pair.
  return [...value.replace(unsafeChars, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim();
}

export const cleanName = value => cleanText(value, maxNameLength) || 'Explorer';

export const roomCode = value => typeof value === 'string' ? value.trim().toUpperCase() : '';
export const validRoom = value => roomPattern.test(roomCode(value));

// Player and message ids: short and limited to URL-safe characters on every transport.
export const validId = value => typeof value === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(value);

const isColor = value => Number.isInteger(value) && value >= 0 && value <= 0xffffff;
const finiteWithin = (value, max) => Number.isFinite(value) && Math.abs(value) <= max;

/* Keeps only the recognised fields of a character profile; returns null when the gender is missing. */
export function sanitizeProfile(raw) {
  if (!raw || typeof raw !== 'object' || !genders.has(raw.gender)) return null;
  const profile = { gender: raw.gender };
  if (outfits.has(raw.outfit)) profile.outfit = raw.outfit;
  if (bottoms.has(raw.bottomStyle)) profile.bottomStyle = raw.bottomStyle;
  if (hairStyles.has(raw.hairStyle)) profile.hairStyle = raw.hairStyle;
  if (beards.has(raw.beard)) profile.beard = raw.beard;
  if (eyewear.has(raw.eyewear)) profile.eyewear = raw.eyewear;
  for (const field of ['top', 'bottom', 'shoes', 'skin', 'hairColor']) {
    if (isColor(raw[field])) profile[field] = raw[field];
  }
  if (raw.backpack === false || isColor(raw.backpack)) profile.backpack = raw.backpack;
  if (Number.isFinite(raw.height) && raw.height >= .90 && raw.height <= 1.12) profile.height = raw.height;
  return profile;
}

export function sanitizeRiding(raw) {
  if (!raw || typeof raw !== 'object' || !validId(raw.hostId) || !seats.has(raw.seat)) return null;
  return { hostId: raw.hostId, seat: raw.seat };
}

/*
 * Returns a clean copy of a pose, or null when any field is out of range. Unknown fields are dropped.
 * An invalid optional field rejects the whole pose so a broken client is noticed rather than half-shown.
 */
export function sanitizePose(raw) {
  if (!raw || typeof raw !== 'object' || !modes.has(raw.mode)) return null;
  if (!finiteWithin(raw.x, worldLimit) || !finiteWithin(raw.z, worldLimit)) return null;
  if (!finiteWithin(raw.yaw, Math.PI * 2) || !finiteWithin(raw.speed, 30)) return null;
  const pose = { x: raw.x, z: raw.z, yaw: raw.yaw, speed: raw.speed, mode: raw.mode };
  if (raw.color !== undefined) {
    if (!isColor(raw.color)) return null;
    pose.color = raw.color;
  }
  if (raw.y !== undefined) {
    if (!Number.isFinite(raw.y) || raw.y < -1 || raw.y > 20) return null;
    pose.y = raw.y;
  }
  for (const [key, max] of [['vx', 60], ['vz', 60], ['steer', 1.5], ['seq', 1e12], ['t', 1e13]]) {
    if (raw[key] === undefined) continue;
    if (!finiteWithin(raw[key], max)) return null;
    pose[key] = raw[key];
  }
  if (raw.emote !== undefined) {
    if (!emotes.has(raw.emote)) return null;
    pose.emote = raw.emote;
  }
  if (raw.vid !== undefined && raw.vid !== null) {
    if (typeof raw.vid !== 'string' || !/^vehicle-\d{1,4}$/.test(raw.vid)) return null;
    pose.vid = raw.vid;
  }
  if (raw.away !== undefined) {
    if (typeof raw.away !== 'boolean') return null;
    if (raw.away) pose.away = true;
  }
  if (raw.riding !== undefined && raw.riding !== null) {
    const riding = sanitizeRiding(raw.riding);
    if (!riding) return null;
    pose.riding = riding;
  } else if (raw.riding === null) {
    pose.riding = null;
  }
  if (raw.profile !== undefined && raw.profile !== null) {
    const profile = sanitizeProfile(raw.profile);
    if (!profile) return null;
    pose.profile = profile;
  }
  return pose;
}

export function sanitizeChat(raw) {
  if (!raw || typeof raw !== 'object' || !validId(raw.id) || !validId(raw.senderId)) return null;
  const text = cleanText(raw.text, maxChatLength);
  if (!text) return null;
  return {
    id: raw.id, senderId: raw.senderId, senderName: cleanName(raw.senderName), text,
    ts: Number.isFinite(raw.ts) ? raw.ts : Date.now()
  };
}

export function sanitizeInteraction(raw) {
  if (!raw || typeof raw !== 'object' || !validId(raw.id) || !validId(raw.fromId)) return null;
  if (!interactionKinds.has(raw.kind)) return null;
  if (raw.targetId !== 'all' && !validId(raw.targetId)) return null;
  return {
    id: raw.id, kind: raw.kind, fromId: raw.fromId, fromName: cleanName(raw.fromName),
    targetId: raw.targetId, targetName: raw.targetName ? cleanName(raw.targetName) : '',
    label: cleanText(raw.label, maxLabelLength), ts: Number.isFinite(raw.ts) ? raw.ts : Date.now()
  };
}

export function sanitizeSignal(raw) {
  if (!raw || typeof raw !== 'object' || !validId(raw.fromId)) return null;
  if (!signalKinds.has(raw.kind)) return null;
  if (raw.toId === 'all' && raw.kind !== 'voice-state' && raw.kind !== 'voice-pcm') return null;
  if (raw.toId !== 'all' && !validId(raw.toId)) return null;
  const p = raw.payload;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  let payload = null;
  if (raw.kind === 'voice-offer' || raw.kind === 'voice-answer') {
    const expectedType = raw.kind === 'voice-offer' ? 'offer' : 'answer';
    if (p.type !== expectedType || typeof p.sdp !== 'string' || p.sdp.length < 10 || p.sdp.length > 12_000) return null;
    payload = { type: expectedType, sdp: p.sdp };
  } else if (raw.kind === 'voice-ice') {
    if (typeof p.candidate !== 'string' || p.candidate.length > 1024) return null;
    if (p.sdpMid != null && (typeof p.sdpMid !== 'string' || p.sdpMid.length > 32)) return null;
    if (p.sdpMLineIndex != null && (!Number.isInteger(p.sdpMLineIndex) || p.sdpMLineIndex < 0 || p.sdpMLineIndex > 32)) return null;
    payload = { candidate: p.candidate, sdpMid: p.sdpMid ?? null, sdpMLineIndex: p.sdpMLineIndex ?? null };
  } else if (raw.kind === 'voice-state') {
    if (typeof p.enabled !== 'boolean' || typeof p.muted !== 'boolean') return null;
    if (p.mode !== 'proximity' && p.mode !== 'all') return null;
    payload = { enabled: p.enabled, muted: p.muted, mode: p.mode };
  } else if (raw.kind === 'voice-pcm') {
    if (!Number.isInteger(p.r) || p.r < 6000 || p.r > 24_000) return null;
    if (!Number.isInteger(p.i) || p.i < 0 || p.i > 88) return null;
    if (!Number.isInteger(p.p) || p.p < -32_768 || p.p > 32_767) return null;
    if (typeof p.d !== 'string' || p.d.length < 4 || p.d.length > 4096 || !/^[A-Za-z0-9+/=]+$/.test(p.d)) return null;
    payload = { r: p.r, i: p.i, p: p.p, d: p.d };
    // Frame number (optional: older clients do not send it) used to order and pace playback.
    if (p.n !== undefined) {
      if (!Number.isInteger(p.n) || p.n < 0 || p.n > 1e9) return null;
      payload.n = p.n;
    }
  }
  if (!payload) return null;
  return {
    kind: raw.kind, fromId: raw.fromId, fromName: cleanName(raw.fromName),
    toId: raw.toId, payload
  };
}

/* Parses a map ping label ("x,z,Place name"); null unless the point lies inside the world. */
export function parsePing(label) {
  const [xs, zs, ...rest] = String(label || '').split(',');
  const x = Number(xs), z = Number(zs);
  if (!finiteWithin(x, worldLimit) || !finiteWithin(z, worldLimit) || xs.trim() === '' || zs.trim() === '') return null;
  return { x, z, name: cleanText(rest.join(','), maxLabelLength) || 'Ping' };
}

/* A token bucket: allows `burst` events at once, refilling at `perSecond`. */
export class RateLimit {
  constructor(perSecond, burst) {
    this.rate = perSecond;
    this.burst = burst;
    this.tokens = burst;
    this.at = 0;
  }

  take(now = Date.now()) {
    if (this.at) this.tokens = Math.min(this.burst, this.tokens + (now - this.at) / 1000 * this.rate);
    this.at = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
