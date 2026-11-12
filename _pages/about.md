---
layout: about
title: about
permalink: /
subtitle: PhD Candidate, Aerospace Information Engineering · <a href='https://www.konkuk.ac.kr/'>Konkuk University</a>, Seoul

# Profile photo: assets/img/prof_pic.jpg (metadata removed).
profile:
  align: right
  image: prof_pic.jpg
  image_alt: Portrait photo of Myat Toe
  image_circular: false
  more_info: >
    <p>Control System Research Lab (CSRL)</p>
    <p>Konkuk University, Seoul</p>

selected_papers: true # shows papers marked selected={true} in _bibliography/papers.bib
social: true # shows the links from _data/socials.yml at the bottom of the page

announcements:
  enabled: true # shows the items in the _news folder
  scrollable: true
  limit: 5

latest_posts:
  enabled: true
  scrollable: true
  limit: 3
---

<!--
  Top of the page: the 3D view of the vehicle (_includes/fwmav3d.liquid) while `fwmav_3d: true` in _config.yml,
  otherwise the animated drawing below (front view; pure inline SVG + CSS, no JavaScript).
  The drawing's colours follow the theme through --global-text-color / --global-theme-color, so it works in
  light and dark mode. Its animation stops when the visitor asks for reduced motion.
-->
<style>
  /* The photo is square (600 x 600): reserve its space before it loads, so the text below does not jump. */
  .profile img { aspect-ratio: 1 / 1; }
  .fwmav-hero { display: flex; flex-direction: column; align-items: center; margin: 0.5rem 0 1.5rem; color: var(--global-text-color, #333); }
  .fwmav-hero svg { width: 100%; max-width: 300px; height: auto; overflow: visible; }
  .fwmav-hero .accent { fill: var(--global-theme-color, #2c6cb0); }
  .fwmav-hero .ink { stroke: currentColor; }
  .fwmav-hero .wing { fill: var(--global-theme-color, #2c6cb0); fill-opacity: 0.22; stroke: currentColor; stroke-width: 1.4; stroke-linejoin: round; transform-box: fill-box; }
  .fwmav-hero .wing-l { transform-origin: 100% 55%; animation: fwmav-flap-l 0.42s ease-in-out infinite alternate; }
  .fwmav-hero .wing-r { transform-origin: 0% 55%; animation: fwmav-flap-r 0.42s ease-in-out infinite alternate; }
  .fwmav-hero .craft { animation: fwmav-bob 2.8s ease-in-out infinite alternate; }
  .fwmav-hero .shadow { fill: currentColor; opacity: 0.18; transform-box: fill-box; transform-origin: 50% 50%; animation: fwmav-shadow 2.8s ease-in-out infinite alternate; }
  .fwmav-hero .flow { stroke: var(--global-theme-color, #2c6cb0); stroke-width: 1.6; stroke-linecap: round; stroke-dasharray: 4 9; opacity: 0.55; animation: fwmav-flow 0.9s linear infinite; }
  .fwmav-hero figcaption { font-size: 0.8rem; opacity: 0.7; margin-top: 0.25rem; }
  @keyframes fwmav-flap-l { from { transform: rotate(-30deg); } to { transform: rotate(24deg); } }
  @keyframes fwmav-flap-r { from { transform: rotate(30deg); } to { transform: rotate(-24deg); } }
  @keyframes fwmav-bob { from { transform: translateY(0); } to { transform: translateY(-7px); } }
  @keyframes fwmav-shadow { from { transform: scaleX(1); opacity: 0.2; } to { transform: scaleX(0.82); opacity: 0.1; } }
  @keyframes fwmav-flow { to { stroke-dashoffset: -26; } }
  /* Phones: the profile photo is a full-width float there, so the drawing must start below it (not beside it). */
  @media (max-width: 575.98px) { .fwmav-hero { clear: both; width: 100%; } }
  @media (prefers-reduced-motion: reduce) {
    .fwmav-hero .wing, .fwmav-hero .craft, .fwmav-hero .shadow, .fwmav-hero .flow { animation: none; }
  }
</style>
{% if site.fwmav_3d %}
<style>
  /* 3D view: fills the space beside the floated photo (its own formatting context, so it never slides under the photo). */
  .fwmav3d.home-3d { display: flow-root; width: auto; margin: 0.5rem auto 1.25rem; --fwmav3d-max-width: 520px; }
  /* Phones: the profile photo is a full-width float there, so the 3D view must start below it (not beside it). */
  @media (max-width: 575.98px) { .fwmav3d.home-3d { clear: both; width: 100%; } }
</style>
{% include fwmav3d.liquid class="home-3d" sizes="(min-width: 800px) 520px, (min-width: 576px) 66vw, 95vw" %}
{% else %}
<figure class="fwmav-hero" aria-label="Animated drawing of a small flapping-wing micro air vehicle in hover">
<svg viewBox="0 0 240 170" role="img" xmlns="http://www.w3.org/2000/svg">
<title>Flapping-wing micro air vehicle in hover (illustration)</title>
<ellipse class="shadow" cx="120" cy="160" rx="34" ry="4"/>
<g class="craft">
<line class="flow" x1="92" y1="104" x2="88" y2="146"/>
<line class="flow" x1="120" y1="118" x2="120" y2="150" style="animation-delay:-0.3s"/>
<line class="flow" x1="148" y1="104" x2="152" y2="146" style="animation-delay:-0.6s"/>
<path class="wing wing-l" d="M114 52 L30 34 Q20 52 36 74 L114 64 Z"/>
<path class="wing wing-r" d="M126 52 L210 34 Q220 52 204 74 L126 64 Z"/>
<line class="ink" x1="120" y1="96" x2="120" y2="114" stroke-width="2" stroke-linecap="round"/>
<line class="ink" x1="106" y1="114" x2="134" y2="114" stroke-width="2.4" stroke-linecap="round"/>
<rect class="accent" x="112" y="44" width="16" height="54" rx="8"/>
<circle cx="120" cy="58" r="3" fill="var(--global-bg-color, #fff)"/>
<rect x="115" y="72" width="10" height="14" rx="2" fill="var(--global-bg-color, #fff)" opacity="0.55"/>
</g>
</svg>
<figcaption>A flapping-wing micro air vehicle in hover (illustration)</figcaption>
</figure>
{% endif %}

I am a PhD candidate in Aerospace Information Engineering at Konkuk University in Seoul (2022–present). I work in the **Control System Research Lab (CSRL)** with my advisor, [Prof. Taesam Kang](https://sciprofiles.com/profile/2037377) and co-supervisor [Prof. Jungkeun Park](https://aeroeng.konkuk.ac.kr/aeroeng/11837/subview.do). My research is embedded control for the unsteady flight dynamics of **flapping-wing micro air vehicles (FWMAVs)**, with a vehicle of about 20 g: hover control, system identification from flight and force/torque-sensor data, embedded flight firmware, inertial measurement unit (IMU) attitude estimation and flight testing. Our lab is part of the National Research Foundation of Korea (NRF) **Basic Research Laboratory** program, the **Martian Atmospheric Flying Robot Laboratory** (화성 대기 비행 로봇 연구실), a joint laboratory of Konkuk University and Pusan National University. Our lab also collaborates with [Prof. Hoon Cheol Park](https://pure.konkuk.ac.kr/en/persons/hoon-cheol-park/)'s group on flight controller design and flight testing for the **KUBeetle**, an insect-like flapping-wing robot. Outside my PhD research, I collaborate with [Prof. KeeHyun Shin](https://www.konkuk.ac.kr/en/14567/subview.do?enc=Zm5jdDF8QEB8JTJGcHJvZkluZm8lMkZlbiUyRjM5NyUyRjIxOTIwMTg2JTJGdmlldy5kbyUzRnNyY2hDdGdyJTNEJTI2) (Professor Emeritus, Konkuk University; CEO of [TOBA Co., Ltd.](http://toba.kr/)) on the **design of flat cables**. From 2022 to 2025 I worked at Konkuk University on **UAM technology**: tiltrotor flight dynamics and control, flight controller development, flight dynamics simulation, flight testing, aircraft digital twins and systems engineering. Before my PhD, I studied Systems and Control Engineering (M.Tech) at IIT Bombay, where my thesis was on sliding-mode tracking control for non-minimum-phase systems.

**Research interests**

- **UAM technology**: tiltrotor flight dynamics and control
- Flight dynamics, flight controller design and flight dynamics simulation (SITL/HILS)
- Flight testing and systems engineering for aircraft development
- Vehicle digital twins and real-time 3D visualisation (Unreal Engine)
- Flight control: LQR, sliding-mode, model predictive control (MPC) and PID control
- System identification from flight and force/torque-sensor data
- Insect-like flapping-wing robots (KUBeetle): flight controller design and flight testing
- Embedded flight firmware and inertial measurement unit (IMU) attitude estimation
- Physics-informed AI models of flight dynamics
- Design optimization

<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Person",
  "name": "Myat Toe",
  "url": "https://myattoe.github.io/",
  "image": "https://myattoe.github.io/assets/img/prof_pic.jpg",
  "jobTitle": "PhD Candidate, Aerospace Information Engineering",
  "affiliation": {
    "@type": "CollegeOrUniversity",
    "name": "Konkuk University",
    "url": "https://www.konkuk.ac.kr/"
  },
  "memberOf": {
    "@type": "Organization",
    "name": "Control System Research Lab (CSRL), Konkuk University"
  },
  "alumniOf": [
    {
      "@type": "CollegeOrUniversity",
      "name": "Indian Institute of Technology Bombay"
    },
    {
      "@type": "CollegeOrUniversity",
      "name": "Thanlyin Technological University"
    }
  ],
  "knowsAbout": [
    "flight control",
    "system identification",
    "flapping-wing micro air vehicles",
    "UAM tiltrotor flight dynamics",
    "vehicle digital twins",
    "sliding mode control",
    "LQR control"
  ],
  "sameAs": [
    "https://orcid.org/0000-0002-2882-3151",
    "https://scholar.google.com/citations?user=aAn1jggAAAAJ",
    "https://github.com/MyatToe",
    "https://www.linkedin.com/in/myattoe"
  ]
}
</script>

{% include visitors.liquid %}
