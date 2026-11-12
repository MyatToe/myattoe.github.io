// Starter for the 3D vehicle block (_includes/fwmav3d.liquid). This small file is all the page loads up front.
// The poster image is what the visitor sees first. The 3D code and the model are fetched only when
//   1. the page has finished loading, 2. the block is near the viewport, and 3. the browser is idle.
// The poster stays (no spinner, no error state) when: the visitor asked for reduced data, WebGL is not
// available, or anything fails while loading.
const blocks = document.querySelectorAll('.fwmav3d');

function webglOK() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
}
function saveData() {
  const c = navigator.connection;
  return !!(c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || '')));
}
const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 2500 }) : setTimeout(fn, 300));

// Poster for good: also drop the reserved "(drag to rotate)" space, so the caption is centred again.
function keepPoster(fig) {
  fig.dataset.state = 'poster';
  const hint = fig.querySelector('.fwmav3d__hint');
  if (hint) hint.hidden = true;
}

function start(fig) {
  fig.dataset.state = 'loading';
  import('./scene.js')
    .then((m) => m.default(fig))
    .then((live) => { if (live) fig.dataset.state = 'live'; else keepPoster(fig); })
    .catch(() => keepPoster(fig));
}

function watch() {
  if (!blocks.length) return;
  if (saveData() || !('IntersectionObserver' in window) || !webglOK()) {
    blocks.forEach(keepPoster);
    return;
  }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      idle(() => start(e.target));
    }
  }, { rootMargin: '200px 0px' });
  blocks.forEach((fig) => io.observe(fig));
}

if (document.readyState === 'complete') watch(); else window.addEventListener('load', watch, { once: true });
