// Roda no canal de áudio: junta o som do microfone em pedaços de 100 ms, no formato que o Gemini entende.
registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.chunk = new Int16Array(sampleRate / 10); this.at = 0; }
  process([[sound]]) {
    if (sound) for (const v of sound) {
      this.chunk[this.at++] = Math.max(-1, Math.min(1, v)) * 32767;
      if (this.at === this.chunk.length) { this.port.postMessage(this.chunk); this.chunk = new Int16Array(this.chunk.length); this.at = 0; }
    }
    return true;
  }
});
