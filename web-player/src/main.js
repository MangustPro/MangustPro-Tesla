/**
 * MangustPro Web Player — Real-Apps Tesla-Native Launcher & Stream Controller
 * ZERO fake placeholder apps: shows clean Connection screen until connected,
 * then populates the Home Screen & Library with the user's REAL installed Android apps & icons.
 */

import QRCode from 'qrcode';
import {
  resizePacket, touchDownPacket, touchUpPacket, touchMovePacket,
  androidKeyPacket, mapDomKeyToAndroid, textCommitPacket, locationPacket, controlJsonPacket,
} from './player/protocol.js';
import { DirectRtcLink } from './player/direct-rtc.js';
import { MangustAudio } from './player/audio.js';
import { MangustTransport } from './player/transport.js';
import { EngineSoundSynth } from './tools/engine-synth.js';
import { mountEngineStudio } from './tools/engine-studio-ui.js';
import { ALL_WIDGETS, WidgetsController } from './widgets/widgets.js';
import { mountLaptopTester } from './tools/laptop-tester.js';

const $ = (id) => document.getElementById(id);

const STORAGE_KEY = 'mangustpro_player_state_v3';
const defaultState = {
  widgets: [
    { id: 'clock', size: 'compact' },
    { id: 'phone', size: 'compact' },
    { id: 'tesla', size: 'tall' },
  ],
  home: [],        // Populated exclusively from REAL apps installed on the connected Android phone!
  favorites: [],
  pairs: [],
  localUrl: '',
  cloudUrl: 'http://127.0.0.1:8787',
  pairSecret: '',
  pairedDevice: '',
  wallTheme: 'aurora',
  wallpaper: '',
  teslaPin: '0000',
};

// Priority ordering when auto-filling the home screen from the phone's real installed apps
const PRIORITY_PACKAGES = [
  'com.waze',
  'com.google.android.apps.maps',
  'com.google.android.apps.youtube.music',
  'com.spotify.music',
  'com.google.android.youtube',
  'com.android.chrome',
  'org.telegram.messenger',
  'com.whatsapp',
  'com.viber.voip',
  'com.google.android.apps.messaging',
  'com.google.android.dialer',
  'com.google.android.calendar',
  'com.google.android.apps.photos',
  'com.google.android.apps.bard',
  'com.android.vending',
  'com.android.settings',
];

function loadSaved() {
  try {
    return { ...defaultState, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
  } catch {
    return { ...defaultState };
  }
}

const saved = loadSaved();
function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch {}
}

const runtime = {
  connected: false,
  inStreamView: false,
  editHome: false,
  currentPage: 0,
  statusText: 'Очікування підключення…',
  fps: 0,
  videoWidth: 1280,
  videoHeight: 720,
  phoneBattery: null,
  phoneCharging: false,
  phoneAppVersion: '',
  shellReady: false,
  pendingLaunchAfterVideo: false,
  apps: [],        // Strictly REAL apps received from the connected Android phone
  tasks: [],
  notifications: [],
  media: { title: '', artist: '', art: '', playing: false },
  trip: { slot: 'A', distanceKm: 0, movingSec: 0, avgSpeed: 0, currentSpeed: 0, source: 'Браузер' },
  trips: { A: { distanceKm: 0, movingSec: 0 }, B: { distanceKm: 0, movingSec: 0 } },
  vehicle: {
    gear: 'P',
    locked: true,
    batteryLevel: null,
    rangeKm: null,
    capacityKwh: null,
    voltage: null,
    tempC: null,
    powerKw: null,
    history: [],
  },
  activeSplit: null,
  audioStreaming: false,
  gpsWeatherUpdated: false,
  engine: { running: false, name: 'V8 Biturbo', rpm: 0, gear: 1 },
};

const audio = new MangustAudio();
const engineSynth = new EngineSoundSynth();
let engineStudio = null;
const widgets = new WidgetsController();

let videoWorker = null;
function initVideoWorker() {
  const canvas = $('streamCanvas');
  if (typeof canvas.transferControlToOffscreen === 'function') {
    videoWorker = new Worker(new URL('./player/video-worker.js', import.meta.url), { type: 'module' });
    const offscreen = canvas.transferControlToOffscreen();
    videoWorker.postMessage({ type: 'init', canvas: offscreen }, [offscreen]);
    videoWorker.onmessage = (e) => {
      if (e.data.type === 'stats') {
        runtime.fps = e.data.fps;
        runtime.videoWidth = e.data.width;
        runtime.videoHeight = e.data.height;
      } else if (e.data.type === 'recover') {
        sendControl({ cmd: 'request_keyframe' });
      }
    };
  }
}

const transport = new MangustTransport({
  onStatus(state, text) {
    runtime.statusText = text;
    $('localStatus').textContent = text;
    $('statusWifiLabel').textContent = state === 'online' ? (text.includes('P2P') ? 'P2P' : 'Wi-Fi') : 'Очікування';
    const quickSt = document.getElementById('quickAutoStatus');
    if (quickSt) quickSt.textContent = text;
    if (saved.pairSecret && $('drawerPairStatus')) $('drawerPairStatus').textContent = text;
  },
  onOpen() {
    runtime.connected = true;
    document.body.classList.remove('state-disconnected');
    pairSession.link?.stopPairing();
    closeAppDrawer();
    sendResize();
    sendControl({ cmd: 'hello', client: 'MangustPro-WebPlayer', version: '1.3.4' });
    showToast('Підключено до вашого Android!');
    renderAll();
  },
  onClose() {
    runtime.connected = false;
    runtime.shellReady = false;
    runtime.pendingLaunchAfterVideo = false;
    document.body.classList.add('state-disconnected');
    setStreamView(false);
    renderAll();
  },
  onPacket(pkt) {
    if (pkt.type === 'video-config') {
      runtime.shellReady = true;
      runtime.videoWidth = pkt.width;
      runtime.videoHeight = pkt.height;
      videoWorker?.postMessage({ type: 'config', codec: pkt.codec, width: pkt.width, height: pkt.height, data: pkt.data });
      if (runtime.pendingLaunchAfterVideo) {
        runtime.pendingLaunchAfterVideo = false;
        setStreamView(true);
      }
    } else if (pkt.type === 'video-key' || pkt.type === 'video-delta') {
      runtime.shellReady = true;
      videoWorker?.postMessage({ type: 'frame', isKey: pkt.type === 'video-key', timestampUs: pkt.timestampUs, data: pkt.data });
      if (runtime.pendingLaunchAfterVideo) {
        runtime.pendingLaunchAfterVideo = false;
        setStreamView(true);
      }
    } else if (pkt.type === 'audio-pcm') {
      audio.pushPcm16(pkt.data);
    } else if (pkt.type === 'audio-opus') {
      audio.pushOpus(pkt.data, pkt.timestampUs);
    } else if (pkt.type === 'json') {
      handleServerJson(pkt.payload);
    }
  },
});

function sendControl(obj) { return transport.sendBinary(controlJsonPacket(obj)); }

function sendResize() {
  const screen = $('screen');
  const w = Math.round(screen.clientWidth * Math.min(window.devicePixelRatio || 1, 1.5));
  const h = Math.round(screen.clientHeight * Math.min(window.devicePixelRatio || 1, 1.5));
  transport.sendBinary(resizePacket(w, h));
}

function pairPackages(p) {
  if (!p) return [];
  if (Array.isArray(p.apps) && p.apps.length >= 2) return p.apps;
  return [p.first, p.second].filter(Boolean);
}

function populateRealHomeFromPhoneApps(items) {
  const installedIds = new Set(items.map((a) => a.id));
  saved.pairs = saved.pairs.filter((p) => {
    const pkgs = pairPackages(p);
    return pkgs.length >= 2 && pkgs.every((id) => installedIds.has(id));
  });
  const validPairIds = new Set(saved.pairs.map((p) => p.id));
  saved.home = saved.home.filter((id) => installedIds.has(id) || validPairIds.has(id));
  saved.favorites = saved.favorites.filter((id) => installedIds.has(id) || validPairIds.has(id));

  if (saved.home.length === 0) {
    const picked = [];
    for (const pkg of PRIORITY_PACKAGES) {
      if (installedIds.has(pkg) && picked.length < 12) picked.push(pkg);
    }
    for (const app of items) {
      if (!picked.includes(app.id) && picked.length < 12) picked.push(app.id);
    }
    saved.home = picked;
    if (saved.favorites.length === 0) saved.favorites = picked.slice(0, 4);
    persist();
  }
}

