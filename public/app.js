(async () => {
const RATES = ['EUR', 'INR', 'USD', 'GBP'];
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
const s = { from: 'BER', cur: 'EUR', month: '', trip: 'return', len: '', direct: false, region: 'Anywhere', sort: 'price' };
let kept = {}; try { kept = JSON.parse(localStorage.getItem('fernweh') || '{}') || {}; } catch {}
Object.assign(s, kept);
s.month = ''; // start with any time, unless the link says otherwise
// A link can carry the whole search and one trip. Someone else's link never replaces this person's own settings.
const isDay = v => /^20\d\d-\d\d-\d\d$/.test(v || ''), today = () => iso(new Date());
const url = Object.fromEntries(new URLSearchParams(location.search));
let guest = !!url.from && !history.state?.own, maxPrice = 0, target = null;
if (url.from) {
  Object.assign(s, { from: url.from, month: /^20\d\d-\d\d$/.test(url.month || '') && url.month >= today().slice(0, 7) ? url.month : '', trip: url.trip === 'one' ? 'one' : 'return', len: url.len || '', direct: url.direct === '1', region: url.region || 'Anywhere', cur: url.cur || 'EUR', sort: url.sort || 'price' });
  maxPrice = Math.max(0, Math.round(+url.max) || 0);
  if (/^[A-Z]{3}$/.test(url.to || '') && isDay(url.out)) target = { from: s.from, to: url.to, out: url.out, back: isDay(url.back) ? url.back : '', cur: s.cur, price: /^\d{1,7}$/.test(url.p || '') ? +url.p : 0, shared: true };
}
if (!RATES.includes(s.cur)) s.cur = 'EUR';
if (target) s.trip = target.back ? 'return' : 'one';
const remember = () => { try { localStorage.setItem('fernweh', JSON.stringify(guest ? { ...kept, theme: s.theme } : { ...s, month: '' })); } catch {} };
const money = v => new Intl.NumberFormat('en-GB', { style: 'currency', currency: s.cur, maximumFractionDigits: 0 }).format(v);

let AIR, land, borders, failed = false;
try {
  const [a, l, c] = await Promise.all(['airports.json', 'land.json', 'countries.json'].map(async u => { const r = await fetch(u); if (!r.ok) throw 0; return r.json(); }));
  AIR = new Map(a.map(([code, city, cc, lat, lon, region, size, name]) => [code, { code, city, cc, at: [lon, lat], region, size, name }]));
  land = topojson.feature(l, l.objects.land);
  borders = topojson.mesh(c, c.objects.countries, (x, y) => x !== y);
} catch { $('count').textContent = 'The map did not load. Please reload the page.'; return; }
if (!AIR.has(s.from)) s.from = 'BER';
if (target && !AIR.has(target.to)) target = null;
const country = p => { try { return countries.of(p.cc); } catch { return p.cc; } };
const icon = (name, cls = '') => { const n = 'http://www.w3.org/2000/svg', v = document.createElementNS(n, 'svg'), k = document.createElementNS(n, 'use'); v.setAttribute('class', `i ${cls}`); v.setAttribute('aria-hidden', 'true'); k.setAttribute('href', `#i-${name}`); v.append(k); return v; };
// A satellite picture of a place: the globe's own texture, moved and scaled so the place is in the middle
const view = (e, p, w, h, degrees) => { const S = w * 360 / degrees, sx = S * Math.max(0.35, Math.cos(p.at[1] * Math.PI / 180)), sy = S / 2; e.style.backgroundSize = `${sx}px ${sy}px`; e.style.backgroundPosition = `${w / 2 - (p.at[0] + 180) / 360 * sx}px ${Math.min(0, Math.max(h - sy, h / 2 - (90 - p.at[1]) / 180 * sy))}px`; return e; };
const picture = (p, w, h, degrees) => { const e = view(el('span', 'sat'), p, w, h, degrees); e.append(el('span', 'dot')); return e; };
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
      if (weekend()) out.setDate(out.getDate() + (12 - out.getDay()) % 7);
      const n = weekend() ? 2 + (i % 2) : [2, 3, 4, 6, 7, 8, 12, 14, 21][Math.floor(rnd() * 9)];
      const back = new Date(out); back.setDate(back.getDate() + n);
      const month = iso(out).slice(0, 7); if (s.month && month !== s.month) { if (i > 3) continue; out.setFullYear(+s.month.slice(0, 4), +s.month.slice(5) - 1, 1 + Math.floor(rnd() * 27)); if (weekend()) out.setDate(out.getDate() + (12 - out.getDay()) % 7); if (out <= now) continue; back.setTime(out.getTime()); back.setDate(back.getDate() + n); }
      const stops = d > 5500 ? (rnd() < 0.75 ? 1 : 0) : d > 2600 ? +(rnd() < 0.4) : 0;
      const base = (14 + d * 0.021 + Math.max(0, d - 3000) * 0.012) * (0.75 + rnd() * 1.3) * (stops || d < 2600 ? 1 : 1.3);
      fares.push({ to, toA: to, fromA: s.from, price: Math.round(base * (s.trip === 'one' ? 1 : 1.8) * RATE[s.cur]), out: iso(out), back: s.trip === 'one' ? '' : iso(back), stops, stopsBack: stops, mins: Math.round(d / 13 + 35 + stops * 130), air: '', link: '' });
    }
  }
  return fares;
};

