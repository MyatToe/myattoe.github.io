---
layout: page
title: FWMAV hover control and system identification
description: Embedded flight control for flapping-wing micro air vehicles, including the KUBeetle collaboration (2025–present, CSRL)
img: assets/img/projects/fwmav-hover.svg
importance: 1
category: current
related_publications: false
---

<!--
  Thumbnail: animated SVG (see assets/img/projects/). To use a GIF, put it in assets/img/projects/
  and change "img:" above. For a short MP4 on this page, add for example:
  {% raw %}{% include video.liquid path="assets/video/NAME.mp4" class="img-fluid rounded z-depth-1" autoplay=true loop=true muted=true controls=false %}{% endraw %}
  Only add photos, plots or videos of lab work after the lab gives permission.
-->

**Lab:** Control System Research Lab (CSRL), Konkuk University · **Advisor:** [Prof. Taesam Kang](https://sciprofiles.com/profile/2037377) · **Period:** 2025–present

Flapping-wing micro air vehicles (FWMAVs) make lift and control forces with wings that beat back and forth many times per second. The forces change during every stroke, so stable hover needs fast, careful control. In this project I work on hover control for an FWMAV, from the flight firmware to flight tests.

**What I work on**

- **Flight firmware:** STM32 flight software that runs the control loop at 500 Hz, with IMU-based attitude estimation.
- **Control design:** LQR / LQI and PD controllers for attitude and hover.
- **Force and moment measurement:** load-cell tests (ATI Nano17) to measure thrust and control moments.
- **Mechanism tests:** tests of a yaw-bias mechanism.
- **Flight tests:** string flight tests and hand-release flight tests.
- **System identification:** a framework that builds dynamic models from flight and load-cell data.

**NRF Basic Research Laboratory**

Our lab is part of the National Research Foundation of Korea (NRF) Basic Research Laboratory program, the **Martian Atmospheric Flying Robot Laboratory** (화성 대기 비행 로봇 연구실), a joint laboratory of Konkuk University and Pusan National University. Flapping-wing flight in thin, Mars-like atmospheres is one motivation for this work.

**Collaboration: KUBeetle flight controller**

Our lab collaborates with [Prof. Hoon Cheol Park](https://pure.konkuk.ac.kr/en/persons/hoon-cheol-park/)'s group (Department of Aerospace and Mobility Engineering, Konkuk University) on the **KUBeetle**, an insect-like, tailless flapping-wing robot. I work on **flight controller design** and **flight testing** for the KUBeetle.

This page describes the work at a high level only. Results, data and videos will be added after publication and with permission from the lab.
