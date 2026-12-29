// Serves the page and fetches fares. Keeps the API keys private. No dependencies.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const env = process.env;
const PORT = env.PORT || 3000;
const FARES_KEY = env.TRAVELPAYOUTS_TOKEN;
const CHECK_KEY = env.SERPAPI_KEY;
const FARES_URL = env.FARES_URL || 'https://api.travelpayouts.com';
const CHECK_URL = env.CHECK_URL || 'https://serpapi.com';
const MARKET = (env.MARKET || 'de').toLowerCase(); // used when the departure country has too few fares
const CHECKS_PER_DAY = Number(env.CHECKS_PER_DAY || 8); // free SerpApi plan: 250 a month

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/sw.js': ['sw.js', 'text/javascript; charset=utf-8'],
  '/globe.js': ['globe.js', 'text/javascript; charset=utf-8'],
  '/earth.jpg': ['earth.jpg', 'image/jpeg'],
  '/relief.jpg': ['relief.jpg', 'image/jpeg'],
  '/fonts/figtree-latin.woff2': ['fonts/figtree-latin.woff2', 'font/woff2'],
  '/fonts/figtree-latin-ext.woff2': ['fonts/figtree-latin-ext.woff2', 'font/woff2'],
  '/share.png': ['share.png', 'image/png'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
  '/icon-192.png': ['icon-192.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
  '/apple-touch-icon.png': ['apple-touch-icon.png', 'image/png'],
  '/airports.json': ['airports.json', 'application/json; charset=utf-8'],
  '/countries.json': ['countries.json', 'application/json'],
  '/land.json': ['land.json', 'application/json'],
  '/vendor/d3-array.min.js': ['vendor/d3-array.min.js', 'text/javascript'],
  '/vendor/d3-geo.min.js': ['vendor/d3-geo.min.js', 'text/javascript'],
  '/vendor/topojson-client.min.js': ['vendor/topojson-client.min.js', 'text/javascript'],
};
const SITE = (env.SITE_URL || env.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const AIRPORTS = new Map(JSON.parse(await readFile(new URL('./public/airports.json', import.meta.url), 'utf8')).map(a => [a[0], { city: a[1], cc: a[2].toLowerCase() }]));
const marketOf = from => AIRPORTS.get(from)?.cc || MARKET;
const CURRENCIES = ['EUR', 'INR', 'USD', 'GBP'];
const isPlace = v => /^[A-Z]{3}$/.test(v || '');
const isDay = v => /^20\d\d-\d\d-\d\d$/.test(v || '');
const isMonth = v => /^20\d\d-\d\d$/.test(v || '');

// Small cache, so repeated views don't use up the limits. Holds promises, so equal requests share one fetch.
const cache = new Map();
const fresh = key => cache.get(key)?.until > Date.now();
function cached(key, minutes, load) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = load();
  cache.set(key, { value, until: Date.now() + minutes * 60e3 });
  value.catch(() => cache.delete(key));
  if (cache.size > 400) cache.delete(cache.keys().next().value);
  return value;
}

async function getJson(url, headers) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(45000) });
  if (!r.ok) throw new Error(`${url.hostname} answered ${r.status}`);
  return r.json();
}

// Visitors can only trigger a limited number of new fare lookups each hour.
const visits = new Map();
let hour = 0;
function tooMany(ip) {
  const now = Math.floor(Date.now() / 3600e3);
  if (now !== hour) { hour = now; visits.clear(); }
  visits.set(ip, (visits.get(ip) || 0) + 1);
  return visits.get(ip) > 120;
}

async function askFares(query) {
  const u = new URL('/aviasales/v3/prices_for_dates', FARES_URL);
  u.search = new URLSearchParams({ sorting: 'price', limit: 1000, page: 1, ...query });
  const j = await getJson(u, { 'X-Access-Token': FARES_KEY });
  if (!j.success) throw new Error(`fares: ${j.error}`);
  return j.data || [];
}

const tidy = (rows, isReturn) => {
  const seen = new Set(), out = [];
  for (const x of rows) {
    if (!x.price || !x.departure_at || isReturn !== !!x.return_at) continue;
    const id = [x.destination, x.price, x.departure_at, x.return_at].join();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      to: x.destination, toA: x.destination_airport, fromA: x.origin_airport, price: x.price,
      out: x.departure_at.slice(0, 10), back: x.return_at?.slice(0, 10) || '',
      stops: x.transfers || 0, stopsBack: x.return_transfers || 0, mins: x.duration_to || (x.return_at ? 0 : x.duration) || 0, air: x.airline || '',
      link: typeof x.link === 'string' ? x.link.replace(/^\/?(search\/)?/, '') : '',
    });
  }
  return out;
};

// Friday to Sunday and Friday to Monday: every weekend of the month, or the next eight.
function weekends(month) {
  const list = [], d = new Date(), plus = n => new Date(d.getTime() + n * 864e5).toISOString().slice(0, 10);
  d.setUTCHours(12, 0, 0, 0);
  do d.setUTCDate(d.getUTCDate() + 1); while (d.getUTCDay() !== 5);
  for (let i = 0; i < 60 && list.length < 16; i++, d.setUTCDate(d.getUTCDate() + 7)) {
    if (month && plus(0).slice(0, 7) !== month) continue;
    for (const n of [2, 3]) list.push({ departure_at: plus(0), return_at: plus(n) });
  }
  return list;
}

