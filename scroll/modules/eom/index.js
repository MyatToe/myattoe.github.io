// Module "eom": How the vehicle is modelled and controlled.
// Scroll-driven equations (KaTeX 0.16.9) + a hand-drawn SVG control block diagram with animated signal packets.
// Local-only research page. All DOM is built inside the element passed to mount(); styles live in style.css (.m-eom).

import { makeZoom, autoOpen } from './zoom.js';

const KATEX_BASE = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/';

export const meta = { id: 'eom', title: 'How the vehicle is modelled and controlled', minHeightVh: 500 };

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const R = String.raw;
const T = (cls, body) => R`\htmlClass{tt tt-${cls}}{${body}}`;   // highlightable term

// ---------------------------------------------------------------- content
// Five steps walk through the real hover loop of the vehicle (redrawn at a high level from the author's flight
// software: setpoints, attitude estimation, attitude PD feedback, control allocation, plant). Symbolic forms only:
// no rates, gains, part numbers or measured values.
// Each step: title, equations (revealed one by one), sub-steps (terms to highlight, text, diagram blocks).
const STEPS = [
  {
    title: 'Pilot command and setpoints',
    eqs: [
      R`${T('sp', R`\mathbf r = (\phi_{r},\,\theta_{r})`)}, \qquad ${T('thr', R`A_{\mathrm{thr}}`)} \;\text{(throttle)}`,
      R`${T('norm', R`c_i = \frac{p_i - p_{\mathrm{mid}}}{\Delta p}`)}, \qquad c_i \in [-1,\,1]`,
    ],
    subs: [
      { eq: 1, terms: ['norm'], blocks: ['rc'],
        text: 'The pilot\'s stick positions arrive over the radio link as pulse-width channels; the receiver output is normalised to a signed command about its centre value for throttle, roll, pitch and yaw.' },
      { eq: 1, terms: ['sp', 'thr'], blocks: ['sp', 'mix'],
        text: 'Roll and pitch sticks become attitude setpoints r; the yaw stick is passed on as an open-loop yaw command c_ψ; the throttle is not part of the attitude loop at all: it goes straight to the mixer as the common stroke amplitude (a feed-forward, thin line).' },
      { eq: 1, terms: [], blocks: ['sum', 'pd', 'mix', 'cf'],
        text: 'Everything inside the dashed box runs on the embedded flight computer at a fixed cycle: the error junction, the attitude controller, the mixer and the complementary filter.' },
    ],
  },
  {
    title: 'Attitude estimation',
    eqs: [
      R`${T('cf', R`\hat{\boldsymbol\eta}_{k} = \alpha\bigl(\hat{\boldsymbol\eta}_{k-1} + \hat{\boldsymbol\omega}_{k}\,\Delta t\bigr) + (1-\alpha)\,\boldsymbol\eta_{\mathrm{acc},k}`)}`,
    ],
    subs: [
      { eq: 0, terms: [], blocks: ['imu'],
        text: 'The inertial measurement unit (IMU) measures body angular rates with its gyroscope and specific force with its accelerometer; both are read every control cycle.' },
      { eq: 0, terms: ['cf'], blocks: ['imu', 'cf'],
        text: 'A complementary filter blends the integrated gyro rate (fast but drifting) with the accelerometer attitude (slow but drift-free) through the weight α. It outputs the attitude estimate η̂ for the error junction and passes the rate ω̂ to the controller.' },
    ],
  },
  {
    title: 'Attitude controller: PD or LQR',
    eqs: [
      R`${T('err', R`\mathbf e = \mathbf r - \hat{\boldsymbol\eta}`)}`,
      R`${T('pd', R`c_i = \operatorname{sat}\!\bigl(K_{p,i}\,(r_i - \hat\eta_i) - K_{d,i}\,\hat\omega_i\bigr)`)},\;\; i \in \{\phi,\,\theta\}`,
      R`${T('lqr', R`\mathbf u = -\mathbf K\,[-\mathbf e,\;\hat{\boldsymbol\omega},\;\mathbf u_{f}]^{\!\top}`)}`,
      R`${T('cost', R`\mathbf K = \arg\min \int_{0}^{\infty}\bigl(\mathbf x^{\!\top}\mathbf Q\,\mathbf x + \mathbf u^{\!\top}\mathbf R\,\mathbf u\bigr)\,dt`)}`,
    ],
    subs: [
      { eq: 0, terms: ['err'], blocks: ['sum', 'pd'],
        text: 'The attitude error is the setpoint minus the estimate (the minus sign at the junction). It is formed per axis: roll and pitch are treated as decoupled feedback loops, which the near-diagonal inertia of the vehicle allows. Yaw is not fed back: it is left open loop and trimmed mechanically.' },
      { eq: 1, terms: ['pd'], blocks: ['pd'],
        text: 'PD, model-free: proportional on the attitude error and derivative on the measured gyro rate (derivative-on-measurement, so a stick step causes no derivative kick), with the output clamped to the authority the mixer can use. It needs no linear model of the vehicle; the gains are tuned on the bench and in tethered tests.' },
      { eq: 3, terms: ['lqr', 'cost'], blocks: ['pd', 'lc', 'imu'],
        text: 'LQR, model-based: the state feedback u = −K[−e, ω̂, u_f] (the error enters with a positive gain, as in the PD law) minimises the quadratic cost on the linear hover model identified from bench (load cell) and tethered-test data; the actuator-lag state u_f represents the drive response and gives a model-based lead. The gain K is computed offline from the identified model (dashed input) and loaded as a gain set.' },
      { eq: 3, terms: [], blocks: ['pd'],
        text: 'Both controllers are implemented in the firmware: the preset is chosen at arming, PD when no model is assumed, LQR when the identified model is trusted. Either way the output c goes to the same mixer.' },
      { eq: 1, terms: ['pd'], blocks: ['pd', 'body'],
        text: 'Why PD stabilises it: the cycle-averaged hover dynamics of tailless flapping vehicles have an unstable oscillatory mode in pitch and roll (Sun & Xiong 2005; Taha, Hajj & Nayfeh 2012). Angular-rate feedback, the K_d ω̂ term, adds the damping that stabilises that mode, as shown for the KUBeetle (Phan, Kang & Park 2017), while the angle term K_p e holds the attitude and the trim. Comparable tailless flappers use the same IMU-based attitude feedback (DelFly Nimble, Karásek et al. 2018; RoboBee, Ma et al. 2013).' },
    ],
  },
  {
    title: 'Control allocation: the mixer',
    eqs: [
      R`${T('uL', R`u_{L}(t) = \bigl(A_{\mathrm{thr}} - c_{\phi}\bigr)\sin(2\pi f t) + \bigl(c_{\theta} - c_{\psi}\bigr)`)}`,
      R`${T('uR', R`u_{R}(t) = \bigl(A_{\mathrm{thr}} + c_{\phi}\bigr)\sin(2\pi f t) + \bigl(c_{\theta} + c_{\psi}\bigr)`)}`,
      R`${T('split', R`\frac{T_{1}}{T} = \tfrac{1}{2} \pm c_{\psi}`)} \quad\text{(split-cycle, left / right)}`,
    ],
    subs: [
      { eq: 1, terms: ['uL', 'uR'], blocks: ['mix', 'wing'],
        text: 'Each wing is driven by a sinusoid at the flapping frequency plus an offset. Roll: the throttle amplitude is split differentially between the left and right wings, which makes the lift of the two wings unequal and gives a roll moment.' },
      { eq: 1, terms: ['uL', 'uR'], blocks: ['mix'],
        text: 'Pitch: a common offset moves the mean stroke position of both wings fore or aft of the centre of mass. Yaw: a differential offset, so the mean stroke angles of the two wings shift in opposite senses.' },
      { eq: 2, terms: ['split'], blocks: ['mix', 'pwm'],
        text: 'Yaw also uses split-cycle timing: the yaw command shifts the fraction of the period spent on the forward half-stroke, with opposite signs on the left and right wings, which changes the mean drag of each wing without any extra actuator. The two drive signals then go to the pulse-width modulation stage.' },
    ],
  },
  {
    title: 'The plant: actuation, wing and body',
    eqs: [
      R`${T('cur', R`i = \frac{V - K_{e}\,n\,\dot\theta}{R_{m}}`)}, \qquad ${T('tau', R`\tau = \eta\,n\,K_{t}\,i`)}`,
      R`${T('res', R`J\ddot\theta + B_{1}\dot\theta + B_{2}\,\dot\theta\,|\dot\theta| + K_{s}\theta = \tau`)}`,
      R`${T('lift', R`\bar L = \tfrac{1}{2}\,\rho\,C_{L}\,R^{3}\,\bar c\,\hat r_{2}^{\,2}\,(\theta_{0}\,\omega)^{2}`)}`,
      R`${T('body', R`\mathbf I\,\dot{\boldsymbol\omega} + \boldsymbol\omega\times\mathbf I\boldsymbol\omega = \bar{\boldsymbol\tau}_{\mathrm{aero}}(\mathbf c)`)}`,
    ],
    subs: [
      { eq: 0, terms: ['cur', 'tau'], blocks: ['pwm', 'hb', 'mot'],
        text: 'The drive signals become pulse-width-modulated voltages; H-bridge drivers switch them onto the DC motors and the gear reduction multiplies the motor torque at the wing shaft. The back-EMF term couples the wing speed back into the motor current (dashed).' },
      { eq: 1, terms: ['res'], blocks: ['wing', 'mot'],
        text: 'The wing, its extension springs and the reduction form a second-order resonant system with linear and quadratic (aerodynamic) damping; driving it near its natural frequency lets the springs recycle the wing\'s kinetic energy every half-stroke.' },
      { eq: 2, terms: ['lift'], blocks: ['aero', 'lc'],
        text: 'Quasi-steady blade-element estimate of the cycle-mean lift of the two wings together for a sinusoidal stroke θ = θ₀ sin ωt (each wing gives half of it), growing with the square of stroke amplitude times flapping frequency. On the bench a six-axis force/torque sensor (load cell) measures the mean lift and calibrates the effective lift coefficient of this model before flight (dashed branch).' },
      { eq: 3, terms: ['body'], blocks: ['rc', 'sp', 'sum', 'pd', 'mix', 'cf', 'pwm', 'hb', 'mot', 'wing', 'aero', 'body', 'imu', 'lc'],
        text: 'The body only sees the cycle-averaged aerodynamic moments, a function of the commands c: the standard averaging assumption for hover (flapping far faster than the body responds). Whole loop: setpoints → error → attitude controller (PD or LQR) → mixer → drivers, motors and wings → aerodynamics → body → IMU and filter → back. Illustrative animation, not a simulation.' },
    ],
  },
];

