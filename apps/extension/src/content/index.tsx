import React from 'react'
import ReactDOM from 'react-dom/client'
import Sidebar from './Sidebar'
import FaceCamOverlay from './FaceCamOverlay'
import { getAdapter } from './adapters'

const HARD_SEEK_THRESHOLD = 1.8
const MICRO_SYNC_THRESHOLD = 0.35
const DEBOUNCE_MS = 250

let videoEl: HTMLVideoElement | null = null
let isSyncing = false
let initialized = false
let debounceTimer: ReturnType<typeof setTimeout>
let rateResetTimer: ReturnType<typeof setTimeout>
const adapter = getAdapter()

function waitForVideo(cb: (v: HTMLVideoElement) => void) {
  const v = adapter.findVideo()
  if (v) { cb(v); return }
  const obs = new MutationObserver(() => {
    const found = adapter.findVideo()
    if (found) {
      obs.disconnect()
      cb(found)
    }
  })
  if (document.body) {
    obs.observe(document.body, { childList: true, subtree: true })
  }
}

function attachVideoListeners(vid: HTMLVideoElement) {
  if (videoEl === vid) return
  videoEl = vid

  vid.addEventListener('play', () => {
    if (isSyncing || adapter.isAdPlaying()) return
    clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      chrome.runtime.sendMessage({ type: 'SYNC_PLAY', time: adapter.getCurrentTime(vid) })
    }, DEBOUNCE_MS)
  })

  vid.addEventListener('pause', () => {
    if (isSyncing || adapter.isAdPlaying()) return
    clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      chrome.runtime.sendMessage({ type: 'SYNC_PAUSE', time: adapter.getCurrentTime(vid) })
    }, DEBOUNCE_MS)
  })

  vid.addEventListener('seeked', () => {
    if (isSyncing || adapter.isAdPlaying()) return
    clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      chrome.runtime.sendMessage({ type: 'SYNC_SEEK', time: adapter.getCurrentTime(vid) })
    }, DEBOUNCE_MS)
  })
}

// Re-hook video on YouTube SPA navigation or DOM swaps
window.addEventListener('yt-navigate-finish', () => {
  setTimeout(() => {
    const v = adapter.findVideo()
    if (v) attachVideoListeners(v)
  }, 500)
})

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'FORCE_INIT' && msg.roomCode) {
    init(msg.roomCode)
    return
  }

  // Refresh video reference in case SPA swapped the element
  if (!videoEl || !document.contains(videoEl)) {
    videoEl = adapter.findVideo()
    if (videoEl) attachVideoListeners(videoEl)
  }
  if (!videoEl || adapter.isAdPlaying()) return

  if (msg.type === 'SYNC_PLAY') {
    isSyncing = true
    const cur = adapter.getCurrentTime(videoEl)
    const drift = msg.time - cur
    const absDrift = Math.abs(drift)

    if (absDrift > HARD_SEEK_THRESHOLD) {
      videoEl.playbackRate = 1.0
      adapter.seek(videoEl, msg.time)
    } else if (absDrift > MICRO_SYNC_THRESHOLD && !videoEl.paused) {
      videoEl.playbackRate = drift > 0 ? 1.04 : 0.96
      clearTimeout(rateResetTimer)
      rateResetTimer = setTimeout(() => {
        if (videoEl) videoEl.playbackRate = 1.0
      }, 2800)
    }
    adapter.play(videoEl)
    setTimeout(() => { isSyncing = false }, 350)
  }

  if (msg.type === 'SYNC_PAUSE') {
    isSyncing = true
    videoEl.playbackRate = 1.0
    adapter.pause(videoEl)
    if (Math.abs(adapter.getCurrentTime(videoEl) - msg.time) > MICRO_SYNC_THRESHOLD) {
      adapter.seek(videoEl, msg.time)
    }
    setTimeout(() => { isSyncing = false }, 350)
  }

  if (msg.type === 'SYNC_SEEK') {
    isSyncing = true
    videoEl.playbackRate = 1.0
    adapter.seek(videoEl, msg.time)
    setTimeout(() => { isSyncing = false }, 350)
  }
})

