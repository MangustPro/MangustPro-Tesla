/**
 * MangustPro Engine Sound Studio — Physics-Based Multi-Harmonic Acoustic Synthesizer
 * 100% Free, Zero-Subscription Alternative & Upgrade to TeslaEngine.app + Rupteur.app
 *
 * Features:
 * - 10 iconic engines (RS6 V8 Biturbo, Porsche 911 GT3 Flat-6, Huracán V10, Ferrari 812 V12,
 *   Supra MK4/BMW M3 Inline-6 Turbo, Audi RS3 Inline-5, Hellcat V8 Supercharger,
 *   Subaru WRX STI Rally Anti-Lag, F1 V10 18k RPM Screamer, CyberSport EV / Taycan)
 * - 4-oscillator firing-order harmonic stack + crankshaft lope modulator + combustion noise
 * - Asymmetric exhaust WaveShaper saturation + 3-band parallel exhaust formant cavity resonators
 * - Dynamic throttle-load lowpass + soft master limiter (clip-free on Tesla speakers)
 * - Authentic Cold-Start ignition sequence (starter crank -> flare -> warm idle)
 * - 7-speed virtual gearbox (Auto Comfort, Auto Sport+, Manual Paddles -/+) with upshift BRAP & downshift auto-blip
 * - Turbocharger spool + Blow-Off Valve flutter ("stututu") & Supercharger mechanical whine
 * - Configurable Lift-Off Exhaust Pops & Burbles (Off / Sport / Race Akrapovič)
 * - Authentic Rev Limiter ("Rupteur" fuel-cut bounce) + 2-Step Launch Control
 * - Zero-lag Phone G-Sensor (IMU) + GPS + Manual Throttle fusion
 */

