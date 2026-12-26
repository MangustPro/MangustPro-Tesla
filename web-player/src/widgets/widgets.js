/**
 * MangustPro 7 Frosted-Glass Widgets (Apple / Tesla Native Aesthetic)
 * Default visible set matches clean 3-card rail (Clock, Phone, Tesla 2x2)
 * while all 7 widgets (Clock, Phone, Trip A/B, Music, Tesla, Weather, NBU) can be enabled & resized.
 */

export const ALL_WIDGETS = [
  { id: 'clock', name: 'Годинник', defaultSize: 'compact' },
  { id: 'phone', name: 'Телефон', defaultSize: 'compact' },
  { id: 'tesla', name: 'Tesla (Керування)', defaultSize: 'tall' },
  { id: 'trip', name: 'Поїздка A/B', defaultSize: 'compact' },
  { id: 'music', name: 'Музика', defaultSize: 'compact' },
  { id: 'weather', name: 'Погода', defaultSize: 'compact' },
  { id: 'nbu', name: 'Курси НБУ', defaultSize: 'compact' },
];

const ICONS = {
  clock: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  phone: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M10 18h4"/></svg>',
  unlock: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 7.6-1.6"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  frunk: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 15h18l-1-4-5-1-3-4-5 2-4 3v4Z"/><circle cx="7.5" cy="16.5" r="1.5"/><circle cx="16.5" cy="16.5" r="1.5"/></svg>',
  trunk: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 17h14l1-5-2-4H6L4 12l1 5Z"/><path d="M8 8l1-3h6l1 3"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/></svg>',
  trip: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 18 9 6m6 0 5 12M12 7v2m0 4v2m0 4v1"/></svg>',
  music: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
  weather: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 18a4 4 0 1 1 .5-8 5 5 0 0 1 9.4-1.5A4.8 4.8 0 1 1 18 18Z"/></svg>',
  nbu: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/></svg>',
};

export class WidgetsController {
  #weather = { temp: '—', desc: 'Оновлення…' };
  #nbu = { usd: '—', eur: '—', pln: '—', updated: '' };
  #lastFetch = 0;

