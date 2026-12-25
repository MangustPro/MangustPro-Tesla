/**
 * Subtle Collapsible Laptop Testing Bar (hidden into a tiny pill by default
 * so the Tesla Launcher looks 100% clean, full-bleed, and authentic).
 */

export function mountLaptopTester(hooks) {
  const isTeslaBrowser = /Tesla\//i.test(navigator.userAgent);
  const forceShow = new URLSearchParams(location.search).get('test') === '1';
  if (isTeslaBrowser && !forceShow) return null;

  const wrap = document.createElement('div');
  wrap.className = 'laptop-pill-wrap';
  wrap.innerHTML = `
    <button type="button" id="ltToggle" class="laptop-toggle">💻 Тест</button>
    <div id="ltPanel" class="laptop-bar" hidden>
      <select id="ltViewport" title="Екран Tesla">
        <option value="full">Повний екран</option>
        <option value="m3y">Tesla 3/Y (1280×800)</option>
        <option value="msx-h">Tesla S/X (1440×810)</option>
        <option value="msx-v">Tesla S/X Верт. (720×1150)</option>
      </select>
      <label style="display:flex;align-items:center;gap:6px">
        <input type="range" id="ltSpeed" min="0" max="180" value="0" style="width:84px" />
        <span id="ltSpeedVal" style="min-width:54px">0 км/год</span>
      </label>
      <button type="button" id="ltGear">P</button>
      <button type="button" id="ltUsb">USB :8080</button>
    </div>
  `;
  document.body.appendChild(wrap);

  const screen = document.getElementById('screen');
  const toggle = wrap.querySelector('#ltToggle');
  const panel = wrap.querySelector('#ltPanel');
  const vpSel = wrap.querySelector('#ltViewport');
  const speedRange = wrap.querySelector('#ltSpeed');
  const speedVal = wrap.querySelector('#ltSpeedVal');
  const gearBtn = wrap.querySelector('#ltGear');
  const usbBtn = wrap.querySelector('#ltUsb');

  let gear = 'P';
  toggle.onclick = () => { panel.hidden = !panel.hidden; };

  vpSel.addEventListener('change', () => {
    const v = vpSel.value;
    if (v === 'full') {
      Object.assign(screen.style, { width: '100vw', height: '100dvh', margin: '0', borderRadius: '0', border: 'none' });
    } else {
      const dims = { 'm3y': [1280, 800], 'msx-h': [1440, 810], 'msx-v': [720, 1150] }[v];
      const scale = Math.min((window.innerWidth - 24) / dims[0], (window.innerHeight - 60) / dims[1], 1);
      Object.assign(screen.style, {
        width: `${Math.round(dims[0] * scale)}px`,
        height: `${Math.round(dims[1] * scale)}px`,
        margin: '10px auto',
        borderRadius: '20px',
        border: '1px solid rgba(255,255,255,0.18)',
      });
    }
    hooks.onResize?.();
  });

  speedRange.addEventListener('input', () => {
    const kmh = Number(speedRange.value);
    speedVal.textContent = `${kmh} км/год`;
    gear = kmh > 0 ? 'D' : 'P';
    gearBtn.textContent = gear;
    hooks.onSimulatedDrive?.({ speedKmh: kmh, gear });
  });

  gearBtn.addEventListener('click', () => {
    gear = gear === 'P' ? 'D' : 'P';
    if (gear === 'P') { speedRange.value = '0'; speedVal.textContent = '0 км/год'; }
    gearBtn.textContent = gear;
    hooks.onSimulatedDrive?.({ speedKmh: Number(speedRange.value), gear });
  });

  usbBtn.addEventListener('click', () => hooks.onConnectLocal?.('ws://127.0.0.1:8080/stream'));

  const simTimer = setInterval(() => {
    const kmh = Number(speedRange.value);
    if (kmh > 0) hooks.onSimulatedTick?.(kmh);
  }, 1000);

  return { destroy: () => { clearInterval(simTimer); wrap.remove(); } };
}