export const ENGINE_PROFILES = [
  {
    id: 'rs6_v8',
    name: 'Audi RS6 / AMG V8',
    shortName: 'V8 Biturbo',
    layout: 'V8',
    cylinders: 8,
    hp: '630 к.с.',
    tag: 'Twin-Turbo',
    accent: '#ff5e2b',
    idleRpm: 720,
    redline: 7200,
    shiftAuto: 4600,
    shiftSport: 6850,
    ratios: [3.65, 2.38, 1.65, 1.24, 0.96, 0.78, 0.64],
    finalDrive: 3.15,
    // Cross-plane V8: deep uneven firing rumble + 0.5x sub + 1.5x growl
    harmonics: [0.5, 1.0, 1.5, 2.02],
    oscTypes: ['triangle', 'sawtooth', 'sawtooth', 'triangle'],
    oscGains: [0.62, 0.54, 0.36, 0.16],
    lopeDepth: 0.28,
    noiseMix: 0.34,
    drive: 2.6,
    formants: [
      { freq: 118, q: 2.2, gain: 7.5 },
      { freq: 440, q: 1.9, gain: 5.5 },
      { freq: 1350, q: 2.4, gain: 2.8 },
    ],
    forced: 'turbo',
    turboPitch: [1900, 5200],
    maxBoost: 1.45,
    bovStyle: 'whoosh',
    popIntensity: 1.0,
    limiterHz: 17,
  },
  {
    id: 'gt3_flat6',
    name: 'Porsche 911 GT3 RS',
    shortName: 'GT3 Flat-6',
    layout: 'Flat-6',
    cylinders: 6,
    hp: '525 к.с.',
    tag: 'Атмо 9K',
    accent: '#f59e0b',
    idleRpm: 880,
    redline: 9000,
    shiftAuto: 5400,
    shiftSport: 8750,
    ratios: [3.75, 2.42, 1.72, 1.32, 1.05, 0.85, 0.71],
    finalDrive: 3.44,
    harmonics: [0.5, 1.0, 1.5, 2.5],
    oscTypes: ['sine', 'sawtooth', 'sawtooth', 'sawtooth'],
    oscGains: [0.36, 0.52, 0.42, 0.32],
    lopeDepth: 0.12,
    noiseMix: 0.28,
    drive: 2.9,
    formants: [
      { freq: 165, q: 2.0, gain: 4.5 },
      { freq: 720, q: 2.6, gain: 6.5 },
      { freq: 2150, q: 3.1, gain: 5.8 },
    ],
    forced: 'na',
    popIntensity: 0.85,
    limiterHz: 21,
  },
  {
    id: 'huracan_v10',
    name: 'Lamborghini Huracán V10',
    shortName: 'Huracán V10',
    layout: 'V10',
    cylinders: 10,
    hp: '640 к.с.',
    tag: 'Атмо V10',
    accent: '#eab308',
    idleRpm: 920,
    redline: 8700,
    shiftAuto: 5300,
    shiftSport: 8450,
    ratios: [3.55, 2.32, 1.66, 1.28, 1.02, 0.84, 0.69],
    finalDrive: 3.35,
    // V10 signature: strong 0.5x & 1.0x + iconic 1.5x/2.0x wail
    harmonics: [0.5, 1.0, 1.5, 2.0],
    oscTypes: ['triangle', 'sawtooth', 'sawtooth', 'sawtooth'],
    oscGains: [0.38, 0.56, 0.46, 0.28],
    lopeDepth: 0.14,
    noiseMix: 0.30,
    drive: 3.1,
    formants: [
      { freq: 175, q: 2.1, gain: 4.8 },
      { freq: 680, q: 2.5, gain: 7.0 },
      { freq: 1980, q: 2.8, gain: 6.2 },
    ],
    forced: 'na',
    popIntensity: 1.15,
    limiterHz: 20,
  },
  {
    id: 'ferrari_v12',
    name: 'Ferrari 812 Superfast',
    shortName: 'Ferrari V12',
    layout: 'V12',
    cylinders: 12,
    hp: '800 к.с.',
    tag: 'Атмо V12',
    accent: '#ef4444',
    idleRpm: 950,
    redline: 9200,
    shiftAuto: 5500,
    shiftSport: 8950,
    ratios: [3.40, 2.28, 1.64, 1.25, 0.99, 0.81, 0.67],
    finalDrive: 3.42,
    harmonics: [0.5, 1.0, 2.0, 3.0],
    oscTypes: ['sine', 'sawtooth', 'triangle', 'sawtooth'],
    oscGains: [0.32, 0.55, 0.44, 0.30],
    lopeDepth: 0.08,
    noiseMix: 0.24,
    drive: 2.5,
    formants: [
      { freq: 210, q: 1.9, gain: 4.0 },
      { freq: 860, q: 2.8, gain: 7.2 },
      { freq: 2450, q: 3.2, gain: 6.4 },
    ],
    forced: 'na',
    popIntensity: 0.75,
    limiterHz: 23,
  },
  {
    id: 'supra_i6',
    name: 'Supra MK4 / BMW M3',
    shortName: '2JZ / M3 I6',
    layout: 'Inline-6',
    cylinders: 6,
    hp: '720 к.с.',
    tag: 'Big Turbo',
    accent: '#38bdf8',
    idleRpm: 820,
    redline: 7800,
    shiftAuto: 4800,
    shiftSport: 7500,
    ratios: [3.82, 2.36, 1.68, 1.26, 1.00, 0.79, 0.65],
    finalDrive: 3.23,
    harmonics: [0.5, 1.0, 2.0, 3.01],
    oscTypes: ['triangle', 'sawtooth', 'triangle', 'sine'],
    oscGains: [0.46, 0.58, 0.34, 0.22],
    lopeDepth: 0.11,
    noiseMix: 0.32,
    drive: 2.7,
    formants: [
      { freq: 145, q: 2.2, gain: 6.0 },
      { freq: 560, q: 2.3, gain: 6.2 },
      { freq: 1750, q: 2.6, gain: 4.0 },
    ],
    forced: 'turbo',
    turboPitch: [2400, 6900],
    maxBoost: 1.85,
    bovStyle: 'stututu',
    popIntensity: 1.15,
    limiterHz: 19,
  },
  {
    id: 'rs3_i5',
    name: 'Audi RS3 2.5 TFSI',
    shortName: 'RS3 Inline-5',
    layout: 'Inline-5',
    cylinders: 5,
    hp: '500 к.с.',
    tag: 'Baby V10',
    accent: '#a855f7',
    idleRpm: 800,
    redline: 7400,
    shiftAuto: 4700,
    shiftSport: 7100,
    ratios: [3.68, 2.34, 1.63, 1.22, 0.96, 0.78, 0.64],
    finalDrive: 3.30,
    // Iconic asymmetric 5-cylinder warble
    harmonics: [0.6, 1.0, 1.6, 2.4],
    oscTypes: ['triangle', 'sawtooth', 'sawtooth', 'triangle'],
    oscGains: [0.50, 0.54, 0.44, 0.24],
    lopeDepth: 0.22,
    noiseMix: 0.33,
    drive: 2.8,
    formants: [
      { freq: 140, q: 2.3, gain: 6.2 },
      { freq: 520, q: 2.5, gain: 6.6 },
      { freq: 1620, q: 2.6, gain: 4.5 },
    ],
    forced: 'turbo',
    turboPitch: [2100, 5800],
    maxBoost: 1.6,
    bovStyle: 'whoosh',
    popIntensity: 1.2,
    limiterHz: 18,
  },
  {
    id: 'hellcat_v8',
    name: 'Dodge Hellcat V8',
    shortName: 'Hellcat SC',
    layout: 'V8 SC',
    cylinders: 8,
    hp: '717 к.с.',
    tag: 'Supercharger',
    accent: '#f97316',
    idleRpm: 680,
    redline: 6500,
    shiftAuto: 4200,
    shiftSport: 6250,
    ratios: [3.70, 2.40, 1.68, 1.26, 0.98, 0.80, 0.65],
    finalDrive: 3.09,
    harmonics: [0.5, 1.0, 1.49, 2.0],
    oscTypes: ['triangle', 'sawtooth', 'square', 'triangle'],
    oscGains: [0.68, 0.56, 0.32, 0.14],
    lopeDepth: 0.34,
    noiseMix: 0.38,
    drive: 3.2,
    formants: [
      { freq: 105, q: 2.3, gain: 8.5 },
      { freq: 390, q: 2.0, gain: 6.0 },
      { freq: 1220, q: 2.2, gain: 3.0 },
    ],
    forced: 'supercharger',
    turboPitch: [1350, 5600],
    maxBoost: 1.2,
    popIntensity: 0.95,
    limiterHz: 15,
  },
  {
    id: 'rally_b4',
    name: 'Subaru WRX STI Rally',
    shortName: 'Rally Boxer-4',
    layout: 'Boxer-4',
    cylinders: 4,
    hp: '420 к.с.',
    tag: 'Anti-Lag',
    accent: '#3b82f6',
    idleRpm: 860,
    redline: 7600,
    shiftAuto: 4800,
    shiftSport: 7300,
    ratios: [3.63, 2.37, 1.76, 1.34, 1.06, 0.84, 0.68],
    finalDrive: 3.90,
    // Unequal-length header Boxer-4 sub-rumble
    harmonics: [0.5, 1.0, 1.5, 2.5],
    oscTypes: ['triangle', 'sawtooth', 'sawtooth', 'triangle'],
    oscGains: [0.62, 0.50, 0.42, 0.22],
    lopeDepth: 0.32,
    noiseMix: 0.40,
    drive: 3.3,
    formants: [
      { freq: 125, q: 2.5, gain: 7.4 },
      { freq: 470, q: 2.2, gain: 5.8 },
      { freq: 1500, q: 2.4, gain: 3.8 },
    ],
    forced: 'turbo',
    turboPitch: [2500, 6800],
    maxBoost: 1.9,
    bovStyle: 'stututu',
    popIntensity: 1.5,
    limiterHz: 19,
  },
  {
    id: 'f1_v10',
    name: 'Formula 1 V10 2004',
    shortName: 'F1 V10 18K',
    layout: 'F1 V10',
    cylinders: 10,
    hp: '950 к.с.',
    tag: '18 000 RPM',
    accent: '#ec4899',
    idleRpm: 3600,
    redline: 18000,
    shiftAuto: 12500,
    shiftSport: 17400,
    ratios: [3.10, 2.35, 1.85, 1.50, 1.24, 1.04, 0.88],
    finalDrive: 4.10,
    harmonics: [0.5, 1.0, 1.5, 2.0],
    oscTypes: ['triangle', 'sawtooth', 'sawtooth', 'sawtooth'],
    oscGains: [0.22, 0.56, 0.48, 0.34],
    lopeDepth: 0.06,
    noiseMix: 0.22,
    drive: 2.6,
    formants: [
      { freq: 340, q: 2.0, gain: 3.5 },
      { freq: 1250, q: 3.0, gain: 7.5 },
      { freq: 3100, q: 3.4, gain: 7.0 },
    ],
    forced: 'na',
    popIntensity: 0.7,
    limiterHz: 28,
  },
  {
    id: 'taycan_ev',
    name: 'Porsche Taycan / Cyber',
    shortName: 'EV Sport',
    layout: 'Dual EV',
    cylinders: 6,
    hp: '900 к.с.',
    tag: 'Electric',
    accent: '#22d3ee',
    idleRpm: 450,
    redline: 16000,
    shiftAuto: 16000,
    shiftSport: 16000,
    ratios: [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
    finalDrive: 1.0,
    harmonics: [0.5, 1.0, 1.498, 2.996],
    oscTypes: ['sine', 'triangle', 'sine', 'sine'],
    oscGains: [0.42, 0.48, 0.34, 0.24],
    lopeDepth: 0.03,
    noiseMix: 0.12,
    drive: 1.35,
    formants: [
      { freq: 180, q: 1.8, gain: 5.0 },
      { freq: 920, q: 3.2, gain: 6.2 },
      { freq: 2600, q: 3.6, gain: 5.0 },
    ],
    forced: 'ev',
    popIntensity: 0.0,
    limiterHz: 0,
  },
];

function makeSaturationCurve(amount = 2.5) {
  const n = 2048;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    // Asymmetric warm exhaust saturation (adds even + odd harmonics like real combustion!)
    const shifted = x + 0.14 * x * x;
    curve[i] = Math.tanh(shifted * amount) / Math.tanh(amount);
  }
  return curve;
}

