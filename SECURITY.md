# Security Policy

## Reporting a Vulnerability

If you find a security vulnerability in Captio, please do **not** open a public GitHub issue.

Instead, report it privately via [GitHub Security Advisories](https://github.com/deenuy/captio/security/advisories/new).

Include:
- A description of the vulnerability
- Steps to reproduce
- Potential impact
- Chrome version and OS

You will receive a response within 72 hours.

## Scope

Captio is a browser extension that runs entirely locally. It does not operate a backend server. The main attack surfaces are:

- DOM-based XSS via transcript content injected into the popup
- Unsafe `fetch()` targets derived from page content
- Chrome extension message passing between content scripts and the service worker

## Supported Versions

Only the latest release receives security fixes.
