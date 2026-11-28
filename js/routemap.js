/*
 * Карта маршрутів на «Панелі»: темна Україна з областями, дуги маршрутів, де стоять машини.
 * Без сторонніх картографічних сервісів — малюється з js/ua-geo.js у звичайний SVG.
 *
 *   RouteMap.findCity('Kiev')            → { name: 'Київ', lat, lng } або null
 *   RouteMap.parseRoute('Київ → Львів')  → ['Київ', 'Львів']
 *   RouteMap.render(container, data, opts) → { unknown: [назви, яких немає в довіднику] }
 *     data = { routes: [{ stops: ['Київ','Львів'], trips: 3, freight: 180000, profit: 28568 }],
 *              cars: [{ plate: 'AA1234BB', city: 'Київ', note: 'на базі · вільна', busy: false }],
 *              base: 'Київ' }
 *     opts = { pad: { top, right, bottom, left } — місце під панелями поверх карти (px), attribution: true }
 *   RouteMap.destroy(container)
 *
 * Усі тексти з даних користувача вставляються через textContent — без innerHTML.
 */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const G = () => window.UA_GEO;
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 });
  const UA_BOX = [22.1, 44.35, 40.25, 52.4]; // lon/lat межі України
  const state = new WeakMap();
  let uid = 0;

  // ---------- Пошук міст ----------
  function norm(s) {
    let t = String(s == null ? '' : s).toLowerCase();
    t = t.split(',')[0];                       // «Львів, Львівська обл.»
    t = t.replace(/\([^)]*\)/g, ' ');           // «Київ (склад)»
    t = t.replace(/^\s*(м\.|г\.|с\.|смт\.?|місто|город|село|м |г |с )\s*/u, '');
    t = t.replace(/ё/g, 'е');
    t = t.normalize('NFD').replace(/[̀-ͯ]/g, ''); // діакритика (й/ї теж — однаково з обох боків)
    t = t.replace(/[\u02BC\u2019\u2018'`\u00B4]/g, ''); // апострофи (ʼ у Unicode — «літера», тому окремо)
    t = t.replace(/[^\p{L}]/gu, '');           // дефіси, пробіли, крапки
    return t;
  }
  let index = null;
  function buildIndex() {
    index = new Map();
    const add = (k, c) => { if (k && !index.has(k)) index.set(k, c); };
    for (const c of (G() && G().cities) || []) {
      const city = { name: c.n, lat: c.la, lng: c.lo };
      add(norm(c.n), city);
      if (c.a) c.a.split('|').forEach((a) => add(norm(a), city));
    }
  }
  function findCity(name) {
    if (!index) buildIndex();
    const k = norm(name);
    if (!k) return null;
    const c = index.get(k);
    return c ? { name: c.name, lat: c.lat, lng: c.lng } : null;
  }
  function parseRoute(str) {
    const s = String(str == null ? '' : str);
    return s
      .split(/\s*(?:→|->|=>|⟶|—|–|>|\/|;|\|)\s*|\s+-\s+/u)
      .map((x) => x.trim())
      .filter(Boolean);
  }

  // ---------- Допоміжне ----------
  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    if (attrs) for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function txt(parent, text, attrs) {
    const t = el('text', attrs, parent);
    t.textContent = String(text);
    return t;
  }
  function plural(n, one, few, many) {
    const a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b === 1) return one;
    if (b >= 2 && b <= 4) return few;
    return many;
  }
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  function injectStyle() {
    if (document.getElementById('rm-style')) return;
    const st = document.createElement('style');
    st.id = 'rm-style';
    st.textContent = `
.rm-root { position: relative; overflow: hidden; background: var(--rm-sea, #0c1016); }
.rm-root > svg.rm-svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; font-family: inherit; }
.rm-country { fill: rgb(255 255 255 / .028); stroke: rgb(255 255 255 / .075); stroke-width: .7; stroke-linejoin: round; }
.rm-country-name { fill: rgb(255 255 255 / .2); font-size: 11px; font-weight: 600; letter-spacing: .14em; pointer-events: none; }
.rm-ua { fill: var(--rm-land, #18202a); stroke: rgb(255 255 255 / .28); stroke-width: 1.1; stroke-linejoin: round; }
.rm-ua-glow { fill: none; stroke: var(--route, #e76624); stroke-opacity: .07; stroke-width: 10; stroke-linejoin: round; }
.rm-oblast { fill: none; stroke: rgb(255 255 255 / .075); stroke-width: .7; stroke-linejoin: round; }
.rm-route-glow { fill: none; stroke: var(--route, #e76624); stroke-linecap: round; }
.rm-route { fill: none; stroke: var(--route-hi, #ff8a4f); stroke-linecap: round; }
.rm-route-hit { fill: none; stroke: transparent; stroke-linecap: round; cursor: default; }
.rm-route-hit:hover + .rm-route, .rm-seg:hover .rm-route { stroke: #ffb08a; }
.rm-draw { stroke-dasharray: 1; stroke-dashoffset: 1; animation: rm-draw 1.3s cubic-bezier(.3,.7,.2,1) .15s forwards; }
@keyframes rm-draw { to { stroke-dashoffset: 0; } }
.rm-chip rect { fill: rgb(11 15 20 / .9); stroke: rgb(231 102 36 / .55); stroke-width: 1; }
.rm-chip text { fill: var(--text, #e8edf2); font-size: 11.5px; font-weight: 600; }
.rm-chip .rm-chip-sum { fill: #ffb08a; font-weight: 700; }
.rm-city circle.rm-dot { fill: var(--text, #e8edf2); }
.rm-city circle.rm-halo { fill: rgb(232 237 242 / .14); }
.rm-city.is-base circle.rm-dot { fill: var(--route, #e76624); }
.rm-city.is-base circle.rm-halo { fill: var(--route, #e76624); fill-opacity: .22; }
.rm-city text { fill: #cfd7df; font-size: 12px; font-weight: 600; paint-order: stroke; stroke: rgb(8 11 15 / .85); stroke-width: 3px; stroke-linejoin: round; }
.rm-city.is-base text .rm-base { fill: #ffb08a; }
.rm-car .rm-plate { fill: #f6f5f0; stroke: #10151b; stroke-width: 1.5; }
.rm-car .rm-ua-strip { fill: #0057b8; }
.rm-car .rm-ua-txt { fill: #ffd500; font-size: 6.5px; font-weight: 700; }
.rm-car .rm-plate-txt { fill: #10151b; font-size: 12px; font-weight: 700; letter-spacing: .06em; }
.rm-car .rm-note rect { fill: rgb(11 15 20 / .88); }
.rm-car .rm-note text { fill: var(--muted, #8d9aa8); font-size: 10.5px; font-weight: 600; }
.rm-car.is-busy .rm-note text { fill: #9fd0ff; }
.rm-car .rm-shadow { fill: rgb(0 0 0 / .45); filter: blur(4px); }
.rm-attr { fill: rgb(255 255 255 / .28); font-size: 9.5px; }
@media (prefers-reduced-motion: reduce) { .rm-draw { animation: none; stroke-dashoffset: 0; } }
`;
    document.head.appendChild(st);
  }

  // ---------- Рендер ----------
  function render(container, data, opts) {
    if (!container) return { unknown: [] };
    injectStyle();
    container.classList.add('rm-root');
    let s = state.get(container);
    if (!s) { s = { drawn: false }; state.set(container, s); }
    s.data = data || {};
    s.opts = opts || {};
    if (!s.ro && typeof ResizeObserver !== 'undefined') {
      let raf = 0, lastW = 0, lastH = 0;
      s.ro = new ResizeObserver(() => {
        const w = container.clientWidth, h = container.clientHeight;
        if (w === lastW && h === lastH) return;
        lastW = w; lastH = h;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => draw(container, s));
      });
      s.ro.observe(container);
    }
    return draw(container, s);
  }

  function destroy(container) {
    const s = state.get(container);
    if (s && s.ro) s.ro.disconnect();
    state.delete(container);
    const svg = container && container.querySelector(':scope > svg.rm-svg');
    if (svg) svg.remove();
  }

  function draw(container, s) {
    const data = s.data, opts = s.opts;
    const unknown = [];
    const seenUnknown = new Set();
    const resolve = (name) => {
      const c = findCity(name);
      if (!c && name && !seenUnknown.has(String(name))) { seenUnknown.add(String(name)); unknown.push(String(name)); }
      return c;
    };

    // Відрізки маршрутів: об'єднуємо однакові пари міст (в обидва боки)
    const segs = new Map();
    for (const r of data.routes || []) {
      const stops = (Array.isArray(r.stops) ? r.stops : parseRoute(r.route)).map(resolve);
      for (let i = 0; i < stops.length - 1; i++) {
        const a = stops[i], b = stops[i + 1];
        if (!a || !b || a.name === b.name) continue;
        const [p, q] = a.name < b.name ? [a, b] : [b, a];
        const k = p.name + '|' + q.name;
        const sg = segs.get(k) || { a, b, trips: 0, freight: 0, profit: 0 };
        sg.trips += Number(r.trips) || 0;
        sg.freight += Number(r.freight) || 0;
        sg.profit += Number(r.profit) || 0;
        segs.set(k, sg);
      }
    }
    const cars = [];
    for (const c of data.cars || []) {
      const city = resolve(c.city);
      if (city) cars.push({ ...c, at: city });
    }
    const base = data.base ? findCity(data.base) : null;

    const W = container.clientWidth, H = container.clientHeight;
    const old = container.querySelector(':scope > svg.rm-svg');
    if (!W || !H) { return { unknown }; }

    // ---------- Видима область ----------
    let pad = Object.assign({ top: 16, right: 16, bottom: 16, left: 16 }, opts.pad || {});
    // якщо панелі з'їдають майже все — зменшуємо відступи пропорційно
    const minW = W * 0.4, minH = H * 0.4;
    if (W - pad.left - pad.right < minW) { const k = (W - minW) / Math.max(1, pad.left + pad.right); pad.left *= k; pad.right *= k; }
    if (H - pad.top - pad.bottom < minH) { const k = (H - minH) / Math.max(1, pad.top + pad.bottom); pad.top *= k; pad.bottom *= k; }

    let box = [UA_BOX[0] - 0.5, UA_BOX[1] - 0.35, UA_BOX[2] + 0.5, UA_BOX[3] + 0.35]; // Україна з невеликим запасом
    const extend = (lng, lat) => { box[0] = Math.min(box[0], lng); box[2] = Math.max(box[2], lng); box[1] = Math.min(box[1], lat); box[3] = Math.max(box[3], lat); };
    const pts = [];
    segs.forEach((sg) => { pts.push(sg.a, sg.b); });
    cars.forEach((c) => pts.push(c.at));
    if (base) pts.push(base);
    pts.forEach((p) => extend(p.lng, p.lat));
    if (box[0] < UA_BOX[0] - 0.5 || box[2] > UA_BOX[2] + 0.5 || box[1] < UA_BOX[1] - 0.35 || box[3] > UA_BOX[3] + 0.35) {
      // маршрути за кордон — запас довкола
      const mx = (box[2] - box[0]) * 0.06, my = (box[3] - box[1]) * 0.08;
      box = [box[0] - mx, box[1] - my, box[2] + mx, box[3] + my];
    }
    const lat0 = (box[1] + box[3]) / 2;
    const cosL = Math.cos(lat0 * Math.PI / 180);
    const iw = W - pad.left - pad.right, ih = H - pad.top - pad.bottom;
    const k = Math.min(iw / ((box[2] - box[0]) * cosL), ih / (box[3] - box[1]));
    const cx = pad.left + iw / 2, cy = pad.top + ih / 2;
    const mlng = (box[0] + box[2]) / 2, mlat = (box[1] + box[3]) / 2;
    const X = (lng) => cx + (lng - mlng) * cosL * k;
    const Y = (lat) => cy - (lat - mlat) * k;
    const P = (c) => [X(c.lng), Y(c.lat)];

    const svg = el('svg', { class: 'rm-svg', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': ariaLabel(segs, cars) });
    // одразу в документ (приховано), інакше getComputedTextLength дає 0
    svg.style.visibility = 'hidden';
    container.appendChild(svg);
    const ringPath = (flat, closed) => {
      let d = '';
      for (let i = 0; i < flat.length; i += 2) {
        d += (i ? 'L' : 'M') + X(flat[i]).toFixed(1) + ' ' + Y(flat[i + 1]).toFixed(1);
      }
      return closed ? d + 'Z' : d;
    };
    const geo = G();
    if (geo) {
      // Сусіди
      const gC = el('g', { 'aria-hidden': 'true' }, svg);
      const labels = [];
      for (const c of geo.countries || []) {
        let d = '';
        let big = null, bigA = 0;
        for (const r of c.rings) {
          d += ringPath(r, true);
          let mnx = 1e9, mny = 1e9, mxx = -1e9, mxy = -1e9;
          for (let i = 0; i < r.length; i += 2) { mnx = Math.min(mnx, r[i]); mxx = Math.max(mxx, r[i]); mny = Math.min(mny, r[i + 1]); mxy = Math.max(mxy, r[i + 1]); }
          const a = (mxx - mnx) * (mxy - mny); if (a > bigA) { bigA = a; big = [mnx, mny, mxx, mxy]; }
        }
        el('path', { d, class: 'rm-country', 'fill-rule': 'evenodd' }, gC);
        // Підписи тільки країн, куди реально їздять вантажі (без росії й білорусі)
        if (big && c.id !== 'RUS' && c.id !== 'BLR') labels.push({ name: c.name, x: X((big[0] + big[2]) / 2), y: Y((big[1] + big[3]) / 2), w: (big[2] - big[0]) * cosL * k });
      }
      // Україна поверх сусідів: непрозора заливка — Крим наш, жодних чужих ліній по ньому
      const gU = el('g', { 'aria-hidden': 'true' }, svg);
      const ud = (geo.outline || []).map((r) => ringPath(r, true)).join('');
      el('path', { d: ud, class: 'rm-ua-glow' }, gU);
      el('path', { d: ud, class: 'rm-ua' }, gU);
      el('path', { d: (geo.inner || []).map((r) => ringPath(r, false)).join(''), class: 'rm-oblast' }, gU);
      s.countryLabels = labels;
      const id = 'rm-v' + (++uid);
      const defs = el('defs', null, svg);
      const lg = (gid, x2, y2) => {
        const g = el('linearGradient', { id: gid, x1: 0, y1: 0, x2, y2 }, defs);
        [[0, .95], [0.05, 0], [0.95, 0], [1, .95]].forEach(([o, a]) => el('stop', { offset: o, style: `stop-color: var(--rm-sea, #0c1016); stop-opacity: ${a}` }, g));
      };
      lg(id + 'h', 1, 0); lg(id + 'v', 0, 1);
      el('rect', { x: 0, y: 0, width: W, height: H, fill: `url(#${id}h)`, 'pointer-events': 'none' }, svg);
      el('rect', { x: 0, y: 0, width: W, height: H, fill: `url(#${id}v)`, 'pointer-events': 'none' }, svg);
    }

    const occupied = [];
    // Межі видимих панелей теж зайняті
    if (pad.left > 40) occupied.push({ x: 0, y: 0, w: pad.left - 8, h: H });
    if (pad.right > 40) occupied.push({ x: W - pad.right + 8, y: 0, w: pad.right, h: H });
    const fits = (b) => b.x >= 2 && b.y >= 2 && b.x + b.w <= W - 2 && b.y + b.h <= H - 2 && !occupied.some((o) => hit(o, b));

    // ---------- Маршрути ----------
    const gR = el('g', { class: 'rm-routes' }, svg);
    const list = [...segs.values()].sort((a, b) => b.freight - a.freight);
    const maxF = Math.max(1, ...list.map((sg) => sg.freight));
    const animate = !s.drawn && !reduceMotion();
    const chips = [];
    list.forEach((sg, idx) => {
      const [x1, y1] = P(sg.a), [x2, y2] = P(sg.b);
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      // дуга вигинається на північ (вгору екрана)
      let nx = -dy / len, ny = dx / len;
      if (ny > 0) { nx = -nx; ny = -ny; }
      const bend = Math.min(len * 0.2, 90);
      const qx = (x1 + x2) / 2 + nx * bend, qy = (y1 + y2) / 2 + ny * bend;
      const d = `M${x1.toFixed(1)} ${y1.toFixed(1)}Q${qx.toFixed(1)} ${qy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      const w = 2 + 3.5 * Math.sqrt(sg.freight / maxF);
      const g = el('g', { class: 'rm-seg' }, gR);
      const title = el('title', null, g);
      title.textContent = `${sg.a.name} — ${sg.b.name} · ${sg.trips} ${plural(sg.trips, 'рейс', 'рейси', 'рейсів')} · фрахт ${fmt.format(sg.freight)} ₴` + (sg.profit ? ` · прибуток ${fmt.format(sg.profit)} ₴` : '');
      el('path', { d, class: 'rm-route-glow', 'stroke-width': (w * 4.5).toFixed(1), 'stroke-opacity': '.10' }, g);
      el('path', { d, class: 'rm-route-glow', 'stroke-width': (w * 2.2).toFixed(1), 'stroke-opacity': '.22' }, g);
      el('path', { d, class: 'rm-route' + (animate ? ' rm-draw' : ''), 'stroke-width': w.toFixed(1), pathLength: animate ? '1' : null }, g);
      el('path', { d, class: 'rm-route-hit', 'stroke-width': Math.max(14, w * 3).toFixed(1) }, g);
      // середина квадратичної кривої (t = .5)
      const at = (t) => [(1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * qx + t * t * x2, (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * qy + t * t * y2];
      if (idx < 6 && sg.trips > 0) chips.push({ sg, w, at });
    });

    // ---------- Міста ----------
    const cities = new Map();
    segs.forEach((sg) => { cities.set(sg.a.name, sg.a); cities.set(sg.b.name, sg.b); });
    if (base) cities.set(base.name, base);
    cities.forEach((c) => { const [x, y] = P(c); occupied.push({ x: x - 6, y: y - 6, w: 12, h: 12 }); });

    // ---------- Підписи маршрутів (чіпи) ----------
    const gChips = el('g', { class: 'rm-chips' }, svg);
    chips.forEach(({ sg, w, at }) => {
      const g = el('g', { class: 'rm-chip' }, gChips);
      const rect = el('rect', { rx: 8, ry: 8 }, g);
      const t = el('text', { 'dominant-baseline': 'central' }, g);
      const t1 = el('tspan', null, t); t1.textContent = `${sg.trips} ${plural(sg.trips, 'рейс', 'рейси', 'рейсів')} · `;
      const t2 = el('tspan', { class: 'rm-chip-sum' }, t); t2.textContent = `${fmt.format(sg.freight)} ₴`;
      const tw = t.getComputedTextLength() + 18, th = 24;
      // спершу — по центру на самій лінії (у різних точках дуги), потім над/під нею
      const cands = [];
      for (const t of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74]) { const [px, py] = at(t); cands.push([px - tw / 2, py - th / 2]); }
      for (const t of [0.5, 0.4, 0.6]) { const [px, py] = at(t); cands.push([px - tw / 2, py - th - w - 3], [px - tw / 2, py + w + 3]); }
      const spot = cands.map(([x, y]) => ({ x, y, w: tw, h: th })).find(fits);
      if (!spot) { g.remove(); return; }
      rect.setAttribute('x', spot.x.toFixed(1)); rect.setAttribute('y', spot.y.toFixed(1));
      rect.setAttribute('width', tw.toFixed(1)); rect.setAttribute('height', th);
      t.setAttribute('x', (spot.x + 9).toFixed(1)); t.setAttribute('y', (spot.y + th / 2 + 0.5).toFixed(1));
      occupied.push(spot);
    });


    // ---------- Машини: стос біля міста — над ним, під ним чи збоку, де вільно ----------
    const gCars = el('g', { class: 'rm-cars' }, svg);
    const byCity = new Map();
    cars.forEach((c) => { const k2 = c.at.name; if (!byCity.has(k2)) byCity.set(k2, []); byCity.get(k2).push(c); });
    byCity.forEach((group) => {
      const [x, y] = P(group[0].at);
      const items = group.map((c) => buildCar(gCars, c, W < 560));
      const gap = 6;
      const stackH = items.reduce((a, it) => a + it.h, 0) + gap * (items.length - 1);
      const stackW = Math.max(...items.map((it) => it.w));
      const cands = [
        [x - stackW / 2, y - 12 - stackH],
        [x - stackW / 2, y + 12],
        [x + 14, y - stackH / 2],
        [x - 14 - stackW, y - stackH / 2],
        [x - stackW / 2, y - 44 - stackH],
        [x - stackW / 2, y + 44],
      ];
      const spot = cands.map(([bx, by]) => ({ x: bx, y: by, w: stackW, h: stackH })).find(fits) || { x: cands[0][0], y: cands[0][1], w: stackW, h: stackH };
      let top = spot.y;
      items.forEach((it) => { it.g.setAttribute('transform', `translate(${(spot.x + stackW / 2).toFixed(1)} ${top.toFixed(1)})`); top += it.h + gap; });
      occupied.push({ x: spot.x - 2, y: spot.y - 2, w: stackW + 4, h: stackH + 4 });
    });

    // ---------- Точки й назви міст ----------
    const gCity = el('g', { class: 'rm-cities' }, svg);
    [...cities.values()].sort((a, b) => (base && a.name === base.name ? -1 : base && b.name === base.name ? 1 : 0)).forEach((c) => {
      const isBase = !!(base && c.name === base.name);
      const [x, y] = P(c);
      const g = el('g', { class: 'rm-city' + (isBase ? ' is-base' : '') }, gCity);
      el('circle', { class: 'rm-halo', cx: x, cy: y, r: isBase ? 9 : 6 }, g);
      el('circle', { class: 'rm-dot', cx: x, cy: y, r: isBase ? 4.5 : 3.6 }, g);
      const t = el('text', { 'dominant-baseline': 'central' }, g);
      const n = el('tspan', null, t); n.textContent = c.name;
      if (isBase) { const b = el('tspan', { class: 'rm-base' }, t); b.textContent = ' · база'; }
      const tw = t.getComputedTextLength(), th = 15;
      const cands = [[x + 10, y - th / 2, 'start'], [x - 10 - tw, y - th / 2, 'start'], [x - tw / 2, y + 9, 'start'], [x - tw / 2, y - 9 - th, 'start']];
      const spot = cands.map(([bx, by]) => ({ x: bx, y: by, w: tw, h: th })).find(fits);
      if (!spot) { t.remove(); return; }
      t.setAttribute('x', spot.x.toFixed(1)); t.setAttribute('y', (spot.y + th / 2).toFixed(1));
      occupied.push(spot);
    });

    // ---------- Назви сусідніх країн (тихо, де є місце) ----------
    if (s.countryLabels) {
      const gL = el('g', { 'aria-hidden': 'true' }, svg);
      gCity.parentNode.insertBefore(gL, gR);
      s.countryLabels.forEach((l) => {
        if (l.w < 60 || l.x < 0 || l.x > W || l.y < 0 || l.y > H) return;
        const t = txt(gL, l.name, { class: 'rm-country-name', x: l.x, y: l.y, 'text-anchor': 'middle', 'dominant-baseline': 'central' });
        const tw = t.getComputedTextLength();
        const b = { x: l.x - tw / 2, y: l.y - 8, w: tw, h: 16 };
        if (!fits(b)) t.remove(); else occupied.push(b);
      });
    }

    if (opts.attribution !== false && geo && geo.attribution) {
      txt(svg, geo.attribution, { class: 'rm-attr', x: 8, y: H - 8 });
    }

    if (old) old.remove();
    svg.style.visibility = '';
    s.drawn = true;
    return { unknown };
  }

  function buildCar(parent, c, compact) {
    const set = (e, a) => { for (const k in a) e.setAttribute(k, typeof a[k] === 'number' ? a[k].toFixed(1) : a[k]); };
    const g = el('g', { class: 'rm-car' + (c.busy ? ' is-busy' : '') }, parent);
    const tt = el('title', null, g); tt.textContent = `${c.plate || ''}${c.note ? ' · ' + c.note : ''}`;
    const shadow = el('rect', { class: 'rm-shadow', rx: 4 }, g);
    const plate = el('rect', { class: 'rm-plate', rx: 3.5 }, g);
    const strip = el('rect', { class: 'rm-ua-strip', rx: 2 }, g);
    const ua = txt(g, 'UA', { class: 'rm-ua-txt', 'text-anchor': 'middle' });
    const pt = txt(g, String(c.plate || '—').slice(0, 14), { class: 'rm-plate-txt', 'dominant-baseline': 'central', 'text-anchor': 'middle' });
    const ph = 20, pw = Math.max(48, pt.getComputedTextLength() + 26), px = -pw / 2;
    set(shadow, { x: px + 2, y: 4, width: pw - 4, height: ph });
    set(plate, { x: px, y: 0, width: pw, height: ph });
    set(strip, { x: px + 1, y: 1, width: 12, height: ph - 2 });
    set(ua, { x: px + 7, y: ph - 4 });
    set(pt, { x: px + 13 + (pw - 13) / 2, y: ph / 2 + 0.5 });
    let w = pw, h = ph;
    if (c.note && !compact) { // на вузькій карті — лише номер (підказка є в title)
      const note = String(c.note);
      const ng = el('g', { class: 'rm-note' }, g);
      const nr = el('rect', { rx: 8, ry: 8 }, ng);
      const nt = txt(ng, note.length > 36 ? note.slice(0, 35) + '…' : note, { 'dominant-baseline': 'central', 'text-anchor': 'middle' });
      const nw = nt.getComputedTextLength() + 14;
      set(nr, { x: -nw / 2, y: ph + 4, width: nw, height: 16 });
      set(nt, { x: 0, y: ph + 12.5 });
      w = Math.max(w, nw); h = ph + 20;
    }
    return { g, w, h };
  }

  function ariaLabel(segs, cars) {
    const parts = [];
    segs.forEach((sg) => parts.push(`${sg.a.name} – ${sg.b.name}, ${sg.trips} ${plural(sg.trips, 'рейс', 'рейси', 'рейсів')}`));
    let s = 'Карта України' + (parts.length ? ' з маршрутами: ' + parts.join('; ') : '');
    if (cars.length) s += '. Машини: ' + cars.map((c) => `${c.plate} — ${c.at.name}`).join(', ');
    return s;
  }

  window.RouteMap = { render, destroy, findCity, parseRoute };
})();
