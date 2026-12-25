/**
 * MangustPro Web Player — Clean Tesla-Native Launcher & Stream Controller
 */

import {
  resizePacket, touchDownPacket, touchUpPacket, touchMovePacket,
  androidKeyPacket, mapDomKeyToAndroid, textCommitPacket, locationPacket, controlJsonPacket,
} from './player/protocol.js';
import { MangustAudio } from './player/audio.js';
import { MangustTransport } from './player/transport.js';
import { EngineSoundSynth } from './tools/engine-synth.js';
import { ALL_WIDGETS, WidgetsController } from './widgets/widgets.js';
import { mountLaptopTester } from './tools/laptop-tester.js';

const $ = (id) => document.getElementById(id);

// Crisp vector SVG app icons (Apple / Tesla style, zero fuzzy emoji boxes!)
const VECTOR_ICONS = {
  'com.google.android.apps.maps': `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#2d4f3c"/><path d="M0 16 L64 48 L64 64 L0 64 Z" fill="#4f825b"/><path d="M18 0 L48 64" stroke="#f7cf52" stroke-width="7"/><path d="M0 44 L64 16" stroke="#e2e8f0" stroke-width="5"/><circle cx="34" cy="28" r="9" fill="#3b82f6" stroke="#fff" stroke-width="3"/></svg>`,
  'com.google.android.apps.youtube.music': `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#2b1b26"/><path d="M26 42V20l18-4v22" fill="none" stroke="#ff6b8b" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="21" cy="43" r="6" fill="#ff6b8b"/><circle cx="39" cy="39" r="6" fill="#ff6b8b"/></svg>`,
  'com.spotify.music': `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#4ade80"/><path d="M18 25c9-2.8 19-2.4 28 1.4M20 33c7.5-2.2 16-1.8 23.5 1.4M22 40.5c6-1.6 13-1.2 19 1.3" fill="none" stroke="#0d1712" stroke-width="3.6" stroke-linecap="round"/></svg>`,
  'com.google.android.youtube': `<svg viewBox="0 0 64 64"><rect x="6" y="14" width="52" height="36" rx="11" fill="#ef5350"/><polygon points="27,24 27,40 42,32" fill="#fff"/></svg>`,
  'com.android.chrome': `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="27" fill="#3b82f6" stroke="#dbeafe" stroke-width="2.5"/><polygon points="43,21 35,35 21,43 29,29" fill="#f87171"/><polygon points="21,43 29,29 35,35" fill="#fff"/></svg>`,
  'com.waze': `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#38bdf8"/><path d="M18 37c0-10 7-17 16-17s16 7 16 15c0 8-5 13-15 13H22c-3 0-4-4-4-11Z" fill="#fff"/><circle cx="28" cy="32" r="2.6" fill="#0f172a"/><circle cx="39" cy="32" r="2.6" fill="#0f172a"/><path d="M29 38c2 2 6 2 8 0" stroke="#0f172a" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>`,
  'org.telegram.messenger': `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#38bdf8"/><path d="M16 32l29-12-5 26-10-8-6 5v-9l16-10-20 8z" fill="#fff"/></svg>`,
  'com.android.dialer': `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#213a2c"/><path d="M22 18c-3 3-3 11 4 19s15 10 19 7l3-4-7-5-3 3c-4-2-8-6-10-10l3-3-5-7-4 0Z" fill="#86efac"/></svg>`,
  'com.google.android.apps.messaging': `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#213a2c"/><path d="M14 29c0-9 8-15 18-15s18 6 18 15-8 15-18 15c-2.6 0-5-.4-7.2-1.2L15 48l2.5-8.2C15.3 37 14 33.2 14 29Z" fill="#86efac"/></svg>`,
  'com.google.android.apps.bard': `<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#282347"/><path d="M32 10c2 13 9 20 22 22-13 2-20 9-22 22-2-13-9-20-22-22 13-2 20-9 22-22Z" fill="#a78bfa"/></svg>`,
  'com.google.android.calendar': `<svg viewBox="0 0 64 64"><rect x="10" y="10" width="44" height="44" rx="11" fill="#e5e7eb"/><path d="M10 21a11 11 0 0 1 11-11h22a11 11 0 0 1 11 11v4H10v-4Z" fill="#f87171"/><text x="32" y="45" text-anchor="middle" fill="#1e293b" font-size="22" font-weight="700" font-family="-apple-system,sans-serif">25</text></svg>`,
  'com.google.android.keep': `<svg viewBox="0 0 64 64"><rect x="12" y="10" width="40" height="44" rx="9" fill="#fde68a"/><rect x="12" y="10" width="40" height="10" rx="4" fill="#f59e0b"/><path d="M20 29h24M20 37h24M20 45h15" stroke="#78350f" stroke-width="3" stroke-linecap="round"/></svg>`,
};