function handleServerJson(msg) {
  if (!msg || !msg.type) return;
  switch (msg.type) {
    case 'apps':
      if (Array.isArray(msg.items)) {
        runtime.apps = [...msg.items].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'uk'));
        populateRealHomeFromPhoneApps(runtime.apps);
        renderHome();
        renderApps($('appSearch')?.value || '');
      }
      break;
    case 'shell_ready':
      if (msg.appVersion) runtime.phoneAppVersion = msg.appVersion;
      runtime.shellReady = Boolean(msg.ok !== false && msg.displayId > 0);
      if (runtime.shellReady) {
        const dlg = $('modalDialog');
        if (dlg?.open && (dlg.querySelector('#adbQrCanvas') || dlg.querySelector('#shellRetryBtn'))) {
          dlg.close();
          showToast('Віртуальний дисплей готовий!');
        }
        sendResize();
        if (runtime.pendingLaunchAfterVideo) {
          runtime.pendingLaunchAfterVideo = false;
          setStreamView(true);
          sendControl({ cmd: 'request_keyframe' });
        }
      } else if (msg.error) {
        const st = document.getElementById('adbQrStatus');
        if (st) {
          st.textContent = msg.error;
          st.style.color = '#fca5a5';
        }
        showToast(msg.error);
      }
      renderHome();
      break;
    case 'diag':
      if (msg.appVersion) runtime.phoneAppVersion = msg.appVersion;
      runtime.lastDiag = msg;
      break;
    case 'adb_pair_result': {
      const st = document.getElementById('adbQrStatus');
      if (st) {
        st.textContent = msg.message || (msg.ok ? 'Спарено! Запуск дисплея…' : 'Помилка спарення');
        st.style.color = msg.ok ? '#86efac' : '#fca5a5';
      }
      if (msg.message) showToast(msg.message);
      break;
    }
    case 'tasks':
      runtime.tasks = msg.items || [];
      renderTasks();
      break;
    case 'display_empty':
      runtime.pendingLaunchAfterVideo = false;
      if (runtime.inStreamView) {
        setStreamView(false);
        renderHome();
      }
      break;
    case 'phone_status':
      runtime.phoneBattery = msg.battery;
      runtime.phoneCharging = Boolean(msg.charging);
      $('statusBatLabel').textContent = `${msg.battery}%`;
      if (msg.battery <= 15 && !msg.charging) {
        $('lowBatteryTitle').textContent = `Низький заряд телефона (${msg.battery}%)`;
        $('lowPhoneBattery').hidden = false;
      } else {
        $('lowPhoneBattery').hidden = true;
      }
      renderWidgets();
      break;
    case 'media':
      runtime.media = { ...runtime.media, ...msg };
      updateFloatingMusic();
      audio.updateMediaSession(runtime.media, (act) => {
        const keyMap = { play: 126, pause: 127, previoustrack: 88, nexttrack: 87 };
        if (keyMap[act]) transport.sendBinary(androidKeyPacket(2, keyMap[act]));
      });
      renderWidgets();
      break;
    case 'notification':
      runtime.notifications.unshift({
        app: msg.app || 'Android',
        title: msg.title || '',
        text: msg.text || '',
        time: new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }),
      });
      if (runtime.notifications.length > 40) runtime.notifications.pop();
      renderNotifications();
      if (!msg.muted) showToast(`${msg.app}: ${msg.title}`);
      break;
    case 'wallpaper':
      if (msg.dataUrl) {
        saved.wallpaper = msg.dataUrl;
        applyWallpaper();
        persist();
      }
      break;
    case 'vehicle':
      runtime.vehicle = { ...runtime.vehicle, ...msg.data };
      renderVehiclePanel();
      renderWidgets();
      break;
    case 'shell_required':
      runtime.shellReady = false;
      runtime.pendingLaunchAfterVideo = false;
      setStreamView(false);
      showShellRequiredModal(msg.message, Boolean(msg.alreadyPaired));
      break;
    case 'vehicle_result':
      $('vehicleCmdStatus').textContent = msg.message || (msg.ok ? 'Команду виконано' : 'Помилка');
      showToast($('vehicleCmdStatus').textContent);
      break;
    case 'split_state':
      runtime.activeSplit = msg.active
        ? {
            layout: Number(msg.layout || 2),
            ratioX: Number(msg.ratioX ?? msg.ratio ?? 0.55),
            ratioY: Number(msg.ratioY ?? 0.50),
          }
        : null;
      updateSplitDivider();
      break;
    case 'voice_status':
      $('voiceStatus').textContent = msg.text || '';
      break;
    case 'imu':
      engineSynth.pushPhoneImu(msg.g, msg.lat);
      break;
    case 'audio_status': {
      runtime.audioStreaming = Boolean(msg.active);
      const lbl = $('edgeAudioLabel');
      const btn = $('btnEdgeAudio');
      if (lbl) lbl.textContent = runtime.audioStreaming ? 'Звук: Увімк' : 'Звук: Вимк';
      if (btn) btn.classList.toggle('edge-active', runtime.audioStreaming);
      if (msg.message) showToast(msg.message);
      else if (runtime.audioStreaming) showToast(`Звук Android увімкнено (${msg.codec || 'Audio'})`);
      break;
    }
  }
}

let toastTimer;
function showToast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

function setStreamView(active) {
  runtime.inStreamView = active;
  document.body.classList.toggle('mode-stream', active);
  if (!active) closeDrivePanels();
  updateSplitDivider();
}

function applyWallpaper() {
  const layer = $('wallpaperLayer');
  layer.className = `wallpaper-layer theme-${saved.wallTheme || 'aurora'}`;
  if (saved.wallpaper) {
    layer.classList.add('has-photo');
    layer.style.backgroundImage = `url(${saved.wallpaper})`;
  } else {
    layer.style.backgroundImage = '';
  }
  document.querySelectorAll('.wall-swatch').forEach((s) =>
    s.classList.toggle('active', s.dataset.wall === (saved.wallTheme || 'aurora') && !saved.wallpaper)
  );
}

// --- Multi-touch on Canvas ---
const activePointers = new Map();
function setupCanvasInput() {
  const canvas = $('streamCanvas');
  const toRemote = (e) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(rect.width, 1)) * runtime.videoWidth,
      y: ((e.clientY - rect.top) / Math.max(rect.height, 1)) * runtime.videoHeight,
    };
  };
  const allocSlot = () => {
    const used = new Set([...activePointers.values()].map((p) => p.slot));
    for (let s = 0; s < 4; s++) if (!used.has(s)) return s;
    return -1;
  };
  canvas.addEventListener('pointerdown', (e) => {
    audio.ensureContext();
    const slot = allocSlot();
    if (slot < 0) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = toRemote(e);
    activePointers.set(e.pointerId, { slot, x, y });
    transport.sendBinary(touchDownPacket(slot, x, y));
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = activePointers.get(e.pointerId);
    if (!p) return;
    const { x, y } = toRemote(e);
    p.x = x; p.y = y;
    transport.sendBinary(touchMovePacket([...activePointers.values()], 1 << p.slot));
  });
  const endPointer = (e) => {
    const p = activePointers.get(e.pointerId);
    if (!p) return;
    const { x, y } = toRemote(e);
    activePointers.delete(e.pointerId);
    transport.sendBinary(touchUpPacket(p.slot, x, y));
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  window.addEventListener('keydown', (e) => {
    if (!runtime.inStreamView || document.activeElement?.tagName === 'INPUT') return;
    const kc = mapDomKeyToAndroid(e.code);
    if (kc) { e.preventDefault(); transport.sendBinary(androidKeyPacket(0, kc)); }
  });
  window.addEventListener('keyup', (e) => {
    if (!runtime.inStreamView || document.activeElement?.tagName === 'INPUT') return;
    const kc = mapDomKeyToAndroid(e.code);
    if (kc) { e.preventDefault(); transport.sendBinary(androidKeyPacket(1, kc)); }
  });
}

function updateSplitDivider() {
  const divV = $('splitDivider');
  const divH = $('splitDividerH');
  if (runtime.inStreamView && runtime.activeSplit && (runtime.activeSplit.layout || 2) >= 2) {
    const layout = runtime.activeSplit.layout || 2;
    const rx = runtime.activeSplit.ratioX ?? runtime.activeSplit.ratio ?? 0.55;
    const ry = runtime.activeSplit.ratioY ?? 0.50;
    const pctX = Math.round(rx * 100);
    const pctY = Math.round(ry * 100);
    divV.hidden = false;
    divV.style.left = `${pctX}%`;
    if (divH) {
      if (layout >= 3) {
        divH.hidden = false;
        divH.style.top = `${pctY}%`;
        divH.style.left = layout === 3 ? `${pctX}%` : '0%';
        divH.classList.toggle('quad-mode', layout === 4);
      } else {
        divH.hidden = true;
      }
    }
  } else {
    divV.hidden = true;
    if (divH) divH.hidden = true;
  }
}

function setupSplitDivider() {
  const divV = $('splitDivider');
  const divH = $('splitDividerH');
  const badgeV = $('splitRatioBadge');
  const badgeH = $('splitRatioBadgeH');
  let dragV = false;
  let dragH = false;

  const ensureSplit = () => {
    if (!runtime.activeSplit) runtime.activeSplit = { layout: 2, ratioX: 0.55, ratioY: 0.50 };
    return runtime.activeSplit;
  };
  const emitResize = () => {
    const s = ensureSplit();
    sendControl({ cmd: 'multi_resize', ratioX: s.ratioX ?? 0.5, ratioY: s.ratioY ?? 0.5 });
  };

  divV.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    dragV = true;
    divV.classList.add('dragging');
    if (badgeV) badgeV.hidden = false;
    divV.setPointerCapture(e.pointerId);
  });
  divV.addEventListener('pointermove', (e) => {
    if (!dragV) return;
    const rect = $('screen').getBoundingClientRect();
    const rx = Math.max(0.25, Math.min(0.75, (e.clientX - rect.left) / rect.width));
    const s = ensureSplit();
    s.ratioX = rx;
    const pct = Math.round(rx * 100);
    divV.style.left = `${pct}%`;
    if (divH && s.layout === 3) divH.style.left = `${pct}%`;
    if (badgeV) badgeV.textContent = `${pct}%`;
  });
  const endDragV = () => {
    if (!dragV) return;
    dragV = false;
    divV.classList.remove('dragging');
    if (badgeV) badgeV.hidden = true;
    emitResize();
  };
  divV.addEventListener('pointerup', endDragV);
  divV.addEventListener('pointercancel', endDragV);
  divV.addEventListener('dblclick', (e) => {
    if (e.target.closest('button')) return;
    const s = ensureSplit();
    s.ratioX = 0.5;
    updateSplitDivider();
    emitResize();
  });

  if (divH) {
    divH.addEventListener('pointerdown', (e) => {
      dragH = true;
      divH.classList.add('dragging');
      if (badgeH) badgeH.hidden = false;
      divH.setPointerCapture(e.pointerId);
    });
    divH.addEventListener('pointermove', (e) => {
      if (!dragH) return;
      const rect = $('screen').getBoundingClientRect();
      const ry = Math.max(0.25, Math.min(0.75, (e.clientY - rect.top) / rect.height));
      const s = ensureSplit();
      s.ratioY = ry;
      const pct = Math.round(ry * 100);
      divH.style.top = `${pct}%`;
      if (badgeH) badgeH.textContent = `${pct}%`;
    });
    const endDragH = () => {
      if (!dragH) return;
      dragH = false;
      divH.classList.remove('dragging');
      if (badgeH) badgeH.hidden = true;
      emitResize();
    };
    divH.addEventListener('pointerup', endDragH);
    divH.addEventListener('pointercancel', endDragH);
    divH.addEventListener('dblclick', () => {
      const s = ensureSplit();
      s.ratioY = 0.5;
      updateSplitDivider();
      emitResize();
    });
  }

  const swapBtn = $('btnSplitSwap');
  if (swapBtn) swapBtn.onclick = (e) => {
    e.stopPropagation();
    sendControl({ cmd: 'swap_split' });
    showToast('Вікна поміняно місцями');
  };
  const resetBtn = $('btnSplitReset');
  if (resetBtn) resetBtn.onclick = (e) => {
    e.stopPropagation();
    const s = ensureSplit();
    s.ratioX = 0.5;
    s.ratioY = 0.5;
    updateSplitDivider();
    emitResize();
  };
  const expandBtn = $('btnSplitExpand');
  if (expandBtn) expandBtn.onclick = (e) => {
    e.stopPropagation();
    runtime.activeSplit = null;
    updateSplitDivider();
    sendControl({ cmd: 'expand_main' });
    showToast('Розгорнуто на весь екран');
  };
}

