// Action-driven media controller. The extension never locks or continuously enforces playback speed.
// It observes native media state without modifying the page's native player controls.
(function () {
  if (window.__vscInjected) return;
  window.__vscInjected = true;

  function queryAllMedia(root = document) {
    const list = [];
    try {
      root.querySelectorAll('video, audio').forEach(el => list.push(el));
    } catch (_) {}
    return list;
  }

  function getPrimaryVideo() {
    const all = queryAllMedia();
    const videos = all.filter(el => el.tagName.toLowerCase() === 'video');
    if (!videos.length) return all[0] || null;
    // Prefer the media element that is actually playing, then a visible video, then the first video.
    return videos.find(v => !v.paused && v.currentTime > 0) ||
      videos.find(v => v.getClientRects().length > 0) ||
      videos[0];
  }

  function getState(media = getPrimaryVideo()) {
    if (!media) return { hasVideo: false };
    return {
      hasVideo: true,
      paused: media.paused,
      currentTime: Number.isFinite(media.currentTime) ? media.currentTime : 0,
      duration: Number.isFinite(media.duration) ? media.duration : 0,
      muted: !!media.muted,
      volume: media.volume !== undefined ? media.volume : 1,
      speed: Number.isFinite(media.playbackRate) ? media.playbackRate : 1
    };
  }

  function notifyState(media) {
    try {
      chrome.runtime.sendMessage({ action: 'MEDIA_STATE_CHANGED', state: getState(media) });
    } catch (_) {}
  }

  function setPlaybackSpeed(rate) {
    const value = Math.min(12, Math.max(0.1, Number(rate)));
    if (!Number.isFinite(value)) return false;
    const media = getPrimaryVideo();
    if (!media) return false;
    try {
      // Explicit action only. Nothing in this script periodically writes playbackRate.
      media.playbackRate = value;
      notifyState(media);
      return true;
    } catch (_) {
      return false;
    }
  }

  const observed = new WeakSet();
  const lastProgressNotify = new WeakMap();
  function observeMedia(media) {
    if (!media || observed.has(media)) return;
    observed.add(media);
    // Native events are the source of truth. We never touch the media controls/controls property.
    ['play', 'pause', 'loadedmetadata', 'durationchange', 'ratechange', 'volumechange', 'seeking', 'seeked'].forEach(type => {
      media.addEventListener(type, () => notifyState(media));
    });
    media.addEventListener('timeupdate', () => {
      const now = performance.now();
      const last = lastProgressNotify.get(media) || 0;
      if (now - last >= 100) {
        lastProgressNotify.set(media, now);
        notifyState(media);
      }
    });
  }

  function observeAllMedia() {
    queryAllMedia().forEach(observeMedia);
  }

  // Only inspect newly-added nodes instead of rescanning the entire document on every mutation.
  // This avoids unnecessary work on dynamic players such as YouTube and leaves their native UI alone.
  const observer = new MutationObserver(mutations => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        const el = /** @type {Element} */ (node);
        if (el.matches && el.matches('video, audio')) observeMedia(el);
        try { el.querySelectorAll('video, audio').forEach(observeMedia); } catch (_) {}
      }
    }
  });
  if (document.documentElement) observer.observe(document.documentElement, { childList: true, subtree: true });
  observeAllMedia();

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const video = getPrimaryVideo();
    switch (message.action) {
      case 'PING':
        sendResponse({ status: 'ready', hasVideo: !!video });
        break;

      case 'APPLY_SPEED':
        sendResponse({
          success: setPlaybackSpeed(message.speed),
          speed: video ? video.playbackRate : undefined,
          hasVideo: !!video
        });
        break;

      case 'TOGGLE_PLAY':
        if (!video) {
          sendResponse({ success: false, hasVideo: false });
          break;
        }
        if (video.paused) {
          video.play().then(() => {
            notifyState(video);
            sendResponse({ success: true, paused: video.paused });
          }).catch(() => sendResponse({ success: false, paused: video.paused }));
          return true;
        }
        video.pause();
        notifyState(video);
        sendResponse({ success: true, paused: video.paused });
        break;

      case 'SEEK':
        if (video) {
          const duration = Number.isFinite(video.duration) ? video.duration : Infinity;
          video.currentTime = Math.max(0, Math.min(duration, video.currentTime + Number(message.offset || 0)));
          notifyState(video);
          sendResponse({ success: true, currentTime: video.currentTime });
        } else sendResponse({ success: false, hasVideo: false });
        break;

      case 'SEEK_TO_PERCENT':
        if (video && Number.isFinite(video.duration) && video.duration > 0) {
          const percent = Math.max(0, Math.min(100, Number(message.percent)));
          video.currentTime = (percent / 100) * video.duration;
          notifyState(video);
          sendResponse({ success: true, currentTime: video.currentTime });
        } else sendResponse({ success: false, hasVideo: false });
        break;

      case 'TOGGLE_MUTE':
        if (video) {
          video.muted = !video.muted;
          notifyState(video);
          sendResponse({ success: true, muted: video.muted, volume: video.volume });
        } else sendResponse({ success: false, hasVideo: false });
        break;

      case 'TOGGLE_FULLSCREEN':
        if (!video) {
          sendResponse({ success: false, hasVideo: false });
          break;
        }
        if (document.fullscreenElement) {
          const exit = document.exitFullscreen || document.webkitExitFullscreen;
          if (exit) exit.call(document);
          sendResponse({ success: true });
          break;
        }
        // Prefer the site's player wrapper when one owns the native controls.
        // YouTube's controls, for example, belong to .html5-video-player rather
        // than the <video> element itself. Falling back to the video preserves
        // native controls on players that expose them directly on <video>.
        const fullscreenTarget =
          video.closest('.html5-video-player') ||
          (video.controls ? video : null) ||
          video;
        const req = fullscreenTarget.requestFullscreen ||
          fullscreenTarget.webkitRequestFullscreen ||
          fullscreenTarget.mozRequestFullScreen ||
          fullscreenTarget.msRequestFullscreen;
        if (req) {
          try {
            const result = req.call(fullscreenTarget);
            if (result && typeof result.catch === 'function') result.catch(() => {});
          } catch (_) {}
        }
        sendResponse({ success: true });
        break;

      case 'GET_STATUS':
        sendResponse(getState(video));
        break;

      default:
        sendResponse({ success: false, error: 'unknown_action' });
    }
    return true;
  });
})();