const STORAGE_KEY = 'mangustpro_player_state_v2';
const defaultState = {
  widgets: [
    { id: 'clock', size: 'compact' },
    { id: 'phone', size: 'compact' },
    { id: 'tesla', size: 'tall' },
  ],
  home: [
    'com.google.android.apps.maps',
    'com.google.android.apps.youtube.music',
    'com.spotify.music',
    'com.google.android.youtube',
    'com.android.chrome',
    'com.waze',
    'com.google.android.calendar',
    'pair_maps_music',
    'com.google.android.keep',
    'com.android.dialer',
    'com.google.android.apps.messaging',
    'org.telegram.messenger',
  ],
  favorites: ['com.waze', 'com.google.android.apps.youtube.music'],
  pairs: [
    { id: 'pair_maps_music', first: 'com.google.android.apps.maps', second: 'com.google.android.apps.youtube.music', ratio: 0.6 },
  ],
  localUrl: 'ws://192.168.43.1:8080/stream',
  cloudUrl: 'http://127.0.0.1:8787',
  wallTheme: 'aurora',
  wallpaper: '',
  teslaPin: '0000',
};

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
  fps: 0,
  videoWidth: 1280,
  videoHeight: 720,
  phoneBattery: 86,
  phoneCharging: false,
  apps: [
    { id: 'com.google.android.apps.maps', name: 'Карти' },
    { id: 'com.google.android.apps.youtube.music', name: 'Музика' },
    { id: 'com.spotify.music', name: 'Spotify' },
    { id: 'com.google.android.youtube', name: 'YouTube' },
    { id: 'com.android.chrome', name: 'Браузер' },
    { id: 'com.waze', name: 'Waze' },
    { id: 'com.google.android.calendar', name: 'Календар' },
    { id: 'com.google.android.keep', name: 'Нотатки' },
    { id: 'com.android.dialer', name: 'Телефон' },
    { id: 'com.google.android.apps.messaging', name: 'Повідомлення' },
    { id: 'org.telegram.messenger', name: 'Telegram' },
    { id: 'com.google.android.apps.bard', name: 'Gemini Live' },
  ],
  tasks: [],
  notifications: [],
  media: { title: '', artist: '', art: '', playing: false },
  trip: { slot: 'A', distanceKm: 0, movingSec: 0, avgSpeed: 0, currentSpeed: 0, source: 'Браузер' },
  trips: { A: { distanceKm: 0, movingSec: 0 }, B: { distanceKm: 0, movingSec: 0 } },
  vehicle: {
    gear: 'P',
    locked: true,
    batteryLevel: 78,
    rangeKm: 362,
    capacityKwh: 74.2,
    voltage: 381.4,
    tempC: 24.5,
    powerKw: 0.0,
    history: [82, 81, 80, 79, 78],
  },
  activeSplit: null,
};

