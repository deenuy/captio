// Based on Ditto by Jasper van de Ree (MIT) - github.com/jaspervanderee/ditto

chrome.runtime.sendMessage({ type: 'CHECK_THEME' });

const statusEl = document.getElementById('status');
const messageEl = statusEl.querySelector('.message');
const allowAccessButton = document.getElementById('allow-video-access');
const permissionInstruction = document.getElementById('permission-instruction');
const HOTMART_PERMISSION = 'https://player.hotmart.com/*';

function setStatus(message, type) {
  messageEl.textContent = message;
  statusEl.className = 'status ' + type;
}

function showHotmartAccessRequest() {
  setStatus('One-time access needed for this video', 'permission');
  allowAccessButton.hidden = false;
  permissionInstruction.hidden = false;
}

async function pageContainsHotmartFrame(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => Boolean(document.querySelector('iframe[src*="player.hotmart.com/"]'))
  });
  return Boolean(results?.[0]?.result);
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'STATUS_UPDATE' && message.status) {
    setStatus(message.status, 'loading');
  }
});

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// Serialized into the page by executeScript, so it must not reference popup scope.
function readPageInfo() {
  const text = (selector) => document.querySelector(selector)?.textContent.trim() || '';
  const pageTitle = document.title
    .replace(/\s[|-]\s(Udemy|YouTube|Coursera|Vimeo|Rumble)\s*$/i, '')
    .trim();

  let video = '';
  let course = '';

  if (location.hostname.includes('udemy.com')) {
    video = text('li[class*="is-current"] [data-purpose="item-title"]');
    course = text('[data-purpose="course-header-title"]') || pageTitle;
  }

  return { video: video || pageTitle, course, url: location.href };
}

async function getPageInfo(tabId) {
  try {
    const results = await chrome.scripting.executeScript({ target: { tabId }, func: readPageInfo });
    return results?.[0]?.result || {};
  } catch {
    return {};
  }
}

function slugify(text, maxLength) {
  return (text || '')
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .slice(0, maxLength)
    .replace(/^-+|-+$/g, '');
}

function formatTimestamp(date) {
  const pad = (n) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
  return { day, time };
}

function buildFilename(info, date) {
  const video = slugify(info.video, 70);
  const course = slugify(info.course, 50);
  const names = [course, video].filter((name, i, all) => name && all.indexOf(name) === i);
  const { day, time } = formatTimestamp(date);
  return `${names.join('_') || 'transcript'}_${day}_${time}.md`;
}

function buildMarkdown(transcript, info, date) {
  const { day, time } = formatTimestamp(date);
  const lines = [`# ${info.video || info.course || 'Transcript'}`, ''];
  if (info.course && info.course !== info.video) lines.push(`- Course: ${info.course}`);
  if (info.url) lines.push(`- Source: ${info.url}`);
  lines.push(`- Captured: ${day} ${time.replace(/-/g, ':')}`, '', transcript, '');
  return lines.join('\n');
}

async function saveMarkdown(transcript, info) {
  const now = new Date();
  try {
    await chrome.downloads.download({
      url: 'data:text/markdown;charset=utf-8,' + encodeURIComponent(buildMarkdown(transcript, info, now)),
      filename: buildFilename(info, now),
      saveAs: false,
      conflictAction: 'uniquify'
    });
    return true;
  } catch {
    return false;
  }
}

async function extractAndCopy(tabId) {
  setStatus('Working', 'loading');

  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    files: ['content.js']
  });

  const frameResults = await Promise.all(
    (results || []).map(async (entry) => {
      let result = entry.result;
      if (result && typeof result.then === 'function') result = await result;
      return result;
    })
  );

  const result = frameResults.find(
    (v) => v && typeof v.transcript === 'string' && v.transcript.trim()
  );

  if (!result) {
    const errorResult = frameResults.find((v) => v?.error);
    throw new Error(errorResult?.error || 'No transcript found');
  }

  const copied = await copyToClipboard(result.transcript);
  const saved = await saveMarkdown(result.transcript, await getPageInfo(tabId));
  if (!copied && !saved) throw new Error('Clipboard failed');

  const message = copied && saved ? 'Copied and saved' : saved ? 'Saved to Downloads' : 'Transcript copied';
  setStatus(message, 'success');
}

allowAccessButton.addEventListener('click', () => {
  allowAccessButton.disabled = true;
  // Chrome owns the permission UI and closes this popup. The next manual
  // click will run extraction if access was granted.
  chrome.permissions.request({ origins: [HOTMART_PERMISSION] }).catch(() => {});
});

async function run() {
  setStatus('Working', 'loading');

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab?.id) throw new Error('No active tab');

    if (await pageContainsHotmartFrame(tab.id)) {
      const hasPermission = await chrome.permissions.contains({ origins: [HOTMART_PERMISSION] });
      if (!hasPermission) {
        showHotmartAccessRequest();
        return;
      }
    }

    await extractAndCopy(tab.id);
  } catch (err) {
    const msg =
      err.message.includes('Cannot access') || err.message.includes('chrome://')
        ? "Can't run here"
        : 'No transcript found';
    setStatus(msg, 'error');
  }
}

run();
