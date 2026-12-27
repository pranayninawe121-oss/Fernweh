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
const MARKET = env.MARKET || 'de';
const CHECKS_PER_DAY = Number(env.CHECKS_PER_DAY || 8); // free SerpApi plan: 250 a month

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/airports.json': ['airports.json', 'application/json; charset=utf-8'],
  '/land.json': ['land.json', 'application/json'],
  '/vendor/d3-array.min.js': ['vendor/d3-array.min.js', 'text/javascript'],
  '/vendor/d3-geo.min.js': ['vendor/d3-geo.min.js', 'text/javascript'],
  '/vendor/topojson-client.min.js': ['vendor/topojson-client.min.js', 'text/javascript'],
};
const CURRENCIES = ['EUR', 'INR', 'USD', 'GBP'];
const isPlace = v => /^[A-Z]{3}$/.test(v || '');
const isDay = v => /^20\d\d-\d\d-\d\d$/.test(v || '');
const isMonth = v => /^20\d\d-\d\d$/.test(v || '');

// Small cache, so repeated views don't use up the limits. Holds promises, so equal requests share one fetch.
const cache = new Map();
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

async function deals({ from, month, trip, cur }) {
  const ask = async extra => {
    const u = new URL('/aviasales/v3/prices_for_dates', FARES_URL);
    u.search = new URLSearchParams({
      origin: from, currency: cur.toLowerCase(), market: MARKET, sorting: 'price', limit: 1000, page: 1,
      one_way: trip === 'one', ...(month && { departure_at: month }), ...extra,
    });
    const j = await getJson(u, { 'X-Access-Token': FARES_KEY });
    if (!j.success) throw new Error(`fares: ${j.error}`);
    return j.data || [];
  };
  // Cheapest per place, cheapest nonstop per place, and the cheapest tickets overall (for other dates and trip lengths).
  const parts = await Promise.allSettled([ask({ unique: true }), ask({ unique: true, direct: true }), ask({ unique: false })]);
  if (parts.every(p => p.status === 'rejected')) throw parts[0].reason;
  const seen = new Set(), out = [];
  for (const x of parts.flatMap(p => p.value || [])) {
    if (!x.price || !x.departure_at || (trip === 'return') !== !!x.return_at) continue;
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
  return { fares: out, at: Date.now() };
}

let day = '', checks = 0;
async function check({ from, to, out, back, cur }) {
  const today = new Date().toISOString().slice(0, 10);
  if (day !== today) { day = today; checks = 0; }
  if (checks >= CHECKS_PER_DAY) throw Object.assign(new Error('daily check limit'), { code: 429 });
  checks++;
  const u = new URL('/search.json', CHECK_URL);
  u.search = new URLSearchParams({
    engine: 'google_flights', departure_id: from, arrival_id: to, outbound_date: out, ...(back && { return_date: back }),
    type: back ? 1 : 2, currency: cur, hl: 'en', gl: MARKET, sort_by: 2, api_key: CHECK_KEY,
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

createServer(async (req, res) => {
  const send = (code, body, type = 'application/json', keep = 'no-store') => {
    let data = type === 'application/json' && !Buffer.isBuffer(body) ? JSON.stringify(body) : body;
    const zip = data.length > 2000 && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    if (zip) data = gzipSync(data);
    res.writeHead(code, { ...(zip && { 'content-encoding': 'gzip' }), vary: 'accept-encoding', 'content-type': type, 'cache-control': keep, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
    res.end(data);
  };
  try {
    const u = new URL(req.url, 'http://x'), q = Object.fromEntries(u.searchParams);
    if (req.method !== 'GET') return send(405, { error: 'not allowed' });
    if (u.pathname === '/healthz') return send(200, { ok: true });
    if (Object.hasOwn(FILES, u.pathname)) {
      const [name, type] = FILES[u.pathname];
      return send(200, await readFile(new URL(`./public/${name}`, import.meta.url)), type, name === 'index.html' || name === 'app.js' ? 'no-cache' : 'public, max-age=86400');
    }
    const cur = CURRENCIES.includes(q.cur) ? q.cur : 'EUR';
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (u.pathname === '/api/deals') {
      if (!FARES_KEY) return send(200, { sample: true });
      if (!isPlace(q.from) || (q.month && !isMonth(q.month))) return send(400, { error: 'bad request' });
      if (tooMany(ip)) return send(429, { error: 'too many requests' });
      const a = { from: q.from, month: q.month || '', trip: q.trip === 'one' ? 'one' : 'return', cur };
      return send(200, { ...(await cached(`d${Object.values(a)}`, 30, () => deals(a))), canCheck: !!CHECK_KEY });
    }
    if (u.pathname === '/api/check') {
      if (!CHECK_KEY) return send(503, { error: 'no key' });
      if (!isPlace(q.from) || !isPlace(q.to) || !isDay(q.out) || (q.back && !isDay(q.back))) return send(400, { error: 'bad request' });
      if (tooMany(ip)) return send(429, { error: 'too many requests' });
      const a = { from: q.from, to: q.to, out: q.out, back: q.back || '', cur };
      return send(200, await cached(`c${Object.values(a)}`, 60, () => check(a)));
    }
    send(404, { error: 'not found' });
  } catch (e) {
    console.error(e.message);
    if (!res.headersSent) send(e.code === 429 ? 429 : 502, { error: 'no answer' });
  }
}).listen(PORT, () => console.log(`Listening on ${PORT}. Fares ${FARES_KEY ? 'live' : 'sample'}, price check ${CHECK_KEY ? 'on' : 'off'}`));