async function deals({ from, month, trip, cur, weekend }) {
  const isReturn = trip === 'return';
  const load = async market => {
    const base = { origin: from, currency: cur.toLowerCase(), market, one_way: !isReturn, unique: true };
    const when = month && { departure_at: month };
    // Cheapest per place, cheapest nonstop per place, and the cheapest tickets overall (for other dates and trip lengths).
    const parts = await Promise.allSettled([
      askFares({ ...base, ...when }), askFares({ ...base, ...when, direct: true }), askFares({ ...base, ...when, unique: false }),
      ...(weekend ? weekends(month).map(w => askFares({ ...base, ...w })) : []),
    ]);
    if (parts.every(p => p.status === 'rejected')) throw parts[0].reason;
    return parts.flatMap(p => p.value || []);
  };
  // Fares come from people searching in the departure country. If those are few, add the default market.
  const home = marketOf(from);
  let rows = [], problem;
  try { rows = await load(home); } catch (e) { problem = e; }
  if (home !== MARKET && new Set(rows.map(x => x.destination)).size < 25) {
    try { rows = rows.concat(await load(MARKET)); problem = null; } catch (e) { if (!rows.length) problem = e; }
  }
  if (problem) throw problem;
  return { fares: tidy(rows, isReturn), at: Date.now() };
}

// One exact trip, for shared links and saved trips.
async function trip({ from, to, out, back, cur }) {
  const ask = market => askFares({ origin: from, destination: to, departure_at: out, ...(back && { return_at: back }), currency: cur.toLowerCase(), market, one_way: !back, unique: false, limit: 30 });
  const pick = rows => tidy(rows, !!back).filter(f => f.out === out && f.back === back).sort((a, b) => a.price - b.price)[0];
  const home = marketOf(from);
  let fare, problem;
  try { fare = pick(await ask(home)); } catch (e) { problem = e; }
  if (!fare && home !== MARKET) try { fare = pick(await ask(MARKET)); problem = null; } catch (e) { problem = e; }
  if (!fare && problem) throw problem;
  return { fare: fare || null, at: Date.now() };
}

// How many checks are left comes from SerpApi's own count, so a restart can't reset it. Asking is free.
// The plan is spread over its month: each day adds CHECKS_PER_DAY, and unused checks carry over.
async function checksLeft() {
  const u = new URL('/account.json', CHECK_URL);
  u.search = new URLSearchParams({ api_key: CHECK_KEY });
  const a = await getJson(u), now = new Date(), used = Number(a.this_month_usage), left = Number(a.total_searches_left);
  if (!Number.isFinite(used) || !Number.isFinite(left)) throw new Error('no usage count from the price check service');
  let start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const renews = new Date(a.plan_renewal_date || NaN);
  if (renews > now) { start = new Date(renews); start.setUTCMonth(start.getUTCMonth() - 1); }
  const days = Math.max(1, Math.floor((now - start) / 864e5) + 1);
  return Math.min(left, days * CHECKS_PER_DAY - used);
}

let line = Promise.resolve(); // one check at a time, so two visitors can't both take the last one
const check = a => { const mine = line.then(() => checkNow(a)); line = mine.catch(() => {}); return mine; };
async function checkNow({ from, to, out, back, cur }) {
  if (await checksLeft() < 1) throw Object.assign(new Error('no price checks left'), { code: 429 });
  const u = new URL('/search.json', CHECK_URL);
  u.search = new URLSearchParams({
    engine: 'google_flights', departure_id: from, arrival_id: to, outbound_date: out, ...(back && { return_date: back }),
    type: back ? 1 : 2, currency: cur, hl: 'en', gl: marketOf(from), sort_by: 2, api_key: CHECK_KEY,
  });
  const j = await getJson(u);
  const all = [...(j.best_flights || []), ...(j.other_flights || [])].filter(f => f.price > 0).sort((a, b) => a.price - b.price);
  if (!all.length && j.error && !/results/i.test(j.error)) throw new Error('price check failed');
  const f = all[0], p = j.price_insights || {};
  return {
    at: Date.now(), price: f?.price || 0, url: j.search_metadata?.google_flights_url || '',
    level: p.price_level || '', range: Array.isArray(p.typical_price_range) ? p.typical_price_range : null,
    airline: f ? [...new Set(f.flights.map(s => s.airline))].join(', ') : '', stops: f ? f.flights.length - 1 : 0, mins: f?.total_duration || 0,
    leaves: f?.flights[0].departure_airport?.time || '', lands: f?.flights.at(-1).arrival_airport?.time || '',
  };
}

