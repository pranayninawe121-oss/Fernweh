(async () => {
const $ = i => document.getElementById(i);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const still = matchMedia('(prefers-reduced-motion:reduce)');
const pad = n => String(n).padStart(2, '0');
const day = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nice = s => day(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const nights = f => Math.round((day(f.back) - day(f.out)) / 864e5);
const hours = m => (m ? `${Math.floor(m / 60)}h ${pad(m % 60)}m` : '');
const stopsText = n => (n ? `${n} stop${n > 1 ? 's' : ''}` : 'Nonstop');
const countries = new Intl.DisplayNames(['en'], { type: 'region' });

// What the person chose, remembered in this browser
const s = { from: 'BER', cur: 'EUR', month: '', trip: 'return', len: '', direct: false, region: 'Anywhere', sort: 'price', auto: true };
try { Object.assign(s, JSON.parse(localStorage.getItem('fernweh') || '{}')); } catch {}
const remember = () => { try { localStorage.setItem('fernweh', JSON.stringify(s)); } catch {} };
const money = v => new Intl.NumberFormat('en-GB', { style: 'currency', currency: s.cur, maximumFractionDigits: 0 }).format(v);

let AIR, land, failed = false;
try {
  const [a, l] = await Promise.all(['airports.json', 'land.json'].map(async u => { const r = await fetch(u); if (!r.ok) throw 0; return r.json(); }));
  AIR = new Map(a.map(([code, city, cc, lat, lon, region, size, name]) => [code, { code, city, cc, at: [lon, lat], region, size, name }]));
  land = topojson.feature(l, l.objects.land);
} catch { $('count').textContent = 'The map did not load. Please reload the page.'; return; }
if (!AIR.has(s.from)) s.from = 'BER';
const country = p => { try { return countries.of(p.cc); } catch { return p.cc; } };
const km = p => Math.round(d3.geoDistance(AIR.get(s.from).at, p.at) * 6371);

// Sample fares: made up from distance, shown until a fare key is set
const SPOTS = 'BCN LIS OPO MAD PMI AGP SVQ NAP ROM MIL VCE BLQ CTA PSA ATH SKG HER RHO DBV SPU ZAG BUD PRG VIE KRK GDN WAW RIX TLL VNO HEL STO CPH OSL BGO REK DUB EDI LON MAN PAR NCE LYS AMS BRU ZRH GVA SOF BUH IST AYT TBS EVN AMM CAI HRG RAK FEZ TUN TFS LPA CPT NBO ZNZ ADD DXB DOH MCT BOM DEL GOI BLR CMB MLE KTM BKK HKT SIN KUL DPS SGN HAN MNL HKG TPE SEL TYO OSA SYD MEL AKL NYC BOS MIA LAX SFO CHI YTO YMQ MEX CUN HAV PUJ BOG LIM SCL BUE RIO SAO'.split(' ');
const RATE = { EUR: 1, USD: 1.15, GBP: 0.87, INR: 100 };
const sample = () => {
  const fares = [], now = new Date();
  for (const to of SPOTS) {
    const p = AIR.get(to); if (!p) continue;
    const d = km(p); if (d < 150) continue;
    let h = 7; for (const c of s.from + to) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const rnd = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 9; i++) {
      const out = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 9 + Math.floor(rnd() * 300));
      const n = [2, 3, 4, 6, 7, 8, 12, 14, 21][Math.floor(rnd() * 9)];
      const back = new Date(out); back.setDate(back.getDate() + n);
      const month = iso(out).slice(0, 7); if (s.month && month !== s.month) { if (i > 3) continue; out.setFullYear(+s.month.slice(0, 4), +s.month.slice(5) - 1, 1 + Math.floor(rnd() * 27)); if (out <= now) continue; back.setTime(out.getTime()); back.setDate(back.getDate() + n); }
      const stops = d > 5500 ? (rnd() < 0.75 ? 1 : 0) : d > 2600 ? +(rnd() < 0.4) : 0;
      const base = (14 + d * 0.021 + Math.max(0, d - 3000) * 0.012) * (0.75 + rnd() * 1.3) * (stops || d < 2600 ? 1 : 1.3);
      fares.push({ to, toA: to, fromA: s.from, price: Math.round(base * (s.trip === 'one' ? 1 : 1.8) * RATE[s.cur]), out: iso(out), back: s.trip === 'one' ? '' : iso(back), stops, stopsBack: stops, mins: Math.round(d / 13 + 35 + stops * 130), air: '', link: '' });
    }
  }
  return fares;
};

// Load fares
let fares = [], isSample = false, canCheck = false, at = 0, run = 0, loading = false;
const load = async () => {
  const mine = ++run; loading = true; failed = false; remember(); closeSheet(); $('list').classList.add('load'); $('ideas').classList.add('load'); $('note').textContent = 'Looking for fares…'; $('count').textContent = 'Searching';
  let got = null, limit = false;
  try {
    const r = await fetch('api/deals?' + new URLSearchParams({ from: s.from, month: s.month, trip: s.trip, cur: s.cur }));
    const json = /json/.test(r.headers.get('content-type') || '');
    if (json && r.ok) got = await r.json(); else if (json && r.status >= 400 && r.status !== 404) { failed = true; limit = r.status === 429; }
  } catch {}
  if (mine !== run) return;
  loading = false; $('list').classList.remove('load'); $('ideas').classList.remove('load');
  isSample = !failed && (!got || !!got.sample || !Array.isArray(got.fares));
  fares = failed ? [] : isSample ? sample() : got.fares.filter(f => f.price > 0); canCheck = !isSample && !!got?.canCheck; at = got?.at || Date.now();
  $('mode').hidden = failed; $('mode').className = isSample ? 's' : ''; $('mode').textContent = isSample ? 'Sample fares' : 'Real fares';
  $('note').textContent = failed ? (limit ? 'Too many searches for now. Try again later.' : 'The fare service did not answer. Try again in a moment.') : isSample ? 'Made-up prices to show how it works. Not real offers.' : 'Seen in other people\'s searches in the last two days. Check before you book.';
  bins(); render(); suggest(); flyTo(AIR.get(s.from).at);
};

// Filter
let deals = [], top = 0, limitN = 12, sel = null;
const place = f => AIR.get(f.to) || AIR.get(f.toA);
const fits = (f, budget = true) => {
  const p = place(f); if (!p || f.to === s.from) return false;
  if (s.direct && (f.stops || f.stopsBack)) return false;
  if (s.region !== 'Anywhere' && p.region !== s.region) return false;
  if (s.trip === 'return' && s.len) { const [a, b] = s.len.split('-').map(Number), n = nights(f); if (n < a || n > b) return false; }
  return !budget || !cap() || f.price <= cap();
};
const best = list => { const m = new Map(); for (const f of list) { const b = m.get(f.to); if (!b || f.price < b.price) m.set(f.to, f); } return [...m.values()]; };
const cap = () => (+$('max').value >= 24 ? 0 : Math.round(top * $('max').value / 24));
const bins = () => {
  const v = best(fares.filter(f => fits(f, false))).map(f => f.price).sort((a, b) => a - b);
  top = v.length ? v[Math.floor((v.length - 1) * 0.94)] * 1.05 : 0;
  const n = Array(24).fill(0); for (const x of v) n[Math.min(23, Math.floor(x / (top || 1) * 24))]++;
  const m = Math.max(1, ...n); $('hist').replaceChildren(...n.map(c => { const i = el('i'); i.style.height = `${c / m * 100}%`; return i; }));
};
const render = () => {
  const c = cap(), k = +$('max').value; $('bv').textContent = c ? `Up to ${money(c)}` : 'Any price';
  $('max').setAttribute('aria-valuetext', $('bv').textContent);
  [...$('hist').children].forEach((b, i) => b.classList.toggle('on', i < k));
  $('lenw').hidden = s.trip === 'one';
  deals = best(fares.filter(f => fits(f)));
  const by = { price: (a, b) => a.price - b.price, km: (a, b) => a.price / km(place(a)) - b.price / km(place(b)), soon: (a, b) => a.out.localeCompare(b.out) || a.price - b.price };
  const cheap = [...deals].sort(by.price); hotSet = new Set(cheap.slice(0, 3).map(f => f.to)); marks = cheap;
  deals.sort(by[s.sort] || by.price);
  $('from').textContent = AIR.get(s.from).city;
  $('h1b').textContent = cheap[0] ? `from ${money(cheap[0].price)}` : 'soon';
  if (!loading) $('count').textContent = failed ? 'No fares loaded' : deals.length ? `${deals.length} place${deals.length > 1 ? 's' : ''}` : 'Nothing fits yet';
  if (!deals.length && !failed && !loading) $('list').replaceChildren(el('p', 'dim', 'Try a higher budget, another month or fewer filters.'));
  else $('list').replaceChildren(...deals.slice(0, limitN).map(f => {
    const p = place(f), li = el('li', hotSet.has(f.to) ? 'top' : ''), b = el('button');
    b.append(el('span', 'c', `${p.city}, ${country(p)}`), el('span', 'p', money(f.price)), el('span', 'm', [f.back ? `${nice(f.out)} to ${nice(f.back)}` : nice(f.out), stopsText(Math.max(f.stops, f.stopsBack)), s.sort === 'km' ? `${km(p).toLocaleString('en-GB')} km` : hours(f.mins)].filter(Boolean).join(' · ')));
    b.onclick = () => open(f); li.append(b); return li;
  }));
  if (failed) { const b = el('button', 'main', 'Try again'); b.onclick = load; $('list').replaceChildren(b); }
  $('more').hidden = deals.length <= limitN; dirty = true;
};

// Ideas: one good fare for each kind of trip, never the same place twice. They follow the trip settings, not the budget.
const HIGH = new Set('ADD BOG KTM MEX UIO CUZ LPB LXA'.split(' ')); // near the equator, but cool because they're high up
const sunny = f => { const p = place(f), d = day(f.out), sun = 23.4 * Math.sin(2 * Math.PI * (d.getMonth() * 30.4 + d.getDate() - 81) / 365); return !HIGH.has(f.to) && Math.abs(p.at[1] - sun * 0.7) < 19; };
const suggest = () => {
  const pool = fares.filter(f => fits(f, false) && km(place(f)) > 150), used = new Set(), soon = iso(new Date(Date.now() + 30 * 864e5)), cards = [];
  const kinds = [
    ['Quick break', f => km(place(f)) < 1600 && !f.stops && (!f.back || nights(f) <= 4)],
    ['Leaving within a month', f => f.out <= soon],
    ['Likely warm', sunny],
    ['Far for the money', f => km(place(f)) > 4000, f => f.price / km(place(f))],
    ['Close by', f => km(place(f)) < 900],
  ];
  for (const [name, ok, rank = f => f.price] of kinds) {
    const f = pool.filter(f => ok(f) && !used.has(place(f).city)).sort((a, b) => rank(a) - rank(b))[0]; if (!f) continue;
    const p = place(f), b = el('button'); used.add(p.city);
    b.append(el('span', 'w', name), el('span', 'c', p.city), el('span', 'p', money(f.price)), el('span', 'm', f.back ? `${nice(f.out)}, ${nights(f)} night${nights(f) === 1 ? '' : 's'}` : nice(f.out))); b.onclick = () => open(f); cards.push(b);
  }
  $('sug').hidden = !cards.length; $('sh').textContent = `Ideas from ${AIR.get(s.from).city}`; $('ideas').replaceChildren(...cards); $('ideas').scrollLeft = 0;
};

// Location: finds the nearest airport in this browser. The position is never sent or saved.
let locating = false;
const pickFrom = (code, auto) => { s.from = code; s.auto = auto; $('max').value = 24; limitN = 12; load(); };
const locate = asked => {
  if (!navigator.geolocation) { if (asked) $('near').textContent = 'This browser can\'t share your location. Tap the city to choose one.'; return; }
  if (locating) return; locating = true; $('near').textContent = 'Finding your nearest airport…';
  navigator.geolocation.getCurrentPosition(pos => {
    locating = false; if (!asked && !s.auto) { $('near').textContent = ''; return; }
    const me = [pos.coords.longitude, pos.coords.latitude];
    const near = [...AIR.values()].filter(p => p.size < 2).map(p => ({ p, d: d3.geoDistance(me, p.at) * 6371 })).sort((a, b) => a.d - b.d);
    const main = near.find(x => x.p.size === 1 && x.d < 150) || near[0], also = near.filter(x => x !== main && x.p.size === 1 && x.d < 250).slice(0, 2);
    const say = el('span', '', `${main.p.code} is ${main === near[0] ? 'your nearest airport' : 'the nearest big airport'}, ${Math.round(main.d)} km away.`); $('near').replaceChildren(say);
    also.forEach((x, i) => { const b = el('button', '', x.p.city === main.p.city ? x.p.code : x.p.city); b.onclick = () => { $('near').textContent = ''; pickFrom(x.p.code, false); }; $('near').append(i ? ' or ' : ' Try ', b); });
    if (s.from !== main.p.code) pickFrom(main.p.code, true); else { s.auto = true; remember(); if (asked) flyTo(main.p.at); }
  }, e => { locating = false; $('near').textContent = asked ? (e.code === 1 ? 'Location is blocked here. Allow it in your browser, or tap the city to choose.' : 'Couldn\'t find your location. Tap the city to choose one.') : ''; }, { timeout: 12000, maximumAge: 600000 });
};

// Details
const gUrl = f => `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${f.fromA || s.from} to ${f.toA || f.to} on ${f.out}${f.back ? ` through ${f.back}` : ' one way'}`)}&curr=${s.cur}`;
const link = (cls, text, href) => { const a = el('a', cls, text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
const closeSheet = () => { $('sheet').classList.remove('open'); sel = null; dirty = true; };
const open = (f, keepView) => {
  const p = place(f), o = AIR.get(s.from), first = !keepView; sel = f;
  const x = el('button', '', '×'); x.id = 'x'; x.setAttribute('aria-label', 'Close'); x.onclick = closeSheet;
  const head = el('div'); head.append(el('h2', '', p.city), el('p', 'dim', `${country(p)} · ${km(p).toLocaleString('en-GB')} km away`));
  const leg = el('div', 'leg'), side = (c, t) => { const d = el('div', '', c); d.append(el('span', '', t)); return d; };
  leg.append(side(f.fromA || s.from, o.city), el('i'), side(f.toA || f.to, p.city));
  const price = el('div'); price.append(el('div', 'big', money(f.price)), el('p', 'dim', `${f.back ? 'Return' : 'One way'}, one adult${isSample ? '. Sample price, not a real offer' : ', seen in the last two days'}`));
  const when = el('p'); when.textContent = [f.back ? `${nice(f.out)} to ${nice(f.back)}, ${nights(f)} night${nights(f) === 1 ? '' : 's'}` : nice(f.out), f.back && f.stops !== f.stopsBack ? `${stopsText(f.stops)} there, ${stopsText(f.stopsBack).toLowerCase()} back` : stopsText(f.stops), hours(f.mins) && `${hours(f.mins)} there`, f.air && `Airline ${f.air}`].filter(Boolean).join(' · ');
  const chk = el('div'); chk.id = 'chk'; chk.hidden = true; chk.setAttribute('role', 'status');
  const row = el('div', 'row');
  if (canCheck) { const b = el('button', 'main', 'Check price now'); b.onclick = () => check(f, b, chk); row.append(b); }
  if (f.link && !isSample) row.append(link(canCheck ? 'ghost' : 'main', 'Book on Aviasales', 'https://www.aviasales.com/search/' + f.link));
  row.append(link(canCheck || (f.link && !isSample) ? 'ghost' : 'main', isSample ? 'See real prices on Google Flights' : 'Open in Google Flights', gUrl(f)));
  const parts = [x, head, leg, price, when, row, chk];
  const others = fares.filter(g => g.to === f.to && fits(g)).sort((a, b) => a.price - b.price).slice(0, 5);
  if (others.length > 1) {
    const alt = el('div'); alt.id = 'alt'; alt.append(el('h3', '', 'Other dates'));
    for (const g of others) { const b = el('button'); b.setAttribute('aria-pressed', g === f); b.append(el('span', '', g.back ? `${nice(g.out)} to ${nice(g.back)}` : nice(g.out)), el('span', '', money(g.price))); b.onclick = () => open(g, true); alt.append(b); }
    const hr = el('hr', 'tear'); parts.push(hr, alt);
  }
  $('sheet').replaceChildren(...parts); $('sheet').scrollTop = 0; $('sheet').classList.add('open'); $('sheet').focus({ preventScroll: true });
  if (first) { planeAt = performance.now(); flyTo(d3.geoInterpolate(o.at, p.at)(0.6), Math.max(1, Math.min(2.4, 1.7 / Math.max(0.25, d3.geoDistance(o.at, p.at))))); if (innerWidth < 900) scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' }); }
  dirty = true;
};
const check = async (f, b, box) => {
  b.disabled = true; b.textContent = 'Checking…'; box.hidden = true;
  let r = null, code = 0;
  try { const q = await fetch('api/check?' + new URLSearchParams({ from: f.fromA || s.from, to: f.toA || f.to, out: f.out, back: f.back, cur: s.cur })); code = q.status; if (q.ok) r = await q.json(); } catch {}
  b.disabled = false; b.textContent = 'Check price now'; if (sel !== f) return; box.hidden = false; box.replaceChildren();
  if (!r) return box.append(el('p', '', code === 429 ? 'No price checks left for today. Google Flights still works.' : 'The check did not work. Try Google Flights instead.'));
  if (!r.price) return box.append(el('p', '', 'Google Flights shows nothing for these dates now. The fare is probably gone.'));
  const d = r.price - f.price;
  box.append(el('b', '', `${money(r.price)} on Google Flights, checked at ${new Date(r.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`), el('p', '', Math.abs(d) < 1 ? 'Same as the fare we found.' : `${money(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than the fare we found.`), el('p', 'fine', [r.airline, stopsText(r.stops), hours(r.mins)].filter(Boolean).join(' · ')));
  if (r.range && r.range[1] > r.range[0]) {
    const [a, c] = r.range, lo = Math.min(a, r.price) * 0.85, hi = Math.max(c, r.price) * 1.1, x = v => `${(v - lo) / (hi - lo) * 100}%`;
    const sc = el('div', 'sc'), i = el('i'), m = el('b'); i.style.left = x(a); i.style.width = `${(c - a) / (hi - lo) * 100}%`; m.style.left = x(r.price); sc.append(i, m);
    box.append(sc, el('p', 'fine', `Usually ${money(a)} to ${money(c)}${r.level ? `. Right now it's ${r.level}.` : '.'}`));
  }
  if (/^https:\/\/www\.google\./.test(r.url)) box.append(link('', 'See this on Google Flights', r.url));
};

// Globe
const cv = $('globe'), g = cv.getContext('2d'), proj = d3.geoOrthographic().clipAngle(90).precision(0.4), path = d3.geoPath(proj, g), grat = d3.geoGraticule10();
let W = 0, H = 0, zoom = 1, rot = [-AIR.get(s.from).at[0] + 40, -20], dirty = true, marks = [], hotSet = new Set(), hits = [], fly = null, spin = 0, planeAt = 0;
const size = () => { const b = cv.getBoundingClientRect(), r = Math.min(2, devicePixelRatio || 1); W = b.width; H = b.height; cv.width = W * r; cv.height = H * r; g.setTransform(r, 0, 0, r, 0, 0); dirty = true; };
const ro = new ResizeObserver(size); ro.observe(cv);
const flyTo = (at, z = 1) => {
  const to = [-at[0], -Math.max(-60, Math.min(60, at[1]))]; spin = 0;
  if (still.matches) { rot = to; zoom = z; dirty = true; return; }
  const i = d3.geoInterpolate([-rot[0], -rot[1]], [-to[0], -to[1]]); fly = { t: performance.now(), i, a: zoom, z };
};
const night = () => { const d = new Date(), start = Date.UTC(d.getUTCFullYear(), 0, 0), n = (d - start) / 864e5, dec = -23.44 * Math.cos(2 * Math.PI * (n + 10) / 365.25), h = d.getUTCHours() + d.getUTCMinutes() / 60; return d3.geoCircle().center([-(h - 12) * 15 + 180, -dec]).radius(90)(); };
let dark = night(), darkAt = Date.now();
const draw = t => {
  const R = Math.min(W, H) * 0.44 * zoom, cx = W / 2, cy = H / 2, mid = [-rot[0], -rot[1]];
  proj.translate([cx, cy]).scale(R).rotate([rot[0], rot[1]]); g.clearRect(0, 0, W, H);
  const halo = g.createRadialGradient(cx, cy, R * 0.96, cx, cy, R * 1.12); halo.addColorStop(0, '#5fb3b880'); halo.addColorStop(1, '#5fb3b800'); g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 1.12, 0, 7); g.fill();
  const sea = g.createRadialGradient(cx - R * 0.35, cy - R * 0.45, R * 0.1, cx, cy, R); sea.addColorStop(0, '#2b8790'); sea.addColorStop(1, '#0d4a55'); g.fillStyle = sea; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
  g.strokeStyle = '#ffffff14'; g.lineWidth = 1; g.beginPath(); path(grat); g.stroke();
  g.fillStyle = '#efe4c8'; g.beginPath(); path(land); g.fill();
  if (Date.now() - darkAt > 6e4) { dark = night(); darkAt = Date.now(); }
  g.fillStyle = '#04212a5c'; g.beginPath(); path(dark); g.fill();
  const seen = p => d3.geoDistance(p, mid) < 1.48, from = AIR.get(s.from).at;
  const arc = (to, n = 56) => { const i = d3.geoInterpolate(from, to), lift = Math.min(0.32, d3.geoDistance(from, to) * 0.2), out = []; for (let k = 0; k <= n; k++) { const u = k / n, q = i(u), a = proj(q), m = 1 + Math.sin(Math.PI * u) * lift, x = cx + (a[0] - cx) * m, y = cy + (a[1] - cy) * m; out.push([x, y, d3.geoDistance(q, mid) < Math.PI / 2 || Math.hypot(x - cx, y - cy) > R]); } return out; };
  const line = (pts, upTo = 1) => { g.beginPath(); let pen = false; pts.slice(0, Math.ceil(pts.length * upTo)).forEach(([x, y, v]) => { if (v) pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = v; }); g.stroke(); };
  if (!sel) { g.lineWidth = 1.5; g.strokeStyle = '#ff6a3dcc'; for (const f of marks.slice(0, 3)) line(arc(place(f).at)); }
  hits = [];
  for (const f of marks) { const p = place(f).at; if (!seen(p)) continue; const [x, y] = proj(p); hits.push({ f, x, y }); g.beginPath(); g.arc(x, y, hotSet.has(f.to) ? 4.5 : 3.2, 0, 7); g.fillStyle = hotSet.has(f.to) ? '#ff6a3d' : '#0a3a44'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#f7f1e3'; g.stroke(); }
  if (seen(from)) { const [x, y] = proj(from); g.beginPath(); g.arc(x, y, 7, 0, 7); g.fillStyle = '#f7f1e3'; g.fill(); g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fillStyle = '#06262d'; g.fill(); }
  if (sel) {
    const pts = arc(place(sel).at, 90), grow = still.matches ? 1 : Math.max(0, Math.min(1, (t - planeAt) / 1100)); g.lineWidth = 3; g.strokeStyle = '#ff6a3d'; line(pts, grow);
    const u = still.matches ? 0.5 : grow < 1 ? grow : ((t - planeAt - 1100) / 5000) % 1, k = Math.min(pts.length - 2, Math.floor(u * (pts.length - 1))), a = pts[k], b = pts[k + 1];
    if (a[2]) { g.save(); g.translate(a[0], a[1]); g.rotate(Math.atan2(b[1] - a[1], b[0] - a[0])); g.fillStyle = '#fff'; g.strokeStyle = '#06262d'; g.lineWidth = 1; g.beginPath(); [[13, 0], [8, -2], [3, -2], [-3, -11], [-6, -11], [-3, -2], [-8, -2], [-11, -6], [-13, -6], [-11, 0], [-13, 6], [-11, 6], [-8, 2], [-3, 2], [-6, 11], [-3, 11], [3, 2], [8, 2]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke(); g.restore(); }
  }
  // Price labels, cheapest first, only where there's room
  const boxes = [], show = sel ? hits.filter(h => h.f.to === sel.to).map(h => ({ ...h, f: sel })) : hits;
  g.textBaseline = 'middle';
  for (const h of show) {
    if (boxes.length >= (W < 600 ? 9 : 20)) break;
    const hot = sel || hotSet.has(h.f.to), name = place(h.f).city, price = money(h.f.price);
    g.font = '500 13px "Instrument Sans",sans-serif'; const a = g.measureText(name).width; g.font = '700 13px "Instrument Sans",sans-serif'; const w = a + g.measureText(price).width + 25;
    const x = Math.max(4, Math.min(W - w - 4, h.x - w / 2)), y = h.y - 36 < 2 ? h.y + 10 : h.y - 36;
    if (boxes.some(b => x < b.x + b.w + 4 && x + w + 4 > b.x && y < b.y + 30 && y + 30 > b.y)) continue;
    if (W < 900 && ((y + 26 > H - 60 && x < 150) || (y + 26 > H - 160 && x + w > W - 66))) continue;
    boxes.push({ x, y, w }); h.box = { x, y, w }; const hit = hits.find(q => q.f.to === h.f.to); if (hit) hit.box = h.box;
    g.fillStyle = hot ? '#ff6a3d' : '#f7f1e3'; g.beginPath(); g.roundRect(x, y, w, 26, 13); g.fill(); g.fillStyle = hot ? '#2b0d02' : '#06262d';
    g.font = '500 13px "Instrument Sans",sans-serif'; g.fillText(name, x + 10, y + 13.5); g.font = '700 13px "Instrument Sans",sans-serif'; g.fillText(price, x + a + 15, y + 13.5);
  }
};
const tick = t => {
  if (fly) { const u = Math.min(1, Math.max(0, (t - fly.t) / 1200)), e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2, p = fly.i(e); rot = [-p[0], -p[1]]; zoom = fly.a + (fly.z - fly.a) * e; dirty = true; if (u === 1) fly = null; }
  else if (Math.abs(spin) > 0.02) { rot[0] += spin; spin *= 0.95; dirty = true; }
  if (W && (dirty || (sel && !still.matches))) { dirty = false; draw(t); }
  requestAnimationFrame(tick);
};
const ptr = new Map(); let moved = 0, pinch = 0;
const setZoom = z => { zoom = Math.max(0.8, Math.min(6, z)); fly = null; dirty = true; };
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); fly = null; spin = 0; if (ptr.size === 1) moved = 0; pinch = 0; };
cv.onpointermove = e => {
  const o = ptr.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; ptr.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.hypot(dx, dy);
  if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) setZoom(zoom * d / pinch); pinch = d; return; }
  const k = 60 / (Math.min(W, H) * 0.44 * zoom); rot = [rot[0] + dx * k, Math.max(-85, Math.min(85, rot[1] - dy * k))]; spin = still.matches ? 0 : dx * k; dirty = true;
};
const up = e => { const tap = ptr.size === 1 && moved < 8 && e.type === 'pointerup'; ptr.delete(e.pointerId); pinch = 0; if (!tap) return; spin = 0;
  const b = cv.getBoundingClientRect(), x = e.clientX - b.x, y = e.clientY - b.y;
  const h = hits.find(h => h.box && x > h.box.x && x < h.box.x + h.box.w && y > h.box.y - 4 && y < h.box.y + 30) || hits.map(h => ({ h, d: Math.hypot(h.x - x, h.y - y) })).filter(q => q.d < 20).sort((a, b) => a.d - b.d)[0]?.h;
  if (h) open(h.f); else if (sel) closeSheet(); };
cv.onpointerup = up; cv.onpointercancel = up;
cv.addEventListener('wheel', e => { if (!e.ctrlKey && innerWidth < 900) return; e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
$('zin').onclick = () => setZoom(zoom * 1.4); $('zout').onclick = () => setZoom(zoom / 1.4);
$('lucky').onclick = () => { const pool = deals.filter(f => f !== sel); if (pool.length) open(pool[Math.floor(Math.random() * pool.length)]); };

// Controls
const now = new Date(); $('month').append(new Option('Any time', ''), ...Array.from({ length: 11 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() + i, 1); return new Option(d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), iso(d).slice(0, 7)); }));
for (const k of ['month', 'trip', 'len', 'sort', 'cur']) { $(k).value = s[k]; if ($(k).selectedIndex < 0) { $(k).selectedIndex = 0; s[k] = $(k).value; } }
$('direct').checked = !!s.direct;
const change = () => { remember(); limitN = 12; closeSheet(); bins(); render(); suggest(); };
for (const k of ['month', 'trip', 'cur']) $(k).onchange = e => { s[k] = e.target.value; limitN = 12; $('max').value = 24; load(); };
$('len').onchange = e => { s.len = e.target.value; change(); }; $('direct').onchange = e => { s.direct = e.target.checked; change(); };
$('sort').onchange = e => { s.sort = e.target.value; remember(); limitN = 12; render(); };
$('max').oninput = () => { limitN = 12; if (sel) closeSheet(); render(); }; $('more').onclick = () => { limitN += 24; render(); };
$('reg').append(...['Anywhere', 'Europe', 'Asia', 'Africa', 'Americas', 'Oceania'].map(r => { const b = el('button', '', r); b.setAttribute('aria-pressed', r === s.region); b.onclick = () => { s.region = r; for (const c of $('reg').children) c.setAttribute('aria-pressed', c === b); $('max').value = 24; change(); const f = marks[0]; if (f && r !== 'Anywhere') flyTo({ Europe: [13, 49], Asia: [95, 24], Africa: [20, 3], Americas: [-80, 15], Oceania: [145, -25] }[r], r === 'Europe' ? 2.4 : 1.4); else flyTo(AIR.get(s.from).at); }; return b; }));
const all = [...AIR.values()], plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const search = () => {
  const q = plain($('q').value.trim());
  const list = q ? all.map(p => { const c = plain(p.city), n = plain(p.name), k = p.code.toLowerCase(); return { p, r: k === q ? 9 : c === q ? 8 : c.startsWith(q) ? 6 : k.startsWith(q) && q.length > 1 ? 4 : n.includes(q) || plain(country(p)).startsWith(q) ? 2 : 0 }; }).filter(x => x.r).sort((a, b) => b.r - a.r || b.p.size - a.p.size || a.p.city.localeCompare(b.p.city)).slice(0, 30).map(x => x.p) : ['BER', 'FRA', 'MUC', 'HAM', 'BOM', 'DEL', 'LON', 'AMS'].map(c => AIR.get(c)).filter(Boolean);
  $('res').replaceChildren(...(list.length ? list.map(p => { const li = el('li'), b = el('button'), d = el('span', '', `${p.city}, ${country(p)}`); d.append(el('br'), el('span', 'fine', p.name)); b.append(el('b', '', p.code), d); b.onclick = () => { $('pick').close(); $('near').textContent = ''; pickFrom(p.code, false); }; li.append(b); return li; }) : [el('p', 'dim', 'No airport found.')]));
};
$('q').oninput = search; $('from').onclick = () => { $('q').value = ''; search(); $('pick').showModal(); $('q').focus(); }; $('pc').onclick = () => $('pick').close();
$('pick').onclick = e => { if (e.target === $('pick')) $('pick').close(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && sel && !$('pick').open) closeSheet(); });
$('loc').onclick = () => locate(true); $('here').onclick = () => { $('pick').close(); locate(true); };
requestAnimationFrame(tick); load(); if (s.auto) locate(false);
document.fonts?.ready.then(() => { dirty = true; });
})();
