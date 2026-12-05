# Captio - Developer Reference

> **Credits:** This project is a fork of [Ditto](https://github.com/jaspervanderee/ditto) by [Jasper van de Ree](https://jaspervanderee.com), released under the MIT License.

---

## Overview

Captio is a Chrome Extension (Manifest V3) that extracts transcripts from course and video platforms entirely in the browser. No data ever leaves the user's machine.

---

## Architecture

```
extension/
├── manifest.json        # MV3 config - permissions, icons, service worker
├── background.js        # Service worker - icon theme switching (dark/light)
├── offscreen.js         # matchMedia bridge for theme detection
├── offscreen.html       # Required host document for the offscreen API
├── content.js           # Extraction engine - platform detection + scrapers
├── popup.html           # Extension popup UI shell
├── popup.js             # Popup logic - triggers extraction, shows status
├── popup.css            # Popup styles - loading/success/error states
├── onboarding.html/js/css  # First-run welcome page
└── icons/               # 16/32/48/128px × light/dark/bg variants
```

### Why an offscreen document?

MV3 service workers have no DOM, so `window.matchMedia` is unavailable in `background.js`. Chrome's Offscreen API provides a hidden document with a real DOM, used here solely to detect the system dark/light theme and relay it back to the service worker via `chrome.runtime.sendMessage`.

---

## Permissions

| Permission | Why |
|---|---|
| `activeTab` | Read the page the user is currently on |
| `scripting` | Inject `content.js` on demand |
| `clipboardWrite` | Copy the extracted transcript |
| `downloads` | Save the transcript as a markdown file without a save dialog |
| `offscreen` | Theme detection via matchMedia |
| `https://player.hotmart.com/*` (optional) | Hotmart embeds load in a cross-origin iframe; the host page can't reach it without this permission |

---

## Extraction Flow

1. User clicks the toolbar icon → `popup.js` runs.
2. `popup.js` injects `content.js` into the active tab (all frames).
3. `content.js` reads `window.location.hostname` and routes to the matching scraper.
4. The scraper returns `{ transcript: string }` or `{ error: string }`.
5. `popup.js` copies the transcript to the clipboard.
6. `popup.js` reads the video and course title from the top frame, builds a markdown file, and saves it to the Downloads folder through `chrome.downloads` (`saveAs: false`, so no dialog). The filename is `<course>_<video>_<date>_<time>.md`; names are slugified and a clash gets a numeric suffix.
7. The popup shows success if either the copy or the save worked, and an error otherwise.

---

## Platform Scrapers

### YouTube (`youtube.com`)

**Method:** DOM scraping with `MutationObserver`.

1. Click the "Show transcript" button (tries three fallback selectors).
2. If a chip/tab bar appears, click the "Transcript" chip.
3. Wait for `transcript-segment-view-model` elements (new 2025+ layout) or `ytd-transcript-segment-renderer` (legacy).
4. Observer disconnects once segments are found, or times out after 10 s.

### Udemy (`udemy.com`)

**Method:** DOM scraping.

1. Find `button[data-purpose="transcript-toggle"]`.
2. Click it if the panel is not already open (`aria-expanded !== "true"`).
3. After 400 ms render wait, collect all `[data-purpose="cue-text"]` text nodes.
4. Retries once after another 500 ms if the first pass returns nothing.

**Requirement:** The video must have captions available in the Udemy player.

### Coursera (`coursera.org`)

**Method:** VTT fetch (primary) → sidebar DOM (fallback).

1. Find `<track kind="captions">` on the page, prefer `srclang="en"`.
2. Fetch the VTT file, parse cues, strip timestamps and formatting tags.
3. If no track or fetch fails, look for `.rc-Transcript` or `[data-testid="transcript-panel"]`.

### Rumble (`rumble.com`) / Vimeo (`vimeo.com`)

**Method:** Direct VTT fetch from `<track>` elements inside `<video>`.

Prefer English (`srclang="en"`), fall back to the first available track. Fetch the URL, parse with the shared VTT parser.

### Hotmart (`player.hotmart.com`)

**Method:** HLS subtitle extraction.

1. Parse `#__NEXT_DATA__` JSON for `mediaCode` and `mediaAssets`.
2. Fetch the master `.m3u8` playlist, locate `#EXT-X-MEDIA` subtitle renditions.
3. Prefer English; fall back to the `DEFAULT=YES` rendition, then first available.
4. Fetch all segment `.vtt` files in parallel, deduplicate adjacent duplicate cues, join.

**Note:** This scraper runs inside the cross-origin `player.hotmart.com` iframe frame, which requires the optional host permission.

### Wistia (Kajabi, Teachable, custom sites)

**Method:** Four-tier fallback chain.

1. **JSON-LD scan** - Parse all `<script type="application/ld+json">` blocks; look for a `transcript` or `description` field on the video object matching the active video's hashed ID.
2. **Direct VTT** - Fetch `https://fast.wistia.com/embed/captions/{id}.vtt`.
3. **DOM overlay** - Query `.w-transcript-line`, `.w-transcript-cue`.
4. **Shadow DOM** - Walk shadow roots on Wistia container elements.

**Active video detection:** When multiple Wistia embeds are on the page, the scraper scores each by visible area ratio + proximity to the viewport centre, and picks the highest scorer.

### Generic (Circle.so, Teachable non-Wistia, others)

**Method:** Heuristic timestamp-density scan.

1. Check whether a transcript container is already visible. Candidates are scored by the number of timestamp patterns (`\d{1,2}:\d{2}`) they contain; the highest scorer wins if it has ≥ 3 timestamps.
2. If nothing found, search for a button whose text/aria-label matches `show transcript`, `view transcript`, `open transcript`, or `transcript`. Click it and re-scan after 1 s.

---

## Text Processing Pipeline

All scrapers pass raw text through the same pipeline before returning:

```
removeTimestamps()   →  strip \b\d{0,2}:?\d{1,2}:\d{2}\b matches
cleanText()          →  collapse whitespace and newlines to single spaces
formatIntoParagraphs()  →  split on sentence-ending punctuation, group 5 sentences per paragraph
```

Minimum output length is 50 characters; shorter results are treated as failures.

---

## VTT Parser

`parseVTTCues(vttContent)` is the shared parser used by Coursera, Rumble, Vimeo, and Hotmart.

It skips:
- `WEBVTT` headers and `NOTE` / `STYLE` / `REGION` / `X-TIMESTAMP-MAP` metadata blocks
- Timestamp lines (`HH:MM:SS.mmm --> HH:MM:SS.mmm`)
- Cue identifiers (short alphanumeric tokens preceding timestamps)
- VTT inline tags (`<c>`, `<v Speaker>`, etc.)
- HTML entities (`&nbsp;`, `&amp;`, `&lt;`, `&gt;`)

The Hotmart scraper also deduplicates adjacent identical cues across HLS segments.

---

## Popup State Machine

The popup has four CSS states driven by `setStatus(message, type)`:

| State class | Trigger | Icon |
|---|---|---|
| `loading` | Extraction in progress | Spinning arc |
| `success` | Transcript copied | Animated checkmark |
| `error` | No transcript / clipboard fail | Shaking X |
| `permission` | Hotmart iframe detected, no permission | Allow button + instruction |

Status updates mid-extraction (e.g. `"Fetching Subtitles..."`) are sent from `content.js` via `chrome.runtime.sendMessage({ type: 'STATUS_UPDATE' })`.

---

## Adding a New Platform Scraper

1. Write an `async function scrapeMyPlatform()` that returns `{ transcript }` or `{ error }`.
2. Call `processText(rawText)` before resolving - it handles cleanup and paragraph formatting.
3. Add a hostname branch in the `extract()` function at the bottom of `content.js`.
4. Test on a video that has captions; also test on one that doesn't (verify the error message).

---

## Loading the Extension Locally

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** → select the `extension/` folder.
4. After any file edit, click **Reload** on the extension card.

No build step. No dependencies. No package manager.

---

## License & Attribution

MIT License. Original project: **Ditto** by Jasper van de Ree - [github.com/jaspervanderee/ditto](https://github.com/jaspervanderee/ditto).
