// Flight certificate: the flight record (pure: no DOM, no storage, no network; unit-tested in
// tests/unit/game_certificate.test.mjs).
//
// A record is plain data about ONE session of the flying game. It only ever lives in the visitor's browser:
//   { v: 2,
//     rings: 0..511        bit i is set once ring number i was passed (in either environment; a ring counts once)
//     tGame, tAssist, tFree   seconds flown in game mode / real physics mode with attitude assist on / off
//     tMars, tEarth        the same seconds, split by environment (tMars + tEarth = tGame + tAssist + tFree)
//     tMarsAir             seconds flown in real physics mode on Mars with the real Mars air density (part of tMars and
//                          of tAssist + tFree; only possible with the "what it would take" wingbeat limit)
//     topSpeed (m/s), maxHeight (m above the ground), both while flying
//     day: 'YYYY-MM-DD'    local date on which the last ring was passed ('' until then) }
// "Flown" means airborne: time standing on the ground in real physics mode does not count, and the game does not
// report falling with a setting that cannot fly as airborne (see flightSample in index.js).
// One record covers the whole session: it continues when the visitor changes the environment.
//
// Versions: v 1 (before the two environments) had no tMars / tMarsAir and used tEarth for "Earth gravity in the Mars
// scene". It was never used outside the demo page. Version 1 records and links are ignored, not converted.
//
// The personal link (#cert=…) carries a finished record and the name in the URL fragment. Fragments are not sent to
// the server. Anyone can edit such a link, so a certificate is a souvenir and never proof of anything; decoding only
// makes sure that the data is well-formed and inside sane ranges, and silently ignores everything else.
import { cleanName, NAME_MAX } from './text.js';

export const VERSION = 2;
export const RING_COUNT = 9;
export const ALL_RINGS = (1 << RING_COUNT) - 1;
export const BADGE_MIN_S = 20;                       // seconds airborne in a mode before its badge is shown
export const LIMITS = { time: 86400, speed: 99, height: 30, link: 512 };
const MAX_DT = 1;                                    // a single update never adds more than this (s)

export const BADGES = [
  { id: 'mars', label: 'Mars', time: (r) => r.tMars },
  { id: 'earth', label: 'Earth', time: (r) => r.tEarth },
  { id: 'game', label: 'Game mode', time: (r) => r.tGame },
  { id: 'assist', label: 'Real physics mode · assist on', time: (r) => r.tAssist },
  { id: 'free', label: 'Real physics mode · assist off', time: (r) => r.tFree },
  { id: 'marsAir', label: 'Real Mars air', time: (r) => r.tMarsAir },
];

const KEYS = ['v', 'rings', 'tGame', 'tAssist', 'tFree', 'tMars', 'tEarth', 'tMarsAir', 'topSpeed', 'maxHeight', 'day'];
const TIMES = ['tGame', 'tAssist', 'tFree', 'tMars', 'tEarth', 'tMarsAir'];
const SLACK = 0.35;                                  // s: rounding of the six times in a link (0.1 s each)
const isNum = (x, lo, hi) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
const pad2 = (n) => String(n).padStart(2, '0');

export function createRecord() {
  return { v: VERSION, rings: 0, tGame: 0, tAssist: 0, tFree: 0, tMars: 0, tEarth: 0, tMarsAir: 0, topSpeed: 0, maxHeight: 0, day: '' };
}

