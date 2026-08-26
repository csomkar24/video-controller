document.addEventListener('DOMContentLoaded', () => {
  let currentSpeed = 1.25; // selected value in the extension UI
  let actualSpeed = 1.25;  // actual/native video playback rate
  let favorites = [1, 1.25, 1.5, 2];
  let activeTabId = null;

  const body = document.body;
  const btnTheme = document.getElementById('btn-theme');
  const toggleShowSpeed = document.getElementById('toggle-show-speed');
  const btnRefresh = document.getElementById('btn-refresh');
  const rateSlider = document.getElementById('rate-slider');
  const sliderBubble = document.getElementById('slider-bubble');
  const textCurrentSpeed = document.getElementById('text-current-speed');
  const btnSliderMinus = document.getElementById('btn-slider-minus');
  const btnSliderPlus = document.getElementById('btn-slider-plus');
  const btnSubPoint1 = document.getElementById('btn-sub-point1');
  const btnAddPoint1 = document.getElementById('btn-add-point1');
  const btnApplySpeed = document.getElementById('btn-apply-speed');
  const btnReset = document.getElementById('btn-reset');
  const btnResetFavorites = document.getElementById('btn-reset-favorites');
  const textCurrentSpeedDisplay = document.getElementById('text-current-speed-display');
  const btnAddFav = document.getElementById('btn-add-fav');
  const favList = document.getElementById('fav-list');
  const btnOpenController = document.getElementById('btn-open-controller');
  const speedFeature = document.getElementById('speed-feature');

  function normalizeSpeed(speed) {
    const value = Number(speed);
    return Math.min(12, Math.max(0.1, Number.isFinite(value) ? Number(value.toFixed(2)) : 1));
  }

  function updateUI(speed = currentSpeed) {
    currentSpeed = normalizeSpeed(speed);
    const formatted = currentSpeed.toFixed(2) + 'x';
    sliderBubble.textContent = formatted;
    textCurrentSpeed.textContent = formatted;
    textCurrentSpeedDisplay.textContent = "Playing · "+ formatted;
    rateSlider.value = currentSpeed;
    const percent = ((currentSpeed - 0.1) / (12 - 0.1)) * 100;
    rateSlider.style.setProperty('--range-progress', `${percent}%`);
    renderFavorites();
    updateShowSpeedUI();
  }

  function updateShowSpeedUI() {
    speedFeature.hidden = !toggleShowSpeed.checked;
    if (toggleShowSpeed.checked) {
      textCurrentSpeedDisplay.style.display = "none";
      btnAddFav.style.display = "block";
      btnAddFav.disabled = false;
      btnAddFav.textContent = '+ Add speed';
      btnAddFav.removeAttribute('aria-label');
    } else {
      btnAddFav.style.display = "none";
      textCurrentSpeedDisplay.style.display = "block";      
    }
  }

  function ensureScript(tabId, callback) {
    if (!tabId) return callback && callback();
    chrome.tabs.sendMessage(tabId, { action: 'PING' }, (response) => {
      if (chrome.runtime.lastError || !response) {
        chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['content.js'] }, () => {
          if (callback) setTimeout(callback, 80);
        });
      } else if (callback) callback();
    });
  }

  function sendActiveTab(msg, callback) {
    if (!activeTabId) return callback && callback({ success: false, hasVideo: false });
    chrome.tabs.sendMessage(activeTabId, msg, (response) => {
      if (chrome.runtime.lastError) {
        ensureScript(activeTabId, () => chrome.tabs.sendMessage(activeTabId, msg, callback));
      } else if (callback) callback(response);
    });
  }

  function selectSpeed(speed, persist = true) {
    currentSpeed = normalizeSpeed(speed);
    updateUI(currentSpeed);
    if (persist) chrome.storage.sync.set({ speed: currentSpeed });
  }

  // Explicit user action only. This is the only normal path that writes playbackRate.
  function applySpeed(speed = currentSpeed, callback) {
    const selected = normalizeSpeed(speed);
    currentSpeed = selected;
    sendActiveTab({ action: 'APPLY_SPEED', speed: selected }, (res) => {
      if (res && res.success && Number.isFinite(res.speed)) actualSpeed = normalizeSpeed(res.speed);
      else actualSpeed = selected;
      currentSpeed = actualSpeed;
      updateUI(currentSpeed);
      chrome.storage.sync.set({ speed: currentSpeed });
      if (callback) callback(res);
    });
  }

  function syncState() {
    // Refresh means refresh the extension's view of the active tab, not reload the webpage.
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs || !tabs[0]) return;
      activeTabId = tabs[0].id;
      ensureScript(activeTabId, () => {
        sendActiveTab({ action: 'GET_STATUS' }, (res) => {
          if (!res || !res.hasVideo) return;
          if (Number.isFinite(res.speed)) {
            actualSpeed = normalizeSpeed(res.speed);
            currentSpeed = actualSpeed;
            updateUI(currentSpeed);
          }
        });
      });
    });
  }

  function applyNativeState(state) {
    if (!state || !state.hasVideo) return;
    if (Number.isFinite(state.speed)) {
      const nextSpeed = normalizeSpeed(state.speed);
      if (Math.abs(nextSpeed - actualSpeed) > 0.005) {
        actualSpeed = nextSpeed;
        currentSpeed = actualSpeed;
        updateUI(currentSpeed);
      }
    }
  }

  rateSlider.addEventListener('input', e => selectSpeed(e.target.value));
  btnSliderMinus.addEventListener('click', () => selectSpeed(currentSpeed - 0.01));
  btnSliderPlus.addEventListener('click', () => selectSpeed(currentSpeed + 0.01));
  btnSubPoint1.addEventListener('click', () => selectSpeed(currentSpeed - 0.10));
  btnAddPoint1.addEventListener('click', () => selectSpeed(currentSpeed + 0.10));
  // Reset is an explicit Current Playback Speed action, so it immediately applies 1x.
  btnReset.addEventListener('click', () => applySpeed(1));
  btnResetFavorites.addEventListener('click', () => applySpeed(1));
  btnApplySpeed.addEventListener('click', () => applySpeed());

  // Persist the user's toggle choice immediately.  Do not derive or reset it
  // from playback state; the saved preference is the source of truth.
  toggleShowSpeed.addEventListener('change', e => {
    const enabled = !!e.target.checked;
    chrome.storage.sync.set({ showSpeed: enabled }, () => {
      updateShowSpeedUI();
    });
  });

  // Theme is also a persistent toggle preference. Save the exact state chosen
  // by the user and never reset it when the popup/controller is reopened.
  btnTheme.addEventListener('click', () => {
    const isDark = body.classList.contains('theme-dark');
    const newTheme = isDark ? 'light' : 'dark';
    body.classList.toggle('theme-dark', newTheme === 'dark');
    body.classList.toggle('theme-light', newTheme === 'light');
    chrome.storage.sync.set({ theme: newTheme });
  });

  function refreshExtensionState() {
    // Resolve the active tab at click time so the refresh button never depends
    // on stale popup state. Reloading the active page is the popup's refresh
    // action; Chrome may close the popup as part of that navigation.
    chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
      const tab = tabs && tabs[0];
      if (!tab || tab.id == null) return;
      activeTabId = tab.id;
      btnRefresh.disabled = true;
      chrome.tabs.reload(tab.id, {}, () => {
        if (chrome.runtime.lastError) {
          btnRefresh.disabled = false;
          return;
        }
        // If the popup remains open, reconnect to the freshly loaded page.
        setTimeout(() => {
          ensureScript(tab.id, () => {
            sendActiveTab({ action: 'GET_STATUS' }, res => {
              if (res && res.hasVideo) applyNativeState(res);
              btnRefresh.disabled = false;
            });
          });
        }, 500);
      });
    });
  }

  btnRefresh.addEventListener('click', refreshExtensionState);

  function renderFavorites() {
    favList.innerHTML = '';
    favorites.forEach((fav, index) => {
      const value = normalizeSpeed(fav);
      const chip = document.createElement('div');
      chip.className = 'fav-chip' + (Math.abs(value - actualSpeed) < 0.005 ? ' active' : '');
      const apply = document.createElement('span');
      apply.className = 'fav-apply-section';
      apply.textContent = `${value.toFixed(2)}x`;
      apply.title = `Apply ${value.toFixed(2)}x`;

      const remove = document.createElement('span');
      remove.className = 'fav-del-btn';
      remove.setAttribute('role', 'button');
      remove.setAttribute('tabindex', '0');
      remove.setAttribute('aria-label', `Remove ${value.toFixed(2)}x`);
      remove.innerHTML = '&times;';

      apply.addEventListener('click', () => applySpeed(value));
      remove.addEventListener('click', e => {
        e.stopPropagation();
        favorites.splice(index, 1);
        chrome.storage.sync.set({ favorites });
        renderFavorites();
      });
      remove.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); remove.click(); }
      });

      chip.appendChild(apply);
      chip.appendChild(remove);
      favList.appendChild(chip);
    });
  }

  btnAddFav.addEventListener('click', () => {
    if (btnAddFav.disabled) return;
    const rounded = normalizeSpeed(currentSpeed);
    if (!favorites.some(f => normalizeSpeed(f) === rounded)) {
      favorites.push(rounded);
      favorites.sort((a, b) => a - b);
      chrome.storage.sync.set({ favorites });
      renderFavorites();
    }
  });

  btnOpenController.addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'OPEN_CONTROLLER_WINDOW', sourceTabId: activeTabId });
    window.close();
  });

  chrome.runtime.onMessage.addListener((message, sender) => {
    if (message && message.action === 'MEDIA_STATE_CHANGED' && sender.tab && sender.tab.id === activeTabId) {
      applyNativeState(message.state);
    }
  });

  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    if (tabs && tabs[0]) {
      activeTabId = tabs[0].id;
      ensureScript(activeTabId, syncState);
    }
  });

  chrome.storage.sync.get(['theme', 'speed', 'favorites', 'showSpeed'], res => {
    if (res.theme === 'light') body.classList.replace('theme-dark', 'theme-light');
    if (res.speed !== undefined) currentSpeed = normalizeSpeed(res.speed);
    if (res.favorites) favorites = res.favorites;
    if (res.showSpeed !== undefined) toggleShowSpeed.checked = res.showSpeed;
    actualSpeed = currentSpeed;
    updateUI(currentSpeed);
  });
});
