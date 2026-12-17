/*
 * Live WebRTC + Web Audio spatial voice chat for IITJ Campus Drive.
 * Supports two switchable modes:
 *   - 'proximity' (GTA RP Online): distance fade (full up to 7 m, smoothly decaying to 0 at 36 m),
 *     subtle acoustic distance lowpass rolloff, and 3D stereo panning aligned with camera heading.
 *   - 'all' (Valorant / PUBG room radio): full crystal-clear voice across the whole campus room. It works
 *     both ways: a player on room radio hears everyone, and everyone hears them.
 *
 * Audio travels directly between players (WebRTC) whenever their networks allow it. Until that link is up,
 * or where it never can be (mobile carriers, campus firewalls, blocked UDP), speech goes through the same
 * encrypted relay that carries player positions, so anyone you can see in the room you can also hear.
 */

export const PROXIMITY_FULL_DIST = 7;
export const PROXIMITY_MAX_DIST = 36;
const RELAY_FALLBACK_MS = 1200;       // how long a new direct link may take before the relay carries speech
const RELAY_SAMPLE_RATE = 16_000;     // wideband speech, as on a VoIP call
const RELAY_FRAME_SAMPLES = 1920;     // 120 ms @ 16 kHz (even length for 4-bit ADPCM)
const RELAY_MIN_LEAD = .12, RELAY_MAX_LEAD = .6; // jitter buffer bounds, seconds
const RETRY_DELAYS = [5000, 8000, 15_000, 30_000];
const VOICE_STATE_MS = 8000;
const MIC_KEY = 'iitj-campus-drive-mic';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const IMA_INDEX_TABLE = [-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8];
const IMA_STEP_TABLE = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107,
  118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963,
  1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894,
  6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767
];

export function downsampleLinear(input, inRate, outRate = RELAY_SAMPLE_RATE) {
  if (!input?.length || !Number.isFinite(inRate) || inRate <= 0) return new Float32Array(0);
  if (Math.abs(inRate - outRate) < 1) {
    const even = input.length & ~1;
    return input.subarray ? input.subarray(0, even) : new Float32Array(input.slice(0, even));
  }
  const outLen = Math.max(0, Math.floor((input.length * outRate) / inRate + 1e-6));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = (i * inRate) / outRate;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = input[idx] || 0;
    const b = input[Math.min(idx + 1, input.length - 1)] || a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

/*
 * Streaming downsampler: averages every input sample that falls inside an output sample (which also
 * filters out most aliasing) and carries the remainder over, so block edges stay seamless.
 */
export class StreamResampler {
  constructor(inRate, outRate) {
    this.step = inRate / outRate;
    this.sum = 0;
    this.need = this.step;
  }

  process(input, emit) {
    if (Math.abs(this.step - 1) < 1e-6) {
      for (let i = 0; i < input.length; i++) emit(input[i]);
      return;
    }
    for (let i = 0; i < input.length; i++) {
      let left = 1;
      while (left >= this.need) {
        this.sum += input[i] * this.need;
        left -= this.need;
        emit(this.sum / this.step);
        this.sum = 0;
        this.need = this.step;
      }
      this.sum += input[i] * left;
      this.need -= left;
    }
  }
}

/*
 * Jitter buffer for one relayed speaker. Frames are paced by their sequence number; the safety margin
 * grows when frames arrive late and shrinks while the connection is steady. Returns when to start the
 * frame, or null when it should be dropped.
 */
export class RelayPacer {
  constructor() {
    this.lead = RELAY_MIN_LEAD + .03;
    this.nextN = null;
    this.nextAt = 0;
    this.lastAt = -Infinity;
  }

  schedule(now, duration, n = null) {
    const seq = Number.isInteger(n) ? n : this.nextN ?? 0;
    const gap = this.nextN === null ? Infinity : seq - this.nextN;
    const restarted = gap < -50 && seq <= 16;
    // Out of order or repeated: its slot has already been filled.
    if (gap < 0 && !restarted) return null;
    const fresh = gap > 1 || restarted || now - this.lastAt > 1;
    let at;
    if (fresh) {
      // A new burst of speech after silence: start again with a full margin.
      this.lead = Math.max(RELAY_MIN_LEAD, this.lead * .94);
      at = Math.max(now + this.lead, this.nextAt);
      if (at > now + this.lead + .5) at = now + this.lead;
    } else {
      at = this.nextAt + gap * duration;
      if (at < now + .005) {
        this.lead = Math.min(RELAY_MAX_LEAD, this.lead + .07);
        at = now + this.lead;
      } else if (at > now + this.lead + .5) {
        // A stall released a pile of frames: skip some to get back to live.
        this.nextN = seq + 1;
        this.lastAt = now;
        return null;
      }
    }
    this.nextN = seq + 1;
    this.nextAt = at + duration;
    this.lastAt = now;
    return { at, fresh };
  }
}

export function encodeImaAdpcm(samples, initState = { predictor: 0, index: 0 }) {
  const len = samples.length & ~1;
  const out = new Uint8Array(len >> 1);
  let predictor = clamp(Math.round(initState.predictor || 0), -32768, 32767);
  let index = clamp(Math.round(initState.index || 0), 0, 88);
  let sumSq = 0;
  for (let i = 0; i < len; i++) {
    const f = clamp(samples[i], -1, 1);
    sumSq += f * f;
    const pcm = Math.round(f * 32767);
    let diff = pcm - predictor;
    let code = 0;
    if (diff < 0) { code = 8; diff = -diff; }
    const step = IMA_STEP_TABLE[index];
    let diffq = step >> 3;
    if (diff >= step) { code |= 4; diff -= step; diffq += step; }
    if (diff >= (step >> 1)) { code |= 2; diff -= (step >> 1); diffq += (step >> 1); }
    if (diff >= (step >> 2)) { code |= 1; diffq += (step >> 2); }
    predictor = clamp(predictor + (code & 8 ? -diffq : diffq), -32768, 32767);
    index = clamp(index + IMA_INDEX_TABLE[code], 0, 88);
    if ((i & 1) === 0) out[i >> 1] = code & 0x0f;
    else out[i >> 1] |= (code & 0x0f) << 4;
  }
  return { data: out, predictor, index, rms: len ? Math.sqrt(sumSq / len) : 0 };
}

export function decodeImaAdpcm(bytes, initPredictor = 0, initIndex = 0) {
  const out = new Float32Array(bytes.length * 2);
  let predictor = clamp(Math.round(initPredictor || 0), -32768, 32767);
  let index = clamp(Math.round(initIndex || 0), 0, 88);
  for (let b = 0; b < bytes.length; b++) {
    const byte = bytes[b];
    for (let n = 0; n < 2; n++) {
      const code = n === 0 ? (byte & 0x0f) : ((byte >> 4) & 0x0f);
      const step = IMA_STEP_TABLE[index];
      let diffq = step >> 3;
      if (code & 4) diffq += step;
      if (code & 2) diffq += (step >> 1);
      if (code & 1) diffq += (step >> 2);
      predictor = clamp(predictor + (code & 8 ? -diffq : diffq), -32768, 32767);
      index = clamp(index + IMA_INDEX_TABLE[code], 0, 88);
      out[b * 2 + n] = predictor / 32768;
    }
  }
  return out;
}

function bytesToBase64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const DEFAULT_ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.relay.metered.ca:80' }
];
const iceServers = () => Array.isArray(globalThis.CAMPUS_ICE_SERVERS) && globalThis.CAMPUS_ICE_SERVERS.length
  ? globalThis.CAMPUS_ICE_SERVERS : DEFAULT_ICE_SERVERS;

