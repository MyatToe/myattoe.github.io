---
layout: page
permalink: /preview-3d/
title: 3D preview
description: Local preview of the 3D vehicle block.
nav: false
sitemap: false
noindex: true
---

{% comment %}
  Local preview only. This page is built only while `fwmav_3d: true` in _config.yml
  (_plugins/fwmav3d_gate.rb removes it otherwise). It is not in the menu or the sitemap and asks
  search engines not to index it.
{% endcomment %}

{% include fwmav3d.liquid %}
