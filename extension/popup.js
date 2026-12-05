// Based on Ditto by Jasper van de Ree (MIT) — github.com/jaspervanderee/ditto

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
  if (!copied) throw new Error('Clipboard failed');

  setStatus('Transcript copied', 'success');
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