// Shared links get their own title in chat previews. Only known cities and checked values go in.
const safe = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const date = v => new Date(`${v}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
function page(html, q) {
  const from = AIRPORTS.get(q.from)?.city, to = AIRPORTS.get(q.to)?.city;
  let title = 'Fernweh', text = 'Spin the globe and see the cheapest places to fly from your city.';
  if (from && to && isDay(q.out)) {
    const price = /^\d{1,7}$/.test(q.p || '') && CURRENCIES.includes(q.cur || 'EUR') ? `, ${new Intl.NumberFormat('en-GB', { style: 'currency', currency: q.cur || 'EUR', maximumFractionDigits: 0 }).format(q.p)}` : '';
    title = `${from} to ${to}${price}`;
    text = `${isDay(q.back) ? `${date(q.out)} to ${date(q.back)}, return` : `${date(q.out)}, one way`}. Prices change, so check before you book.`;
  } else if (from) title = `Cheap flights from ${from}`;
  const tags = { 'og:type': 'website', 'og:site_name': 'Fernweh', 'og:title': title, 'og:description': text, 'og:image': `${SITE}/share.png`, 'og:image:width': 1200, 'og:image:height': 630 };
  return html.replace('<title>Fernweh</title>', () => `<title>${safe(title)}</title>\n<meta name="description" content="${safe(text)}"><meta name="twitter:card" content="summary_large_image">${Object.entries(tags).map(([k, v]) => `<meta property="${k}" content="${safe(v)}">`).join('')}`);
}

createServer(async (req, res) => {
  const send = (code, body, type = 'application/json', keep = 'no-store') => {
    let data = type === 'application/json' && !Buffer.isBuffer(body) ? JSON.stringify(body) : body;
    const zip = data.length > 2000 && !/^(image|font)/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    if (zip) data = gzipSync(data);
    res.writeHead(code, { ...(zip && { 'content-encoding': 'gzip' }), vary: 'accept-encoding', 'content-type': type, 'cache-control': keep, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-app': 'fernweh' });
    res.end(data);
  };
  try {
    const u = new URL(req.url, 'http://x'), q = Object.fromEntries(u.searchParams);
    if (req.method !== 'GET') return send(405, { error: 'not allowed' });
    if (u.pathname === '/healthz') return send(200, { ok: true });
    if (Object.hasOwn(FILES, u.pathname)) {
      const [name, type] = FILES[u.pathname];
      const file = await readFile(new URL(`./public/${name}`, import.meta.url));
      return send(200, name === 'index.html' ? page(file.toString(), q) : file, type, /^(index\.html|app\.js|globe\.js|sw\.js)$/.test(name) ? 'no-cache' : 'public, max-age=86400');
    }
    const cur = CURRENCIES.includes(q.cur) ? q.cur : 'EUR';
    // Set by Cloudflare, which sits in front of Render. Visitors can put anything at the start of x-forwarded-for, so only its end counts.
    const ip = req.headers['cf-connecting-ip'] || (req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress || '';
    if (u.pathname === '/api/deals') {
      if (!FARES_KEY) return send(200, { sample: true });
      if (!isPlace(q.from) || (q.month && !isMonth(q.month))) return send(400, { error: 'bad request' });
      const a = { from: q.from, month: q.month || '', trip: q.trip === 'one' ? 'one' : 'return', cur, weekend: q.weekend === '1' && q.trip !== 'one' };
      if (!fresh(`d${Object.values(a)}`) && tooMany(ip)) return send(429, { error: 'too many requests' });
      return send(200, { ...(await cached(`d${Object.values(a)}`, 30, () => deals(a))), canCheck: !!CHECK_KEY });
    }
    if (u.pathname === '/api/trip') {
      if (!FARES_KEY) return send(200, { sample: true });
      if (!isPlace(q.from) || !isPlace(q.to) || !isDay(q.out) || (q.back && !isDay(q.back))) return send(400, { error: 'bad request' });
      const a = { from: q.from, to: q.to, out: q.out, back: q.back || '', cur };
      if (!fresh(`t${Object.values(a)}`) && tooMany(ip)) return send(429, { error: 'too many requests' });
      return send(200, await cached(`t${Object.values(a)}`, 30, () => trip(a)));
    }
    if (u.pathname === '/api/check') {
      if (!CHECK_KEY) return send(503, { error: 'no key' });
      if (!isPlace(q.from) || !isPlace(q.to) || !isDay(q.out) || (q.back && !isDay(q.back))) return send(400, { error: 'bad request' });
      const a = { from: q.from, to: q.to, out: q.out, back: q.back || '', cur };
      if (!fresh(`c${Object.values(a)}`) && tooMany(ip)) return send(429, { error: 'too many requests' });
      return send(200, await cached(`c${Object.values(a)}`, 60, () => check(a)));
    }
    send(404, { error: 'not found' });
  } catch (e) {
    console.error(e.message);
    if (!res.headersSent) send(e.code === 429 ? 429 : 502, { error: 'no answer' });
  }
}).listen(PORT, () => console.log(`Listening on ${PORT}. Fares ${FARES_KEY ? 'live' : 'sample'}, price check ${CHECK_KEY ? 'on' : 'off'}`));