function makeNoiseBuffer(ctx, durationSec = 2.0) {
  const len = Math.floor(ctx.sampleRate * durationSec);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Pink-brown weighted exhaust air noise
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.950 * b2 + white * 0.048;
    data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.45));
  }
  return buf;
}

export class EngineSoundSynth {
  #ctx = null;
  #master = null;
  #compressor = null;
  #shaper = null;
  #throttleFilter = null;
  #bassShelf = null;
  #formants = [];
  #oscs = [];
  #oscGains = [];
  #lopeOsc = null;
  #lopeGain = null;
  #combBus = null;
  #noiseSrc = null;
  #noiseFilter = null;
  #noiseGain = null;
  #turboOsc = null;
  #turboGain = null;
  #noiseBuffer = null;

  // Settings
  #profile = ENGINE_PROFILES[0];
  #enabled = false;
  #volume = 0.55;
  #bassBoost = true;
  #transmission = 'sport';   // 'comfort' | 'sport' | 'manual'
  #valve = 'sport';          // 'comfort' | 'sport' | 'open'
  #popsMode = 'sport';       // 'off' | 'sport' | 'race'
  #sensorSource = 'auto';    // 'auto' | 'gps' | 'imu' | 'manual'

  // Live physics state
  #rpm = 720;
  #targetRpm = 720;
  #gear = 1;                 // 0 = Neutral/Park, 1..7 = Forward gears
  #speedKmh = 0;
  #gpsSpeedKmh = 0;
  #gpsAccelG = 0;
  #lastGpsSpeed = 0;
  #lastGpsTime = 0;
  #imuAccelG = 0;
  #imuLatG = 0;
  #imuLastAt = 0;
  #throttle = 0;             // 0..1
  #prevThrottle = 0;
  #manualPedal = 0;          // 0..1 from interactive gas pedal / keyboard
  #launchActive = false;
  #boostBar = -0.4;          // -0.5 .. +1.9 bar
  #shiftCutUntil = 0;
  #blipUntil = 0;
  #coldStartUntil = 0;
  #limiterPhase = 0;
  #popCooldownUntil = 0;
  #flameLevel = 0;           // 0..1 visual flame indicator on exhaust pops/limiter
  #tickHandle = null;
  #lastTickMs = 0;

  onTelemetry = null;
  onPop = null;