// --- Icons & Launcher (STRICTLY REAL PHONE APPS ONLY!) ---
function findApp(id) { return runtime.apps.find((a) => a.id === id); }
function findPair(id) { return saved.pairs.find((p) => p.id === id); }

function glyphHtml(app) {
  if (app?.icon) return `<div class="app-glyph"><img src="data:image/webp;base64,${app.icon}" alt="" /></div>`;
  const letter = (app?.name || '?').slice(0, 2).toUpperCase();
  return `<div class="app-glyph"><svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#2c364d"/><text x="32" y="40" text-anchor="middle" fill="#fff" font-size="22" font-weight="700" font-family="-apple-system,sans-serif">${letter}</text></svg></div>`;
}

function launchShortcut(id) {
  closeAppDrawer();
  if (!runtime.connected) {
    openAppDrawer('connect');
    return;
  }
  const pair = findPair(id);
  if (pair) {
    const pkgs = pairPackages(pair);
    const rx = pair.ratioX ?? pair.ratio ?? 0.55;
    const ry = pair.ratioY ?? 0.50;
    runtime.activeSplit = { layout: pkgs.length, ratioX: rx, ratioY: ry };
    runtime.pendingLaunchAfterVideo = !runtime.shellReady;
    sendControl({ cmd: 'launch_multi', packages: pkgs, ratioX: rx, ratioY: ry });
    setStreamView(true);
    return;
  }
  runtime.activeSplit = null;
  runtime.pendingLaunchAfterVideo = !runtime.shellReady;
  sendControl({ cmd: 'launch_app', package: id });
  setStreamView(true);
  setTimeout(() => {
    if (runtime.inStreamView && runtime.connected && runtime.fps === 0) sendControl({ cmd: 'request_keyframe' });
  }, 750);
  setTimeout(() => {
    if (runtime.inStreamView && runtime.connected && runtime.fps === 0) sendControl({ cmd: 'request_keyframe' });
  }, 1800);
}

function randomAlphaNum(len = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const rnd = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(rnd, (x) => chars[x % chars.length]).join('');
}

function startAdbQrSetup(dlg) {
  const service = `mangustpro-adb-${randomAlphaNum(6).toLowerCase()}`;
  const password = randomAlphaNum(12);
  const qrText = `WIFI:T:ADB;S:${service};P:${password};;`;
  sendControl({ cmd: 'expect_adb_qr', service, password });
  renderQrToCanvas(dlg.querySelector('#adbQrCanvas'), qrText, 172);
  const st = dlg.querySelector('#adbQrStatus');
  if (st) {
    st.style.color = '#93c5fd';
    st.textContent = 'Очікую сканування з «Підключити пристрій за QR-кодом»…';
  }
}

function showShellRequiredModal(message, alreadyPaired = false) {
  showToast(alreadyPaired ? 'Увімкніть Wi-Fi на 3 с для ADB' : 'Потрібне 1-разове спарення ADB');
  const dlg = $('modalDialog');
  if (!dlg) return;
  const cleanMsg = (message && !/натисніть «Спарити»/i.test(message))
    ? message
    : 'Щоб запускати застосунки на окремому екрані (не дублюючи телефон), зробіть 1-разове спарення за QR-кодом:';

  if (alreadyPaired) {
    dlg.innerHTML = `
      <h3 style="margin:0 0 8px">Віртуальний дисплей очікує ADB</h3>
      <p class="muted" style="margin-bottom:12px;font-size:13px;line-height:1.5">${cleanMsg}</p>
      <p id="adbQrStatus" class="status-note" style="margin-bottom:12px;color:#93c5fd">QR сканувати повторно НЕ потрібно — MangustPro вже спарено.</p>
      <div class="row-actions" style="justify-content:space-between;margin-bottom:10px">
        <button type="button" class="glass-btn accent" id="shellRetryBtn">↻ Підключити знову</button>
        <button type="button" class="glass-btn" id="shellReqOk">Закрити</button>
      </div>
      <details style="margin-top:8px">
        <summary class="muted" style="cursor:pointer;font-size:12px">Якщо потрібно спарити інший телефон (QR-код)</summary>
        <div class="qr-pair-row" style="align-items:center;margin-top:10px">
          <div class="qr-frame"><canvas id="adbQrCanvas" width="160" height="160"></canvas></div>
          <div style="flex:1;min-width:180px">
            <p class="muted" style="font-size:12px;line-height:1.5;margin:0 0 8px">Налаштування → Для розробників → Бездротове налагодження → <b>Підключити пристрій за QR-кодом</b>.</p>
            <button type="button" class="glass-btn" id="adbQrRefresh" style="height:32px;font-size:12px">↻ Новий QR</button>
          </div>
        </div>
      </details>`;
    if (!dlg.open) dlg.showModal();
    startAdbQrSetup(dlg);
    dlg.querySelector('#shellRetryBtn').onclick = () => {
      const st = dlg.querySelector('#adbQrStatus');
      if (st) { st.style.color = '#93c5fd'; st.textContent = 'Перепідключення до віртуального дисплея…'; }
      sendControl({ cmd: 'retry_shell' });
    };
    dlg.querySelector('#adbQrRefresh').onclick = () => startAdbQrSetup(dlg);
    dlg.querySelector('#shellReqOk').onclick = () => dlg.close();
    return;
  }

  dlg.innerHTML = `
    <h3 style="margin:0 0 8px">Одноразове налаштування віртуального дисплея</h3>
    <p class="muted" style="margin-bottom:12px;font-size:13px">${cleanMsg}</p>
    <div class="qr-pair-row" style="align-items:center;margin-bottom:10px">
      <div class="qr-frame"><canvas id="adbQrCanvas" width="172" height="172"></canvas></div>
      <ol class="muted" style="margin:0;padding-left:18px;font-size:13px;line-height:1.55;flex:1;min-width:210px">
        <li>На телефоні: <b>Налаштування → Для розробників → Бездротове налагодження</b> (увімкніть).</li>
        <li>Натисніть <b>«Підключити пристрій за QR-кодом»</b> і наведіть камеру на цей QR-код.</li>
        <li>Спарення завершиться автоматично за 1–2 с! <i>(Для OnePlus також увімкніть «Вимкнути моніторинг дозволів» та «Налагодження через USB» — щоб працювало і на 4G / точці доступу!)</i></li>
      </ol>
    </div>
    <p id="adbQrStatus" class="status-note" style="margin-bottom:12px"></p>
    <div class="row-actions" style="justify-content:space-between">
      <button type="button" class="glass-btn" id="adbQrRefresh">↻ Новий QR</button>
      <button type="button" class="glass-btn accent" id="shellReqOk">Закрити</button>
    </div>`;
  if (!dlg.open) dlg.showModal();
  startAdbQrSetup(dlg);
  dlg.querySelector('#adbQrRefresh').onclick = () => startAdbQrSetup(dlg);
  dlg.querySelector('#shellReqOk').onclick = () => dlg.close();
}

function renderWidgets() {
  widgets.render($('widgetsGrid'), saved.widgets, runtime, {
    onVehicleCommand: (cmd) => executeVehicleCommand(cmd),
    onWidgetClick: (id) => {
      if (id === 'trip') openDrivePanel('trip');
      else if (id === 'tesla') openDrivePanel('vehicle');
      else if (id === 'engine') engineStudio?.open();
      else if (id === 'phone') openAppDrawer('connect');
      else if (id === 'music') {
        const musicApp = runtime.apps.find((a) => /music|spotify|youtube/i.test(a.id));
        if (musicApp) launchShortcut(musicApp.id);
        else openAppDrawer('apps');
      }
    },
  });
}

const pairSession = {
  code: '',
  status: 'Готово до підключення',
  link: null,
};

function generateSixDigitCode() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000;
  return String(n);
}

function formatCode(code) {
  return code ? `${code.slice(0, 3)} ${code.slice(3, 6)}` : '------';
}

function buildPairUrl(code) {
  const originBase = (location.protocol === 'https:' && !/^(localhost|127\.0\.0\.1)$/i.test(location.hostname))
    ? `${location.origin}${location.pathname}`
    : 'https://mangustpro.github.io/MangustPro-Tesla/';
  return `${originBase}?pair=${code}`;
}

