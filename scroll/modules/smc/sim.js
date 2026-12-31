// Small illustrative simulations for the "smc" module (not the paper's results).
// Plant (unknown to the controller apart from bounds):  ë = −a·ė − b·e + d(t) + u
// Sliding variable: s = ė + λe. Forward Euler at a fixed step; good enough for pictures.

export const PLANT = { a: 0.4, b: 0.6, dist: (t) => 0.5 * Math.sin(2.5 * t) + 0.3 };
export const LAMBDA = 1.2;

const sgn = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);

/** First-order (conventional) sliding-mode control: u = −λė − K·sign(s). */
export function firstOrderSMC(K = 2.5) {
  return { name: 'first-order SMC', step(e, de, s) { return -LAMBDA * de - K * sgn(s); } };
}

/** Super-twisting algorithm: u = −λė − k1·|s|^½·sign(s) + v,  v̇ = −k2·sign(s). */
export function superTwisting(k1 = 2.2, k2 = 2.0) {
  let v = 0;
  return {
    name: 'super-twisting',
    step(e, de, s, dt) {
      v += -k2 * sgn(s) * dt;
      return -LAMBDA * de - k1 * Math.sqrt(Math.abs(s)) * sgn(s) + v;
    },
  };
}

/**
 * Integrate the plant under a controller.
 * @returns {{t:Float32Array,e:Float32Array,de:Float32Array,s:Float32Array,u:Float32Array}}
 */
export function simulate(ctrl, e0, de0, { T = 8, dt = 0.002, plant = PLANT } = {}) {
  const n = Math.round(T / dt) + 1;
  const t = new Float32Array(n), e = new Float32Array(n), de = new Float32Array(n);
  const s = new Float32Array(n), u = new Float32Array(n);
  let x = e0, dx = de0;
  for (let i = 0; i < n; i++) {
    const ti = i * dt, si = dx + LAMBDA * x;
    const ui = ctrl.step(x, dx, si, dt);
    t[i] = ti; e[i] = x; de[i] = dx; s[i] = si; u[i] = ui;
    const ddx = -plant.a * dx - plant.b * x + plant.dist(ti) + ui;
    x += dx * dt; dx += ddx * dt;
  }
  return { t, e, de, s, u };
}

/** Phase-portrait trajectories from several initial conditions (first-order SMC). */
export function phasePortrait() {
  const starts = [[2.4, 1.6], [-2.2, 1.2], [1.0, -2.0], [-1.6, -1.6], [2.2, -0.4], [-0.6, 2.0]];
  return starts.map(([e0, de0]) => simulate(firstOrderSMC(2.5), e0, de0, { T: 7, dt: 0.002 }));
}

/** Chattering comparison: same plant, same start, two controllers. */
export function compare() {
  const opt = { T: 6, dt: 0.004 };
  return {
    fo: simulate(firstOrderSMC(2.5), 1.8, 0.0, opt),
    st: simulate(superTwisting(2.2, 2.0), 1.8, 0.0, opt),
  };
}
