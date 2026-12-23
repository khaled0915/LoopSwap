// LoopSwap AI Jarvis — floating bubble + chat sheet, mounted once in Workspace for
// both campus and guest-demo sessions. Renders messages with lightweight markdown
// (bold + bullets), reference chips as deep links, and drafts as copyable cards.
import { Send } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { AssistantMessage, AssistantSnapshot } from '../lib/assistantContract'

export type AssistantConnection = {
  snapshot?: Pick<AssistantSnapshot,'messages' | 'suggestions' | 'remainingToday'>
  busy: boolean
  writable: boolean
  error: string
  dispatch: (command: { type: 'send'; body: string }) => Promise<boolean>
}

function RichText({ text }: { text: string }) {
  return <>
    {text.split('\n').map((line,index) => {
      const source = line.startsWith('- ') ? line.slice(2) : line
      const parts = source.split(/\*\*([^*]+)\*\*/g).map((part,partIndex) =>
        partIndex % 2 === 1 ? <strong key={partIndex}>{part}</strong> : part)
      if (line.startsWith('- ')) return <p key={index} className="copilot-li">{parts}</p>
      return line.trim() ? <p key={index}>{parts}</p> : null
    })}
  </>
}


function Message({ message }: { message: AssistantMessage }) {
  const [copied,setCopied] = useState(false)
  if (message.role === 'user') return <div className="copilot-row user"><div className="copilot-bubble user">{message.body}</div></div>
  return <div className="copilot-row">
    <div className="copilot-bubble">
      <RichText text={message.body} />
      {message.draft && <div className="copilot-draft">
        <strong>{message.draft.label}</strong>
        <pre>{message.draft.text}</pre>
        <button type="button" className="secondary" onClick={async () => {
          try { await navigator.clipboard.writeText(message.draft!.text); setCopied(true); setTimeout(() => setCopied(false),1500) } catch { /* clipboard unavailable */ }
        }}>{copied ? 'Copied' : 'Copy draft'}</button>
      </div>}
      {message.refs.length > 0 && <div className="chips copilot-refs">
        {message.refs.map(ref => <a key={ref.kind + ref.id} href={ref.href}>{ref.label}</a>)}
      </div>}
    </div>
  </div>
}

export function AssistantWidget({ connection }: { connection: AssistantConnection }) {
  const [open,setOpen] = useState(false)
  const [text,setText] = useState('')
  const bottom = useRef<HTMLDivElement>(null)
  const messages = connection.snapshot?.messages ?? []
  const remaining = connection.snapshot?.remainingToday ?? 0

  useEffect(() => {
    if (open) bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  },[open, messages.length])

  useEffect(() => {
    const reveal = () => setOpen(true)
    window.addEventListener('loopswap:open-copilot', reveal)
    return () => window.removeEventListener('loopswap:open-copilot', reveal)
  },[])

  async function send(body: string) {
    const trimmed = body.trim()
    if (!trimmed || connection.busy || !connection.writable) return
    setText('')
    // Give the text back when it was not sent, so sending it again completes the same message.
    if (!await connection.dispatch({ type: 'send', body: trimmed })) setText(current => current || trimmed)
  }

  return <>
    <button type="button" className="copilot-fab" aria-label="Open the LoopSwap copilot" onClick={() => setOpen(true)}>
      <span aria-hidden>✦</span> Jarvis
    </button>
    {open && <div className="copilot-overlay" role="presentation" onClick={() => setOpen(false)}>
      <section className="copilot-sheet" role="dialog" aria-label="LoopSwap copilot" onClick={event => event.stopPropagation()}>
        <span className="copilot-grip" aria-hidden="true" />
        <header className="copilot-head">
          <span className="copilot-head-icon" aria-hidden="true">✦</span>
          <div><strong>LoopSwap Jarvis</strong>
            <small>Links only to posts that exist here. Check details before you act</small></div>
          <button type="button" className="secondary" aria-label="Close copilot" onClick={() => setOpen(false)}>✕</button>
        </header>
        <div className="copilot-log" onClick={event => { if ((event.target as HTMLElement).closest('a')) setOpen(false) }}>
          {messages.length === 0 && <div className="copilot-empty">
            <p>Ask me to find teammates, helpers or swaps — or to draft any post from your real profile.</p>
            <div className="chips">
              {(connection.snapshot?.suggestions ?? []).map(suggestion =>
                <button key={suggestion} type="button" className="secondary" disabled={connection.busy} onClick={() => void send(suggestion)}>{suggestion}</button>)}
            </div>
          </div>}
          {messages.map(message => <Message key={message.id} message={message} />)}
          {connection.busy && <div className="copilot-row"><div className="copilot-bubble thinking">Thinking…</div></div>}
          {connection.error && <p className="notice" role="alert">{connection.error}</p>}
          <div ref={bottom} />
        </div>
        {messages.length > 0 && !!(connection.snapshot?.suggestions.length) && <div className="copilot-suggest" aria-label="Suggestions">
          {(connection.snapshot?.suggestions ?? []).map(suggestion =>
            <button key={suggestion} type="button" className="secondary" disabled={connection.busy || remaining <= 0} onClick={() => void send(suggestion)}>{suggestion}</button>)}
        </div>}
        <form className="copilot-input" onSubmit={event => { event.preventDefault(); void send(text) }}>
          <input value={text} maxLength={600} placeholder={remaining > 0 ? 'Ask anything…' : 'Daily limit reached'}
            disabled={!connection.writable || remaining <= 0} onChange={event => setText(event.target.value)} />
          <button type="submit" aria-label="Send message" disabled={!text.trim() || connection.busy || !connection.writable || remaining <= 0}><Send size={16} aria-hidden="true" /></button>
        </form>
        <p className="copilot-remaining">{remaining > 0 ? `${remaining} messages left today` : 'Daily message limit reached'}</p>
      </section>
    </div>}
  </>
}