// Load fares
let fares = [], isSample = false, canCheck = false, at = 0, run = 0, loading = false;
const weekend = () => s.trip === 'return' && s.len === 'weekend';
const wait = ms => new Promise(ok => setTimeout(ok, ms));
// Asks our server. While it wakes up, the host answers with its own page, so keep asking for a minute.
const ask = async (what, params, still = () => true) => {
  const end = Date.now() + 6e4; let drops = 0;
  while (still()) {
    try {
      const r = await fetch(`api/${what}?` + new URLSearchParams(params), { signal: AbortSignal.timeout(6e4) });
      if (/json/.test(r.headers.get('content-type') || '')) return { status: r.status, data: r.ok ? await r.json() : null };
    } catch { if (navigator.onLine === false || ++drops > 2) break; }
    if (Date.now() > end) break;
    await wait(2500);
  }
  return { status: 0, data: null };
};
const query = month => ({ from: s.from, month, trip: s.trip, cur: s.cur, ...(weekend() && { weekend: 1 }) });
const load = async () => {
  const mine = ++run; peek = null; loading = true; failed = false; remember(); closeSheet(); for (const i of ['list', 'ideas', 'mon']) $(i).classList.add('load'); $('note').textContent = 'Looking for fares…'; $('count').textContent = 'Searching';
  const slow = setTimeout(() => { if (mine === run) { $('count').textContent = 'Waking up'; $('note').textContent = 'Still looking. If nobody has used Fernweh for a while, it needs up to a minute to start.'; } }, 5000);
  const { status, data: got } = await ask('deals', query(s.month), () => mine === run);
  clearTimeout(slow); if (mine !== run) return;
  isSample = !!got?.sample; failed = !isSample && !Array.isArray(got?.fares);
  loading = false; for (const i of ['list', 'ideas', 'mon']) $(i).classList.remove('load');
  fares = failed ? [] : isSample ? sample() : got.fares.filter(f => f.price > 0); canCheck = !isSample && !!got?.canCheck; at = got?.at || Date.now();
  $('mode').hidden = !isSample; $('mode').textContent = 'Sample fares';
  $('note').textContent = failed ? (status === 429 ? 'Too many searches for now. Try again later.' : status ? 'The fare service did not answer. Try again in a moment.' : 'Couldn\'t load fares. Check your connection and try again.') : isSample ? 'Made-up prices to show how it works. Not real offers.' : 'Seen in other people\'s searches in the last two days. Check before you book.';
  if (!s.month) { anyFares = fares; anyKey = fareKey(); }
  bins(); if (maxPrice && top) $('max').value = Math.max(1, Math.min(23, Math.round(maxPrice / top * 24))); render(); suggest(); months();
  if (failed) return;
  if (target) showTarget(); else flyTo(AIR.get(s.from).at);
  if (s.month && anyKey !== fareKey() && !isSample) { // the month chart needs fares for any time
    const key = fareKey(), any = (await ask('deals', query(''), () => key === fareKey())).data;
    if (any?.fares && key === fareKey()) { anyFares = any.fares; anyKey = key; months(); }
  }
  if (!isSample) refreshSaved();
};
// Opens the trip from a shared link or a saved trip, at today's price
const showTarget = async () => {
  const w = target, mine = run, name = AIR.get(w.to).city, say = x => { $('near').textContent = x; };
  if (w.out < today()) { target = null; say(`That trip to ${name} has already left.`); flyTo(AIR.get(s.from).at); return; }
  say(`Looking for the trip to ${name}…`);
  let f = fares.find(f => f.to === w.to && f.out === w.out && f.back === w.back);
  if (!isSample) { const { data } = await ask('trip', { from: w.from, to: w.to, out: w.out, back: w.back, cur: w.cur }, () => mine === run); if (mine !== run || target !== w) return; if (data?.fare && (!f || data.fare.price <= f.price)) { fares = fares.filter(x => x !== f); f = data.fare; fares.push(f); render(); } }
  target = null; say('');
  const other = f || fares.filter(f => f.to === w.to).sort((a, b) => a.price - b.price)[0], was = w.price ? `It was ${money(w.price)} when it was ${w.shared ? 'shared' : 'saved'}` : '';
  if (!other) { say(`Nobody has seen a fare to ${name} for those dates lately.${was ? ` ${was}.` : ''}`); flyTo(AIR.get(s.from).at); return; }
  open(other, false, !f ? `No recent fare for ${nice(w.out)}${w.back ? ` to ${nice(w.back)}` : ''}. This is the cheapest one seen${s.month ? ' that month' : ''}.` : was && f.price !== w.price ? `${was}.` : '');
};

// Filter
let deals = [], top = 0, limitN = 12, sel = null, peek = null, anyFares = [], anyKey = '';
const fareKey = () => [s.from, s.trip, s.cur, weekend()].join();
const anyPrice = () => { $('max').value = 24; maxPrice = 0; };
const phone = () => innerWidth < 900;
const place = f => AIR.get(f.to) || AIR.get(f.toA);
const fits = (f, budget = true) => {
  const p = place(f); if (!p || f.to === s.from) return false;
  if (s.direct && (f.stops || f.stopsBack)) return false;
  if (s.region !== 'Anywhere' && p.region !== s.region) return false;
  if (s.trip === 'return' && s.len) { const n = nights(f); if (s.len === 'weekend') { if (day(f.out).getDay() !== 5 || n < 2 || n > 3) return false; } else { const [a, b] = s.len.split('-').map(Number); if (n < a || n > b) return false; } }
  return !budget || !cap() || f.price <= cap();
};
const best = list => { const m = new Map(); for (const f of list) { const b = m.get(f.to); if (!b || f.price < b.price) m.set(f.to, f); } return [...m.values()]; };
const cap = () => maxPrice || (+$('max').value >= 24 ? 0 : Math.round(top * $('max').value / 24));
const bins = () => {
  const v = best(fares.filter(f => fits(f, false))).map(f => f.price).sort((a, b) => a - b);
  top = v.length ? v[Math.floor((v.length - 1) * 0.94)] * 1.05 : 0;
  const n = Array(24).fill(0); for (const x of v) n[Math.min(23, Math.floor(x / (top || 1) * 24))]++;
  const m = Math.max(1, ...n); $('hist').replaceChildren(...n.map(c => { const i = el('i'); i.style.height = `${c / m * 100}%`; return i; }));
};
// The headline price counts to its new value
let shown = 0, rolling = 0;
const roll = to => {
  const id = ++rolling, from = shown, t0 = performance.now(); if (!to) { shown = 0; $('h1b').textContent = ''; return; }
  const step = t => { if (id !== rolling) return; const u = still.matches || !from ? 1 : Math.max(0, Math.min(1, (t - t0) / 450)); shown = Math.round(from + (to - from) * (1 - (1 - u) ** 3)); $('h1b').textContent = `from ${money(shown)}`; if (u < 1) requestAnimationFrame(step); };
  step(t0);
};
// Lowest fare seen for each month. Taller means dearer.
// The search card repeats month and budget as simple menus. The charts below show the same choice.
const labels = () => { for (const b of document.querySelectorAll('[data-for]')) b.textContent = b.dataset.for === 'cap' ? $('bv').textContent : $(b.dataset.for).selectedOptions[0]?.dataset.short || $(b.dataset.for).selectedOptions[0]?.textContent || ''; };
const option = (value, text, short) => { const o = el('option', '', text); o.value = value; if (short) o.dataset.short = short; return o; };
let budgetKey = '';
const budgets = c => {
  const key = [s.cur, c].join(); if (key !== budgetKey) {
    budgetKey = key; const steps = [50, 75, 100, 150, 200, 300, 500, 1000].map(v => v * (s.cur === 'INR' ? 100 : 1)); if (c && !steps.includes(c)) steps.push(c);
    $('cap').replaceChildren(option('', 'Any price'), ...steps.sort((a, b) => a - b).map(v => option(v, `Up to ${money(v)}`)));
  }
  $('cap').value = c || '';
};
const pickMonth = k => { if (k === s.month) return; s.month = k; $('mo').value = k; labels(); [...$('mon').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.k === k)); limitN = 12; anyPrice(); load(); };
const months = () => {
  const now = new Date(), ok = anyKey === fareKey(), low = {};
  if (ok) for (const f of anyFares) if (fits(f, false)) { const m = f.out.slice(0, 7); if (!low[m] || f.price < low[m]) low[m] = f.price; }
  const v = Object.values(low), hi = Math.max(1, ...v), lo = Math.min(...v), keep = $('mon').scrollLeft;
  const list = [['', 'Any', lo], ...Array.from({ length: 11 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() + i, 1), k = iso(d).slice(0, 7); return [k, d.toLocaleDateString('en-GB', { month: 'short' }), low[k]]; })];
  $('mon').replaceChildren(...list.map(([k, name, p]) => {
    const has = p > 0 && isFinite(p), b = el('button', k && p === lo ? 'low' : ''), bar = el('span', 'bar'); bar.style.height = has ? `${Math.max(14, p / hi * 100)}%` : '6px';
    b.setAttribute('aria-pressed', k === s.month); b.append(el('span', '', has ? money(p) : ''), bar, el('span', '', name));
    b.dataset.k = k; b.onclick = () => pickMonth(k); return b;
  })); $('mon').scrollLeft = keep;
  $('mo').replaceChildren(...list.map(([k, name, p]) => { const long = k ? day(`${k}-01`).toLocaleDateString('en-GB', { month: 'long' }) : 'Any month'; return option(k, k && p > 0 && isFinite(p) ? `${long}, from ${money(p)}` : long, long); })); $('mo').value = s.month; labels();
};
const render = () => {
  const c = cap(), k = +$('max').value; $('bv').textContent = c ? `Up to ${money(c)}` : 'Any price';
  $('max').setAttribute('aria-valuetext', $('bv').textContent);
  [...$('hist').children].forEach((b, i) => b.classList.toggle('on', i < k));
  $('len').hidden = s.trip === 'one';
  deals = best(fares.filter(f => fits(f)));
  const by = { price: (a, b) => a.price - b.price, km: (a, b) => a.price / km(place(a)) - b.price / km(place(b)), soon: (a, b) => a.out.localeCompare(b.out) || a.price - b.price };
  const cheap = [...deals].sort(by.price); hotSet = new Set(cheap.slice(0, 3).map(f => f.to)); marks = cheap;
  deals.sort(by[s.sort] || by.price);
  $('h1c').textContent = $('fromn').textContent = AIR.get(s.from).city; budgets(c); labels(); $('go').lastChild.textContent = loading || failed || !deals.length ? 'See results' : `Show ${deals.length} place${deals.length > 1 ? 's' : ''}`; $('h1r').textContent = s.region === 'Anywhere' ? 'anywhere' : s.region === 'Americas' ? 'the Americas' : s.region;
  roll(cheap[0]?.price || 0);
  if (!loading) $('count').textContent = failed ? 'No fares loaded' : deals.length ? `${deals.length} place${deals.length > 1 ? 's' : ''}` : 'Nothing fits yet';
  if (!deals.length && !failed && !loading) $('list').replaceChildren(el('p', 'dim', 'Try a higher budget, another month or fewer filters.'));
  else $('list').replaceChildren(...deals.slice(0, limitN).map(f => {
    const p = place(f), li = el('li', hotSet.has(f.to) ? 'top' : ''), b = el('button'), rank = cheap.indexOf(f);
    b.append(picture(p, 88, 80, 16), el('span', 'c', p.city), el('span', 'p', money(f.price)), el('span', 'm', `${country(p)}, ${stopsText(Math.max(f.stops, f.stopsBack)).toLowerCase()}`), s.sort === 'km' ? el('span', 'tag', `${km(p).toLocaleString('en-GB')} km`) : rank < 3 ? el('span', 'tag g', rank ? 'Top 3 price' : 'Cheapest') : el('span'), el('span', 'm', f.back ? `${nice(f.out)} to ${nice(f.back)}` : nice(f.out)));
    b.onclick = () => open(f); b.onpointerenter = e => { if (e.pointerType === 'mouse') look(f); }; li.append(b); return li;
  }));
  if (failed) { const b = el('button', 'main', 'Try again'); b.onclick = load; $('list').replaceChildren(b); }
  $('more').hidden = deals.length <= limitN; dirty = true; sync();
};