function renderQrToCanvas(canvas, text, size = 164) {
  if (!canvas || !text) return;
  QRCode.toCanvas(canvas, text, {
    width: size,
    margin: 1,
    color: { dark: '#0b0e17', light: '#ffffff' },
  }).catch(() => {});
}

function ensureZeroConfigPairing(forceNew = false) {
  if (!forceNew && pairSession.code && pairSession.link) return;
  pairSession.code = generateSixDigitCode();
  pairSession.link?.stopPairing();
  pairSession.link = new DirectRtcLink({});
  pairSession.link.waitForPairing(pairSession.code, {
    onStatus(text) {
      pairSession.status = text;
      const el1 = document.getElementById('quickPairStatus');
      if (el1) el1.textContent = text;
      const el2 = $('drawerPairStatus');
      if (el2 && !saved.pairSecret) el2.textContent = text;
    },
    onPaired(pairSecret, deviceName) {
      saved.pairSecret = pairSecret;
      saved.pairedDevice = deviceName || 'Android';
      const rememberEl = document.getElementById('quickRememberChk');
      if (!rememberEl || rememberEl.checked) persist();
      pairSession.code = '';
      showToast(`Підключено: ${saved.pairedDevice}!`);
      transport.connectDirectP2P(pairSecret);
      closeAppDrawer();
      renderAll();
    },
  });
}

function resetZeroConfigPairing() {
  transport.disconnect();
  saved.pairSecret = '';
  saved.pairedDevice = '';
  persist();
  ensureZeroConfigPairing(true);
  renderAll();
}

function mountMobilePairScreen(code) {
  const clean = code.replace(/\D/g, '').slice(0, 6);
  const deepLink = `mangustpro://pair?code=${clean}`;
  const wrap = document.createElement('div');
  wrap.className = 'mobile-pair-backdrop';
  wrap.innerHTML = `
    <div class="connect-hero-card" style="max-width:400px;text-align:center;align-items:center">
      <strong style="font-size:20px">Підключення MangustPro</strong>
      <p class="muted">Натисніть кнопку нижче на телефоні, щоб підтвердити вхід для цього екрана:</p>
      <div class="pair-code-lg">${formatCode(clean)}</div>
      <a href="${deepLink}" class="glass-btn accent" style="display:flex;align-items:center;justify-content:center;width:100%;text-decoration:none">
        Відкрити в MangustPro та підключити
      </a>
      <p class="muted" style="font-size:12px">Якщо кнопка не відкрила додаток автоматично — відкрийте <b>MangustPro</b> вручну та введіть ці 6 цифр у полі «Підключити браузер».</p>
    </div>`;
  document.body.appendChild(wrap);
}

function renderConnectTab() {
  const codeEl = $('drawerPairCode');
  const statusEl = $('drawerPairStatus');
  const unpairBtn = $('btnDrawerUnpair');
  const qrCanvas = $('drawerQrCanvas');
  if (!codeEl || !statusEl || !unpairBtn) return;

  if (saved.pairSecret) {
    codeEl.textContent = saved.pairedDevice || 'Підключено';
    codeEl.style.fontSize = '18px';
    codeEl.style.letterSpacing = 'normal';
    unpairBtn.hidden = false;
    statusEl.textContent = runtime.statusText || 'Браузер запам’ятовано — підключення автоматичне';
    if (qrCanvas) renderQrToCanvas(qrCanvas, 'https://mangustpro.github.io/MangustPro-Tesla/', 132);
  } else {
    ensureZeroConfigPairing(false);
    codeEl.textContent = formatCode(pairSession.code);
    codeEl.style.fontSize = '28px';
    codeEl.style.letterSpacing = '0.18em';
    unpairBtn.hidden = true;
    statusEl.textContent = pairSession.status;
    renderQrToCanvas(qrCanvas, buildPairUrl(pairSession.code), 144);
  }
}

function renderHome() {
  const grid = $('homeGrid');

  // If NOT connected yet, NEVER show fake placeholder apps — show a clean frosted Catsla-style Connect card!
  if (!runtime.connected) {
    $('pageDots').innerHTML = '';
    grid.style.display = 'flex';
    const prefillHost = extractHost(saved.localUrl) || '';
    const isHttpsSite = location.protocol === 'https:';

    if (saved.pairSecret) {
      grid.innerHTML = `
        <div class="connect-hero-card">
          <div style="display:flex;align-items:center;gap:12px">
            <span class="pulse-dot"></span>
            <h3 style="margin:0;font-size:20px">Підключення до вашого Android…</h3>
          </div>
          <p class="muted">${saved.pairedDevice ? `Збережений пристрій: <b>${saved.pairedDevice}</b>. ` : ''}Переконайтеся, що в додатку <b>MangustPro</b> на телефоні натиснуто <b>«▶ Почати трансляцію»</b>.</p>
          <p id="quickAutoStatus" class="status-note">${runtime.statusText}</p>
          <div class="row-actions">
            <button type="button" id="quickReconnectBtn" class="glass-btn accent">Повторити зараз</button>
            <button type="button" id="quickUnpairBtn" class="glass-btn">Підключити інший телефон</button>
          </div>
          <details class="advanced-collapse">
            <summary>Розширене: USB / Локальний IP (:8080)</summary>
            <div style="display:flex;flex-direction:column;gap:10px;margin-top:12px">
              <label class="field">
                <span>IP телефона (наприклад 192.168.1.104 або 127.0.0.1)</span>
                <input type="text" id="quickPhoneIp" value="${prefillHost}" placeholder="192.168.1.104" />
              </label>
              <div class="row-actions">
                <button type="button" id="quickConnectBtn" class="glass-btn">${isHttpsSite ? 'Відкрити плеєр на телефоні (:8080)' : 'Підключитися локально'}</button>
              </div>
            </div>
          </details>
        </div>`;

      grid.querySelector('#quickReconnectBtn').onclick = () => transport.connectDirectP2P(saved.pairSecret);
      grid.querySelector('#quickUnpairBtn').onclick = () => resetZeroConfigPairing();
    } else {
      ensureZeroConfigPairing(false);
      const code = pairSession.code;
      grid.innerHTML = `
        <div class="connect-hero-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
            <h3 style="margin:0;font-size:20px">Підключіть ваш Android-телефон</h3>
            <span class="pill" style="background:rgba(255,94,43,.18);color:#ffb49e;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:600">Без IP та паролів</span>
          </div>
          <div class="qr-pair-row">
            <div class="qr-frame"><canvas id="quickQrCanvas" width="164" height="164"></canvas></div>
            <div style="flex:1;min-width:210px;display:flex;flex-direction:column;gap:10px">
              <span class="muted" style="font-size:12px">6-значний код для додатка MangustPro:</span>
              <div style="display:flex;align-items:center;gap:12px">
                <strong class="pair-code-lg">${formatCode(code)}</strong>
                <button type="button" id="quickNewCodeBtn" class="glass-btn" style="height:36px;padding:0 12px;font-size:12px" title="Згенерувати новий код">↻ Новий</button>
              </div>
              <p class="muted" style="font-size:13px">1. Натисніть <b>«▶ Почати трансляцію»</b> в MangustPro.<br/>2. Відскануйте QR камерою або введіть 6 цифр у додатку.</p>
              <label class="check-row"><input type="checkbox" id="quickRememberChk" checked /><span>Запам’ятати цей браузер</span></label>
            </div>
          </div>
          <p id="quickPairStatus" class="status-note">${pairSession.status}</p>
          <details class="advanced-collapse">
            <summary>Розширене: USB / Локальний IP (:8080)</summary>
            <div style="display:flex;flex-direction:column;gap:10px;margin-top:12px">
              <label class="field">
                <span>IP телефона (наприклад 192.168.1.104 або 127.0.0.1 по USB)</span>
                <input type="text" id="quickPhoneIp" value="${prefillHost}" placeholder="192.168.1.104" />
              </label>
              <div class="row-actions">
                <button type="button" id="quickConnectBtn" class="glass-btn">${isHttpsSite ? 'Відкрити напряму (:8080)' : 'Підключитися'}</button>
              </div>
            </div>
          </details>
        </div>`;

      renderQrToCanvas(grid.querySelector('#quickQrCanvas'), buildPairUrl(code), 164);
      grid.querySelector('#quickNewCodeBtn').onclick = () => {
        ensureZeroConfigPairing(true);
        renderHome();
        renderConnectTab();
      };
    }

    const ipInp = grid.querySelector('#quickPhoneIp');
    grid.querySelector('#quickConnectBtn')?.addEventListener('click', () => {
      const host = extractHost(ipInp?.value || '');
      if (!host) return showToast('Введіть IP телефона');
      saved.localUrl = `ws://${host}:8080/stream`; persist();
      if (isHttpsSite) {
        window.location.href = `http://${host}:8080/`;
      } else {
        const wsUrl = normalizeLocalWs(host);
        $('inputLocalUrl').value = wsUrl;
        transport.connectLocal(wsUrl);
      }
    });
    return;
  }

  grid.style.display = '';
  const perPage = 12;
  const totalPages = Math.max(1, Math.ceil(saved.home.length / perPage));
  if (runtime.currentPage >= totalPages) runtime.currentPage = totalPages - 1;

  $('pageDots').innerHTML = Array.from({ length: totalPages }, (_, i) =>
    `<button type="button" class="page-dot ${i === runtime.currentPage ? 'active' : ''}" data-page="${i}" aria-label="Сторінка ${i + 1}"></button>`
  ).join('');
  $('pageDots').querySelectorAll('[data-page]').forEach((b) =>
    b.addEventListener('click', () => { runtime.currentPage = Number(b.dataset.page); renderHome(); })
  );

  const slice = saved.home.slice(runtime.currentPage * perPage, (runtime.currentPage + 1) * perPage);
  if (!slice.length) {
    grid.innerHTML = `<p class="muted" style="grid-column:1/-1;text-align:center;margin-top:40px">Завантаження ваших застосунків з Android…</p>`;
    return;
  }

  grid.innerHTML = slice.map((id) => {
    const pair = findPair(id);
    if (pair) {
      const pkgs = pairPackages(pair);
      const apps = pkgs.map((p) => findApp(p)).filter(Boolean);
      const glyphCls = apps.length >= 3 ? 'multi-glyph' : 'pair-glyph';
      const label = apps.length >= 3
        ? `${apps.length} вікна · ${apps.slice(0, 2).map((a) => a.name).join(' + ')}`
        : apps.map((a) => a.name).join(' + ');
      return `<div class="app-icon-tile" data-launch="${id}">
        ${runtime.editHome ? `<button type="button" class="tile-remove" data-unpin="${id}">×</button>` : ''}
        <div class="${glyphCls}">${apps.slice(0, 4).map((a) => glyphHtml(a)).join('')}</div>
        <span class="app-label">${label}</span>
      </div>`;
    }
    const app = findApp(id);
    if (!app) return '';
    return `<div class="app-icon-tile" data-launch="${id}">
      ${runtime.editHome ? `<button type="button" class="tile-remove" data-unpin="${id}">×</button>` : ''}
      ${glyphHtml(app)}
      <span class="app-label">${app.name}</span>
    </div>`;
  }).join('');

  grid.querySelectorAll('[data-launch]').forEach((tile) => {
    tile.addEventListener('click', () => { if (!runtime.editHome) launchShortcut(tile.dataset.launch); });
  });
  grid.querySelectorAll('[data-unpin]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      saved.home = saved.home.filter((x) => x !== btn.dataset.unpin);
      persist();
      renderHome();
    });
  });
}

