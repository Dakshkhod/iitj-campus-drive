/*
 * Live WebRTC + Web Audio spatial voice chat for IITJ Campus Drive.
 * Supports two switchable modes:
 *   - 'proximity' (GTA RP Online): distance fade (full up to 7 m, smoothly decaying to 0 at 36 m),
 *     subtle acoustic distance lowpass rolloff, and 3D stereo panning aligned with camera heading.
 *   - 'all' (Valorant / PUBG room radio): full crystal-clear voice across the whole campus room.
 */

export const PROXIMITY_FULL_DIST = 7;
export const PROXIMITY_MAX_DIST = 36;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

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

  ensureAudioCtx() {
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.audioCtx) this.audioCtx = new AudioCtx();
    if (this.audioCtx.state === 'suspended') this.audioCtx.resume().catch(() => {});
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
    const ctx = this.ensureAudioCtx();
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

  hasBlockedAudio() {
    const waRunning = this.audioCtx?.state === 'running';
    for (const entry of this.conns.values()) {
      if (!entry.stream) continue;
      const elPaused = entry.autoplayBlocked || !!entry.audioEl?.paused;
      if (elPaused && (!waRunning || !entry.waGain)) return true;
    }
    return false;
  }

  connectedPeerCount() {
    let n = 0;
    for (const entry of this.conns.values()) {
      const state = entry.pc?.connectionState || entry.pc?.iceConnectionState;
      if (state === 'connected' || state === 'completed') n++;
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

  stopMic() {
    if (this.localSrc) {
      try { this.localSrc.disconnect(); } catch {}
      this.localSrc = null;
    }
    this.localAnalyser = null;
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) track.stop();
    }
    this.localStream = null;
    this.micTrack = null;
    this.micMuted = true;
    this.pttHeld = false;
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
    if (pc.signalingState !== 'stable' || entry.makingOffer) {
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
    const pc = new globalThis.RTCPeerConnection({ iceServers: ICE_SERVERS, iceCandidatePoolSize: 2 });
    const entry = {
      peerId,
      name,
      pc,
      polite: me > peerId,
      makingOffer: false,
      needsNegotiation: false,
      ignoreOffer: false,
      initialConnecting: true,
      signalGen: 0,
      seenInRoom: false,
      createdAt: Date.now(),
      lastSignalAt: 0,
      retryTimer: 0,
      autoplayBlocked: false,
      stream: null,
      audioEl: null,
      source: null,
      filter: null,
      panner: null,
      waGain: null,
      analyser: null,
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
        if (pc.iceConnectionState === 'failed' || pc.connectionState === 'failed') {
          pc.restartIce?.();
          if (!entry.polite || pc.signalingState === 'stable') this.negotiatePeer(entry, { iceRestart: true });
        }
      }, 900);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') scheduleRecovery();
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
      if (pc.iceConnectionState === 'failed') scheduleRecovery();
      this.onState();
    };

    pc.ontrack = event => {
      const stream = event.streams?.[0] || new MediaStream([event.track]);
      if (event.track) event.track.onunmute = () => this.unlockPlayback();
      this.setupRemoteAudio(entry, stream);
      this.onState();
    };

    if (!entry.polite) this.negotiatePeer(entry);
    return entry;
  }

  ensureWebAudioGraph(entry, stream) {
    if (!stream || entry.source) return;
    const ctx = this.audioCtx || this.ensureAudioCtx();
    if (!ctx || typeof ctx.createMediaStreamSource !== 'function') return;
    try {
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 18_000;
      const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      const waGain = ctx.createGain();
      waGain.gain.value = 0;
      source.connect(analyser);
      source.connect(filter);
      if (panner) { filter.connect(panner); panner.connect(waGain); }
      else filter.connect(waGain);
      waGain.connect(ctx.destination);
      Object.assign(entry, { source, filter, panner, waGain, analyser });
    } catch {}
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
    if (entry.audioEl && existingTrack && nextTrack && existingTrack === nextTrack) return;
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
    if (sig.toId !== me) return;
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
        const muteEl = this.deafened || this.peerMutes.has(peerId) || !mix.audible;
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
      if (mix.audible) {
        if (entry.analyser) {
          const rms = this.readRms(entry.analyser);
          if (rms > .016) entry.lastSpeakAt = time;
        } else if (pollStats && entry.pc?.getStats) {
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
    for (const key of ['source', 'filter', 'panner', 'waGain', 'analyser']) {
      if (entry[key]) {
        try { entry[key].disconnect(); } catch {}
        entry[key] = null;
      }
    }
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
    this.stopMic();
    this.closeAllPeers();
    try { this.audioCtx?.close(); } catch {}
    this.audioCtx = null;
  }
}
