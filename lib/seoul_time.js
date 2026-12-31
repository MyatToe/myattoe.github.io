// Season and time of day for the Seoul scenes (intro opening, UAM), from the visitor's own clock.
// No location is asked for and nothing is sent anywhere. Seasons are northern-hemisphere (the scenes are Seoul);
// day / dusk / night use Seoul's sunrise and sunset per month (KST, hours, rounded) on the visitor's local clock.
// Address-bar overrides for testing: ?season=winter&tod=night (only these words are accepted).
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'], TODS = ['day', 'dusk', 'night'];
const SUN_TIMES = [[7.75, 17.6], [7.4, 18.1], [6.85, 18.6], [6.1, 19.1], [5.5, 19.5], [5.2, 19.9], [5.4, 19.9], [5.85, 19.5], [6.25, 18.85], [6.65, 18.1], [7.15, 17.45], [7.6, 17.25]];

export function seasonOf(d) { const m = d.getMonth(); return m <= 1 || m === 11 ? 'winter' : m <= 4 ? 'spring' : m <= 7 ? 'summer' : 'autumn'; }
export function timeOfDay(d) {
  const [up, down] = SUN_TIMES[d.getMonth()], h = d.getHours() + d.getMinutes() / 60;
  if (h >= up + 0.25 && h < down - 0.15) return 'day';
  if (h >= up - 0.6 && h < down + 0.6) return 'dusk';                     // dawn and blue hour
  return 'night';
}

// A small clock for one scene: current { season, tod }, the address-bar overrides, the ☀ / ☾ toggle as a per-visit
// override (light = day, dark = night), and a once-a-minute recheck. onChange(season, tod) runs on every change.
export function seoulClock(opts, onChange) {
  const qs = new URLSearchParams(window.location.search);
  const pick = (v, list) => (list.includes(v) ? v : null);
  const fixedSeason = pick(opts.season || qs.get('season'), SEASONS);
  let todPick = pick(opts.tod || qs.get('tod'), TODS);
  const now = new Date();
  const st = { season: fixedSeason || seasonOf(now), tod: todPick || timeOfDay(now) };
  function read() {
    const d = new Date(), s = fixedSeason || seasonOf(d), td = todPick || timeOfDay(d);
    if (s === st.season && td === st.tod) return false;
    st.season = s; st.tod = td; onChange(s, td); return true;
  }
  const timer = fixedSeason && todPick ? 0 : setInterval(read, 60000);   // dusk falls while the page is open
  return {
    get season() { return st.season; }, get tod() { return st.tod; },
    toggle(theme) { todPick = theme === 'light' ? 'day' : 'night'; return read(); },
    dispose() { clearInterval(timer); },
  };
}