export const dayOf = (date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;   // local date
export function validDay(day) {
  if (typeof day !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (y < 2024 || y > 2199 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

// One frame of flying. `flight` = { scene: 'mars' | 'earth', mode: 'game' | 'physics', assist: boolean,
// air: 'real' | 'game' (Mars in real physics mode: the real Mars air density or the flyable game setting),
// airborne: boolean, speed: m/s, height: m above the ground }. Anything malformed is ignored.
export function update(rec, dt, flight) {
  if (!rec || !flight || !(dt > 0) || !Number.isFinite(dt) || flight.airborne !== true) return rec;
  const mode = flight.mode === 'physics' ? 'physics' : flight.mode === 'game' ? 'game' : null;
  const scene = flight.scene === 'earth' ? 'earth' : flight.scene === 'mars' ? 'mars' : null;
  if (!mode || !scene) return rec;
  const d = Math.min(dt, MAX_DT), add = (k) => { rec[k] = Math.min(LIMITS.time, rec[k] + d); };
  add(scene === 'earth' ? 'tEarth' : 'tMars');
  if (mode === 'game') add('tGame');
  else {
    add(flight.assist === false ? 'tFree' : 'tAssist');
    if (scene === 'mars' && flight.air === 'real') add('tMarsAir');
  }
  if (isNum(flight.speed, 0, Infinity)) rec.topSpeed = Math.min(LIMITS.speed, Math.max(rec.topSpeed, flight.speed));
  if (isNum(flight.height, 0, Infinity)) rec.maxHeight = Math.min(LIMITS.height, Math.max(rec.maxHeight, flight.height));
  return rec;
}

// A ring was passed. Returns true when this ring is new for the record. `now` is only used for the date.
export function onRing(rec, index, now = new Date()) {
  if (!rec || !Number.isInteger(index) || index < 0 || index >= RING_COUNT) return false;
  const bit = 1 << index;
  if (rec.rings & bit) return false;
  rec.rings |= bit;
  if (rec.rings === ALL_RINGS && !rec.day) rec.day = dayOf(now);
  return true;
}

export function ringCount(rec) { let n = 0; for (let i = 0; i < RING_COUNT; i++) if (rec.rings & (1 << i)) n++; return n; }
export const isFinished = (rec) => !!rec && rec.rings === ALL_RINGS;        // every ring at least once, in any mode
export const totalTime = (rec) => rec.tGame + rec.tAssist + rec.tFree;
export const badges = (rec) => BADGES.filter((b) => b.time(rec) >= BADGE_MIN_S).map((b) => ({ id: b.id, label: b.label }));
// The environments the certificate names: each one flown for at least BADGE_MIN_S; for a shorter flight the one that
// was flown longer. Always at least one of 'mars', 'earth', in that order.
export function environments(rec) {
  const out = [];
  if (rec.tMars >= BADGE_MIN_S) out.push('mars');
  if (rec.tEarth >= BADGE_MIN_S) out.push('earth');
  return out.length ? out : [rec.tEarth > rec.tMars ? 'earth' : 'mars'];
}

// Strict check of a record object: exact keys, types and ranges. Returns a fresh copy or null.
export function validate(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const keys = Object.keys(o);
  if (keys.length !== KEYS.length || !KEYS.every((k) => Object.prototype.hasOwnProperty.call(o, k))) return null;
  if (o.v !== VERSION) return null;
  if (!Number.isInteger(o.rings) || o.rings < 0 || o.rings > ALL_RINGS) return null;
  for (const k of TIMES) if (!isNum(o[k], 0, LIMITS.time)) return null;
  const total = o.tGame + o.tAssist + o.tFree, places = o.tMars + o.tEarth;
  if (places > total + SLACK || places < Math.min(total, LIMITS.time) - SLACK) return null;   // every second was flown in one of the two places
  if (o.tMarsAir > o.tMars + SLACK || o.tMarsAir > o.tAssist + o.tFree + SLACK) return null;  // real Mars air: on Mars, in physics mode
  if (!isNum(o.topSpeed, 0, LIMITS.speed) || !isNum(o.maxHeight, 0, LIMITS.height)) return null;
  if (o.rings === ALL_RINGS ? !validDay(o.day) : o.day !== '') return null;
  const rec = {}; for (const k of KEYS) rec[k] = o[k];
  return rec;
}

// For sessionStorage, if the game ever keeps an unfinished record across a reload (it does not have to).
export const serialize = (rec) => JSON.stringify(validate(rec));
export function restore(text) {
  if (typeof text !== 'string' || text.length > 400) return null;
  try { return validate(JSON.parse(text)); } catch (e) { return null; }
}

// ---------------------------------------------------------------- personal link (URL fragment, nothing sent anywhere)
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function toBase64Url(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    out += B64[a >> 2] + B64[((a & 3) << 4) | ((b ?? 0) >> 4)];
    if (b !== undefined) out += B64[((b & 15) << 2) | ((c ?? 0) >> 6)];
    if (c !== undefined) out += B64[c & 63];
  }
  return out;
}
function fromBase64Url(text) {
  if (text.length % 4 === 1) return null;
  const bytes = new Uint8Array(Math.floor((text.length * 3) / 4));
  let n = 0;
  for (let i = 0; i < text.length; i += 4) {
    const v = [0, 1, 2, 3].map((k) => (i + k < text.length ? B64.indexOf(text[i + k]) : 0));
    if (v.some((x) => x < 0)) return null;
    const left = text.length - i;
    bytes[n++] = (v[0] << 2) | (v[1] >> 4);
    if (left > 2) bytes[n++] = ((v[1] & 15) << 4) | (v[2] >> 2);
    if (left > 3) bytes[n++] = ((v[2] & 3) << 6) | v[3];
  }
  return bytes;
}

// The values as they travel in the link: whole numbers (0.1 s, 0.1 m/s, 0.01 m) and the day as YYYYMMDD.
const tenths = (x) => Math.round(x * 10);
const pack = (rec, name) => [VERSION, rec.rings, ...TIMES.map((k) => tenths(rec[k])),
  Math.round(rec.topSpeed * 10), Math.round(rec.maxHeight * 100), +rec.day.replace(/-/g, ''), name];
function unpack(a) {
  if (!Array.isArray(a) || a.length !== 12) return null;                    // a version 1 link has 10 values: ignored
  const [v, rings, g, as, fr, ma, ea, air, sp, hi, day, name] = a;
  const int = (x, hi_) => Number.isInteger(x) && x >= 0 && x <= hi_;
  if (v !== VERSION || rings !== ALL_RINGS) return null;                    // links are only made for a finished flight
  if (![g, as, fr, ma, ea, air].every((x) => int(x, LIMITS.time * 10)) || !int(sp, LIMITS.speed * 10) || !int(hi, LIMITS.height * 100)) return null;
  if (g + as + fr <= 0 || sp <= 0) return null;                             // nobody passes nine rings without flying
  if (!int(day, 21991231) || typeof name !== 'string') return null;
  if (Array.from(name).length > NAME_MAX || cleanName(name) !== name) return null;   // only an already clean name is accepted
  const d = String(day).padStart(8, '0');
  const record = validate({ v, rings, tGame: g / 10, tAssist: as / 10, tFree: fr / 10, tMars: ma / 10, tEarth: ea / 10, tMarsAir: air / 10, topSpeed: sp / 10, maxHeight: hi / 100,
    day: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` });
  return record ? { record, name } : null;
}

// Finished record + name -> the text after "#cert=" (base64url of a compact JSON array), or '' when there is nothing
// valid to encode.
export function encodeLink(rec, name = '') {
  const r = validate(rec);
  if (!r || !isFinished(r)) return '';
  const data = pack(r, cleanName(name));
  if (!unpack(data)) return '';
  const text = toBase64Url(new TextEncoder().encode(JSON.stringify(data)));
  return text.length <= LIMITS.link ? text : '';
}

// The text after "#cert=" -> { record, name } or null. Never throws.
export function decodeLink(text) {
  if (typeof text !== 'string' || !text.length || text.length > LIMITS.link || !/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const bytes = fromBase64Url(text);
    if (!bytes) return null;
    const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const got = unpack(JSON.parse(json));
    if (!got || encodeLink(got.record, got.name) !== text) return null;     // one accepted spelling per certificate
    return got;
  } catch (e) { return null; }
}

// A whole fragment ("#cert=…", exactly that form) -> { record, name } or null.
export function decodeHash(hash) {
  if (typeof hash !== 'string' || hash.length > LIMITS.link + 6) return null;
  const m = /^#cert=([A-Za-z0-9_-]+)$/.exec(hash);
  return m ? decodeLink(m[1]) : null;
}

// ---------------------------------------------------------------- words and numbers shown to the visitor
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function formatDay(day) {                       // '2026-11-12' -> '12 Nov 2026'
  if (!validDay(day)) return '';
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
export function formatTime(seconds) {                  // 48 s · 3 min 12 s · 1 h 05 min
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${pad2(s % 60)} s`;
  return `${Math.floor(s / 3600)} h ${pad2(Math.floor((s % 3600) / 60))} min`;
}
export const formatSpeed = (v) => `${v.toFixed(1)} m/s`;
export const formatHeight = (h) => `${h.toFixed(1)} m`;
