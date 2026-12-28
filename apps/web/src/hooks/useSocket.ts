import { useEffect, useRef } from 'react'
import { io, Socket } from 'socket.io-client'
import { useStore } from '@/store'
import { getSocketUrl } from '@/lib/api'

let globalSocket: Socket | null = null

export function getSocket() {
  return globalSocket
}

export function useSocket(roomId: string | null, userName: string, userColor: string, maxViewers?: number) {
  const socketRef = useRef<Socket | null>(null)
  const {
    setConnected,
    setUsers,
    setHostId,
    setVideoUrl,
    setControlMode,
    setActiveStream,
    setIntermission,
    setSubtitle,
    setCoupleData,
    setTinderMatch,
    setBufferingUsers,
    setLastPoke,
    setReadyNames,
    setLightsDimAt,
    setHandHolders,
    setLastTouchpoint,
    setWheelResult,
    setClockOffsetMs,
    addMessage,
    setRoom,
  } = useStore()

  useEffect(() => {
    if (!roomId || !userName) return

    const serverUrl = getSocketUrl()
    const socket = io(serverUrl, {
      transports: ['polling', 'websocket'],
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 15000,
    })
    socketRef.current = socket
    globalSocket = socket
    useStore.getState().bumpSocketVersion()

    const sendPing = () => {
      if (socket.connected) {
        socket.emit('sync_ping', { clientTime: Date.now() })
      }
    }

    socket.on('connect', () => {
      setConnected(true)
      socket.emit('join', { roomCode: roomId, userName, userColor, maxViewers: maxViewers || 10 })
      sendPing()
    })

    const pingInterval = setInterval(sendPing, 30000)

    socket.on('disconnect', () => setConnected(false))

    socket.on('sync_pong', ({ clientTime, serverTime }: { clientTime: number; serverTime: number }) => {
      const now = Date.now()
      const rtt = now - clientTime
      const offset = serverTime + rtt / 2 - now
      setClockOffsetMs(offset)
    })

    socket.on('room_state', (data) => {
      setUsers(data.users || [])
      if (data.videoUrl) setVideoUrl(data.videoUrl, data.videoType)
      if (data.controlMode) setControlMode(data.controlMode)
      if (!useStore.getState().localCinemaStream) {
        setActiveStream(data.activeStream || null)
      }
      setIntermission(data.intermission || null)
      if (data.subtitle?.vttContent) {
        setSubtitle({
          name: data.subtitle.name || 'Subtitles',
          rawVtt: data.subtitle.vttContent,
          offset: 0,
          fontSize: 'md',
          enabled: true,
        })
      }
      if (data.coupleData) setCoupleData(data.coupleData)
    })

    socket.on('room_users', (users) => setUsers(users || []))
    socket.on('host_info', ({ hostSocketId }) => setHostId(hostSocketId))
    socket.on('control_mode', ({ controlMode }) => {
      setControlMode(controlMode)
      addMessage({
        id: crypto.randomUUID(),
        userId: 'system',
        name: 'System',
        text: controlMode === 'host' ? 'Host-only playback control enabled' : 'Shared playback control enabled',
        timestamp: Date.now(),
        isSystem: true,
      })
    })

    socket.on('sync_buffer', ({ bufferingUsers }) => {
      setBufferingUsers(bufferingUsers || {})
    })

    socket.on('subtitle_sync', (sub) => {
      if (!sub || !sub.vttContent) {
        setSubtitle(null)
      } else {
        setSubtitle({
          name: sub.name || 'Subtitles',
          rawVtt: sub.vttContent,
          offset: 0,
          fontSize: 'md',
          enabled: true,
        })
        addMessage({
          id: crypto.randomUUID(),
          userId: 'system',
          name: 'System',
          text: `Subtitles loaded: ${sub.name}`,
          timestamp: Date.now(),
          isSystem: true,
        })
      }
    })

    socket.on('couple_state', (data) => {
      if (data) setCoupleData(data)
    })

    socket.on('tinder_match', (data) => {
      if (data?.movie) setTinderMatch(data)
    })

    socket.on('intermission_start', (state) => {
      setIntermission(state)
    })

    socket.on('intermission_end', () => {
      setIntermission(null)
    })

    socket.on('poke', ({ from, kind, timestamp }) => {
      setLastPoke({ from, kind: kind || 'heart', at: timestamp || Date.now() })
    })

    socket.on('ready_state', ({ readyNames }) => {
      setReadyNames(readyNames || [])
    })

    socket.on('lights_dim_start', ({ startedAt }) => {
      setLightsDimAt(startedAt || Date.now())
    })

    socket.on('hold_hand_state', ({ holders }) => {
      setHandHolders(holders || [])
    })

    socket.on('touchpoint', ({ from, label, emoji, timestamp }) => {
      setLastTouchpoint({ from, label, emoji, at: timestamp || Date.now() })
    })

    socket.on('wheel_spun', (data) => {
      setWheelResult(data)
    })

    socket.on('user_joined', ({ name }) => {
      addMessage({ id: crypto.randomUUID(), userId: 'system', name: 'System', text: `${name} joined`, timestamp: Date.now(), isSystem: true })
    })

    socket.on('user_left', ({ name }) => {
      addMessage({ id: crypto.randomUUID(), userId: 'system', name: 'System', text: `${name} left`, timestamp: Date.now(), isSystem: true })
    })

    socket.on('chat_msg', ({ message, userName: name, color, timestamp, id }) => {
      addMessage({ id: crypto.randomUUID(), userId: id, name, text: message, color, timestamp })
    })

    socket.on('sync_url', ({ url, videoType: vt }) => {
      setVideoUrl(url, vt)
      setActiveStream(null)
      addMessage({ id: crypto.randomUUID(), userId: 'system', name: 'System', text: 'Video changed', timestamp: Date.now(), isSystem: true })
    })

    socket.on('kicked', () => {
      addMessage({ id: crypto.randomUUID(), userId: 'system', name: 'System', text: 'You were removed from the room', timestamp: Date.now(), isSystem: true })
      socket.disconnect()
      setRoom(null)
    })

    socket.on('room_full', ({ maxViewers: limit }) => {
      addMessage({ id: crypto.randomUUID(), userId: 'system', name: 'System', text: `Room is full (${limit} viewer limit).`, timestamp: Date.now(), isSystem: true })
      socket.disconnect()
      setConnected(false)
    })

    socket.on('reaction', ({ emoji, from }) => {
      addMessage({ id: crypto.randomUUID(), userId: 'system', name: from, text: emoji, timestamp: Date.now(), isReaction: true })
    })

    socket.on('countdown_start', ({ from }) => {
      addMessage({ id: crypto.randomUUID(), userId: 'system', name: 'System', text: `${from} started a countdown`, timestamp: Date.now(), isSystem: true })
    })

    socket.on('queue_add', ({ url, title, type }: { url: string; title: string; type: string }) => {
      useStore.getState().addToQueue({ url, title, type })
    })

    socket.on('queue_sync', ({ queue }: { queue: { url: string; title: string; type: string }[] }) => {
      useStore.getState().setQueue(queue)
    })

    return () => {
      clearInterval(pingInterval)
      socket.disconnect()
      socketRef.current = null
      globalSocket = null
      useStore.getState().bumpSocketVersion()
      setConnected(false)
      setActiveStream(null)
      setIntermission(null)
    }
  }, [roomId, userName])

  return socketRef
}
