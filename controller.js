document.addEventListener('DOMContentLoaded', () => {
  let currentSpeed = 1.25; // selected value in the extension UI
  let actualSpeed = 1.25;  // actual/native video playback rate
  let favorites = [1, 1.25, 1.5, 2];
  let targetTabId = null;
  let draggingSeek = false;

  const body = document.body;
  const btnTheme = document.getElementById('btn-theme');
  const btnRefresh = document.getElementById('btn-refresh');
  const tabSelect = document.getElementById('tab-select');
  const btnReloadTabs = document.getElementById('btn-reload-tabs');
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
  const btnAddFav = document.getElementById('btn-add-fav');
  const favList = document.getElementById('fav-list');
  const btnCloseController = document.getElementById('btn-close-controller');
  const seekBar = document.getElementById('seek-bar');
  const timeDisplay = document.getElementById('time-display');
  const btnVolumeMute = document.getElementById('btn-volume-mute');
  const volIcon = document.getElementById('vol-icon');
  const btnSeekBack10 = document.getElementById('btn-seek-back-10');
  const btnSeekBack5 = document.getElementById('btn-seek-back-5');
  const btnCtrlPlay = document.getElementById('btn-ctrl-play');
  const ctrlPlayIcon = document.getElementById('ctrl-play-icon');
  const btnSeekFwd5 = document.getElementById('btn-seek-fwd-5');
  const btnSeekFwd10 = document.getElementById('btn-seek-fwd-10');
  const btnFullscreen = document.getElementById('btn-fullscreen');

  const urlParams = new URLSearchParams(window.location.search);
  const initialParamTabId = urlParams.get('tabId') ? parseInt(urlParams.get('tabId'), 10) : null;

  function normalizeSpeed(speed) {
    const value = Number(speed);
    return Math.min(12, Math.max(0.1, Number.isFinite(value) ? Number(value.toFixed(2)) : 1));
  }

  function updateSpeedUI(speed = currentSpeed) {
    currentSpeed = normalizeSpeed(speed);
    const formatted = currentSpeed.toFixed(2) + 'x';
    sliderBubble.textContent = formatted;
    textCurrentSpeed.textContent = formatted;
    rateSlider.value = currentSpeed;
    const percent = ((currentSpeed - 0.1) / (12 - 0.1)) * 100;
    rateSlider.style.setProperty('--range-progress', `${percent}%`);
    renderFavorites();
  }

  function formatTime(secs) {
    if (!Number.isFinite(secs) || secs < 0) return '0:00';
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    return h > 0 ? `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}` : `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  function paintSeek(percent) {
    const value = Math.max(0, Math.min(100, Number(percent) || 0));
    // CSS uses the same two colors for every seeker; only the percentage changes.
    seekBar.style.setProperty('--range-progress', `${value}%`);
  }

  function loadTabs(preferredTabId = targetTabId || initialParamTabId) {
    chrome.tabs.query({ windowType: 'normal' }, tabs => {
      const candidates = (tabs || []).filter(tab =>
        tab.id != null && tab.url &&
        !tab.url.startsWith('chrome://') &&
        !tab.url.startsWith('chrome-extension://') &&
        !tab.url.startsWith('edge://') &&
        !tab.url.startsWith('about:')
      );

      if (!candidates.length) {
        tabSelect.innerHTML = '';
        const opt = document.createElement('option');
        opt.textContent = 'No video tabs found';
        tabSelect.appendChild(opt);
        targetTabId = null;
        return;
      }

      // Only keep tabs that actually contain a video element. Check every frame so
      // players embedded in iframes (including many site-specific players) count.
      const checks = candidates.map(tab => new Promise(resolve => {
        chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          func: () => {
            try {
              return !!document.querySelector('video');
            } catch (_) {
              return false;
            }
          }
        }, results => {
          if (chrome.runtime.lastError) return resolve(null);
          resolve({ tab, hasVideo: (results || []).some(r => r && r.result === true) });
        });
      }));

      Promise.all(checks).then(results => {
        const videoTabs = results.filter(Boolean).filter(item => item.hasVideo).map(item => item.tab);
        tabSelect.innerHTML = '';

        if (!videoTabs.length) {
          const opt = document.createElement('option');
          opt.textContent = 'No video tabs found';
          tabSelect.appendChild(opt);
          targetTabId = null;
          return;
        }

        const selected = videoTabs.find(tab => tab.id === preferredTabId) || videoTabs[0];
        targetTabId = selected.id;

        videoTabs.forEach(tab => {
          const opt = document.createElement('option');
          opt.value = tab.id;
          opt.textContent = (tab.audible ? '🔊 ' : '') + (tab.title || tab.url);
          if (tab.id === selected.id) opt.selected = true;
          tabSelect.appendChild(opt);
        });
        ensureScriptAndSync(targetTabId);
      });
    });
  }

  tabSelect.addEventListener('change', () => {
    targetTabId = parseInt(tabSelect.value, 10);
    actualSpeed = currentSpeed;
    ensureScriptAndSync(targetTabId);
  });

  btnReloadTabs.addEventListener('click', () => loadTabs(targetTabId));
  chrome.tabs.onRemoved.addListener(closedTabId => {
    if (closedTabId === targetTabId) {
      targetTabId = null;
      loadTabs();
    }
  });

  function ensureScriptAndSync(tabId) {
    if (!tabId) return;
    chrome.tabs.sendMessage(tabId, { action: 'PING' }, res => {
      if (chrome.runtime.lastError || !res) {
        chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['content.js'] }, () => {
          setTimeout(syncState, 80);
        });
      } else {
        syncState();
      }
    });
  }

  function sendTargetMessage(msg, callback) {
    if (!targetTabId) return callback && callback({ success: false, hasVideo: false });
    chrome.tabs.sendMessage(targetTabId, msg, response => {
      if (chrome.runtime.lastError) {
        ensureScriptAndSync(targetTabId);
        if (callback) callback({ success: false });
      } else if (callback) callback(response);
    });
  }

  function selectSpeed(speed, persist = true) {
    currentSpeed = normalizeSpeed(speed);
    updateSpeedUI(currentSpeed);
    if (persist) chrome.storage.sync.set({ speed: currentSpeed });
  }

  // Explicit user action only. Favourite selection and Apply Speed never create a lock.
  function applySpeed(speed = currentSpeed, callback) {
    const selected = normalizeSpeed(speed);
    currentSpeed = selected;
    updateSpeedUI(selected);
    sendTargetMessage({ action: 'APPLY_SPEED', speed: selected }, res => {
      if (res && res.success && Number.isFinite(res.speed)) actualSpeed = normalizeSpeed(res.speed);
      else actualSpeed = selected;
      currentSpeed = actualSpeed;
      updateSpeedUI(currentSpeed);
      chrome.storage.sync.set({ speed: currentSpeed });
      if (callback) callback(res);
    });
  }

  function applyNativeState(state) {
    if (!state || !state.hasVideo) return;
    if (Number.isFinite(state.speed)) {
      const nextSpeed = normalizeSpeed(state.speed);
      if (Math.abs(nextSpeed - actualSpeed) > 0.005) {
        actualSpeed = nextSpeed;
        currentSpeed = actualSpeed;
        updateSpeedUI(currentSpeed);
      }
    }
    if (!draggingSeek) {
      const percent = state.duration > 0 ? (state.currentTime / state.duration) * 100 : 0;
      const safePercent = Math.max(0, Math.min(100, percent));
      // Avoid identical DOM writes; this keeps the native-style progress indicator stable.
      if (Math.abs(Number(seekBar.value) - safePercent) > 0.05) {
        seekBar.value = safePercent;
        paintSeek(safePercent);
      }
      const formattedTime = `${formatTime(state.currentTime)} / ${formatTime(state.duration)}`;
      if (timeDisplay.textContent !== formattedTime) timeDisplay.textContent = formattedTime;
    }
    updatePlayIcon(!!state.paused);
    updateMuteIcon(!!state.muted);
  }

  function syncState() {
    sendTargetMessage({ action: 'GET_STATUS' }, res => {
      if (!res || !res.hasVideo) {
        timeDisplay.textContent = '0:00 / 0:00';
        seekBar.value = 0;
        paintSeek(0);
        return;
      }
      applyNativeState(res);
    });
  }

  function updateMuteIcon(muted) {
    if (muted) {
      // Muted state: speaker with an X.
      volIcon.innerHTML = '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="16" y1="9" x2="22" y2="15"/><line x1="22" y1="9" x2="16" y2="15"/>';
    } else {
      // Unmuted state: speaker with sound waves.
      volIcon.innerHTML = '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>';
    }
  }

  function updatePlayIcon(paused) {
    ctrlPlayIcon.innerHTML = paused
      ? '<polygon points="6 3 20 12 6 21 6 3"/>'
      : '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>';
  }

  rateSlider.addEventListener('input', e => selectSpeed(e.target.value));
  btnSliderMinus.addEventListener('click', () => selectSpeed(currentSpeed - 0.01));
  btnSliderPlus.addEventListener('click', () => selectSpeed(currentSpeed + 0.01));
  btnSubPoint1.addEventListener('click', () => selectSpeed(currentSpeed - 0.10));
  btnAddPoint1.addEventListener('click', () => selectSpeed(currentSpeed + 0.10));
  // Reset is explicitly requested to apply immediately.
  btnReset.addEventListener('click', () => applySpeed(1));
  btnResetFavorites.addEventListener('click', () => applySpeed(1));
  btnApplySpeed.addEventListener('click', () => applySpeed());

  btnCtrlPlay.addEventListener('click', () => {
    sendTargetMessage({ action: 'TOGGLE_PLAY' }, res => {
      if (res && res.paused !== undefined) updatePlayIcon(res.paused);
    });
  });

  btnSeekBack5.addEventListener('click', () => sendTargetMessage({ action: 'SEEK', offset: -5 }));
  btnSeekFwd5.addEventListener('click', () => sendTargetMessage({ action: 'SEEK', offset: 5 }));
  btnSeekBack10.addEventListener('click', () => sendTargetMessage({ action: 'SEEK', offset: -10 }));
  btnSeekFwd10.addEventListener('click', () => sendTargetMessage({ action: 'SEEK', offset: 10 }));
  btnFullscreen.addEventListener('click', () => sendTargetMessage({ action: 'TOGGLE_FULLSCREEN' }));

  // While the controller window is focused, use the arrow keys like a normal
  // video player. Ignore editable controls so sliders/selects keep their native
  // keyboard behavior.
  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea' || e.target?.isContentEditable) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      sendTargetMessage({ action: 'SEEK', offset: -5 });
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      sendTargetMessage({ action: 'SEEK', offset: 5 });
    } else if (e.key === ' ' || e.code === 'Space') {
      if (e.repeat) return;
      e.preventDefault();
      sendTargetMessage({ action: 'TOGGLE_PLAY' });
    }
  });

  seekBar.addEventListener('pointerdown', () => { draggingSeek = true; });
  seekBar.addEventListener('pointerup', () => { draggingSeek = false; syncState(); });
  seekBar.addEventListener('input', e => {
    const percent = Number(e.target.value);
    paintSeek(percent);
    sendTargetMessage({ action: 'SEEK_TO_PERCENT', percent });
  });

  btnVolumeMute.addEventListener('click', () => {
    sendTargetMessage({ action: 'TOGGLE_MUTE' }, res => {
      if (res && res.success) updateMuteIcon(!!res.muted);
    });
  });

  // Persist the exact theme state selected by the user. It is restored when
  // the controller is reopened or the browser is restarted.
  btnTheme.addEventListener('click', () => {
    const isDark = body.classList.contains('theme-dark');
    const newTheme = isDark ? 'light' : 'dark';
    body.classList.toggle('theme-dark', newTheme === 'dark');
    body.classList.toggle('theme-light', newTheme === 'light');
    chrome.storage.sync.set({ theme: newTheme });
  });

  function refreshControllerState() {
    const reloadTarget = id => {
      if (!id) {
        loadTabs(targetTabId);
        return;
      }
      btnRefresh.disabled = true;
      chrome.tabs.reload(id, {}, () => {
        if (chrome.runtime.lastError) {
          btnRefresh.disabled = false;
          return;
        }
        // Re-scan the tab after reload so it remains in the video-only list and
        // reconnect the controller to the new media element.
        const finish = () => {
          btnRefresh.disabled = false;
          loadTabs(id);
        };
        setTimeout(finish, 1200);
      });
    };

    if (targetTabId) reloadTarget(targetTabId);
    else loadTabs();
  }

  btnRefresh.addEventListener('click', refreshControllerState);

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
    const rounded = normalizeSpeed(currentSpeed);
    if (!favorites.some(f => normalizeSpeed(f) === rounded)) {
      favorites.push(rounded);
      favorites.sort((a, b) => a - b);
      chrome.storage.sync.set({ favorites });
      renderFavorites();
    }
  });

  btnCloseController.addEventListener('click', () => window.close());

  chrome.runtime.onMessage.addListener((message, sender) => {
    if (!message || message.action !== 'MEDIA_STATE_CHANGED') return;
    if (sender.tab && sender.tab.id !== targetTabId) return;
    applyNativeState(message.state);
  });

  chrome.storage.sync.get(['theme', 'speed', 'favorites'], res => {
    if (res.theme === 'light') body.classList.replace('theme-dark', 'theme-light');
    if (res.speed !== undefined) currentSpeed = normalizeSpeed(res.speed);
    if (res.favorites) favorites = res.favorites;
    actualSpeed = currentSpeed;
    updateSpeedUI(currentSpeed);
  });

  loadTabs();
});
