import { io, Socket } from 'socket.io-client'
import { CONFIG, getConfiguredServerUrl } from '../lib/config'

let socket: Socket | null = null
let currentRoom: string | null = null
let currentUser: string | null = null
let currentColor: string = '#f0c060'
let activeServerUrl: string = CONFIG.SERVER_URL

chrome.runtime.onInstalled.addListener(() => {
  // Keep serverUrl/userName if already configured, clear stale roomCode on fresh install
  chrome.storage.local.remove(['roomCode'])
})

async function createOrGetSocket(): Promise<Socket> {
  const configuredUrl = await getConfiguredServerUrl()
  if (socket && socket.connected && activeServerUrl === configuredUrl) return socket

  if (socket) {
    socket.removeAllListeners()
    socket.disconnect()
    socket = null
  }

  activeServerUrl = configuredUrl
  socket = io(configuredUrl, {
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 15,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 10000,
  })

  socket.on('connect', () => {
    broadcastStatus(true)
    if (currentRoom && currentUser) {
      socket!.emit('join', { roomCode: currentRoom, userName: currentUser, userColor: currentColor, maxViewers: 10 })
    }
    broadcastToContentScripts({ type: 'STATE', roomId: currentRoom, users: [], socketId: socket?.id })
  })

  socket.on('disconnect', () => {
    broadcastStatus(false)
    broadcastToContentScripts({ type: 'STATE', roomId: null, users: [] })
  })

  socket.on('connect_error', () => {
    broadcastStatus(false)
  })

  // Playback sync
  socket.on('sync_play', (data) => broadcastToContentScripts({ type: 'SYNC_PLAY', time: data.currentTime, serverTime: data.serverTime }))
  socket.on('sync_pause', (data) => broadcastToContentScripts({ type: 'SYNC_PAUSE', time: data.currentTime, serverTime: data.serverTime }))
  socket.on('sync_seek', (data) => broadcastToContentScripts({ type: 'SYNC_SEEK', time: data.currentTime, serverTime: data.serverTime }))

  // Chat, reactions, couple events
  socket.on('chat_msg', (data) => broadcastToContentScripts({ type: 'CHAT_MSG', name: data.userName, text: data.message, color: data.color, timestamp: data.timestamp }))
  socket.on('reaction', (data) => broadcastToContentScripts({ type: 'REACTION', emoji: data.emoji, from: data.from }))
  socket.on('user_joined', (data) => broadcastToContentScripts({ type: 'USER_JOINED', user: { id: data.id, name: data.name } }))
  socket.on('user_left', (data) => broadcastToContentScripts({ type: 'USER_LEFT', name: data.name }))
  socket.on('room_users', (users) => broadcastToContentScripts({ type: 'ROOM_USERS', users }))
  socket.on('intermission_start', (state) => broadcastToContentScripts({ type: 'INTERMISSION_START', state }))
  socket.on('intermission_end', () => broadcastToContentScripts({ type: 'INTERMISSION_END' }))
  socket.on('poke', (data) => broadcastToContentScripts({ type: 'POKE', ...data }))

  // FaceCam / Voice WebRTC signaling relay
  socket.on('cam_peers', (data) => broadcastToContentScripts({ type: 'CAM_PEERS', ...data, selfId: socket?.id }))
  socket.on('cam_join', (data) => broadcastToContentScripts({ type: 'CAM_JOIN', ...data }))
  socket.on('cam_offer', (data) => broadcastToContentScripts({ type: 'CAM_OFFER', ...data }))
  socket.on('cam_answer', (data) => broadcastToContentScripts({ type: 'CAM_ANSWER', ...data }))
  socket.on('cam_ice', (data) => broadcastToContentScripts({ type: 'CAM_ICE', ...data }))
  socket.on('cam_leave', (data) => broadcastToContentScripts({ type: 'CAM_LEAVE', ...data }))

  socket.on('room_state', (data) => {
    broadcastToContentScripts({ type: 'ROOM_USERS', users: data.users || [] })
    if (data.currentTime) {
      if (data.isPlaying) broadcastToContentScripts({ type: 'SYNC_PLAY', time: data.currentTime, serverTime: data.serverTime })
      else broadcastToContentScripts({ type: 'SYNC_SEEK', time: data.currentTime, serverTime: data.serverTime })
    }
  })

  socket.on('request_state_sync', () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.id && tabs[0]?.url && !tabs[0].url.startsWith('chrome')) {
        const cleanUrl = tabs[0].url.replace(/[?&]sw_room=[^&]+/, '')
        socket!.emit('sync_url', { url: cleanUrl, videoType: 'iframe' })
      }
    })
  })

  return socket
}

function broadcastStatus(connected: boolean) {
  chrome.runtime.sendMessage({ type: 'CONNECTION_STATUS', connected }).catch(() => {})
}

async function connectAndJoin(roomCode: string, userName: string, userColor: string) {
  currentRoom = roomCode.toUpperCase().trim()
  currentUser = userName
  currentColor = userColor
  const sock = await createOrGetSocket()
  if (sock.connected) {
    sock.emit('join', { roomCode: currentRoom, userName, userColor, maxViewers: 10 })
  }
}

