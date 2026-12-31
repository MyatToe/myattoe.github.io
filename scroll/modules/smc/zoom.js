// Full-screen "Enlarge" overlay for a module's diagram. One copy per module (the modules stay independent).
// Usage: const z = makeZoom({ id: 'eom', el, title, onOpen(stage) { move the SVG into `stage` }, onClose() { move it back } });
// While open, a dialog element <div class="m-<id> <id>-zoom" role="dialog" aria-modal="true"> is a direct child of
// <body>, so it sits above the page's fixed chrome (section nav, canvas, labels); its placement styles (position:
// fixed; inset: 0; z-index) are set inline so they hold even if the module stylesheet is stale or missing, and the
// rest is scoped under `.m-<id>.<id>-zoom` in style.css. Background scroll is locked (overflow: hidden on <html>) and
// the exact scroll position is restored on close, so the page never jumps and scrolling inside the dialog never
// drives the scroll-linked animations. Closes on Esc, the close button or a click on the backdrop; focus is trapped
// inside; focus returns to the opener. Reduced motion: the dialog never animates; the module's own reduced-motion
// state is mirrored as class `reduced`. The only global hooks are a keydown listener on document, the <html>
// overflow lock and the dialog node itself, all removed on close/dispose.
export function makeZoom({ id, el, title, onOpen, onClose }) {
  const P = id + '-zoom';
  const Z = 2147483000;   // above every fixed element of the page (nav, toggles, canvas, labels)
  const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  let ov = null, stage = null, opener = null, lock = null;

  const focusables = () => [ov.querySelector('.' + P + '-close'), stage].filter(Boolean);
  const stageScrolls = () => stage && (stage.scrollHeight > stage.clientHeight + 1 || stage.scrollWidth > stage.clientWidth + 1);

  function onKey(ev) {
    if (!ov) return;
    if (ev.key === 'Escape') { ev.preventDefault(); close(); return; }
    if (ev.key === 'Tab') {
      const f = focusables(); if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      let next;
      if (ev.shiftKey) next = i <= 0 ? f[f.length - 1] : f[i - 1];
      else next = i < 0 || i === f.length - 1 ? f[0] : f[i + 1];
      ev.preventDefault(); next.focus();
      return;
    }
    // keep the page behind the dialog from scrolling on keyboard navigation when the stage itself cannot scroll
    if (!stageScrolls() && /^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End| |Spacebar)$/.test(ev.key) && !(ev.target && ev.target.tagName === 'BUTTON')) ev.preventDefault();
  }
  function onWheel(ev) { if (!stageScrolls()) ev.preventDefault(); }
  function onTouch(ev) { if (!stageScrolls()) ev.preventDefault(); }

  // Lock the document scroll: remember the scroll offset and the inline overflow of <html>, hide the scrollbars.
  function lockScroll() {
    const root = document.documentElement;
    lock = { x: window.scrollX, y: window.scrollY, overflow: root.style.overflow, behavior: root.style.scrollBehavior };
    root.style.overflow = 'hidden';
  }
  function unlockScroll() {
    if (!lock) return;
    const root = document.documentElement, l = lock; lock = null;
    root.style.overflow = l.overflow;
    root.style.scrollBehavior = 'auto';            // restore instantly even if the page uses smooth scrolling
    window.scrollTo(l.x, l.y);
    root.style.scrollBehavior = l.behavior;
  }

  function open(trigger) {
    if (ov || typeof document === 'undefined') return;
    opener = trigger && trigger.focus ? trigger : (document.activeElement && document.activeElement !== document.body ? document.activeElement : null);
    ov = document.createElement('div');
    ov.className = 'm-' + id + ' ' + P;
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', title);
    // critical placement, independent of the stylesheet
    ov.style.cssText = `position:fixed;top:0;right:0;bottom:0;left:0;width:auto;height:auto;min-height:0;margin:0;z-index:${Z};overflow:hidden;display:flex;align-items:stretch;justify-content:center;box-sizing:border-box;-webkit-backdrop-filter:blur(14px) saturate(1.15);backdrop-filter:blur(14px) saturate(1.15);`;
    syncTheme();
    const reduced = el.classList.contains('reduced') || !!el.dataset.reduced || (mq && mq.matches);
    if (reduced) ov.classList.add('reduced');
    const card = document.createElement('div'); card.className = P + '-card';
    card.style.cssText = 'flex:1 1 auto;min-width:0;min-height:0;display:flex;flex-direction:column;box-sizing:border-box;';
    const bar = document.createElement('div'); bar.className = P + '-bar';
    const ttl = document.createElement('span'); ttl.className = P + '-title'; ttl.textContent = title;
    const closeBtn = document.createElement('button'); closeBtn.type = 'button'; closeBtn.className = P + '-close';
    closeBtn.setAttribute('aria-label', 'Close the enlarged diagram');
    closeBtn.appendChild(document.createTextNode('Close '));
    const x = document.createElement('span'); x.setAttribute('aria-hidden', 'true'); x.textContent = '✕'; closeBtn.appendChild(x);
    bar.appendChild(ttl); bar.appendChild(closeBtn);
    stage = document.createElement('div'); stage.className = P + '-stage'; stage.tabIndex = 0;
    stage.setAttribute('aria-label', 'Enlarged diagram (scrollable)');
    stage.style.cssText = 'flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;position:relative;display:flex;box-sizing:border-box;';
    const hint = document.createElement('p'); hint.className = P + '-hint';
    hint.textContent = 'Esc or click outside to close · pinch or scroll to pan on small screens';
    card.appendChild(bar); card.appendChild(stage); card.appendChild(hint); ov.appendChild(card);
    closeBtn.addEventListener('click', close);
    ov.addEventListener('click', (ev) => { if (ev.target === ov) close(); });
    ov.addEventListener('wheel', onWheel, { passive: false });
    ov.addEventListener('touchmove', onTouch, { passive: false });
    document.addEventListener('keydown', onKey);
    lockScroll();
    document.body.appendChild(ov);
    try { onOpen && onOpen(stage); } catch (e) { /* the diagram stays where it was */ }
    closeBtn.focus({ preventScroll: true });
    // The dialog appears instantly (no opacity animation): compositor-driven fades are not captured reliably by
    // GPU headless screenshot runs, and an instant dialog also needs no reduced-motion special case.
  }
  function close() {
    if (!ov) return;
    document.removeEventListener('keydown', onKey);
    try { onClose && onClose(stage); } catch (e) { /* ignore */ }
    ov.remove(); ov = null; stage = null;
    unlockScroll();
    if (opener && opener.isConnected) { try { opener.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    opener = null;
  }
  function syncTheme() {
    if (!ov) return;
    if (el.dataset.theme) ov.dataset.theme = el.dataset.theme; else delete ov.dataset.theme;
    if (el.dataset.bg) ov.dataset.bg = el.dataset.bg; else delete ov.dataset.bg;
  }
  return { open, close, isOpen: () => !!ov, stage: () => stage, syncTheme, dispose: close };
}

// Debug helper: `?zoom` (any module) or `?zoom=<id>` (one module) on the demo / integrated page opens the overlay at mount.
export function wantsZoom(id) {
  try { const q = new URLSearchParams(location.search); return q.has('zoom') && (!q.get('zoom') || q.get('zoom') === id); } catch (e) { return false; }
}
// Debug helper used by the modules at mount: opens the dialog shortly after mount when `?zoom[=id]` is present
// (a timer, not an animation frame, so headless --dump-dom runs reach it too). `&zoomclose=<ms>` closes it again
// after that delay (verification of the scroll-position restore).
export function autoOpen(zoom, id, trigger, alive) {
  if (!wantsZoom(id)) return;
  let ms = 0; try { ms = parseInt(new URLSearchParams(location.search).get('zoomclose'), 10) || 0; } catch (e) { ms = 0; }
  setTimeout(() => {
    if (alive && !alive()) return;
    zoom.open(trigger);
    if (ms > 0) setTimeout(() => { if (!alive || alive()) zoom.close(); }, ms);
  }, 50);
}
