---
layout: page
title: Aircraft digital twin for flight control and simulation
description: Linking real flight controllers with simulation and 3D visualisation (2022–2025, KADA lab)
img: assets/img/projects/digital-twin.svg
importance: 2
category: earlier
related_publications: false
---

<!--
  Thumbnail: animated SVG (see assets/img/projects/). To use a GIF, put it in assets/img/projects/
  and change "img:" above. For a short MP4 on this page, add for example:
  {% raw %}{% include video.liquid path="assets/video/NAME.mp4" class="img-fluid rounded z-depth-1" autoplay=true loop=true muted=true controls=false %}{% endraw %}
  Only add photos, plots or videos of lab work after the lab gives permission.
-->

**Lab:** Konkuk Aerospace Design Airworthiness Institute (KADA), Konkuk University · **Advisor:** Prof. Jae-Woo Lee · **Period:** 2022–2025

A digital twin is a simulation model that follows a real aircraft. In this project I built pipelines that connect real flight controllers with a flight dynamics simulation and Unreal Engine for 3D visualisation.

- Pipelines linking flight controllers with flight dynamics simulation and Unreal Engine visualisation.
- Flight dynamics simulation for multicopter, tiltrotor and fixed-wing aircraft.
- MAVLink multi-vehicle communication over TCP/UDP.
- Unreal Engine visualisation of the digital twin over UDP/TCP (details below).

**Unreal Engine visualisation**

I developed the real-time 3D visualisation of the vehicle digital twin (VDT) in Unreal Engine:

- **Environment:** a Seoul city map with real vertiports and the flight corridors between them.
- **Vehicle:** a KP-2 tiltrotor UAM model whose 6-DOF motion, control surfaces, rotor RPM and tilt-rotor angle are animated in real time from the flight dynamics model and the flight control system.
- **Cockpit and flight data:** airspeed indicator, attitude indicator, altimeter, vertical speed indicator, rotor RPMs, attitude, throttle, tilt angle, rate of climb and flight time.
- **Cameras:** main chase camera plus top view and front/side views.
- **Communication:** UDP/TCP links from the simulation to Unreal Engine; in the cloud-in-the-loop setup, data from multiple aircraft are sent to an Advanced Air Mobility hub.
- **Wind conditions:** flight simulations under steady wind were visualised and compared (KSAS 2025).
- Comparison of real UAV responses with the digital-twin models, as a step towards certification readiness.
- Data-driven modelling: spiking neural networks trained with the Adam optimizer for nonlinear system identification.