const userAgent = () => globalThis.navigator?.userAgent || '';
const isAppleTouch = () => /iPhone|iPad|iPod/.test(userAgent()) ||
  (/Macintosh/.test(userAgent()) && (globalThis.navigator?.maxTouchPoints || 0) > 1);
// Browsers built into chat and social apps usually cannot open the microphone at all.
const isInAppBrowser = () => /FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|LinkedInApp|Twitter|; wv\)/i.test(userAgent());

/* Turns a getUserMedia failure into something the player can act on. */
export function micErrorMessage(err) {
  const name = err?.name || '';
  if (isInAppBrowser()) return 'This in-app browser blocks the microphone. Open the game in ' + (isAppleTouch() ? 'Safari.' : 'Chrome.');
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    if (/system/i.test(err?.message || '')) return 'Your device is blocking the mic for this browser. Allow it in system privacy settings.';
    return isAppleTouch()
      ? 'Mic blocked. Tap the page menu in the address bar, then Website Settings, and allow Microphone.'
      : 'Mic blocked. Tap the icon beside the address, allow Microphone, then try again.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'No microphone found. Connect one and try again.';
  if (name === 'NotReadableError' || name === 'AbortError' || name === 'TrackStartError') {
    return 'The mic is busy. Close other apps using it (calls, Discord, recorders) and try again.';
  }
  return 'Could not start the microphone. Try again, or pick another mic in voice settings.';
}

/* Pure spatial mix computation used per-frame and covered by unit tests. */
export function computeSpatialMix(listener, listenerYaw, speakerPose, {
  mode = 'proximity',
  masterVolume = 1,
  peerVolume = 1,
  deafened = false,
  peerMuted = false
} = {}) {
  if (deafened || peerMuted || !listener || !speakerPose) {
    return { gain: 0, pan: 0, freq: 18_000, distance: Infinity, audible: false };
  }
  const dx = speakerPose.x - listener.x;
  const dz = speakerPose.z - listener.z;
  const dy = Math.abs((speakerPose.y || 0) - (listener.elevation ?? listener.y ?? 0));
  const distance = Math.hypot(dx, dz);
  const vol = clamp(masterVolume * peerVolume, 0, 1.5);
  if (mode === 'all') {
    return { gain: clamp(vol, 0, 1.5), pan: 0, freq: 18_000, distance, audible: vol > .001 };
  }
  // Proximity attenuation (GTA-RP style): clear close up, fades over 7..36m, silent beyond.
  const effDist = Math.hypot(distance, dy * 1.4);
  if (effDist >= PROXIMITY_MAX_DIST) {
    return { gain: 0, pan: 0, freq: 1_500, distance, audible: false };
  }
  const t = effDist <= PROXIMITY_FULL_DIST ? 0
    : (effDist - PROXIMITY_FULL_DIST) / (PROXIMITY_MAX_DIST - PROXIMITY_FULL_DIST);
  const att = Math.pow(1 - t, 1.85);
  const gain = clamp(att * vol, 0, 1.5);
  // Subtle high-frequency air rolloff as voices move away.
  const freq = Math.round(18_000 - (18_000 - 1_650) * Math.pow(t, 1.15));
  // Stereo pan relative to camera right axis: cos(yaw), sin(yaw) for -z forward camera.
  const rx = Math.cos(listenerYaw), rz = Math.sin(listenerYaw);
  const pan = distance < .4 ? 0 : clamp((dx * rx + dz * rz) / Math.max(2.2, distance) * .88, -.88, .88);
  return { gain, pan, freq, distance, audible: gain > .005 };
}

export class VoiceChat {
  constructor(network, callbacks = {}) {
    this.network = network;
    this.onState = callbacks.onState || (() => {});
    this.onToast = callbacks.onToast || (() => {});
    this.onSpeaking = callbacks.onSpeaking || (() => {});
    this.enabled = true;
    this.mode = 'proximity'; // 'proximity' | 'all'
    this.ptt = false;        // false = toggle open mic, true = hold-to-talk
    this.pttHeld = false;
    this.micMuted = true;
    this.deafened = false;
    this.masterVolume = .95;
    this.peerMutes = new Set();
    this.peerVolumes = new Map();
    this.conns = new Map();
    this.localStream = null;
    this.micTrack = null;
    this.micOpening = null;
    this.micWanted = false;      // the player turned the mic on; keep it alive across interruptions
    this.micRecovery = 0;
    this.micRecoveryTries = 0;
    this.micDevices = [];
    this.micLevel = 0;
    this.defaultMic = '';
    this.lastAutoSwitch = -Infinity;
    this.preferredMic = '';
    try { this.preferredMic = globalThis.localStorage?.getItem(MIC_KEY) || ''; } catch {}
    this.captureCtx = null;      // only when the main context cannot read the mic
    this.captureLoading = null;
    this.workletFailed = false;
    this.pttWanted = false;
    this.lastMaintain = 0;
    this.lastStateSent = 0;
    this.audioCtx = null;
    this.localAnalyser = null;
    this.localSrc = null;
    this.relayProc = null;
    this.relaySink = null;
    this.resetRelayEncoder();
    this.relayFrameNo = 0;
    this.noiseFloor = .004;
    this.vadHoldUntil = -Infinity;
    this.localSpeaking = false;
    this.lastLocalTalkAt = -Infinity;
    this.rmsBuf = null;
    this.lastUiBroadcast = 0;
    this.lastStatsPoll = 0;
    this.audioBin = null;
    this.onDevices = () => this.handleDeviceChange();
    this.onPageReturn = () => { if (!document.hidden) this.handleReturn(); };
    this.onNetwork = () => this.reconnectPeers();
    try {
      globalThis.navigator?.mediaDevices?.addEventListener?.('devicechange', this.onDevices);
      if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', this.onPageReturn);
      globalThis.addEventListener?.('online', this.onNetwork);
      globalThis.navigator?.connection?.addEventListener?.('change', this.onNetwork);
    } catch {}
  }

  get effectivelyMuted() {
    if (!this.enabled || this.deafened || !this.micTrack) return true;
    if (this.ptt) return !this.pttHeld;
    return this.micMuted;
  }

  get supported() {
    // Either path is enough: a browser without WebRTC still talks and listens through the relay.
    return typeof globalThis.RTCPeerConnection !== 'undefined' ||
      !!(globalThis.AudioContext || globalThis.webkitAudioContext);
  }

  /*
   * Safari refuses getUserMedia while the page's audio session is 'playback', so the session must switch
   * to 'play-and-record' before the mic is requested, not after.
   */
  syncAudioSession(wantMic = !!this.micTrack || !!this.micOpening) {
    try {
      const session = globalThis.navigator?.audioSession;
      const type = wantMic ? 'play-and-record' : 'playback';
      if (session && session.type !== type) session.type = type;
    } catch {}
  }