function init(roomCode: string, userName = 'Guest') {
  if (initialized) return
  if (window.top !== window.self) {
    // Inside iframe: only hook video listeners, let top window render UI
    waitForVideo((vid) => attachVideoListeners(vid))
    return
  }
  initialized = true

  const existing = document.getElementById('somniwatch-sidebar-host')
  if (existing) existing.remove()

  const host = document.createElement('div')
  host.id = 'somniwatch-sidebar-host'
  host.style.cssText = 'position:fixed;top:0;right:0;z-index:2147483647;width:0;height:0;'
  document.body.appendChild(host)

  const shadow = host.attachShadow({ mode: 'open' })
  const container = document.createElement('div')
  shadow.appendChild(container)

  const style = document.createElement('style')
  style.textContent = getSidebarStyles()
  shadow.appendChild(style)

  ReactDOM.createRoot(container).render(
    <>
      <Sidebar roomCode={roomCode} platformName={adapter.name} />
      <FaceCamOverlay userName={userName} />
    </>
  )

  waitForVideo((vid) => {
    attachVideoListeners(vid)
    const cleanUrl = location.href.replace(/[?&]sw_room=[^&]+/, '')
    chrome.runtime.sendMessage({ type: 'SYNC_URL', url: cleanUrl, videoType: 'iframe' })
  })
}

const urlParams = new URLSearchParams(location.search)
const swRoom = urlParams.get('sw_room')

if (swRoom && swRoom.trim().length >= 3) {
  const code = swRoom.trim().toUpperCase()
  chrome.storage.local.get(['userName', 'userColor'], (stored: any) => {
    const name = stored.userName || 'Guest'
    const color = stored.userColor || '#f0c060'
    chrome.storage.local.set({ roomCode: code, userName: name, userColor: color })
    chrome.runtime.sendMessage({ type: 'JOIN_ROOM', roomId: code, userName: name, userColor: color })
    init(code, name)
  })
} else {
  chrome.runtime.sendMessage({ type: 'GET_SESSION' }, (data: any) => {
    if (!data?.roomCode) return
    init(data.roomCode, data.userName || 'Guest')
  })
}