  getProfiles() { return ENGINE_PROFILES; }
  getProfile() { return this.#profile; }
  isRunning() { return this.#enabled; }

  getConfig() {
    return {
      engineId: this.#enabled ? this.#profile.id : 'off',
      activeProfileId: this.#profile.id,
      running: this.#enabled,
      volume: Math.round(this.#volume * 100),
      bassBoost: this.#bassBoost,
      transmission: this.#transmission,
      valve: this.#valve,
      popsMode: this.#popsMode,
      sensorSource: this.#sensorSource,
    };
  }

  getState() {
    const imuActive = Date.now() - this.#imuLastAt < 1800;
    return {
      running: this.#enabled,
      profile: this.#profile,
      rpm: Math.round(this.#rpm),
      redline: this.#profile.redline,
      gear: this.#gear,
      speedKmh: Math.round(this.#speedKmh),
      throttle: this.#throttle,
      boostBar: Number(this.#boostBar.toFixed(2)),
      gForce: Number((imuActive ? this.#imuAccelG : this.#gpsAccelG).toFixed(2)),
      latG: Number(this.#imuLatG.toFixed(2)),
      imuActive,
      launchActive: this.#launchActive,
      flameLevel: this.#flameLevel,
      transmission: this.#transmission,
      valve: this.#valve,
      popsMode: this.#popsMode,
      sensorSource: this.#sensorSource,
    };
  }

  // Backward-compatible mode setter (accepts legacy 'v8'/'sport'/'turbo'/'space' OR new profile IDs OR 'off')
  setMode(mode, { playStart = false } = {}) {
    if (!mode || mode === 'off') {
      this.stop();
      return;
    }
    const legacyMap = {
      v8: 'rs6_v8',
      sport: 'gt3_flat6',
      turbo: 'supra_i6',
      space: 'taycan_ev',
    };
    const id = legacyMap[mode] || mode;
    const found = ENGINE_PROFILES.find((p) => p.id === id) || ENGINE_PROFILES[0];
    const wasRunning = this.#enabled;
    this.#profile = found;
    this.#ensureGraph();
    this.#applyProfile();
    this.#enabled = true;
    this.#startPhysicsLoop();
    if (playStart || !wasRunning) {
      this.playColdStart();
    } else {
      // Smoothly clamp RPM to new engine range
      this.#rpm = Math.max(found.idleRpm, Math.min(found.redline, this.#rpm));
      this.#emitTelemetry();
    }
  }

  selectProfile(id, { autoStart = false } = {}) {
    const found = ENGINE_PROFILES.find((p) => p.id === id);
    if (!found) return;
    this.#profile = found;
    if (this.#enabled) {
      this.#applyProfile();
      this.#rpm = Math.max(found.idleRpm, Math.min(found.redline, this.#rpm));
      this.#emitTelemetry();
    } else if (autoStart) {
      this.setMode(id, { playStart: true });
    }
  }

  toggleStartStop() {
    if (this.#enabled) this.stop();
    else this.setMode(this.#profile.id, { playStart: true });
    return this.#enabled;
  }

  setVolume(pct) {
    this.#volume = Math.max(0, Math.min(1, Number(pct) / 100));
    this.#updateMasterGain();
  }

  setBassBoost(on) {
    this.#bassBoost = Boolean(on);
    if (this.#bassShelf && this.#ctx) {
      this.#bassShelf.gain.setTargetAtTime(this.#bassBoost ? 6.5 : 0, this.#ctx.currentTime, 0.08);
    }
  }

  setTransmission(mode) {
    if (['comfort', 'sport', 'manual'].includes(mode)) this.#transmission = mode;
  }

  setValve(mode) {
    if (['comfort', 'sport', 'open'].includes(mode)) {
      this.#valve = mode;
      this.#updateMasterGain();
    }
  }

  setPopsMode(mode) {
    if (['off', 'sport', 'race'].includes(mode)) this.#popsMode = mode;
  }

  setSensorSource(src) {
    if (['auto', 'gps', 'imu', 'manual'].includes(src)) this.#sensorSource = src;
  }

  setSpeed(kmh) {
    const now = performance.now();
    const s = Math.max(0, Number(kmh) || 0);
    if (this.#lastGpsTime > 0) {
      const dt = Math.max(0.05, (now - this.#lastGpsTime) / 1000);
      const dvMs = (s - this.#lastGpsSpeed) / 3.6;
      const rawG = dvMs / dt / 9.81;
      this.#gpsAccelG = this.#gpsAccelG * 0.55 + Math.max(-1.2, Math.min(1.4, rawG)) * 0.45;
    }
    this.#lastGpsSpeed = s;
    this.#lastGpsTime = now;
    this.#gpsSpeedKmh = s;
    if (this.#sensorSource !== 'manual') {
      this.#speedKmh = s;
    }
  }

  pushPhoneImu(accelG, latG = 0) {
    this.#imuAccelG = Math.max(-1.5, Math.min(1.8, Number(accelG) || 0));
    this.#imuLatG = Math.max(-1.5, Math.min(1.5, Number(latG) || 0));
    this.#imuLastAt = Date.now();
  }

  setManualPedal(amount) {
    this.#manualPedal = Math.max(0, Math.min(1, Number(amount) || 0));
    if (this.#manualPedal > 0.02 && !this.#enabled) {
      this.setMode(this.#profile.id, { playStart: false });
    }
  }

  setLaunchControl(active) {
    const was = this.#launchActive;
    this.#launchActive = Boolean(active);
    if (this.#launchActive && !this.#enabled) {
      this.setMode(this.#profile.id, { playStart: false });
    }
    if (this.#launchActive) {
      this.#gear = 1;
    } else if (was && !this.#launchActive) {
      // Launch release!
      this.#triggerBov(0.85);
      this.#flameLevel = 1.0;
    }
  }

  shiftUp() {
    if (!this.#enabled || this.#profile.forced === 'ev') return;
    if (this.#gear < this.#profile.ratios.length) {
      this.#gear = Math.max(1, this.#gear + 1);
      this.#triggerUpshiftBrap();
      if (this.#boostBar > 0.35 && this.#profile.forced === 'turbo') {
        this.#triggerBov(Math.min(1, this.#boostBar / this.#profile.maxBoost));
      }
      this.#rpm = Math.max(this.#profile.idleRpm + 300, this.#rpm * 0.67);
    }
  }

  shiftDown() {
    if (!this.#enabled || this.#profile.forced === 'ev') return;
    if (this.#gear > 1) {
      this.#gear -= 1;
      this.#triggerDownshiftBlip();
      this.#rpm = Math.min(this.#profile.redline * 0.94, this.#rpm * 1.36);
    }
  }

  setNeutral() {
    this.#gear = 0;
  }

  previewRev() {
    if (!this.#enabled) this.setMode(this.#profile.id, { playStart: false });
    this.#manualPedal = 1.0;
    setTimeout(() => { this.#manualPedal = 0.0; }, 680);
  }

  /** Realistic starter motor crank + combustion flare to ~2,400 RPM */
  playColdStart() {
    if (!this.#ctx) return;
    const now = this.#ctx.currentTime;
    this.#coldStartUntil = performance.now() + 1350;
    this.#rpm = this.#profile.idleRpm * 0.45;

    if (this.#profile.forced === 'ev') {
      // Futuristic Taycan startup power-on chime sweep
      const osc = this.#ctx.createOscillator();
      const g = this.#ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.55);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.95);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.22 * this.#volume, now + 0.25);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
      osc.connect(g).connect(this.#compressor);
      osc.start(now);
      osc.stop(now + 1.02);
      return;
    }

    // 4 rhythmic starter motor cranks (chug-chug-chug-chug) -> ignition bark!
    for (let i = 0; i < 4; i++) {
      const t0 = now + i * 0.13;
      const osc = this.#ctx.createOscillator();
      const g = this.#ctx.createGain();
      const flt = this.#ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(74 + i * 5, t0);
      osc.frequency.linearRampToValueAtTime(52, t0 + 0.10);
      flt.type = 'bandpass';
      flt.frequency.value = 340;
      flt.Q.value = 2.0;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.24 * this.#volume, t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.11);
      osc.connect(flt).connect(g).connect(this.#compressor);
      osc.start(t0);
      osc.stop(t0 + 0.12);
    }

    // Ignition bark at +0.52s
    setTimeout(() => {
      if (!this.#enabled) return;
      this.#rpm = Math.min(this.#profile.redline * 0.36, Math.max(2200, this.#profile.idleRpm * 2.8));
      this.#throttle = 0.82;
      this.#flameLevel = 0.65;
      setTimeout(() => { if (this.#enabled) this.#throttle = 0.0; }, 340);
    }, 510);
  }

  stop() {
    this.#enabled = false;
    this.#launchActive = false;
    this.#manualPedal = 0;
    if (this.#tickHandle) {
      cancelAnimationFrame(this.#tickHandle);
      clearInterval(this.#tickHandle);
      this.#tickHandle = null;
    }
    if (!this.#ctx) return;
    try {
      for (const o of this.#oscs) o.stop();
      this.#lopeOsc?.stop();
      this.#noiseSrc?.stop();
      this.#turboOsc?.stop();
    } catch {}
    this.#ctx.close().catch(() => {});
    this.#ctx = null;
    this.#oscs = [];
    this.#oscGains = [];
    this.#formants = [];
    this.#master = this.#compressor = this.#shaper = this.#throttleFilter = this.#bassShelf = null;
    this.#lopeOsc = this.#lopeGain = this.#combBus = this.#noiseSrc = this.#noiseFilter = this.#noiseGain = null;
    this.#turboOsc = this.#turboGain = this.#noiseBuffer = null;
    this.#emitTelemetry();
  }

  #ensureGraph() {
    if (this.#ctx) {
      if (this.#ctx.state === 'suspended') this.#ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    this.#ctx = ctx;
    this.#noiseBuffer = makeNoiseBuffer(ctx, 2.2);

    // Master output chain: Bass Shelf -> Master Gain -> Soft Compressor -> Destination
    this.#bassShelf = ctx.createBiquadFilter();
    this.#bassShelf.type = 'lowshelf';
    this.#bassShelf.frequency.value = 115;
    this.#bassShelf.gain.value = this.#bassBoost ? 6.5 : 0;

    this.#master = ctx.createGain();
    this.#master.gain.value = 0.001;

    this.#compressor = ctx.createDynamicsCompressor();
    this.#compressor.threshold.value = -12;
    this.#compressor.knee.value = 14;
    this.#compressor.ratio.value = 6;
    this.#compressor.attack.value = 0.004;
    this.#compressor.release.value = 0.12;

    this.#bassShelf.connect(this.#master).connect(this.#compressor).connect(ctx.destination);

    // Dynamic throttle lowpass + asymmetric exhaust WaveShaper
    this.#throttleFilter = ctx.createBiquadFilter();
    this.#throttleFilter.type = 'lowpass';
    this.#throttleFilter.frequency.value = 420;
    this.#throttleFilter.Q.value = 1.6;
    this.#throttleFilter.connect(this.#bassShelf);

    // 3-band exhaust resonance formants (in series peaking filters — realistic exhaust cavity coloration!)
    this.#formants = [0, 1, 2].map(() => {
      const f = ctx.createBiquadFilter();
      f.type = 'peaking';
      return f;
    });
    this.#formants[0].connect(this.#formants[1]);
    this.#formants[1].connect(this.#formants[2]);
    this.#formants[2].connect(this.#throttleFilter);

    this.#shaper = ctx.createWaveShaper();
    this.#shaper.oversample = '2x';
    this.#shaper.connect(this.#formants[0]);

    // Combustion bus with crankshaft lope amplitude modulation
    this.#combBus = ctx.createGain();
    this.#combBus.gain.value = 0.85;
    this.#combBus.connect(this.#shaper);

    this.#lopeOsc = ctx.createOscillator();
    this.#lopeOsc.type = 'sine';
    this.#lopeGain = ctx.createGain();
    this.#lopeGain.gain.value = 0.15;
    this.#lopeOsc.connect(this.#lopeGain).connect(this.#combBus.gain);
    this.#lopeOsc.start();

    // 4 phase-locked firing-order harmonic oscillators
    this.#oscs = [];
    this.#oscGains = [];
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.connect(g).connect(this.#combBus);
      osc.start();
      this.#oscs.push(osc);
      this.#oscGains.push(g);
    }

    // Filtered exhaust air-blast noise layer
    this.#noiseSrc = ctx.createBufferSource();
    this.#noiseSrc.buffer = this.#noiseBuffer;
    this.#noiseSrc.loop = true;
    this.#noiseFilter = ctx.createBiquadFilter();
    this.#noiseFilter.type = 'bandpass';
    this.#noiseFilter.frequency.value = 260;
    this.#noiseFilter.Q.value = 1.4;
    this.#noiseGain = ctx.createGain();
    this.#noiseGain.gain.value = 0.2;
    this.#noiseSrc.connect(this.#noiseFilter).connect(this.#noiseGain).connect(this.#shaper);
    this.#noiseSrc.start();

    // Forced induction (Turbocharger spool / Supercharger whine)
    this.#turboOsc = ctx.createOscillator();
    this.#turboOsc.type = 'sine';
    const turboBand = ctx.createBiquadFilter();
    turboBand.type = 'bandpass';
    turboBand.frequency.value = 3600;
    turboBand.Q.value = 1.8;
    this.#turboGain = ctx.createGain();
    this.#turboGain.gain.value = 0.0001;
    this.#turboOsc.connect(turboBand).connect(this.#turboGain).connect(this.#master);
    this.#turboOsc.start();

    this.#updateMasterGain();
  }

  #applyProfile() {
    if (!this.#ctx) return;
    const p = this.#profile;
    const t = this.#ctx.currentTime;
    this.#shaper.curve = makeSaturationCurve(p.drive);
    for (let i = 0; i < 4; i++) {
      this.#oscs[i].type = p.oscTypes[i] || 'sawtooth';
      this.#oscGains[i].gain.setTargetAtTime(p.oscGains[i] || 0.2, t, 0.04);
    }
    for (let i = 0; i < 3; i++) {
      const f = p.formants[i];
      if (!f) continue;
      this.#formants[i].frequency.setTargetAtTime(f.freq, t, 0.05);
      this.#formants[i].Q.setTargetAtTime(f.q, t, 0.05);
      this.#formants[i].gain.setTargetAtTime(f.gain, t, 0.05);
    }
    this.#updateMasterGain();
  }

  #updateMasterGain() {
    if (!this.#master || !this.#ctx) return;
    const valveMult = this.#valve === 'open' ? 1.28 : this.#valve === 'comfort' ? 0.72 : 1.0;
    this.#master.gain.setTargetAtTime(this.#volume * 0.42 * valveMult, this.#ctx.currentTime, 0.06);
  }

  #startPhysicsLoop() {
    if (this.#tickHandle) return;
    this.#lastTickMs = performance.now();
    // Use 30ms setInterval so engine keeps running smoothly even if tab is throttled/backgrounded!
    this.#tickHandle = setInterval(() => this.#stepPhysics(), 25);
  }

  #stepPhysics() {
    if (!this.#enabled || !this.#ctx) return;
    const now = performance.now();
    const dt = Math.min(0.08, Math.max(0.005, (now - this.#lastTickMs) / 1000));
    this.#lastTickMs = now;

    const p = this.#profile;
    const imuFresh = Date.now() - this.#imuLastAt < 1800;

    // 1. Determine effective throttle & driving state from selected telemetry source
    this.#prevThrottle = this.#throttle;
    let computedThrottle = this.#manualPedal;

    if (this.#launchActive) {
      // 2-Step Launch Control: holds ~46% redline with rhythmic anti-lag bangs!
      const holdRpm = p.idleRpm + (p.redline - p.idleRpm) * 0.48;
      this.#rpm += (holdRpm - this.#rpm) * Math.min(1, dt * 14);
      this.#throttle = 0.85;
      this.#boostBar += ((p.maxBoost || 1.2) * 0.72 - this.#boostBar) * dt * 5;
      this.#limiterPhase += dt * 14;
      if (Math.sin(this.#limiterPhase * Math.PI * 2) > 0.75 && now > this.#popCooldownUntil) {
        this.#popCooldownUntil = now + 95;
        this.#triggerExhaustPop(0.85);
      }
      this.#updateAudioNodes(now);
      this.#emitTelemetry();
      return;
    }

    const useImu = (this.#sensorSource === 'auto' || this.#sensorSource === 'imu') && imuFresh;
    const useGps = this.#sensorSource === 'auto' || this.#sensorSource === 'gps';

    if (this.#manualPedal > 0.02) {
      computedThrottle = this.#manualPedal;
    } else if (useImu) {
      // Instant 0ms pedal response from Android phone G-sensor!
      computedThrottle = Math.max(0, Math.min(1, this.#imuAccelG * 2.1 + (this.#speedKmh > 5 ? 0.14 : 0)));
    } else if (useGps && this.#gpsSpeedKmh > 1) {
      const accelTerm = Math.max(0, this.#gpsAccelG * 2.4);
      const cruiseTerm = Math.min(0.42, this.#gpsSpeedKmh / 240);
      computedThrottle = Math.max(0, Math.min(1, cruiseTerm + accelTerm));
    }

    this.#throttle = this.#throttle * 0.72 + computedThrottle * 0.28;

    // 2. Virtual Gearbox & Speed-to-RPM Physics
    const drivingBySpeed = this.#sensorSource !== 'manual' && this.#gpsSpeedKmh > 1.5;

    if (drivingBySpeed) {
      this.#speedKmh = this.#gpsSpeedKmh;
      if (this.#gear === 0) this.#gear = 1;

      if (p.forced === 'ev') {
        const evTarget = p.idleRpm + (this.#speedKmh / 240) * (p.redline - p.idleRpm);
        this.#rpm += (evTarget - this.#rpm) * Math.min(1, dt * 12);
      } else {
        // Compute RPM for current gear
        const wheelFactor = 46.5 * p.finalDrive * p.ratios[this.#gear - 1];
        let wheelRpm = Math.max(p.idleRpm, this.#speedKmh * wheelFactor * 0.088);

        // Automatic gear shifts (Comfort vs Sport+)
        if (this.#transmission !== 'manual') {
          const baseUp = this.#transmission === 'comfort' ? p.shiftAuto : p.shiftSport;
          // Delay upshift further under hard throttle (kickdown!)
          const upThreshold = Math.min(p.redline * 0.97, baseUp + this.#throttle * (p.redline - baseUp) * 0.85);
          const downThreshold = p.idleRpm + (p.redline - p.idleRpm) * (this.#transmission === 'comfort' ? 0.22 : 0.34);

          if (wheelRpm > upThreshold && this.#gear < p.ratios.length) {
            this.#gear++;
            this.#triggerUpshiftBrap();
            if (this.#boostBar > 0.35 && p.forced === 'turbo') this.#triggerBov(0.8);
            wheelRpm = Math.max(p.idleRpm, this.#speedKmh * 46.5 * p.finalDrive * p.ratios[this.#gear - 1] * 0.088);
          } else if (wheelRpm < downThreshold && this.#gear > 1) {
            this.#gear--;
            this.#triggerDownshiftBlip();
            wheelRpm = Math.min(p.redline * 0.92, this.#speedKmh * 46.5 * p.finalDrive * p.ratios[this.#gear - 1] * 0.088);
          }
        }
        // Add live IMU throttle surge feel on top of wheel RPM
        const slipBoost = useImu ? Math.max(0, this.#imuAccelG) * 480 : 0;
        this.#targetRpm = Math.min(p.redline + 120, wheelRpm + slipBoost);
        this.#rpm += (this.#targetRpm - this.#rpm) * Math.min(1, dt * 14);
      }
    } else {
      // Stationary / Manual Pedal / Laptop Interactive Driving Simulation!
      if (this.#manualPedal > 0.02) {
        if (this.#gear === 0) {
          // Neutral free-revving — super fast flywheel spin!
          const revRate = (p.redline - p.idleRpm) * (1.85 + this.#manualPedal * 0.9);
          this.#rpm = Math.min(p.redline + 140, this.#rpm + revRate * dt);
        } else {
          // Loaded virtual acceleration through gears!
          const ratio = p.ratios[this.#gear - 1] || 1.0;
          const accelRpm = (p.redline - p.idleRpm) * (0.42 + ratio * 0.28) * this.#manualPedal;
          this.#rpm = Math.min(p.redline + 140, this.#rpm + accelRpm * dt);
          this.#speedKmh = Math.min(320, (this.#rpm / Math.max(0.4, 46.5 * p.finalDrive * ratio * 0.088)));

          // Auto upshift when revving through gears in Auto/Sport+
          if (this.#transmission !== 'manual' && p.forced !== 'ev') {
            const upThreshold = this.#transmission === 'comfort' ? p.shiftAuto : p.shiftSport;
            if (this.#rpm >= upThreshold && this.#gear < p.ratios.length) {
              this.shiftUp();
            }
          }
        }
      } else {
        // Engine braking / coasting back to idle
        const decay = this.#gear === 0 ? 3.8 : 1.75;
        this.#rpm += (p.idleRpm - this.#rpm) * Math.min(1, dt * decay);
        this.#speedKmh = Math.max(0, this.#speedKmh - dt * 28);
        if (this.#transmission !== 'manual' && this.#gear > 1 && this.#rpm < p.idleRpm + (p.redline - p.idleRpm) * 0.24) {
          this.shiftDown();
        }
      }
    }

    // 3. Forced Induction Boost Physics
    const rpmNorm = Math.max(0, Math.min(1, (this.#rpm - p.idleRpm) / (p.redline - p.idleRpm)));
    if (p.forced === 'turbo') {
      const targetBoost = this.#throttle > 0.22
        ? -0.2 + Math.pow(rpmNorm, 0.7) * this.#throttle * (p.maxBoost + 0.2)
        : -0.45;
      const spoolRate = targetBoost > this.#boostBar ? 3.4 : 6.8;
      this.#boostBar += (targetBoost - this.#boostBar) * Math.min(1, dt * spoolRate);
    } else if (p.forced === 'supercharger') {
      const targetBoost = -0.3 + rpmNorm * this.#throttle * (p.maxBoost + 0.3);
      this.#boostBar += (targetBoost - this.#boostBar) * Math.min(1, dt * 14);
    } else {
      this.#boostBar = -0.45 + this.#throttle * 0.45;
    }

    // 4. Lift-Off Events: Blow-Off Valve ("Stututu!") & Exhaust Pops / Burbles!
    const throttleDrop = this.#prevThrottle - this.#throttle;
    if (throttleDrop > 0.14 && now > this.#popCooldownUntil) {
      if (p.forced === 'turbo' && this.#boostBar > 0.38) {
        this.#triggerBov(Math.min(1, this.#boostBar / (p.maxBoost || 1.5)));
      }
      if (this.#popsMode !== 'off' && p.popIntensity > 0 && rpmNorm > 0.34) {
        this.#scheduleBurbles(rpmNorm);
      }
    }

    // 5. Rev Limiter ("Rupteur" Bounce at Redline!)
    if (p.limiterHz > 0 && this.#rpm >= p.redline - 40) {
      this.#limiterPhase += dt * p.limiterHz;
      const cut = Math.sin(this.#limiterPhase * Math.PI * 2) > 0.15;
      if (cut) {
        this.#rpm = p.redline - 190;
        this.#shiftCutUntil = now + 26;
        if (this.#popsMode !== 'off' && now > this.#popCooldownUntil) {
          this.#popCooldownUntil = now + 75;
          this.#triggerExhaustPop(0.95);
        }
      }
    }

    // 6. Decay visual exhaust flame
    this.#flameLevel = Math.max(0, this.#flameLevel - dt * 3.8);

    this.#updateAudioNodes(now);
    this.#emitTelemetry();
  }

  #updateAudioNodes(nowMs) {
    const ctx = this.#ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const p = this.#profile;

    const clampedRpm = Math.max(p.idleRpm * 0.5, Math.min(p.redline + 150, this.#rpm));
    const rpmNorm = Math.max(0, Math.min(1, (clampedRpm - p.idleRpm) / Math.max(1, p.redline - p.idleRpm)));

    // Exact cylinder firing frequency: f_fire = (RPM / 60) * (cylinders / 2)
    const crankHz = clampedRpm / 60;
    const fireHz = Math.max(18, crankHz * (p.cylinders / 2));

    // Ignition cut during upshift / rev limiter bounce
    const inCut = nowMs < this.#shiftCutUntil;
    const inBlip = nowMs < this.#blipUntil;
    const effThrottle = inBlip ? 0.95 : this.#throttle;

    // Slight organic pitch jitter at idle for mechanical realism
    const jitter = 1 + (Math.sin(nowMs * 0.023) * 0.005 * (1 - rpmNorm));

    for (let i = 0; i < 4; i++) {
      const f = Math.min(14000, fireHz * (p.harmonics[i] || 1) * jitter);
      this.#oscs[i].frequency.setTargetAtTime(f, t, 0.018);
      // Emphasize upper harmonics dynamically under heavy throttle & high RPM
      const upperWeight = i >= 2 ? (0.55 + effThrottle * 0.55 + rpmNorm * 0.45) : (0.82 + effThrottle * 0.25);
      this.#oscGains[i].gain.setTargetAtTime((p.oscGains[i] || 0.2) * upperWeight, t, 0.025);
    }

    // Crankshaft firing lope (strong at idle, smooths out at high RPM)
    this.#lopeOsc.frequency.setTargetAtTime(Math.max(4, crankHz * 0.5), t, 0.03);
    const lopeAmt = p.lopeDepth * (1 - rpmNorm * 0.72) * (this.#valve === 'open' ? 1.25 : 1.0);
    this.#lopeGain.gain.setTargetAtTime(lopeAmt, t, 0.04);

    // Combustion bus gain (drops briefly during spark cut / upshift!)
    const busLevel = inCut ? 0.14 : (0.52 + effThrottle * 0.44 + rpmNorm * 0.26);
    this.#combBus.gain.setTargetAtTime(busLevel, t, inCut ? 0.006 : 0.025);

    // Exhaust air-blast noise layer
    this.#noiseFilter.frequency.setTargetAtTime(160 + rpmNorm * 920 + effThrottle * 450, t, 0.03);
    const valveNoise = this.#valve === 'open' ? 1.45 : this.#valve === 'comfort' ? 0.65 : 1.0;
    this.#noiseGain.gain.setTargetAtTime(p.noiseMix * (0.35 + effThrottle * 0.75 + rpmNorm * 0.35) * valveNoise, t, 0.03);

    // Dynamic throttle lowpass filter (hollow off-gas, screaming roar on-gas!)
    const valveCutoffMult = this.#valve === 'open' ? 1.55 : this.#valve === 'comfort' ? 0.62 : 1.0;
    const cutoff = Math.min(12000, (240 + rpmNorm * 1950 + effThrottle * 1650) * valveCutoffMult);
    this.#throttleFilter.frequency.setTargetAtTime(cutoff, t, 0.025);
    this.#throttleFilter.Q.setTargetAtTime(1.1 + effThrottle * 1.4, t, 0.04);

    // Subtle upward formant shift with RPM (simulates acoustic intake/exhaust pressure resonance)
    for (let i = 0; i < 3; i++) {
      const f = p.formants[i];
      if (!f) continue;
      const shift = 1 + rpmNorm * (i === 0 ? 0.12 : 0.26);
      const gainBoost = this.#valve === 'open' ? 1.28 : this.#valve === 'comfort' ? 0.75 : 1.0;
      this.#formants[i].frequency.setTargetAtTime(f.freq * shift, t, 0.04);
      this.#formants[i].gain.setTargetAtTime(f.gain * gainBoost, t, 0.04);
    }

    // Turbocharger spool / Supercharger whine
    if (p.forced === 'turbo' && p.turboPitch) {
      const boostNorm = Math.max(0, this.#boostBar / (p.maxBoost || 1.5));
      const tFreq = p.turboPitch[0] + boostNorm * (p.turboPitch[1] - p.turboPitch[0]);
      this.#turboOsc.frequency.setTargetAtTime(tFreq, t, 0.04);
      this.#turboGain.gain.setTargetAtTime(boostNorm * boostNorm * 0.16 * (this.#valve === 'open' ? 1.3 : 1.0), t, 0.04);
    } else if (p.forced === 'supercharger' && p.turboPitch) {
      const scFreq = p.turboPitch[0] + rpmNorm * (p.turboPitch[1] - p.turboPitch[0]);
      this.#turboOsc.frequency.setTargetAtTime(scFreq, t, 0.02);
      this.#turboGain.gain.setTargetAtTime((0.02 + rpmNorm * effThrottle * 0.22), t, 0.025);
    } else {
      this.#turboGain.gain.setTargetAtTime(0.0001, t, 0.04);
    }
  }

  #triggerUpshiftBrap() {
    if (!this.#ctx) return;
    const nowMs = performance.now();
    this.#shiftCutUntil = nowMs + 72;
    this.#flameLevel = Math.max(this.#flameLevel, 0.7);
    const t = this.#ctx.currentTime;
    // Deep DSG / dual-clutch upshift exhaust thump
    const osc = this.#ctx.createOscillator();
    const g = this.#ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(105, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.085);
    g.gain.setValueAtTime(0.32 * this.#volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    osc.connect(g).connect(this.#compressor);
    osc.start(t);
    osc.stop(t + 0.10);
  }

  #triggerDownshiftBlip() {
    this.#blipUntil = performance.now() + 145;
    if (this.#popsMode !== 'off' && this.#profile.popIntensity > 0) {
      setTimeout(() => this.#triggerExhaustPop(0.65), 110);
    }
  }

  #scheduleBurbles(rpmNorm) {
    const isRace = this.#popsMode === 'race';
    const count = isRace ? (3 + Math.floor(Math.random() * 4)) : (2 + Math.floor(Math.random() * 2));
    this.#popCooldownUntil = performance.now() + 550;
    let delay = 55;
    for (let i = 0; i < count; i++) {
      const d = delay;
      const intensity = (isRace ? 0.95 : 0.62) * this.#profile.popIntensity * (0.7 + Math.random() * 0.45) * rpmNorm;
      setTimeout(() => {
        if (this.#enabled && this.#throttle < 0.25) this.#triggerExhaustPop(intensity);
      }, d);
      delay += isRace ? (65 + Math.random() * 115) : (95 + Math.random() * 140);
    }
  }

  #triggerExhaustPop(intensity = 0.8) {
    if (!this.#ctx || !this.#noiseBuffer) return;
    const t = this.#ctx.currentTime;
    const amp = Math.min(1.2, intensity) * this.#volume * (this.#valve === 'open' ? 1.3 : 0.95);
    this.#flameLevel = Math.min(1, Math.max(this.#flameLevel, intensity));
    this.onPop?.(intensity);

    // 1. Sub-bass gunshot thump
    const thump = this.#ctx.createOscillator();
    const tg = this.#ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(145 + Math.random() * 65, t);
    thump.frequency.exponentialRampToValueAtTime(36, t + 0.075);
    tg.gain.setValueAtTime(0.45 * amp, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    thump.connect(tg).connect(this.#compressor);
    thump.start(t);
    thump.stop(t + 0.09);

    // 2. Sharp metallic crackle burst
    const src = this.#ctx.createBufferSource();
    src.buffer = this.#noiseBuffer;
    const flt = this.#ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 950 + Math.random() * 1400;
    flt.Q.value = 2.4;
    const ng = this.#ctx.createGain();
    ng.gain.setValueAtTime(0.55 * amp, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.055 + Math.random() * 0.035);
    src.connect(flt).connect(ng).connect(this.#compressor);
    src.start(t, Math.random() * 1.2, 0.10);
  }

  #triggerBov(intensity = 0.7) {
    if (!this.#ctx || !this.#noiseBuffer) return;
    const t = this.#ctx.currentTime;
    const amp = Math.min(1, intensity) * this.#volume * 0.42;
    const isFlutter = this.#profile.bovStyle === 'stututu';
    const pulses = isFlutter ? 4 : 1;

    for (let i = 0; i < pulses; i++) {
      const t0 = t + i * 0.068;
      const decay = isFlutter ? 0.062 : 0.24;
      const src = this.#ctx.createBufferSource();
      src.buffer = this.#noiseBuffer;
      const flt = this.#ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime((isFlutter ? 2900 : 3800) - i * 380, t0);
      flt.frequency.exponentialRampToValueAtTime(1100, t0 + decay);
      flt.Q.value = isFlutter ? 5.2 : 2.6;
      const g = this.#ctx.createGain();
      const pulseAmp = amp * (1 - i * 0.2);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(pulseAmp, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + decay);
      src.connect(flt).connect(g).connect(this.#compressor);
      src.start(t0, Math.random(), decay + 0.02);
    }
  }

  #emitTelemetry() {
    this.onTelemetry?.(this.getState());
  }
}