  ensureAudioCtx() {
    if (!this.audioCtx) {
      const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AudioCtx) return null;
      this.audioCtx = new AudioCtx();
      this.audioCtx.onstatechange = () => {
        if (this.audioCtx?.state === 'running') {
          this.ensureRelayCapture();
        } else if (this.audioCtx && this.audioCtx.state !== 'closed' && !globalThis.document?.hidden) {
          // Calls, Siri and headset switches interrupt the context; pick up again once they are over.
          setTimeout(() => { if (this.audioCtx && this.audioCtx.state !== 'running') this.ensureAudioCtx(); }, 400);
        }
        this.onState();
      };
    }
    const state = this.audioCtx.state;
    if (state === 'suspended' || state === 'interrupted') {
      this.audioCtx.resume?.().catch(() => {});
    }
    return this.audioCtx;
  }

  ensureAudioBin() {
    if (typeof document === 'undefined' || !document.body) return null;
    if (!this.audioBin || !this.audioBin.isConnected) {
      let bin = document.getElementById('voice-audio-bin');
      if (!bin) {
        bin = document.createElement('div');
        bin.id = 'voice-audio-bin';
        bin.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;opacity:0';
        document.body.appendChild(bin);
      }
      this.audioBin = bin;
    }
    return this.audioBin;
  }

  unlockPlayback() {
    this.syncAudioSession();
    const ctx = this.ensureAudioCtx();
    if (this.captureCtx && this.captureCtx.state !== 'running') this.captureCtx.resume?.().catch(() => {});
    if (ctx?.state === 'running' && this.micTrack && !this.relayProc) this.ensureRelayCapture();
    let retried = false;
    for (const entry of this.conns.values()) {
      if (ctx && entry.stream && !entry.source && ctx.state === 'running') {
        this.ensureWebAudioGraph(entry, entry.stream);
      }
      if (!entry.audioEl) continue;
      if (entry.autoplayBlocked || entry.audioEl.paused) {
        retried = true;
        entry.audioEl.play?.().then(() => {
          if (entry.autoplayBlocked) {
            entry.autoplayBlocked = false;
            this.onState();
          }
        }).catch(() => {
          entry.autoplayBlocked = true;
        });
      }
    }
    return retried;
  }

  isPeerP2pConnected(entry) {
    const cs = entry?.pc?.connectionState;
    // connectionState also covers the encryption handshake; ICE alone can succeed with no audio possible.
    if (cs) return cs === 'connected';
    const ics = entry?.pc?.iceConnectionState;
    return ics === 'connected' || ics === 'completed';
  }

  isPeerRelayReady(entry, now = Date.now()) {
    if (!entry) return false;
    if (now - entry.lastRelayAt < 6000) return true;
    if (this.isPeerP2pConnected(entry)) return false;
    return !entry.pc || now - entry.createdAt >= RELAY_FALLBACK_MS;
  }

  shouldRelayAudio(now = Date.now()) {
    for (const entry of this.conns.values()) {
      if (this.isPeerP2pConnected(entry) && !entry.sendStalled) continue;
      if (!entry.pc || entry.sendStalled || now - entry.createdAt >= RELAY_FALLBACK_MS) return true;
    }
    return false;
  }

  // True when this peer's direct audio plays through the Web Audio graph rather than its <audio> element.
  playsThroughGraph(entry) {
    return this.audioCtx?.state === 'running' && !!entry.waGain && !entry.graphSilent;
  }

  hasBlockedAudio() {
    const waRunning = this.audioCtx?.state === 'running';
    const now = Date.now();
    for (const entry of this.conns.values()) {
      if (now - entry.lastRelayAt < 2500 && !waRunning) return true;
      if (!entry.stream || this.playsThroughGraph(entry)) continue;
      if (entry.autoplayBlocked || entry.audioEl?.paused) return true;
    }
    return false;
  }

  connectedPeerCount() {
    let n = 0;
    for (const entry of this.conns.values()) {
      if (this.isPeerP2pConnected(entry)) n++;
    }
    return n;
  }

  relayPeerCount(now = Date.now()) {
    let n = 0;
    for (const entry of this.conns.values()) {
      if (!this.isPeerP2pConnected(entry) && this.isPeerRelayReady(entry, now)) n++;
    }
    return n;
  }

  setMode(mode) {
    const next = mode === 'all' ? 'all' : 'proximity';
    if (next === this.mode) return;
    this.mode = next;
    this.broadcastVoiceState();
    this.onState();
  }

  setPtt(on) {
    this.ptt = !!on;
    if (this.ptt) this.pttHeld = false;
    this.applyMicTrackState();
    this.onState();
  }

  setPttHeld(down) {
    this.pttWanted = this.ptt && !!down;
    if (!this.ptt) return;
    if (down && !this.micTrack) {
      if (this.micOpening) return;
      this.enableMic(false).then(ok => {
        // The key may have been released while the permission prompt was open.
        if (ok) { this.pttHeld = this.pttWanted; this.applyMicTrackState(); this.onState(); }
      });
      return;
    }
    if (this.pttHeld === !!down) return;
    this.pttHeld = !!down;
    this.applyMicTrackState();
    this.onState();
  }

  setDeafened(on) {
    this.deafened = !!on;
    if (!this.deafened) this.ensureAudioCtx();
    this.applyMicTrackState();
    this.broadcastVoiceState();
    this.onState();
  }

  setMasterVolume(vol) {
    this.masterVolume = clamp(Number(vol) || 0, 0, 1.5);
    this.onState();
  }

  togglePeerMute(peerId) {
    if (this.peerMutes.has(peerId)) this.peerMutes.delete(peerId);
    else this.peerMutes.add(peerId);
    this.onState();
  }

  setEnabled(on) {
    const next = !!on;
    if (next === this.enabled) return;
    this.enabled = next;
    if (!next) {
      this.stopMic();
      this.closeAllPeers();
      this.broadcastVoiceState();
    } else {
      this.ensureAudioCtx();
      this.syncPeers(this.network.peers);
      this.broadcastVoiceState();
    }
    this.onState();
  }

  async enableMic(silent = false) {
    if (!this.supported) {
      if (!silent) this.onToast('Voice chat is not supported in this browser.');
      return false;
    }
    if (!globalThis.navigator?.mediaDevices?.getUserMedia) {
      if (!silent) {
        this.onToast(isInAppBrowser() ? micErrorMessage()
          : globalThis.isSecureContext === false ? 'Browsers only allow the mic on an https:// page. Open the secure address of this server.'
            : 'This browser cannot use a microphone. Try Chrome, Safari, Edge or Firefox.');
      }
      return false;
    }
    this.ensureAudioCtx();
    try {
      if (this.micTrack?.readyState !== 'live') await this.openMic();
      this.micWanted = true;
      this.micRecoveryTries = 0;
      this.enabled = true;
      this.deafened = false;
      this.micMuted = false;
      this.applyMicTrackState();
      this.syncPeers(this.network.peers);
      this.unlockPlayback();
      this.broadcastVoiceState();
      this.onState();
      return true;
    } catch (err) {
      this.micMuted = true;
      if (!silent && err?.name !== 'RoomClosed') this.onToast(micErrorMessage(err));
      this.onState();
      return false;
    }
  }

  // Opens the microphone and wires it up. Concurrent callers share one permission prompt.
  openMic() {
    if (!this.micOpening) {
      this.syncAudioSession(true);
      this.micOpening = this.requestMicStream()
        .then(stream => this.useMicStream(stream))
        .finally(() => {
          this.micOpening = null;
          this.syncAudioSession();
          this.onState();
        });
    }
    return this.micOpening;
  }

  async requestMicStream() {
    const media = globalThis.navigator.mediaDevices;
    const clean = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    const tries = [clean, true];
    if (this.preferredMic) tries.unshift({ ...clean, deviceId: { exact: this.preferredMic } });
    let failure = null;
    const attempt = async audio => {
      const stream = await media.getUserMedia({ audio, video: false });
      if (stream.getAudioTracks()[0]) return stream;
      throw Object.assign(new Error('No audio input found.'), { name: 'NotFoundError' });
    };
    for (const audio of tries) {
      try { return await attempt(audio); } catch (err) {
        failure = err;
        // A refusal is final; asking again would only repeat the prompt.
        if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') throw err;
      }
    }
    // The default input is broken or in use: take any other microphone that works.
    const inputs = await media.enumerateDevices?.().catch(() => []) || [];
    for (const device of inputs) {
      if (device.kind !== 'audioinput' || !device.deviceId || device.deviceId === this.preferredMic) continue;
      try { return await attempt({ deviceId: { exact: device.deviceId } }); } catch {}
    }
    throw failure;
  }

  async useMicStream(stream) {
    // The room may have been left while the permission prompt was open.
    if (!this.network?.session) {
      for (const track of stream.getTracks()) track.stop();
      throw Object.assign(new Error('Room closed.'), { name: 'RoomClosed' });
    }
    this.releaseMicStream();
    const track = stream.getAudioTracks()[0];
    this.localStream = stream;
    this.micTrack = track;
    track.enabled = !this.effectivelyMuted;
    track.onended = () => { if (this.micTrack === track) this.recoverMic(300); };
    track.onmute = () => {
      // A phone call or another app took the mic. It normally comes back by itself; if not, reopen it.
      setTimeout(() => { if (this.micTrack === track && track.muted) this.recoverMic(0); }, 3000);
      this.onState();
    };
    track.onunmute = () => this.onState();
    this.tapMic();
    this.attachLocalTrackToPeers();
    await this.refreshMicDevices();
  }

  // Connects the mic to the level meter and the relay encoder.
  tapMic() {
    const ctx = this.audioCtx || this.ensureAudioCtx();
    if (!this.localStream || typeof ctx?.createMediaStreamSource !== 'function') return;
    let source = null;
    try { source = ctx.createMediaStreamSource(this.localStream); } catch {
      // Bluetooth headsets can run the mic at a different rate than the main context (Firefox refuses
      // to mix them), so read the mic in a context of its own.
      try {
        const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
        const rate = this.micTrack.getSettings?.().sampleRate;
        this.captureCtx = new AudioCtx(rate ? { sampleRate: rate } : undefined);
        this.captureCtx.resume?.().catch(() => {});
        source = this.captureCtx.createMediaStreamSource(this.localStream);
      } catch { return; }
    }
    const own = this.captureCtx || ctx;
    this.localSrc = source;
    this.localAnalyser = own.createAnalyser();
    this.localAnalyser.fftSize = 512;
    this.localSrc.connect(this.localAnalyser);
    this.ensureRelayCapture();
  }

  // Reopens a mic that stopped (unplugged, headset switched, call ended) without changing mute state.
  recoverMic(delay = 0) {
    if (!this.micWanted || this.micRecovery || this.micOpening || !this.network?.session) return;
    this.micRecovery = setTimeout(() => {
      this.micRecovery = 0;
      // Browsers refuse the mic to hidden pages; handleReturn() tries again when the player is back.
      if (!this.micWanted || globalThis.document?.hidden) return;
      if (this.micTrack?.readyState === 'live' && !this.micTrack.muted) return;
      this.openMic().then(() => {
        this.micRecoveryTries = 0;
        this.broadcastVoiceState();
      }, err => {
        this.micRecoveryTries += 1;
        if (this.micRecoveryTries < 4 && err?.name !== 'NotAllowedError') {
          this.recoverMic(1500 * this.micRecoveryTries);
          return;
        }
        this.stopMic();
        this.onToast('The mic disconnected. ' + micErrorMessage(err));
        this.broadcastVoiceState();
        this.onState();
      });
    }, delay);
    this.micRecovery?.unref?.();
  }

  // Refreshes the microphone list; resolves to true when the system default moved to another device.
  async refreshMicDevices() {
    const all = await globalThis.navigator?.mediaDevices?.enumerateDevices?.().catch(() => []) || [];
    const mics = all.filter(device => device.kind === 'audioinput');
    const main = mics.find(device => device.deviceId === 'default');
    const previous = this.defaultMic;
    this.defaultMic = main ? main.groupId + '|' + main.label : '';
    this.micDevices = mics.filter(device => device.deviceId && device.deviceId !== 'communications')
      .map((device, index) => ({ id: device.deviceId, label: device.label || 'Microphone ' + (index + 1) }));
    return !!previous && previous !== this.defaultMic;
  }

  async handleDeviceChange() {
    const defaultMoved = await this.refreshMicDevices();
    if (this.conns.size) this.ensureAudioCtx();
    if (this.micWanted && this.micTrack) {
      const using = this.micTrack.getSettings?.().deviceId;
      const preferredBack = this.preferredMic && using !== this.preferredMic &&
        this.micDevices.some(device => device.id === this.preferredMic);
      if (this.micTrack.readyState !== 'live') this.recoverMic(300);
      else if ((preferredBack || (defaultMoved && !this.preferredMic)) && performance.now() - this.lastAutoSwitch > 5000) {
        // Follow the headset the player just plugged in, as games and call apps do. Opening a Bluetooth
        // mic can itself report a device change, hence the pause between switches.
        this.lastAutoSwitch = performance.now();
        await this.openMic().catch(() => {});
      }
    }
    this.onState();
  }

  get currentMicId() {
    if (this.micDevices.some(device => device.id === this.preferredMic)) return this.preferredMic;
    return this.micTrack?.getSettings?.().deviceId || '';
  }

  async setMicDevice(id) {
    this.preferredMic = id === 'default' ? '' : String(id || '');
    try {
      if (this.preferredMic) globalThis.localStorage?.setItem(MIC_KEY, this.preferredMic);
      else globalThis.localStorage?.removeItem(MIC_KEY);
    } catch {}
    if (!this.micTrack) return;
    try { await this.openMic(); } catch (err) { this.onToast(micErrorMessage(err)); }
  }

  // Back from another app, a call or a locked screen.
  handleReturn() {
    this.unlockPlayback();
    if (this.micWanted && this.micTrack?.readyState !== 'live') this.recoverMic(200);
    else if (this.micTrack?.muted) this.recoverMic(1500);
    this.reconnectPeers();
  }

  async toggleMic() {
    if (!this.enabled) this.setEnabled(true);
    if (!this.micTrack || this.micTrack.readyState !== 'live') {
      return await this.enableMic(false);
    }
    if (this.ptt) {
      this.setPttHeld(!this.pttHeld);
      return true;
    }
    if (this.deafened) {
      this.deafened = false;
      this.micMuted = false;
    } else this.micMuted = !this.micMuted;
    this.unlockPlayback();
    this.applyMicTrackState();
    this.broadcastVoiceState();
    this.onState();
    return true;
  }

  applyMicTrackState() {
    const active = !this.effectivelyMuted;
    if (this.micTrack) this.micTrack.enabled = active;
    if (!active && this.localSpeaking) {
      this.localSpeaking = false;
      this.onSpeaking('self', false);
    }
  }

  ensureRelayCapture() {
    const ctx = this.captureCtx || this.audioCtx;
    const source = this.localSrc;
    if (this.relayProc || this.captureLoading || !ctx || !source) return;
    const listen = node => {
      const sink = ctx.createGain();
      sink.gain.value = 0;
      source.connect(node);
      node.connect(sink);
      sink.connect(ctx.destination);
      this.resetRelayEncoder();
      this.relayProc = node;
      this.relaySink = sink;
    };
    if (ctx.audioWorklet && typeof globalThis.AudioWorkletNode === 'function' && !this.workletFailed) {
      ctx.campusVoiceModule ||= ctx.audioWorklet.addModule(new URL('./voice-capture.js', import.meta.url).href);
      const token = this.captureLoading = {};
      const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('Worklet timed out.')), 4000));
      Promise.race([ctx.campusVoiceModule, timeout]).then(() => {
        if (this.captureLoading !== token || this.localSrc !== source) return;
        const node = new globalThis.AudioWorkletNode(ctx, 'campus-voice-capture', {
          numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit'
        });
        node.port.onmessage = ({ data }) => this.handleCapture(data, ctx.sampleRate);
        listen(node);
      }).catch(() => { this.workletFailed = true; }).finally(() => {
        if (this.captureLoading !== token) return;
        this.captureLoading = null;
        if (!this.relayProc) this.ensureRelayCapture();
      });
      return;
    }
    if (typeof ctx.createScriptProcessor !== 'function') return;
    try {
      const proc = ctx.createScriptProcessor(2048, 1, 1);
      proc.onaudioprocess = ev => this.handleCapture(ev.inputBuffer.getChannelData(0), ctx.sampleRate || 48_000);
      listen(proc);
    } catch {}
  }

  resetRelayEncoder() {
    this.relayBuf = new Float32Array(RELAY_FRAME_SAMPLES);
    this.relayFill = 0;
    this.relayAdpcm = { predictor: 0, index: 0 };
    this.relayHeld = null;
    this.resampler = null;
  }

  // Compresses mic audio for players who have no direct link. Called on every captured block.
  handleCapture(input, inRate) {
    if (this.effectivelyMuted || !this.shouldRelayAudio()) {
      if (this.relayFill || this.relayHeld) this.resetRelayEncoder();
      return;
    }
    const rate = Math.round(Math.min(inRate, RELAY_SAMPLE_RATE));
    if (!this.resampler || this.resamplerRate !== inRate) {
      this.resampler = new StreamResampler(inRate, rate);
      this.resamplerRate = inRate;
    }
    this.resampler.process(input, sample => {
      this.relayBuf[this.relayFill++] = sample;
      if (this.relayFill === RELAY_FRAME_SAMPLES) {
        this.relayFill = 0;
        this.sendRelayFrame(this.relayBuf, rate);
      }
    });
  }

  sendRelayFrame(samples, rate) {
    const start = this.relayAdpcm;
    const enc = encodeImaAdpcm(samples, start);
    this.relayAdpcm = { predictor: enc.predictor, index: enc.index };
    this.relayFrameNo += 1;
    const frame = { r: rate, i: start.index, p: start.predictor, d: bytesToBase64(enc.data), n: this.relayFrameNo };
    // Speech detection relative to the room's background noise, so soft voices are not cut off.
    this.noiseFloor += (enc.rms - this.noiseFloor) * (enc.rms < this.noiseFloor ? .3 : .01);
    const now = performance.now();
    if (enc.rms > clamp(this.noiseFloor * 2.5, .0035, .02)) this.vadHoldUntil = now + 500;
    const send = payload => this.network.sendSignal('all', 'voice-pcm', payload).catch(() => {});
    if (now <= this.vadHoldUntil) {
      // The frame before speech was detected holds the start of the first word.
      if (this.relayHeld) send(this.relayHeld);
      this.relayHeld = null;
      send(frame);
    } else this.relayHeld = frame;
  }

  // Lets go of the current mic and everything attached to it, leaving the player's settings alone.
  releaseMicStream() {
    this.captureLoading = null;
    if (this.relayProc) {
      try {
        this.relayProc.onaudioprocess = null;
        if (this.relayProc.port) this.relayProc.port.onmessage = null;
        this.relayProc.disconnect();
      } catch {}
      this.relayProc = null;
    }
    for (const key of ['relaySink', 'localSrc', 'localAnalyser']) {
      if (this[key]) { try { this[key].disconnect(); } catch {} }
      this[key] = null;
    }
    try { this.captureCtx?.close?.()?.catch?.(() => {}); } catch {}
    this.captureCtx = null;
    this.resetRelayEncoder();
    this.micLevel = 0;
    if (this.micTrack) this.micTrack.onended = this.micTrack.onmute = this.micTrack.onunmute = null;
    for (const track of this.localStream?.getTracks?.() || []) track.stop?.();
    this.localStream = null;
    this.micTrack = null;
  }

  stopMic() {
    this.micWanted = false;
    if (this.micRecovery) clearTimeout(this.micRecovery);
    this.micRecovery = 0;
    this.micRecoveryTries = 0;
    this.releaseMicStream();
    for (const entry of this.conns.values()) {
      for (const trans of this.audioTransceivers(entry)) trans.sender.replaceTrack(null)?.catch?.(() => {});
    }
    this.micMuted = true;
    this.pttHeld = false;
    this.syncAudioSession();
    if (this.localSpeaking) {
      this.localSpeaking = false;
      this.onSpeaking('self', false);
    }
  }

  broadcastVoiceState(force = true) {
    if (!this.network?.session) return;
    const now = performance.now();
    if (!force && now - this.lastUiBroadcast < 120) return;
    this.lastUiBroadcast = this.lastStateSent = now;
    this.network.sendSignal('all', 'voice-state', {
      enabled: this.enabled && !this.deafened,
      muted: this.effectivelyMuted,
      mode: this.mode
    }).catch(() => {});
  }

  attachLocalTrackToPeers() {
    if (!this.micTrack || !this.localStream) return;
    for (const entry of this.conns.values()) {
      this.bindSender(entry);
    }
  }

  audioTransceivers(entry) {
    return (entry.pc?.getTransceivers?.() || []).filter(t => t.sender && !t.stopped &&
      (t.sender.track?.kind === 'audio' || t.receiver?.track?.kind === 'audio'));
  }

  /*
   * Puts the mic on the peer's existing audio line. Every link is negotiated to carry sound both ways from
   * the start, so turning the mic on, off or over to another device needs no new handshake.
   */
  async bindSender(entry) {
    if (!this.micTrack || !this.localStream || !entry.pc || entry.pc.signalingState === 'closed') return;
    const [trans] = this.audioTransceivers(entry);
    // No line yet: the other side's offer is on its way and applyHandshake() attaches the mic to it.
    if (!trans) return;
    entry.sendStalled = false;
    entry.sendChecks = 0;
    await trans.sender.replaceTrack(this.micTrack).catch(() => {});
    const sends = !trans.currentDirection || /send/.test(trans.currentDirection);
    if (trans.direction !== 'sendrecv') trans.direction = 'sendrecv';
    if (!sends) await this.negotiatePeer(entry);
  }

  async negotiatePeer(entry, opts = {}) {
    const pc = entry.pc;
    if (!pc || pc.signalingState === 'closed') return;
    if (pc.signalingState !== 'stable') {
      if (opts.forceRollback && !entry.makingOffer) {
        await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
      }
      if (pc.signalingState !== 'stable') {
        entry.needsNegotiation = true;
        return;
      }
    }
    if (entry.makingOffer) {
      entry.needsNegotiation = true;
      return;
    }
    const gen = entry.signalGen;
    try {
      entry.makingOffer = true;
      entry.needsNegotiation = false;
      const offer = await pc.createOffer(opts);
      if (entry.signalGen !== gen || pc.signalingState !== 'stable') {
        entry.needsNegotiation = true;
        return;
      }
      await pc.setLocalDescription(offer);
      if (pc.localDescription?.sdp) {
        await this.network.sendSignal(entry.peerId, 'voice-offer', {
          type: 'offer', sdp: pc.localDescription.sdp
        }).catch(() => {});
      }
    } catch {}
    finally {
      entry.makingOffer = false;
      entry.initialConnecting = false;
    }
  }

  syncPeers(peersMap) {
    if (!this.enabled || !this.supported || !this.network?.session) {
      this.closeAllPeers();
      return;
    }
    const me = this.network.session.id;
    const now = Date.now();
    let joined = false;
    const activeIds = new Set();
    for (const [peerId, state] of peersMap.entries()) {
      if (peerId === me) continue;
      activeIds.add(peerId);
      if (!this.conns.has(peerId)) {
        const entry = this.connectPeer(peerId, state.peer?.name || 'Explorer');
        if (entry) entry.seenInRoom = joined = true;
      } else {
        const entry = this.conns.get(peerId);
        entry.seenInRoom = true;
        if (state.peer?.name) entry.name = state.peer.name;
      }
    }
    for (const [peerId, entry] of [...this.conns.entries()]) {
      if (activeIds.has(peerId)) continue;
      // Preserve a connection opened by an early voice-offer until hello/pose catches up or grace expires.
      if (!entry.seenInRoom && now - Math.max(entry.createdAt, entry.lastSignalAt) < 8000) continue;
      this.closePeer(peerId);
    }
    // Newcomers need to know whether this player is on room radio.
    if (joined) this.broadcastVoiceState();
  }

  openPeerConnection() {
    if (typeof globalThis.RTCPeerConnection === 'undefined') return null;
    try {
      return new globalThis.RTCPeerConnection({ iceServers: iceServers(), iceCandidatePoolSize: 2 });
    } catch {
      return null; // Disabled by policy or a privacy extension: the relay carries this player's voice.
    }
  }

  connectPeer(peerId, name) {
    const me = this.network?.session?.id;
    if (!me) return null;
    const pc = this.openPeerConnection();
    const entry = {
      peerId,
      name,
      pc,
      polite: me > peerId,
      makingOffer: false,
      needsNegotiation: false,
      ignoreOffer: false,
      initialConnecting: true,
      retries: 0,
      retryAt: 0,
      work: Promise.resolve(),
      sendStalled: false,
      sendChecks: 0,
      sentBytes: 0,
      graphSilent: false,
      silentPolls: 0,
      signalGen: 0,
      seenInRoom: false,
      createdAt: Date.now(),
      lastSignalAt: 0,
      lastRelayAt: -Infinity,
      relayPacer: new RelayPacer(),
      retryTimer: 0,
      autoplayBlocked: false,
      analyserActive: false,
      stream: null,
      audioEl: null,
      source: null,
      filter: null,
      panner: null,
      waGain: null,
      analyser: null,
      relayFilter: null,
      relayPanner: null,
      relayGain: null,
      speaking: false,
      lastSpeakAt: -Infinity,
      remoteState: { enabled: true, muted: true, mode: 'proximity' },
      iceQueue: []
    };
    this.conns.set(peerId, entry);

    if (!pc) return entry;

    // One side opens the audio line and the other answers on it, so the two offers never collide.
    if (!entry.polite) {
      if (typeof pc.addTransceiver === 'function') pc.addTransceiver(this.micTrack || 'audio', { direction: 'sendrecv' });
      else if (this.micTrack) pc.addTrack(this.micTrack, this.localStream);
    }

    pc.onnegotiationneeded = () => {
      if (entry.polite && pc.currentRemoteDescription === null) return;
      if (entry.initialConnecting && entry.makingOffer) return;
      this.negotiatePeer(entry);
    };

    pc.onsignalingstatechange = () => {
      if (pc.signalingState === 'stable' && entry.needsNegotiation) {
        entry.needsNegotiation = false;
        this.negotiatePeer(entry);
      }
    };

    pc.onconnectionstatechange = pc.oniceconnectionstatechange = () => {
      if (this.conns.get(peerId) !== entry) return;
      if (this.isPeerP2pConnected(entry)) {
        clearTimeout(entry.retryTimer);
        entry.retryTimer = entry.retries = 0;
      } else {
        const lost = [pc.connectionState, pc.iceConnectionState].some(state => state === 'failed' || state === 'disconnected');
        this.retryPeer(entry, lost && !entry.retries ? 1200 : undefined);
      }
      this.onState();
    };

    pc.onicecandidate = ({ candidate }) => {
      if (!candidate || !candidate.candidate) return;
      this.network.sendSignal(peerId, 'voice-ice', {
        candidate: candidate.candidate,
        sdpMid: candidate.sdpMid ?? null,
        sdpMLineIndex: candidate.sdpMLineIndex ?? null
      }).catch(() => {});
    };

    pc.ontrack = ({ track }) => {
      if (!track || track.kind !== 'audio') return;
      track.onunmute = () => { this.ensureRemoteTracksBound(entry); this.unlockPlayback(); };
      this.ensureRemoteTracksBound(entry);
      this.onState();
    };

    this.retryPeer(entry);
    if (!entry.polite) this.negotiatePeer(entry);
    return entry;
  }

  /*
   * Keeps trying for a direct link for as long as the player is in the room: a lost offer, a switch from
   * Wi-Fi to mobile data or a sleeping phone all recover. The relay carries speech in the meantime.
   */
  retryPeer(entry, delay = RETRY_DELAYS[Math.min(entry.retries, RETRY_DELAYS.length - 1)]) {
    const pc = entry.pc;
    if (!pc || pc.signalingState === 'closed') return;
    const due = Date.now() + delay;
    if (entry.retryTimer) {
      if (entry.retryAt <= due) return;
      clearTimeout(entry.retryTimer);
    }
    entry.retryAt = due;
    entry.retryTimer = setTimeout(() => {
      entry.retryTimer = 0;
      if (this.conns.get(entry.peerId) !== entry || pc.signalingState === 'closed' || this.isPeerP2pConnected(entry)) return;
      entry.retries += 1;
      if (!entry.polite) this.negotiatePeer(entry, { iceRestart: true, forceRollback: true });
      this.retryPeer(entry);
      this.onState();
    }, delay);
    entry.retryTimer?.unref?.();
  }

  // The device changed networks or woke up: retry links that are down right away.
  reconnectPeers() {
    for (const entry of this.conns.values()) {
      if (this.isPeerP2pConnected(entry)) continue;
      entry.retries = 0;
      this.retryPeer(entry, 600);
    }
  }

  buildSpatialChain(ctx) {
    if (!ctx || typeof ctx.createGain !== 'function') return null;
    const filter = typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;
    if (filter) { filter.type = 'lowpass'; filter.frequency.value = 18_000; }
    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    let tail = null;
    const head = filter || panner || gain;
    if (filter) tail = filter;
    if (panner) { if (tail) tail.connect(panner); tail = panner; }
    if (tail) tail.connect(gain);
    gain.connect(ctx.destination);
    return { head, filter, panner, gain };
  }

  ensureWebAudioGraph(entry, stream) {
    if (!stream || entry.source) return;
    const ctx = this.audioCtx || this.ensureAudioCtx();
    if (!ctx || typeof ctx.createMediaStreamSource !== 'function') return;
    try {
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const chain = this.buildSpatialChain(ctx);
      if (!chain) return;
      source.connect(analyser);
      source.connect(chain.head);
      Object.assign(entry, { source, analyser, filter: chain.filter, panner: chain.panner, waGain: chain.gain });
    } catch {}
  }

  ensureRelayGraph(entry, ctx) {
    if (!ctx || entry.relayGain) return;
    try {
      const chain = this.buildSpatialChain(ctx);
      if (!chain) return;
      Object.assign(entry, { relayHead: chain.head, relayFilter: chain.filter, relayPanner: chain.panner, relayGain: chain.gain });
    } catch {}
  }

  // Some older Safari versions reject low sample rates, so fall back to the context's own rate.
  relayBuffer(ctx, samples, rate) {
    const fill = (data, at) => {
      const buf = ctx.createBuffer(1, data.length, at);
      buf.getChannelData(0).set(data);
      return buf;
    };
    try { return fill(samples, rate); } catch {
      return fill(downsampleLinear(samples, rate, ctx.sampleRate), ctx.sampleRate);
    }
  }

  handleRelayPcm(entry, payload) {
    if (this.deafened || this.peerMutes.has(entry.peerId)) return;
    const hasLiveP2p = this.isPeerP2pConnected(entry) &&
      entry.stream?.getAudioTracks?.().some(t => t.readyState === 'live' && !t.muted);
    if (hasLiveP2p) return;
    const prevRecent = Date.now() - entry.lastRelayAt < 6000;
    entry.lastRelayAt = Date.now();
    if (!prevRecent) this.onState();
    const ctx = this.audioCtx || this.ensureAudioCtx();
    if (!ctx || typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') return;
    this.ensureRelayGraph(entry, ctx);
    if (!entry.relayHead) return;
    const samples = decodeImaAdpcm(base64ToBytes(payload.d), payload.p, payload.i);
    if (!samples.length) return;
    let sumSq = 0;
    for (let i = 0; i < samples.length; i++) sumSq += samples[i] * samples[i];
    if (Math.sqrt(sumSq / samples.length) > .012) entry.lastSpeakAt = performance.now();
    if (ctx.state !== 'running') return;
    const slot = entry.relayPacer.schedule(ctx.currentTime, samples.length / payload.r, payload.n ?? null);
    if (!slot) return;
    // Ease into speech after a gap so it does not start with a click.
    if (slot.fresh) for (let i = 0, n = Math.min(64, samples.length); i < n; i++) samples[i] *= i / n;
    const src = ctx.createBufferSource();
    src.buffer = this.relayBuffer(ctx, samples, payload.r);
    src.connect(entry.relayHead);
    src.start(slot.at);
  }

  // Picks the peer's audio line that actually carries sound and plays it.
  ensureRemoteTracksBound(entry) {
    const tracks = (entry.pc?.getReceivers?.() || []).map(rec => rec.track)
      .filter(track => track?.kind === 'audio' && track.readyState === 'live');
    if (!tracks.length) return;
    const current = entry.stream?.getAudioTracks?.()[0];
    if (tracks.includes(current) && !current.muted) return;
    const next = tracks.find(track => track.muted === false) || (tracks.includes(current) ? current : tracks.at(-1));
    if (next === current) return;
    next.onunmute = () => { this.ensureRemoteTracksBound(entry); this.unlockPlayback(); };
    this.setupRemoteAudio(entry, new MediaStream([next]));
  }

  setupRemoteAudio(entry, stream) {
    const existingTrack = entry.stream?.getAudioTracks?.()[0];
    const nextTrack = stream?.getAudioTracks?.()[0];
    if (entry.audioEl && existingTrack && nextTrack && existingTrack === nextTrack) {
      if (entry.audioEl.srcObject !== stream) entry.audioEl.srcObject = stream;
      if (entry.audioEl.paused) entry.audioEl.play?.().catch(() => {});
      return;
    }
    for (const key of ['source', 'filter', 'panner', 'waGain', 'analyser']) {
      if (entry[key]) {
        try { entry[key].disconnect(); } catch {}
        entry[key] = null;
      }
    }
    entry.stream = stream;
    entry.graphSilent = false;
    entry.silentPolls = 0;
    entry.analyserActive = false;
    if (typeof document !== 'undefined') {
      let el = entry.audioEl;
      if (!el) {
        el = document.createElement('audio');
        el.autoplay = true;
        el.playsInline = true;
        this.ensureAudioBin()?.appendChild(el);
        entry.audioEl = el;
      }
      // Chrome only feeds remote audio to the graph while an element also holds the stream.
      this.ensureWebAudioGraph(entry, stream);
      el.srcObject = stream;
      el.muted = this.playsThroughGraph(entry) || this.deafened || this.peerMutes.has(entry.peerId);
      el.volume = 0;
      const playAttempt = el.play?.();
      if (playAttempt && typeof playAttempt.then === 'function') {
        playAttempt.then(() => {
          if (entry.autoplayBlocked) {
            entry.autoplayBlocked = false;
            this.onState();
          }
        }).catch(() => {
          entry.autoplayBlocked = true;
          this.onState();
        });
      }
    }
  }

  async handleSignal(sig) {
    if (!sig || !this.enabled || !this.supported || !this.network?.session) return;
    const me = this.network.session.id;
    if (sig.fromId === me) return;
    if (sig.kind === 'voice-state') {
      const entry = this.conns.get(sig.fromId);
      if (entry) {
        entry.remoteState = sig.payload;
        if (sig.payload.muted && entry.speaking) {
          entry.speaking = false;
          this.onSpeaking(entry.peerId, false);
        }
        this.onState();
      }
      return;
    }
    if (sig.toId !== me && !(sig.toId === 'all' && sig.kind === 'voice-pcm')) return;
    let entry = this.conns.get(sig.fromId);
    if (!entry) {
      const peerName = this.network.peers.get(sig.fromId)?.peer?.name || sig.fromName || 'Explorer';
      entry = this.connectPeer(sig.fromId, peerName);
      if (!entry) return;
      if (this.network.peers.has(sig.fromId)) entry.seenInRoom = true;
    }
    entry.lastSignalAt = Date.now();
    if (sig.kind === 'voice-pcm') {
      this.handleRelayPcm(entry, sig.payload);
      return;
    }
    if (!entry.pc) return;
    // Handshake steps are asynchronous; run them one at a time in the order they arrived.
    entry.work = entry.work.then(() => this.applyHandshake(entry, sig)).catch(() => {});
    await entry.work;
  }

  async applyHandshake(entry, sig) {
    const pc = entry.pc;
    if (pc.signalingState === 'closed') return;
    if (sig.kind === 'voice-ice') {
      if (entry.ignoreOffer) return;
      if (pc.remoteDescription) await pc.addIceCandidate(sig.payload);
      else if (entry.iceQueue.length < 64) entry.iceQueue.push(sig.payload);
      return;
    }
    const offerCollision = sig.kind === 'voice-offer' && (entry.makingOffer || pc.signalingState !== 'stable');
    entry.ignoreOffer = !entry.polite && offerCollision;
    if (entry.ignoreOffer) return;
    entry.signalGen += 1;
    await pc.setRemoteDescription(sig.payload);
    while (entry.iceQueue.length) await pc.addIceCandidate(entry.iceQueue.shift()).catch(() => {});
    if (sig.kind === 'voice-offer') {
      // Answer ready to talk even with the mic still off, so it can be switched on later instantly.
      for (const trans of this.audioTransceivers(entry)) {
        if (trans.direction !== 'sendrecv') trans.direction = 'sendrecv';
        if (this.micTrack) await trans.sender.replaceTrack(this.micTrack).catch(() => {});
      }
      await pc.setLocalDescription(await pc.createAnswer());
      if (pc.localDescription?.sdp) {
        await this.network.sendSignal(sig.fromId, 'voice-answer', {
          type: 'answer', sdp: pc.localDescription.sdp
        }).catch(() => {});
      }
    }
    this.ensureRemoteTracksBound(entry);
    if (pc.signalingState === 'stable' && entry.needsNegotiation) {
      entry.needsNegotiation = false;
      this.negotiatePeer(entry);
    }
  }

  // Once a second: refresh what others know about us, and check that live links really carry sound.
  maintain() {
    if (!this.network?.session) return;
    if (this.conns.size && performance.now() - this.lastStateSent > VOICE_STATE_MS) this.broadcastVoiceState();
    if (this.micTrack && !this.relayProc) this.ensureRelayCapture();
    const sending = !this.effectivelyMuted && !this.micTrack.muted;
    for (const entry of this.conns.values()) {
      if (!this.isPeerP2pConnected(entry) || !entry.pc.getStats) continue;
      const checkGraph = this.playsThroughGraph(entry) && !entry.analyserActive;
      if (!sending) entry.sendChecks = 0;
      if (!sending && !checkGraph) continue;
      entry.pc.getStats().then(stats => {
        let sent = 0, level = 0;
        stats.forEach(rep => {
          const kind = rep.kind || rep.mediaType;
          if (rep.type === 'outbound-rtp' && kind === 'audio') sent += rep.bytesSent || 0;
          if (rep.type === 'inbound-rtp' && kind === 'audio') level = Math.max(level, rep.audioLevel || 0);
        });
        if (sending) {
          // Connected but nothing leaves this device: hand over to the relay until it does.
          entry.sendChecks = sent > entry.sentBytes ? 0 : entry.sendChecks + 1;
          entry.sendStalled = entry.sendChecks >= 3;
          entry.sentBytes = sent;
        }
        if (checkGraph && level > .01 && entry.analyser) {
          // Sound arrives but the audio graph stays silent: play it through the <audio> element instead.
          if (this.readRms(entry.analyser) > .001) entry.analyserActive = true;
          else if (++entry.silentPolls >= 3) entry.graphSilent = true;
        }
      }).catch(() => {});
    }
  }

  readRms(analyser) {
    if (!analyser) return 0;
    const len = analyser.fftSize;
    if (!this.rmsBuf || this.rmsBuf.length !== len) this.rmsBuf = new Uint8Array(len);
    analyser.getByteTimeDomainData(this.rmsBuf);
    let sum = 0;
    for (let i = 0; i < len; i++) {
      const d = (this.rmsBuf[i] - 128) / 128;
      sum += d * d;
    }
    return Math.sqrt(sum / len);
  }

  updateSpatial(player, cameraYaw, peersMap, time = performance.now()) {
    if (time - this.lastMaintain > 1000) {
      this.lastMaintain = time;
      this.maintain();
    }
    if (this.localAnalyser && !this.effectivelyMuted) {
      const rms = this.readRms(this.localAnalyser);
      this.micLevel = Math.max(rms, this.micLevel * .86);
      if (rms > .014) this.lastLocalTalkAt = time;
      const talking = time - this.lastLocalTalkAt < 260;
      if (talking !== this.localSpeaking) {
        this.localSpeaking = talking;
        this.onSpeaking('self', talking);
      }
    } else {
      this.micLevel = 0;
      if (this.localSpeaking) {
        this.localSpeaking = false;
        this.onSpeaking('self', false);
      }
    }

    const pollStats = time - this.lastStatsPoll > 220;
    if (pollStats) this.lastStatsPoll = time;
    const ctx = this.audioCtx;
    const waRunning = ctx?.state === 'running';
    const nowT = ctx ? ctx.currentTime : 0;
    let changedTalk = false;
    for (const [peerId, entry] of this.conns) {
      const peerState = peersMap.get(peerId);
      const pose = peerState ? this.network.poseOf(peerState) : null;
      const mix = computeSpatialMix(player, cameraYaw, pose, {
        // Someone speaking on room radio is heard everywhere, whatever this player's own setting.
        mode: entry.remoteState.mode === 'all' ? 'all' : this.mode,
        masterVolume: this.masterVolume,
        peerVolume: this.peerVolumes.get(peerId) ?? 1,
        deafened: this.deafened,
        peerMuted: this.peerMutes.has(peerId)
      });
      if (entry.stream && !entry.waGain && waRunning) this.ensureWebAudioGraph(entry, entry.stream);
      const viaGraph = this.playsThroughGraph(entry);
      if (entry.audioEl) {
        // iPhones ignore element volume, so distance can only be heard through the graph; the element
        // then just keeps the stream flowing, silently.
        const muteEl = viaGraph || this.deafened || this.peerMutes.has(peerId);
        if (entry.audioEl.muted !== muteEl) entry.audioEl.muted = muteEl;
        entry.audioEl.volume = !viaGraph && mix.audible ? clamp(mix.gain, 0, 1) : 0;
      }
      if (entry.waGain && ctx) {
        entry.waGain.gain.setTargetAtTime(viaGraph && mix.audible ? mix.gain : 0, nowT, .045);
        if (entry.filter) entry.filter.frequency.setTargetAtTime(mix.freq, nowT, .06);
        if (entry.panner) entry.panner.pan.setTargetAtTime(mix.pan, nowT, .045);
      }
      if (entry.relayGain && ctx) {
        const relayTarget = waRunning && mix.audible ? mix.gain : 0;
        entry.relayGain.gain.setTargetAtTime(relayTarget, nowT, .045);
        if (entry.relayFilter) entry.relayFilter.frequency.setTargetAtTime(mix.freq, nowT, .06);
        if (entry.relayPanner) entry.relayPanner.pan.setTargetAtTime(mix.pan, nowT, .045);
      }
      if (mix.audible) {
        let rms = 0;
        if (entry.analyser) {
          rms = this.readRms(entry.analyser);
          if (rms > .001) entry.analyserActive = true;
          if (rms > .016) entry.lastSpeakAt = time;
        }
        if ((!entry.analyser || !entry.analyserActive) && pollStats && entry.pc?.getStats) {
          entry.pc.getStats().then(stats => {
            stats.forEach(rep => {
              if (rep.type === 'inbound-rtp' && rep.kind === 'audio' && (rep.audioLevel || 0) > .015) {
                entry.lastSpeakAt = performance.now();
              }
            });
          }).catch(() => {});
        }
        const speaking = time - entry.lastSpeakAt < 340;
        if (speaking !== entry.speaking) {
          entry.speaking = speaking;
          this.onSpeaking(entry.peerId, speaking, mix.distance);
          changedTalk = true;
        }
      } else if (entry.speaking) {
        entry.speaking = false;
        this.onSpeaking(entry.peerId, false, mix.distance);
        changedTalk = true;
      }
    }
    return changedTalk;
  }

  activeSpeakers(peersMap, player) {
    const out = [];
    if (this.localSpeaking || (!this.effectivelyMuted && this.ptt && this.pttHeld)) {
      out.push({ id: 'self', name: this.network?.session?.name || 'You', self: true, distance: 0 });
    }
    for (const [peerId, entry] of this.conns) {
      if (!entry.speaking) continue;
      const state = peersMap.get(peerId);
      const pose = state ? this.network.poseOf(state) : null;
      const distance = pose ? Math.round(Math.hypot(pose.x - player.x, pose.z - player.z)) : null;
      out.push({ id: peerId, name: state?.peer?.name || entry.name, self: false, distance });
    }
    return out;
  }

  teardownAudio(entry) {
    if (entry.audioEl) {
      try { entry.audioEl.pause?.(); entry.audioEl.srcObject = null; entry.audioEl.remove?.(); } catch {}
      entry.audioEl = null;
    }
    entry.autoplayBlocked = false;
    for (const key of ['source', 'filter', 'panner', 'waGain', 'analyser', 'relayFilter', 'relayPanner', 'relayGain']) {
      if (entry[key]) {
        try { entry[key].disconnect(); } catch {}
        entry[key] = null;
      }
    }
    entry.relayHead = null;
    entry.relayPacer = new RelayPacer();
    entry.stream = null;
  }

  closePeer(peerId) {
    const entry = this.conns.get(peerId);
    if (!entry) return;
    if (entry.retryTimer) clearTimeout(entry.retryTimer);
    entry.retryTimer = 0;
    if (entry.speaking) {
      entry.speaking = false;
      this.onSpeaking(peerId, false);
    }
    this.teardownAudio(entry);
    try { entry.pc?.close(); } catch {}
    this.conns.delete(peerId);
  }

  closeAllPeers() {
    for (const peerId of [...this.conns.keys()]) this.closePeer(peerId);
  }

  destroy() {
    try {
      globalThis.navigator?.mediaDevices?.removeEventListener?.('devicechange', this.onDevices);
      if (typeof document !== 'undefined') document.removeEventListener?.('visibilitychange', this.onPageReturn);
      globalThis.removeEventListener?.('online', this.onNetwork);
      globalThis.navigator?.connection?.removeEventListener?.('change', this.onNetwork);
    } catch {}
    this.stopMic();
    this.closeAllPeers();
    try { this.audioCtx?.close(); } catch {}
    this.audioCtx = null;
  }
}
