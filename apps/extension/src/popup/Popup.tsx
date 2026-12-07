import React, { useState, useEffect } from 'react'
import { CONFIG } from '../lib/config'

type View = 'connect' | 'session'

function detectPlatformFromUrl(url: string): string {
  if (/netflix\.com/i.test(url)) return 'Netflix'
  if (/primevideo\.com|amazon\.[^/]+\/(gp\/video|dp)/i.test(url)) return 'Amazon Prime'
  if (/youtube\.com/i.test(url)) return 'YouTube'
  if (/tubitv\.com/i.test(url)) return 'Tubi'
  if (/disneyplus\.com/i.test(url)) return 'Disney+'
  if (/max\.com|hbomax\.com/i.test(url)) return 'Max'
  if (/hulu\.com/i.test(url)) return 'Hulu'
  if (/crunchyroll\.com/i.test(url)) return 'Crunchyroll'
  return 'Universal HTML5'
}

export default function Popup() {
  const [view, setView] = useState<View>('connect')
  const [tab, setTab] = useState<'create' | 'join'>('join')
  const [name, setName] = useState('')
  const [roomCode, setRoomCode] = useState('PLUTO-CINEMA')
  const [connectedRoom, setConnectedRoom] = useState('')
  const [isConnected, setIsConnected] = useState(false)
  const [platform, setPlatform] = useState('Detecting…')
  const [serverUrl, setServerUrl] = useState<string>(CONFIG.SERVER_URL)
  const [showSettings, setShowSettings] = useState(false)
  const [toast, setToast] = useState('')

  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const url = tabs[0]?.url || ''
      setPlatform(detectPlatformFromUrl(url))
    })

    chrome.runtime.sendMessage({ type: 'GET_STATE' }, (response: any) => {
      if (response) {
        setIsConnected(!!response.isConnected)
        if (response.roomId) {
          setConnectedRoom(response.roomId)
          setView('session')
        }
      }
    })
    chrome.storage.local.get(['roomCode', 'userName', 'serverUrl'], (d: any) => {
      if (d.userName) setName(d.userName)
      if (d.serverUrl) setServerUrl(d.serverUrl)
      if (d.roomCode) {
        setRoomCode(d.roomCode)
        setConnectedRoom((prev) => prev || d.roomCode)
        setView('session')
      }
    })

    const listener = (message: any) => {
      if (message.type === 'CONNECTION_STATUS') {
        setIsConnected(message.connected)
      }
    }
    chrome.runtime.onMessage.addListener(listener)
    return () => chrome.runtime.onMessage.removeListener(listener)
  }, [])

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 2200) }

  const createRoom = () => {
    if (!name.trim()) return showToast('Enter your name')
    chrome.runtime.sendMessage({ type: 'CREATE_ROOM', userName: name.trim(), userColor: '#f0c060' }, (res: any) => {
      if (res?.roomId) {
        setConnectedRoom(res.roomId)
        setView('session')
      }
    })
  }

  const joinRoom = () => {
    if (!name.trim()) return showToast('Enter your name')
    const code = roomCode.trim().toUpperCase()
    if (code.length < 3) return showToast('Enter a room code or slug (min 3 chars)')
    chrome.runtime.sendMessage({ type: 'JOIN_ROOM', roomId: code, userName: name.trim(), userColor: '#f0c060' }, () => {
      setConnectedRoom(code)
      setView('session')
    })
  }

  const leave = () => {
    chrome.runtime.sendMessage({ type: 'DISCONNECT' })
    setConnectedRoom('')
    setView('connect')
  }

  const hookCurrentPage = () => {
    chrome.permissions.request({ origins: ['<all_urls>'] }, (granted) => {
      if (!granted) {
        showToast('Permission required for Universal Mode')
        return
      }
      chrome.runtime.sendMessage({ type: 'HOOK_CURRENT_TAB' }, (res: any) => {
        if (res?.ok) showToast('Hooked video on this page!')
        else showToast(res?.error || 'Could not hook page')
      })
    })
  }

  const saveServerUrl = () => {
    const clean = serverUrl.trim().replace(/\/+$/, '') || CONFIG.SERVER_URL
    setServerUrl(clean)
    chrome.storage.local.set({ serverUrl: clean }, () => {
      showToast('Server URL saved!')
      setShowSettings(false)
    })
  }

  const copyLink = () => {
    const base = (serverUrl || CONFIG.SERVER_URL).replace(/\/+$/, '')
    const url = `${base}/join/${connectedRoom}`
    navigator.clipboard.writeText(url).then(() => showToast('Link copied!')).catch(() => {
      showToast('Copy failed')
    })
  }

  const s: Record<string, React.CSSProperties> = {
    container: { padding: 16, minHeight: 400, background: '#06080f', color: '#e8eaf0', fontFamily: "'DM Sans', system-ui, sans-serif" },
    logo: { color: '#f0c060', fontWeight: 700, fontSize: 18, marginBottom: 6, textAlign: 'center' },
    badge: { textAlign: 'center', fontSize: 11, color: '#67e8f9', marginBottom: 14 },
    label: { color: '#7a8199', fontSize: 11, marginBottom: 4, display: 'block' },
    input: { width: '100%', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '9px 12px', color: '#e8eaf0', fontFamily: 'inherit', fontSize: 13, outline: 'none', marginBottom: 10, boxSizing: 'border-box' },
    btn: { width: '100%', background: 'linear-gradient(135deg, #f0c060, #f0a03c)', border: 'none', borderRadius: 10, padding: '11px 0', color: '#06080f', fontWeight: 700, fontSize: 13, cursor: 'pointer', marginTop: 6 },
    btnSecondary: { width: '100%', background: 'rgba(103,232,249,0.12)', border: '1px solid rgba(103,232,249,0.28)', borderRadius: 10, padding: '9px 0', color: '#67e8f9', fontWeight: 600, fontSize: 12, cursor: 'pointer', marginTop: 8 },
    btnDanger: { width: '100%', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,96,96,0.3)', borderRadius: 10, padding: '9px 0', color: '#ff6060', fontSize: 12, cursor: 'pointer', marginTop: 8 },
    tabs: { display: 'flex', gap: 12, marginBottom: 12 },
    roomCode: { fontFamily: "'DM Mono',monospace", color: '#f0c060', background: 'rgba(240,192,96,0.12)', border: '1px solid rgba(240,192,96,0.2)', borderRadius: 8, padding: '6px 12px', letterSpacing: 2, fontSize: 15, textAlign: 'center', marginBottom: 10 },
    toast: { position: 'fixed', bottom: 10, left: '50%', transform: 'translateX(-50%)', background: '#0e1117', border: '1px solid rgba(240,192,96,0.3)', borderRadius: 8, padding: '6px 12px', color: '#67e8f9', fontSize: 11, zIndex: 100, whiteSpace: 'nowrap' },
  }

  return (
    <div style={s.container}>
      <div style={s.logo}>Pluto Cinema</div>
      <div style={s.badge}>Detected: {platform}</div>

      {view === 'session' ? (
        <>
          <div style={s.roomCode}>{connectedRoom}</div>
          <div style={{ color: isConnected ? '#4ade80' : '#ff6060', fontSize: 12, textAlign: 'center', marginBottom: 10 }}>
            {isConnected ? '● Connected & Ready' : '○ Connecting…'}
          </div>
          <button style={s.btn} onClick={copyLink}>Copy Invite Link</button>
          <button style={s.btnSecondary} onClick={hookCurrentPage}>✨ Hook This Page (Universal Mode)</button>
          <button style={s.btnDanger} onClick={leave}>Leave Room</button>
        </>
      ) : (
        <>
          <span style={s.label}>Your name</span>
          <input style={s.input} placeholder="Enter your name" value={name} onChange={(e) => setName(e.target.value)} />

          <div style={s.tabs}>
            <button
              style={{ fontSize: 13, fontWeight: 600, color: tab === 'join' ? '#f0c060' : '#7a8199', borderBottom: tab === 'join' ? '2px solid #f0c060' : 'none', paddingBottom: 4, cursor: 'pointer', background: 'none', borderTop: 'none', borderLeft: 'none', borderRight: 'none' }}
              onClick={() => setTab('join')}
            >Join / Couple Room</button>
            <button
              style={{ fontSize: 13, fontWeight: 600, color: tab === 'create' ? '#f0c060' : '#7a8199', borderBottom: tab === 'create' ? '2px solid #f0c060' : 'none', paddingBottom: 4, cursor: 'pointer', background: 'none', borderTop: 'none', borderLeft: 'none', borderRight: 'none' }}
              onClick={() => setTab('create')}
            >New Code</button>
          </div>

          {tab === 'join' ? (
            <>
              <span style={s.label}>Room Code or Permanent Slug</span>
              <input
                style={{ ...s.input, fontFamily: "'DM Mono',monospace", letterSpacing: 1, textTransform: 'uppercase' }}
                placeholder="PLUTO-CINEMA"
                maxLength={30}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === 'Enter' && joinRoom()}
              />
              <button style={s.btn} onClick={joinRoom}>Join Room</button>
            </>
          ) : (
            <button style={s.btn} onClick={createRoom}>Create Room</button>
          )}
        </>
      )}

      <button
        onClick={() => setShowSettings((x) => !x)}
        style={{ background: 'none', border: 'none', color: '#7a8199', fontSize: 11, cursor: 'pointer', marginTop: 12, width: '100%' }}
      >
        {showSettings ? 'Hide Server Settings' : '⚙ Server URL Settings'}
      </button>

      {showSettings && (
        <div style={{ marginTop: 8 }}>
          <input
            style={s.input}
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
            placeholder="https://watch.somniread.com"
          />
          <button style={s.btnSecondary} onClick={saveServerUrl}>Save Server URL</button>
        </div>
      )}

      {toast && <div style={s.toast}>{toast}</div>}
    </div>
  )
}