function getSidebarStyles() {
  return `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    .sw-sidebar { position:fixed; top:0; right:0; width:340px; height:100vh;
      background:rgba(6,8,15,0.96); border-left:1px solid rgba(240,192,96,0.2);
      font-family:'DM Sans',system-ui,sans-serif; display:flex; flex-direction:column;
      transition:transform 0.3s; backdrop-filter:blur(16px); color:#e8eaf0; font-size:13px; }
    .sw-sidebar.collapsed { transform:translateX(340px); }
    .sw-header { padding:12px 14px; border-bottom:1px solid rgba(255,255,255,0.07);
      display:flex; align-items:center; gap:10px; }
    .sw-title { font-weight:700; font-size:14px; color:#f0c060; }
    .sw-sub { font-size:11px; color:#7a8199; }
    .sw-mini-btn { background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.1);
      border-radius:6px; padding:3px 6px; cursor:pointer; font-size:13px; }
    .sw-close { background:none; border:none; color:#7a8199; cursor:pointer; font-size:18px; margin-left:4px; }
    .sw-intermission-bar { padding:8px 14px; background:rgba(240,192,96,0.14); border-bottom:1px solid rgba(240,192,96,0.25);
      display:flex; justify-content:space-between; align-items:center; font-size:11px; color:#f0c060; }
    .sw-intermission-bar button { background:#f0c060; color:#06080f; border:none; border-radius:6px; padding:3px 8px; font-weight:700; cursor:pointer; font-size:11px; }
    .sw-users { padding:8px 14px; border-bottom:1px solid rgba(255,255,255,0.05);
      display:flex; gap:6px; flex-wrap:wrap; }
    .sw-pill { background:rgba(240,192,96,0.12); border:1px solid rgba(240,192,96,0.2);
      border-radius:100px; padding:2px 10px; font-size:11px; color:#e8eaf0; }
    .sw-messages { flex:1; overflow-y:auto; padding:10px 14px; display:flex; flex-direction:column; gap:6px; }
    .sw-msg-system { color:#7a8199; font-size:11px; text-align:center; font-style:italic; }
    .sw-msg-own { align-self:flex-end; background:rgba(240,192,96,0.18); padding:6px 10px; border-radius:10px 10px 2px 10px; max-width:85%; }
    .sw-msg-other { align-self:flex-start; background:rgba(255,255,255,0.06); padding:6px 10px; border-radius:10px 10px 10px 2px; max-width:85%; }
    .sw-msg-name { font-size:10px; font-weight:600; color:#f0c060; margin-bottom:2px; }
    .sw-input-row { padding:10px 14px; border-top:1px solid rgba(255,255,255,0.07); display:flex; gap:8px; }
    .sw-input { flex:1; background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.1);
      border-radius:8px; color:#e8eaf0; font-family:inherit; font-size:13px; padding:8px 12px; outline:none; }
    .sw-input:focus { border-color:rgba(240,192,96,0.4); }
    .sw-send { background:linear-gradient(135deg,#f0c060,#f0a03c); border:none; border-radius:8px;
      color:#06080f; font-weight:700; font-size:13px; padding:8px 14px; cursor:pointer; }
    .sw-tab { position:fixed; top:50%; right:0; transform:translateY(-50%);
      background:rgba(6,8,15,0.95); border:1px solid rgba(240,192,96,0.3); border-right:none;
      border-radius:8px 0 0 8px; padding:10px 6px; cursor:pointer; color:#f0c060;
      font-family:'DM Sans',system-ui,sans-serif; font-size:12px; font-weight:700;
      writing-mode:vertical-lr; display:none; }
    .sw-tab.visible { display:block; }
    .sw-emoji-row { display:flex; justify-content:center; gap:6px; padding:6px 14px; border-top:1px solid rgba(255,255,255,0.05); }
    .sw-emoji-btn { background:none; border:none; font-size:16px; cursor:pointer; transition:0.15s; }
    .sw-emoji-btn:hover { transform:scale(1.25); }
    .sw-floating-emoji { position:fixed; bottom:90px; right:370px; font-size:44px; pointer-events:none; animation:swFloat 1.8s ease-out forwards; }
    .sw-poke-toast { position:fixed; top:20px; left:50%; transform:translateX(-50%); background:rgba(6,8,15,0.94);
      border:1px solid rgba(240,192,96,0.4); color:#f0c060; padding:8px 18px; border-radius:999px; font-weight:700; font-size:13px; box-shadow:0 12px 32px rgba(0,0,0,0.6); }
    .sw-cam-dock { position:fixed; z-index:2147483647; display:flex; flex-direction:column; gap:6px; cursor:grab; font-family:'DM Sans',system-ui,sans-serif; }
    .sw-cam-tiles { display:flex; gap:8px; }
    .sw-cam-tile { width:112px; height:84px; border-radius:12px; overflow:hidden; position:relative;
      background:#0e1117; border:1px solid rgba(240,192,96,0.35); box-shadow:0 8px 24px rgba(0,0,0,0.6); display:flex; align-items:center; justify-content:center; }
    .sw-cam-video { width:100%; height:100%; object-fit:cover; }
    .sw-cam-avatar { width:36px; height:36px; border-radius:50%; background:rgba(240,192,96,0.16); color:#f0c060; display:flex; align-items:center; justify-content:center; font-weight:700; }
    .sw-cam-label { position:absolute; bottom:0; inset-x:0; background:rgba(0,0,0,0.65); color:#e8eaf0; font-size:10px; padding:2px 6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .sw-cam-controls { display:flex; gap:6px; align-items:center; background:rgba(6,8,15,0.9); padding:5px 8px; border-radius:12px; border:1px solid rgba(255,255,255,0.12); }
    .sw-cam-btn { background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.12); color:#e8eaf0; border-radius:8px; padding:4px 8px; font-size:11px; font-weight:600; cursor:pointer; }
    .sw-cam-btn-gold { background:rgba(240,192,96,0.2); border-color:rgba(240,192,96,0.4); color:#f0c060; }
    .sw-cam-btn-red { background:rgba(255,96,96,0.2); border-color:rgba(255,96,96,0.4); color:#ff6060; }
    .sw-cam-err { font-size:10px; color:#ff6060; background:rgba(6,8,15,0.9); padding:3px 8px; border-radius:6px; }
    @keyframes swFloat { 0% { opacity:1; transform:translateY(0) scale(0.9); } 100% { opacity:0; transform:translateY(-80px) scale(1.2); } }
  `
}
