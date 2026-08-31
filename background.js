chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get(['theme', 'favorites', 'speed', 'showSpeed'], (data) => {
    const defaults = {};
    if (!data.theme) defaults.theme = 'dark';
    if (!data.favorites) defaults.favorites = [1.25, 1.5, 1.75, 2];
    if (data.speed === undefined) defaults.speed = 1.00;
    if (data.showSpeed === undefined) defaults.showSpeed = true;
    if (Object.keys(defaults).length) chrome.storage.sync.set(defaults);
  });
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'OPEN_CONTROLLER_WINDOW') {
    const tabParam = request.sourceTabId ? `?tabId=${request.sourceTabId}` : '';
    chrome.windows.create({
      url: chrome.runtime.getURL(`controller.html${tabParam}`),
      type: 'popup',
      width: 560,
      height: 900,
      focused: true
    }, () => {
      if (chrome.runtime.lastError) {
        sendResponse({ status: 'error', message: chrome.runtime.lastError.message });
      } else {
        sendResponse({ status: 'ok' });
      }
    });
    return true;
  }
});