// p-ranges of the five steps (intro before the first).
const BANDS = [[0.04, 0.24], [0.24, 0.44], [0.44, 0.62], [0.62, 0.80], [0.80, 1.0]];

// ---------------------------------------------------------------- diagram layouts (viewBox units)
// Blocks: id, band (1 command · 2 electrical · 3 mechanical/aero · 4 sensing/feedback), x, y, w, h, lines.
// Edges: from-to id, band, pts, label, lx, ly, anchor, dashed, thin, speed. Bands: tinted background groups with a
// caption; groups: dashed boxes (the embedded flight computer). sum: the error junction e = r − η̂.
// v11: the loop reads left to right: setpoints → Σ → attitude PD → mixer → PWM → drivers → motors → wing → aero →
// body → IMU → complementary filter → η̂ back to Σ and ω̂ to the PD. Rendered size follows the figure box (meet).
const WIDE = {
  w: 1000, h: 468, font: 15, lfont: 13,
  bands: [
    { band: 1, x: 14, y: 30, w: 298, h: 100, label: 'COMMAND', lx: 24, ly: 43 },
    { band: 2, x: 22, y: 180, w: 404, h: 100, label: 'ELECTRICAL', lx: 32, ly: 193 },
    { band: 3, x: 436, y: 180, w: 526, h: 100, label: 'MECHANICAL · AERODYNAMICS', lx: 446, ly: 193 },
    { band: 4, x: 478, y: 326, w: 506, h: 100, label: 'SENSING · BENCH', lx: 488, ly: 339 },
  ],
  groups: [{ x: 316, y: 26, w: 670, h: 108, label: 'FLIGHT COMPUTER · EMBEDDED LOOP', lx: 326, ly: 130 }],
  blocks: [
    { id: 'rc', band: 1, x: 24, y: 48, w: 120, h: 66, lines: ['Pilot command', 'RC receiver'] },
    { id: 'sp', band: 1, x: 158, y: 48, w: 136, h: 66, lines: ['Setpoints', 'r, throttle A_thr'] },
    { id: 'pd', band: 1, x: 368, y: 45, w: 276, h: 72, lines: ['Attitude controller: PD or LQR', 'PD: c = Kp e − Kd ω̂ (model-free)', 'LQR: u = −K[−e, ω̂, u_f] (linear model)'] },
    { id: 'mix', band: 1, x: 660, y: 48, w: 144, h: 66, lines: ['Mixer', 'control allocation'] },
    { id: 'cf', band: 4, x: 820, y: 48, w: 160, h: 66, lines: ['Complementary filter', 'estimate η̂, ω̂'] },
    { id: 'pwm', band: 2, x: 32, y: 196, w: 96, h: 66, lines: ['PWM', 'generation'] },
    { id: 'hb', band: 2, x: 142, y: 196, w: 116, h: 66, lines: ['H-bridge', 'motor drivers'] },
    { id: 'mot', band: 2, x: 274, y: 196, w: 140, h: 66, lines: ['DC motors', '+ gear reduction'] },
    { id: 'wing', band: 3, x: 448, y: 196, w: 150, h: 66, lines: ['Wing–spring', 'resonant system'] },
    { id: 'aero', band: 3, x: 618, y: 196, w: 160, h: 66, lines: ['Aerodynamics', 'lift and drag'] },
    { id: 'body', band: 3, x: 798, y: 196, w: 150, h: 66, lines: ['Vehicle', 'body dynamics'] },
    { id: 'lc', band: 4, x: 490, y: 344, w: 216, h: 66, lines: ['Load cell (bench)', 'six-axis force/torque sensor'] },
    { id: 'imu', band: 4, x: 726, y: 344, w: 250, h: 66, lines: ['Inertial measurement unit (IMU)', 'gyroscope and accelerometer'] },
  ],
  sum: { band: 1, cx: 336, cy: 81, r: 12, plus: [313, 101], minus: [349, 61] },
  edges: [
    { id: 'rc-sp', band: 1, pts: [[144, 81], [158, 81]] },
    { id: 'sp-sum', band: 1, pts: [[294, 81], [324, 81]], label: 'r', lx: 304, ly: 72, anchor: 'middle' },
    { id: 'sum-pd', band: 1, pts: [[348, 81], [368, 81]], label: 'e', lx: 358, ly: 73, anchor: 'middle' },
    { id: 'pd-mix', band: 1, pts: [[644, 81], [660, 81]], label: 'c', lx: 652, ly: 73, anchor: 'middle' },
    { id: 'sp-mix', band: 1, pts: [[226, 114], [226, 138], [690, 138], [690, 114]], label: 'A_thr, feed-forward', lx: 440, ly: 153, anchor: 'middle', thin: true, speed: 0.7 },
    { id: 'mix-pwm', band: 2, pts: [[732, 114], [732, 164], [16, 164], [16, 229], [32, 229]], label: 'u_L, u_R', lx: 400, ly: 178, anchor: 'middle', speed: 1.4 },
    { id: 'pwm-hb', band: 2, pts: [[128, 229], [142, 229]] },
    { id: 'hb-mot', band: 2, pts: [[258, 229], [274, 229]] },
    { id: 'mot-wing', band: 3, pts: [[414, 229], [448, 229]], label: 'τ', lx: 431, ly: 219, anchor: 'middle' },
    { id: 'wing-mot', band: 4, pts: [[470, 262], [470, 292], [396, 292], [396, 262]], label: 'back-EMF', lx: 433, ly: 307, anchor: 'middle', dashed: true, speed: 0.5 },
    { id: 'wing-aero', band: 3, pts: [[598, 229], [618, 229]], label: 'θ(t)', lx: 608, ly: 219, anchor: 'middle' },
    { id: 'aero-body', band: 3, pts: [[778, 229], [798, 229]], label: 'F, M', lx: 788, ly: 219, anchor: 'middle' },
    { id: 'aero-lc', band: 4, pts: [[640, 262], [640, 344]], label: 'mean lift (bench)', lx: 633, ly: 306, anchor: 'end', dashed: true, speed: 0.5 },
    { id: 'body-imu', band: 4, pts: [[850, 262], [850, 344]], label: 'rates, accelerations', lx: 843, ly: 306, anchor: 'end', dashed: true, speed: 0.6 },
    { id: 'imu-cf', band: 4, pts: [[976, 377], [992, 377], [992, 81], [980, 81]], label: 'ω, a', lx: 988, ly: 332, anchor: 'end', dashed: true, speed: 0.8 },
    { id: 'cf-sum', band: 4, pts: [[900, 48], [900, 14], [336, 14], [336, 69]], label: 'η̂', lx: 343, ly: 35, anchor: 'start', dashed: true, speed: 0.9 },
    { id: 'cf-pd', band: 4, pts: [[560, 14], [560, 45]], label: 'ω̂', lx: 567, ly: 38, anchor: 'start', dashed: true, speed: 0.6 },
    // offline system identification: bench + tethered-test data -> identified linear model -> LQR gain K (hops over the η̂ line)
    { id: 'id-pd', band: 4, pts: [[598, 410], [598, 436], [4, 436], [4, 6], [400, 6], [400, 45]], d: 'M 598 410 L 598 436 L 4 436 L 4 6 L 400 6 L 400 10 A 4 4 0 0 1 400 18 L 400 45', label: 'system identification → K (offline)', lx: 200, ly: 22, anchor: 'middle', dashed: true, speed: 0.6 },
    { id: 'id-lbl', band: 4, pts: [[0, 0], [0, 0]], anim: false, hidden: true, label: 'bench + tethered-test data', lx: 300, ly: 430, anchor: 'middle' },
  ],
  legend: { x: 12, y: 456, font: 12, items: [[1, 'command'], [2, 'electrical'], [3, 'mechanical / aerodynamics'], [4, 'sensing / feedback (dashed)'], ['grp', 'flight computer'], ['hl', 'current step']] },
};
const NARROW = {
  w: 432, h: 458, font: 12.5, lfont: 11,
  bands: [], groups: [],
  blocks: [
    { id: 'rc', band: 1, x: 16, y: 26, w: 116, h: 44, lines: ['Pilot command', 'RC receiver'] },
    { id: 'sp', band: 1, x: 152, y: 26, w: 104, h: 44, lines: ['Setpoints', 'r, A_thr'] },
    { id: 'pd', band: 1, x: 288, y: 26, w: 116, h: 44, lines: ['Attitude control', 'PD or LQR'] },
    { id: 'mix', band: 1, x: 288, y: 112, w: 116, h: 44, lines: ['Mixer', 'allocation'] },
    { id: 'pwm', band: 2, x: 152, y: 112, w: 116, h: 44, lines: ['PWM', 'generation'] },
    { id: 'hb', band: 2, x: 16, y: 112, w: 116, h: 44, lines: ['H-bridge', 'motor drivers'] },
    { id: 'mot', band: 2, x: 16, y: 198, w: 116, h: 44, lines: ['DC motors', '+ gear reduction'] },
    { id: 'wing', band: 3, x: 152, y: 198, w: 116, h: 44, lines: ['Wing–spring', 'resonant system'] },
    { id: 'aero', band: 3, x: 288, y: 198, w: 116, h: 44, lines: ['Aerodynamics', 'lift and drag'] },
    { id: 'body', band: 3, x: 288, y: 284, w: 116, h: 44, lines: ['Vehicle', 'body dynamics'] },
    { id: 'imu', band: 4, x: 152, y: 284, w: 116, h: 44, lines: ['IMU', 'gyro + accel.'] },
    { id: 'cf', band: 4, x: 16, y: 284, w: 116, h: 44, lines: ['Complementary', 'filter: η̂, ω̂'] },
    { id: 'lc', band: 4, x: 288, y: 370, w: 116, h: 44, lines: ['Load cell', 'bench F/T sensor'] },
  ],
  sum: { band: 1, cx: 272, cy: 48, r: 8, plus: [256, 67], minus: [283, 35] },
  edges: [
    { id: 'rc-sp', band: 1, pts: [[132, 48], [152, 48]] },
    { id: 'sp-sum', band: 1, pts: [[256, 48], [264, 48]], anim: false },
    { id: 'sum-pd', band: 1, pts: [[280, 48], [288, 48]], anim: false },
    { id: 'pd-mix', band: 1, pts: [[346, 70], [346, 112]], label: 'c', lx: 352, ly: 96, anchor: 'start' },
    { id: 'sp-mix', band: 1, pts: [[240, 70], [240, 92], [300, 92], [300, 112]], label: 'A_thr', lx: 262, ly: 88, anchor: 'middle', thin: true, speed: 0.7 },
    { id: 'mix-pwm', band: 2, pts: [[288, 134], [268, 134]] },
    { id: 'pwm-hb', band: 2, pts: [[152, 134], [132, 134]] },
    { id: 'hb-mot', band: 2, pts: [[74, 156], [74, 198]] },
    { id: 'mot-wing', band: 3, pts: [[132, 220], [152, 220]], label: 'τ', lx: 142, ly: 212, anchor: 'middle' },
    { id: 'wing-mot', band: 4, pts: [[180, 242], [180, 262], [100, 262], [100, 242]], label: 'back-EMF', lx: 140, ly: 275, anchor: 'middle', dashed: true, speed: 0.5 },
    { id: 'wing-aero', band: 3, pts: [[268, 220], [288, 220]], label: 'θ', lx: 278, ly: 212, anchor: 'middle' },
    { id: 'aero-body', band: 3, pts: [[346, 242], [346, 284]], label: 'F, M', lx: 352, ly: 268, anchor: 'start' },
    { id: 'aero-lc', band: 4, pts: [[404, 220], [416, 220], [416, 392], [404, 392]], label: 'mean lift', lx: 412, ly: 357, anchor: 'end', dashed: true, speed: 0.5 },
    { id: 'id-pd', band: 4, pts: [[346, 414], [346, 434], [428, 434], [428, 48], [404, 48]], label: 'sys. id → K', lx: 424, ly: 427, anchor: 'end', dashed: true, speed: 0.6 },
    { id: 'body-imu', band: 4, pts: [[288, 306], [268, 306]], dashed: true, speed: 0.6 },
    { id: 'imu-cf', band: 4, pts: [[152, 306], [132, 306]], dashed: true, speed: 0.6 },
    { id: 'cf-sum', band: 4, pts: [[16, 306], [6, 306], [6, 18], [272, 18], [272, 40]], label: 'η̂', lx: 140, ly: 14, anchor: 'middle', dashed: true, speed: 0.9 },
    { id: 'cf-pd', band: 4, pts: [[346, 18], [346, 26]], anim: false, dashed: true },
    { id: 'cf-pd2', band: 4, pts: [[272, 18], [346, 18]], label: 'ω̂', lx: 310, ly: 14, anchor: 'middle', dashed: true, speed: 0.6 },
  ],
  legend: { x: 16, y: 446, font: 10, items: [[1, 'command'], [2, 'electrical'], [3, 'mech. / aero'], [4, 'sensing (dashed)'], ['hl', 'current step']] },
};

