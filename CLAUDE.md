# Captio - Claude Code Rules

## CSS conventions

Never add inline `<style>` blocks to HTML files. Always extract CSS to a separate `.css` file and link it in `<head>`.

Existing CSS files:
- `landing.css` - Core styles shared across all pages
- `udemy.css` - Platform page styles (hero eyebrow, breadcrumbs, etc.)
- `teachable.css` - Teachable-specific overrides
- `hub.css` - Platform hub/directory page styles
- `compare.css` - Comparison page styles
- `privacy.css` - Privacy page styles
- `onboarding.css` - Onboarding page styles
- `popup.css` - Extension popup styles

## General

- No em dashes in any output
- No hardcoded numbers that go stale
- No build tools, no frameworks, no TypeScript in the extension