// Ideas: one good fare for each kind of trip, never the same place twice. They follow the trip settings, not the budget.
const HIGH = new Set('ADD BOG KTM MEX UIO CUZ LPB LXA'.split(' ')); // near the equator, but cool because they're high up
const sunny = f => { const p = place(f), d = day(f.out), sun = 23.4 * Math.sin(2 * Math.PI * (d.getMonth() * 30.4 + d.getDate() - 81) / 365); return !HIGH.has(f.to) && Math.abs(p.at[1] - sun * 0.7) < 19; };
const suggest = () => {
  const pool = fares.filter(f => fits(f, false) && km(place(f)) > 150), used = new Set(), soon = iso(new Date(Date.now() + 30 * 864e5)), cards = [];
  const kinds = [
    ['Quick break', 'bolt', f => km(place(f)) < 1600 && !f.stops && (!f.back || nights(f) <= 4)],
    ['Leaving soon', 'clock', f => f.out <= soon],
    ['Likely warm', 'sun', sunny],
    ['Far for the money', 'globe', f => km(place(f)) > 4000, f => f.price / km(place(f))],
    ['Close by', 'pin', f => km(place(f)) < 900],
  ];
  for (const [name, sign, ok, rank = f => f.price] of kinds) {
    const f = pool.filter(f => ok(f) && !used.has(place(f).city)).sort((a, b) => rank(a) - rank(b))[0]; if (!f) continue;
    const p = place(f), b = el('button'), pic = picture(p, 232, 136, 26), w = el('span', 'w', name); w.prepend(icon(sign)); pic.append(w); used.add(p.city);
    b.append(pic, el('span', 'c', p.city), el('span', 'p', money(f.price)), el('span', 'm', f.back ? `${nice(f.out)}, ${nights(f)} night${nights(f) === 1 ? '' : 's'}` : nice(f.out))); b.onclick = () => open(f); b.fare = f; cards.push(b);
  }
  $('sug').hidden = !cards.length; $('sh').textContent = `Ideas from ${AIR.get(s.from).city}`; $('ideas').replaceChildren(...cards); $('ideas').scrollLeft = 0; card = 0; cards[0]?.classList.add('on');
};
// Swiping the ideas flies the globe to each one
let card = 0, settle = 0;
const look = (f, go) => { if (sel) return; peek = f; planeAt = performance.now(); dirty = true; if (go) flyRoute(f); };
$('ideas').addEventListener('scroll', () => { clearTimeout(settle); settle = setTimeout(() => {
  const all = [...$('ideas').children], i = Math.min(all.length - 1, Math.round($('ideas').scrollLeft / 246)); if (i < 0 || i === card) return;
  card = i; all.forEach((c, k) => c.classList.toggle('on', k === i)); look(all[i].fare, true);
}, 90); }, { passive: true });

// Location: finds the nearest airport in this browser. The position is never sent or saved.
let locating = false;
const pickFrom = code => { guest = false; target = null; s.from = code; s.month = ''; anyPrice(); limitN = 12; load(); };
const locate = () => {
  if (!navigator.geolocation) { $('near').textContent = 'This browser can\'t share your location. Tap the city to choose one.'; return; }
  if (locating) return; locating = true; $('near').textContent = 'Finding your nearest airport…';
  navigator.geolocation.getCurrentPosition(pos => {
    locating = false;
    const me = [pos.coords.longitude, pos.coords.latitude];
    const near = [...AIR.values()].filter(p => p.size < 2).map(p => ({ p, d: d3.geoDistance(me, p.at) * 6371 })).sort((a, b) => a.d - b.d);
    const main = near.find(x => x.p.size === 1 && x.d < 150) || near[0], also = near.filter(x => x !== main && x.p.size === 1 && x.d < 250).slice(0, 2);
    const say = el('span', '', `${main.p.code} is ${Math.round(main.d)} km from you.`); $('near').replaceChildren(say);
    also.forEach((x, i) => { const b = el('button', '', x.p.city === main.p.city ? x.p.code : x.p.city); b.onclick = () => { $('near').textContent = ''; pickFrom(x.p.code); }; $('near').append(i ? ' or ' : ' Or try ', b); });
    if (s.from !== main.p.code) pickFrom(main.p.code); else { guest = false; remember(); flyTo(main.p.at); }
  }, e => { locating = false; $('near').textContent = e.code === 1 ? 'Location is blocked here. Allow it in your browser, or tap the city to choose.' : 'Couldn\'t find your location. Tap the city to choose one.'; }, { timeout: 12000, maximumAge: 600000 });
};