const SVG_NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs = {}, parent) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
}

function buildDiagram(L, reduced) {
  const svg = svgEl('svg', { viewBox: `0 0 ${L.w} ${L.h}`, role: 'img', 'aria-label': 'Block diagram of the hover loop. Command: the pilot command from the RC receiver becomes attitude setpoints and a throttle amplitude; inside the embedded flight computer the setpoint minus the attitude estimate forms the error, the attitude controller (model-free PD, or LQR designed on the identified linear model with an actuator-lag state; the gain comes from offline system identification on bench and tethered-test data) computes the roll and pitch commands (yaw is open loop), and the mixer allocates them to the two wing drive signals; the throttle feeds forward to the mixer. Electrical: PWM generation, H-bridge motor drivers, DC motors with gear reduction. Mechanical: the wing and spring resonant system, aerodynamic lift and drag, the vehicle body dynamics. Sensing: the inertial measurement unit (IMU) feeds the complementary filter, whose attitude estimate returns to the error junction and whose rate estimate feeds the derivative term. Dashed: feedback, the back-EMF coupling from the wing to the motors, and the bench branch in which a six-axis force/torque sensor (load cell) calibrates the lift model.' });
  const defs = svgEl('defs', {}, svg);
  for (const b of [1, 2, 3, 4]) {
    const mk = svgEl('marker', { id: 'eom-arrow-b' + b, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
    svgEl('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: 'eom-arrowhead b' + b }, mk);
  }

  // colour bands (background groups) with a small caption
  const gBand = svgEl('g', { class: 'eom-bands' }, svg);
  for (const bd of L.bands || []) {
    svgEl('rect', { x: bd.x, y: bd.y, width: bd.w, height: bd.h, rx: 12, class: 'eom-band b' + bd.band }, gBand);
    svgEl('text', { x: bd.lx, y: bd.ly, 'font-size': L.lfont - 2, class: 'eom-bandlbl b' + bd.band }, gBand).textContent = bd.label;
  }

  // dashed groups (the embedded flight computer)
  for (const gr of L.groups || []) {
    svgEl('rect', { x: gr.x, y: gr.y, width: gr.w, height: gr.h, rx: 12, class: 'eom-group' }, gBand);
    svgEl('text', { x: gr.lx, y: gr.ly, 'font-size': L.lfont - 2, class: 'eom-grouplbl' }, gBand).textContent = gr.label;
  }

  const edges = {}, blocks = {}, labels = [];
  const PAD = 6;   // viewBox units of horizontal padding inside every block
  const gE = svgEl('g', { class: 'eom-edges' }, svg);
  for (const e of L.edges) {
    const d = e.d || e.pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ');
    if (e.hidden) { if (e.label) svgEl('text', { x: e.lx, y: e.ly, 'text-anchor': e.anchor || 'middle', class: 'eom-elabel', 'font-size': L.lfont || L.font - 1 }, gE).textContent = e.label; continue; }
    const path = svgEl('path', { d, class: 'eom-edge b' + (e.band || 1) + (e.dashed ? ' dashed' : '') + (e.thin ? ' thin' : ''), 'marker-end': `url(#eom-arrow-b${e.band || 1})`, 'data-id': e.id }, gE);
    if (e.label) svgEl('text', { x: e.lx, y: e.ly, 'text-anchor': e.anchor || 'middle', class: 'eom-elabel', 'font-size': L.lfont || L.font - 1 }, gE).textContent = e.label;
    edges[e.id] = { el: path, len: path.getTotalLength(), speed: (e.speed || 1), anim: e.anim !== false, packets: [] };
  }
  const gB = svgEl('g', { class: 'eom-blocks' }, svg);
  for (const b of L.blocks) {
    const g = svgEl('g', { class: 'eom-block b' + (b.band || 1), 'data-id': b.id }, gB);
    svgEl('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 6 }, g);
    const n = b.lines.length, lh = L.font + 4;
    b.lines.forEach((ln, i) => {
      // classes are prefixed: the page's global ".sub" rule must not restyle these labels
      const t = svgEl('text', { x: b.x + b.w / 2, y: b.y + b.h / 2 + (i - (n - 1) / 2) * lh + L.font * 0.36, 'text-anchor': 'middle', 'font-size': L.font, class: i ? 'eom-l2' : 'eom-l1' }, g);
      t.textContent = ln;
      labels.push({ t, max: b.w - 2 * PAD });
    });
    blocks[b.id] = g;
  }
  // error junction e = r − η̂ (circle with a cross and the two signs)
  if (L.sum) {
    const s = L.sum, gs = svgEl('g', { class: 'eom-block eom-sum b' + (s.band || 1), 'data-id': 'sum' }, gB);
    svgEl('circle', { cx: s.cx, cy: s.cy, r: s.r }, gs);
    const k = s.r * 0.62;
    svgEl('path', { d: `M ${s.cx - k} ${s.cy - k} L ${s.cx + k} ${s.cy + k} M ${s.cx + k} ${s.cy - k} L ${s.cx - k} ${s.cy + k}`, class: 'eom-sumx' }, gs);
    svgEl('text', { x: s.plus[0], y: s.plus[1], 'font-size': L.font + 3, 'text-anchor': 'middle', class: 'eom-sign' }, gs).textContent = '+';
    svgEl('text', { x: s.minus[0], y: s.minus[1], 'font-size': L.font + 3, 'text-anchor': 'middle', class: 'eom-sign' }, gs).textContent = '−';
    blocks.sum = gs;
  }

  // legend: one swatch per band (dashed line for feedback) and the highlight colour of the current step
  if (L.legend) {
    const lg = L.legend, gL = svgEl('g', { class: 'eom-legend' }, svg);
    let x = lg.x; const sw = lg.font * 1.3, sh = lg.font * 0.8;
    for (const [band, name] of lg.items) {
      if (band === 4) svgEl('path', { d: `M ${x} ${lg.y - sh / 2} H ${x + sw}`, class: 'eom-edge b4 dashed eom-sw' }, gL);
      else if (band === 'grp') svgEl('rect', { x, y: lg.y - sh, width: sw, height: sh, rx: 2, class: 'eom-group eom-sw' }, gL);
      else svgEl('rect', { x, y: lg.y - sh, width: sw, height: sh, rx: 2, class: 'eom-sw ' + (band === 'hl' ? 'hl' : 'b' + band) }, gL);
      const t = svgEl('text', { x: x + sw + lg.font * 0.45, y: lg.y, 'font-size': lg.font, class: 'eom-lg' }, gL); t.textContent = name;
      x += sw + lg.font * 0.45 + name.length * lg.font * 0.56 + lg.font * 1.6;
    }
  }

  // signal packets: one or two per animated edge (static mid-way when reduced motion)
  const gP = svgEl('g', { class: 'eom-packets' }, svg);
  let seed = 0.37;
  for (const id in edges) {
    const e = edges[id];
    if (!e.anim) continue;
    const count = e.len > 140 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      seed = (seed * 9301 + 49297) % 233280; const phase = (seed / 233280 + i / count) % 1;
      const c = svgEl('circle', { r: L.font * 0.27, class: 'eom-packet' + (e.el.classList.contains('dashed') ? ' slow' : '') }, gP);
      e.packets.push({ el: c, phase: reduced ? 0.5 : phase });
      const pt = e.el.getPointAtLength(e.len * (reduced ? 0.5 : phase));
      c.setAttribute('cx', pt.x); c.setAttribute('cy', pt.y);
    }
  }
  // Measured fit: any label wider than its box (minus padding) is condensed to fit; re-run once web fonts arrive.
  function fit() {
    if (!svg.isConnected) return;
    for (const { t, max } of labels) {
      t.removeAttribute('textLength'); t.removeAttribute('lengthAdjust');
      let len = 0; try { len = t.getComputedTextLength(); } catch (e) { len = 0; }
      if (len > max) { t.setAttribute('textLength', max.toFixed(1)); t.setAttribute('lengthAdjust', 'spacingAndGlyphs'); }
    }
  }
  return { svg, edges, blocks, fit };
}

// ---------------------------------------------------------------- KaTeX loader (shared across mounts)
let katexPromise = null;
function loadKatex() {
  if (window.katex) return Promise.resolve(window.katex);
  if (!katexPromise) {
    if (!document.querySelector('link[data-eom-katex]')) {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = KATEX_BASE + 'katex.min.css'; l.integrity = 'sha384-n8MVd4RsNIU0tAv4ct0nTaAbDJwPJzDEaqSD1odI+WdtXRGWt2kTvGFasHpSy3SV'; l.crossOrigin = 'anonymous'; l.dataset.eomKatex = '1';
      document.head.appendChild(l);
    }
    katexPromise = import(KATEX_BASE + 'katex.mjs').then((m) => (window.katex = m.default || m));
  }
  return katexPromise;
}

// ---------------------------------------------------------------- mount
export function mount(el, opts = {}) {
  const st = {
    theme: opts.theme || 'dark', bg: opts.bg || 'mars', reduced: !!opts.reducedMotion,
    p: 0, key: '', layout: null, dia: null, raf: 0, last: 0, visible: true, disposed: false, cycle: 0,
  };
  el.classList.add('m-eom');
  el.dataset.theme = st.theme; el.dataset.bg = st.bg;
  if (st.reduced) el.classList.add('reduced');

  el.innerHTML = `
    <div class="eom-wrap">
      <section class="eom-panel" aria-label="Modelling and control">
        <div class="eom-headcol">
          <p class="eom-kicker">03 · Modelling &amp; control</p>
          <h2 class="eom-h2">How the vehicle is modelled and controlled</h2>
          <p class="eom-intro">From the pilot's stick to the wing stroke and back: setpoints, attitude estimation, attitude feedback (model-free PD or model-based LQR), control allocation and the actuated wing: the hover loop of the vehicle, read left to right.</p>
          <p class="eom-progress" aria-hidden="true"></p>
        </div>
        <ol class="eom-steps"></ol>
      </section>
      <figure class="eom-fig">
        <button type="button" class="eom-enlarge" aria-label="Enlarge the control block diagram"><span aria-hidden="true">⤢</span> Enlarge</button>
        <div class="eom-svg"></div>
        <span class="eom-swipe" aria-hidden="true">swipe →</span>
        <figcaption>
          <span class="eom-capmain"><span class="eom-caplong">Hover loop of the MDD-FWMAVES, redrawn at a high level from the author's flight software: command (warm), the embedded flight computer (dashed box), electrical (blue), mechanical and aerodynamic (green), sensing, feedback, bench validation and offline identification (dashed violet). </span><b>Illustrative</b>: animated signal packets, not a physics simulation. Click the diagram to enlarge it.</span>
          <span class="eom-src">Source: vehicle and actuation — <a href="https://doi.org/10.3390/biomimetics10100686" target="_blank" rel="noopener">Choi, Oh, Kang &amp; Park, <i>Biomimetics</i> 2025</a>; averaging and hover models — Taha, Hajj &amp; Nayfeh, “Flight dynamics and control of flapping-wing MAVs: a review”, <i>Nonlinear Dynamics</i> 2012; the lift estimate in quasi-steady blade-element form. Stability of flapping hover and rate feedback: Sun &amp; Xiong, <i>J. Exp. Biol.</i> 208 (2005); Phan, Kang &amp; Park, <i>Bioinspir. Biomim.</i> 12, 036006 (2017); Karásek et al., <i>Science</i> 361 (2018); Ma et al., <i>Science</i> 340 (2013). Architecture from the author's own flight software and design drawings; equations in symbolic textbook form, written here independently (no gains, rates or measured values).</span>
        </figcaption>
      </figure>
    </div>`;

  const panel = el.querySelector('.eom-panel');
  const ol = el.querySelector('.eom-steps');
  const prog = el.querySelector('.eom-progress');
  const figHost = el.querySelector('.eom-svg');
  const enlargeBtn = el.querySelector('.eom-enlarge');

  // full-screen overlay: the live SVG is moved into the dialog's stage and back (packets and highlights keep running)
  const zoom = makeZoom({
    id: 'eom', el, title: 'Control architecture (enlarged)',
    onOpen(stage) { if (st.dia) stage.appendChild(st.dia.svg); },
    onClose() { if (st.dia) figHost.appendChild(st.dia.svg); },
  });
  const svgHolder = () => (zoom.isOpen() ? zoom.stage() : figHost);
  enlargeBtn.addEventListener('click', () => zoom.open(enlargeBtn));
  figHost.addEventListener('click', () => zoom.open(enlargeBtn));
  // phones: the diagram is wider than the card and scrolls sideways; show a "swipe →" hint and an edge fade until the
  // right end has been reached
  const figEl = el.querySelector('.eom-fig');
  function panHint() {
    const can = figHost.scrollWidth > figHost.clientWidth + 4;
    figEl.classList.toggle('eom-can-pan', can && figHost.scrollLeft + figHost.clientWidth < figHost.scrollWidth - 4);
  }
  figHost.addEventListener('scroll', panHint, { passive: true });

  // steps DOM
  const stepEls = STEPS.map((s, i) => {
    const li = document.createElement('li');
    li.className = 'eom-step todo'; li.dataset.i = i;
    li.innerHTML = `<div class="eom-head"><span class="eom-num">${i + 1}</span><span class="eom-title">${s.title}</span></div>
      <div class="eom-body"><div class="eom-eqs">${s.eqs.map((_, j) => `<div class="eom-eq" data-j="${j}"></div>`).join('')}</div><p class="eom-expl"></p></div>`;
    ol.appendChild(li);
    return li;
  });

  // equations
  loadKatex().then((katex) => {
    if (st.disposed) return;
    STEPS.forEach((s, i) => s.eqs.forEach((tex, j) => {
      const host = stepEls[i].querySelector(`.eom-eq[data-j="${j}"]`);
      try {
        katex.render(tex, host, { displayMode: true, throwOnError: false, strict: 'ignore', trust: (c) => c.command === '\\htmlClass' });
      } catch (err) { host.textContent = tex; }
    }));
    st.key = ''; apply(st.p);
  }).catch(() => {
    STEPS.forEach((s, i) => s.eqs.forEach((tex, j) => { stepEls[i].querySelector(`.eom-eq[data-j="${j}"]`).innerHTML = `<code>${tex.replace(/\\htmlClass\{[^}]*\}/g, '')}</code>`; }));
  });

  // diagram
  function layoutFor() { return el.clientWidth < 768 ? NARROW : WIDE; }
  function buildDia() {
    const L = layoutFor();
    if (st.layout === L) return;
    st.layout = L;
    if (st.dia) st.dia.svg.remove();
    figHost.innerHTML = '';
    st.dia = buildDiagram(L, st.reduced);
    svgHolder().appendChild(st.dia.svg);
    st.dia.fit(); panHint();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!st.disposed && st.dia) st.dia.fit(); });
    st.key = ''; apply(st.p);
  }
  buildDia();

  // ---------- scroll state → DOM
  function locate(p) {
    if (p < BANDS[0][0]) return { step: -1, sub: 0, local: 0 };
    for (let i = 0; i < BANDS.length; i++) {
      const [a, b] = BANDS[i];
      if (p < b || i === BANDS.length - 1) {
        const local = clamp((p - a) / (b - a), 0, 1);
        const n = STEPS[i].subs.length;
        const sub = Math.min(n - 1, Math.floor(local * n / 0.92));   // last ~8% of each band holds
        return { step: i, sub, local };
      }
    }
  }
  function apply(p) {
    const { step, sub } = locate(p);
    const key = step + ':' + sub;
    if (key === st.key) return;
    st.key = key;
    el.dataset.step = step;
    stepEls.forEach((li, i) => {
      li.classList.toggle('todo', i > step);
      li.classList.toggle('done', i < step);
      li.classList.toggle('active', i === step);
    });
    prog.textContent = step < 0 ? 'Scroll to step through' : `Step ${step + 1} of ${STEPS.length}`;
    panel.classList.toggle('started', step >= 0);
    let blocks = [];
    if (step >= 0) {
      const S = STEPS[step], sb = S.subs[sub];
      const li = stepEls[step];
      li.querySelectorAll('.eom-eq').forEach((eq, j) => eq.classList.toggle('shown', j <= sb.eq));
      li.querySelectorAll('.tt').forEach((t) => t.classList.remove('hl'));
      sb.terms.forEach((cls) => li.querySelectorAll('.tt-' + cls).forEach((t) => t.classList.add('hl')));
      const ex = li.querySelector('.eom-expl');
      if (ex.textContent !== sb.text) { ex.textContent = sb.text; panel.scrollTop = 0; ex.classList.remove('swap'); void ex.offsetWidth; ex.classList.add('swap'); }
      blocks = sb.blocks;
    }
    if (st.dia) {
      const any = blocks.length > 0;
      st.dia.svg.classList.toggle('focus', any);
      for (const id in st.dia.blocks) st.dia.blocks[id].classList.toggle('on', blocks.includes(id));
    }
  }

  // ---------- packet animation
  function tick(now) {
    st.raf = 0;
    if (st.disposed) return;
    if (st.visible && !st.reduced && st.dia) {
      const dt = Math.min(0.05, (now - (st.last || now)) / 1000); st.last = now;
      const v = 55;   // viewBox units per second
      for (const id in st.dia.edges) {
        const e = st.dia.edges[id];
        for (const pk of e.packets) {
          pk.phase = (pk.phase + dt * v * e.speed / e.len) % 1;
          const pt = e.el.getPointAtLength(e.len * pk.phase);
          pk.el.setAttribute('cx', pt.x.toFixed(1)); pk.el.setAttribute('cy', pt.y.toFixed(1));
          pk.el.style.opacity = pk.phase < 0.06 ? pk.phase / 0.06 : pk.phase > 0.94 ? (1 - pk.phase) / 0.06 : 1;
        }
      }
      st.raf = requestAnimationFrame(tick);
    }
  }
  function start() { if (!st.raf && st.visible && !st.reduced) { st.last = 0; st.raf = requestAnimationFrame(tick); } }
  const io = ('IntersectionObserver' in window) ? new IntersectionObserver((ents) => {
    st.visible = ents.some((e) => e.isIntersecting);
    if (st.visible) start();
  }, { threshold: 0.02 }) : null;
  if (io) io.observe(el);
  start();

  apply(0);
  autoOpen(zoom, 'eom', enlargeBtn, () => !st.disposed);

  return {
    update(p) { st.p = clamp(+p || 0, 0, 1); apply(st.p); if (!st.visible) { st.visible = true; start(); } },
    resize() { buildDia(); panHint(); },
    setTheme(theme, bg) { st.theme = theme || st.theme; st.bg = bg || st.bg; el.dataset.theme = st.theme; el.dataset.bg = st.bg; zoom.syncTheme(); },
    openZoom() { zoom.open(enlargeBtn); },
    dispose() {
      st.disposed = true; zoom.dispose(); if (st.raf) cancelAnimationFrame(st.raf); if (io) io.disconnect();
      el.innerHTML = ''; el.classList.remove('m-eom', 'reduced'); delete el.dataset.theme; delete el.dataset.bg; delete el.dataset.step;
    },
  };
}