function renderApps(filter = '') {
  const grid = $('appsGrid');
  if (!runtime.connected || !runtime.apps.length) {
    grid.innerHTML = '<p class="muted" style="grid-column:1/-1">Підключіть Android-телефон у вкладці «Підключення», щоб побачити всі ваші встановлені застосунки.</p>';
    return;
  }
  const q = filter.trim().toLowerCase();
  const list = runtime.apps.filter((a) => !q || a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q));
  grid.innerHTML = list.map((app) => {
    const pinned = saved.home.includes(app.id);
    return `<div class="app-icon-tile" data-app="${app.id}" style="width:118px">
      ${glyphHtml(app)}
      <span class="app-label">${app.name}</span>
      <button type="button" class="glass-btn" style="height:26px;font-size:11px;padding:0 10px" data-pin="${app.id}">
        ${pinned ? 'На екрані ✓' : '+ На екран'}
      </button>
    </div>`;
  }).join('');
  grid.querySelectorAll('[data-app]').forEach((t) => t.addEventListener('click', () => launchShortcut(t.dataset.app)));
  grid.querySelectorAll('[data-pin]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = b.dataset.pin;
      if (saved.home.includes(id)) saved.home = saved.home.filter((x) => x !== id);
      else saved.home.push(id);
      persist();
      renderHome();
      renderApps($('appSearch').value);
    });
  });
}

function renderTasks() {
  const grid = $('tasksGrid');
  if (!runtime.tasks.length) {
    grid.innerHTML = '<p class="muted">Немає активних вікон на віртуальному дисплеї.</p>';
    return;
  }
  grid.innerHTML = runtime.tasks.map((t) => {
    const app = findApp(t.package);
    const title = app?.name || t.label || t.package;
    const icon = app?.icon
      ? `<img src="data:image/webp;base64,${app.icon}" alt="" style="width:30px;height:30px;border-radius:9px;flex-shrink:0" />`
      : '';
    return `<article class="task-card">
      <div class="task-head">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1">
          ${icon}
          <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${title}</strong>
        </div>
        <button type="button" class="glass-btn danger" style="height:30px;padding:0 11px;font-size:12px;flex-shrink:0" data-kill="${t.taskId}">Закрити</button>
      </div>
      <div class="row-actions" style="gap:8px">
        <button type="button" class="glass-btn task-focus-btn" style="flex:1;height:36px;font-size:13px" data-focus="${t.taskId}">Перейти</button>
        ${runtime.tasks.length >= 2 ? `<button type="button" class="glass-btn" style="height:36px;padding:0 12px;font-size:12px" data-split-with="${t.package}" title="Відкрити поруч">◫ Поруч</button>` : ''}
      </div>
    </article>`;
  }).join('');
  grid.querySelectorAll('[data-focus]').forEach((b) =>
    b.addEventListener('click', () => { closeAppDrawer(); runtime.activeSplit = null; sendControl({ cmd: 'focus_task', taskId: Number(b.dataset.focus) }); setStreamView(true); })
  );
  grid.querySelectorAll('[data-split-with]').forEach((b) =>
    b.addEventListener('click', () => {
      const firstPkg = b.dataset.splitWith;
      const other = runtime.tasks.find((x) => x.package !== firstPkg);
      if (!other) return;
      closeAppDrawer();
      runtime.activeSplit = { ratio: 0.55 };
      sendControl({ cmd: 'launch_pair', first: firstPkg, second: other.package, ratio: 0.55 });
      setStreamView(true);
    })
  );
  grid.querySelectorAll('[data-kill]').forEach((b) =>
    b.addEventListener('click', () => sendControl({ cmd: 'close_task', taskId: Number(b.dataset.kill) }))
  );
}

function renderNotifications() {
  $('notifDot').hidden = runtime.notifications.length === 0;
  const list = $('shadeNotifications');
  if (!runtime.notifications.length) {
    list.innerHTML = '<p class="muted">Поки що тихо. Нові сповіщення з Android з’являться тут.</p>';
    return;
  }
  list.innerHTML = runtime.notifications.map((n) => `
    <article class="notif-item">
      <strong>${n.app} · ${n.title} <span style="float:right;color:var(--muted);font-weight:400">${n.time}</span></strong>
      <p>${n.text}</p>
    </article>
  `).join('');
}

function updateFloatingMusic() {
  const box = $('floatingMusic');
  if (!runtime.media.title) { box.hidden = true; return; }
  box.hidden = false;
  $('musicTitle').textContent = runtime.media.title;
  $('musicArtist').textContent = runtime.media.artist || '';
  if (runtime.media.art) $('musicArt').src = runtime.media.art;
}

// --- App Drawer & Drive Tools ---
function openAppDrawer(tab = 'apps') {
  closeDrivePanels();
  $('appDrawerOverlay').hidden = false;
  document.body.classList.add('drawer-open');
  if (tab === 'tasks' && runtime.connected) sendControl({ cmd: 'list_tasks' });
  document.querySelectorAll('.dtab').forEach((b) => b.classList.toggle('active', b.dataset.dtab === tab));
  ['apps', 'tasks', 'connect', 'customize'].forEach((name) => {
    $(`dpanel${name[0].toUpperCase() + name.slice(1)}`).hidden = name !== tab;
  });
}
function closeAppDrawer() {
  $('appDrawerOverlay').hidden = true;
  document.body.classList.remove('drawer-open');
}

function openDrivePanel(name) {
  closeAppDrawer();
  closeEdgeMenu();
  $('driveBackdrop').hidden = false;
  $('driveTools').hidden = false;
  document.querySelectorAll('[data-drive-panel]').forEach((p) => { p.hidden = p.dataset.drivePanel !== name; });
  if (name === 'vehicle') renderVehiclePanel();
  if (name === 'trip') renderTripPanel();
  if (name === 'notifications') renderNotifications();
  if (name === 'keyboard') $('carKeyboardInput').focus();
}

function closeDrivePanels() {
  $('driveBackdrop').hidden = true;
  $('driveTools').hidden = true;
  closeEdgeMenu();
}

function openEdgeMenu() {
  closeAppDrawer();
  $('edgeMenu').hidden = false;
  $('driveBackdrop').hidden = false;
  const tel = $('edgeTelemetry');
  if (tel) {
    const bat = runtime.phoneBattery != null ? ` · ${runtime.phoneBattery}%` : '';
    const ver = runtime.phoneAppVersion ? ` v${runtime.phoneAppVersion}` : '';
    tel.textContent = `${runtime.connected ? `P2P${ver}` : 'Офлайн'} · ${runtime.fps || 0} FPS${bat}`;
  }
  $('edgeFavorites').innerHTML = saved.favorites.slice(0, 4).map((id) => {
    const app = findApp(id);
    if (!app) return '';
    return `<button type="button" class="glass-btn" style="height:36px;font-size:11px;padding:0 6px" data-efav="${id}">${app.name.slice(0, 8)}</button>`;
  }).join('');
  $('edgeFavorites').querySelectorAll('[data-efav]').forEach((b) =>
    b.addEventListener('click', () => { closeDrivePanels(); launchShortcut(b.dataset.efav); })
  );
}
function closeEdgeMenu() { $('edgeMenu').hidden = true; }

