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

let AIR, land, failed = false;
try {
  const [a, l] = await Promise.all(['airports.json', 'land.json'].map(async u => { const r = await fetch(u); if (!r.ok) throw 0; return r.json(); }));
  AIR = new Map(a.map(([code, city, cc, lat, lon, region, size, name]) => [code, { code, city, cc, at: [lon, lat], region, size, name }]));
  land = topojson.feature(l, l.objects.land);
} catch { $('count').textContent = 'The map did not load. Please reload the page.'; return; }
if (!AIR.has(s.from)) s.from = 'BER';
if (target && !AIR.has(target.to)) target = null;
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
  $('mode').hidden = failed; $('mode').className = isSample ? 's' : ''; $('mode').textContent = isSample ? 'Sample fares' : 'Real fares';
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
const months = () => {
  const now = new Date(), ok = anyKey === fareKey(), low = {};
  if (ok) for (const f of anyFares) if (fits(f, false)) { const m = f.out.slice(0, 7); if (!low[m] || f.price < low[m]) low[m] = f.price; }
  const v = Object.values(low), hi = Math.max(1, ...v), lo = Math.min(...v), keep = $('mon').scrollLeft;
  const list = [['', 'Any', lo], ...Array.from({ length: 11 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() + i, 1), k = iso(d).slice(0, 7); return [k, d.toLocaleDateString('en-GB', { month: 'short' }), low[k]]; })];
  $('mon').replaceChildren(...list.map(([k, name, p]) => {
    const has = p > 0 && isFinite(p), b = el('button', k && p === lo ? 'low' : ''), bar = el('span', 'bar'); bar.style.height = has ? `${Math.max(14, p / hi * 100)}%` : '12%';
    b.setAttribute('aria-pressed', k === s.month); b.append(el('span', '', has ? money(p) : ''), bar, el('span', '', name));
    b.onclick = () => { if (k === s.month) return; s.month = k; for (const c of $('mon').children) c.setAttribute('aria-pressed', c === b); limitN = 12; anyPrice(); load(); }; return b;
  })); $('mon').scrollLeft = keep;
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
  $('from').textContent = AIR.get(s.from).city;
  roll(cheap[0]?.price || 0);
  if (!loading) $('count').textContent = failed ? 'No fares loaded' : deals.length ? `${deals.length} place${deals.length > 1 ? 's' : ''}` : 'Nothing fits yet';
  if (!deals.length && !failed && !loading) $('list').replaceChildren(el('p', 'dim', 'Try a higher budget, another month or fewer filters.'));
  else $('list').replaceChildren(...deals.slice(0, limitN).map(f => {
    const p = place(f), li = el('li', hotSet.has(f.to) ? 'top' : ''), b = el('button');
    b.append(el('span', 'c', `${p.city}, ${country(p)}`), el('span', 'p', money(f.price)), el('span', 'm', [f.back ? `${nice(f.out)} to ${nice(f.back)}` : nice(f.out), stopsText(Math.max(f.stops, f.stopsBack)), s.sort === 'km' ? `${km(p).toLocaleString('en-GB')} km` : hours(f.mins)].filter(Boolean).join(' · ')));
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
    ['Quick break', f => km(place(f)) < 1600 && !f.stops && (!f.back || nights(f) <= 4)],
    ['Leaving within a month', f => f.out <= soon],
    ['Likely warm', sunny],
    ['Far for the money', f => km(place(f)) > 4000, f => f.price / km(place(f))],
    ['Close by', f => km(place(f)) < 900],
  ];
  for (const [name, ok, rank = f => f.price] of kinds) {
    const f = pool.filter(f => ok(f) && !used.has(place(f).city)).sort((a, b) => rank(a) - rank(b))[0]; if (!f) continue;
    const p = place(f), b = el('button'); used.add(p.city);
    b.append(el('span', 'w', name), el('span', 'c', p.city), el('span', 'p', money(f.price)), el('span', 'm', f.back ? `${nice(f.out)}, ${nights(f)} night${nights(f) === 1 ? '' : 's'}` : nice(f.out))); b.onclick = () => open(f); b.fare = f; cards.push(b);
  }
  $('sug').hidden = !cards.length; $('sh').textContent = `Ideas from ${AIR.get(s.from).city}`; $('ideas').replaceChildren(...cards); $('ideas').scrollLeft = 0; card = 0; cards[0]?.classList.add('on');
};
// Swiping the ideas flies the globe to each one
let card = 0, settle = 0;
const look = (f, go) => { if (sel) return; peek = f; planeAt = performance.now(); dirty = true; if (go) flyRoute(f); };
$('ideas').addEventListener('scroll', () => { clearTimeout(settle); settle = setTimeout(() => {
  const all = [...$('ideas').children], i = Math.min(all.length - 1, Math.round($('ideas').scrollLeft / 244)); if (i < 0 || i === card) return;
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
  const head = el('div', 'grip'); let gy = null, dy = 0; const sh = $('sheet');
  head.onpointerdown = e => { if (e.target === x) return; gy = e.clientY; dy = 0; head.setPointerCapture(e.pointerId); sh.classList.add('drag'); }; head.onpointermove = e => { if (gy === null) return; dy = Math.max(0, e.clientY - gy); sh.style.transform = `translateY(${dy}px)`; };
  head.onpointerup = head.onpointercancel = () => { if (gy === null) return; gy = null; sh.classList.remove('drag'); if (dy > 80) closeSheet(); else sh.style.transform = ''; };
  head.append(el('h2', '', p.city), el('p', 'dim', `${country(p)} · ${km(p).toLocaleString('en-GB')} km away`), x);
  const leg = el('div', 'leg'), side = (c, t) => { const d = el('div', '', c); d.append(el('span', '', t)); return d; };
  leg.append(side(f.fromA || s.from, o.city), el('i'), side(f.toA || f.to, p.city));
  const price = el('div'); price.append(el('div', 'big', money(f.price)), el('p', 'dim', `${f.back ? 'Return' : 'One way'}, one adult${isSample ? '. Sample price, not a real offer' : ', seen in the last two days'}`));
  const when = el('p'); when.textContent = [f.back ? `${nice(f.out)} to ${nice(f.back)}, ${nights(f)} night${nights(f) === 1 ? '' : 's'}` : nice(f.out), f.back && f.stops !== f.stopsBack ? `${stopsText(f.stops)} there, ${stopsText(f.stopsBack).toLowerCase()} back` : stopsText(f.stops), hours(f.mins) && `${hours(f.mins)} there`, f.air && (AIRLINES[f.air] || `Airline ${f.air}`)].filter(Boolean).join(' · ');
  const chk = el('div'); chk.id = 'chk'; chk.hidden = true; chk.setAttribute('role', 'status');
  const row = el('div', 'row');
  if (canCheck) { const b = el('button', 'main', 'Check price now'); b.onclick = () => check(f, b, chk); row.append(b); }
  if (f.link && !isSample) row.append(link(canCheck ? 'ghost' : 'main', 'Book on Aviasales', 'https://www.aviasales.com/search/' + f.link));
  row.append(link(canCheck || (f.link && !isSample) ? 'ghost' : 'main', isSample ? 'See real prices on Google Flights' : 'Open in Google Flights', gUrl(f)));
  if (hint) price.append(el('p', 'hint', hint));
  if (!isSample) {
    const k = el('button', 'ghost'), label = () => { const on = saved.some(w => same(w, f)); k.textContent = on ? 'Saved' : 'Save trip'; k.setAttribute('aria-pressed', on); }, sb = el('button', 'ghost', 'Share');
    k.onclick = () => { if (saved.some(w => same(w, f))) saved = saved.filter(w => !same(w, f)); else saved = [{ from: s.from, to: f.to, out: f.out, back: f.back, cur: s.cur, price: f.price, now: f.price }, ...saved].slice(0, 12); keep(); label(); };
    label(); sb.onclick = () => share(sb, f); row.append(k, sb);
  }
  const parts = [head, leg, el('hr', 'tear'), price, when, row, chk], old = $('alt')?.lastChild?.scrollLeft || 0;
  const others = fares.filter(g => g.to === f.to && fits(g)).sort((a, b) => a.price - b.price).slice(0, 14).sort((a, b) => a.out.localeCompare(b.out));
  let strip;
  if (others.length > 1) {
    const alt = el('div'), hi = Math.max(...others.map(g => g.price)); strip = el('div'); alt.id = 'alt'; alt.append(el('h3', '', 'Other dates'), strip);
    for (const g of others) { const b = el('button'), i = el('i'); i.style.height = `${Math.max(16, g.price / hi * 100)}%`; b.setAttribute('aria-pressed', g === f); b.setAttribute('aria-label', `${nice(g.out)}${g.back ? ` to ${nice(g.back)}` : ''}, ${money(g.price)}`); b.append(el('span', '', money(g.price)), i, el('span', '', day(g.out).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))); b.onclick = () => open(g, true); strip.append(b); }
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
  box.append(el('b', '', `${money(r.price)} on Google Flights, checked at ${new Date(r.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`), el('p', '', Math.abs(d) < 1 ? 'Same as the fare we found.' : `${money(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than the fare we found.`), el('p', 'fine', [r.airline, stopsText(r.stops), hours(r.mins)].filter(Boolean).join(' · ')));
  if (r.range && r.range[1] > r.range[0]) {
    const [a, c] = r.range, lo = Math.min(a, r.price) * 0.85, hi = Math.max(c, r.price) * 1.1, x = v => `${(v - lo) / (hi - lo) * 100}%`;
    const sc = el('div', 'sc'), i = el('i'), m = el('b'); i.style.left = x(a); i.style.width = `${(c - a) / (hi - lo) * 100}%`; m.style.left = x(r.price); sc.append(i, m);
    box.append(sc, el('p', 'fine', `Usually ${money(a)} to ${money(c)}${r.level ? `. Right now it's ${r.level}.` : '.'}`));
  }
  if (/^https:\/\/www\.google\./.test(r.url)) box.append(link('', 'See this on Google Flights', r.url));
};

// Themes. The page colours are in index.html, the globe colours here.
const LOOKS = {
  ocean: { name: 'Ocean', bg: '#06262d', star: '#f7f1e388', halo: '#7fd0d0', sea: ['#2f929b', '#0c4550'], grid: '#ffffff12', land: '#f0e5c9', night: '#04293a4a', lamp: '#ffe3b0', hot: '#ff6a3d', on: '#2b0d02', chip: '#f7f1e3', text: '#06262d', dot: '#0a3a44' },
  day: { name: 'Daylight', bg: '#ffffff', star: '', halo: '#8ccbe2', sea: ['#b9e2f0', '#63b0cc'], grid: '#ffffff40', land: '#fffaf0', night: '#0b3a5533', lamp: '#fff3c4', hot: '#d63a10', on: '#ffffff', chip: '#0d2730', text: '#ffffff', dot: '#0d2730' },
  rose: { name: 'Rosewood', bg: '#3a0d1e', star: '#ffeee877', halo: '#ff9d84', sea: ['#a5445c', '#5c1a31'], grid: '#ffffff12', land: '#fbd9cd', night: '#2a071a4a', lamp: '#ffe0b8', hot: '#ff9d84', on: '#3a0d1e', chip: '#ffeee8', text: '#3a0d1e', dot: '#54182d' },
  mono: { name: 'Black', bg: '#000000', star: '#ffffff77', halo: '#9a9a9a', sea: ['#2c2c2c', '#121212'], grid: '#ffffff10', land: '#8d8d8d', night: '#0000004a', lamp: '#ffffff', hot: '#ffffff', on: '#000000', chip: '#2a2a2a', text: '#ffffff', dot: '#000000' },
};
let T;
const dress = k => {
  if (!Object.hasOwn(LOOKS, k)) k = 'ocean'; s.theme = k; T = LOOKS[k]; const root = document.documentElement;
  if (k === 'ocean') delete root.dataset.look; else root.dataset.look = k;
  document.querySelector('meta[name=theme-color]').content = T.bg; for (const b of $('looks').children) b.setAttribute('aria-pressed', b.dataset.k === k);
};
$('looks').append(...Object.entries(LOOKS).map(([k, c]) => {
  const b = el('button'); b.dataset.k = k; // fixed colours from the list above, nothing from outside
  b.innerHTML = `<svg viewBox="0 0 160 96" aria-hidden="true"><rect width="160" height="96" fill="${c.bg}"/><circle cx="80" cy="66" r="46" fill="${c.sea[1]}"/><path d="M52 40q16-14 30-8 4 12-8 18-6 12-16 8-10-6-6-18zM92 58q18-8 28 2 2 16-12 28-14-2-16-14z" fill="${c.land}"/><path d="M60 62Q84 26 108 66" fill="none" stroke="${c.hot}" stroke-width="3.5"/><circle cx="60" cy="62" r="4.5" fill="${c.chip}"/><circle cx="108" cy="66" r="5.5" fill="${c.hot}"/></svg>`;
  b.append(c.name); b.onclick = () => { dress(k); remember(); dirty = true; }; return b;
}));
dress(s.theme);
$('skin').onclick = () => $('look').showModal(); $('lc').onclick = () => $('look').close(); $('look').onclick = e => { if (e.target === $('look')) $('look').close(); };

// Globe
const cv = $('globe'), g = cv.getContext('2d'), proj = d3.geoOrthographic().clipAngle(90).precision(0.4), path = d3.geoPath(proj, g), grat = d3.geoGraticule10();
let W = 0, H = 0, zoom = 1, rot = [-AIR.get(s.from).at[0] + 40, -20], dirty = true, marks = [], hotSet = new Set(), hits = [], fly = null, spin = 0, planeAt = 0, R = 1, padT = 0, padB = 0, born = new Map();
const flyRoute = f => { const a = AIR.get(s.from).at, b = place(f).at, d = d3.geoDistance(a, b); flyTo(d3.geoInterpolate(a, b)(0.55), Math.max(1, Math.min(4.5, 1.15 / Math.max(0.1, d)))); };
const size = () => { const b = cv.getBoundingClientRect(), r = Math.min(2, devicePixelRatio || 1); W = b.width; H = b.height; cv.width = W * r; cv.height = H * r; g.setTransform(r, 0, 0, r, 0, 0); dirty = true; };
const ro = new ResizeObserver(size); ro.observe(cv); ro.observe($('hd'));
const space = () => (phone() && sel ? [58, innerHeight * 0.42] : [$('hd').offsetHeight - 40, H - (phone() ? 36 : 0)]);
const flyTo = (at, z = 1) => {
  const to = [-at[0], -Math.max(-60, Math.min(60, at[1]))]; spin = 0;
  if (still.matches) { rot = to; zoom = z; dirty = true; return; }
  const i = d3.geoInterpolate([-rot[0], -rot[1]], [-to[0], -to[1]]); fly = { t: performance.now(), i, a: zoom, z };
};
const sun = () => { const d = new Date(), n = (d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5; return [-(d.getUTCHours() + d.getUTCMinutes() / 60 - 12) * 15, -23.44 * Math.cos(2 * Math.PI * (n + 10) / 365.25)]; };
const vec = ([lon, lat]) => { const a = lon * Math.PI / 180, b = lat * Math.PI / 180; return [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)]; };
const lamps = [...AIR.values()].filter(p => p.size < 2).map(p => ({ v: vec(p.at), big: p.size === 1 }));
const stars = Array.from({ length: 110 }, () => [Math.random(), Math.random(), Math.random() * 1.1 + 0.4]);
let dark, sunV, darkAt = 0;
const shade = () => { const q = sun(); sunV = vec(q); dark = [90, 85, 80].map(r => d3.geoCircle().center([q[0] + 180, -q[1]]).radius(r)()); darkAt = Date.now(); };
const draw = t => {
  const [nt, nb] = space(); if (!padB || still.matches) { padT = nt; padB = nb; } padT += (nt - padT) * 0.14; padB += (nb - padB) * 0.14; if (Math.abs(nt - padT) + Math.abs(nb - padB) > 0.5) dirty = true;
  R = Math.max(40, Math.min(W, padB - padT)) * 0.47 * zoom; const cx = W / 2, cy = (padT + padB) / 2, mid = [-rot[0], -rot[1]], cur = sel || peek;
  proj.translate([cx, cy]).scale(R).rotate([rot[0], rot[1]]); g.clearRect(0, 0, W, H);
  if (T.star) g.fillStyle = T.star; if (T.star) for (const [x, y, r] of stars) g.fillRect((((x * W + rot[0] * 0.7) % W) + W) % W, y * H, r, r);
  const halo = g.createRadialGradient(cx, cy, R * 0.97, cx, cy, R * 1.14); halo.addColorStop(0, T.halo + '99'); halo.addColorStop(0.35, T.halo + '33'); halo.addColorStop(1, T.halo + '00'); g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 1.14, 0, 7); g.fill();
  const sea = g.createRadialGradient(cx - R * 0.35, cy - R * 0.45, R * 0.1, cx, cy, R); sea.addColorStop(0, T.sea[0]); sea.addColorStop(1, T.sea[1]); g.fillStyle = sea; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
  g.strokeStyle = T.grid; g.lineWidth = 1; g.beginPath(); path(grat); g.stroke();
  g.fillStyle = T.land; g.beginPath(); path(land); g.fill();
  if (Date.now() - darkAt > 6e4) shade();
  g.fillStyle = T.night; for (const c of dark) { g.beginPath(); path(c); g.fill(); }
  // Night side: every small light is an airport
  const la = mid[0] * Math.PI / 180, ph = mid[1] * Math.PI / 180, C = vec(mid), sx = -Math.sin(la), sy = Math.cos(la), n0 = -Math.sin(ph) * Math.cos(la), n1 = -Math.sin(ph) * Math.sin(la), n2 = Math.cos(ph), glow = new Path2D(), dots = new Path2D(), tiny = new Path2D();
  for (const { v, big } of lamps) { if (v[0] * C[0] + v[1] * C[1] + v[2] * C[2] < 0.08 || v[0] * sunV[0] + v[1] * sunV[1] + v[2] * sunV[2] > -0.08) continue; const x = cx + R * (v[0] * sx + v[1] * sy), y = cy - R * (v[0] * n0 + v[1] * n1 + v[2] * n2); if (big) { dots.rect(x - 1.1, y - 1.1, 2.2, 2.2); glow.moveTo(x + 4, y); glow.arc(x, y, 4, 0, 7); } else tiny.rect(x - 0.5, y - 0.5, 1, 1); }
  g.fillStyle = T.lamp + '26'; g.fill(glow); g.fillStyle = T.lamp; g.fill(dots); g.fillStyle = T.lamp + '88'; g.fill(tiny);
  const seen = p => d3.geoDistance(p, mid) < 1.48, from = AIR.get(s.from).at;
  const arc = (to, n = 56) => { const i = d3.geoInterpolate(from, to), lift = Math.min(0.32, d3.geoDistance(from, to) * 0.2), out = []; for (let k = 0; k <= n; k++) { const u = k / n, q = i(u), a = proj(q), m = 1 + Math.sin(Math.PI * u) * lift, x = cx + (a[0] - cx) * m, y = cy + (a[1] - cy) * m; out.push([x, y, d3.geoDistance(q, mid) < Math.PI / 2 || Math.hypot(x - cx, y - cy) > R]); } return out; };
  const line = (pts, upTo = 1) => { g.beginPath(); let pen = false; pts.slice(0, Math.ceil(pts.length * upTo)).forEach(([x, y, v]) => { if (v) pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = v; }); g.stroke(); };
  if (!cur) { g.lineWidth = 1.5; g.strokeStyle = T.hot + 'cc'; for (const f of marks.slice(0, 3)) line(arc(place(f).at)); }
  hits = [];
  for (const f of marks) { const p = place(f).at; if (!seen(p)) continue; const [x, y] = proj(p); hits.push({ f, x, y }); g.beginPath(); const lit = cur ? f.to === cur.to : hotSet.has(f.to); g.arc(x, y, lit ? 5 : 3, 0, 7); g.fillStyle = lit ? T.hot : T.dot; g.fill(); g.lineWidth = 1.5; g.strokeStyle = T.chip; g.stroke(); }
  if (seen(from)) { const [x, y] = proj(from); g.beginPath(); g.arc(x, y, 7, 0, 7); g.fillStyle = T.chip; g.fill(); g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fillStyle = T.text; g.fill(); }
  if (cur) {
    const pts = arc(place(cur).at, 90), grow = still.matches ? 1 : Math.max(0, Math.min(1, (t - planeAt) / 1100)); g.lineWidth = 3; g.strokeStyle = T.hot; line(pts, grow);
    const u = still.matches ? 0.5 : grow < 1 ? grow : ((t - planeAt - 1100) / 5000) % 1, k = Math.min(pts.length - 2, Math.floor(u * (pts.length - 1))), a = pts[k], b = pts[k + 1];
    if (a[2]) { g.save(); g.translate(a[0], a[1]); g.rotate(Math.atan2(b[1] - a[1], b[0] - a[0])); g.fillStyle = '#fff'; g.strokeStyle = T.dot; g.lineWidth = 1; g.beginPath(); [[13, 0], [8, -2], [3, -2], [-3, -11], [-6, -11], [-3, -2], [-8, -2], [-11, -6], [-13, -6], [-11, 0], [-13, 6], [-11, 6], [-8, 2], [-3, 2], [-6, 11], [-3, 11], [3, 2], [8, 2]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke(); g.restore(); }
  }
  // Price labels, cheapest first, only where there's room
  const boxes = [], show = sel ? hits.filter(h => h.f.to === sel.to).map(h => ({ ...h, f: sel })) : peek ? [...hits].sort((a, b) => (b.f.to === peek.to) - (a.f.to === peek.to)).map(h => (h.f.to === peek.to ? { ...h, f: peek } : h)) : hits, now = new Set();
  g.textBaseline = 'middle';
  for (const h of show) {
    if (boxes.length >= (W < 600 ? 9 : 20)) break;
    const hot = cur ? h.f.to === cur.to : hotSet.has(h.f.to), name = place(h.f).city, price = money(h.f.price);
    g.font = '500 13px "Instrument Sans",sans-serif'; const a = g.measureText(name).width; g.font = '700 13px "Instrument Sans",sans-serif'; const w = a + g.measureText(price).width + 25;
    const x = Math.max(4, Math.min(W - w - 4, h.x - w / 2)), y = h.y - 36 < padT + 2 ? h.y + 10 : h.y - 36;
    if (y < padT || y + 26 > H - (phone() ? 38 : 4)) continue;
    if (boxes.some(b => x < b.x + b.w + 4 && x + w + 4 > b.x && y < b.y + 30 && y + 30 > b.y)) continue;
    if (x + w > W - 72 && y + 26 > H - (phone() ? 100 : 190)) continue;
    boxes.push({ x, y, w }); now.add(h.f.to); if (!born.has(h.f.to)) born.set(h.f.to, t); const age = still.matches ? 1 : Math.max(0, Math.min(1, (t - born.get(h.f.to)) / 240)); if (age < 1) dirty = true; g.globalAlpha = age; h.box = { x, y, w }; const hit = hits.find(q => q.f.to === h.f.to); if (hit) hit.box = h.box;
    g.fillStyle = hot ? T.hot : T.chip; g.beginPath(); g.roundRect(x, y, w, 26, 13); g.fill(); g.fillStyle = hot ? T.on : T.text;
    g.font = '500 13px "Instrument Sans",sans-serif'; g.fillText(name, x + 10, y + 13.5); g.font = '700 13px "Instrument Sans",sans-serif'; g.fillText(price, x + a + 15, y + 13.5); g.globalAlpha = 1;
  }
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
$('lucky').onclick = () => { const pool = deals.filter(f => f !== sel); if (pool.length) open(pool[Math.floor(Math.random() * pool.length)]); };

// Controls
for (const k of ['trip', 'len', 'sort', 'cur']) { $(k).value = s[k]; if ($(k).selectedIndex < 0) { $(k).selectedIndex = 0; s[k] = $(k).value; } }
$('direct').checked = !!s.direct;
const change = () => { remember(); limitN = 12; closeSheet(); bins(); render(); suggest(); months(); };
for (const k of ['trip', 'cur']) $(k).onchange = e => { s[k] = e.target.value; limitN = 12; anyPrice(); load(); };
$('len').onchange = e => { const was = weekend(); s.len = e.target.value; if (was || weekend()) { limitN = 12; anyPrice(); load(); } else change(); }; $('direct').onchange = e => { s.direct = e.target.checked; change(); };
$('sort').onchange = e => { s.sort = e.target.value; remember(); limitN = 12; render(); };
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
document.fonts?.ready.then(() => { dirty = true; });
})();
