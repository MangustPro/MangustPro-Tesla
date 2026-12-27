/**
 * MangustPro Engine Sound Studio v2 — Sample-Accurate 48 kHz AudioWorklet Combustion Synthesizer
 * 100% Free, Zero-Subscription Analog & Upgrade to TeslaEngine.app + Rupteur.app
 *
 * Uses a real 720-degree 4-stroke crankshaft integrator inside a 48 kHz AudioWorklet:
 * - Authentic per-cylinder firing angles (including odd-fire 54°/90° Huracán V10, uneven-bank
 *   Cross-Plane V8, unequal-length-header Subaru Boxer-4, 1-2-4-5-3 Audi RS3 Inline-5, Ferrari V12!)
 * - Stochastic cycle-to-cycle combustion variation (eliminates robotic oscillator buzz!)
 * - Dual-stream On-Throttle vs Off-Throttle (engine braking / overrun) acoustic modeling
 * - Exhaust pipe resonant waveguide + 3-band formant resonators + Cabin Muffling vs Raw Tailpipe mode
 * - Realistic Starter Crank cold-start, DSG upshift BRAP, downshift rev-match blip,
 *   Turbocharger spool + Blow-Off Valve ("stututu"), Supercharger whine, Rev Limiter ("Rupteur"),
 *   2-Step Launch Control, Exhaust Pops & Burbles (Off / Sport / Akrapovič Race), and 0ms Phone G-Sensor!
 */

