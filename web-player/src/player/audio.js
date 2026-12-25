/**
 * MangustPro Audio Player & MediaSession Bridge
 * Supports 48kHz stereo PCM16 and WebCodecs Opus (96 kbps) with adaptive jitter buffer.
 */

export class MangustAudio {
  #ctx = null;
  #gain = null;
  #nextTime = 0;
  #sampleRate = 48000;
  #channels = 2;
  #opusDecoder = null;
  #delayMs = 45;
  #muted = false;

  ensureContext() {
    if (!this.#ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.#ctx = new AudioCtx({ sampleRate: this.#sampleRate, latencyHint: 'interactive' });
      this.#gain = this.#ctx.createGain();
      this.#gain.gain.value = this.#muted ? 0 : 1;
      this.#gain.connect(this.#ctx.destination);
      this.#nextTime = this.#ctx.currentTime + this.#delayMs / 1000;
    }
    if (this.#ctx.state === 'suspended') {
      this.#ctx.resume().catch(() => {});
    }
  }

  setDelayMs(ms) {
    this.#delayMs = Math.max(15, Math.min(350, Number(ms) || 45));
  }

  setMuted(muted) {
    this.#muted = Boolean(muted);
    if (this.#gain) this.#gain.gain.value = this.#muted ? 0 : 1;
  }

  pushPcm16(bytes) {
    this.ensureContext();
    if (bytes.byteLength < 4) return;
    const samples = bytes.byteLength / 2;
    const frames = Math.floor(samples / this.#channels);
    if (frames <= 0) return;

    const audioBuffer = this.#ctx.createBuffer(this.#channels, frames, this.#sampleRate);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const left = audioBuffer.getChannelData(0);
    const right = audioBuffer.getChannelData(1);

    for (let i = 0; i < frames; i++) {
      left[i] = view.getInt16(i * 4, true) / 32768;
      right[i] = view.getInt16(i * 4 + 2, true) / 32768;
    }
    this.#schedule(audioBuffer);
  }

  pushOpus(bytes, timestampUs) {
    this.ensureContext();
    if (typeof AudioDecoder === 'undefined') return;
    if (!this.#opusDecoder) {
      this.#opusDecoder = new AudioDecoder({
        output: (audioData) => {
          const frames = audioData.numberOfFrames;
          const channels = Math.min(audioData.numberOfChannels, 2);
          const audioBuffer = this.#ctx.createBuffer(channels, frames, audioData.sampleRate);
          for (let ch = 0; ch < channels; ch++) {
            const dst = new Float32Array(frames);
            audioData.copyTo(dst, { planeIndex: ch, format: 'f32-planar' });
            audioBuffer.copyToChannel(dst, ch);
          }
          audioData.close();
          this.#schedule(audioBuffer);
        },
        error: () => {},
      });
      this.#opusDecoder.configure({
        codec: 'opus',
        sampleRate: this.#sampleRate,
        numberOfChannels: this.#channels,
      });
    }
    try {
      this.#opusDecoder.decode(new EncodedAudioChunk({
        type: 'key',
        timestamp: timestampUs || performance.now() * 1000,
        data: bytes,
      }));
    } catch {}
  }

  #schedule(buffer) {
    const now = this.#ctx.currentTime;
    const targetLead = this.#delayMs / 1000;
    if (this.#nextTime < now + 0.01 || this.#nextTime - now > targetLead + 0.25) {
      this.#nextTime = now + targetLead;
    }
    const src = this.#ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.#gain);
    src.start(this.#nextTime);
    this.#nextTime += buffer.duration;
  }

  updateMediaSession({ title, artist, album, artworkDataUrl, playing }, onAction) {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: title || 'MangustPro Audio',
      artist: artist || '',
      album: album || '',
      artwork: artworkDataUrl ? [{ src: artworkDataUrl, sizes: '256x256', type: 'image/png' }] : [],
    });
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    const actions = ['play', 'pause', 'previoustrack', 'nexttrack'];
    for (const act of actions) {
      try {
        navigator.mediaSession.setActionHandler(act, () => onAction(act));
      } catch {}
    }
  }

  close() {
    if (this.#opusDecoder) {
      try { this.#opusDecoder.close(); } catch {}
      this.#opusDecoder = null;
    }
    if (this.#ctx) {
      this.#ctx.close().catch(() => {});
      this.#ctx = null;
    }
  }
}
