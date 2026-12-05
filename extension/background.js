// Based on Ditto by Jasper van de Ree (MIT) - github.com/jaspervanderee/ditto

const OFFSCREEN_DOCUMENT_PATH = 'offscreen.html';

let creatingOffscreen = null;

async function hasOffscreenDocument() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH)]
  });
  return contexts.length > 0;
}

async function setupOffscreenDocument() {
  if (await hasOffscreenDocument()) return;

  // Guard against concurrent calls racing to create the same document.
  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  creatingOffscreen = chrome.offscreen.createDocument({
    url: OFFSCREEN_DOCUMENT_PATH,
    reasons: ['MATCH_MEDIA'],
    justification: 'Detect system dark/light theme for icon switching'
  });

  await creatingOffscreen;
  creatingOffscreen = null;
}

async function checkTheme() {
  await setupOffscreenDocument();
  chrome.runtime.sendMessage({ type: 'GET_THEME' });
}

function updateIcon(isDark) {
  const suffix = isDark ? 'dark' : 'light';
  chrome.action.setIcon({
    path: {
      16: `icons/icon16-${suffix}.png`,
      32: `icons/icon32-${suffix}.png`,
      48: `icons/icon48-${suffix}.png`,
      128: `icons/icon128-${suffix}.png`
    }
  });
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'THEME_CHANGE') updateIcon(message.isDark);
  if (message.type === 'CHECK_THEME') checkTheme();
});

chrome.tabs.onActivated.addListener(() => checkTheme());

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId !== chrome.windows.WINDOW_ID_NONE) checkTheme();
});

chrome.runtime.onInstalled.addListener((details) => {
  checkTheme();
  if (details.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
  }
});

checkTheme();