const audio = new MangustAudio();
const engineSynth = new EngineSoundSynth();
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
    $('localStatus').textContent = text;
    $('statusWifiLabel').textContent = state === 'online' ? 'Wi-Fi' : 'Офлайн';
  },
  onOpen() {
    runtime.connected = true;
    sendResize();
    sendControl({ cmd: 'hello', client: 'MangustPro-WebPlayer', version: '1.0.0' });
    showToast('Підключено до MangustPro Android');
    renderAll();
  },
  onClose() {
    runtime.connected = false;
    setStreamView(false);
    renderAll();
  },
  onPacket(pkt) {
    if (pkt.type === 'video-config') {
      runtime.videoWidth = pkt.width;
      runtime.videoHeight = pkt.height;
      videoWorker?.postMessage({ type: 'config', codec: pkt.codec, width: pkt.width, height: pkt.height, data: pkt.data });
    } else if (pkt.type === 'video-key' || pkt.type === 'video-delta') {
      videoWorker?.postMessage({ type: 'frame', isKey: pkt.type === 'video-key', timestampUs: pkt.timestampUs, data: pkt.data });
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

function handleServerJson(msg) {
  if (!msg || !msg.type) return;
  switch (msg.type) {
    case 'apps':
      if (Array.isArray(msg.items) && msg.items.length > 0) {
        runtime.apps = msg.items;
        renderHome();
        renderApps();
      }
      break;
    case 'tasks':
      runtime.tasks = msg.items || [];
      renderTasks();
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
    case 'vehicle_result':
      $('vehicleCmdStatus').textContent = msg.message || (msg.ok ? 'Команду виконано' : 'Помилка');
      showToast($('vehicleCmdStatus').textContent);
      break;
    case 'split_state':
      runtime.activeSplit = msg.active ? { ratio: msg.ratio || 0.5 } : null;
      updateSplitDivider();
      break;
    case 'voice_status':
      $('voiceStatus').textContent = msg.text || '';
      break;
  }
}

let toastTimer;
function showToast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
}

function setStreamView(active) {
  runtime.inStreamView = active;
  document.body.classList.toggle('mode-stream', active);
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
  const div = $('splitDivider');
  if (runtime.inStreamView && runtime.activeSplit) {
    div.hidden = false;
    div.style.left = `${Math.round(runtime.activeSplit.ratio * 100)}%`;
  } else div.hidden = true;
}

function setupSplitDivider() {
  const div = $('splitDivider');
  let dragging = false;
  div.addEventListener('pointerdown', (e) => { dragging = true; div.setPointerCapture(e.pointerId); });
  div.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const rect = $('screen').getBoundingClientRect();
    const ratio = Math.max(0.25, Math.min(0.75, (e.clientX - rect.left) / rect.width));
    runtime.activeSplit = { ratio };
    div.style.left = `${Math.round(ratio * 100)}%`;
  });
  div.addEventListener('pointerup', () => {
    if (!dragging) return;
    dragging = false;
    sendControl({ cmd: 'split_resize', ratio: runtime.activeSplit?.ratio || 0.5 });
  });
}

// --- Icons & Launcher ---
function findApp(id) { return runtime.apps.find((a) => a.id === id); }
function findPair(id) { return saved.pairs.find((p) => p.id === id); }

function glyphHtml(app) {
  if (app?.icon) return `<div class="app-glyph"><img src="data:image/webp;base64,${app.icon}" alt="" /></div>`;
  if (app && VECTOR_ICONS[app.id]) return `<div class="app-glyph">${VECTOR_ICONS[app.id]}</div>`;
  const letter = (app?.name || '?').slice(0, 2).toUpperCase();
  return `<div class="app-glyph"><svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#334155"/><text x="32" y="40" text-anchor="middle" fill="#fff" font-size="22" font-weight="700" font-family="-apple-system,sans-serif">${letter}</text></svg></div>`;
}

function launchShortcut(id) {
  closeAppDrawer();
  const pair = findPair(id);
  if (pair) {
    runtime.activeSplit = { ratio: pair.ratio || 0.55 };
    if (runtime.connected) {
      sendControl({ cmd: 'launch_pair', first: pair.first, second: pair.second, ratio: pair.ratio || 0.55 });
      setStreamView(true);
    } else {
      showToast(`Пара: ${findApp(pair.first)?.name} + ${findApp(pair.second)?.name} — підключіть Android`);
    }
    return;
  }
  runtime.activeSplit = null;
  if (runtime.connected) {
    sendControl({ cmd: 'launch_app', package: id });
    setStreamView(true);
  } else {
    showToast(`${findApp(id)?.name || id} — підключіть Android для запуску`);
  }
}

function renderWidgets() {
  widgets.render($('widgetsGrid'), saved.widgets, runtime, {
    onVehicleCommand: (cmd) => executeVehicleCommand(cmd),
    onWidgetClick: (id) => {
      if (id === 'trip') openDrivePanel('trip');
      else if (id === 'tesla') openDrivePanel('vehicle');
      else if (id === 'phone') openAppDrawer('connect');
      else if (id === 'music') launchShortcut('com.google.android.apps.youtube.music');
    },
  });
}