// --- Trip & GPS ---
let lastGps = null;
function startBrowserGps() {
  if (!navigator.geolocation) return;
  navigator.geolocation.watchPosition((pos) => {
    const { latitude: lat, longitude: lon, speed, heading, accuracy, altitude } = pos.coords;
    const now = Date.now();
    if (lastGps) {
      const dt = Math.max(0.2, (now - lastGps.time) / 1000);
      const distM = haversineMeters(lastGps.lat, lastGps.lon, lat, lon);
      if (distM / dt > 90) { runtime.trip.source = 'Телефон (GPS Guard)'; return; }
      if (distM > 2 && accuracy < 45) addTripStep(distM / 1000, dt, speed >= 0 ? speed * 3.6 : (distM / dt) * 3.6);
    }
    lastGps = { lat, lon, time: now };
    if (!runtime.gpsWeatherUpdated && Number.isFinite(lat) && Number.isFinite(lon)) {
      runtime.gpsWeatherUpdated = true;
      widgets.refreshExternal(lat, lon, true);
    }
    runtime.trip.source = `Браузер (±${Math.round(accuracy)}м)`;
    $('driveGpsStatus').hidden = false;
    $('driveGpsStatus').textContent = `GPS · ${runtime.trip.source}`;
    transport.sendBinary(locationPacket({ lat, lon, speed: speed || 0, bearing: heading || 0, accuracy: accuracy || 10, altitude: altitude || 0, timestamp: now }));
  }, () => {}, { enableHighAccuracy: true, maximumAge: 1000 });
}

function addTripStep(deltaKm, deltaSec, speedKmh) {
  const cur = runtime.trips[runtime.trip.slot];
  cur.distanceKm += deltaKm;
  if (speedKmh > 2) cur.movingSec += deltaSec;
  runtime.trip.distanceKm = cur.distanceKm;
  runtime.trip.movingSec = cur.movingSec;
  runtime.trip.currentSpeed = speedKmh;
  runtime.trip.avgSpeed = cur.movingSec > 5 ? cur.distanceKm / (cur.movingSec / 3600) : 0;
  engineSynth.setSpeed(speedKmh);
  renderTripPanel();
  renderWidgets();
}

function renderTripPanel() {
  const cur = runtime.trips[runtime.trip.slot];
  $('tripSlot').textContent = runtime.trip.slot;
  $('tripDistance').textContent = `${cur.distanceKm.toFixed(2)} км`;
  $('tripTime').textContent = `${String(Math.floor(cur.movingSec / 60)).padStart(2, '0')}:${String(Math.floor(cur.movingSec % 60)).padStart(2, '0')}`;
  $('tripSpeed').textContent = `${Math.round(runtime.trip.avgSpeed)} км/год`;
  $('tripCurrentSpeed').textContent = `${Math.round(runtime.trip.currentSpeed)} км/год`;
  $('tripGpsSource').textContent = runtime.trip.source;
}

// --- Tesla Vehicle & Modals ---
function executeVehicleCommand(cmd) {
  if (runtime.vehicle.gear !== 'P') { showToast('Керування Tesla доступне лише в режимі Park (P)'); return; }
  if (['unlock', 'frunk', 'trunk', 'door_fl', 'charge_port'].includes(cmd)) {
    openPinModal(`Підтвердження: ${cmd}`, () => dispatchVehicleCommand(cmd));
  } else dispatchVehicleCommand(cmd);
}

function dispatchVehicleCommand(cmd) {
  if (runtime.connected) {
    sendControl({ cmd: 'vehicle_command', action: cmd });
    $('vehicleCmdStatus').textContent = `Надіслано команду: ${cmd}…`;
  } else {
    $('vehicleCmdStatus').textContent = `[Симулятор] Команду "${cmd}" виконано в Park`;
    showToast($('vehicleCmdStatus').textContent);
  }
}

