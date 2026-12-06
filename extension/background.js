// Based on Ditto by Jasper van de Ree (MIT) - github.com/jaspervanderee/ditto

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
  }
});
