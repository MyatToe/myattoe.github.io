// Module "kubeetle": KUBeetle, an insect-like tailless flapping-wing robot (collaboration with Prof. Hoon Cheol Park's
// group). Static section: the owner's photo of the KUBeetle in hover + five text steps that cross-fade with the scroll
// progress (plain opacity only, no motion graphics, no 3D). Facts are from the group's published papers (see NOTES.md),
// written in own words with "Source:" lines. Contract: scroll/modules/README.md.

export const meta = { id: 'kubeetle', title: 'KUBeetle: an insect-like, tailless flapping-wing robot (collaboration)', minHeightVh: 400 };

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const N = 5;
const STAGES = Array.from({ length: N }, (_, i) => [i / N, (i + 1) / N]);   // local p ranges of the five text steps

const doi = (d, label) => `<a href="https://doi.org/${d}" target="_blank" rel="noopener">${label}</a>`;
const SRC = {
  bb2017: doi('10.1088/1748-3190/aa65db', 'Phan, Kang &amp; Park, <i>Bioinspir. Biomim.</i> 12, 036006 (2017)'),
  beetle2019: doi('10.1088/1748-3190/ab3d55', 'Phan, Truong &amp; Park, <i>Bioinspir. Biomim.</i> 14, 066006 (2019)'),
  cf2016: doi('10.1098/rsos.160746', 'Phan, Au &amp; Park, <i>R. Soc. Open Sci.</i> 3, 160746 (2016)'),
  twist2016: doi('10.1088/1748-3190/11/4/046007', 'Phan, Truong, Au &amp; Park, <i>Bioinspir. Biomim.</i> 11, 046007 (2016)'),
  wing2018: doi('10.1088/1748-3190/aab313', 'Phan &amp; Park, <i>Bioinspir. Biomim.</i> 13, 036009 (2018)'),
  s2019: doi('10.1177/1756829319861371', 'Phan, Aurecianus, Kang &amp; Park, <i>Int. J. Micro Air Veh.</i> 11 (2019)'),
  ral2020: doi('10.1109/LRA.2020.3005127', 'Phan, Aurecianus, Au, Kang &amp; Park, <i>IEEE Robot. Autom. Lett.</i> 5(4), 5059 (2020)'),
  ctrl2020: doi('10.1088/1748-3190/ab9514', 'Aurecianus, Phan, Kang &amp; Park, <i>Bioinspir. Biomim.</i> 15, 056004 (2020)'),
  sysid2022: doi('10.3390/app12052486', 'Aurecianus, Ha, Park &amp; Kang, <i>Appl. Sci.</i> 12, 2486 (2022)'),
  sci2020: doi('10.1126/science.abd3285', 'Phan &amp; Park, <i>Science</i> 370, 1214 (2020)'),
  nat2024: doi('10.1038/s41586-024-07755-9', 'Phan, Park &amp; Floreano, <i>Nature</i> 632, 1067 (2024)'),
  aa2024: doi('10.1016/j.actaastro.2024.06.048', 'Ha &amp; Park, <i>Acta Astronaut.</i> 222, 692 (2024)'),
  ast2024: doi('10.1016/j.ast.2024.109371', 'Nguyen, Ha, Kang &amp; Park, <i>Aerosp. Sci. Technol.</i> 152, 109371 (2024)'),
  bio2025: doi('10.3390/biomimetics10020083', 'Lim, Ha &amp; Park, <i>Biomimetics</i> 10, 83 (2025)'),
  aa2026: doi('10.1016/j.actaastro.2026.08.007', 'Ha, Nguyen, Yu, Kang &amp; Park, <i>Acta Astronaut.</i> 249, 1223 (2026)'),
  choi: doi('10.3390/biomimetics10100686', 'Choi, Oh, Kang &amp; Park, <i>Biomimetics</i> 10, 686 (2025)'),
  book: 'H. C. Park &amp; H.-V. Phan, ' + doi('10.1201/9781003633730', '<i>Insect-Inspired Flapping-Wing Robots: Design, Analysis, and Flight</i>') + ', CRC Press (2025)',
  park: '<a href="https://pure.konkuk.ac.kr/en/persons/hoon-cheol-park/" target="_blank" rel="noopener">Prof. Hoon Cheol Park, Konkuk University</a>',
};