export const ENGINE_PROFILES = [
  {
    id: 'rs6_v8',
    name: 'Audi RS6 Avant V8',
    shortName: 'Audi RS6 V8',
    brand: 'AUDI SPORT',
    layout: 'V8 4.0L',
    cylinders: 8,
    hp: '630 к.с.',
    tag: 'Twin-Turbo',
    accent: '#ff5e2b',
    cockpitTheme: 'mangust',
    image: './cars/rs6_v8.jpg',
    idleRpm: 720,
    redline: 7200,
    shiftAuto: 4600,
    shiftSport: 6850,
    ratios: [3.65, 2.38, 1.65, 1.24, 0.96, 0.78, 0.64],
    finalDrive: 3.15,
    // Cross-plane V8: 8 cylinders with alternating bank weight for deep burbly lope
    firingAngles: [0, 90, 180, 270, 360, 450, 540, 630],
    bankWeights: [1.15, 0.68, 1.18, 0.72, 0.92, 1.20, 0.70, 1.05],
    pulseSharpness: 0.42,
    pipeFreq: 138,
    pipeDecay: 0.86,
    midFormant: 520,
    hiFormant: 1650,
    subWeight: 0.72,
    noiseMix: 0.34,
    drive: 2.6,
    forced: 'turbo',
    turboPitch: [2100, 5600],
    maxBoost: 1.55,
    bovStyle: 'whoosh',
    popIntensity: 1.15,
    limiterHz: 17,
  },
  {
    id: 'gt3_flat6',
    name: 'Porsche 911 GT3 RS',
    shortName: '911 GT3 RS',
    brand: 'PORSCHE',
    layout: 'Flat-6 4.0L',
    cylinders: 6,
    hp: '525 к.с.',
    tag: 'Атмо 9K',
    accent: '#f59e0b',
    cockpitTheme: 'porsche',
    image: './cars/gt3_flat6.jpg',
    idleRpm: 880,
    redline: 9000,
    shiftAuto: 5400,
    shiftSport: 8750,
    ratios: [3.75, 2.42, 1.72, 1.32, 1.05, 0.85, 0.71],
    finalDrive: 3.44,
    firingAngles: [0, 120, 240, 360, 480, 600],
    bankWeights: [1.0, 0.94, 1.08, 0.92, 1.05, 0.96],
    pulseSharpness: 0.72,
    pipeFreq: 225,
    pipeDecay: 0.89,
    midFormant: 820,
    hiFormant: 2450,
    subWeight: 0.44,
    noiseMix: 0.28,
    drive: 3.0,
    forced: 'na',
    popIntensity: 0.9,
    limiterHz: 22,
  },
  {
    id: 'huracan_v10',
    name: 'Lamborghini Huracán V10',
    shortName: 'Huracán V10',
    brand: 'LAMBORGHINI',
    layout: 'V10 5.2L',
    cylinders: 10,
    hp: '640 к.с.',
    tag: 'Атмо V10',
    accent: '#eab308',
    cockpitTheme: 'lambo',
    image: './cars/huracan_v10.jpg',
    idleRpm: 920,
    redline: 8700,
    shiftAuto: 5300,
    shiftSport: 8450,
    ratios: [3.55, 2.32, 1.66, 1.28, 1.02, 0.84, 0.69],
    finalDrive: 3.35,
    // Authentic odd-fire 54° / 90° Lamborghini V10 firing sequence!
    firingAngles: [0, 54, 144, 198, 288, 342, 432, 486, 576, 630],
    bankWeights: [1.05, 0.92, 1.08, 0.90, 1.04, 0.94, 1.06, 0.91, 1.02, 0.95],
    pulseSharpness: 0.78,
    pipeFreq: 240,
    pipeDecay: 0.88,
    midFormant: 780,
    hiFormant: 2280,
    subWeight: 0.46,
    noiseMix: 0.30,
    drive: 3.1,
    forced: 'na',
    popIntensity: 1.25,
    limiterHz: 21,
  },
  {
    id: 'ferrari_v12',
    name: 'Ferrari 812 Superfast',
    shortName: 'Ferrari 812',
    brand: 'FERRARI',
    layout: 'V12 6.5L',
    cylinders: 12,
    hp: '800 к.с.',
    tag: 'Атмо V12',
    accent: '#ef4444',
    cockpitTheme: 'ferrari',
    image: './cars/ferrari_v12.jpg',
    idleRpm: 950,
    redline: 9200,
    shiftAuto: 5500,
    shiftSport: 8950,
    ratios: [3.40, 2.28, 1.64, 1.25, 0.99, 0.81, 0.67],
    finalDrive: 3.42,
    firingAngles: [0, 60, 120, 180, 240, 300, 360, 420, 480, 540, 600, 660],
    bankWeights: [1.0, 0.96, 1.04, 0.97, 1.02, 0.98, 1.0, 0.96, 1.03, 0.97, 1.01, 0.98],
    pulseSharpness: 0.82,
    pipeFreq: 270,
    pipeDecay: 0.90,
    midFormant: 960,
    hiFormant: 2750,
    subWeight: 0.38,
    noiseMix: 0.25,
    drive: 2.7,
    forced: 'na',
    popIntensity: 0.85,
    limiterHz: 24,
  },
  {
    id: 'supra_i6',
    name: 'Toyota Supra MK4 2JZ',
    shortName: 'Supra MK4 I6',
    brand: 'TOYOTA GAZOO',
    layout: 'Inline-6 3.0L',
    cylinders: 6,
    hp: '720 к.с.',
    tag: 'Big Turbo',
    accent: '#38bdf8',
    cockpitTheme: 'mangust',
    image: './cars/supra_i6.jpg',
    idleRpm: 820,
    redline: 7800,
    shiftAuto: 4800,
    shiftSport: 7500,
    ratios: [3.82, 2.36, 1.68, 1.26, 1.00, 0.79, 0.65],
    finalDrive: 3.23,
    firingAngles: [0, 120, 240, 360, 480, 600],
    bankWeights: [1.02, 0.98, 1.03, 0.97, 1.01, 0.99],
    pulseSharpness: 0.56,
    pipeFreq: 175,
    pipeDecay: 0.87,
    midFormant: 620,
    hiFormant: 1850,
    subWeight: 0.56,
    noiseMix: 0.34,
    drive: 2.8,
    forced: 'turbo',
    turboPitch: [2400, 6900],
    maxBoost: 1.95,
    bovStyle: 'stututu',
    popIntensity: 1.25,
    limiterHz: 19,
  },
  {
    id: 'rs3_i5',
    name: 'Audi RS 3 2.5 TFSI',
    shortName: 'Audi RS 3 I5',
    brand: 'AUDI SPORT',
    layout: 'Inline-5 2.5L',
    cylinders: 5,
    hp: '500 к.с.',
    tag: 'Baby V10',
    accent: '#a855f7',
    cockpitTheme: 'mangust',
    image: './cars/rs3_i5.jpg',
    idleRpm: 800,
    redline: 7400,
    shiftAuto: 4700,
    shiftSport: 7100,
    ratios: [3.68, 2.34, 1.63, 1.22, 0.96, 0.78, 0.64],
    finalDrive: 3.30,
    // Legendary 5-cylinder 1-2-4-5-3 warble
    firingAngles: [0, 144, 288, 432, 576],
    bankWeights: [1.14, 0.82, 1.10, 0.86, 1.06],
    pulseSharpness: 0.64,
    pipeFreq: 165,
    pipeDecay: 0.87,
    midFormant: 600,
    hiFormant: 1900,
    subWeight: 0.58,
    noiseMix: 0.33,
    drive: 2.85,
    forced: 'turbo',
    turboPitch: [2200, 5900],
    maxBoost: 1.65,
    bovStyle: 'whoosh',
    popIntensity: 1.3,
    limiterHz: 18,
  },
  {
    id: 'hellcat_v8',
    name: 'Dodge SRT Hellcat V8',
    shortName: 'SRT Hellcat',
    brand: 'DODGE // SRT',
    layout: 'V8 6.2L SC',
    cylinders: 8,
    hp: '717 к.с.',
    tag: 'Supercharger',
    accent: '#f97316',
    cockpitTheme: 'srt',
    image: './cars/hellcat_v8.jpg',
    idleRpm: 660,
    redline: 6500,
    shiftAuto: 4200,
    shiftSport: 6250,
    ratios: [3.70, 2.40, 1.68, 1.26, 0.98, 0.80, 0.65],
    finalDrive: 3.09,
    firingAngles: [0, 90, 180, 270, 360, 450, 540, 630],
    bankWeights: [1.24, 0.62, 1.22, 0.68, 0.88, 1.26, 0.64, 1.08],
    pulseSharpness: 0.38,
    pipeFreq: 112,
    pipeDecay: 0.85,
    midFormant: 430,
    hiFormant: 1380,
    subWeight: 0.82,
    noiseMix: 0.38,
    drive: 3.3,
    forced: 'supercharger',
    turboPitch: [1450, 5800],
    maxBoost: 1.25,
    popIntensity: 1.0,
    limiterHz: 15,
  },
  {
    id: 'rally_b4',
    name: 'Subaru WRX STI Rally',
    shortName: 'WRX STI Rally',
    brand: 'SUBARU WRC',
    layout: 'Boxer-4 2.5L',
    cylinders: 4,
    hp: '420 к.с.',
    tag: 'Anti-Lag',
    accent: '#3b82f6',
    cockpitTheme: 'mangust',
    image: './cars/rally_b4.jpg',
    idleRpm: 860,
    redline: 7600,
    shiftAuto: 4800,
    shiftSport: 7300,
    ratios: [3.63, 2.37, 1.76, 1.34, 1.06, 0.84, 0.68],
    finalDrive: 3.90,
    // Unequal-length header Boxer-4 staggered firing arrival!
    firingAngles: [0, 152, 360, 512],
    bankWeights: [1.18, 0.86, 1.15, 0.88],
    pulseSharpness: 0.48,
    pipeFreq: 130,
    pipeDecay: 0.86,
    midFormant: 510,
    hiFormant: 1620,
    subWeight: 0.74,
    noiseMix: 0.40,
    drive: 3.2,
    forced: 'turbo',
    turboPitch: [2500, 6800],
    maxBoost: 1.9,
    bovStyle: 'stututu',
    popIntensity: 1.55,
    limiterHz: 19,
  },
  {
    id: 'f1_v10',
    name: 'Formula 1 V10 2004',
    shortName: 'F1 V10 18K',
    brand: 'FORMULA 1',
    layout: 'V10 3.0L',
    cylinders: 10,
    hp: '950 к.с.',
    tag: '18 000 RPM',
    accent: '#ec4899',
    cockpitTheme: 'ferrari',
    image: './cars/f1_v10.jpg',
    idleRpm: 3600,
    redline: 18000,
    shiftAuto: 12500,
    shiftSport: 17400,
    ratios: [3.10, 2.35, 1.85, 1.50, 1.24, 1.04, 0.88],
    finalDrive: 4.10,
    firingAngles: [0, 72, 144, 216, 288, 360, 432, 504, 576, 648],
    bankWeights: [1.0, 0.98, 1.02, 0.99, 1.01, 1.0, 0.98, 1.02, 0.99, 1.01],
    pulseSharpness: 0.92,
    pipeFreq: 420,
    pipeDecay: 0.91,
    midFormant: 1450,
    hiFormant: 3400,
    subWeight: 0.28,
    noiseMix: 0.24,
    drive: 2.8,
    forced: 'na',
    popIntensity: 0.8,
    limiterHz: 28,
  },
  {
    id: 'taycan_ev',
    name: 'Porsche Taycan Turbo GT',
    shortName: 'Taycan EV',
    brand: 'PORSCHE EV',
    layout: 'Dual EV',
    cylinders: 6,
    hp: '1034 к.с.',
    tag: 'Electric Sport',
    accent: '#22d3ee',
    cockpitTheme: 'porsche',
    image: './cars/taycan_ev.jpg',
    idleRpm: 450,
    redline: 16000,
    shiftAuto: 16000,
    shiftSport: 16000,
    ratios: [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
    finalDrive: 1.0,
    firingAngles: [0, 120, 240, 360, 480, 600],
    bankWeights: [1, 1, 1, 1, 1, 1],
    pulseSharpness: 0.15,
    pipeFreq: 210,
    pipeDecay: 0.94,
    midFormant: 950,
    hiFormant: 2700,
    subWeight: 0.50,
    noiseMix: 0.10,
    drive: 1.4,
    forced: 'ev',
    popIntensity: 0.0,
    limiterHz: 0,
  },
];

// Inline 48 kHz AudioWorkletProcessor: Zero-Mean Bipolar 720-degree 4-Stroke Combustion + Exhaust DSP
const WORKLET_CODE = `
class MangustCombustionProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.crankDeg = 0;
    this.angles = [0, 90, 180, 270, 360, 450, 540, 630];
    this.weights = [1.15, 0.68, 1.18, 0.72, 0.92, 1.2, 0.7, 1.05];
    this.rpm = 720;
    this.throttle = 0.0;
    this.sparkCut = 0.0;
    this.pulseSharpness = 0.5;
    this.subWeight = 0.6;
    this.noiseMix = 0.3;
    this.isEv = false;
    this.pipeFreq = 160;
    this.pipeDecay = 0.87;

    // 8 concurrent bipolar combustion pressure-wave voices (zero DC!)
    this.vAmp = new Float32Array(8);
    this.vPhase = new Float32Array(8);
    this.vFreq = new Float32Array(8);
    this.vDecay = new Float32Array(8);
    this.vIdx = 0;

    // Phase-locked crankshaft/firing harmonic oscillators (guaranteed rich continuous roar!)
    this.phSub = 0;
    this.phFund = 0;
    this.phH1 = 0;
    this.phH2 = 0;
    this.phH3 = 0;
    this.phLope = 0;

    // Exhaust turbulence noise & DC blocker state
    this.pink0 = 0; this.pink1 = 0; this.pink2 = 0;
    this.dcX1 = 0; this.dcY1 = 0;

    this.port.onmessage = (e) => {
      const m = e.data;
      if (!m) return;
      if (m.type === 'profile') {
        this.angles = m.angles;
        this.weights = m.weights;
        this.pulseSharpness = m.pulseSharpness;
        this.pipeFreq = m.pipeFreq;
        this.pipeDecay = m.pipeDecay;
        this.subWeight = m.subWeight;
        this.noiseMix = m.noiseMix;
        this.isEv = Boolean(m.isEv);
      } else if (m.type === 'state') {
        this.rpm = m.rpm;
        this.throttle = m.throttle;
        this.sparkCut = m.sparkCut;
      }
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0][0];
    if (!out) return true;
    const sr = sampleRate;
    const TWO_PI = 6.28318530718;
    const rpm = Math.max(250, this.rpm);
    const thr = Math.max(0, Math.min(1, this.throttle));
    const cut = this.sparkCut > 0.5;

    if (this.isEv) {
      const f = 68 + (rpm / 16000) * 680;
      const s1 = (TWO_PI * f) / sr;
      const s2 = (TWO_PI * f * 1.498) / sr;
      const s3 = (TWO_PI * f * 2.996) / sr;
      for (let i = 0; i < out.length; i++) {
        this.phFund = (this.phFund + s1) % TWO_PI;
        this.phH1 = (this.phH1 + s2) % TWO_PI;
        this.phH2 = (this.phH2 + s3) % TWO_PI;
        const s = Math.sin(this.phFund) * (0.45 + thr * 0.25)
                + Math.sin(this.phH1) * (0.28 + thr * 0.24)
                + Math.sin(this.phH2) * (0.14 + thr * 0.28);
        out[i] = Math.tanh(s * (1.3 + thr * 0.6)) * 0.72;
      }
      return true;
    }

    const nCyl = this.angles.length;
    const angles = this.angles;
    const weights = this.weights;
    const degPerSample = (rpm * 6.0) / sr;
    const crankHz = rpm / 60;
    const fireHz = Math.max(22, crankHz * (nCyl / 2));

    // Harmonic steps (locked to cylinder firing order + crankshaft lope!)
    const stepSub  = (TWO_PI * Math.max(24, fireHz * 0.5)) / sr;
    const stepFund = (TWO_PI * fireHz) / sr;
    const stepH1   = (TWO_PI * Math.min(sr * 0.4, fireHz * (nCyl === 5 ? 1.6 : 1.5))) / sr;
    const stepH2   = (TWO_PI * Math.min(sr * 0.4, fireHz * 2.0)) / sr;
    const stepH3   = (TWO_PI * Math.min(sr * 0.4, fireHz * (2.5 + this.pulseSharpness * 1.5))) / sr;
    const stepLope = (TWO_PI * Math.max(4, crankHz * 0.5)) / sr;

    const rpmNorm = Math.min(1, rpm / 9000);
    const pulseBaseFreq = Math.min(2600, this.pipeFreq * (1 + rpmNorm * 1.15) + thr * 280);
    const pulseDecay = Math.exp(-1 / (sr * (0.004 + (1 - this.pulseSharpness) * 0.007)));

    for (let i = 0; i < out.length; i++) {
      const prevDeg = this.crankDeg;
      let nextDeg = prevDeg + degPerSample;
      const wrapped = nextDeg >= 720;
      if (wrapped) nextDeg -= 720;

      // Trigger bipolar damped pressure-wave voice on every cylinder ignition!
      for (let c = 0; c < nCyl; c++) {
        const ang = angles[c];
        const crossed = wrapped ? (ang >= prevDeg || ang < nextDeg) : (ang >= prevDeg && ang < nextDeg);
        if (crossed && !cut) {
          const jitter = 0.88 + Math.random() * 0.24;
          const slot = this.vIdx & 7;
          this.vIdx++;
          this.vAmp[slot] = (weights[c] || 1.0) * jitter * (0.48 + thr * 0.52);
          this.vPhase[slot] = 0;
          this.vFreq[slot] = (TWO_PI * pulseBaseFreq * (0.94 + Math.random() * 0.12)) / sr;
          this.vDecay[slot] = pulseDecay;
        }
      }
      this.crankDeg = nextDeg;

      // Sum active bipolar cylinder combustion impulses (guaranteed AC zero-mean!)
      let impulseSum = 0;
      for (let v = 0; v < 8; v++) {
        const a = this.vAmp[v];
        if (a > 0.001) {
          const ph = this.vPhase[v];
          // Sharp pressure burst + 2nd harmonic bark
          impulseSum += a * (Math.sin(ph) + 0.45 * Math.sin(ph * 2.0));
          this.vPhase[v] = ph + this.vFreq[v];
          this.vAmp[v] = a * this.vDecay[v];
        }
      }

      // Advance phase-locked engine harmonic body
      this.phSub  += stepSub;  if (this.phSub  > TWO_PI) this.phSub  -= TWO_PI;
      this.phFund += stepFund; if (this.phFund > TWO_PI) this.phFund -= TWO_PI;
      this.phH1   += stepH1;   if (this.phH1   > TWO_PI) this.phH1   -= TWO_PI;
      this.phH2   += stepH2;   if (this.phH2   > TWO_PI) this.phH2   -= TWO_PI;
      this.phH3   += stepH3;   if (this.phH3   > TWO_PI) this.phH3   -= TWO_PI;
      this.phLope += stepLope; if (this.phLope > TWO_PI) this.phLope -= TWO_PI;

      // Idle crankshaft lope modulation (strong V8/Boxer rumble at low RPM)
      const lopeDepth = (1 - rpmNorm * 0.7) * (nCyl === 8 || nCyl === 4 ? 0.34 : 0.14);
      const lopeEnv = 1 + Math.sin(this.phLope) * lopeDepth;

      // Saw-like warm harmonic body (all zero-mean!)
      const body =
        Math.sin(this.phSub)  * (this.subWeight * 0.48) +
        Math.sin(this.phFund) * 0.44 +
        Math.sin(this.phH1)   * (0.28 + thr * 0.22) +
        Math.sin(this.phH2)   * (0.20 + thr * 0.24 + this.pulseSharpness * 0.14) +
        Math.sin(this.phH3)   * (0.10 + thr * 0.22 + rpmNorm * 0.18);

      // Exhaust gas turbulence noise modulated by firing cycle
      const white = Math.random() * 2 - 1;
      this.pink0 = 0.990 * this.pink0 + white * 0.05;
      this.pink1 = 0.950 * this.pink1 + white * 0.10;
      this.pink2 = 0.820 * this.pink2 + white * 0.18;
      const noise = (this.pink0 + this.pink1 + this.pink2) * this.noiseMix * (0.35 + thr * 0.75);

      const cutGain = cut ? 0.12 : 1.0;
      const raw = (impulseSum * 0.52 + body * lopeEnv * (0.55 + thr * 0.55) + noise) * cutGain;

      // Warm asymmetrical exhaust saturation + strict 1-pole DC blocker (y[n] = x[n] - x[n-1] + 0.995*y[n-1])
      const sat = Math.tanh((raw + 0.10 * raw * raw) * (1.45 + thr * 0.75));
      const dcBlocked = sat - this.dcX1 + 0.995 * this.dcY1;
      this.dcX1 = sat;
      this.dcY1 = dcBlocked;

      out[i] = Math.max(-0.95, Math.min(0.95, dcBlocked * 0.82));
    }
    return true;
  }
}
registerProcessor('mangust-combustion', MangustCombustionProcessor);
`;

function makeSaturationCurve(amount = 2.4) {
  const n = 2048;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    const shifted = x + 0.12 * x * x;
    curve[i] = Math.tanh(shifted * amount) / Math.tanh(amount);
  }
  return curve;
}

