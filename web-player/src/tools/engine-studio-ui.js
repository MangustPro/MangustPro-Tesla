/**
 * MangustPro Engine Sound Studio v2 — Dual-Mode Tesla OEM + Branded Supercar Cockpit HUD
 * Combines Rupteur's ultra-clean Tesla OEM minimalism with TeslaEngine's branded supercar cockpits
 * (Ferrari Giallo Modena, Lamborghini Corsa Hex, Dodge SRT Crimson, MangustPro Carbon Orange),
 * live 48 kHz acoustic waveform, 2D G-Meter, Garage Modal, Sound Settings Drawer, and full-width Brake/Throttle pedals.
 */

import { ENGINE_PROFILES } from './engine-synth.js';

// Bespoke studio automotive silhouettes with glowing headlights & accent reflection per body style
function carSilhouetteSvg(profile) {
  const accent = profile.accent || '#ff5e2b';
  const bodyPaths = {
    rs6_v8: 'M24,62 L30,44 C38,34 56,28 84,27 L136,27 C156,27 170,35 184,45 L208,49 C215,51 218,57 216,64 L204,66 L198,66 A15,15 0 0,0 168,66 L76,66 A15,15 0 0,0 46,66 L26,65 Z',
    rs3_i5: 'M30,62 L36,44 C45,33 62,28 92,28 L138,28 C156,29 170,36 184,46 L206,50 C213,52 215,58 213,64 L202,66 L196,66 A15,15 0 0,0 166,66 L78,66 A15,15 0 0,0 48,66 L32,65 Z',
    gt3_flat6: 'M22,63 L28,48 L36,34 L42,34 L40,46 C54,34 78,27 110,28 C134,29 154,38 174,46 L206,50 C215,52 218,58 215,64 L202,66 L195,66 A15,15 0 0,0 165,66 L77,66 A15,15 0 0,0 47,66 L24,65 Z',
    huracan_v10: 'M20,63 L36,46 L74,31 L122,30 L166,43 L210,50 C217,52 219,59 214,64 L200,66 L194,66 A15,15 0 0,0 164,66 L76,66 A15,15 0 0,0 46,66 L22,65 Z',
    ferrari_v12: 'M22,62 L34,47 C52,37 70,31 104,30 C128,30 144,37 166,44 L210,48 C217,50 219,57 215,64 L202,66 L195,66 A15,15 0 0,0 165,66 L77,66 A15,15 0 0,0 47,66 L24,65 Z',
    supra_i6: 'M24,62 L30,45 L36,36 L44,36 L42,46 C58,36 82,30 112,30 C138,30 158,39 176,46 L208,50 C215,52 218,58 214,64 L202,66 L195,66 A15,15 0 0,0 165,66 L77,66 A15,15 0 0,0 47,66 L26,65 Z',
    hellcat_v8: 'M22,62 L28,45 L58,41 L82,29 L134,29 L164,41 L210,44 C216,46 218,56 214,64 L202,66 L195,66 A15,15 0 0,0 165,66 L77,66 A15,15 0 0,0 47,66 L24,65 Z',
    rally_b4: 'M24,62 L28,44 L34,30 L42,30 L42,44 L64,41 L84,28 L134,28 L160,41 L182,42 L188,38 L195,43 L210,47 C216,49 217,57 214,64 L202,66 L195,66 A15,15 0 0,0 165,66 L77,66 A15,15 0 0,0 47,66 L26,65 Z',
    f1_v10: 'M18,62 L22,38 L34,38 L36,52 L68,50 L92,38 L114,38 L124,49 L194,54 L216,58 L216,64 L196,65 A14,14 0 0,0 168,65 L74,65 A14,14 0 0,0 46,65 L20,64 Z',
    taycan_ev: 'M22,62 L32,46 C46,35 72,28 112,28 C142,28 164,37 184,45 L210,49 C216,51 218,58 214,64 L202,66 L195,66 A15,15 0 0,0 165,66 L77,66 A15,15 0 0,0 47,66 L24,65 Z',
  };
  const body = bodyPaths[profile.id] || bodyPaths.rs6_v8;
  return `<svg viewBox="0 0 240 84" class="es-car-svg" aria-hidden="true">
    <defs>
      <linearGradient id="cg_${profile.id}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#3a4154"/>
        <stop offset="50%" stop-color="#1c202c"/>
        <stop offset="100%" stop-color="#0f121a"/>
      </linearGradient>
      <radialGradient id="gl_${profile.id}" cx="88%" cy="62%" r="36%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.55"/>
        <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <ellipse cx="120" cy="74" rx="96" ry="5" fill="${accent}" opacity="0.22"/>
    <ellipse cx="195" cy="54" rx="34" ry="18" fill="url(#gl_${profile.id})"/>
    <path d="${body}" fill="url(#cg_${profile.id})" stroke="rgba(255,255,255,0.22)" stroke-width="1.3"/>
    <path d="${body}" fill="none" stroke="${accent}" stroke-width="1.1" opacity="0.45"/>
    <circle cx="61" cy="65" r="12.5" fill="#0b0d13" stroke="rgba(255,255,255,0.34)" stroke-width="2"/>
    <circle cx="61" cy="65" r="5" fill="none" stroke="${accent}" stroke-width="1.6" opacity="0.85"/>
    <circle cx="180" cy="65" r="12.5" fill="#0b0d13" stroke="rgba(255,255,255,0.34)" stroke-width="2"/>
    <circle cx="180" cy="65" r="5" fill="none" stroke="${accent}" stroke-width="1.6" opacity="0.85"/>
    <path d="M203,51 L214,53 L210,56 L201,54 Z" fill="#ffffff" opacity="0.92"/>
    <path d="M25,51 L33,50 L32,54 L24,54 Z" fill="#ef4444" opacity="0.9"/>
  </svg>`;
}