export function mount(el, opts = {}) {
  const reduced = !!opts.reducedMotion || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const base = opts.assetsBase != null ? String(opts.assetsBase).replace(/\/?$/, '/') : new URL('../../assets/', import.meta.url).href;
  el.classList.add('m-kubeetle');
  if (reduced) el.classList.add('reduced');
  el.dataset.theme = opts.theme || 'dark'; el.dataset.bg = opts.bg || 'mars';

  el.innerHTML = `
    <div class="kb-wrap">
      <figure class="kb-photo">
        <img src="${base}photos/kubeetle.jpg" width="1112" height="524" alt="KUBeetle, a tailless two-winged flapping-wing robot, hovering in front of a black background; the wings are blurred by the stroke" decoding="async">
        <figcaption>KUBeetle (Prof. Hoon Cheol Park's group, Konkuk University).</figcaption>
      </figure>
      <div class="kb-panels">
        <section class="kb-panel" data-s="0">
          <p class="kb-kicker">05 · Collaboration · Prof. Hoon Cheol Park's group, Konkuk University</p>
          <h2>KUBeetle: an insect-like, tailless flapping-wing robot</h2>
          <ul>
            <li><b>Two wings, no tail.</b> Lift and every control moment come from the flapping wings alone, as in a hovering beetle.</li>
            <li>The model is the rhinoceros beetle: the group measured a stroke of about 191° at 36–41 Hz, which keeps a 4–10 g body in the air.</li>
            <li>The first free-flying KUBeetle weighed about 21 g, swept its wings through about 190° and beat them at about 30 Hz in hover.</li>
            <li>A family followed: the lighter <b>KUBeetle-S</b> (2019–2020) and an 18 g robot with beetle-like folding wings (2020–2024).</li>
          </ul>
          <p class="kb-src">Source: ${SRC.bb2017}; ${SRC.beetle2019}</p>
        </section>
        <section class="kb-panel" data-s="1">
          <p class="kb-kicker">Mechanism and wing</p>
          <h2>One motor, a very wide stroke, and wings that shape themselves</h2>
          <ul>
            <li>A small coreless DC motor with a gear reduction turns a crank; a four-bar linkage turns the rotation into a rocking motion, and a pulley-and-string drive makes both wings sweep symmetrically through almost a half circle.</li>
            <li>Because the stroke is so wide, the two wings nearly touch at both ends of the stroke. This <b>clap-and-fling</b> raised the measured average vertical force by about 16%.</li>
            <li>Each wing is a thin membrane on a carbon leading-edge rod with vein-like stiffeners. The membrane rotates about its spars, so the wing pitches and twists by itself during every stroke.</li>
            <li>Wing studies: a flat wing with the right rotation is as efficient as a twisted one, and a well-placed outboard vein raised vertical force by about 22% and force per power by about 7%.</li>
          </ul>
          <p class="kb-src">Source: ${SRC.bb2017}; ${SRC.cf2016}; ${SRC.twist2016}; ${SRC.wing2018}</p>
        </section>
        <section class="kb-panel" data-s="2">
          <p class="kb-kicker">Control and flight results</p>
          <h2>Feedback keeps it upright</h2>
          <ul>
            <li>Without feedback the tailless robot tips over right after take-off. Three sub-micro servos tilt the wing roots to make pitch, roll and yaw moments; a PD controller on the body rates from a three-axis gyroscope holds the hover.</li>
            <li><b>KUBeetle-S</b> tilts the stroke plane and changes the wing twist at the same time, so the servos need only low torque; later work added a model-based PD design with a loop-shaping compensator and system identification from onboard sensors.</li>
          </ul>
          <table class="kb-table">
            <thead><tr><th>Year</th><th>Robot</th><th>Mass</th><th>Result</th></tr></thead>
            <tbody>
              <tr><td>2017</td><td>KUBeetle</td><td>21.4 g</td><td>stable hover at about 30 Hz, 14 s inside a 0.3 m circle</td></tr>
              <tr><td>2019</td><td>KUBeetle-S</td><td>16.4 g</td><td>hover and loiter for about 3 min at about 23 Hz (7.4 V)</td></tr>
              <tr><td>2020</td><td>KUBeetle-S</td><td>15.8 g</td><td>8.8 min hover at about 18 Hz on one 3.7 V cell; lift-to-weight 1.34; 7.5 min with a 2.3 g payload; outdoor flight</td></tr>
              <tr><td>2020–24</td><td>folding-wing robot</td><td>18 g</td><td>flies on after wing collisions; wings deploy and fold by themselves</td></tr>
            </tbody>
          </table>
          <p class="kb-src">Source: ${SRC.bb2017}; ${SRC.s2019}; ${SRC.ral2020}; ${SRC.ctrl2020}; ${SRC.sysid2022}; ${SRC.sci2020}; ${SRC.nat2024}</p>
        </section>
        <section class="kb-panel" data-s="3">
          <p class="kb-kicker">Bio-inspired discoveries</p>
          <h2>What the beetle taught the robot</h2>
          <ul>
            <li><b>Collision recovery</b> (<i>Science</i>, 2020). The hindwing of a rhinoceros beetle has origami-like folds. When the wing hits something in flight, it collapses along the folds and springs back within a single stroke, so the hit is damped and the beetle keeps flying. A robot wing built with the same folds let the flapping robot fly safely after collisions.</li>
            <li><b>Passive wing deployment</b> (<i>Nature</i>, 2024). Beetles raise their hindwings without muscles: opening the hard forewings releases the hindwings like a spring to about 48°, and flapping then lifts them into flight position; after landing the forewings push them back. An 18 g robot with actuator-free, self-deploying wings took off, hovered and landed untethered, and an elastic tendon folds the wings back within about 100 ms.</li>
          </ul>
          <p class="kb-src">Source: ${SRC.sci2020}; ${SRC.nat2024} (preprint: <a href="https://arxiv.org/abs/2407.18180" target="_blank" rel="noopener">arXiv:2407.18180</a>)</p>
        </section>
        <section class="kb-panel" data-s="4">
          <p class="kb-kicker">Toward Mars · link to our MDD-FWMAVES</p>
          <h2>Can a beetle robot fly in thin air?</h2>
          <ul>
            <li>Mars has about 37% of Earth's gravity but only about 1.7% of its air density, so a KUBeetle-S would have to flap about 4.9 times faster (about 113 Hz). CFD-based stability analysis: the hover is unstable on both planets, but disturbances grow much more slowly on Mars, leaving more time for feedback control.</li>
            <li>Tests in a low-pressure chamber (down to 10% of sea-level density) and on a tilting stand for low gravity (down to 0.38 g): the wings beat a little faster for the same voltage, lift fell almost in proportion to density, and the cycle-averaged lift coefficient stayed within 7%. Predicted hover power on Mars: 5.14 W, 66% more than on Earth. The newest study looks at take-off under very low density and low gravity.</li>
            <li>Our NRF Basic Research Laboratory, the <b>Martian Atmospheric Flying Robot Laboratory</b> (Konkuk University + Pusan National University), works toward the same goal. Our lab collaborates with Prof. Hoon Cheol Park's group on flight controller design and flight testing for the KUBeetle.</li>
            <li>Our <b>MDD-FWMAVES</b> uses a KUBeetle-type wing with the same structure as in Choi et al. (2025); each wing is actuated by an independent DC motor through a pinion–spur gear reduction, with extension springs (Choi et al. report a resonance near 20 Hz for their vehicle). The group's design, analysis and flight method is collected in their CRC book.</li>
          </ul>
          <p class="kb-src">Source: ${SRC.ast2024}; ${SRC.aa2024}; ${SRC.bio2025}; ${SRC.aa2026}; ${SRC.choi}; ${SRC.book}; ${SRC.park}</p>
        </section>
      </div>
      <ol class="kb-dots" aria-hidden="true">${'<li></li>'.repeat(N)}</ol>
    </div>`;

  const panels = [...el.querySelectorAll('.kb-panel')];
  const dots = [...el.querySelectorAll('.kb-dots li')];
  let last = -1;
  function update(p) {
    p = clamp(+p || 0, 0, 1);
    let cur = 0;
    for (let i = 0; i < panels.length; i++) {
      const [a, b] = STAGES[i], t = (p - a) / (b - a), f = 0.18;
      let o = 1;
      if (i > 0) o = Math.min(o, clamp(t / f, 0, 1));
      if (i < panels.length - 1) o = Math.min(o, clamp((1 - t) / f, 0, 1));
      if (t < -0.2 || t > 1.2) o = 0;
      panels[i].style.opacity = o.toFixed(3);
      panels[i].style.visibility = o < 0.01 ? 'hidden' : 'visible';
      if (t >= 0 && t <= 1) cur = i;
    }
    if (cur !== last) { last = cur; dots.forEach((d, i) => d.classList.toggle('on', i === cur)); }
  }
  update(0);
  return {
    update,
    resize() {},
    setTheme(theme, bg) { el.dataset.theme = theme || el.dataset.theme; el.dataset.bg = bg || el.dataset.bg; },
    dispose() { el.innerHTML = ''; el.classList.remove('m-kubeetle', 'reduced'); delete el.dataset.theme; delete el.dataset.bg; },
  };
}