// The address bar always holds the current search, so it can be copied, shared and reloaded
const address = f => {
  const c = cap(), q = new URLSearchParams({ from: s.from });
  for (const [k, v] of Object.entries(f ? { to: f.to, out: f.out, back: f.back, cur: s.cur, p: Math.round(f.price) } : { month: s.month, trip: s.trip === 'one' ? 'one' : '', len: s.trip === 'one' ? '' : s.len, direct: s.direct ? '1' : '', region: s.region === 'Anywhere' ? '' : s.region, max: c || '', sort: s.sort === 'price' ? '' : s.sort, cur: s.cur })) if (v !== '') q.set(k, v);
  return `${location.origin}${location.pathname}?${q}`;
};
let syncing = 0;
const sync = () => { clearTimeout(syncing); syncing = setTimeout(() => { if (loading || failed || target) return; try { history.replaceState({ own: !guest }, '', address(isSample ? null : sel)); } catch {} }, 400); };
const share = async (b, f) => {
  const link = address(f), title = f ? `${AIR.get(s.from).city} to ${place(f).city}, ${money(f.price)}` : `Cheap flights from ${AIR.get(s.from).city}`, name = b.textContent;
  if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ title, text: title, url: link }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(link); b.textContent = 'Link copied'; } catch { prompt('Copy this link', link); }
  setTimeout(() => { b.textContent = name; }, 2000);
};
$('share').onclick = () => share($('share'));

// Saved trips stay in this browser. Each visit looks up their price again.
let saved = []; try { const v = JSON.parse(localStorage.getItem('fernweh-saved') || '[]'); if (Array.isArray(v)) saved = v.filter(w => w && AIR.has(w.from) && AIR.has(w.to) && isDay(w.out) && w.price > 0 && RATES.includes(w.cur)); } catch {}
const same = (w, f) => w.from === s.from && w.cur === s.cur && w.to === f.to && w.out === f.out && w.back === f.back;
const keep = () => { try { localStorage.setItem('fernweh-saved', JSON.stringify(saved.map(({ from, to, out, back, cur, price }) => ({ from, to, out, back, cur, price })))); } catch {} drawSaved(); };
const cash = (v, cur) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(v);
const drawSaved = () => {
  $('kept').hidden = !saved.length;
  $('saved').replaceChildren(...saved.map(w => {
    const li = el('li'), b = el('button', 'go'), x = el('button', 'rm', '×'), city = AIR.get(w.to).city, d = Math.round((w.now || 0) - w.price), gone = w.out < today();
    const news = gone ? 'Already left' : w.now ? (d ? `${cash(Math.abs(d), w.cur)} ${d < 0 ? 'less' : 'more'} than when you saved it` : 'Same price as when you saved it') : w.now === 0 ? `Not seen lately. It was ${cash(w.price, w.cur)}` : w.now === null ? 'Couldn\'t check the price' : `${cash(w.price, w.cur)} when you saved it`;
    b.append(el('span', 'c', `${AIR.get(w.from).city} to ${city}`), el('span', 'p', w.now && !gone ? cash(w.now, w.cur) : ''), el('span', 'm', w.back ? `${nice(w.out)} to ${nice(w.back)}` : nice(w.out)), el('span', `m${w.now && d < 0 && !gone ? ' down' : ''}`, news));
    b.disabled = gone; b.onclick = () => { target = { ...w }; const trip = w.back ? 'return' : 'one'; if (s.from === w.from && s.cur === w.cur && s.trip === trip && !failed && !loading) return showTarget(); if (s.from !== w.from) { if (!guest) kept = { ...s, month: '' }; guest = true; } s.from = w.from; s.cur = $('cur').value = w.cur; s.trip = $('trip').value = trip; s.month = ''; anyPrice(); load(); };
    x.setAttribute('aria-label', `Remove the trip to ${city}`); x.onclick = () => { saved = saved.filter(v => v !== w); keep(); }; li.append(b, x); return li;
  }));
};
let checked = 0;
const refreshSaved = async () => {
  if (Date.now() - checked < 18e5) return; checked = Date.now();
  for (const w of [...saved]) {
    if (w.out < today() || w.now) continue;
    const { data } = await ask('trip', { from: w.from, to: w.to, out: w.out, back: w.back, cur: w.cur });
    w.now = data ? data.fare?.price || 0 : null; drawSaved();
  }
};

