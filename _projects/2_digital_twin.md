---
layout: page
title: Aircraft digital twin with PX4, JSBSim and Unreal Engine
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

**Lab:** KADA lab, Konkuk University · **Advisor:** Prof. Jae-Woo Lee · **Period:** 2022–2025

A digital twin is a simulation model that follows a real aircraft. In this project I built pipelines that connect PX4 flight controllers with the JSBSim flight dynamics model and Unreal Engine for 3D visualisation.

- Pipelines linking PX4 flight controllers with JSBSim and Unreal Engine.
- PX4–JSBSim–Gazebo simulation for multicopter, tiltrotor and fixed-wing aircraft.
- MAVLink multi-vehicle communication over TCP/UDP.
- Unreal Engine visualisation of the digital twin over UDP/TCP.
- Comparison of real UAV responses with the digital-twin models, as a step towards certification readiness.
- Data-driven modelling: spiking neural networks trained with the Adam optimizer for nonlinear system identification.