function renderHome() {
  const perPage = 12;
  const totalPages = Math.max(2, Math.ceil(saved.home.length / perPage));
  if (runtime.currentPage >= totalPages) runtime.currentPage = totalPages - 1;

  $('pageDots').innerHTML = Array.from({ length: totalPages }, (_, i) =>
    `<button type="button" class="page-dot ${i === runtime.currentPage ? 'active' : ''}" data-page="${i}" aria-label="Сторінка ${i + 1}"></button>`
  ).join('');
  $('pageDots').querySelectorAll('[data-page]').forEach((b) =>
    b.addEventListener('click', () => { runtime.currentPage = Number(b.dataset.page); renderHome(); })
  );

  const slice = saved.home.slice(runtime.currentPage * perPage, (runtime.currentPage + 1) * perPage);
  const grid = $('homeGrid');
  grid.innerHTML = slice.map((id) => {
    const pair = findPair(id);
    if (pair) {
      const a1 = findApp(pair.first);
      const a2 = findApp(pair.second);
      return `<div class="app-icon-tile" data-launch="${id}">
        ${runtime.editHome ? `<button type="button" class="tile-remove" data-unpin="${id}">×</button>` : ''}
        <div class="pair-glyph">${glyphHtml(a1)}${glyphHtml(a2)}</div>
        <span class="app-label">${a1?.name || 'App'} + ${a2?.name || 'App'}</span>
      </div>`;
    }
    const app = findApp(id);
    return `<div class="app-icon-tile" data-launch="${id}">
      ${runtime.editHome ? `<button type="button" class="tile-remove" data-unpin="${id}">×</button>` : ''}
      ${glyphHtml(app)}
      <span class="app-label">${app?.name || id}</span>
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
  const q = filter.trim().toLowerCase();
  const list = runtime.apps.filter((a) => !q || a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q));
  const grid = $('appsGrid');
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
  grid.innerHTML = runtime.tasks.map((t) => `
    <article class="task-card">
      <div class="task-head"><strong>${t.label || t.package}</strong>
        <button type="button" class="glass-btn danger" style="height:32px;padding:0 12px" data-kill="${t.taskId}">Закрити</button>
      </div>
      <button type="button" class="glass-btn accent" data-focus="${t.taskId}">Перейти</button>
    </article>
  `).join('');
  grid.querySelectorAll('[data-focus]').forEach((b) =>
    b.addEventListener('click', () => { closeAppDrawer(); sendControl({ cmd: 'focus_task', taskId: Number(b.dataset.focus) }); setStreamView(true); })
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
  document.querySelectorAll('.dtab').forEach((b) => b.classList.toggle('active', b.dataset.dtab === tab));
  ['apps', 'tasks', 'connect', 'customize'].forEach((name) => {
    $(`dpanel${name[0].toUpperCase() + name.slice(1)}`).hidden = name !== tab;
  });
}
function closeAppDrawer() { $('appDrawerOverlay').hidden = true; }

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
  $('edgeFavorites').innerHTML = saved.favorites.slice(0, 4).map((id) => {
    const app = findApp(id);
    return `<button type="button" class="glass-btn" style="height:36px;font-size:11px;padding:0 6px" data-efav="${id}">${app?.name?.slice(0, 8) || id}</button>`;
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
  $('batRange').textContent = `${v.rangeKm ?? '—'} км`;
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

function openPairModal() {
  const dlg = $('modalDialog');
  const opts = runtime.apps.map((a) => `<option value="${a.id}">${a.name}</option>`).join('');
  dlg.innerHTML = `
    <h3 style="margin:0 0 12px">Створити пару застосунків</h3>
    <label class="field"><span>Лівий застосунок</span><select id="pairFirst">${opts}</select></label>
    <label class="field" style="margin-top:10px"><span>Правий застосунок</span><select id="pairSecond">${opts}</select></label>
    <div class="row-actions" style="margin-top:16px;justify-content:flex-end">
      <button type="button" class="glass-btn" id="pairCancel">Скасувати</button>
      <button type="button" class="glass-btn accent" id="pairSave">Додати на екран</button>
    </div>`;
  dlg.showModal();
  dlg.querySelector('#pairSecond').selectedIndex = 1;
  dlg.querySelector('#pairCancel').onclick = () => dlg.close();
  dlg.querySelector('#pairSave').onclick = () => {
    const first = dlg.querySelector('#pairFirst').value;
    const second = dlg.querySelector('#pairSecond').value;
    if (first === second) return showToast('Оберіть два різних застосунки');
    const id = `pair_${Date.now()}`;
    saved.pairs.push({ id, first, second, ratio: 0.55 });
    saved.home.push(id);
    persist();
    renderHome();
    dlg.close();
    showToast('Пару застосунків додано');
  };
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
    drawPseudoQr($('cloudQrCanvas'), `${baseUrl}/cloud?code=${data.code}`);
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

function drawPseudoQr(canvas, text) {
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#090b10';
  const n = 21, cell = Math.floor(canvas.width / n);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  const finder = (gx, gy) => {
    ctx.fillRect(gx * cell, gy * cell, 7 * cell, 7 * cell);
    ctx.fillStyle = '#fff'; ctx.fillRect((gx + 1) * cell, (gy + 1) * cell, 5 * cell, 5 * cell);
    ctx.fillStyle = '#090b10'; ctx.fillRect((gx + 2) * cell, (gy + 2) * cell, 3 * cell, 3 * cell);
  };
  finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if ((x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9)) continue;
    hash = Math.imul(hash ^ (x * 31 + y * 17), 16777619);
    if (hash & 1) ctx.fillRect(x * cell, y * cell, cell, cell);
  }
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
  renderApps($('appSearch')?.value || '');
  renderTasks();
  renderNotifications();
  renderTripPanel();
  renderVehiclePanel();
}

function bindUi() {
  $('inputLocalUrl').value = saved.localUrl;
  $('inputCloudUrl').value = saved.cloudUrl;
  $('statusBatLabel').textContent = `${runtime.phoneBattery}%`;

  $('btnBrandMenu').onclick = () => openAppDrawer('connect');
  $('btnConnStatus').onclick = () => openAppDrawer('connect');
  $('btnShadeHandle').onclick = () => openDrivePanel('notifications');
  $('btnOpenDrawer').onclick = () => openAppDrawer('apps');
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

  const normalizeLocalWs = (raw) => {
    const val = raw.trim();
    if (!val) return '';
    if (/^wss?:\/\//i.test(val)) return val;
    const host = val.replace(/^https?:\/\//i, '').split('/')[0].split(':')[0];
    return location.protocol === 'https:' ? `wss://${host}:8443/stream` : `ws://${host}:8080/stream`;
  };
  const extractHost = (raw) => raw.trim().replace(/^(https?|wss?):\/\//i, '').split('/')[0].split(':')[0] || '192.168.43.1';

  $('btnConnectLocal').onclick = () => {
    const raw = $('inputLocalUrl').value.trim();
    if (!raw) return;
    const url = normalizeLocalWs(raw);
    $('inputLocalUrl').value = url;
    saved.localUrl = url; persist();
    transport.connectLocal(url);
  };
  $('btnTrustCert').onclick = () => {
    const host = extractHost($('inputLocalUrl').value);
    window.open(`https://${host}:8443/`, '_blank');
    showToast(`Підтвердіть локальний сертифікат на https://${host}:8443 та поверніться сюди`);
  };
  $('btnOpenDirectHttp').onclick = () => {
    const host = extractHost($('inputLocalUrl').value);
    window.location.href = `http://${host}:8080/`;
  };
  $('btnAutoDiscover').onclick = () => transport.autoDiscover();
  $('btnStartCloudPair').onclick = startCloudPairing;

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

  $('engineChoices').addEventListener('change', (e) => {
    const mode = e.target.value;
    engineSynth.setMode(mode);
    $('btnEnginePreview').disabled = mode === 'off';
    $('engineStatus').textContent = mode === 'off' ? 'Звук вимкнено.' : `Активний тембр: ${mode.toUpperCase()}`;
  });
  $('engineVolume').oninput = (e) => engineSynth.setVolume(Number(e.target.value));
  $('btnEnginePreview').onclick = () => engineSynth.previewRev();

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
  $('btnCarKeyboardSend').onclick = () => {
    const val = $('carKeyboardInput').value;
    if (!val) return;
    transport.sendBinary(textCommitPacket(val));
    $('carKeyboardInput').value = '';
    showToast('Текст передано на Android');
  };
  document.querySelectorAll('[data-key]').forEach((btn) => btn.addEventListener('click', () => {
    const kc = mapDomKeyToAndroid(btn.dataset.key);
    if (kc) transport.sendBinary(androidKeyPacket(2, kc));
  }));
  document.querySelectorAll('[data-media]').forEach((btn) => btn.addEventListener('click', () => {
    const map = { prev: 88, playpause: 85, next: 87 };
    transport.sendBinary(androidKeyPacket(2, map[btn.dataset.media]));
  }));

  window.addEventListener('resize', () => { if (runtime.connected) sendResize(); });
}

widgets.onUpdate = renderWidgets;
initVideoWorker();
setupCanvasInput();
setupSplitDivider();
bindUi();
renderAll();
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

if (location.port === '8080' || location.port === '8443') {
  const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  transport.connectLocal(`${wsProto}//${location.host}/stream`);
}
