// Christmas ("festive") theme switch, shared by the 3D page, the game and the personal website.
// A visitor toggle: off by default, remembered in localStorage under the key "festive" ("on" | "off").
// The pages are served from one origin (myattoe.github.io and /fwmav/...), so one choice applies to all of them.
// URL override for testing: ?festive=1 or ?festive=0 (not stored).
// Nothing is sent anywhere; storage may be unavailable (private mode), then the page simply starts off.
export const FESTIVE_KEY = 'festive';
const EVT = 'festive-change';

function urlOverride() {
  try {
    const v = new URLSearchParams(location.search).get('festive');
    return v === '1' ? true : v === '0' ? false : null;
  } catch (e) { return null; }
}

export function festiveOn() {
  const u = urlOverride();
  if (u !== null) return u;
  try { return localStorage.getItem(FESTIVE_KEY) === 'on'; } catch (e) { return false; }
}

export function setFestive(on) {
  on = on === true;
  try { localStorage.setItem(FESTIVE_KEY, on ? 'on' : 'off'); } catch (e) { /* storage unavailable: this visit only */ }
  document.documentElement.dataset.festive = on ? 'on' : 'off';
  window.dispatchEvent(new CustomEvent(EVT, { detail: { on } }));
  return on;
}

// cb(on) runs on a toggle in this tab and when another tab changes the key; returns an unsubscribe function.
export function onFestive(cb) {
  const local = (e) => cb(e.detail.on === true);
  const other = (e) => { if (e.key === FESTIVE_KEY && urlOverride() === null) { const on = e.newValue === 'on'; document.documentElement.dataset.festive = on ? 'on' : 'off'; cb(on); } };
  window.addEventListener(EVT, local); window.addEventListener('storage', other);
  return () => { window.removeEventListener(EVT, local); window.removeEventListener('storage', other); };
}

// call once per page at start: sets html[data-festive] so CSS can react before any module loads
export function initFestive() {
  const on = festiveOn();
  document.documentElement.dataset.festive = on ? 'on' : 'off';
  return on;
}
