---
layout: page
permalink: /contact/
title: contact
description: Questions about my research, collaboration or opportunities — send me a message.
nav: true
nav_order: 6
---

{% comment %}
  Security notes (not rendered):
  - The Web3Forms access key is a public, send-only key: it can only submit messages to the
    inbox registered for it at web3forms.com, never read them. Keeping it in the HTML is by design.
  - Nothing the visitor types is echoed back into the page; the status text is fixed strings only.
  - Spam: honeypot checkbox (botcheck) + maxlength limits below. Web3Forms also rate-limits
    submissions per key. For stronger protection enable hCaptcha in the Web3Forms dashboard and add
      <div class="h-captcha" data-captcha="true"></div>
      <script src="https://web3forms.com/client/script.js" async defer></script>
    then allow https://web3forms.com, https://hcaptcha.com and https://*.hcaptcha.com in script-src,
    frame-src, style-src and connect-src of the CSP in _includes/head.liquid.
{% endcomment %}
{% assign key = site.contact_form.web3forms_access_key %}
{% if key and key != '' %}
<form class="contact-form" id="contact-form" action="https://api.web3forms.com/submit" method="POST">
  <input type="hidden" name="access_key" value="{{ key }}">
  <!-- Email you receive: Subject = "[myattoe.github.io] <Title>", From name = "myattoe.github.io", Reply-To = sender's email.
       Body lists: Source, Name, Email, Title, Topic, Message. -->
  <input type="hidden" name="subject" id="cf-subject" value="[myattoe.github.io] New message">
  <input type="hidden" name="from_name" value="myattoe.github.io">
  <input type="hidden" name="source" value="Contact form on https://myattoe.github.io/contact/">
  <input type="checkbox" name="botcheck" style="display:none" tabindex="-1" autocomplete="off">
  <label for="cf-name">Name</label>
  <input id="cf-name" type="text" name="name" required maxlength="100" autocomplete="name">
  <label for="cf-email">Your email</label>
  <input id="cf-email" type="email" name="email" required maxlength="200" autocomplete="email">
  <label for="cf-title">Title</label>
  <input id="cf-title" type="text" name="title" required maxlength="150" placeholder="e.g. Question about your FWMAV hover control paper">
  <label for="cf-topic">Topic</label>
  <select id="cf-topic" name="topic">
    <option>Research collaboration</option>
    <option>Postdoc / position</option>
    <option>Industry opportunity</option>
    <option>Question about a paper</option>
    <option>Other</option>
  </select>
  <label for="cf-msg">Message</label>
  <textarea id="cf-msg" name="message" rows="7" required maxlength="5000"></textarea>
  <label class="consent"><input type="checkbox" required> I agree that my name, email, title and message are sent by email to Myat Toe for a reply. They are not stored on this website.</label>
  <button type="submit" class="btn">Send message</button>
  <p class="cf-status small" role="status" aria-live="polite"></p>
</form>
<script>
(function () {
  var f = document.getElementById('contact-form'); if (!f) return;
  var title = document.getElementById('cf-title'), subj = document.getElementById('cf-subject'), status = f.querySelector('.cf-status');
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    subj.value = '[myattoe.github.io] ' + (title.value || 'New message');
    status.textContent = 'Sending…';
    fetch(f.action, { method: 'POST', headers: { 'Accept': 'application/json' }, body: new FormData(f) })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d.success) { f.reset(); status.textContent = 'Thank you, your message was sent. I will reply by email.'; } else { status.textContent = 'Sorry, sending failed. Please try again later.'; } })
      .catch(function () { status.textContent = 'Sorry, sending failed. Please check your connection and try again.'; });
  });
})();
</script>
{% else %}
<p>The contact form will be available soon. Until then, please use the email icon on the <a href="{{ '/' | relative_url }}">about</a> page.</p>
{% endif %}

<style>
.contact-form { display: grid; gap: 0.5rem; max-width: 40rem; }
.contact-form input[type=text], .contact-form input[type=email], .contact-form select, .contact-form textarea {
  width: 100%; padding: 0.55rem 0.7rem; border: 1px solid var(--global-divider-color); border-radius: 8px;
  background: var(--global-bg-color); color: var(--global-text-color); font: inherit; }
.contact-form .consent { font-size: 0.85rem; display: flex; gap: 0.5rem; align-items: flex-start; }
.contact-form .btn { justify-self: start; background: var(--global-theme-color); color: #fff; border: 0; border-radius: 8px; padding: 0.55rem 1.2rem; }
.visitors-row { display: flex; flex-wrap: wrap; gap: 1.5rem; align-items: flex-start; }
</style>
