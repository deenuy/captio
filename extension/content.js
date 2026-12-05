// Based on Ditto by Jasper van de Ree (MIT) — github.com/jaspervanderee/ditto

(function () {
  'use strict';

  const TIMESTAMP_REGEX = /\b\d{0,2}:?\d{1,2}:\d{2}\b/g;
  const OBSERVER_TIMEOUT = 10000;
  const GENERIC_WAIT_AFTER_CLICK = 1000;

  const TRANSCRIPT_BUTTON_PATTERNS = [
    'show transcript',
    'view transcript',
    'open transcript',
    'transcript'
  ];

  // ── Text processing ──────────────────────────────────────────────────────

  function removeTimestamps(text) {
    return text.replace(TIMESTAMP_REGEX, '').trim();
  }

  function cleanText(text) {
    return text.replace(/\s+/g, ' ').replace(/\n+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  }

  function formatIntoParagraphs(text, sentencesPerParagraph = 5) {
    const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.trim());
    if (sentences.length === 0) return text;

    const paragraphs = [];
    let current = [];

    for (const sentence of sentences) {
      current.push(sentence);
      if (current.length >= sentencesPerParagraph) {
        paragraphs.push(current.join(' '));
        current = [];
      }
    }

    if (current.length > 0) paragraphs.push(current.join(' '));
    return paragraphs.join('\n\n');
  }

  function processText(rawText) {
    const formatted = formatIntoParagraphs(cleanText(removeTimestamps(rawText)));
    return formatted && formatted.length >= 50 ? formatted : null;
  }

  // ── Shared utilities ─────────────────────────────────────────────────────

  function deepClick(element) {
    if (!element) return false;
    const inner = element.querySelector('button, a, [role="button"]');
    (inner || element).click();
    return true;
  }

  function sendStatus(status) {
    try {
      chrome.runtime.sendMessage({ type: 'STATUS_UPDATE', status });
    } catch {
      // Extension context may be invalid during page navigation.
    }
  }

  // ── VTT parser ───────────────────────────────────────────────────────────

  function parseVTTCues(vttContent) {
    const lines = vttContent.split('\n');
    const textLines = [];
    const vttTimestampRegex = /^\d{2}:\d{2}:\d{2}\.\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}\.\d{3}/;
    const cueIdRegex = /^[\d\w-]+$/;
    let skipNext = false;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) { skipNext = false; continue; }

      if (
        trimmed.startsWith('WEBVTT') ||
        trimmed.startsWith('NOTE') ||
        trimmed.startsWith('STYLE') ||
        trimmed.startsWith('REGION') ||
        trimmed.startsWith('X-TIMESTAMP-MAP')
      ) { skipNext = true; continue; }

      if (vttTimestampRegex.test(trimmed)) continue;
      if (cueIdRegex.test(trimmed) && trimmed.length < 20) continue;
      if (skipNext) continue;

      const cleanLine = trimmed
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .trim();

      if (cleanLine) textLines.push(cleanLine);
    }

    return textLines;
  }

  function parseVTT(vttContent) {
    return parseVTTCues(vttContent).join(' ');
  }

  // ── YouTube ──────────────────────────────────────────────────────────────

  function clickShowTranscript() {
    const allButtons = document.querySelectorAll('button, ytd-button-renderer, tp-yt-paper-button');

    for (const btn of allButtons) {
      if (btn.textContent.trim().toLowerCase() === 'show transcript') return deepClick(btn);
    }

    const descButtons = document.querySelectorAll(
      'ytd-video-description-transcript-section-renderer ytd-button-renderer'
    );
    for (const btn of descButtons) {
      if (btn.textContent.toLowerCase().includes('transcript')) return deepClick(btn);
    }

    for (const btn of allButtons) {
      if (btn.textContent.trim().toLowerCase().includes('transcript')) return deepClick(btn);
    }

    return false;
  }

  function clickTranscriptChip() {
    const chips = document.querySelectorAll('chip-view-model button, chip-shape button, button[role="tab"]');
    for (const chip of chips) {
      const text = chip.textContent.trim();
      const label = chip.getAttribute('aria-label') || '';
      if (text === 'Transcript' || label === 'Transcript') { chip.click(); return true; }
    }
    return false;
  }

  function getYouTubeTranscript() {
    const newSegments = document.querySelectorAll('transcript-segment-view-model');
    if (newSegments.length > 0) {
      const lines = [];
      for (const seg of newSegments) {
        const el = seg.querySelector('span.yt-core-attributed-string, span[role="text"]');
        if (el) lines.push(el.textContent.trim());
      }
      return lines.length > 0 ? lines.join(' ') : null;
    }

    const panel = document.querySelector(
      'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-searchable-transcript"], ' +
      'ytd-transcript-renderer'
    );
    if (!panel) return null;

    const segments = panel.querySelectorAll('ytd-transcript-segment-renderer');
    if (segments.length === 0) return null;

    const lines = [];
    for (const seg of segments) {
      const el = seg.querySelector('.segment-text, yt-formatted-string:not(.segment-timestamp)');
      if (el) lines.push(el.textContent.trim());
    }

    return lines.length > 0 ? lines.join(' ') : null;
  }

  function observeYouTubeTranscript() {
    return new Promise((resolve) => {
      const existing = getYouTubeTranscript();
      if (existing) {
        const processed = processText(existing);
        if (processed) return resolve({ transcript: processed });
      }

      clickShowTranscript();
      let chipClicked = false;

      const observer = new MutationObserver(() => {
        if (!chipClicked) {
          const hasChipBar = document.querySelector('chip-bar-view-model, chip-view-model');
          if (hasChipBar) { clickTranscriptChip(); chipClicked = true; }
        }

        const transcript = getYouTubeTranscript();
        if (transcript) {
          observer.disconnect();
          clearTimeout(timeout);
          const processed = processText(transcript);
          resolve(processed ? { transcript: processed } : { error: 'No transcript found' });
        }
      });

      observer.observe(document.body, { childList: true, subtree: true });

      // The chip bar may already be in the DOM before the observer starts.
      setTimeout(() => { if (!chipClicked) { clickTranscriptChip(); chipClicked = true; } }, 500);

      const timeout = setTimeout(() => {
        observer.disconnect();
        resolve({ error: 'No transcript found' });
      }, OBSERVER_TIMEOUT);
    });
  }

  // ── Udemy ────────────────────────────────────────────────────────────────

  const UDEMY_SELECTORS = {
    toggleButton: 'button[data-purpose="transcript-toggle"]',
    cueText: '[data-purpose="cue-text"]'
  };

  const UDEMY_RENDER_WAIT = 400;
  const UDEMY_RETRY_WAIT = 500;

  function getUdemyTranscriptText() {
    const cues = document.querySelectorAll(UDEMY_SELECTORS.cueText);
    const lines = [];
    for (const cue of cues) {
      const text = cue.innerText.trim();
      if (text) lines.push(text);
    }
    return lines.length > 0 ? lines.join(' ') : null;
  }

  function isUdemyPanelOpen() {
    const btn = document.querySelector(UDEMY_SELECTORS.toggleButton);
    return btn?.getAttribute('aria-expanded') === 'true';
  }

  function scrapeUdemy() {
    return new Promise((resolve) => {
      const toggleBtn = document.querySelector(UDEMY_SELECTORS.toggleButton);

      if (!toggleBtn) {
        resolve({ error: 'Udemy transcript not found. Please ensure captions are available for this video.' });
        return;
      }

      const panelAlreadyOpen = isUdemyPanelOpen();
      if (!panelAlreadyOpen) toggleBtn.click();

      setTimeout(() => {
        const transcript = getUdemyTranscriptText();
        if (transcript) {
          const processed = processText(transcript);
          if (processed) { resolve({ transcript: processed }); return; }
        }

        if (!panelAlreadyOpen) {
          setTimeout(() => {
            const retry = getUdemyTranscriptText();
            if (retry) {
              const processed = processText(retry);
              if (processed) { resolve({ transcript: processed }); return; }
            }
            resolve({ error: 'No transcript found. Please ensure captions are enabled on the video player.' });
          }, UDEMY_RETRY_WAIT);
        } else {
          resolve({ error: 'No transcript found. Please ensure captions are enabled on the video player.' });
        }
      }, UDEMY_RENDER_WAIT);
    });
  }

  // ── Coursera ─────────────────────────────────────────────────────────────

  function findCaptionTrack() {
    const tracks = document.querySelectorAll('track[kind="captions"], track[kind="subtitles"]');
    if (tracks.length === 0) return null;

    for (const track of tracks) {
      const lang = (track.getAttribute('srclang') || '').toLowerCase();
      if (lang === 'en-us' || lang === 'en') return track;
    }

    for (const track of tracks) {
      if (track.hasAttribute('default') || track.getAttribute('label')) return track;
    }

    return tracks[0];
  }

  function getCourseraSidebarTranscript() {
    for (const selector of ['.rc-Transcript', '[data-testid="transcript-panel"]', '[class*="transcript"]', '.video-transcript']) {
      const el = document.querySelector(selector);
      const text = el?.innerText || el?.textContent;
      if (text && text.length > 50) return text;
    }
    return null;
  }

  async function scrapeCoursera() {
    const track = findCaptionTrack();

    if (track?.getAttribute('src')) {
      try {
        sendStatus('Fetching Subtitles...');
        const vttUrl = new URL(track.getAttribute('src'), window.location.origin).href;
        const response = await fetch(vttUrl);

        if (response.ok) {
          const rawText = parseVTT(await response.text());
          if (rawText && rawText.length > 50) {
            const processed = processText(rawText);
            if (processed) return { transcript: processed };
          }
        }
      } catch {
        // Fall through to sidebar method.
      }
    }

    const sidebar = getCourseraSidebarTranscript();
    if (sidebar) {
      const processed = processText(sidebar);
      if (processed) return { transcript: processed };
    }

    return { error: 'No Coursera transcript found. Ensure captions are available for this video.' };
  }

  // ── Hotmart ──────────────────────────────────────────────────────────────

  function parseHLSAttributes(line) {
    const attributes = {};
    const attributeText = line.slice(line.indexOf(':') + 1);
    const pattern = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/gi;
    let match;
    while ((match = pattern.exec(attributeText)) !== null) {
      attributes[match[1].toUpperCase()] = match[2].replace(/^"|"$/g, '');
    }
    return attributes;
  }

  function resolveHLSUrl(value, baseUrl) {
    const resolved = new URL(value, baseUrl);
    const base = new URL(baseUrl);
    // Preserve query string from base URL (Hotmart uses signed URLs).
    if (!resolved.search && base.search) resolved.search = base.search;
    return resolved.href;
  }

  function chooseSubtitleRendition(masterPlaylist) {
    const renditions = masterPlaylist
      .split(/\r?\n/)
      .filter((line) => line.startsWith('#EXT-X-MEDIA:'))
      .map(parseHLSAttributes)
      .filter((a) => a.TYPE === 'SUBTITLES' && a.URI);

    if (renditions.length === 0) return null;

    return (
      renditions.find((a) => {
        const lang = (a.LANGUAGE || '').toLowerCase();
        const name = (a.NAME || '').toLowerCase();
        return lang === 'en' || lang.startsWith('en-') || name.includes('english');
      }) ||
      renditions.find((a) => a.DEFAULT === 'YES') ||
      renditions[0]
    );
  }

  async function fetchHotmartTranscriptFromMaster(masterUrl) {
    const masterResponse = await fetch(masterUrl);
    if (!masterResponse.ok) return null;

    const rendition = chooseSubtitleRendition(await masterResponse.text());
    if (!rendition) return null;

    const subtitlePlaylistUrl = resolveHLSUrl(rendition.URI, masterUrl);
    const subtitleResponse = await fetch(subtitlePlaylistUrl);
    if (!subtitleResponse.ok) return null;

    const segmentUrls = (await subtitleResponse.text())
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => resolveHLSUrl(l, subtitlePlaylistUrl));

    if (segmentUrls.length === 0) return null;

    const segmentResponses = await Promise.all(segmentUrls.map((url) => fetch(url)));
    const cues = [];

    for (const response of segmentResponses) {
      if (!response.ok) continue;
      for (const cue of parseVTTCues(await response.text())) {
        // Deduplicate adjacent identical cues across HLS segments.
        if (cue && cues[cues.length - 1] !== cue) cues.push(cue);
      }
    }

    return cues.length > 0 ? cues.join(' ') : null;
  }

  async function scrapeHotmart() {
    try {
      const nextDataEl = document.querySelector('#__NEXT_DATA__');
      if (!nextDataEl?.textContent) return { error: 'Hotmart player data not found.' };

      const nextData = JSON.parse(nextDataEl.textContent);
      const applicationData = nextData?.props?.pageProps?.applicationData;
      const mediaAssets = Array.isArray(applicationData?.mediaAssets) ? applicationData.mediaAssets : [];

      if (!applicationData?.mediaCode) return { error: 'Hotmart media code not found.' };

      const masterUrls = [...new Set(
        mediaAssets
          .flatMap((a) => [a?.url, a?.urlEncrypted])
          .filter((url) => typeof url === 'string' && url.includes('.m3u8'))
      )];

      for (const masterUrl of masterUrls) {
        const transcript = await fetchHotmartTranscriptFromMaster(masterUrl);
        if (!transcript) continue;
        const processed = processText(transcript);
        if (processed) return { transcript: processed };
      }

      return { error: 'No Hotmart subtitles found. Ensure the video has captions available.' };
    } catch {
      return { error: 'Error fetching Hotmart subtitles. Please try again.' };
    }
  }

  // ── Generic ──────────────────────────────────────────────────────────────

  function getGenericCandidateText(element) {
    const textParts = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let node;

    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent) continue;
      if (parent.closest('nav, aside, [role="navigation"]')) continue;

      const link = parent.closest('a');
      const linkText = link?.textContent?.trim() || '';
      // Skip chapter/nav links that end with a parenthesised duration.
      if (link && /\(\s*\d{0,2}:?\d{1,2}:\d{2}\s*\)\s*$/.test(linkText)) continue;

      const text = node.textContent.trim();
      if (text) textParts.push(text);
    }

    return textParts.join(' ');
  }

  function findTranscriptContainer() {
    const selectors = [
      '[class*="transcript"]', '[class*="caption"]', '[class*="subtitle"]',
      '[data-transcript]', '.lesson-content', '.video-transcript',
      '.course-content', 'article', '.content', 'main'
    ];

    let bestMatch = null;
    let bestCount = 0;

    for (const selector of selectors) {
      for (const el of document.querySelectorAll(selector)) {
        const text = getGenericCandidateText(el);
        const count = (text.match(TIMESTAMP_REGEX) || []).length;
        if (count > bestCount) { bestCount = count; bestMatch = text; }
      }
    }

    if (bestCount < 5) {
      for (const div of document.querySelectorAll('div, section')) {
        const text = getGenericCandidateText(div);
        const count = (text.match(TIMESTAMP_REGEX) || []).length;
        if (count > bestCount) { bestCount = count; bestMatch = text; }
      }
    }

    return bestCount >= 3 ? bestMatch : null;
  }

  function findTranscriptButton() {
    const clickables = document.querySelectorAll('a, button, [role="button"], [class*="btn"], [class*="button"]');

    for (const el of clickables) {
      const text = (el.textContent || el.innerText || '').toLowerCase().trim();
      const ariaLabel = (el.getAttribute('aria-label') || '').toLowerCase();
      const title = (el.getAttribute('title') || '').toLowerCase();

      for (const pattern of TRANSCRIPT_BUTTON_PATTERNS) {
        if (
          (text.includes(pattern) || ariaLabel.includes(pattern) || title.includes(pattern)) &&
          el.offsetParent !== null &&
          !el.disabled
        ) {
          return el;
        }
      }
    }

    return null;
  }

  function scrapeGeneric() {
    return new Promise((resolve) => {
      const existing = findTranscriptContainer();
      if (existing) {
        const processed = processText(existing);
        if (processed) { resolve({ transcript: processed }); return; }
      }

      const button = findTranscriptButton();
      if (button) {
        deepClick(button);
        setTimeout(() => {
          const transcript = findTranscriptContainer();
          if (transcript) {
            const processed = processText(transcript);
            if (processed) { resolve({ transcript: processed }); return; }
          }
          resolve({ error: 'No transcript found' });
        }, GENERIC_WAIT_AFTER_CLICK);
      } else {
        resolve({ error: 'No transcript found' });
      }
    });
  }

  // ── Wistia ───────────────────────────────────────────────────────────────

  function extractWistiaId(source) {
    if (!source) return null;
    const urlMatch = source.match(/wistia\.(?:com|net)\/(?:embed\/iframe\/|medias\/)?([a-z0-9]{10})/i);
    if (urlMatch) return urlMatch[1];
    const classMatch = source.match(/wistia_async_([a-z0-9]{10})/i);
    if (classMatch) return classMatch[1];
    const standaloneMatch = source.match(/\b([a-z0-9]{10})\b/i);
    return standaloneMatch ? standaloneMatch[1] : null;
  }

  function getVisibilityScore(element) {
    const rect = element.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) return 0;

    const visibleArea =
      (Math.min(vh, rect.bottom) - Math.max(0, rect.top)) *
      (Math.min(vw, rect.right) - Math.max(0, rect.left));
    const totalArea = rect.width * rect.height;
    const areaRatio = totalArea > 0 ? visibleArea / totalArea : 0;

    const distanceFromCenter = Math.sqrt(
      Math.pow(rect.left + rect.width / 2 - vw / 2, 2) +
      Math.pow(rect.top + rect.height / 2 - vh / 2, 2)
    );
    const maxDistance = Math.sqrt(vw ** 2 + vh ** 2) / 2;
    const centerBonus = 1 - distanceFromCenter / maxDistance;

    return areaRatio * 0.6 + centerBonus * 0.4;
  }

  function getActiveWistiaId() {
    const candidates = [];

    for (const iframe of document.querySelectorAll('iframe[src*="wistia"]')) {
      const id = extractWistiaId(iframe.src);
      if (id) candidates.push({ id, score: getVisibilityScore(iframe) });
    }

    for (const container of document.querySelectorAll('.wistia_embed, [class*="wistia_async_"]')) {
      const id = extractWistiaId(container.className);
      if (id) candidates.push({ id, score: getVisibilityScore(container) });
    }

    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0].id;

    candidates.sort((a, b) => b.score - a.score);
    return candidates[0].id;
  }

  function findTranscriptInObject(obj, targetId) {
    if (!obj || typeof obj !== 'object') return null;

    const embedUrl = obj.embedUrl || obj.contentUrl || '';
    const atId = obj['@id'] || '';
    const objId = extractWistiaId(embedUrl) || extractWistiaId(atId);
    const isMatch = !targetId || !objId || objId === targetId || embedUrl.includes(targetId) || atId.includes(targetId);

    if (isMatch) {
      if (obj.transcript && typeof obj.transcript === 'string' && obj.transcript.length > 100) return obj.transcript;
      if (obj.description && typeof obj.description === 'string' && obj.description.length > 200) return obj.description;
    }

    if (Array.isArray(obj['@graph'])) {
      for (const item of obj['@graph']) {
        const r = findTranscriptInObject(item, targetId);
        if (r) return r;
      }
    }

    if (obj.video) {
      const videos = Array.isArray(obj.video) ? obj.video : [obj.video];
      for (const v of videos) {
        const r = findTranscriptInObject(v, targetId);
        if (r) return r;
      }
    }

    if (Array.isArray(obj)) {
      for (const item of obj) {
        const r = findTranscriptInObject(item, targetId);
        if (r) return r;
      }
    }

    return null;
  }

  async function fetchWistiaVTT(videoId) {
    try {
      const response = await fetch(`https://fast.wistia.com/embed/captions/${videoId}.vtt`);
      if (!response.ok) return null;
      const rawText = parseVTT(await response.text());
      return rawText && rawText.length > 50 ? rawText : null;
    } catch {
      return null;
    }
  }

  function extractFromShadowDOM(root) {
    const lines = [];
    const selectors = [
      '.w-transcript-line', '.w-transcript-cue', '.w-search-ui-results-wrapper',
      '[class*="transcript-line"]', '[class*="caption-cue"]'
    ];

    function walkShadow(node) {
      if (!node) return;
      if (node.shadowRoot) walkShadow(node.shadowRoot);

      for (const selector of selectors) {
        for (const el of node.querySelectorAll ? node.querySelectorAll(selector) : []) {
          const text = (el.innerText || el.textContent || '').trim();
          if (text) lines.push(text);
        }
      }

      if (node.children) {
        for (const child of node.children) walkShadow(child);
      }
    }

    walkShadow(root);
    return lines;
  }

  async function scrapeWistia() {
    sendStatus('Targeting active video transcript...');
    const activeVideoId = getActiveWistiaId();

    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const transcript = findTranscriptInObject(JSON.parse(script.textContent), activeVideoId);
        if (transcript && transcript.length >= 100) {
          const processed = processText(transcript);
          if (processed) return { transcript: processed };
        }
      } catch {
        // Malformed JSON-LD — skip.
      }
    }

    if (activeVideoId) {
      sendStatus('Fetching captions from Wistia...');
      const vttText = await fetchWistiaVTT(activeVideoId);
      if (vttText && vttText.length >= 100) {
        const processed = processText(vttText);
        if (processed) return { transcript: processed };
      }
    }

    for (const selector of ['.w-transcript-line', '.w-transcript-cue', '.w-search-ui-results-wrapper [class*="line"]', '[class*="wistia"] [class*="transcript"]']) {
      const lines = [...document.querySelectorAll(selector)]
        .map((el) => (el.innerText || el.textContent || '').trim())
        .filter(Boolean);

      if (lines.length > 0) {
        const rawText = lines.join(' ');
        if (rawText.length >= 100) {
          const processed = processText(rawText);
          if (processed) return { transcript: processed };
        }
      }
    }

    for (const container of document.querySelectorAll('[class*="wistia"], .wistia_embed, [id*="wistia"]')) {
      const shadowLines = extractFromShadowDOM(container);
      if (shadowLines.length > 0) {
        const rawText = shadowLines.join(' ');
        if (rawText.length >= 100) {
          const processed = processText(rawText);
          if (processed) return { transcript: processed };
        }
      }
    }

    return { error: 'No Wistia transcript found. Ensure the video has captions enabled.' };
  }

  // ── Rumble ───────────────────────────────────────────────────────────────

  function findRumbleCaptionTrack() {
    for (const video of document.querySelectorAll('video')) {
      const tracks = video.querySelectorAll('track[kind="captions"], track[kind="subtitles"]');
      if (tracks.length === 0) continue;

      for (const track of tracks) {
        const lang = (track.getAttribute('srclang') || '').toLowerCase();
        const label = (track.getAttribute('label') || '').toLowerCase();
        if (lang === 'en' || lang === 'en-us' || label.includes('english')) return track;
      }

      return tracks[0];
    }
    return null;
  }

  async function scrapeRumble() {
    const track = findRumbleCaptionTrack();
    if (!track) return { error: 'No Rumble subtitles found. Ensure the video has captions available.' };

    const src = track.getAttribute('src');
    if (!src) return { error: 'Rumble subtitle track found but no source URL available.' };

    try {
      sendStatus('Fetching Rumble Subtitles...');
      const response = await fetch(new URL(src, window.location.origin).href);
      if (!response.ok) return { error: 'Failed to fetch Rumble subtitles. The file may be unavailable.' };

      const rawText = parseVTT(await response.text());
      if (rawText && rawText.length > 50) {
        const processed = processText(rawText);
        if (processed) return { transcript: processed };
      }

      return { error: 'Rumble subtitles parsed but content appears empty.' };
    } catch {
      return { error: 'Error fetching Rumble subtitles. Please try again.' };
    }
  }

  // ── Vimeo ────────────────────────────────────────────────────────────────

  function findVimeoCaptionTrack() {
    for (const video of document.querySelectorAll('video')) {
      const tracks = video.querySelectorAll('track[kind="captions"], track[kind="subtitles"]');
      if (tracks.length === 0) continue;

      for (const track of tracks) {
        if ((track.getAttribute('srclang') || '').toLowerCase().startsWith('en')) return track;
      }

      return tracks[0];
    }
    return null;
  }

  async function scrapeVimeo() {
    const track = findVimeoCaptionTrack();
    if (!track) return { error: 'No Vimeo subtitles found. Ensure the video has captions available.' };

    const src = track.getAttribute('src');
    if (!src) return { error: 'Vimeo subtitle track found but no source URL available.' };

    try {
      sendStatus('Fetching Vimeo Subtitles...');
      const response = await fetch(new URL(src, window.location.origin).href);
      if (!response.ok) return { error: 'Failed to fetch Vimeo subtitles. The file may be unavailable.' };

      const rawText = parseVTT(await response.text());
      if (rawText && rawText.length > 50) {
        const processed = processText(rawText);
        if (processed) return { transcript: processed };
      }

      return { error: 'Vimeo subtitles parsed but content appears empty.' };
    } catch {
      return { error: 'Error fetching Vimeo subtitles. Please try again.' };
    }
  }

  // ── Router ───────────────────────────────────────────────────────────────

  function extract() {
    const host = window.location.hostname;

    if (host.includes('youtube.com'))  return observeYouTubeTranscript();
    if (host.includes('udemy.com'))    return scrapeUdemy();
    if (host.includes('coursera.org')) return scrapeCoursera();
    if (host.includes('rumble.com'))   return scrapeRumble();
    if (host.includes('vimeo.com'))    return scrapeVimeo();
    if (host === 'player.hotmart.com') return scrapeHotmart();

    if (
      document.querySelector('iframe[src*="wistia"]') ||
      document.querySelector('.wistia_embed') ||
      document.querySelector('[class*="wistia_async_"]')
    ) {
      return scrapeWistia();
    }

    return scrapeGeneric();
  }

  return extract();
})();