function makeNoiseBuffer(ctx, durationSec = 2.0) {
  const len = Math.floor(ctx.sampleRate * durationSec);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.996 * b0 + white * 0.032;
    b1 = 0.982 * b1 + white * 0.040;
    b2 = 0.930 * b2 + white * 0.075;
    data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.22) * 1.55));
  }
  return buf;
}

export class EngineSoundSynth {
  #ctx = null;
  #workletNode = null;
  #workletReady = false;
  #fallbackOsc1 = null;
  #fallbackOsc2 = null;
  #fallbackSub = null;
  #fallbackGain = null;
  #shaper = null;
  #midFormant = null;
  #hiFormant = null;
  #throttleFilter = null;
  #cabinFilter = null;
  #bassShelf = null;
  #master = null;
  #compressor = null;
  #analyser = null;
  #turboOsc = null;
  #turboGain = null;
  #noiseBuffer = null;
  #waveData = new Uint8Array(128);

  // Settings
  #profile = ENGINE_PROFILES[0];
  #enabled = false;
  #volume = 0.85;
  #bassBoost = true;
  #transmission = 'auto';    // 'auto' | 'manual'
  #driveMode = 'sport';      // 'comfort' | 'sport'
  #valve = 'open';           // 'closed' | 'open'
  #popsMode = 'sport';       // 'off' | 'sport' | 'race'
  #soundStage = 'raw';       // 'muffled' (cabin) | 'raw' (tailpipe)
  #sensorSource = 'test';    // 'test' | 'gps' | 'imu'
  #regenComp = 0.25;         // Tesla one-pedal regen compensation (G)

