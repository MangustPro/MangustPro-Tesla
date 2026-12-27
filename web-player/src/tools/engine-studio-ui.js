/**
 * MangustPro Engine Sound Studio — Fullscreen Interactive Supercar Cockpit & 60 FPS Tachometer HUD
 * Works on Tesla touchscreen, MacBook/Desktop (Space/W = Gas, Q/E = Shift, L = Launch), and background mode!
 */

import { ENGINE_PROFILES } from './engine-synth.js';

export function mountEngineStudio(engineSynth, hooks = {}) {
  const overlay = document.getElementById('engineStudioOverlay');
  if (!overlay) return null;

  const canvas = document.getElementById('engineTachCanvas');
  const ctx = canvas.getContext('2d');
  const carousel = document.getElementById('esEngineCarousel');
  const startBtn = document.getElementById('esStartBtn');
  const gasBtn = document.getElementById('esGasPedal');
  const launchBtn = document.getElementById('esLaunchBtn');
  const shiftDownBtn = document.getElementById('esShiftDown');
  const shiftUpBtn = document.getElementById('esShiftUp');
  const volSlider = document.getElementById('esVolume');
  const volVal = document.getElementById('esVolumeVal');
  const bassToggle = document.getElementById('esBassBoost');
  const calBtn = document.getElementById('esCalibrateImu');
  const sensorBadge = document.getElementById('esSensorBadge');
  const titleBadge = document.getElementById('esActiveTitle');
  const closeBtn = document.getElementById('esCloseBtn');

  let open = false;
  let rafId = null;
  let lastState = engineSynth.getState();

  function renderCarousel() {
    const curId = engineSynth.getProfile().id;
    const running = engineSynth.isRunning();
    carousel.innerHTML = ENGINE_PROFILES.map((p) => {
      const active = p.id === curId;
      return `<button type="button" class="es-car-card ${active ? 'active' : ''}" data-eid="${p.id}" style="--car-accent:${p.accent}">
        <div class="es-car-top">
          <span class="es-layout-badge">${p.layout}</span>
          <span class="es-tag">${p.tag}</span>
        </div>
        <strong>${p.shortName}</strong>
        <small>${p.hp} · ${(p.redline / 1000).toFixed(1).replace('.0', '')}K RPM</small>
        ${active && running ? '<span class="es-live-dot">LIVE</span>' : ''}
      </button>`;
    }).join('');
    carousel.querySelectorAll('[data-eid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.eid;
        engineSynth.setMode(id, { playStart: !engineSynth.isRunning() });
        syncControls();
        hooks.onEngineChanged?.();
      });
    });
  }

  function syncControls() {
    const cfg = engineSynth.getConfig();
    const p = engineSynth.getProfile();
    titleBadge.textContent = `${p.name} · ${p.hp}`;
    startBtn.classList.toggle('running', cfg.running);
    startBtn.innerHTML = cfg.running
      ? '<span>ENGINE</span><strong>STOP</strong>'
      : '<span>START</span><strong>ENGINE</strong>';
    volSlider.value = String(cfg.volume);
    volVal.textContent = `${cfg.volume}%`;
    bassToggle.checked = cfg.bassBoost;

    overlay.querySelectorAll('[data-es-trans]').forEach((b) =>
      b.classList.toggle('active', b.dataset.esTrans === cfg.transmission)
    );
    overlay.querySelectorAll('[data-es-valve]').forEach((b) =>
      b.classList.toggle('active', b.dataset.esValve === cfg.valve)
    );
    overlay.querySelectorAll('[data-es-pops]').forEach((b) =>
      b.classList.toggle('active', b.dataset.esPops === cfg.popsMode)
    );
    overlay.querySelectorAll('[data-es-sensor]').forEach((b) =>
      b.classList.toggle('active', b.dataset.esSensor === cfg.sensorSource)
    );
    renderCarousel();
  }

  // --- 60 FPS Canvas Sport Tachometer ---
  function drawTachometer() {
    if (!open) { rafId = null; return; }
    const s = lastState;
    const p = s.profile;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(260, Math.round(rect.width * dpr));
    const h = Math.max(260, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h * 0.54;
    const r = Math.min(w, h) * 0.41;

    const startAng = Math.PI * 0.78;
    const endAng = Math.PI * 2.22;
    const span = endAng - startAng;
    const maxK = Math.ceil(s.redline / 1000);
    const scaleMax = maxK * 1000;
    const rpmNorm = Math.max(0, Math.min(1.0, s.rpm / Math.max(1, scaleMax)));
    const redStartFrac = Math.max(0.75, (s.redline * 0.88) / scaleMax);
    const curAng = startAng + span * rpmNorm;

    // Exhaust backfire glow aura
    if (s.flameLevel > 0.05) {
      const grad = ctx.createRadialGradient(cx, cy, r * 0.55, cx, cy, r * 1.18);
      grad.addColorStop(0, `rgba(255, 94, 43, ${0.32 * s.flameLevel})`);
      grad.addColorStop(1, 'rgba(255, 94, 43, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.18, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shift-Light LED bar along top rim (10 LEDs: green -> amber -> red flash!)
    const ledCount = 10;
    for (let i = 0; i < ledCount; i++) {
      const frac = 0.58 + (i / (ledCount - 1)) * 0.39;
      const lit = s.running && rpmNorm >= frac;
      const flash = rpmNorm > 0.94 && (Math.floor(performance.now() / 65) % 2 === 0);
      const lx = cx + (i - (ledCount - 1) / 2) * (r * 0.14);
      const ly = cy - r * 1.07;
      ctx.beginPath();
      ctx.arc(lx, ly, r * 0.032, 0, Math.PI * 2);
      let col = 'rgba(255,255,255,0.12)';
      if (lit || flash) {
        col = i < 4 ? '#22c55e' : i < 7 ? '#f59e0b' : '#ef4444';
        ctx.shadowColor = col;
        ctx.shadowBlur = 12 * dpr;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.fillStyle = col;
      ctx.fill();
    }
    ctx.shadowBlur = 0;

    // Outer track arc
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAng, endAng);
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = r * 0.11;
    ctx.stroke();

    // Redline zone arc
    const redStart = startAng + span * redStartFrac;
    ctx.beginPath();
    ctx.arc(cx, cy, r, redStart, endAng);
    ctx.strokeStyle = 'rgba(239,68,68,0.38)';
    ctx.lineWidth = r * 0.11;
    ctx.stroke();

    // Precision minor tick marks along inner rim
    const stepK = maxK > 12 ? 2 : 1;
    const subTicks = maxK * 2;
    for (let i = 0; i <= subTicks; i++) {
      const f = i / subTicks;
      const a = startAng + span * f;
      const isMajor = (i % (stepK * 2)) === 0;
      const r1 = r * (isMajor ? 0.88 : 0.905);
      const r2 = r * 0.935;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.strokeStyle = f >= redStartFrac ? 'rgba(248,113,113,0.72)' : (isMajor ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.16)');
      ctx.lineWidth = isMajor ? Math.max(2, r * 0.012) : Math.max(1, r * 0.007);
      ctx.stroke();
    }

    // Active RPM progress arc
    if (s.running && rpmNorm > 0.01) {
      const arcGrad = ctx.createLinearGradient(cx - r, cy + r * 0.5, cx + r, cy - r * 0.5);
      arcGrad.addColorStop(0, '#38bdf8');
      arcGrad.addColorStop(0.55, p.accent || '#ff5e2b');
      arcGrad.addColorStop(1, '#ef4444');
      ctx.beginPath();
      ctx.arc(cx, cy, r, startAng, curAng);
      ctx.strokeStyle = arcGrad;
      ctx.shadowColor = rpmNorm >= redStartFrac ? '#ef4444' : (p.accent || '#ff5e2b');
      ctx.shadowBlur = 18 * dpr;
      ctx.lineWidth = r * 0.11;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // RPM numeric ticks (0 .. maxK, strictly equidistant!)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let k = 0; k <= maxK; k += stepK) {
      const frac = k / maxK;
      const a = startAng + span * frac;
      const tx = cx + Math.cos(a) * (r * 0.74);
      const ty = cy + Math.sin(a) * (r * 0.74);
      const isRed = frac >= redStartFrac;
      ctx.fillStyle = isRed ? '#f87171' : 'rgba(255,255,255,0.72)';
      ctx.font = `700 ${Math.round(r * 0.108)}px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.fillText(String(k), tx, ty);
    }

    // Needle tip glow
    if (s.running) {
      const nx1 = cx + Math.cos(curAng) * (r * 0.52);
      const ny1 = cy + Math.sin(curAng) * (r * 0.52);
      const nx2 = cx + Math.cos(curAng) * (r * 0.99);
      const ny2 = cy + Math.sin(curAng) * (r * 0.99);
      ctx.beginPath();
      ctx.moveTo(nx1, ny1);
      ctx.lineTo(nx2, ny2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(3, r * 0.025);
      ctx.stroke();
    }

    // Center Gear Badge
    const gearText = !s.running ? 'OFF' : (p.forced === 'ev' ? 'D' : (s.gear === 0 ? 'N' : String(s.gear)));
    ctx.fillStyle = s.running ? '#ffffff' : 'rgba(255,255,255,0.35)';
    ctx.font = `800 ${Math.round(r * 0.44)}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText(gearText, cx, cy - r * 0.05);

    // Digital RPM + Speed underneath
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = `600 ${Math.round(r * 0.12)}px ui-monospace, SFMono-Regular, monospace`;
    ctx.fillText(`${s.running ? s.rpm : 0} RPM`, cx, cy + r * 0.25);

    ctx.fillStyle = '#38bdf8';
    ctx.font = `700 ${Math.round(r * 0.14)}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText(`${s.speedKmh} км/год`, cx, cy + r * 0.46);

    // Bottom boost / throttle / G-force pills
    const boostStr = p.forced === 'turbo' || p.forced === 'supercharger'
      ? `BOOST ${s.boostBar >= 0 ? '+' : ''}${s.boostBar.toFixed(2)} BAR`
      : `GAS ${Math.round(s.throttle * 100)}%`;
    const gStr = `${s.gForce >= 0 ? '+' : ''}${s.gForce.toFixed(2)} G`;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = `600 ${Math.round(r * 0.088)}px ui-monospace, SFMono-Regular, monospace`;
    ctx.fillText(`${boostStr}  ·  ${gStr}`, cx, cy + r * 0.67);

    // Update live sensor pill
    if (sensorBadge) {
      if (s.imuActive) {
        sensorBadge.textContent = `G-Сенсор телефона (0 мс) · ${s.gForce.toFixed(2)}G`;
        sensorBadge.classList.add('live');
      } else if (s.sensorSource === 'manual') {
        sensorBadge.textContent = 'Ручний газ (Тест)';
        sensorBadge.classList.remove('live');
      } else {
        sensorBadge.textContent = 'GPS Телеметрія + Педаль';
        sensorBadge.classList.remove('live');
      }
    }

    rafId = requestAnimationFrame(drawTachometer);
  }

  function openStudio() {
    open = true;
    overlay.hidden = false;
    syncControls();
    hooks.onStudioOpen?.();
    if (!rafId) rafId = requestAnimationFrame(drawTachometer);
  }

  function closeStudio() {
    open = false;
    overlay.hidden = true;
    engineSynth.setManualPedal(0);
    engineSynth.setLaunchControl(false);
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  }

  // Bind Studio buttons
  closeBtn.onclick = closeStudio;
  startBtn.onclick = () => {
    engineSynth.toggleStartStop();
    syncControls();
    hooks.onEngineChanged?.();
  };

  // Interactive Gas Pedal (press & hold OR drag upward for 0..100% proportional throttle!)
  let gasDragging = false;
  const setGasFromPointer = (e) => {
    const r = gasBtn.getBoundingClientRect();
    const pct = Math.max(0.25, Math.min(1, 1 - (e.clientY - r.top) / Math.max(1, r.height) * 0.65));
    engineSynth.setManualPedal(pct);
    gasBtn.style.setProperty('--gas-pct', `${Math.round(pct * 100)}%`);
  };
  gasBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    gasDragging = true;
    gasBtn.classList.add('pressed');
    gasBtn.setPointerCapture(e.pointerId);
    setGasFromPointer(e);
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

  // Launch Control hold button
  launchBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    launchBtn.classList.add('pressed');
    launchBtn.setPointerCapture(e.pointerId);
    engineSynth.setLaunchControl(true);
  });
  const endLaunch = () => {
    launchBtn.classList.remove('pressed');
    engineSynth.setLaunchControl(false);
  };
  launchBtn.addEventListener('pointerup', endLaunch);
  launchBtn.addEventListener('pointercancel', endLaunch);

  shiftDownBtn.onclick = () => engineSynth.shiftDown();
  shiftUpBtn.onclick = () => engineSynth.shiftUp();

  volSlider.oninput = (e) => {
    const v = Number(e.target.value);
    volVal.textContent = `${v}%`;
    engineSynth.setVolume(v);
    hooks.onEngineChanged?.();
  };
  bassToggle.onchange = (e) => engineSynth.setBassBoost(e.target.checked);

  overlay.querySelectorAll('[data-es-trans]').forEach((b) => {
    b.onclick = () => { engineSynth.setTransmission(b.dataset.esTrans); syncControls(); };
  });
  overlay.querySelectorAll('[data-es-valve]').forEach((b) => {
    b.onclick = () => { engineSynth.setValve(b.dataset.esValve); syncControls(); };
  });
  overlay.querySelectorAll('[data-es-pops]').forEach((b) => {
    b.onclick = () => { engineSynth.setPopsMode(b.dataset.esPops); syncControls(); };
  });
  overlay.querySelectorAll('[data-es-sensor]').forEach((b) => {
    b.onclick = () => {
      engineSynth.setSensorSource(b.dataset.esSensor);
      syncControls();
      hooks.onSensorSourceChanged?.(b.dataset.esSensor);
    };
  });
  calBtn.onclick = () => hooks.onCalibrateImu?.();

  // Laptop / Keyboard controls when Studio is open (Space/W = Gas, Q/ArrowDown = Shift-, E/ArrowUp = Shift+, L = Launch)
  window.addEventListener('keydown', (e) => {
    if (!open || document.activeElement?.tagName === 'INPUT') return;
    if (e.code === 'Space' || e.code === 'KeyW') {
      e.preventDefault();
      gasBtn.classList.add('pressed');
      engineSynth.setManualPedal(1.0);
    } else if (e.code === 'KeyL') {
      e.preventDefault();
      launchBtn.classList.add('pressed');
      engineSynth.setLaunchControl(true);
    } else if (e.code === 'KeyE' || e.code === 'ArrowUp') {
      e.preventDefault();
      engineSynth.shiftUp();
    } else if (e.code === 'KeyQ' || e.code === 'ArrowDown') {
      e.preventDefault();
      engineSynth.shiftDown();
    } else if (e.code === 'Escape') {
      closeStudio();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (!open) return;
    if (e.code === 'Space' || e.code === 'KeyW') {
      gasBtn.classList.remove('pressed');
      engineSynth.setManualPedal(0);
    } else if (e.code === 'KeyL') {
      launchBtn.classList.remove('pressed');
      engineSynth.setLaunchControl(false);
    }
  });

  // Wire telemetry callback
  engineSynth.onTelemetry = (state) => {
    lastState = state;
  };

  syncControls();
  return { open: openStudio, close: closeStudio, sync: syncControls, isOpen: () => open };
}
