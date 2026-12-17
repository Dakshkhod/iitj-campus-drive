/*
 * Microphone tap that runs on the browser's audio thread, so a slow 3D frame on a phone never leaves
 * holes in relayed speech. Sends mono blocks to voice.js, which compresses them.
 */
const BLOCK = 1024;

class CampusVoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(BLOCK);
    this.fill = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      this.block[this.fill++] = channel[i];
      if (this.fill === BLOCK) {
        this.port.postMessage(this.block, [this.block.buffer]);
        this.block = new Float32Array(BLOCK);
        this.fill = 0;
      }
    }
    return true;
  }
}

registerProcessor('campus-voice-capture', CampusVoiceCapture);