function carArtHtml(profile) {
  if (profile.image) {
    return `<img src="${profile.image}" alt="${profile.name}" class="es-car-photo" loading="eager" draggable="false" />`;
  }
  return carSilhouetteSvg(profile);
}

export function mountEngineStudio(engineSynth, hooks = {}) {
  const overlay = document.getElementById('engineStudioOverlay');
  if (!overlay) return null;

  const canvas = document.getElementById('engineTachCanvas');
  const ctx = canvas.getContext('2d');
  const startBtn = document.getElementById('esStartBtn');
  const gasBtn = document.getElementById('esGasPedal');
  const brakeBtn = document.getElementById('esBrakePedal');
  const launchBtn = document.getElementById('esLaunchBtn');
  const shiftDownBtn = document.getElementById('esShiftDown');
  const shiftUpBtn = document.getElementById('esShiftUp');
  const calBtn = document.getElementById('esCalibrateImu');
  const sensorBadge = document.getElementById('esSensorBadge');
  const statusDot = document.getElementById('esStatusText');
  const closeBtn = document.getElementById('esCloseBtn');
  const carPickerBtn = document.getElementById('esCarPickerBtn');
  const carThumb = document.getElementById('esCarThumb');
  const carNameEl = document.getElementById('esCarName');
  const carMetaEl = document.getElementById('esCarMeta');
  const manualPaddles = document.getElementById('esManualPaddles');

  // Modals (Garage + Sound Settings)
  const garageModal = document.getElementById('esGarageModal');
  const garageGrid = document.getElementById('esGarageGrid');
  const closeGarageBtn = document.getElementById('esCloseGarage');
  const settingsBtn = document.getElementById('esOpenSettings');
  const settingsModal = document.getElementById('esSettingsModal');
  const closeSettingsBtn = document.getElementById('esCloseSettings');
  const volSlider = document.getElementById('esVolume');
  const volVal = document.getElementById('esVolumeVal');
  const regenSlider = document.getElementById('esRegenComp');
  const regenVal = document.getElementById('esRegenVal');
  const bassToggle = document.getElementById('esBassBoost');
  const testRevBtn = document.getElementById('esSettingsTestRev');
  const audioDiagEl = document.getElementById('esAudioDiag');

  let open = false;
  let viewMode = 'oem'; // 'oem' (Rupteur Tesla minimalist) | 'cockpit' (TeslaEngine branded supercar dials)
  let rafId = null;
  let lastState = engineSynth.getState();
  const waveBuf = new Uint8Array(64);

  function renderGarage() {
    const curId = engineSynth.getProfile().id;
    const running = engineSynth.isRunning();
    garageGrid.innerHTML = ENGINE_PROFILES.map((p) => {
      const active = p.id === curId;
      return `<button type="button" class="es-garage-card ${active ? 'active' : ''}" data-gid="${p.id}" style="--car-accent:${p.accent}">
        <div class="es-garage-art">${carArtHtml(p)}</div>
        <div class="es-garage-info">
          <div class="es-garage-top">
            <span class="es-layout-badge">${p.layout}</span>
            <span class="es-tag">${p.tag}</span>
          </div>
          <strong>${p.name}</strong>
          <small>${p.hp} · ${(p.redline / 1000).toFixed(1).replace('.0', '')}K RPM · ${p.forced === 'ev' ? 'Direct Drive' : '7-ст. КПП'}</small>
        </div>
        ${active && running ? '<span class="es-live-dot">LIVE</span>' : '<span class="es-free-chip">FREE</span>'}
      </button>`;
    }).join('');
    garageGrid.querySelectorAll('[data-gid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.gid;
        engineSynth.setMode(id, { playStart: true });
        garageModal.hidden = true;
        syncControls();
        hooks.onEngineChanged?.();
      });
    });
  }

  function syncControls() {
    const cfg = engineSynth.getConfig();
    const p = engineSynth.getProfile();

    // Update Selected Car Hero Card
    carThumb.innerHTML = carArtHtml(p);
    carNameEl.textContent = p.name;
    carMetaEl.textContent = `${p.layout} · ${p.hp} · ${p.tag}`;
    carPickerBtn.style.setProperty('--car-accent', p.accent);
    overlay.style.setProperty('--studio-accent', p.accent);

    // Update Start/Stop button
    startBtn.classList.toggle('running', cfg.running);
    startBtn.innerHTML = cfg.running
      ? '<span class="es-btn-dot"></span><span>Стоп двигуна</span>'
      : '<span class="es-btn-play">▶</span><span>Запустити двигун</span>';

    if (manualPaddles) manualPaddles.hidden = cfg.transmission !== 'manual';

    volSlider.value = String(cfg.volume);
    volVal.textContent = `${cfg.volume}%`;
    regenSlider.value = String(Math.round(cfg.regenComp * 100));
    regenVal.textContent = `${cfg.regenComp.toFixed(2)} G`;
    bassToggle.checked = cfg.bassBoost;

    overlay.querySelectorAll('[data-es-view]').forEach((b) =>
      b.classList.toggle('active', b.dataset.esView === viewMode)
    );
    overlay.querySelectorAll('[data-es-trans]').forEach((b) =>
      b.classList.toggle('active', b.dataset.esTrans === cfg.transmission)
    );
    overlay.querySelectorAll('[data-es-drive]').forEach((b) =>
      b.classList.toggle('active', b.dataset.esDrive === cfg.driveMode)
    );
    overlay.querySelectorAll('[data-es-valve]').forEach((b) =>
      b.classList.toggle('active', b.dataset.esValve === cfg.valve)
    );
    overlay.querySelectorAll('[data-es-pops]').forEach((b) =>
      b.classList.toggle('active', b.dataset.esPops === cfg.popsMode)
    );
    overlay.querySelectorAll('[data-es-stage]').forEach((b) =>
      b.classList.toggle('active', b.dataset.esStage === cfg.soundStage)
    );
    overlay.querySelectorAll('[data-es-sensor]').forEach((b) =>
      b.classList.toggle('active', b.dataset.esSensor === cfg.sensorSource)
    );
    if (!garageModal.hidden) renderGarage();
  }

  // --- 60 FPS Dual-Mode Tachometer Renderer (Tesla OEM Minimalist + Branded Cockpit Pro) ---
  function drawTachometer() {
    if (!open) { rafId = null; return; }
    const s = lastState;
    const p = s.profile;
    const rms = engineSynth.getWaveform(waveBuf);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width * dpr));
    const h = Math.max(320, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    ctx.clearRect(0, 0, w, h);

    // Top status text
    if (statusDot) {
      statusDot.textContent = s.running
        ? `Працює · ${s.coolantC}°C · ${s.workletReady ? '48 kHz RST' : 'WebAudio'}`
        : `Готовий · ${p.shortName}`;
      statusDot.classList.toggle('live', s.running);
    }
    if (audioDiagEl && !settingsModal.hidden) {
      audioDiagEl.textContent = s.running
        ? `AudioContext: ${s.audioState} · ${s.workletReady ? '48 kHz Combustion Worklet' : 'Fallback DSP'} · RMS ${(rms * 100).toFixed(0)}%`
        : 'Двигун вимкнено — натисніть «Запустити двигун»';
    }

    if (viewMode === 'cockpit') {
      drawBrandedCockpit(ctx, w, h, dpr, s, p, waveBuf, rms);
    } else {
      drawTeslaOemGauge(ctx, w, h, dpr, s, p, waveBuf, rms);
    }

    // Update live sensor pill
    if (sensorBadge) {
      if (s.imuActive) {
        sensorBadge.textContent = `G-Сенсор (0 мс) · ${s.gForce >= 0 ? '+' : ''}${s.gForce.toFixed(2)}G`;
        sensorBadge.classList.add('live');
      } else if (s.sensorSource === 'gps') {
        sensorBadge.textContent = `GPS · ${s.speedKmh} км/год`;
        sensorBadge.classList.remove('live');
      } else {
        sensorBadge.textContent = `Тест · Педаль + Space`;
        sensorBadge.classList.remove('live');
      }
    }

    rafId = requestAnimationFrame(drawTachometer);
  }

  // Mode 1: Rupteur-inspired Ultra-Clean Tesla OEM Minimalist Gauge in MangustPro Signature Style
  function drawTeslaOemGauge(ctx, w, h, dpr, s, p, wave, rms) {
    const cx = w / 2;
    const cy = h * 0.50;
    const r = Math.min(w, h) * 0.42;

    const startAng = Math.PI * 0.76;
    const endAng = Math.PI * 2.24;
    const span = endAng - startAng;
    const maxK = Math.ceil(s.redline / 1000);
    const scaleMax = maxK * 1000;
    const rpmNorm = Math.max(0, Math.min(1, s.rpm / Math.max(1, scaleMax)));
    const redStartFrac = Math.max(0.76, (s.redline * 0.88) / scaleMax);
    const curAng = startAng + span * rpmNorm;

    // Subtle exhaust pop ambient halo
    if (s.flameLevel > 0.04) {
      const grad = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 1.15);
      grad.addColorStop(0, `rgba(255, 94, 43, ${0.26 * s.flameLevel})`);
      grad.addColorStop(1, 'rgba(255, 94, 43, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.15, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp outer dark track (exact minimalist Rupteur feel)
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAng, endAng);
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = r * 0.068;
    ctx.stroke();

    // Redline segment
    const redStart = startAng + span * redStartFrac;
    ctx.beginPath();
    ctx.arc(cx, cy, r, redStart, endAng);
    ctx.strokeStyle = 'rgba(239,68,68,0.52)';
    ctx.lineWidth = r * 0.068;
    ctx.stroke();

    // Active sweep arc + crisp glowing white indicator dot on the rim!
    if (s.running) {
      const sweepGrad = ctx.createLinearGradient(cx - r, cy + r * 0.6, cx + r, cy - r * 0.5);
      sweepGrad.addColorStop(0, 'rgba(255,255,255,0.35)');
      sweepGrad.addColorStop(0.65, p.accent || '#ff5e2b');
      sweepGrad.addColorStop(1, '#ef4444');
      ctx.beginPath();
      ctx.arc(cx, cy, r, startAng, curAng);
      ctx.strokeStyle = sweepGrad;
      ctx.lineWidth = r * 0.068;
      ctx.stroke();

      // Glowing white tracking dot on the ring (iconic Rupteur signature + MangustPro glow)
      const dx = cx + Math.cos(curAng) * r;
      const dy = cy + Math.sin(curAng) * r;
      ctx.beginPath();
      ctx.arc(dx, dy, r * 0.044, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = rpmNorm >= redStartFrac ? '#ef4444' : (p.accent || '#ff5e2b');
      ctx.shadowBlur = 16 * dpr;
      ctx.fill();
      ctx.shadowBlur = 0;
    } else {
      // Idle ready dot at 0
      const dx = cx + Math.cos(startAng) * r;
      const dy = cy + Math.sin(startAng) * r;
      ctx.beginPath();
      ctx.arc(dx, dy, r * 0.036, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

    // Subtle thin radial ticks + clean equidistant numerals (0 .. maxK)
    const stepK = maxK > 12 ? 2 : 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let k = 0; k <= maxK; k += stepK) {
      const frac = k / maxK;
      const a = startAng + span * frac;
      const isRed = frac >= redStartFrac;
      // Thin tick mark
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r * 0.87), cy + Math.sin(a) * (r * 0.87));
      ctx.lineTo(cx + Math.cos(a) * (r * 0.92), cy + Math.sin(a) * (r * 0.92));
      ctx.strokeStyle = isRed ? 'rgba(239,68,68,0.75)' : 'rgba(255,255,255,0.22)';
      ctx.lineWidth = Math.max(1.5, r * 0.008);
      ctx.stroke();

      // Numeral
      const tx = cx + Math.cos(a) * (r * 0.75);
      const ty = cy + Math.sin(a) * (r * 0.75);
      ctx.fillStyle = isRed ? '#ef4444' : 'rgba(255,255,255,0.74)';
      ctx.font = `500 ${Math.round(r * 0.125)}px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.fillText(String(k), tx, ty);
    }

    // Giant OEM Center Gear Numeral
    const gearText = !s.running ? 'P' : (p.forced === 'ev' ? 'D' : (s.gear === 0 ? 'N' : String(s.gear)));
    ctx.fillStyle = s.running ? '#ffffff' : 'rgba(255,255,255,0.75)';
    ctx.font = `700 ${Math.round(r * 0.44)}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText(gearText, cx, cy - r * 0.14);

    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = `500 ${Math.round(r * 0.076)}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText(s.running ? `${s.rpm} RPM` : 'Передача', cx, cy + r * 0.11);

    // Horizontal Load Bar (exact Rupteur center bar, glowing MangustPro fill)
    const barW = r * 0.64;
    const barH = Math.max(6, r * 0.032);
    const barX = cx - barW / 2;
    const barY = cy + r * 0.21;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRect(ctx, barX, barY, barW, barH, barH / 2);
    ctx.fill();

    const loadFill = Math.max(0, Math.min(1, s.throttle));
    if (loadFill > 0.01) {
      ctx.fillStyle = p.accent || '#ff5e2b';
      roundRect(ctx, barX, barY, barW * loadFill, barH, barH / 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.font = `500 ${Math.round(r * 0.068)}px -apple-system, BlinkMacSystemFont, sans-serif`;
    const loadLabel = p.forced === 'turbo' || p.forced === 'supercharger'
      ? `Навантаження · ${s.boostBar >= 0 ? '+' : ''}${s.boostBar.toFixed(1)} bar`
      : `Навантаження · ${Math.round(loadFill * 100)}%`;
    ctx.fillText(loadLabel, cx, barY + barH + r * 0.085);

    // Big clean Speed underneath
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 ${Math.round(r * 0.27)}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText(String(s.speedKmh), cx, cy + r * 0.62);

    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = `500 ${Math.round(r * 0.075)}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText('км/год', cx, cy + r * 0.80);

    // Live micro acoustic waveform along the very bottom (visual proof audio is roaring!)
    if (s.running) {
      const wfW = r * 0.72;
      const wfH = r * 0.11;
      const wfX = cx - wfW / 2;
      const wfY = cy + r * 0.96;
      ctx.beginPath();
      for (let i = 0; i < wave.length; i++) {
        const px = wfX + (i / (wave.length - 1)) * wfW;
        const py = wfY + ((wave[i] - 128) / 128) * wfH * 1.4;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = p.accent || '#ff5e2b';
      ctx.globalAlpha = 0.55 + Math.min(0.45, rms * 2);
      ctx.lineWidth = Math.max(1.5, 1.5 * dpr);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // Mode 2: TeslaEngine-inspired Branded Supercar Cockpit (Ferrari Yellow / Lambo Hex / SRT Crimson / Carbon Orange + Waveform + G-Meter!)
  function drawBrandedCockpit(ctx, w, h, dpr, s, p, wave, rms) {
    const cx = w / 2;
    const cy = h * 0.45;
    const r = Math.min(w * 0.36, h * 0.38);

    const theme = p.cockpitTheme || 'mangust';
    const isFerrari = theme === 'ferrari';
    const isLambo = theme === 'lambo';
    const isSrt = theme === 'srt';

    // Dial face background
    ctx.save();
    ctx.beginPath();
    if (isLambo) {
      // Sharp Lamborghini Corsa Hexagonal cluster!
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        const hx = cx + Math.cos(a) * (r * 1.08);
        const hy = cy + Math.sin(a) * (r * 1.02);
        if (i === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
    } else {
      ctx.arc(cx, cy, r * 1.04, 0, Math.PI * 2);
    }
    ctx.fillStyle = isFerrari ? '#eab308' : (isSrt ? '#130b0d' : '#11141d');
    ctx.fill();
    ctx.lineWidth = Math.max(4, r * 0.045);
    ctx.strokeStyle = isFerrari ? '#d4d4d8' : (isLambo ? '#a3e635' : (isSrt ? '#ef4444' : p.accent));
    ctx.stroke();
    ctx.restore();

    const startAng = Math.PI * 0.78;
    const endAng = Math.PI * 2.22;
    const span = endAng - startAng;
    const maxK = Math.ceil(s.redline / 1000);
    const scaleMax = maxK * 1000;
    const rpmNorm = Math.max(0, Math.min(1, s.rpm / Math.max(1, scaleMax)));
    const redStartFrac = Math.max(0.78, (s.redline * 0.88) / scaleMax);
    const curAng = startAng + span * rpmNorm;

    // Shift-Light LEDs above bezel
    for (let i = 0; i < 10; i++) {
      const frac = 0.55 + (i / 9) * 0.42;
      const lit = s.running && rpmNorm >= frac;
      const lx = cx + (i - 4.5) * (r * 0.145);
      const ly = cy - r * 1.18;
      ctx.beginPath();
      ctx.arc(lx, ly, r * 0.035, 0, Math.PI * 2);
      ctx.fillStyle = lit ? (i < 4 ? '#22c55e' : i < 7 ? '#f59e0b' : '#ef4444') : 'rgba(255,255,255,0.14)';
      ctx.fill();
    }

    // Redline band
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.90, startAng + span * redStartFrac, endAng);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = r * 0.085;
    ctx.stroke();

    // Ticks & Numerals
    const stepK = maxK > 12 ? 2 : 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let k = 0; k <= maxK; k += stepK) {
      const frac = k / maxK;
      const a = startAng + span * frac;
      const tx = cx + Math.cos(a) * (r * 0.74);
      const ty = cy + Math.sin(a) * (r * 0.74);
      ctx.fillStyle = frac >= redStartFrac ? '#dc2626' : (isFerrari ? '#111111' : '#f8fafc');
      ctx.font = `800 ${Math.round(r * 0.13)}px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.fillText(String(k), tx, ty);
    }

    // Brand crest text inside dial
    ctx.fillStyle = isFerrari ? 'rgba(0,0,0,0.65)' : 'rgba(255,255,255,0.55)';
    ctx.font = `800 ${Math.round(r * 0.082)}px -apple-system, sans-serif`;
    ctx.fillText(p.brand || 'MANGUSTPRO', cx, cy - r * 0.34);

    // Digital Gear Box inside dial
    const boxW = r * 0.44;
    const boxH = r * 0.38;
    ctx.fillStyle = '#090b10';
    roundRect(ctx, cx - boxW / 2, cy - boxH / 2 + r * 0.08, boxW, boxH, 10 * dpr);
    ctx.fill();
    ctx.strokeStyle = isLambo ? '#a3e635' : p.accent;
    ctx.lineWidth = 1.5 * dpr;
    ctx.stroke();

    const gearText = !s.running ? 'P' : (p.forced === 'ev' ? 'D' : (s.gear === 0 ? 'N' : String(s.gear)));
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(r * 0.27)}px -apple-system, sans-serif`;
    ctx.fillText(gearText, cx, cy + r * 0.09);

    // Classic Glowing Analog Needle!
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(curAng) * (r * 0.25), cy + Math.sin(curAng) * (r * 0.25));
    ctx.lineTo(cx + Math.cos(curAng) * (r * 0.94), cy + Math.sin(curAng) * (r * 0.94));
    ctx.strokeStyle = isFerrari ? '#dc2626' : (isLambo ? '#a3e635' : '#ff5e2b');
    ctx.shadowColor = isLambo ? '#a3e635' : '#ef4444';
    ctx.shadowBlur = 12 * dpr;
    ctx.lineWidth = Math.max(4, r * 0.038);
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();

    // Bottom Telemetry Pods (Left: Live Acoustic Waveform + Firing Hz | Right: 2D Bullseye G-Meter + Speed)
    const podY = cy + r * 1.16;
    const podH = Math.max(58 * dpr, h - podY - 10 * dpr);
    const podW = Math.min(w * 0.44, r * 1.25);

    // Left Pod: Live Sound Waveform + Firing Hz
    const lx = cx - podW - 8 * dpr;
    ctx.fillStyle = 'rgba(20, 24, 34, 0.85)';
    roundRect(ctx, lx, podY, podW, podH, 14 * dpr);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1 * dpr;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = `700 ${Math.round(10 * dpr)}px -apple-system, sans-serif`;
    ctx.fillText(`SOUND · ${s.firingHz} Hz · ${s.rpm} RPM`, lx + 12 * dpr, podY + 16 * dpr);

    ctx.beginPath();
    for (let i = 0; i < wave.length; i++) {
      const px = lx + 12 * dpr + (i / (wave.length - 1)) * (podW - 24 * dpr);
      const py = podY + podH * 0.66 + ((wave[i] - 128) / 128) * (podH * 0.48);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = p.accent || '#ff5e2b';
    ctx.lineWidth = 2 * dpr;
    ctx.stroke();

    // Right Pod: Speed + 2D Bullseye G-Meter
    const rx = cx + 8 * dpr;
    ctx.fillStyle = 'rgba(20, 24, 34, 0.85)';
    roundRect(ctx, rx, podY, podW, podH, 14 * dpr);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = `700 ${Math.round(10 * dpr)}px -apple-system, sans-serif`;
    ctx.fillText(`DYNAMICS · PEAK ${s.peakG.toFixed(2)}G`, rx + 12 * dpr, podY + 16 * dpr);

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(19 * dpr)}px -apple-system, sans-serif`;
    ctx.fillText(`${s.speedKmh} км/год`, rx + 12 * dpr, podY + podH * 0.64);

    // Mini 2D Bullseye G-Meter on right edge of right pod
    const gCx = rx + podW - podH * 0.48;
    const gCy = podY + podH * 0.54;
    const gR = podH * 0.34;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath(); ctx.arc(gCx, gCy, gR, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(gCx, gCy, gR * 0.5, 0, Math.PI * 2); ctx.stroke();
    const dotX = gCx + Math.max(-1, Math.min(1, s.latG)) * gR;
    const dotY = gCy + Math.max(-1, Math.min(1, s.gForce)) * gR;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 4 * dpr, 0, Math.PI * 2);
    ctx.fillStyle = p.accent || '#ff5e2b';
    ctx.fill();
  }

  function openStudio() {
    open = true;
    overlay.hidden = false;
    garageModal.hidden = true;
    settingsModal.hidden = true;
    syncControls();
    hooks.onStudioOpen?.();
    if (!rafId) rafId = requestAnimationFrame(drawTachometer);
  }

  function closeStudio() {
    open = false;
    overlay.hidden = true;
    garageModal.hidden = true;
    settingsModal.hidden = true;
    engineSynth.setManualPedal(0);
    engineSynth.setBrakePedal(0);
    engineSynth.setLaunchControl(false);
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  }

  // Bind UI controls
  closeBtn.onclick = closeStudio;
  startBtn.onclick = () => {
    engineSynth.toggleStartStop();
    syncControls();
    hooks.onEngineChanged?.();
  };

  carPickerBtn.onclick = () => {
    renderGarage();
    garageModal.hidden = false;
  };
  closeGarageBtn.onclick = () => { garageModal.hidden = true; };
  garageModal.addEventListener('click', (e) => { if (e.target === garageModal) garageModal.hidden = true; });

  settingsBtn.onclick = () => { settingsModal.hidden = false; };
  closeSettingsBtn.onclick = () => { settingsModal.hidden = true; };
  settingsModal.addEventListener('click', (e) => { if (e.target === settingsModal) settingsModal.hidden = true; });

  testRevBtn.onclick = () => {
    engineSynth.previewRev();
    syncControls();
    hooks.onEngineChanged?.();
  };

  // Full-Width Proportional Throttle Pedal (drag right or hold!)
  let gasDragging = false;
  const setGasFromPointer = (e) => {
    const r = gasBtn.getBoundingClientRect();
    const pct = Math.max(0.35, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    engineSynth.setManualPedal(pct);
    gasBtn.style.setProperty('--gas-pct', `${Math.round(pct * 100)}%`);
  };
  gasBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    gasDragging = true;
    gasBtn.classList.add('pressed');
    gasBtn.setPointerCapture(e.pointerId);
    setGasFromPointer(e);
    syncControls();
    hooks.onEngineChanged?.();
  });
  gasBtn.addEventListener('pointermove', (e) => { if (gasDragging) setGasFromPointer(e); });
  const endGas = () => {
    if (!gasDragging) return;
    gasDragging = false;
    gasBtn.classList.remove('pressed');
    gasBtn.style.setProperty('--gas-pct', '0%');
    engineSynth.setManualPedal(0);
  };
  gasBtn.addEventListener('pointerup', endGas);
  gasBtn.addEventListener('pointercancel', endGas);

  // Full-Width Brake Pedal (triggers rev-match downshifts!)
  brakeBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    brakeBtn.classList.add('pressed');
    brakeBtn.setPointerCapture(e.pointerId);
    engineSynth.setBrakePedal(1.0);
  });
  const endBrake = () => {
    brakeBtn.classList.remove('pressed');
    engineSynth.setBrakePedal(0);
  };
  brakeBtn.addEventListener('pointerup', endBrake);
  brakeBtn.addEventListener('pointercancel', endBrake);

  // Launch Control hold
  launchBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    launchBtn.classList.add('pressed');
    launchBtn.setPointerCapture(e.pointerId);
    engineSynth.setLaunchControl(true);
    syncControls();
    hooks.onEngineChanged?.();
  });
  const endLaunch = () => {
    launchBtn.classList.remove('pressed');
    engineSynth.setLaunchControl(false);
  };
  launchBtn.addEventListener('pointerup', endLaunch);
  launchBtn.addEventListener('pointercancel', endLaunch);

  shiftDownBtn.onclick = () => engineSynth.shiftDown();
  shiftUpBtn.onclick = () => engineSynth.shiftUp();

  // Segmented controls
  overlay.querySelectorAll('[data-es-view]').forEach((b) => {
    b.onclick = () => { viewMode = b.dataset.esView; syncControls(); };
  });
  overlay.querySelectorAll('[data-es-trans]').forEach((b) => {
    b.onclick = () => { engineSynth.setTransmission(b.dataset.esTrans); syncControls(); };
  });
  overlay.querySelectorAll('[data-es-drive]').forEach((b) => {
    b.onclick = () => { engineSynth.setDriveMode(b.dataset.esDrive); syncControls(); };
  });
  overlay.querySelectorAll('[data-es-valve]').forEach((b) => {
    b.onclick = () => { engineSynth.setValve(b.dataset.esValve); syncControls(); };
  });
  overlay.querySelectorAll('[data-es-pops]').forEach((b) => {
    b.onclick = () => { engineSynth.setPopsMode(b.dataset.esPops); syncControls(); };
  });
  overlay.querySelectorAll('[data-es-stage]').forEach((b) => {
    b.onclick = () => { engineSynth.setSoundStage(b.dataset.esStage); syncControls(); };
  });
  overlay.querySelectorAll('[data-es-sensor]').forEach((b) => {
    b.onclick = () => {
      engineSynth.setSensorSource(b.dataset.esSensor);
      syncControls();
      hooks.onSensorSourceChanged?.(b.dataset.esSensor);
    };
  });

  volSlider.oninput = (e) => {
    const v = Number(e.target.value);
    volVal.textContent = `${v}%`;
    engineSynth.setVolume(v);
    hooks.onEngineChanged?.();
  };
  regenSlider.oninput = (e) => {
    const g = Number(e.target.value) / 100;
    regenVal.textContent = `${g.toFixed(2)} G`;
    engineSynth.setRegenComp(g);
  };
  bassToggle.onchange = (e) => engineSynth.setBassBoost(e.target.checked);
  calBtn.onclick = () => hooks.onCalibrateImu?.();

  // Keyboard & Tesla steering-wheel scroll shifting support!
  window.addEventListener('keydown', (e) => {
    if (!open || document.activeElement?.tagName === 'INPUT') return;
    if (e.code === 'Space' || e.code === 'KeyW') {
      e.preventDefault();
      gasBtn.classList.add('pressed');
      gasBtn.style.setProperty('--gas-pct', '100%');
      engineSynth.setManualPedal(1.0);
    } else if (e.code === 'KeyS') {
      e.preventDefault();
      brakeBtn.classList.add('pressed');
      engineSynth.setBrakePedal(1.0);
    } else if (e.code === 'KeyL') {
      e.preventDefault();
      launchBtn.classList.add('pressed');
      engineSynth.setLaunchControl(true);
    } else if (e.code === 'KeyE' || e.code === 'ArrowUp' || e.code === 'MediaTrackNext') {
      e.preventDefault();
      engineSynth.shiftUp();
    } else if (e.code === 'KeyQ' || e.code === 'ArrowDown' || e.code === 'MediaTrackPrevious') {
      e.preventDefault();
      engineSynth.shiftDown();
    } else if (e.code === 'Escape') {
      if (!garageModal.hidden) garageModal.hidden = true;
      else if (!settingsModal.hidden) settingsModal.hidden = true;
      else closeStudio();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (!open) return;
    if (e.code === 'Space' || e.code === 'KeyW') {
      gasBtn.classList.remove('pressed');
      gasBtn.style.setProperty('--gas-pct', '0%');
      engineSynth.setManualPedal(0);
    } else if (e.code === 'KeyS') {
      brakeBtn.classList.remove('pressed');
      engineSynth.setBrakePedal(0);
    } else if (e.code === 'KeyL') {
      launchBtn.classList.remove('pressed');
      engineSynth.setLaunchControl(false);
    }
  });

  engineSynth.onTelemetry = (state) => { lastState = state; };
  syncControls();
  return { open: openStudio, close: closeStudio, sync: syncControls, isOpen: () => open };
}

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
