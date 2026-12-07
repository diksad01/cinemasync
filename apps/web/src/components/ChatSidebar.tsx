import { useState, useRef, useEffect } from 'react'
import { useStore } from '@/store'
import { getSocket } from '@/hooks/useSocket'
import UserPills from './UserPills'
import EmojiBar from './EmojiBar'
import TypingIndicator from './TypingIndicator'

const TOUCHPOINT_CHIPS = [
  { emoji: '🥹', label: 'I miss you' },
  { emoji: '🍿', label: 'Passing popcorn' },
  { emoji: '⏪', label: 'Wait rewind!' },
  { emoji: '😴', label: "Don't fall asleep" },
  { emoji: '😭', label: "I'm crying" },
  { emoji: '👀', label: 'Look at me' },
]

export default function ChatSidebar() {
  const { messages, userName, users, roomId } = useStore()
  const [text, setText] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length])

  const send = () => {
    const msg = text.trim()
    if (!msg) return
    const socket = getSocket()
    if (socket) {
      socket.emit('chat_msg', { message: msg, userName })
      socket.emit('typing', { isTyping: false })
    }
    setText('')
  }

  const handleTyping = (val: string) => {
    setText(val)
    const socket = getSocket()
    if (socket) socket.emit('typing', { isTyping: val.length > 0 })
  }

  const sendReaction = (emoji: string) => {
    getSocket()?.emit('reaction', { emoji })
  }

  const sendTouchpoint = (label: string, emoji: string) => {
    getSocket()?.emit('touchpoint', { label, emoji })
  }

  return (
    <div className="flex flex-col h-full w-full glass-strong">
      {/* Header */}
      <div className="px-4 py-2.5 shrink-0" style={{ borderBottom: '1px solid var(--border)' }}>
        <div className="flex items-center justify-between mb-1.5">
          <span className="eyebrow">THEATER WHISPERS</span>
          {roomId && <span className="room-code text-[10px]">{roomId}</span>}
        </div>
        <UserPills users={users} />
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2 chat-messages">
        {messages.length === 0 && (
          <div className="text-center mt-8 space-y-1 anim-fade-in">
            <p className="font-handwritten text-2xl" style={{ color: 'var(--rose)' }}>
              Quiet theater… say hello!
            </p>
            <p className="text-[11px]" style={{ color: 'var(--faint)' }}>
              Tap a whisper chip below or type a note.
            </p>
          </div>
        )}
        {messages.map((msg) => (
          <div key={msg.id}>
            {msg.isSystem ? (
              <p className="text-[11px] text-center italic py-1 anim-fade-in" style={{ color: 'var(--muted)' }}>{msg.text}</p>
            ) : msg.isReaction ? (
              <div className="text-center text-2xl py-1" style={{ animation: 'scaleIn 0.3s cubic-bezier(0.16,1,0.3,1) both' }}>{msg.text}</div>
            ) : (
              <div className={`max-w-[85%] group/msg ${msg.name === userName ? 'ml-auto anim-msg-self-in' : 'anim-msg-in'}`}>
                <p className="text-[10px] font-semibold mb-0.5" style={{ color: msg.color || 'var(--gold)' }}>
                  {msg.name}
                </p>
                <div
                  className={`px-3.5 py-2 rounded-2xl text-xs leading-relaxed break-words ${
                    msg.name === userName ? 'rounded-br-sm' : 'rounded-bl-sm'
                  }`}
                  style={{
                    background: msg.name === userName ? 'var(--gold-glow)' : 'var(--elevated)',
                    border: `1px solid ${msg.name === userName ? 'var(--gold-border)' : 'var(--border)'}`,
                    color: 'var(--text)',
                  }}
                >
                  {msg.text}
                </div>
                <p className="text-[9px] mt-0.5 opacity-0 group-hover/msg:opacity-100 transition-opacity duration-200" style={{ color: 'var(--faint)' }}>
                  {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            )}
          </div>
        ))}
        <TypingIndicator />
        <div ref={bottomRef} />
      </div>

      {/* 1-Tap Our Story Touchpoint Whisper Chips */}
      <div className="px-3 py-1.5 flex gap-1.5 overflow-x-auto shrink-0" style={{ borderTop: '1px solid var(--border)' }}>
        {TOUCHPOINT_CHIPS.map((chip) => (
          <button
            key={chip.label}
            onClick={() => sendTouchpoint(chip.label, chip.emoji)}
            className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors"
            style={{
              background: 'var(--elevated)',
              color: 'var(--rose)',
              border: '1px solid var(--border)',
            }}
          >
            {chip.emoji} {chip.label}
          </button>
        ))}
      </div>

      {/* Emoji bar */}
      <EmojiBar onReaction={sendReaction} />

      {/* Input */}
      <div className="flex gap-2 px-3 py-2.5 shrink-0" style={{ borderTop: '1px solid var(--border)' }}>
        <input
          className="sw-input flex-1 text-xs py-2 rounded-full"
          placeholder="Whisper something..."
          maxLength={300}
          value={text}
          onChange={(e) => handleTyping(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
        />
        <button onClick={send} className="btn-burgundy px-4 py-2 text-xs shrink-0">Send</button>
      </div>
    </div>
  )
}
