# Security policy

This repository holds the source of a personal academic website (static HTML built with Jekyll and served by GitHub Pages). It stores no visitor data and runs no server-side code.

## Reporting a vulnerability

If you find a security or privacy problem in the site (for example an exposed key, a cross-site scripting vector, a broken Content-Security-Policy, or personal data that should not be public), please report it privately:

1. Preferred: use the contact form at <https://myattoe.github.io/contact/> (choose the topic "Other" and start the title with `Security:`).
2. Alternatively, open a GitHub private vulnerability report on this repository if the feature is enabled, or use the email icon on the home page.

Please do not open a public issue for security problems.

What to include: the page URL, what you observed, and how to reproduce it. You can expect an acknowledgement within a week; fixes for anything that exposes personal data or allows script injection are prioritised.

## Scope

In scope: everything served from `myattoe.github.io`, this repository's GitHub Actions workflow, and the contact form integration (Web3Forms).

Out of scope: the third-party services themselves (GitHub Pages, jsDelivr, Google Fonts, Web3Forms, GoatCounter, ClustrMaps, RevolverMaps). Please report issues in those services to their maintainers.

## Hardening in place

- Content-Security-Policy and Referrer-Policy via `<meta>` tags (`_includes/head.liquid`); inline scripts are hash-allowed by `_plugins/csp_inline_hashes.rb`.
- All third-party libraries are version-pinned on jsDelivr with Subresource Integrity hashes (`third_party_libraries` in `_config.yml`).
- External links open with `rel="noopener noreferrer"`.
- GitHub Actions use least-privilege permissions and are pinned to commit SHAs; Dependabot watches actions and Ruby gems.
- The contact form posts directly to Web3Forms with a public, send-only access key, a honeypot field and client-side length limits; nothing is stored on this site.