function renderVehiclePanel() {
  const v = runtime.vehicle;
  $('vehicleParkWarning').textContent = v.gear === 'P' ? 'Режим Park (P) · Керування дозволено · PIN' : `Режим: ${v.gear} · Команди заблоковані в русі`;
  $('batLevel').textContent = `${v.batteryLevel ?? '—'}%`;
  $('batRange').textContent = `${v.rangeKm != null ? Math.round(v.rangeKm) : '—'} км`;
  $('batCapacity').textContent = `${v.capacityKwh ?? '—'} кВт·год`;
  $('batVoltage').textContent = `${v.voltage ?? '—'} В`;
  $('batTemp').textContent = `${v.tempC ?? '—'} °C`;
  $('batPower').textContent = `${v.powerKw ?? '—'} кВт`;
  const c = $('batteryChart');
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  const pts = v.history || [];
  if (pts.length < 2) return;
  ctx.strokeStyle = '#5ee397';
  ctx.lineWidth = 3;
  ctx.beginPath();
  pts.forEach((val, idx) => {
    const x = (idx / (pts.length - 1)) * (c.width - 20) + 10;
    const y = c.height - 14 - (val / 100) * (c.height - 28);
    if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

function openPinModal(title, onSuccess) {
  const dlg = $('modalDialog');
  dlg.innerHTML = `
    <h3 style="margin:0 0 8px">${title}</h3>
    <p class="muted" style="margin-bottom:14px">Введіть 4-значний PIN (за замовчуванням: 0000)</p>
    <input type="password" id="pinInput" maxlength="4" inputmode="numeric" style="width:100%;height:48px;font-size:24px;text-align:center;letter-spacing:.4em;border-radius:14px;border:1px solid var(--border);background:rgba(0,0,0,.35);color:#fff" />
    <div class="row-actions" style="margin-top:16px;justify-content:flex-end">
      <button type="button" class="glass-btn" id="pinCancel">Скасувати</button>
      <button type="button" class="glass-btn accent" id="pinOk">Підтвердити</button>
    </div>`;
  dlg.showModal();
  const inp = dlg.querySelector('#pinInput');
  inp.focus();
  dlg.querySelector('#pinCancel').onclick = () => dlg.close();
  dlg.querySelector('#pinOk').onclick = () => {
    if (inp.value === saved.teslaPin) { dlg.close(); onSuccess(); } else showToast('Невірний PIN');
  };
}

function openQuickSplitModal() {
  if (!runtime.apps.length) return showToast('Спочатку підключіть Android-телефон');
  const dlg = $('modalDialog');
  const curCount = runtime.activeSplit?.layout || (runtime.inStreamView ? 1 : 0);
  const nextCount = Math.min(4, Math.max(2, curCount + 1));
  const topList = PRIORITY_PACKAGES.map((p) => findApp(p)).filter(Boolean);
  const rest = runtime.apps.filter((a) => !PRIORITY_PACKAGES.includes(a.id)).slice(0, 20);
  const choices = [...topList, ...rest];
  dlg.innerHTML = `
    <h3 style="margin:0 0 6px">Додати вікно (Мультиекран до 4 вікон)</h3>
    <p class="muted" style="margin-bottom:12px;font-size:13px">Зараз відкрито вікон: <b>${curCount || 1}</b> → додасться у сітку <b>${nextCount} вікна</b>${nextCount === 3 ? ' (1 велике + 2 справа)' : nextCount === 4 ? ' (сітка 2×2)' : ' (ліво + право)'}:</p>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;max-height:46vh;overflow-y:auto">
      ${choices.map((a) => `<button type="button" class="glass-btn" data-qsplit="${a.id}" style="height:auto;padding:10px 6px;display:flex;flex-direction:column;align-items:center;gap:6px;font-size:12px">
        ${a.icon ? `<img src="data:image/webp;base64,${a.icon}" alt="" style="width:36px;height:36px;border-radius:10px" />` : ''}
        <span style="max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${a.name}</span>
      </button>`).join('')}
    </div>
    <div class="row-actions" style="margin-top:12px;justify-content:space-between">
      <button type="button" class="glass-btn accent" id="qOpenMultiPreset">⊞ Зібрати 2 / 3 / 4 вікна</button>
      <button type="button" class="glass-btn" id="qSplitCancel">Скасувати</button>
    </div>`;
  dlg.showModal();
  dlg.querySelector('#qSplitCancel').onclick = () => dlg.close();
  dlg.querySelector('#qOpenMultiPreset').onclick = () => { dlg.close(); openPairModal(); };
  dlg.querySelectorAll('[data-qsplit]').forEach((b) => {
    b.onclick = () => {
      dlg.close();
      runtime.activeSplit = { layout: nextCount, ratioX: runtime.activeSplit?.ratioX ?? 0.55, ratioY: runtime.activeSplit?.ratioY ?? 0.50 };
      sendControl({ cmd: 'add_window', package: b.dataset.qsplit, ratioX: runtime.activeSplit.ratioX, ratioY: runtime.activeSplit.ratioY });
      setStreamView(true);
    };
  });
}

function openPairModal() {
  if (runtime.apps.length < 2) return showToast('Спочатку підключіть Android-телефон');
  const dlg = $('modalDialog');
  const opts = runtime.apps.map((a) => `<option value="${a.id}">${a.name}</option>`).join('');
  let selectedLayout = 2;

  const slotLabels = {
    2: ['Ліве вікно', 'Праве вікно'],
    3: ['Ліве велике (навігація)', 'Праве верхнє', 'Праве нижнє'],
    4: ['Верхнє ліве', 'Верхнє праве', 'Нижнє ліве', 'Нижнє праве'],
  };

  const renderForm = () => {
    const labels = slotLabels[selectedLayout];
    dlg.innerHTML = `
      <h3 style="margin:0 0 10px">Створити мультиекран (2 / 3 / 4 вікна)</h3>
      <div class="layout-picker" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px">
        <button type="button" class="glass-btn ${selectedLayout === 2 ? 'accent' : ''}" data-mlay="2" style="height:38px;font-size:12.5px">◫ 2 вікна</button>
        <button type="button" class="glass-btn ${selectedLayout === 3 ? 'accent' : ''}" data-mlay="3" style="height:38px;font-size:12.5px">◧ 3 вікна</button>
        <button type="button" class="glass-btn ${selectedLayout === 4 ? 'accent' : ''}" data-mlay="4" style="height:38px;font-size:12.5px">⊞ 4 вікна</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:9px">
        ${labels.map((lbl, idx) => `<label class="field"><span>${lbl}</span><select data-mslot="${idx}">${opts}</select></label>`).join('')}
      </div>
      <div class="row-actions" style="margin-top:16px;justify-content:space-between">
        <button type="button" class="glass-btn" id="pairLaunchNow">▶ Запустити зараз</button>
        <div style="display:flex;gap:8px">
          <button type="button" class="glass-btn" id="pairCancel">Скасувати</button>
          <button type="button" class="glass-btn accent" id="pairSave">Додати на екран</button>
        </div>
      </div>`;

    const preferred = ['com.waze', 'com.google.android.youtube', 'com.spotify.music', 'org.telegram.messenger'];
    dlg.querySelectorAll('[data-mslot]').forEach((sel, idx) => {
      const pref = preferred[idx];
      if (pref && findApp(pref)) sel.value = pref;
      else if (sel.options[idx]) sel.selectedIndex = idx;
    });

    dlg.querySelectorAll('[data-mlay]').forEach((btn) => {
      btn.onclick = () => { selectedLayout = Number(btn.dataset.mlay); renderForm(); };
    });
    const collect = () => Array.from(dlg.querySelectorAll('[data-mslot]'), (s) => s.value);
    dlg.querySelector('#pairCancel').onclick = () => dlg.close();
    dlg.querySelector('#pairLaunchNow').onclick = () => {
      const apps = collect();
      if (new Set(apps).size < apps.length) return showToast('Оберіть різні застосунки');
      dlg.close();
      closeAppDrawer();
      const rx = apps.length === 4 ? 0.50 : 0.55;
      runtime.activeSplit = { layout: apps.length, ratioX: rx, ratioY: 0.50 };
      sendControl({ cmd: 'launch_multi', packages: apps, ratioX: rx, ratioY: 0.50 });
      setStreamView(true);
    };
    dlg.querySelector('#pairSave').onclick = () => {
      const apps = collect();
      if (new Set(apps).size < apps.length) return showToast('Оберіть різні застосунки');
      const id = `multi_${Date.now()}`;
      const rx = apps.length === 4 ? 0.50 : 0.55;
      saved.pairs.push({ id, layout: apps.length, apps, first: apps[0], second: apps[1], ratioX: rx, ratioY: 0.50, ratio: rx });
      saved.home.push(id);
      persist();
      renderHome();
      dlg.close();
      showToast(`Мультиекран (${apps.length} вікна) додано на екран`);
    };
  };

  renderForm();
  if (!dlg.open) dlg.showModal();
}

function openWidgetModal() {
  const dlg = $('modalDialog');
  dlg.innerHTML = `
    <h3 style="margin:0 0 12px">Віджети на робочому столі</h3>
    <div style="display:flex;flex-direction:column;gap:8px;max-height:55vh;overflow:auto">
      ${ALL_WIDGETS.map((w) => {
        const cur = saved.widgets.find((x) => x.id === w.id);
        return `<div style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-radius:12px;background:rgba(255,255,255,.06)">
          <label class="check-row"><input type="checkbox" data-wid="${w.id}" ${cur ? 'checked' : ''} /><span>${w.name}</span></label>
          <select data-wsize="${w.id}" style="height:30px;border-radius:8px;background:#111;color:#fff;border:1px solid var(--border)">
            <option value="compact" ${cur?.size !== 'tall' ? 'selected' : ''}>Компактний</option>
            <option value="tall" ${cur?.size === 'tall' ? 'selected' : ''}>Великий</option>
          </select>
        </div>`;
      }).join('')}
    </div>
    <div class="row-actions" style="margin-top:14px;justify-content:flex-end">
      <button type="button" class="glass-btn accent" id="wSave">Зберегти</button>
    </div>`;
  dlg.showModal();
  dlg.querySelector('#wSave').onclick = () => {
    saved.widgets = ALL_WIDGETS
      .filter((w) => dlg.querySelector(`[data-wid="${w.id}"]`).checked)
      .map((w) => ({ id: w.id, size: dlg.querySelector(`[data-wsize="${w.id}"]`).value }));
    persist();
    renderWidgets();
    dlg.close();
  };
}

async function startCloudPairing() {
  const baseUrl = $('inputCloudUrl').value.trim().replace(/\/$/, '');
  if (!baseUrl) return showToast('Вкажіть адресу Cloud-сервера');
  saved.cloudUrl = baseUrl; persist();
  try {
    const res = await fetch(`${baseUrl}/api/pair/create`, { method: 'POST' });
    const data = await res.json();
    $('cloudPairCode').textContent = data.code || '------';
    renderQrToCanvas($('cloudQrCanvas'), `${baseUrl}/cloud?code=${data.code}`, 132);
    showToast('Код створено — підтвердіть вхід з телефона');
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const st = await (await fetch(`${baseUrl}/api/pair/status/${data.pairId}`)).json();
      if (st.status === 'approved' && st.token) {
        if ($('chkRememberBrowser').checked) localStorage.setItem('mangust_cloud_token', st.token);
        transport.connectCloudWebRtc(baseUrl, st.token);
        closeAppDrawer();
        return;
      }
    }
  } catch { showToast('Cloud-сервер недоступний'); }
}

function normalizeLocalWs(raw) {
  const val = raw.trim();
  if (!val) return '';
  if (/^wss?:\/\//i.test(val)) return val;
  const host = val.replace(/^https?:\/\//i, '').split('/')[0].split(':')[0];
  return location.protocol === 'https:' ? `wss://${host}:8443/stream` : `ws://${host}:8080/stream`;
}

function extractHost(raw) {
  return raw.trim().replace(/^(https?|wss?):\/\//i, '').split('/')[0].split(':')[0];
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000, r = (d) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function renderAll() {
  applyWallpaper();
  renderWidgets();
  renderHome();
  renderConnectTab();
  renderApps($('appSearch')?.value || '');
  renderTasks();
  renderNotifications();
  renderTripPanel();
  renderVehiclePanel();
  $('statusBatLabel').textContent = runtime.phoneBattery != null ? `${runtime.phoneBattery}%` : '—';
}

function bindUi() {
  $('inputLocalUrl').value = saved.localUrl;
  $('inputCloudUrl').value = saved.cloudUrl;

  $('btnBrandMenu').onclick = () => openAppDrawer('connect');
  $('btnConnStatus').onclick = () => openAppDrawer('connect');
  $('btnTopEngine')?.addEventListener('click', () => engineStudio?.open());
  $('btnOpenEngineStudio')?.addEventListener('click', () => { closeDrivePanels(); engineStudio?.open(); });
  $('btnShadeHandle').onclick = () => openDrivePanel('notifications');
  $('btnOpenDrawer').onclick = () => openAppDrawer(runtime.connected ? 'apps' : 'connect');
  $('btnCloseDrawer').onclick = closeAppDrawer;

  document.querySelectorAll('.dtab').forEach((btn) => {
    btn.addEventListener('click', () => openAppDrawer(btn.dataset.dtab));
  });

  $('btnCreatePair').onclick = openPairModal;
  $('btnEditWidgets').onclick = openWidgetModal;
  $('btnToggleHomeEdit').onclick = () => {
    runtime.editHome = true;
    $('btnEditHome').hidden = false;
    closeAppDrawer();
    renderHome();
  };
  $('btnEditHome').onclick = () => {
    runtime.editHome = false;
    $('btnEditHome').hidden = true;
    renderHome();
  };

  $('appSearch').oninput = (e) => renderApps(e.target.value);
  $('btnCloseAllTasks').onclick = () => sendControl({ cmd: 'close_all_tasks' });

  $('btnConnectLocal').onclick = () => {
    const raw = $('inputLocalUrl').value.trim();
    if (!raw) return;
    if (location.protocol === 'https:' && !/^wss?:\/\//i.test(raw)) {
      const host = extractHost(raw);
      saved.localUrl = `ws://${host}:8080/stream`; persist();
      window.location.href = `http://${host}:8080/`;
      return;
    }
    const url = normalizeLocalWs(raw);
    $('inputLocalUrl').value = url;
    saved.localUrl = url; persist();
    transport.connectLocal(url);
  };
  $('btnTrustCert').onclick = () => {
    const host = extractHost($('inputLocalUrl').value) || '192.168.43.1';
    window.open(`https://${host}:8443/`, '_blank');
    showToast(`Підтвердіть сертифікат на https://${host}:8443 та поверніться сюди`);
  };
  $('btnOpenDirectHttp').onclick = () => {
    const host = extractHost($('inputLocalUrl').value) || '192.168.43.1';
    window.location.href = `http://${host}:8080/`;
  };
  $('btnAutoDiscover').onclick = () => transport.autoDiscover();
  $('btnStartCloudPair').onclick = startCloudPairing;
  $('btnDrawerNewCode').onclick = () => {
    ensureZeroConfigPairing(true);
    renderHome();
    renderConnectTab();
  };
  $('btnDrawerUnpair').onclick = () => resetZeroConfigPairing();

  document.querySelectorAll('.wall-swatch').forEach((btn) => {
    btn.onclick = () => {
      saved.wallTheme = btn.dataset.wall;
      saved.wallpaper = '';
      persist();
      applyWallpaper();
    };
  });

  $('edgeTrigger').onclick = openEdgeMenu;
  $('driveBackdrop').onclick = closeDrivePanels;
  $('btnCloseDriveTools').onclick = closeDrivePanels;
  $('btnCloseBatteryWarn').onclick = () => { $('lowPhoneBattery').hidden = true; };

  document.querySelectorAll('[data-edge]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.edge;
      closeEdgeMenu();
      if (act === 'home') { setStreamView(false); $('driveBackdrop').hidden = true; }
      else if (act === 'back') { transport.sendBinary(androidKeyPacket(2, 4)); $('driveBackdrop').hidden = true; }
      else if (act === 'split') { $('driveBackdrop').hidden = true; openQuickSplitModal(); }
      else if (act === 'audio') {
        $('driveBackdrop').hidden = true;
        audio.ensureContext();
        const next = !runtime.audioStreaming;
        sendControl({ cmd: 'set_audio', enabled: next, opus: true });
      }
      else if (act === 'tasks') openAppDrawer('tasks');
      else openDrivePanel(act);
    });
  });

  $('btnTripToggleSlot').onclick = () => { runtime.trip.slot = runtime.trip.slot === 'A' ? 'B' : 'A'; renderTripPanel(); renderWidgets(); };
  $('btnTripReset').onclick = () => {
    runtime.trips[runtime.trip.slot] = { distanceKm: 0, movingSec: 0 };
    runtime.trip.distanceKm = 0; runtime.trip.movingSec = 0; runtime.trip.avgSpeed = 0;
    renderTripPanel(); renderWidgets();
  };

  const syncEngineChrome = () => {
    const running = engineSynth.isRunning();
    const p = engineSynth.getProfile();
    const s = engineSynth.getState();
    runtime.engine = { running, name: p.shortName, rpm: s.rpm, gear: s.gear };
    const pill = $('btnTopEngine');
    const lbl = $('topEngineLabel');
    if (pill) pill.classList.toggle('running', running);
    if (lbl) lbl.textContent = running ? `${p.shortName}` : 'Двигун';
    $('btnEnginePreview').disabled = !running;
    $('engineStatus').textContent = running
      ? `Активний: ${p.name} (${p.hp}) · Працює у фоні з Waze/YouTube`
      : '10 суперкарів · Віртуальна КПП · Простріли · G-сенсор телефона · 0 ₴.';
    const radio = document.querySelector(`input[name="engineTone"][value="${running ? p.id : 'off'}"]`);
    if (radio) radio.checked = true;
    // Enable/disable zero-lag phone IMU G-sensor automatically when connected!
    if (runtime.connected) {
      const wantImu = running && ['auto', 'imu'].includes(engineSynth.getConfig().sensorSource);
      sendControl({ cmd: 'set_imu', enabled: wantImu });
    }
    renderWidgets();
  };

  engineStudio = mountEngineStudio(engineSynth, {
    onEngineChanged: syncEngineChrome,
    onSensorSourceChanged: syncEngineChrome,
    onStudioOpen: () => {
      if (runtime.connected && engineSynth.isRunning()) sendControl({ cmd: 'set_imu', enabled: true });
    },
    onCalibrateImu: () => {
      if (runtime.connected) {
        sendControl({ cmd: 'calibrate_imu' });
        showToast('G-сенсор телефона відкалібровано! Прискортесь прямо 1 раз.');
      } else {
        showToast('Підключіть Android для G-сенсора, або користуйтесь GPS / Педаллю');
      }
    },
  });

  $('engineChoices').addEventListener('change', (e) => {
    const mode = e.target.value;
    engineSynth.setMode(mode, { playStart: true });
    engineStudio?.sync();
    syncEngineChrome();
  });
  $('engineVolume').oninput = (e) => {
    engineSynth.setVolume(Number(e.target.value));
    engineStudio?.sync();
  };
  $('btnEnginePreview').onclick = () => engineSynth.previewRev();
  $('btnEngineStopQuick')?.addEventListener('click', () => {
    engineSynth.stop();
    engineStudio?.sync();
    syncEngineChrome();
  });

  $('btnLaunchGemini').onclick = () => {
    sendControl({ cmd: 'launch_voice' });
    $('voiceStatus').textContent = 'Запуск Gemini Live на Android…';
    if (runtime.connected) setStreamView(true);
  };

  document.querySelectorAll('[data-vtab]').forEach((t) => {
    t.addEventListener('click', () => {
      document.querySelectorAll('[data-vtab]').forEach((x) => x.classList.toggle('active', x === t));
      $('vehicleControlsTab').hidden = t.dataset.vtab !== 'controls';
      $('vehicleBatteryTab').hidden = t.dataset.vtab !== 'battery';
      if (t.dataset.vtab === 'battery') renderVehiclePanel();
    });
  });
  document.querySelectorAll('[data-vcmd]').forEach((btn) => btn.addEventListener('click', () => executeVehicleCommand(btn.dataset.vcmd)));
  $('btnClearNotifs').onclick = () => { runtime.notifications = []; renderNotifications(); };
  const submitCarText = (withEnter = false) => {
    const val = $('carKeyboardInput').value;
    if (!val) return;
    transport.sendBinary(textCommitPacket(val));
    $('carKeyboardInput').value = '';
    if (withEnter) {
      setTimeout(() => transport.sendBinary(androidKeyPacket(2, 66)), 150);
      showToast('Передано та натиснуто Пошук ↵');
    } else {
      showToast('Текст передано на Android');
    }
  };
  $('btnCarKeyboardSend').onclick = () => submitCarText(false);
  $('btnCarKeyboardSearch')?.addEventListener('click', () => submitCarText(true));
  $('carKeyboardInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitCarText(true);
    }
  });
  document.querySelectorAll('[data-quick-text]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const txt = btn.dataset.quickText;
      if (!txt) return;
      transport.sendBinary(textCommitPacket(txt));
      showToast(`Вставлено: «${txt}»`);
    });
  });
  document.querySelectorAll('[data-key]').forEach((btn) => btn.addEventListener('click', () => {
    const kc = mapDomKeyToAndroid(btn.dataset.key);
    if (kc) transport.sendBinary(androidKeyPacket(2, kc));
  }));
  document.querySelectorAll('[data-media]').forEach((btn) => btn.addEventListener('click', () => {
    const map = { prev: 88, playpause: 85, next: 87 };
    transport.sendBinary(androidKeyPacket(2, map[btn.dataset.media]));
  }));

  document.querySelectorAll('[data-qbitrate]').forEach((btn) => {
    btn.onclick = () => {
      const mbps = Number(btn.dataset.qbitrate);
      document.querySelectorAll('[data-qbitrate]').forEach((x) => x.classList.toggle('accent', x === btn));
      sendControl({ cmd: 'set_quality', bitrateMbps: mbps });
      showToast(`Бітрейт потоку: ${mbps} Мбіт/с`);
    };
  });
  document.querySelectorAll('[data-qdpi]').forEach((btn) => {
    btn.onclick = () => {
      const dpi = Number(btn.dataset.qdpi);
      document.querySelectorAll('[data-qdpi]').forEach((x) => x.classList.toggle('accent', x === btn));
      sendControl({ cmd: 'set_quality', dpi });
      showToast(`Масштаб інтерфейсу: ${dpi} DPI`);
    };
  });

  // Touch swipe left/right on Home screen to switch pages smoothly on Tesla touchscreen
  const iconsStage = document.querySelector('.icons-stage');
  if (iconsStage) {
    let swipeX = null;
    iconsStage.addEventListener('pointerdown', (e) => { swipeX = e.clientX; });
    iconsStage.addEventListener('pointerup', (e) => {
      if (swipeX == null) return;
      const dx = e.clientX - swipeX;
      swipeX = null;
      if (Math.abs(dx) < 60) return;
      const totalPages = Math.max(1, Math.ceil(saved.home.length / 12));
      if (dx < 0 && runtime.currentPage < totalPages - 1) {
        runtime.currentPage++;
        renderHome();
      } else if (dx > 0 && runtime.currentPage > 0) {
        runtime.currentPage--;
        renderHome();
      }
    });
  }

  window.addEventListener('resize', () => { if (runtime.connected) sendResize(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (runtime.connected && runtime.inStreamView) {
        sendControl({ cmd: 'request_keyframe' });
      } else if (!runtime.connected && saved.pairSecret) {
        transport.connectDirectP2P(saved.pairSecret);
      }
    }
  });
  window.addEventListener('online', () => {
    if (!runtime.connected && saved.pairSecret) transport.connectDirectP2P(saved.pairSecret);
  });
}

