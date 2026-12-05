# Captio

[![CodeQL](https://github.com/deenuy/captio/actions/workflows/codeql.yml/badge.svg)](https://github.com/deenuy/captio/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![GitHub release](https://img.shields.io/github/v/release/deenuy/captio)](https://github.com/deenuy/captio/releases)
[![Last commit](https://img.shields.io/github/last-commit/deenuy/captio)](https://github.com/deenuy/captio/commits/main)

**Privacy-first, 100% local transcript extractor.** Captio is a Chrome Extension that extracts transcripts from YouTube and major course platforms instantly - processing everything on your machine. No cloud, no accounts, no data harvesting.

> Built on top of [Ditto](https://github.com/jaspervanderee/ditto) by Jasper van de Ree (MIT License).

---

## Supported Platforms

YouTube, Udemy, Coursera, Vimeo, Rumble, Hotmart, Wistia, Kajabi, Teachable, Circle.so, and any platform with a "Show Transcript" button.

---

## What it is

Captio is a Chrome/Brave extension that extracts transcripts from course pages including Udemy, YouTube, Coursera, Vimeo, Hotmart, Wistia, and Rumble - all locally, no external servers.

---

## Installation

**Step 1** - Open the Chrome/Brave extensions page:
```
chrome://extensions
```

**Step 2** - Load the extension:
- Enable **Developer mode** (toggle, top right)
- Click **Load unpacked**
- Select the `extension/` folder from this repo

No `npm install`, no build step. Pure JS with no dependencies.

---

## How to use on Udemy

1. Open a Udemy course video in Chrome
2. Click the **Captio** icon in your toolbar
3. The transcript is copied to your clipboard automatically

> The video must have captions enabled in the Udemy player (CC button) for Captio to find the transcript.

---

## Usage

Navigate to any supported video page and click the Captio icon. The transcript is copied to your clipboard automatically - timestamps removed, formatted into clean paragraphs.

The same transcript is also saved to your Downloads folder as a markdown file, with no save dialog. The file is named after the course and video, followed by the date and time of capture:

```
<course>_<video>_<YYYY-MM-DD>_<HH-MM-SS>.md
```

---

## How It Works

Captio uses a heuristic engine that detects the best extraction method per platform:

| Method | Platforms |
|---|---|
| DOM scraping | YouTube, Udemy |
| VTT fetch from `<track>` | Coursera, Rumble, Vimeo |
| HLS subtitle extraction | Hotmart |
| JSON-LD metadata scan | Wistia, Kajabi |
| Heuristic button + timestamp scan | Teachable, Circle.so, generic |

See [`docs/DEVELOPER.md`](docs/DEVELOPER.md) for the full technical reference.

---

## Permissions

| Permission | Why |
|---|---|
| `activeTab` | Read the page you're on |
| `scripting` | Inject the extraction script |
| `clipboardWrite` | Copy the transcript |
| `downloads` | Save the transcript as a markdown file |
| `offscreen` | Dark/light icon switching |
| `https://player.hotmart.com/*` (optional) | Access Hotmart cross-origin iframe |

---

## License

MIT. See [`LICENSE`](LICENSE).
