# Contributing to Captio

Thanks for your interest. Contributions are welcome — bug fixes, new platform scrapers, and documentation improvements.

## Getting started

1. Fork the repo and clone it locally.
2. Load the `extension/` folder as an unpacked extension in Chrome (`chrome://extensions` → Developer mode → Load unpacked).
3. Make your changes — no build step required.
4. Reload the extension card after each edit.

## Adding a new platform scraper

1. Write an `async function scrapeMyPlatform()` in `extension/content.js` that returns `{ transcript: string }` or `{ error: string }`.
2. Call `processText(rawText)` before returning — it removes timestamps and formats paragraphs.
3. Add a hostname branch in the `extract()` router at the bottom of `content.js`.
4. Test on a video with captions and one without.

See [`docs/DEVELOPER.md`](docs/DEVELOPER.md) for the full architecture reference.

## Pull request checklist

- [ ] Tested on the target platform with captions enabled
- [ ] Tested the error path (video with no captions)
- [ ] No new external network requests beyond what the scraper needs
- [ ] No new permissions added to `manifest.json` without discussion

## Reporting bugs

Open an issue with:
- The platform and URL (or a description if the page is behind a login)
- What happened vs. what you expected
- Chrome version

## Code style

- No build tools, no frameworks, no TypeScript
- Prefer clear variable names over comments that explain what code does
- Keep comments for non-obvious *why* only
