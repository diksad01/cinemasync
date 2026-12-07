(() => {
  if (window.__SW_NETFLIX_BRIDGE__) return;
  window.__SW_NETFLIX_BRIDGE__ = true;

  function getNetflixPlayer() {
    try {
      const api = window.netflix?.appContext?.state?.playerApp?.getAPI?.();
      const vp = api?.videoPlayer;
      if (!vp) return null;
      const ids = vp.getAllPlayerSessionIds?.() || [];
      if (!ids.length) return null;
      return vp.getVideoPlayerBySessionId(ids[0]) || null;
    } catch {
      return null;
    }
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || typeof event.data !== 'object') return;
    const { type, time } = event.data;
    if (!type || !String(type).startsWith('SW_NF_')) return;

    const player = getNetflixPlayer();
    const video = document.querySelector('video');

    if (type === 'SW_NF_SEEK' && typeof time === 'number') {
      if (player && typeof player.seek === 'function') {
        player.seek(Math.round(time * 1000));
      } else if (video) {
        video.currentTime = time;
      }
    } else if (type === 'SW_NF_PLAY') {
      if (player && typeof player.play === 'function') {
        player.play();
      } else if (video) {
        video.play().catch(() => {});
      }
    } else if (type === 'SW_NF_PAUSE') {
      if (player && typeof player.pause === 'function') {
        player.pause();
      } else if (video) {
        video.pause();
      }
    }
  });
})();