  async refreshExternal(lat = 50.4501, lon = 30.5234, force = false) {
    const now = Date.now();
    if (!force && now - this.#lastFetch < 10 * 60 * 1000) return;
    this.#lastFetch = now;

    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=temperature_2m,weather_code`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.current) {
          this.#weather = { temp: `${Math.round(d.current.temperature_2m)}°`, desc: weatherCodeUa(d.current.weather_code) };
          this.onUpdate?.();
        }
      }).catch(() => {});

    fetch('https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json')
      .then((r) => r.json())
      .then((list) => {
        if (!Array.isArray(list)) return;
        const find = (cc) => list.find((x) => x.cc === cc)?.rate;
        this.#nbu = {
          usd: find('USD')?.toFixed(2) || '—',
          eur: find('EUR')?.toFixed(2) || '—',
          pln: find('PLN')?.toFixed(2) || '—',
          updated: list[0]?.exchangedate || '',
        };
        this.onUpdate?.();
      }).catch(() => {});
  }

  render(container, configList, state, handlers) {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
    const dateStr = now.toLocaleDateString('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' });
    const bat = state.phoneBattery;

    container.innerHTML = configList
      .map((item) => {
        const sizeCls = item.size === 'tall' ? 'w-tall' : 'w-compact';
        switch (item.id) {
          case 'clock':
            return `<article class="w-card ${sizeCls}" data-widget="clock">
              <div class="w-head"><span>Годинник</span>${ICONS.clock}</div>
              <div>
                <div class="w-clock-time">${timeStr}</div>
                <div class="w-sub" style="margin-top:4px">${dateStr}</div>
              </div>
            </article>`;

          case 'phone':
            return `<article class="w-card ${sizeCls}" data-widget="phone">
              <div class="w-head"><span>Телефон</span>${ICONS.phone}</div>
              <div>
                <div class="w-value">${bat != null ? `${bat}%` : '—%'}</div>
                <div class="w-sub" style="margin-top:4px">${state.connected ? `Телефон підключено · ${state.fps || 0} FPS` : 'Не підключено'}</div>
                <div class="bat-track"><div class="bat-fill" style="width:${bat != null ? Math.max(4, Math.min(100, bat)) : 0}%"></div></div>
              </div>
            </article>`;

          case 'tesla':
            return `<article class="w-card w-tall w-tesla-hero" data-widget="tesla">
              <div class="w-head">
                <strong>Tesla</strong>
                <span class="tesla-bat-pill">${state.vehicle.batteryLevel != null ? `${state.vehicle.batteryLevel}%` : '—%'} · ${state.vehicle.rangeKm != null ? Math.round(state.vehicle.rangeKm) : '—'} км</span>
              </div>
              <div class="tesla-visual-grid">
                <div class="tesla-col">
                  <button type="button" class="tesla-tile-btn" data-wcmd="unlock">${ICONS.unlock}<span>Відімкн.</span></button>
                  <button type="button" class="tesla-tile-btn" data-wcmd="frunk">${ICONS.frunk}<span>Капот</span></button>
                </div>
                <div class="tesla-car-art" aria-hidden="true">
                  <svg viewBox="0 0 72 150" width="56" height="118" fill="none">
                    <defs>
                      <linearGradient id="tCarBody" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stop-color="#e5ecff" stop-opacity="0.92"/>
                        <stop offset="55%" stop-color="#94a3b8" stop-opacity="0.72"/>
                        <stop offset="100%" stop-color="#475569" stop-opacity="0.82"/>
                      </linearGradient>
                      <linearGradient id="tGlass" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#0f172a" stop-opacity="0.95"/>
                        <stop offset="100%" stop-color="#1e293b" stop-opacity="0.9"/>
                      </linearGradient>
                    </defs>
                    <rect x="12" y="8" width="48" height="134" rx="22" fill="url(#tCarBody)" stroke="rgba(255,255,255,0.4)" stroke-width="1.2"/>
                    <rect x="18" y="34" width="36" height="80" rx="14" fill="url(#tGlass)" stroke="rgba(148,163,184,0.35)" stroke-width="1"/>
                    <path d="M22 44 C30 39 42 39 50 44" stroke="rgba(255,255,255,0.28)" stroke-width="1.4" stroke-linecap="round"/>
                    <path d="M23 106 C31 110 41 110 49 106" stroke="rgba(255,255,255,0.2)" stroke-width="1.3" stroke-linecap="round"/>
                    <rect x="20" y="10" width="10" height="3" rx="1.5" fill="#fff" opacity="0.85"/>
                    <rect x="42" y="10" width="10" height="3" rx="1.5" fill="#fff" opacity="0.85"/>
                    <rect x="20" y="137" width="11" height="2.8" rx="1.4" fill="#ef4444" opacity="0.9"/>
                    <rect x="41" y="137" width="11" height="2.8" rx="1.4" fill="#ef4444" opacity="0.9"/>
                  </svg>
                </div>
                <div class="tesla-col">
                  <button type="button" class="tesla-tile-btn" data-wcmd="lock">${ICONS.lock}<span>Замкн.</span></button>
                  <button type="button" class="tesla-tile-btn" data-wcmd="trunk">${ICONS.trunk}<span>Багажн.</span></button>
                </div>
              </div>
              <div class="w-foot">Захищений доступ · PIN · Режим ${state.vehicle.gear || 'P'}</div>
            </article>`;

          case 'trip':
            return `<article class="w-card ${sizeCls}" data-widget="trip">
              <div class="w-head"><span>Поїздка ${state.trip.slot}</span>${ICONS.trip}</div>
              <div>
                <div class="w-value">${state.trip.distanceKm.toFixed(1)} км</div>
                <div class="w-sub" style="margin-top:4px">${formatDuration(state.trip.movingSec)} · ${Math.round(state.trip.avgSpeed)} км/год</div>
              </div>
            </article>`;

          case 'music':
            return `<article class="w-card ${sizeCls}" data-widget="music">
              <div class="w-head"><span>Музика</span>${ICONS.music}</div>
              <div>
                <div class="w-value" style="font-size:20px">${escapeHtml(state.media.title || 'Твій саундтрек')}</div>
                <div class="w-sub" style="margin-top:4px">${escapeHtml(state.media.artist || 'Відкрити музику')}</div>
              </div>
            </article>`;

          case 'weather':
            return `<article class="w-card ${sizeCls}" data-widget="weather">
              <div class="w-head"><span>Погода</span>${ICONS.weather}</div>
              <div>
                <div class="w-value">${this.#weather.temp}</div>
                <div class="w-sub" style="margin-top:4px">${this.#weather.desc}</div>
              </div>
            </article>`;

          case 'nbu':
            return `<article class="w-card ${sizeCls}" data-widget="nbu">
              <div class="w-head"><span>Курси НБУ</span>${ICONS.nbu}</div>
              <div style="display:flex;gap:14px;font-size:16px;font-weight:600">
                <span>$ ${this.#nbu.usd}</span>
                <span>€ ${this.#nbu.eur}</span>
                <span>zł ${this.#nbu.pln}</span>
              </div>
              <div class="w-sub">НБУ · ${this.#nbu.updated || 'сьогодні'}</div>
            </article>`;

          default:
            return '';
        }
      })
      .join('');

    container.querySelectorAll('[data-wcmd]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        handlers.onVehicleCommand(btn.dataset.wcmd);
      });
    });

    container.querySelectorAll('[data-widget]').forEach((card) => {
      card.addEventListener('click', () => handlers.onWidgetClick(card.dataset.widget));
    });
  }
}

function weatherCodeUa(code) {
  if (code === 0) return 'Ясно';
  if (code <= 3) return 'Хмарно з проясн.';
  if (code <= 48) return 'Туман';
  if (code <= 67) return 'Дощ';
  if (code <= 77) return 'Сніг';
  if (code <= 82) return 'Злива';
  return 'Гроза';
}
function formatDuration(sec) {
  const m = Math.floor(sec / 60);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}г ${String(m % 60).padStart(2, '0')}хв` : `${m} хв`;
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
