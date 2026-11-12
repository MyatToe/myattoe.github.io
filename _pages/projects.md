---
layout: page
title: projects
permalink: /projects/
description: Research projects, from my current PhD work to earlier studies.
nav: true
nav_order: 3
display_categories: [current, earlier, other]
horizontal: false
---

<!--
  Card hover effect. Thumbnails are animated SVGs in assets/img/projects/.
  To use a GIF instead, put it in assets/img/projects/ and change "img:" in the project file.
-->
<style>
  .projects .card img { transition: transform 0.35s ease, filter 0.35s ease; filter: saturate(0.85); }
  .projects .card:hover img, .projects a:focus .card img { transform: scale(1.04); filter: saturate(1.1); }
  .projects .card { overflow: hidden; }
  {% if site.fwmav_3d %}.projects .card img[height] { height: auto; } /* the still picture of the 3D model has width/height attributes: keep its shape */{% endif %}
  @media (prefers-reduced-motion: reduce) {
    .projects .card img { transition: none; }
    .projects .card:hover img, .projects a:focus .card img { transform: none; }
  }
</style>

<!-- pages/projects.md -->
<div class="projects">
{% if site.enable_project_categories and page.display_categories %}
  <!-- Display categorized projects -->
  {% for category in page.display_categories %}
  <a id="{{ category }}" href=".#{{ category }}">
    <h2 class="category">{{ category }}</h2>
  </a>
  {% assign categorized_projects = site.projects | where: "category", category %}
  {% assign sorted_projects = categorized_projects | sort: "importance" %}
  <!-- Generate cards for each project -->
  {% if page.horizontal %}
  <div class="container">
    <div class="row row-cols-1 row-cols-md-2">
    {% for project in sorted_projects %}
      {% include projects_horizontal.liquid %}
    {% endfor %}
    </div>
  </div>
  {% else %}
  <div class="row row-cols-1 row-cols-md-3">
    {% for project in sorted_projects %}
      {% include projects.liquid %}
    {% endfor %}
  </div>
  {% endif %}
  {% endfor %}

{% else %}

<!-- Display projects without categories -->

{% assign sorted_projects = site.projects | sort: "importance" %}

  <!-- Generate cards for each project -->

{% if page.horizontal %}

  <div class="container">
    <div class="row row-cols-1 row-cols-md-2">
    {% for project in sorted_projects %}
      {% include projects_horizontal.liquid %}
    {% endfor %}
    </div>
  </div>
  {% else %}
  <div class="row row-cols-1 row-cols-md-3">
    {% for project in sorted_projects %}
      {% include projects.liquid %}
    {% endfor %}
  </div>
  {% endif %}
{% endif %}
</div>
