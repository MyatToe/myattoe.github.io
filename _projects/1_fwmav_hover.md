---
layout: page
title: FWMAV hover control and system identification
description: Embedded flight control for flapping-wing micro air vehicles, including the KUBeetle collaboration (2025–present, CSRL)
img: assets/img/projects/fwmav-hover.svg
img_alt: Drawing of a flapping-wing micro air vehicle in hover
# While `fwmav_3d: true` in _config.yml the card shows this still picture of the 3D model instead of the drawing above.
img_3d: assets/fwmav3d/card-800.webp
img_3d_alt: "3D model of the flapping-wing vehicle: a carbon frame with two membrane wings"
importance: 1
category: current
related_publications: false
---

{% if site.fwmav_3d %}
<style>.fwmav3d.project-3d { --fwmav3d-max-width: 640px; margin-bottom: 1.25rem; }</style>
{% include fwmav3d.liquid class="project-3d" sizes="(min-width: 700px) 640px, 95vw" %}
{% endif %}
{% include fwmav_pages_links.liquid label="See more" class="project-more" %}

**Lab:** Control System Research Lab (CSRL), Konkuk University · **Advisor:** [Prof. Taesam Kang](https://sciprofiles.com/profile/2037377) · **Co-supervisor:** [Prof. Jungkeun Park](https://aeroeng.konkuk.ac.kr/aeroeng/11837/subview.do) · **Period:** 2025–present

Micro air vehicles (MAVs) typically weigh less than 100 g. Our vehicle is a **motor-directly-driven flapping-wing MAV with extension springs (MDD-FWMAVES)** of **about 20 g**: each wing is actuated by an independent DC motor through a pinion–spur gear reduction, and linear extension springs together with the wing form a resonant system, so the motors need less power. For the published vehicle, Choi et al. (*Biomimetics* 2025, 10(10):686) report a resonance near 20 Hz. It uses a carbon frame and KUBeetle-type wings with the same structure as in ([Choi et al., *Biomimetics*, 2025](https://doi.org/10.3390/biomimetics10100686)). Flapping-wing micro air vehicles (FWMAVs) make lift and control forces with wings that beat back and forth many times per second. The forces change during every stroke, so stable hover needs fast, careful control. In this project I work on hover control for an FWMAV, from the flight firmware to flight tests.

**What I work on**

- **Flight firmware:** embedded flight software on a microcontroller, with attitude estimation using an inertial measurement unit (IMU).
- **Control design:** LQR / LQI and PD controllers for attitude and hover.
- **Force and moment measurement:** six-axis force/torque sensor (load cell) tests to measure thrust and control moments.
- **Mechanism tests:** tests of a yaw-bias mechanism.
- **Flight tests:** string flight tests and hand-release flight tests.
- **System identification:** a framework that builds dynamic models from flight and force/torque-sensor data.

**NRF Basic Research Laboratory**

Our lab is part of the National Research Foundation of Korea (NRF) Basic Research Laboratory program, the **Martian Atmospheric Flying Robot Laboratory** (화성 대기 비행 로봇 연구실), a joint laboratory of Konkuk University and Pusan National University. Flapping-wing flight in thin, Mars-like atmospheres is one motivation for this work.

**Collaboration: KUBeetle flight controller**

Our lab collaborates with [Prof. Hoon Cheol Park](https://pure.konkuk.ac.kr/en/persons/hoon-cheol-park/)'s group (Department of Aerospace and Mobility Engineering, Konkuk University) on the **KUBeetle**, an insect-like, tailless flapping-wing robot. I work on **flight controller design** and **flight testing** for the KUBeetle.

This page describes the work at a high level only. Results, data and videos will be added after publication and with permission from the lab.
