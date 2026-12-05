// Based on Ditto by Jasper van de Ree (MIT) - github.com/jaspervanderee/ditto

const darkModeQuery = window.matchMedia('(prefers-color-scheme: dark)');

function sendThemeUpdate() {
  chrome.runtime.sendMessage({ type: 'THEME_CHANGE', isDark: darkModeQuery.matches });
}

darkModeQuery.addEventListener('change', sendThemeUpdate);

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'GET_THEME') sendThemeUpdate();
});

sendThemeUpdate();
