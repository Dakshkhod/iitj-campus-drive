/*
 * Live WebRTC + Web Audio spatial voice chat for IITJ Campus Drive.
 * Supports two switchable modes:
 *   - 'proximity' (GTA RP Online): distance fade (full up to 7 m, smoothly decaying to 0 at 36 m),
 *     subtle acoustic distance lowpass rolloff, and 3D stereo panning aligned with camera heading.
 *   - 'all' (Valorant / PUBG room radio): full crystal-clear voice across the whole campus room.
 */

export const PROXIMITY_FULL_DIST = 7;
export const PROXIMITY_MAX_DIST = 36;
const RELAY_FALLBACK_MS = 4200;
const RELAY_SAMPLE_RATE = 11_025;
const RELAY_FRAME_SAMPLES = 1764; // ~160 ms mono @ 11,025 Hz (even length for 4-bit ADPCM)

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
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun3.l.google.com:19302', 'stun:stun4.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.relay.metered.ca:80' }
];
const iceServers = () => Array.isArray(globalThis.CAMPUS_ICE_SERVERS) && globalThis.CAMPUS_ICE_SERVERS.length
  ? globalThis.CAMPUS_ICE_SERVERS : DEFAULT_ICE_SERVERS;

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
    this.micRequested = false;
    this.micMuted = true;
    this.deafened = false;
    this.masterVolume = .95;
    this.peerMutes = new Set();
    this.peerVolumes = new Map();
    this.conns = new Map();
    this.localStream = null;
    this.micTrack = null;
    this.audioCtx = null;
    this.localAnalyser = null;
    this.localSrc = null;
    this.relayProc = null;
    this.relaySink = null;
    this.relayBuf = [];
    this.relayAdpcm = { predictor: 0, index: 0 };
    this.vadHoldUntil = -Infinity;
    this.localSpeaking = false;
    this.lastLocalTalkAt = -Infinity;
    this.rmsBuf = null;
    this.lastUiBroadcast = 0;
    this.lastStatsPoll = 0;
    this.audioBin = null;
  }

  get effectivelyMuted() {
    if (!this.enabled || this.deafened || !this.micTrack) return true;
    if (this.ptt) return !this.pttHeld;
    return this.micMuted;
  }

  get supported() {
    return typeof globalThis.RTCPeerConnection !== 'undefined' && typeof globalThis.navigator !== 'undefined';
  }

  syncAudioSession() {
    try {
      if (globalThis.navigator?.audioSession) {
        globalThis.navigator.audioSession.type = this.micTrack ? 'play-and-record' : 'playback';
      }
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
          this.onState();
        }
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
    const ics = entry?.pc?.iceConnectionState;
    return cs === 'connected' || ics === 'connected' || ics === 'completed';
  }

  isPeerRelayReady(entry, now = Date.now()) {
    if (!entry) return false;
    if (now - entry.lastRelayAt < 6000) return true;
    if (this.isPeerP2pConnected(entry)) return false;
    return !entry.pc || now - entry.createdAt >= RELAY_FALLBACK_MS;
  }

  shouldRelayAudio(now = Date.now()) {
    for (const entry of this.conns.values()) {
      if (!this.isPeerP2pConnected(entry) && (!entry.pc || now - entry.createdAt >= RELAY_FALLBACK_MS)) {
        return true;
      }
    }
    return false;
  }

  hasBlockedAudio() {
    const waRunning = this.audioCtx?.state === 'running';
    const now = Date.now();
    for (const entry of this.conns.values()) {
      if (now - entry.lastRelayAt < 2500 && !waRunning) return true;
      if (!entry.stream) continue;
      const elPaused = entry.autoplayBlocked || !!entry.audioEl?.paused;
      if (elPaused && (!waRunning || !entry.waGain)) return true;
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
    if (!this.ptt) return;
    if (down && !this.micTrack && !this.micRequested) {
      this.enableMic(true).then(ok => {
        if (ok) { this.pttHeld = true; this.applyMicTrackState(); this.onState(); }
      });
      return;
    }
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
      if (!silent) this.onToast('Microphone access requires HTTPS or localhost.');
      return false;
    }
    this.ensureAudioCtx();
    if (this.micTrack && this.micTrack.readyState === 'live') return true;
    this.micRequested = true;
    try {
      this.syncAudioSession();
      const stream = await globalThis.navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false
      });
      this.localStream = stream;
      this.micTrack = stream.getAudioTracks()[0] || null;
      if (!this.micTrack) throw new Error('No audio input found.');
      if (this.audioCtx && typeof this.audioCtx.createMediaStreamSource === 'function') {
        try {
          this.localSrc = this.audioCtx.createMediaStreamSource(stream);
          this.localAnalyser = this.audioCtx.createAnalyser();
          this.localAnalyser.fftSize = 256;
          this.localSrc.connect(this.localAnalyser);
          this.ensureRelayCapture();
        } catch {}
      }
      this.enabled = true;
      this.deafened = false;
      this.micMuted = false;
      this.applyMicTrackState();
      this.attachLocalTrackToPeers();
      this.syncPeers(this.network.peers);
      this.unlockPlayback();
      this.broadcastVoiceState();
      this.onState();
      return true;
    } catch (err) {
      this.micMuted = true;
      const msg = err?.name === 'NotAllowedError'
        ? 'Microphone permission denied. Allow mic in browser site settings.'
        : 'Could not access microphone.';
      if (!silent) this.onToast(msg);
      this.onState();
      return false;
    } finally {
      this.micRequested = false;
    }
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
    this.micMuted = !this.micMuted;
    if (!this.micMuted && this.deafened) this.deafened = false;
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
    const ctx = this.audioCtx;
    if (this.relayProc || !ctx || !this.localSrc || typeof ctx.createScriptProcessor !== 'function') return;
    try {
      const proc = ctx.createScriptProcessor(2048, 1, 1);
      const sink = ctx.createGain();
      sink.gain.value = 0;
      this.relayBuf = [];
      this.relayAdpcm = { predictor: 0, index: 0 };
      proc.onaudioprocess = ev => {
        if (this.effectivelyMuted || !this.shouldRelayAudio()) {
          this.relayBuf.length = 0;
          return;
        }
        const down = downsampleLinear(ev.inputBuffer.getChannelData(0), ctx.sampleRate || 48_000, RELAY_SAMPLE_RATE);
        for (let i = 0; i < down.length; i++) this.relayBuf.push(down[i]);
        while (this.relayBuf.length >= RELAY_FRAME_SAMPLES) {
          const chunk = new Float32Array(this.relayBuf.splice(0, RELAY_FRAME_SAMPLES));
          const startP = this.relayAdpcm.predictor;
          const startI = this.relayAdpcm.index;
          const enc = encodeImaAdpcm(chunk, this.relayAdpcm);
          this.relayAdpcm = { predictor: enc.predictor, index: enc.index };
          const now = performance.now();
          if (enc.rms > .012) this.vadHoldUntil = now + 450;
          if (now <= this.vadHoldUntil) {
            this.network.sendSignal('all', 'voice-pcm', {
              r: RELAY_SAMPLE_RATE, i: startI, p: startP, d: bytesToBase64(enc.data)
            }).catch(() => {});
          }
        }
      };
      this.localSrc.connect(proc);
      proc.connect(sink);
      sink.connect(ctx.destination);
      this.relayProc = proc;
      this.relaySink = sink;
    } catch {}
  }

  stopMic() {
    if (this.relayProc) {
      try { this.relayProc.onaudioprocess = null; this.relayProc.disconnect(); } catch {}
      this.relayProc = null;
    }
    if (this.relaySink) {
      try { this.relaySink.disconnect(); } catch {}
      this.relaySink = null;
    }
    this.relayBuf = [];
    if (this.localSrc) {
      try { this.localSrc.disconnect(); } catch {}
      this.localSrc = null;
    }
    this.localAnalyser = null;
    if (this.localStream) {
      for (const track of this.localStream.getTracks?.() || []) track.stop?.();
    }
    this.localStream = null;
    this.micTrack = null;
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
    this.lastUiBroadcast = now;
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

  async bindSender(entry) {
    if (!this.micTrack || !this.localStream || !entry.pc || entry.pc.signalingState === 'closed') return;
    const trans = entry.pc.getTransceivers?.().find(t =>
      t.sender?.track?.kind === 'audio' || t.receiver?.track?.kind === 'audio' || !t.sender?.track
    );
    if (trans?.sender) {
      await trans.sender.replaceTrack(this.micTrack).catch(() => {});
      try { trans.sender.setStreams?.(this.localStream); } catch {}
      if (trans.direction !== 'sendrecv') trans.direction = 'sendrecv';
      await this.negotiatePeer(entry);
    } else {
      entry.pc.addTrack(this.micTrack, this.localStream);
      await this.negotiatePeer(entry);
    }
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
    const activeIds = new Set();
    for (const [peerId, state] of peersMap.entries()) {
      if (peerId === me) continue;
      activeIds.add(peerId);
      if (!this.conns.has(peerId)) {
        const entry = this.connectPeer(peerId, state.peer?.name || 'Explorer');
        if (entry) entry.seenInRoom = true;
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
  }

  connectPeer(peerId, name) {
    const me = this.network?.session?.id;
    if (!me || typeof globalThis.RTCPeerConnection === 'undefined') return null;
    const pc = new globalThis.RTCPeerConnection({ iceServers: iceServers(), iceCandidatePoolSize: 2 });
    const entry = {
      peerId,
      name,
      pc,
      polite: me > peerId,
      makingOffer: false,
      needsNegotiation: false,
      ignoreOffer: false,
      initialConnecting: true,
      restartedIce: false,
      signalGen: 0,
      seenInRoom: false,
      createdAt: Date.now(),
      lastSignalAt: 0,
      lastRelayAt: -Infinity,
      relayNextAt: 0,
      retryTimer: 0,
      iceStallTimer: 0,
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

    if (this.micTrack && this.localStream) {
      pc.addTrack(this.micTrack, this.localStream);
    } else if (typeof pc.addTransceiver === 'function') {
      pc.addTransceiver('audio', { direction: 'sendrecv' });
    }

    pc.onnegotiationneeded = () => {
      if (entry.polite && !this.micTrack && pc.currentRemoteDescription === null) return;
      if (entry.initialConnecting && entry.makingOffer) return;
      this.negotiatePeer(entry);
    };

    pc.onsignalingstatechange = () => {
      if (pc.signalingState === 'stable' && entry.needsNegotiation) {
        entry.needsNegotiation = false;
        this.negotiatePeer(entry);
      }
    };

    const scheduleRecovery = () => {
      if (entry.retryTimer || pc.signalingState === 'closed') return;
      entry.retryTimer = setTimeout(() => {
        entry.retryTimer = 0;
        if (this.conns.get(peerId) !== entry || pc.signalingState === 'closed') return;
        if (!this.isPeerP2pConnected(entry)) {
          pc.restartIce?.();
          if (!entry.polite) this.negotiatePeer(entry, { iceRestart: true, forceRollback: true });
          else if (pc.signalingState === 'stable' && this.micTrack) this.negotiatePeer(entry, { iceRestart: true });
        }
      }, 900);
    };

    const watchIceStall = () => {
      if (this.isPeerP2pConnected(entry)) {
        entry.restartedIce = false;
        if (entry.iceStallTimer) { clearTimeout(entry.iceStallTimer); entry.iceStallTimer = 0; }
        return;
      }
      if (entry.iceStallTimer || pc.signalingState === 'closed') return;
      entry.iceStallTimer = setTimeout(() => {
        entry.iceStallTimer = 0;
        if (this.conns.get(peerId) !== entry || pc.signalingState === 'closed') return;
        if (!this.isPeerP2pConnected(entry)) {
          if (!entry.restartedIce) {
            entry.restartedIce = true;
            pc.restartIce?.();
            if (!entry.polite) this.negotiatePeer(entry, { iceRestart: true, forceRollback: true });
          }
          // Activates encrypted WSS audio relay fallback seamlessly across symmetric mobile NATs.
          this.onState();
        }
      }, RELAY_FALLBACK_MS);
      entry.iceStallTimer?.unref?.();
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') scheduleRecovery();
      watchIceStall();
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

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') scheduleRecovery();
      watchIceStall();
      this.onState();
    };

    pc.ontrack = event => {
      const stream = event.streams?.[0] || new MediaStream([event.track]);
      if (event.track) event.track.onunmute = () => {
        this.setupRemoteAudio(entry, stream);
        this.unlockPlayback();
      };
      this.setupRemoteAudio(entry, stream);
      this.onState();
    };

    watchIceStall();
    if (!entry.polite) this.negotiatePeer(entry);
    return entry;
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
    if (Math.sqrt(sumSq / samples.length) > .015) entry.lastSpeakAt = performance.now();
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') return;
    const buf = ctx.createBuffer(1, samples.length, payload.r);
    buf.getChannelData(0).set(samples);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(entry.relayHead);
    const nowT = ctx.currentTime;
    if (!entry.relayNextAt || entry.relayNextAt < nowT + .01 || entry.relayNextAt > nowT + .35) {
      entry.relayNextAt = nowT + .06;
    }
    src.start(entry.relayNextAt);
    entry.relayNextAt += buf.duration;
  }

  ensureRemoteTracksBound(entry) {
    const receivers = entry.pc?.getReceivers?.() || [];
    for (const rec of receivers) {
      const track = rec.track;
      if (!track || track.kind !== 'audio' || track.readyState !== 'live') continue;
      if (!entry.stream || !entry.stream.getAudioTracks?.().includes(track)) {
        track.onunmute = () => this.unlockPlayback();
        this.setupRemoteAudio(entry, new MediaStream([track]));
      }
    }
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
    if (typeof document !== 'undefined') {
      let el = entry.audioEl;
      if (!el) {
        el = document.createElement('audio');
        el.autoplay = true;
        el.playsInline = true;
        this.ensureAudioBin()?.appendChild(el);
        entry.audioEl = el;
      }
      el.srcObject = stream;
      el.muted = this.deafened || this.peerMutes.has(entry.peerId);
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
      this.ensureWebAudioGraph(entry, stream);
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
    const pc = entry.pc;
    if (sig.kind === 'voice-offer' || sig.kind === 'voice-answer') {
      try {
        const offerCollision = sig.kind === 'voice-offer' && (entry.makingOffer || pc.signalingState !== 'stable');
        entry.ignoreOffer = !entry.polite && offerCollision;
        if (entry.ignoreOffer) return;
        entry.signalGen += 1;
        await pc.setRemoteDescription(sig.payload);
        entry.ignoreOffer = false;
        while (entry.iceQueue.length) {
          const ice = entry.iceQueue.shift();
          await pc.addIceCandidate(ice).catch(() => {});
        }
        if (sig.kind === 'voice-offer') {
          if (this.micTrack && this.localStream) {
            for (const trans of pc.getTransceivers?.() || []) {
              if (trans.sender?.track?.kind === 'audio' || trans.receiver?.track?.kind === 'audio' || !trans.sender?.track) {
                if (trans.direction !== 'sendrecv') trans.direction = 'sendrecv';
                await trans.sender.replaceTrack(this.micTrack).catch(() => {});
                try { trans.sender.setStreams?.(this.localStream); } catch {}
              }
            }
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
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
      } catch {}
    } else if (sig.kind === 'voice-ice') {
      try {
        if (entry.ignoreOffer) return;
        if (!pc.remoteDescription) {
          if (entry.iceQueue.length < 64) entry.iceQueue.push(sig.payload);
        } else {
          await pc.addIceCandidate(sig.payload);
        }
      } catch {}
    } else if (sig.kind === 'voice-pcm') {
      this.handleRelayPcm(entry, sig.payload);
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
    if (this.localAnalyser && !this.effectivelyMuted) {
      const rms = this.readRms(this.localAnalyser);
      if (rms > .018) this.lastLocalTalkAt = time;
      const talking = time - this.lastLocalTalkAt < 260;
      if (talking !== this.localSpeaking) {
        this.localSpeaking = talking;
        this.onSpeaking('self', talking);
      }
    } else if (this.localSpeaking) {
      this.localSpeaking = false;
      this.onSpeaking('self', false);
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
        mode: this.mode,
        masterVolume: this.masterVolume,
        peerVolume: this.peerVolumes.get(peerId) ?? 1,
        deafened: this.deafened,
        peerMuted: this.peerMutes.has(peerId)
      });
      const elPlaying = !!(entry.audioEl && !entry.audioEl.paused && !entry.autoplayBlocked);
      if (entry.audioEl) {
        // Keep element unmuted unless deafened/peer-muted so iOS Safari does not suspend its WebRTC decoder pipeline.
        const muteEl = this.deafened || this.peerMutes.has(peerId);
        if (entry.audioEl.muted !== muteEl) entry.audioEl.muted = muteEl;
        entry.audioEl.volume = mix.audible ? clamp(mix.gain, 0, 1) : 0;
      }
      if (!elPlaying && entry.stream && !entry.waGain && waRunning) {
        this.ensureWebAudioGraph(entry, entry.stream);
      }
      if (entry.waGain && ctx) {
        // When mobile autoplay pauses <audio>, seamlessly output through unlocked WebAudio graph.
        const waTarget = !elPlaying && waRunning && mix.audible ? mix.gain : 0;
        entry.waGain.gain.setTargetAtTime(waTarget, nowT, .045);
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
    entry.relayNextAt = 0;
    entry.stream = null;
  }

  closePeer(peerId) {
    const entry = this.conns.get(peerId);
    if (!entry) return;
    if (entry.retryTimer) clearTimeout(entry.retryTimer);
    entry.retryTimer = 0;
    if (entry.iceStallTimer) clearTimeout(entry.iceStallTimer);
    entry.iceStallTimer = 0;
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
    this.stopMic();
    this.closeAllPeers();
    try { this.audioCtx?.close(); } catch {}
    this.audioCtx = null;
  }
}