function broadcastToContentScripts(message: any) {
  chrome.tabs.query({}, (tabs) => {
    (tabs || []).forEach((tab) => {
      if (!tab.id || !tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) return
      chrome.tabs.sendMessage(tab.id, message, () => { void chrome.runtime.lastError })
    })
  })
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'CREATE_ROOM' || msg.type === 'JOIN_ROOM') {
    const rawId = (msg.roomId || msg.roomCode || generateRoomCode()).toUpperCase().trim()
    const userName = msg.userName || 'Guest'
    const userColor = msg.userColor || '#f0c060'
    chrome.storage.local.set({ roomCode: rawId, userName, userColor })
    connectAndJoin(rawId, userName, userColor).then(() => {
      sendResponse({ roomId: rawId })
    })
    return true
  }

  if (msg.type === 'GET_STATE') {
    sendResponse({
      roomId: currentRoom,
      isConnected: !!socket?.connected,
      socketId: socket?.id || null,
      users: [],
    })
    return true
  }

  if (msg.type === 'GET_SESSION') {
    chrome.storage.local.get(['roomCode', 'userName', 'userColor', 'serverUrl'], (data) => {
      sendResponse({ ...data, socketId: socket?.id || null })
    })
    return true
  }

  if (msg.type === 'GET_ICE_SERVERS') {
    getConfiguredServerUrl()
      .then((base) => fetch(`${base}/api/ice-servers`))
      .then((r) => r.json())
      .then((data) => sendResponse(data))
      .catch(() =>
        sendResponse({
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
          hasTurn: false,
        })
      )
    return true
  }

  if (msg.type === 'HOOK_CURRENT_TAB') {
    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      const tab = tabs[0]
      if (!tab?.id) {
        sendResponse({ ok: false, error: 'No active tab' })
        return
      }
      try {
        const files = chrome.runtime.getManifest().content_scripts?.[0]?.js || []
        if (!files.length) {
          sendResponse({ ok: false, error: 'Content script not found in manifest' })
          return
        }
        await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          files,
        })
        if (currentRoom) {
          chrome.tabs.sendMessage(tab.id, { type: 'FORCE_INIT', roomCode: currentRoom }, () => { void chrome.runtime.lastError })
        }
        sendResponse({ ok: true })
      } catch (err: any) {
        sendResponse({ ok: false, error: err?.message || 'Injection failed' })
      }
    })
    return true
  }

  if (msg.type === 'SEND_CHAT' && socket?.connected) {
    socket.emit('chat_msg', { message: msg.text, userName: msg.name || currentUser })
  }
  if (msg.type === 'SYNC_PLAY' && socket?.connected) socket.emit('sync_play', { currentTime: msg.time })
  if (msg.type === 'SYNC_PAUSE' && socket?.connected) socket.emit('sync_pause', { currentTime: msg.time })
  if (msg.type === 'SYNC_SEEK' && socket?.connected) socket.emit('sync_seek', { currentTime: msg.time })
  if (msg.type === 'SYNC_URL' && socket?.connected) socket.emit('sync_url', { url: msg.url, videoType: msg.videoType || 'iframe' })
  if (msg.type === 'SEND_REACTION' && socket?.connected) socket.emit('reaction', { emoji: msg.emoji })
  if (msg.type === 'INTERMISSION_START' && socket?.connected) socket.emit('intermission_start', { reason: msg.reason || 'Snack break 🍿' })
  if (msg.type === 'INTERMISSION_END' && socket?.connected) socket.emit('intermission_end')
  if (msg.type === 'POKE' && socket?.connected) socket.emit('poke', { kind: 'heart' })

  // FaceCam / Voice relay from content script -> Socket.IO
  if (msg.type === 'CAM_JOIN' && socket?.connected) socket.emit('cam_join', { roomId: currentRoom, userName: msg.userName || currentUser })
  if (msg.type === 'CAM_OFFER' && socket?.connected) socket.emit('cam_offer', { toId: msg.toId, offer: msg.offer, roomId: currentRoom })
  if (msg.type === 'CAM_ANSWER' && socket?.connected) socket.emit('cam_answer', { toId: msg.toId, answer: msg.answer, roomId: currentRoom })
  if (msg.type === 'CAM_ICE' && socket?.connected) socket.emit('cam_ice', { toId: msg.toId, candidate: msg.candidate, roomId: currentRoom })
  if (msg.type === 'CAM_LEAVE' && socket?.connected) socket.emit('cam_leave', { roomId: currentRoom })

  if (msg.type === 'DISCONNECT') {
    if (socket) { socket.removeAllListeners(); socket.disconnect(); socket = null }
    currentRoom = null
    chrome.storage.local.remove(['roomCode'])
    broadcastToContentScripts({ type: 'STATE', roomId: null, users: [] })
    broadcastStatus(false)
  }

  return false
})

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)]
  return code
}
