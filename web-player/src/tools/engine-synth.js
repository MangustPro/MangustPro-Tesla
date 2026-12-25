/**
 * MangustPro Procedural Engine Sound Synthesizer (Web Audio API)
 * Generates responsive V8, Sport, Turbo, and Sci-Fi Space tones based on vehicle speed (km/h).
 */

export class EngineSoundSynth {
  #ctx = null;
  #master = null;
  #osc1 = null;
  #osc2 = null;
  #sub = null;
  #filter = null;
  #mode = 'off';
  #volume = 0.45;
  #speedKmh = 0;

  setMode(mode) {
    this.#mode = mode;
    if (mode === 'off') {
      this.stop();
      return;
    }
    this.#ensureGraph();
    this.#applyProfile();
    this.setSpeed(this.#speedKmh);
  }

  setVolume(pct) {
    this.#volume = Math.max(0, Math.min(1, pct / 100));
    if (this.#master && this.#ctx) {
      this.#master.gain.setTargetAtTime(this.#volume * 0.24, this.#ctx.currentTime, 0.05);
    }
  }

  setSpeed(kmh) {
    this.#speedKmh = Math.max(0, Number(kmh) || 0);
    if (!this.#ctx || this.#mode === 'off') return;
    const t = this.#ctx.currentTime;
    // Simulated virtual gear shifts for realistic RPM curve
    const gear = this.#speedKmh < 35 ? 1 : this.#speedKmh < 70 ? 2 : this.#speedKmh < 115 ? 3 : 4;
    const gearMin = [0, 0, 28, 62, 105][gear];
    const gearMax = [1, 42, 80, 125, 220][gear];
    const norm = Math.max(0, Math.min(1, (this.#speedKmh - gearMin) / (gearMax - gearMin)));

    let baseHz = 55;
    let harmonicRatio = 2.0;
    let cutoff = 280;

    if (this.#mode === 'v8') {
      baseHz = 42 + norm * 115;
      harmonicRatio = 1.5;
      cutoff = 200 + norm * 650;
    } else if (this.#mode === 'sport') {
      baseHz = 68 + norm * 195;
      harmonicRatio = 2.0;
      cutoff = 380 + norm * 1400;
    } else if (this.#mode === 'turbo') {
      baseHz = 62 + norm * 180;
      harmonicRatio = 3.01;
      cutoff = 450 + norm * 2200;
    } else if (this.#mode === 'space') {
      baseHz = 110 + (this.#speedKmh / 160) * 320;
      harmonicRatio = 1.498;
      cutoff = 500 + (this.#speedKmh / 160) * 2600;
    }

    this.#osc1.frequency.setTargetAtTime(baseHz, t, 0.07);
    this.#osc2.frequency.setTargetAtTime(baseHz * harmonicRatio, t, 0.07);
    this.#sub.frequency.setTargetAtTime(baseHz * 0.5, t, 0.07);
    this.#filter.frequency.setTargetAtTime(cutoff, t, 0.08);
  }

  previewRev() {
    if (this.#mode === 'off') return;
    const saved = this.#speedKmh;
    this.setSpeed(110);
    setTimeout(() => this.setSpeed(saved), 750);
  }

  #ensureGraph() {
    if (this.#ctx) {
      if (this.#ctx.state === 'suspended') this.#ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.#ctx = new AudioCtx();
    this.#filter = this.#ctx.createBiquadFilter();
    this.#filter.type = 'lowpass';
    this.#filter.Q.value = 3.2;

    this.#master = this.#ctx.createGain();
    this.#master.gain.value = this.#volume * 0.24;

    this.#osc1 = this.#ctx.createOscillator();
    this.#osc2 = this.#ctx.createOscillator();
    this.#sub = this.#ctx.createOscillator();

    const g1 = this.#ctx.createGain(); g1.gain.value = 0.5;
    const g2 = this.#ctx.createGain(); g2.gain.value = 0.32;
    const gsub = this.#ctx.createGain(); gsub.gain.value = 0.45;

    this.#osc1.connect(g1).connect(this.#filter);
    this.#osc2.connect(g2).connect(this.#filter);
    this.#sub.connect(gsub).connect(this.#filter);
    this.#filter.connect(this.#master).connect(this.#ctx.destination);

    this.#osc1.start();
    this.#osc2.start();
    this.#sub.start();
  }

  #applyProfile() {
    if (!this.#osc1) return;
    if (this.#mode === 'v8') {
      this.#osc1.type = 'sawtooth';
      this.#osc2.type = 'square';
      this.#sub.type = 'triangle';
      this.#filter.Q.value = 2.6;
    } else if (this.#mode === 'sport') {
      this.#osc1.type = 'sawtooth';
      this.#osc2.type = 'sawtooth';
      this.#sub.type = 'sine';
      this.#filter.Q.value = 4.0;
    } else if (this.#mode === 'turbo') {
      this.#osc1.type = 'sawtooth';
      this.#osc2.type = 'sine';
      this.#sub.type = 'triangle';
      this.#filter.Q.value = 6.5;
    } else if (this.#mode === 'space') {
      this.#osc1.type = 'sine';
      this.#osc2.type = 'triangle';
      this.#sub.type = 'sine';
      this.#filter.Q.value = 5.0;
    }
  }

  stop() {
    if (!this.#ctx) return;
    try { this.#osc1?.stop(); this.#osc2?.stop(); this.#sub?.stop(); } catch {}
    this.#ctx.close().catch(() => {});
    this.#ctx = null;
    this.#osc1 = this.#osc2 = this.#sub = this.#filter = this.#master = null;
  }
}