const AIRLINES = Object.fromEntries("FR Ryanair|U2 easyJet|EC easyJet Europe|DS easyJet Switzerland|W6 Wizz Air|W4 Wizz Air Malta|W9 Wizz Air UK|LH Lufthansa|EW Eurowings|4Y Discover Airlines|EN Air Dolomiti|DE Condor|X3 TUI fly|TB TUI fly Belgium|BY TUI Airways|OR TUI fly Netherlands|XQ SunExpress|XC Corendon Airlines|PC Pegasus|TK Turkish Airlines|VF AJet|LX Swiss|WK Edelweiss|OS Austrian Airlines|SN Brussels Airlines|AF Air France|KL KLM|HV Transavia|TO Transavia France|BA British Airways|LS Jet2|VS Virgin Atlantic|LM Loganair|EI Aer Lingus|IB Iberia|I2 Iberia Express|VY Vueling|V7 Volotea|UX Air Europa|NT Binter Canarias|TP TAP Air Portugal|S4 Azores Airlines|AZ ITA Airways|NO Neos|A3 Aegean Airlines|OA Olympic Air|GQ Sky Express|CY Cyprus Airways|KM KM Malta Airlines|SK SAS|DY Norwegian|D8 Norwegian Sweden|N0 Norse Atlantic|WF Widerøe|AY Finnair|BT airBaltic|LO LOT Polish Airlines|FI Icelandair|OG Play|RC Atlantic Airways|DX DAT|QS Smartwings|RO TAROM|H4 HiSky|FB Bulgaria Air|JU Air Serbia|OU Croatia Airlines|JP Adria Airways|YM Air Montenegro|LG Luxair|A9 Georgian Airways|J2 Azerbaijan Airlines|HY Uzbekistan Airways|KC Air Astana|FS FlyArystan|SU Aeroflot|S7 S7 Airlines|DP Pobeda|LY El Al|6H Israir|IZ Arkia|RJ Royal Jordanian|ME Middle East Airlines|MS EgyptAir|SM Air Cairo|AT Royal Air Maroc|3O Air Arabia Maroc|TU Tunisair|BJ Nouvelair|AH Air Algérie|EK Emirates|FZ flydubai|EY Etihad Airways|G9 Air Arabia|3L Air Arabia Abu Dhabi|5W Wizz Air Abu Dhabi|QR Qatar Airways|SV Saudia|XY flynas|F3 flyadeal|GF Gulf Air|KU Kuwait Airways|J9 Jazeera Airways|WY Oman Air|OV SalamAir|AI Air India|IX Air India Express|6E IndiGo|SG SpiceJet|QP Akasa Air|UK Vistara|S5 Star Air|9I Alliance Air|UL SriLankan Airlines|RA Nepal Airlines|H9 Himalaya Airlines|KB Drukair|B3 Bhutan Airlines|BG Biman Bangladesh Airlines|BS US-Bangla Airlines|PK Pakistan International Airlines|SQ Singapore Airlines|TR Scoot|MH Malaysia Airlines|AK AirAsia|D7 AirAsia X|FD Thai AirAsia|XJ Thai AirAsia X|QZ Indonesia AirAsia|OD Batik Air Malaysia|TG Thai Airways|PG Bangkok Airways|SL Thai Lion Air|VZ Thai Vietjet Air|DD Nok Air|VN Vietnam Airlines|VJ VietJet Air|QH Bamboo Airways|GA Garuda Indonesia|JT Lion Air|ID Batik Air|QG Citilink|PR Philippine Airlines|5J Cebu Pacific|K6 Air Cambodia|CX Cathay Pacific|UO HK Express|HX Hong Kong Airlines|NX Air Macau|CI China Airlines|BR EVA Air|JX Starlux Airlines|IT Tigerair Taiwan|CA Air China|MU China Eastern|CZ China Southern|HU Hainan Airlines|3U Sichuan Airlines|MF XiamenAir|ZH Shenzhen Airlines|HO Juneyao Air|9C Spring Airlines|JL Japan Airlines|NH ANA|MM Peach|GK Jetstar Japan|ZG ZIPAIR|KE Korean Air|OZ Asiana Airlines|7C Jeju Air|TW T'way Air|LJ Jin Air|YP Air Premia|QF Qantas|JQ Jetstar|VA Virgin Australia|NZ Air New Zealand|FJ Fiji Airways|ET Ethiopian Airlines|KQ Kenya Airways|SA South African Airways|FA FlySafair|WB RwandAir|MK Air Mauritius|HM Air Seychelles|UR Uganda Airlines|TC Air Tanzania|HC Air Senegal|DT TAAG Angola Airlines|VR Cabo Verde Airlines|BF French bee|SS Corsair|TX Air Caraïbes|UA United Airlines|AA American Airlines|DL Delta Air Lines|B6 JetBlue|AS Alaska Airlines|WN Southwest Airlines|NK Spirit Airlines|F9 Frontier Airlines|G4 Allegiant Air|SY Sun Country Airlines|HA Hawaiian Airlines|AC Air Canada|WS WestJet|TS Air Transat|PD Porter Airlines|AM Aeroméxico|Y4 Volaris|VB VivaAerobus|CM Copa Airlines|AV Avianca|LA LATAM Airlines|JJ LATAM Brasil|G3 GOL|AD Azul|AR Aerolíneas Argentinas|FO Flybondi|WJ JetSMART Argentina|JA JetSMART|H2 Sky Airline|DM Arajet|CU Cubana|UU Air Austral".split('|').map(x => [x.slice(0, 2), x.slice(3)]));
// Details
const gUrl = f => `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${f.fromA || s.from} to ${f.toA || f.to} on ${f.out}${f.back ? ` through ${f.back}` : ' one way'}`)}&curr=${s.cur}`;
const link = (cls, text, href) => { const a = el('a', cls, text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
const closeSheet = () => { $('sheet').classList.remove('open'); $('sheet').style.transform = ''; document.body.classList.remove('sel'); if (sel) peek = null; sel = null; dirty = true; sync(); };
const open = (f, keepView, hint) => {
  const p = place(f), o = AIR.get(s.from), first = !keepView; sel = f;
  const x = el('button', '', '×'); x.id = 'x'; x.setAttribute('aria-label', 'Close'); x.onclick = closeSheet;
  const wide = phone() ? Math.min(innerWidth, 500) : 500, head = view(el('div', 'grip sat'), p, wide, phone() ? 148 : 240, 34); let gy = null, dy = 0; const sh = $('sheet');
  head.onpointerdown = e => { if (e.target === x) return; gy = e.clientY; dy = 0; head.setPointerCapture(e.pointerId); sh.classList.add('drag'); }; head.onpointermove = e => { if (gy === null) return; dy = Math.max(0, e.clientY - gy); sh.style.transform = `translateY(${dy}px)`; };
  head.onpointerup = head.onpointercancel = () => { if (gy === null) return; gy = null; sh.classList.remove('drag'); if (dy > 80) closeSheet(); else sh.style.transform = ''; };
  head.append(el('span', 'dot'), el('h2', '', p.city), el('p', 'dim', `${country(p)}, ${km(p).toLocaleString('en-GB')} km away`), x);
  const leg = el('div', 'leg'), side = (c, t) => { const d = el('div', '', c); d.append(el('span', '', t)); return d; };
  const way = el('i'); way.append(icon('plane')); leg.append(side(f.fromA || s.from, o.city), way, side(f.toA || f.to, p.city));
  const fare = el('div', 'fare box'), price = el('div'); fare.append(price, leg); price.append(el('div', 'big', money(f.price)), el('p', 'dim', `${f.back ? 'Return' : 'One way'}, one adult${isSample ? '. Sample price, not a real offer' : ', seen in the last two days'}`));
  const when = el('dl', 'facts');
  for (const [k, sign, v] of [['Dates', 'when', f.back ? `${nice(f.out)} to ${nice(f.back)}` : nice(f.out)], ['Stay', 'stay', f.back && `${nights(f)} night${nights(f) === 1 ? '' : 's'}`], ['Stops', 'direct', f.back && f.stops !== f.stopsBack ? `${stopsText(f.stops)} there, ${stopsText(f.stopsBack).toLowerCase()} back` : stopsText(f.stops)], ['Flight there', 'clock', hours(f.mins)], ['Airline', 'airline', f.air && (AIRLINES[f.air] || f.air)]]) if (v) { const d = el('div'); d.append(icon(sign), el('dt', '', k), el('dd', '', v)); when.append(d); }
  const chk = el('div'); chk.id = 'chk'; chk.hidden = true; chk.setAttribute('role', 'status');
  const row = el('div', 'row');
  if (canCheck) { const b = el('button', 'main', 'Check price now'); b.onclick = () => check(f, b, chk); row.append(b); }
  if (f.link && !isSample) row.append(link(canCheck ? 'ghost' : 'main', 'Aviasales', 'https://www.aviasales.com/search/' + f.link));
  row.append(link(canCheck || (f.link && !isSample) ? 'ghost' : 'main', isSample ? 'See real prices on Google Flights' : 'Google Flights', gUrl(f)));
  if (hint) price.append(el('p', 'hint', hint));
  if (!isSample) {
    const k = el('button', 'ghost'), label = () => { const on = saved.some(w => same(w, f)); k.textContent = on ? 'Saved' : 'Save trip'; k.setAttribute('aria-pressed', on); }, sb = el('button', 'ghost', 'Share');
    k.onclick = () => { if (saved.some(w => same(w, f))) saved = saved.filter(w => !same(w, f)); else saved = [{ from: s.from, to: f.to, out: f.out, back: f.back, cur: s.cur, price: f.price, now: f.price }, ...saved].slice(0, 12); keep(); label(); };
    label(); sb.onclick = () => share(sb, f); row.append(k, sb);
  }
  const parts = [head, fare, row, chk, when], old = $('alt')?.lastChild?.scrollLeft || 0;
  const others = fares.filter(g => g.to === f.to && fits(g)).sort((a, b) => a.price - b.price).slice(0, 14).sort((a, b) => a.out.localeCompare(b.out));
  let strip;
  if (others.length > 1) {
    const alt = el('div'), hi = Math.max(...others.map(g => g.price)), lo = Math.min(...others.map(g => g.price)); strip = el('div'); alt.id = 'alt'; alt.className = 'box'; alt.append(el('h3', '', 'Other dates'), strip);
    for (const g of others) { const b = el('button'), i = el('i'); i.style.height = `${Math.max(16, g.price / hi * 100)}%`; if (g.price === lo) b.className = 'low'; b.setAttribute('aria-pressed', g === f); b.setAttribute('aria-label', `${nice(g.out)}${g.back ? ` to ${nice(g.back)}` : ''}, ${money(g.price)}`); b.append(el('span', '', money(g.price)), i, el('span', '', day(g.out).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))); b.onclick = () => open(g, true); strip.append(b); }
    parts.push(alt);
  }
  $('sheet').replaceChildren(...parts); if (first) $('sheet').scrollTop = 0; $('sheet').classList.add('open'); document.body.classList.add('sel'); if (strip) { strip.scrollLeft = old; if (first) { const on = strip.querySelector('[aria-pressed=true]'); strip.scrollLeft = on.offsetLeft - strip.offsetLeft - 100; } } $('sheet').focus({ preventScroll: true });
  if (first) { planeAt = performance.now(); flyRoute(f); if (phone()) scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' }); }
  dirty = true; sync();
};
const check = async (f, b, box) => {
  b.disabled = true; b.textContent = 'Checking…'; box.hidden = true;
  let r = null, code = 0;
  try { const q = await fetch('api/check?' + new URLSearchParams({ from: f.fromA || s.from, to: f.toA || f.to, out: f.out, back: f.back, cur: s.cur })); code = q.status; if (q.ok) r = await q.json(); } catch {}
  b.disabled = false; b.textContent = 'Check price now'; if (sel !== f) return; box.hidden = false; box.replaceChildren();
  if (!r) return box.append(el('p', '', code === 429 ? 'No price checks left for now. Google Flights still works.' : 'The check did not work. Try Google Flights instead.'));
  if (!r.price) return box.append(el('p', '', 'Google Flights shows nothing for these dates now. The fare is probably gone.'));
  const d = r.price - f.price;
  box.append(el('b', '', `${money(r.price)} on Google Flights, checked at ${new Date(r.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`), el('p', '', Math.abs(d) < 1 ? 'Same as the fare we found.' : `${money(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than the fare we found.`), el('p', 'fine', [r.airline, stopsText(r.stops), hours(r.mins)].filter(Boolean).join(', ')));
  if (r.range && r.range[1] > r.range[0]) {
    const [a, c] = r.range, lo = Math.min(a, r.price) * 0.85, hi = Math.max(c, r.price) * 1.1, x = v => `${(v - lo) / (hi - lo) * 100}%`;
    const sc = el('div', 'sc'), i = el('i'), m = el('b'); i.style.left = x(a); i.style.width = `${(c - a) / (hi - lo) * 100}%`; m.style.left = x(r.price); sc.append(i, m);
    box.append(sc, el('p', 'fine', `Usually ${money(a)} to ${money(c)}${r.level ? `. Right now it's ${r.level}.` : '.'}`));
  }
  if (/^https:\/\/www\.google\./.test(r.url)) box.append(link('', 'See this on Google Flights', r.url));
};

// Light and dark. The page colours are in index.html, the map colours here.
const LOOKS = {
  light: { bg: '#0b2f9e', sea: '#2a7fd6', land: '#7fb069', night: 0 },
  dark: { bg: '#050a1d', sea: '#173c80', land: '#48663f', night: 1 },
};
let T;
const dress = k => {
  s.theme = k === 'dark' ? 'dark' : 'light'; T = LOOKS[s.theme]; document.documentElement.dataset.look = s.theme;
  document.querySelector('meta[name=theme-color]').content = T.bg; $('skin').setAttribute('aria-pressed', s.theme === 'dark');
};
dress(s.theme);
$('skin').onclick = () => { dress(s.theme === 'dark' ? 'light' : 'dark'); remember(); dirty = true; };

// Globe
let covered = '', W = 0, H = 0, zoom = 1, rot = [-AIR.get(s.from).at[0] + 40, -20], dirty = true, marks = [], hotSet = new Set(), hits = [], fly = null, spin = 0, planeAt = 0, R = 1, padT = 0, padB = 0, born = new Map();
const cv = $('globe'), g = cv.getContext('2d'), proj = d3.geoOrthographic().clipAngle(90).precision(0.4), path = d3.geoPath(proj, g), chip = { bg: '#ffffff', ink: '#0e1a3c', best: '#0a7a4b', hot: '#ffc53d' };
const earth = window.makeEarth?.($('gl'), () => { dirty = true; });
const flyRoute = f => { const a = AIR.get(s.from).at, b = place(f).at, d = d3.geoDistance(a, b); flyTo(d3.geoInterpolate(a, b)(0.55), Math.max(1, Math.min(4.5, 0.95 / Math.max(0.1, d)))); };
const size = () => { const b = cv.getBoundingClientRect(), r = Math.min(2, devicePixelRatio || 1); W = b.width; H = b.height; cv.width = W * r; cv.height = H * r; g.setTransform(r, 0, 0, r, 0, 0); dirty = true; };
const ro = new ResizeObserver(size); ro.observe(cv); ro.observe($('hd'));
const space = () => (phone() && sel ? [60, innerHeight * 0.34] : [$('hd').offsetHeight + 2, H - (phone() ? 78 : 0)]);
const flyTo = (at, z = 1) => {
  const to = [-at[0], -Math.max(-60, Math.min(60, at[1]))]; spin = 0;
  if (still.matches) { rot = to; zoom = z; dirty = true; return; }
  const i = d3.geoInterpolate([-rot[0], -rot[1]], [-to[0], -to[1]]); fly = { t: performance.now(), i, a: zoom, z };
};
const draw = t => {
  const [nt, nb] = space(); if (!padB || still.matches) { padT = nt; padB = nb; } padT += (nt - padT) * 0.14; padB += (nb - padB) * 0.14; if (Math.abs(nt - padT) + Math.abs(nb - padB) > 0.5) dirty = true;
  R = Math.max(40, Math.min(W, padB - padT)) * 0.52 * zoom; const cx = W / 2, cy = (padT + padB) / 2, mid = [-rot[0], -rot[1]], cur = sel || peek;
  // The more the globe reaches under the headline, the stronger the shade behind the text
  const cover = Math.max(0, Math.min(1, (nt + 4 - (cy - R)) / 50)).toFixed(2); if (cover !== covered) { covered = cover; $('hd').style.setProperty('--cover', cover); }
  proj.translate([cx, cy]).scale(R).rotate([rot[0], rot[1]]); g.clearRect(0, 0, W, H);
  const solid = earth?.ready; if (solid) earth.draw(W, H, Math.min(2, devicePixelRatio || 1), cx, cy, R, mid, zoom, T.night);
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip(); g.lineJoin = 'round';
  if (!solid) { const q = g.createRadialGradient(cx - R * 0.35, cy - R * 0.45, R * 0.1, cx, cy, R); q.addColorStop(0, '#6db4f5'); q.addColorStop(1, T.sea); g.fillStyle = q; g.fill(); g.beginPath(); path(land); g.fillStyle = T.land; g.fill(); }
  const close = Math.max(0, Math.min(1, zoom - 1.1)); // borders fade in when you come closer
  if (close > 0 || !solid) { g.globalAlpha = solid ? close : 0.7; g.strokeStyle = '#ffffff99'; g.lineWidth = 0.8; g.beginPath(); path(borders); g.stroke(); g.strokeStyle = '#ffffffb3'; g.beginPath(); path(land); g.stroke(); }
  g.restore();
  const seen = p => d3.geoDistance(p, mid) < 1.48, from = AIR.get(s.from).at;
  const arc = (to, n = 56) => { const i = d3.geoInterpolate(from, to), lift = Math.min(0.32, d3.geoDistance(from, to) * 0.2), out = []; for (let k = 0; k <= n; k++) { const u = k / n, q = i(u), a = proj(q), m = 1 + Math.sin(Math.PI * u) * lift, x = cx + (a[0] - cx) * m, y = cy + (a[1] - cy) * m; out.push([x, y, d3.geoDistance(q, mid) < Math.PI / 2 || Math.hypot(x - cx, y - cy) > R]); } return out; };
  const line = (pts, upTo = 1) => { g.beginPath(); let pen = false; pts.slice(0, Math.ceil(pts.length * upTo)).forEach(([x, y, v]) => { if (v) pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = v; }); g.stroke(); };
  g.lineCap = 'round'; const flat = to => { const i = d3.geoInterpolate(from, to); g.lineWidth = 3; g.strokeStyle = '#04103a40'; line(Array.from({ length: 57 }, (_, k) => { const q = i(k / 56), a = proj(q); return [a[0], a[1], d3.geoDistance(q, mid) < Math.PI / 2]; })); };
  if (!cur) { for (const f of marks.slice(0, 3)) flat(place(f).at); g.lineWidth = 2.5; g.strokeStyle = chip.hot; for (const f of marks.slice(0, 3)) line(arc(place(f).at)); }
  hits = [];
  for (const f of marks) { const p = place(f).at; if (!seen(p)) continue; const [x, y] = proj(p); hits.push({ f, x, y }); g.beginPath(); const lit = cur ? f.to === cur.to : hotSet.has(f.to); g.arc(x, y, lit ? 5 : 3, 0, 7); g.fillStyle = lit ? chip.hot : '#ffffff'; g.fill(); g.lineWidth = lit ? 2 : 1; g.strokeStyle = lit ? '#ffffff' : '#0e1a3c80'; g.stroke(); }
  if (seen(from)) { const [x, y] = proj(from); g.beginPath(); g.arc(x, y, 15, 0, 7); g.fillStyle = '#ffffff40'; g.fill(); g.beginPath(); g.arc(x, y, 8, 0, 7); g.fillStyle = '#ffffff'; g.fill(); g.beginPath(); g.arc(x, y, 5, 0, 7); g.fillStyle = '#1657e8'; g.fill(); }
  if (cur) {
    const pts = arc(place(cur).at, 90), grow = still.matches ? 1 : Math.max(0, Math.min(1, (t - planeAt) / 1100)); flat(place(cur).at); g.lineWidth = 3.5; g.strokeStyle = chip.hot; line(pts, grow);
    const u = still.matches ? 0.5 : grow < 1 ? grow : ((t - planeAt - 1100) / 5000) % 1, k = Math.min(pts.length - 2, Math.floor(u * (pts.length - 1))), a = pts[k], b = pts[k + 1];
    if (a[2]) { g.save(); g.translate(a[0], a[1]); g.rotate(Math.atan2(b[1] - a[1], b[0] - a[0])); g.scale(1.25, 1.25); g.shadowColor = '#04103a99'; g.shadowBlur = 8; g.shadowOffsetY = 5; g.fillStyle = '#ffffff'; g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.beginPath(); [[13, 0], [8, -2], [3, -2], [-3, -11], [-6, -11], [-3, -2], [-8, -2], [-11, -6], [-13, -6], [-11, 0], [-13, 6], [-11, 6], [-8, 2], [-3, 2], [-6, 11], [-3, 11], [3, 2], [8, 2]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke(); g.restore(); }
  }
  // Price labels, cheapest first, only where there's room
  const boxes = [], show = sel ? hits.filter(h => h.f.to === sel.to).map(h => ({ ...h, f: sel })) : peek ? [...hits].sort((a, b) => (b.f.to === peek.to) - (a.f.to === peek.to)).map(h => (h.f.to === peek.to ? { ...h, f: peek } : h)) : hits, now = new Set();
  const lines = [], tags = [];
  const keepClear = cur ? [] : hits.filter(h => hotSet.has(h.f.to)).map(h => ({ to: h.f.to, x: h.x, y: h.y })); if (!cur && seen(from)) { const [x, y] = proj(from); keepClear.push({ to: '', x, y }); }
  g.textBaseline = 'middle';
  for (const h of show) {
    if (boxes.length >= (W < 600 ? 9 : 20)) break;
    const hot = cur ? h.f.to === cur.to : hotSet.has(h.f.to), name = place(h.f).city, price = money(h.f.price);
    g.font = '600 13px Figtree,sans-serif'; const a = g.measureText(name).width; g.font = '800 14px Figtree,sans-serif'; const w = a + g.measureText(price).width + 26;
    // Above the point if there's room. The three cheapest try more spots, tied to their point by a line, so they always show.
    const mid2 = h.x - w / 2, spots = [[mid2, h.y - 42, 'up'], [mid2, h.y + 14, 'down']];
    if (hot) spots.push([h.x + 16, h.y - 14], [h.x - w - 16, h.y - 14], ...[0, 0.6, -0.6, 1.1, -1.1].flatMap(k => [[mid2 + k * w, h.y + 48], [mid2 + k * w, h.y - 76]]), ...[0, 0.7, -0.7].flatMap(k => [[mid2 + k * w, h.y + 84], [mid2 + k * w, h.y - 112]]));
    const free = ([sx, y]) => {
      const x = Math.max(6, Math.min(W - w - 6, sx));
      if (y < padT + (sel ? 0 : 50 * covered) || y + 28 > H - (phone() ? 88 : 4) || (x + w > W - 72 && y + 26 > H - (phone() ? 160 : 210))) return false;
      if (boxes.some(b => x < b.x + b.w + 4 && x + w + 4 > b.x && y < b.y + 32 && y + 32 > b.y)) return false;
      return !keepClear.some(q => q.to !== h.f.to && q.x > x - 7 && q.x < x + w + 7 && q.y > y - 7 && q.y < y + 35);
    };
    const spot = spots.find(free); if (!spot) continue;
    const x = Math.max(6, Math.min(W - w - 6, spot[0])), y = spot[1], side = spot[2];
    boxes.push({ x, y, w }); now.add(h.f.to); if (!born.has(h.f.to)) born.set(h.f.to, t); const age = still.matches ? 1 : Math.max(0, Math.min(1, (t - born.get(h.f.to)) / 240)); if (age < 1) dirty = true; g.globalAlpha = age; h.box = { x, y, w }; const hit = hits.find(q => q.f.to === h.f.to); if (hit) hit.box = h.box;
    const tip = Math.max(x + 14, Math.min(x + w - 14, h.x));
    const alpha = g.globalAlpha; g.globalAlpha = 1;
    if (!side) lines.push(() => { g.globalAlpha = alpha; g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath(); g.moveTo(h.x, h.y); g.lineTo(Math.max(x + 6, Math.min(x + w - 6, h.x)), Math.max(y + 4, Math.min(y + 24, h.y))); g.stroke(); g.beginPath(); g.arc(h.x, h.y, 5, 0, 7); g.fillStyle = chip.hot; g.fill(); g.stroke(); g.globalAlpha = 1; });
    tags.push(() => { g.globalAlpha = alpha;
    g.save(); g.shadowColor = '#04103a73'; g.shadowBlur = 12; g.shadowOffsetY = 4; g.fillStyle = hot ? chip.hot : chip.bg;
    g.beginPath(); g.roundRect(x, y, w, 28, 10); if (side === 'down') { g.moveTo(tip - 6, y + 1); g.lineTo(tip, y - 6); g.lineTo(tip + 6, y + 1); } else if (side === 'up') { g.moveTo(tip + 6, y + 27); g.lineTo(tip, y + 34); g.lineTo(tip - 6, y + 27); } g.fill(); g.restore();
    g.fillStyle = chip.ink; g.font = '600 13px Figtree,sans-serif'; g.fillText(name, x + 10, y + 14.5); g.font = '800 14px Figtree,sans-serif'; g.fillText(price, x + a + 16, y + 14.5); g.globalAlpha = 1;
    });
  }
  for (const paint of [...lines, ...tags]) paint(); // lines first, so none crosses a label
  for (const k of born.keys()) if (!now.has(k)) born.delete(k);
};
const tick = t => {
  if (fly) { const u = Math.min(1, Math.max(0, (t - fly.t) / 1200)), e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2, p = fly.i(e); rot = [-p[0], -p[1]]; zoom = fly.a + (fly.z - fly.a) * e; dirty = true; if (u === 1) fly = null; }
  else if (Math.abs(spin) > 0.02) { rot[0] += spin; spin *= 0.95; dirty = true; }
  if (W && !(phone() && scrollY > H * 0.85) && (dirty || ((sel || peek) && !still.matches))) { dirty = false; draw(t); }
  requestAnimationFrame(tick);
};
const ptr = new Map(); let moved = 0, pinch = 0;
const setZoom = z => { zoom = Math.max(0.8, Math.min(6, z)); fly = null; dirty = true; };
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); fly = null; spin = 0; if (ptr.size === 1) moved = 0; pinch = 0; };
cv.onpointermove = e => {
  const o = ptr.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; ptr.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.hypot(dx, dy);
  if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) setZoom(zoom * d / pinch); pinch = d; return; }
  const k = 60 / R; rot = [rot[0] + dx * k, Math.max(-85, Math.min(85, rot[1] - dy * k))]; spin = still.matches ? 0 : dx * k; dirty = true;
};
const up = e => { const tap = ptr.size === 1 && moved < 8 && e.type === 'pointerup'; ptr.delete(e.pointerId); pinch = 0; if (!tap) return; spin = 0;
  const b = cv.getBoundingClientRect(), x = e.clientX - b.x, y = e.clientY - b.y;
  const h = hits.find(h => h.box && x > h.box.x && x < h.box.x + h.box.w && y > h.box.y - 4 && y < h.box.y + 30) || hits.map(h => ({ h, d: Math.hypot(h.x - x, h.y - y) })).filter(q => q.d < 20).sort((a, b) => a.d - b.d)[0]?.h;
  if (h) open(h.f); else if (sel) closeSheet(); else if (peek) { peek = null; flyTo(AIR.get(s.from).at); } };
cv.onpointerup = up; cv.onpointercancel = up;
cv.addEventListener('wheel', e => { if (!e.ctrlKey && innerWidth < 900) return; e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
$('zin').onclick = () => setZoom(zoom * 1.4); $('zout').onclick = () => setZoom(zoom / 1.4);
$('go').onclick = () => $('found').scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth' });
$('lucky').onclick = () => { const pool = deals.filter(f => f !== sel); if (pool.length) open(pool[Math.floor(Math.random() * pool.length)]); };

// Controls
for (const k of ['trip', 'len', 'sort', 'cur']) { $(k).value = s[k]; if ($(k).selectedIndex < 0) { $(k).selectedIndex = 0; s[k] = $(k).value; } }
$('direct').checked = !!s.direct;
const change = () => { remember(); limitN = 12; closeSheet(); bins(); render(); suggest(); months(); };
for (const k of ['trip', 'cur']) $(k).onchange = e => { s[k] = e.target.value; limitN = 12; anyPrice(); load(); };
$('len').onchange = e => { const was = weekend(); s.len = e.target.value; if (was || weekend()) { limitN = 12; anyPrice(); load(); } else change(); }; $('direct').onchange = e => { s.direct = e.target.checked; change(); };
$('sort').onchange = e => { s.sort = e.target.value; remember(); limitN = 12; render(); };
$('mo').onchange = e => pickMonth(e.target.value);
$('cap').onchange = e => { const v = +e.target.value; anyPrice(); if (v) { maxPrice = v; if (top) $('max').value = Math.max(1, Math.min(23, Math.round(v / top * 24))); } limitN = 12; peek = null; if (sel) closeSheet(); render(); };
let step = 24; $('max').oninput = () => { maxPrice = 0; if (step !== $('max').value) { step = $('max').value; navigator.vibrate?.(6); } limitN = 12; peek = null; if (sel) closeSheet(); render(); }; $('more').onclick = () => { limitN += 24; render(); };
$('reg').append(...['Anywhere', 'Europe', 'Asia', 'Africa', 'Americas', 'Oceania'].map(r => { const b = el('button', '', r); b.setAttribute('aria-pressed', r === s.region); b.onclick = () => { s.region = r; for (const c of $('reg').children) c.setAttribute('aria-pressed', c === b); anyPrice(); change(); const f = marks[0]; if (f && r !== 'Anywhere') flyTo({ Europe: [13, 49], Asia: [95, 24], Africa: [20, 3], Americas: [-80, 15], Oceania: [145, -25] }[r], r === 'Europe' ? 2.4 : 1.4); else flyTo(AIR.get(s.from).at); }; return b; }));
if (![...$('reg').children].some(b => b.textContent === s.region)) { s.region = 'Anywhere'; $('reg').firstChild.setAttribute('aria-pressed', true); }
const all = [...AIR.values()], plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const search = () => {
  const q = plain($('q').value.trim());
  const list = q ? all.map(p => { const c = plain(p.city), n = plain(p.name), k = p.code.toLowerCase(); return { p, r: k === q ? 9 : c === q ? 8 : c.startsWith(q) ? 6 : k.startsWith(q) && q.length > 1 ? 4 : n.includes(q) || plain(country(p)).startsWith(q) ? 2 : 0 }; }).filter(x => x.r).sort((a, b) => b.r - a.r || b.p.size - a.p.size || a.p.city.localeCompare(b.p.city)).slice(0, 30).map(x => x.p) : ['BER', 'FRA', 'MUC', 'HAM', 'BOM', 'DEL', 'LON', 'AMS'].map(c => AIR.get(c)).filter(Boolean);
  $('res').replaceChildren(...(list.length ? list.map(p => { const li = el('li'), b = el('button'), d = el('span', '', `${p.city}, ${country(p)}`); d.append(el('br'), el('span', 'fine', p.name)); b.append(el('b', '', p.code), d); b.onclick = () => { $('pick').close(); $('near').textContent = ''; pickFrom(p.code); }; li.append(b); return li; }) : [el('p', 'dim', 'No airport found.')]));
};
$('q').oninput = search; $('from').onclick = () => { $('q').value = ''; search(); $('pick').showModal(); $('q').focus(); }; $('pc').onclick = () => $('pick').close();
$('pick').onclick = e => { if (e.target === $('pick')) $('pick').close(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && sel && !$('pick').open) closeSheet(); });
$('loc').onclick = locate; $('here').onclick = () => { $('pick').close(); locate(); };
$('list').onpointerleave = () => { if (!phone() && !sel) { peek = null; dirty = true; } };
addEventListener('scroll', () => { dirty = true; }, { passive: true });
zoom = still.matches ? 1 : 0.55; requestAnimationFrame(tick); drawSaved(); load();
if (!kept.from && !url.from) { const b = el('button', '', 'Use my location'); b.onclick = locate; $('near').append('Not leaving from Berlin? ', b); }
if ('serviceWorker' in navigator && window === window.top) navigator.serviceWorker.register('sw.js').catch(() => {});
document.fonts?.load('800 14px Figtree').then(() => { dirty = true; });
})();