  // Live physics state
  #rpm = 720;
  #gear = 1;                 // 0 = Neutral, 1..7 = Forward gears
  #speedKmh = 0;
  #gpsSpeedKmh = 0;
  #gpsAccelG = 0;
  #lastGpsSpeed = 0;
  #lastGpsTime = 0;
  #imuAccelG = 0;
  #imuLatG = 0;
  #imuPeakG = 0;
  #imuLastAt = 0;
  #throttle = 0;
  #prevThrottle = 0;
  #manualPedal = 0;
  #brakePedal = 0;
  #launchActive = false;
  #boostBar = -0.35;
  #coolantTempC = 88;        // Warm by default for instant fun, warms 65 -> 92°C
  #shiftCutUntil = 0;
  #blipUntil = 0;
  #limiterPhase = 0;
  #popCooldownUntil = 0;
  #flameLevel = 0;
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
      driveMode: this.#driveMode,
      valve: this.#valve,
      popsMode: this.#popsMode,
      soundStage: this.#soundStage,
      sensorSource: this.#sensorSource,
      regenComp: this.#regenComp,
    };
  }

  getWaveform(targetArr) {
    if (!this.#analyser || !this.#enabled) {
      targetArr.fill(128);
      return 0;
    }
    this.#analyser.getByteTimeDomainData(this.#waveData);
    // Compute AC-only RMS (subtract mean so flat DC can NEVER fake an active audio signal!)
    let mean = 0;
    for (let i = 0; i < this.#waveData.length; i++) mean += this.#waveData[i];
    mean /= this.#waveData.length;

    let sumSq = 0;
    const step = this.#waveData.length / targetArr.length;
    for (let i = 0; i < targetArr.length; i++) {
      const v = this.#waveData[Math.floor(i * step)];
      targetArr[i] = Math.max(0, Math.min(255, Math.round(128 + (v - mean))));
      const ac = (v - mean) / 128;
      sumSq += ac * ac;
    }
    return Math.sqrt(sumSq / targetArr.length);
  }

  getState() {
    const imuActive = Date.now() - this.#imuLastAt < 1800;
    const g = imuActive ? this.#imuAccelG : this.#gpsAccelG;
    if (Math.abs(g) > this.#imuPeakG) this.#imuPeakG = Math.abs(g);
    const firingHz = Math.round((this.#rpm / 60) * (this.#profile.cylinders / 2));
    return {
      running: this.#enabled,
      audioState: this.#ctx?.state || 'closed',
      workletReady: this.#workletReady,
      profile: this.#profile,
      rpm: Math.round(this.#rpm),
      redline: this.#profile.redline,
      firingHz,
      gear: this.#gear,
      speedKmh: Math.round(this.#speedKmh),
      throttle: this.#throttle,
      brake: this.#brakePedal,
      boostBar: Number(this.#boostBar.toFixed(2)),
      gForce: Number(g.toFixed(2)),
      latG: Number(this.#imuLatG.toFixed(2)),
      peakG: Number(this.#imuPeakG.toFixed(2)),
      coolantC: Math.round(this.#coolantTempC),
      imuActive,
      launchActive: this.#launchActive,
      flameLevel: this.#flameLevel,
      transmission: this.#transmission,
      driveMode: this.#driveMode,
      valve: this.#valve,
      popsMode: this.#popsMode,
      soundStage: this.#soundStage,
      sensorSource: this.#sensorSource,
    };
  }

  setMode(mode, { playStart = false } = {}) {
    if (!mode || mode === 'off') {
      this.stop();
      return;
    }
    const legacyMap = { v8: 'rs6_v8', sport: 'gt3_flat6', turbo: 'supra_i6', space: 'taycan_ev' };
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
      this.#bassShelf.gain.setTargetAtTime(this.#bassBoost ? 7.0 : 0, this.#ctx.currentTime, 0.06);
    }
  }

  setTransmission(mode) {
    if (['auto', 'manual'].includes(mode)) this.#transmission = mode;
    else if (mode === 'comfort') { this.#transmission = 'auto'; this.#driveMode = 'comfort'; }
    else if (mode === 'sport') { this.#transmission = 'auto'; this.#driveMode = 'sport'; }
  }

  setDriveMode(mode) {
    if (['comfort', 'sport'].includes(mode)) this.#driveMode = mode;
  }

  setValve(mode) {
    if (mode === 'closed' || mode === 'comfort') this.#valve = 'closed';
    else this.#valve = 'open';
    this.#updateMasterGain();
  }

  setPopsMode(mode) {
    if (['off', 'sport', 'race'].includes(mode)) this.#popsMode = mode;
  }

  setSoundStage(stage) {
    if (['muffled', 'raw'].includes(stage)) {
      this.#soundStage = stage;
      this.#updateCabinFilter();
    }
  }

  setSensorSource(src) {
    if (['test', 'gps', 'imu', 'auto', 'manual'].includes(src)) {
      this.#sensorSource = src === 'manual' ? 'test' : src === 'auto' ? 'imu' : src;
    }
  }

  setRegenComp(val) {
    this.#regenComp = Math.max(0, Math.min(0.8, Number(val) || 0));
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
    if (this.#sensorSource !== 'test') {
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
    if (this.#manualPedal > 0.02) {
      if (!this.#enabled) this.setMode(this.#profile.id, { playStart: false });
      else if (this.#ctx?.state === 'suspended') this.#ctx.resume().catch(() => {});
    }
  }

  setBrakePedal(amount) {
    this.#brakePedal = Math.max(0, Math.min(1, Number(amount) || 0));
    if (this.#brakePedal > 0.1 && this.#ctx?.state === 'suspended') {
      this.#ctx.resume().catch(() => {});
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
      this.#triggerBov(0.95);
      this.#flameLevel = 1.0;
    }
  }

  shiftUp() {
    if (!this.#enabled || this.#profile.forced === 'ev') return;
    if (this.#gear < this.#profile.ratios.length) {
      this.#gear = Math.max(1, this.#gear + 1);
      this.#triggerUpshiftBrap();
      if (this.#boostBar > 0.3 && this.#profile.forced === 'turbo') {
        this.#triggerBov(Math.min(1, this.#boostBar / this.#profile.maxBoost));
      }
      this.#rpm = Math.max(this.#profile.idleRpm + 280, this.#rpm * 0.68);
    }
  }

  shiftDown() {
    if (!this.#enabled || this.#profile.forced === 'ev') return;
    if (this.#gear > 1) {
      this.#gear -= 1;
      this.#triggerDownshiftBlip();
      this.#rpm = Math.min(this.#profile.redline * 0.94, this.#rpm * 1.34);
    }
  }

  setNeutral() { this.#gear = 0; }

  previewRev() {
    if (!this.#enabled) this.setMode(this.#profile.id, { playStart: false });
    else if (this.#ctx?.state === 'suspended') this.#ctx.resume().catch(() => {});
    this.#manualPedal = 1.0;
    setTimeout(() => { this.#manualPedal = 0.0; }, 720);
  }

  /** Authentic starter motor cranking -> combustion ignition flare -> warm idle */
  playColdStart() {
    if (!this.#ctx) return;
    if (this.#ctx.state === 'suspended') this.#ctx.resume().catch(() => {});
    const now = this.#ctx.currentTime;
    this.#rpm = this.#profile.idleRpm * 0.55;

    if (this.#profile.forced === 'ev') {
      const osc = this.#ctx.createOscillator();
      const g = this.#ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(560, now + 0.52);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.92);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.45 * this.#volume, now + 0.22);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      osc.connect(g).connect(this.#compressor);
      osc.start(now);
      osc.stop(now + 0.98);
      return;
    }

    // 4 crisp starter motor cranks
    for (let i = 0; i < 4; i++) {
      const t0 = now + i * 0.125;
      const osc = this.#ctx.createOscillator();
      const osc2 = this.#ctx.createOscillator();
      const g = this.#ctx.createGain();
      const flt = this.#ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc2.type = 'square';
      osc.frequency.setValueAtTime(92 + i * 6, t0);
      osc.frequency.linearRampToValueAtTime(62, t0 + 0.10);
      osc2.frequency.setValueAtTime(276 + i * 18, t0);
      osc2.frequency.linearRampToValueAtTime(190, t0 + 0.10);
      flt.type = 'bandpass';
      flt.frequency.value = 480;
      flt.Q.value = 1.6;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.42 * this.#volume, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.105);
      osc.connect(flt);
      osc2.connect(flt);
      flt.connect(g).connect(this.#compressor);
      osc.start(t0); osc2.start(t0);
      osc.stop(t0 + 0.115); osc2.stop(t0 + 0.115);
    }

    // Explosive combustion bark at +0.50s
    setTimeout(() => {
      if (!this.#enabled) return;
      this.#rpm = Math.min(this.#profile.redline * 0.42, Math.max(2500, this.#profile.idleRpm * 3.1));
      this.#throttle = 0.88;
      this.#flameLevel = 0.75;
      if (this.#popsMode !== 'off' && this.#profile.popIntensity > 0) {
        setTimeout(() => this.#triggerExhaustPop(0.72), 260);
      }
      setTimeout(() => { if (this.#enabled) this.#throttle = 0.0; }, 380);
    }, 490);
  }

  stop() {
    this.#enabled = false;
    this.#launchActive = false;
    this.#manualPedal = 0;
    this.#brakePedal = 0;
    if (this.#tickHandle) {
      clearInterval(this.#tickHandle);
      this.#tickHandle = null;
    }
    if (!this.#ctx) return;
    try {
      this.#workletNode?.disconnect();
      this.#fallbackOsc1?.stop();
      this.#fallbackOsc2?.stop();
      this.#fallbackSub?.stop();
      this.#turboOsc?.stop();
    } catch {}
    this.#ctx.close().catch(() => {});
    this.#ctx = null;
    this.#workletNode = null;
    this.#workletReady = false;
    this.#fallbackOsc1 = this.#fallbackOsc2 = this.#fallbackSub = this.#fallbackGain = null;
    this.#shaper = this.#midFormant = this.#hiFormant = this.#throttleFilter = this.#cabinFilter = null;
    this.#bassShelf = this.#master = this.#compressor = this.#analyser = null;
    this.#turboOsc = this.#turboGain = this.#noiseBuffer = null;
    this.#emitTelemetry();
  }

  #ensureGraph() {
    if (this.#ctx) {
      if (this.#ctx.state === 'suspended') this.#ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx({ latencyHint: 'interactive' });
    this.#ctx = ctx;
    // CRITICAL: Explicitly resume right on first creation inside user gesture!
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    this.#noiseBuffer = makeNoiseBuffer(ctx, 2.2);

    // Master chain: Hardware 32Hz DC-Blocker Highpass -> Cabin Filter -> Bass Shelf -> Master -> Limiter -> Analyser -> Speakers
    const dcBlockHp = ctx.createBiquadFilter();
    dcBlockHp.type = 'highpass';
    dcBlockHp.frequency.value = 32;
    dcBlockHp.Q.value = 0.7;

    this.#cabinFilter = ctx.createBiquadFilter();
    this.#cabinFilter.type = 'lowpass';
    this.#cabinFilter.Q.value = 0.7;

    this.#bassShelf = ctx.createBiquadFilter();
    this.#bassShelf.type = 'lowshelf';
    this.#bassShelf.frequency.value = 125;
    this.#bassShelf.gain.value = this.#bassBoost ? 7.0 : 0;

    this.#master = ctx.createGain();
    this.#master.gain.value = 0.001;

    this.#compressor = ctx.createDynamicsCompressor();
    this.#compressor.threshold.value = -6;
    this.#compressor.knee.value = 10;
    this.#compressor.ratio.value = 4.5;
    this.#compressor.attack.value = 0.003;
    this.#compressor.release.value = 0.10;

    this.#analyser = ctx.createAnalyser();
    this.#analyser.fftSize = 256;
    this.#analyser.smoothingTimeConstant = 0.55;

    dcBlockHp
      .connect(this.#cabinFilter)
      .connect(this.#bassShelf)
      .connect(this.#master)
      .connect(this.#compressor)
      .connect(this.#analyser)
      .connect(ctx.destination);

    // Exhaust tone shaping: WaveShaper -> Mid Formant -> High Formant -> Dynamic Throttle Lowpass
    this.#shaper = ctx.createWaveShaper();
    this.#shaper.oversample = '2x';

    this.#midFormant = ctx.createBiquadFilter();
    this.#midFormant.type = 'peaking';
    this.#midFormant.Q.value = 2.0;
    this.#midFormant.gain.value = 6.0;

    this.#hiFormant = ctx.createBiquadFilter();
    this.#hiFormant.type = 'peaking';
    this.#hiFormant.Q.value = 2.4;
    this.#hiFormant.gain.value = 4.5;

    this.#throttleFilter = ctx.createBiquadFilter();
    this.#throttleFilter.type = 'lowpass';
    this.#throttleFilter.frequency.value = 950;
    this.#throttleFilter.Q.value = 1.3;

    this.#shaper
      .connect(this.#midFormant)
      .connect(this.#hiFormant)
      .connect(this.#throttleFilter)
      .connect(dcBlockHp);

    // Instant fallback oscillators (audible immediately at t=0ms while AudioWorklet compiles ~15ms!)
    this.#fallbackGain = ctx.createGain();
    this.#fallbackGain.gain.value = 0.65;
    this.#fallbackGain.connect(this.#shaper);

    this.#fallbackOsc1 = ctx.createOscillator();
    this.#fallbackOsc2 = ctx.createOscillator();
    this.#fallbackSub = ctx.createOscillator();
    this.#fallbackOsc1.type = 'sawtooth';
    this.#fallbackOsc2.type = 'sawtooth';
    this.#fallbackSub.type = 'triangle';
    const fg1 = ctx.createGain(); fg1.gain.value = 0.52;
    const fg2 = ctx.createGain(); fg2.gain.value = 0.34;
    const fgs = ctx.createGain(); fgs.gain.value = 0.55;
    this.#fallbackOsc1.connect(fg1).connect(this.#fallbackGain);
    this.#fallbackOsc2.connect(fg2).connect(this.#fallbackGain);
    this.#fallbackSub.connect(fgs).connect(this.#fallbackGain);
    this.#fallbackOsc1.start();
    this.#fallbackOsc2.start();
    this.#fallbackSub.start();

    // Load 48 kHz Sample-Accurate Combustion AudioWorklet seamlessly and crossfade from fallback!
    this.#initCombustionWorklet(ctx);

    // Forced induction (Turbo spool / Supercharger whine)
    this.#turboOsc = ctx.createOscillator();
    this.#turboOsc.type = 'sine';
    const tBand = ctx.createBiquadFilter();
    tBand.type = 'bandpass';
    tBand.frequency.value = 3400;
    tBand.Q.value = 1.5;
    this.#turboGain = ctx.createGain();
    this.#turboGain.gain.value = 0.0001;
    this.#turboOsc.connect(tBand).connect(this.#turboGain).connect(this.#master);
    this.#turboOsc.start();

    this.#updateCabinFilter();
    this.#updateMasterGain();
  }

  async #initCombustionWorklet(ctx) {
    if (!ctx.audioWorklet) return;
    try {
      const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      if (this.#ctx !== ctx) return;
      const node = new AudioWorkletNode(ctx, 'mangust-combustion', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      node.connect(this.#shaper);
      this.#workletNode = node;
      this.#workletReady = true;
      this.#sendProfileToWorklet();
      // Smoothly crossfade out fallback oscillators (keep a tiny 10% harmonic reinforcement)
      this.#fallbackGain?.gain.setTargetAtTime(0.08, ctx.currentTime, 0.05);
    } catch {
      // Fallback oscillators stay active and loud!
      this.#workletReady = false;
    }
  }

  #sendProfileToWorklet() {
    if (!this.#workletNode) return;
    const p = this.#profile;
    this.#workletNode.port.postMessage({
      type: 'profile',
      angles: p.firingAngles,
      weights: p.bankWeights,
      pulseSharpness: p.pulseSharpness,
      pipeFreq: p.pipeFreq,
      pipeDecay: p.pipeDecay,
      subWeight: p.subWeight,
      noiseMix: p.noiseMix,
      isEv: p.forced === 'ev',
    });
  }

  #applyProfile() {
    if (!this.#ctx) return;
    const p = this.#profile;
    const t = this.#ctx.currentTime;
    this.#shaper.curve = makeSaturationCurve(p.drive);
    this.#midFormant.frequency.setTargetAtTime(p.midFormant, t, 0.04);
    this.#hiFormant.frequency.setTargetAtTime(p.hiFormant, t, 0.04);
    this.#sendProfileToWorklet();
    this.#updateCabinFilter();
    this.#updateMasterGain();
  }

  #updateCabinFilter() {
    if (!this.#cabinFilter || !this.#ctx) return;
    const cutoff = this.#soundStage === 'muffled' ? 1750 : 9500;
    this.#cabinFilter.frequency.setTargetAtTime(cutoff, this.#ctx.currentTime, 0.05);
  }

  #updateMasterGain() {
    if (!this.#master || !this.#ctx) return;
    const valveMult = this.#valve === 'open' ? 1.25 : 0.76;
    // Loud, clear gain staging that punches through both Tesla speakers and MacBook speakers!
    this.#master.gain.setTargetAtTime(this.#volume * 0.92 * valveMult, this.#ctx.currentTime, 0.05);
  }

  #startPhysicsLoop() {
    if (this.#tickHandle) return;
    this.#lastTickMs = performance.now();
    this.#tickHandle = setInterval(() => this.#stepPhysics(), 22);
  }

  #stepPhysics() {
    if (!this.#enabled || !this.#ctx) return;
    if (this.#ctx.state === 'suspended') this.#ctx.resume().catch(() => {});
    const now = performance.now();
    const dt = Math.min(0.08, Math.max(0.005, (now - this.#lastTickMs) / 1000));
    this.#lastTickMs = now;

    const p = this.#profile;
    const imuFresh = Date.now() - this.#imuLastAt < 1800;

    this.#prevThrottle = this.#throttle;

    // 1. Launch Control (2-Step Anti-Lag)
    if (this.#launchActive) {
      const holdRpm = p.idleRpm + (p.redline - p.idleRpm) * 0.48;
      this.#rpm += (holdRpm - this.#rpm) * Math.min(1, dt * 15);
      this.#throttle = 0.90;
      this.#boostBar += ((p.maxBoost || 1.3) * 0.78 - this.#boostBar) * dt * 5;
      this.#limiterPhase += dt * 15;
      if (Math.sin(this.#limiterPhase * Math.PI * 2) > 0.72 && now > this.#popCooldownUntil) {
        this.#popCooldownUntil = now + 90;
        this.#triggerExhaustPop(0.95);
      }
      this.#updateAudioNodes(now);
      this.#emitTelemetry();
      return;
    }

    // 2. Throttle & Telemetry Source Fusion (Test Pedal / GPS / Zero-Lag Phone G-Sensor)
    let computedThrottle = this.#manualPedal;
    const useImu = this.#sensorSource === 'imu' && imuFresh;
    const useGps = this.#sensorSource === 'gps' || (this.#sensorSource === 'imu' && !imuFresh);

    if (this.#manualPedal > 0.02) {
      computedThrottle = this.#manualPedal;
    } else if (useImu) {
      // Compensate for Tesla one-pedal regen braking so gentle coasting doesn't spike false decel
      const effG = this.#imuAccelG > -this.#regenComp ? Math.max(0, this.#imuAccelG) : 0;
      computedThrottle = Math.max(0, Math.min(1, effG * 2.2 + (this.#speedKmh > 5 ? 0.14 : 0)));
    } else if (useGps && this.#gpsSpeedKmh > 1) {
      const accelTerm = Math.max(0, this.#gpsAccelG * 2.4);
      const cruiseTerm = Math.min(0.42, this.#gpsSpeedKmh / 240);
      computedThrottle = Math.max(0, Math.min(1, cruiseTerm + accelTerm));
    }
    if (this.#brakePedal > 0.05) computedThrottle = 0;

    this.#throttle = this.#throttle * 0.68 + computedThrottle * 0.32;

    // 3. Virtual 7-Speed Gearbox & Speed-to-RPM Physics
    const drivingBySpeed = this.#sensorSource !== 'test' && this.#gpsSpeedKmh > 1.5;

    if (drivingBySpeed) {
      this.#speedKmh = this.#gpsSpeedKmh;
      if (this.#gear === 0) this.#gear = 1;

      if (p.forced === 'ev') {
        const evTarget = p.idleRpm + (this.#speedKmh / 250) * (p.redline - p.idleRpm);
        this.#rpm += (evTarget - this.#rpm) * Math.min(1, dt * 12);
      } else {
        const wheelFactor = 46.5 * p.finalDrive * p.ratios[this.#gear - 1];
        let wheelRpm = Math.max(p.idleRpm, this.#speedKmh * wheelFactor * 0.088);

        if (this.#transmission === 'auto') {
          const baseUp = this.#driveMode === 'comfort' ? p.shiftAuto : p.shiftSport;
          const upThreshold = Math.min(p.redline * 0.97, baseUp + this.#throttle * (p.redline - baseUp) * 0.85);
          const downThreshold = p.idleRpm + (p.redline - p.idleRpm) * (this.#driveMode === 'comfort' ? 0.22 : 0.34);

          if (wheelRpm > upThreshold && this.#gear < p.ratios.length) {
            this.#gear++;
            this.#triggerUpshiftBrap();
            if (this.#boostBar > 0.35 && p.forced === 'turbo') this.#triggerBov(0.85);
            wheelRpm = Math.max(p.idleRpm, this.#speedKmh * 46.5 * p.finalDrive * p.ratios[this.#gear - 1] * 0.088);
          } else if (wheelRpm < downThreshold && this.#gear > 1) {
            this.#gear--;
            this.#triggerDownshiftBlip();
            wheelRpm = Math.min(p.redline * 0.92, this.#speedKmh * 46.5 * p.finalDrive * p.ratios[this.#gear - 1] * 0.088);
          }
        }
        const slipBoost = useImu ? Math.max(0, this.#imuAccelG) * 520 : 0;
        const targetRpm = Math.min(p.redline + 120, wheelRpm + slipBoost);
        this.#rpm += (targetRpm - this.#rpm) * Math.min(1, dt * 15);
      }
    } else {
      // Interactive Test Mode (Brake + Throttle pedals + Manual/Auto shifting!)
      if (this.#manualPedal > 0.02) {
        if (this.#gear === 0) {
          const revRate = (p.redline - p.idleRpm) * (2.1 + this.#manualPedal * 0.9);
          this.#rpm = Math.min(p.redline + 140, this.#rpm + revRate * dt);
        } else {
          const ratio = p.ratios[this.#gear - 1] || 1.0;
          const accelRpm = (p.redline - p.idleRpm) * (0.44 + ratio * 0.28) * this.#manualPedal;
          this.#rpm = Math.min(p.redline + 140, this.#rpm + accelRpm * dt);
          this.#speedKmh = Math.min(330, this.#rpm / Math.max(0.4, 46.5 * p.finalDrive * ratio * 0.088));
          if (this.#transmission === 'auto' && p.forced !== 'ev') {
            const upThreshold = this.#driveMode === 'comfort' ? p.shiftAuto : p.shiftSport;
            if (this.#rpm >= upThreshold && this.#gear < p.ratios.length) this.shiftUp();
          }
        }
      } else {
        const brakeMult = 1 + this.#brakePedal * 3.8;
        const decay = (this.#gear === 0 ? 4.2 : 1.7) * brakeMult;
        this.#rpm += (p.idleRpm - this.#rpm) * Math.min(1, dt * decay);
        this.#speedKmh = Math.max(0, this.#speedKmh - dt * (26 * brakeMult));
        if (this.#transmission === 'auto' && this.#gear > 1 && this.#rpm < p.idleRpm + (p.redline - p.idleRpm) * (this.#brakePedal > 0.2 ? 0.38 : 0.24)) {
          this.shiftDown();
        }
      }
    }

    // 4. Forced Induction Boost Physics
    const rpmNorm = Math.max(0, Math.min(1, (this.#rpm - p.idleRpm) / Math.max(1, p.redline - p.idleRpm)));
    if (p.forced === 'turbo') {
      const targetBoost = this.#throttle > 0.2
        ? -0.2 + Math.pow(rpmNorm, 0.72) * this.#throttle * (p.maxBoost + 0.2)
        : -0.45;
      this.#boostBar += (targetBoost - this.#boostBar) * Math.min(1, dt * (targetBoost > this.#boostBar ? 3.8 : 7.2));
    } else if (p.forced === 'supercharger') {
      const targetBoost = -0.25 + rpmNorm * this.#throttle * (p.maxBoost + 0.25);
      this.#boostBar += (targetBoost - this.#boostBar) * Math.min(1, dt * 15);
    } else {
      this.#boostBar = -0.4 + this.#throttle * 0.4;
    }

    // 5. Lift-Off BOV ("Stututu!") & Akrapovič Exhaust Pops & Burbles
    const throttleDrop = this.#prevThrottle - this.#throttle;
    if (throttleDrop > 0.12 && now > this.#popCooldownUntil) {
      if (p.forced === 'turbo' && this.#boostBar > 0.32) {
        this.#triggerBov(Math.min(1, this.#boostBar / (p.maxBoost || 1.5)));
      }
      if (this.#popsMode !== 'off' && p.popIntensity > 0 && rpmNorm > 0.30) {
        this.#scheduleBurbles(rpmNorm);
      }
    }

    // 6. Rev Limiter ("Rupteur" Bounce!)
    if (p.limiterHz > 0 && this.#rpm >= p.redline - 35) {
      this.#limiterPhase += dt * p.limiterHz;
      if (Math.sin(this.#limiterPhase * Math.PI * 2) > 0.12) {
        this.#rpm = p.redline - 200;
        this.#shiftCutUntil = now + 28;
        if (this.#popsMode !== 'off' && now > this.#popCooldownUntil) {
          this.#popCooldownUntil = now + 70;
          this.#triggerExhaustPop(1.0);
        }
      }
    }

    // Smooth engine warm-up & flame decay
    this.#coolantTempC = Math.min(92, this.#coolantTempC + dt * (0.2 + this.#throttle * 0.8));
    this.#flameLevel = Math.max(0, this.#flameLevel - dt * 3.8);

    this.#updateAudioNodes(now);
    this.#emitTelemetry();
  }

  #updateAudioNodes(nowMs) {
    const ctx = this.#ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const p = this.#profile;

    const clampedRpm = Math.max(p.idleRpm * 0.5, Math.min(p.redline + 160, this.#rpm));
    const rpmNorm = Math.max(0, Math.min(1, (clampedRpm - p.idleRpm) / Math.max(1, p.redline - p.idleRpm)));
    const inCut = nowMs < this.#shiftCutUntil;
    const inBlip = nowMs < this.#blipUntil;
    const effThrottle = inBlip ? 0.95 : this.#throttle;

    // Update 48 kHz Combustion Worklet
    if (this.#workletNode) {
      this.#workletNode.port.postMessage({
        type: 'state',
        rpm: clampedRpm,
        throttle: effThrottle,
        sparkCut: inCut ? 1 : 0,
      });
    }

    // Update fallback/reinforcement oscillators
    const fireHz = Math.max(24, (clampedRpm / 60) * (p.cylinders / 2));
    this.#fallbackOsc1?.frequency.setTargetAtTime(fireHz, t, 0.02);
    this.#fallbackOsc2?.frequency.setTargetAtTime(fireHz * 1.5, t, 0.02);
    this.#fallbackSub?.frequency.setTargetAtTime(fireHz * 0.5, t, 0.02);

    // Dynamic Throttle Lowpass — ALWAYS audible (>700 Hz even at idle so MacBook speakers roar!)
    const valveMult = this.#valve === 'open' ? 1.5 : 0.72;
    const cutoff = Math.min(11000, (720 + rpmNorm * 2600 + effThrottle * 2400) * valveMult);
    this.#throttleFilter.frequency.setTargetAtTime(cutoff, t, 0.022);
    this.#throttleFilter.Q.setTargetAtTime(1.2 + effThrottle * 1.3, t, 0.04);

    // Shift formants subtly upward with RPM
    this.#midFormant.frequency.setTargetAtTime(p.midFormant * (1 + rpmNorm * 0.25), t, 0.04);
    this.#hiFormant.frequency.setTargetAtTime(p.hiFormant * (1 + rpmNorm * 0.22), t, 0.04);

    // Turbo / Supercharger Whine
    if (p.forced === 'turbo' && p.turboPitch) {
      const boostNorm = Math.max(0, this.#boostBar / (p.maxBoost || 1.5));
      this.#turboOsc.frequency.setTargetAtTime(p.turboPitch[0] + boostNorm * (p.turboPitch[1] - p.turboPitch[0]), t, 0.04);
      this.#turboGain.gain.setTargetAtTime(boostNorm * boostNorm * 0.22 * (this.#valve === 'open' ? 1.3 : 1.0), t, 0.04);
    } else if (p.forced === 'supercharger' && p.turboPitch) {
      this.#turboOsc.frequency.setTargetAtTime(p.turboPitch[0] + rpmNorm * (p.turboPitch[1] - p.turboPitch[0]), t, 0.02);
      this.#turboGain.gain.setTargetAtTime(0.03 + rpmNorm * effThrottle * 0.28, t, 0.025);
    } else {
      this.#turboGain.gain.setTargetAtTime(0.0001, t, 0.04);
    }
  }

  #triggerUpshiftBrap() {
    if (!this.#ctx) return;
    this.#shiftCutUntil = performance.now() + 70;
    this.#flameLevel = Math.max(this.#flameLevel, 0.75);
    const t = this.#ctx.currentTime;
    const osc = this.#ctx.createOscillator();
    const g = this.#ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(125, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.085);
    g.gain.setValueAtTime(0.55 * this.#volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    osc.connect(g).connect(this.#compressor);
    osc.start(t);
    osc.stop(t + 0.10);
  }

  #triggerDownshiftBlip() {
    this.#blipUntil = performance.now() + 145;
    if (this.#popsMode !== 'off' && this.#profile.popIntensity > 0) {
      setTimeout(() => this.#triggerExhaustPop(0.75), 110);
    }
  }

  #scheduleBurbles(rpmNorm) {
    const isRace = this.#popsMode === 'race';
    const count = isRace ? (4 + Math.floor(Math.random() * 4)) : (2 + Math.floor(Math.random() * 2));
    this.#popCooldownUntil = performance.now() + 520;
    let delay = 50;
    for (let i = 0; i < count; i++) {
      const d = delay;
      const intensity = (isRace ? 1.05 : 0.72) * this.#profile.popIntensity * (0.72 + Math.random() * 0.4) * rpmNorm;
      setTimeout(() => {
        if (this.#enabled && this.#throttle < 0.25) this.#triggerExhaustPop(intensity);
      }, d);
      delay += isRace ? (60 + Math.random() * 110) : (90 + Math.random() * 135);
    }
  }

  #triggerExhaustPop(intensity = 0.85) {
    if (!this.#ctx || !this.#noiseBuffer) return;
    const t = this.#ctx.currentTime;
    const amp = Math.min(1.25, intensity) * this.#volume * (this.#valve === 'open' ? 1.3 : 0.95);
    this.#flameLevel = Math.min(1, Math.max(this.#flameLevel, intensity));
    this.onPop?.(intensity);

    const thump = this.#ctx.createOscillator();
    const tg = this.#ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(165 + Math.random() * 75, t);
    thump.frequency.exponentialRampToValueAtTime(38, t + 0.08);
    tg.gain.setValueAtTime(0.68 * amp, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    thump.connect(tg).connect(this.#compressor);
    thump.start(t);
    thump.stop(t + 0.095);

    const src = this.#ctx.createBufferSource();
    src.buffer = this.#noiseBuffer;
    const flt = this.#ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 1100 + Math.random() * 1500;
    flt.Q.value = 2.0;
    const ng = this.#ctx.createGain();
    ng.gain.setValueAtTime(0.75 * amp, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.06 + Math.random() * 0.035);
    src.connect(flt).connect(ng).connect(this.#compressor);
    src.start(t, Math.random() * 1.2, 0.11);
  }

  #triggerBov(intensity = 0.8) {
    if (!this.#ctx || !this.#noiseBuffer) return;
    const t = this.#ctx.currentTime;
    const amp = Math.min(1, intensity) * this.#volume * 0.65;
    const isFlutter = this.#profile.bovStyle === 'stututu';
    const pulses = isFlutter ? 4 : 1;

    for (let i = 0; i < pulses; i++) {
      const t0 = t + i * 0.068;
      const decay = isFlutter ? 0.062 : 0.25;
      const src = this.#ctx.createBufferSource();
      src.buffer = this.#noiseBuffer;
      const flt = this.#ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime((isFlutter ? 2950 : 3900) - i * 380, t0);
      flt.frequency.exponentialRampToValueAtTime(1150, t0 + decay);
      flt.Q.value = isFlutter ? 4.8 : 2.4;
      const g = this.#ctx.createGain();
      const pulseAmp = amp * (1 - i * 0.18);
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