// Auto-connect priority: Mobile ?pair= -> ?phone=IP -> Same-origin APK (:8080/:8443) -> Zero-Config P2P -> QR/6-digit Pairing
const urlParams = new URLSearchParams(location.search);
const mobilePairCode = urlParams.get('pair');
const phoneParam = urlParams.get('phone');
const openEngineParam = urlParams.get('engine') === '1' || location.pathname.endsWith('/engine');

if (mobilePairCode && /^\d{6}$/.test(mobilePairCode.replace(/\D/g, ''))) {
  mountMobilePairScreen(mobilePairCode);
} else {
  widgets.onUpdate = renderWidgets;
  initVideoWorker();
  setupCanvasInput();
  setupSplitDivider();
  bindUi();

  if (phoneParam) {
    const wsUrl = normalizeLocalWs(phoneParam);
    saved.localUrl = wsUrl; persist();
    renderAll();
    transport.connectLocal(wsUrl);
  } else if (location.port === '8080' || location.port === '8443') {
    const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    renderAll();
    transport.connectLocal(`${wsProto}//${location.host}/stream`);
  } else if (saved.pairSecret) {
    renderAll();
    transport.connectDirectP2P(saved.pairSecret);
  } else {
    ensureZeroConfigPairing(false);
    renderAll();
  }

  if (openEngineParam) {
    setTimeout(() => engineStudio?.open(), 120);
  }

  widgets.refreshExternal();
  startBrowserGps();
  setInterval(renderWidgets, 30_000);

  mountLaptopTester({
    onResize: () => { if (runtime.connected) sendResize(); },
    onConnectLocal: (url) => { $('inputLocalUrl').value = url; transport.connectLocal(url); },
    onSimulatedDrive: ({ speedKmh, gear }) => {
      runtime.vehicle.gear = gear;
      runtime.trip.currentSpeed = speedKmh;
      runtime.trip.source = 'Симулятор ноутбука';
      engineSynth.setSpeed(speedKmh);
      renderTripPanel(); renderVehiclePanel(); renderWidgets();
    },
    onSimulatedTick: (kmh) => addTripStep(kmh / 3600, 1, kmh),
  });
}
