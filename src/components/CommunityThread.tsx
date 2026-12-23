import { useEffect, useRef, useState, type FormEvent } from 'react'

function timeAgo(value: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000))
  if (mins < 2) return 'just now'
  if (mins < 60) return mins + 'm ago'
  const hours = Math.floor(mins / 60)
  if (hours < 24) return hours + 'h ago'
  const days = Math.floor(hours / 24)
  if (days < 7) return days + 'd ago'
  return Math.floor(days / 7) + 'w ago'
}
import { Check, Flag, ThumbsUp } from 'lucide-react'
import { isOpenPost, type CommunityReply, type CommunityThread as Thread } from '../lib/communityContract'
import { communityCommand } from '../lib/communityInput'
import { exploreLink } from '../lib/navigation'
import { uuid } from '../lib/skillExchange'
import type { CommunityConnection } from '../lib/useCommunity'
import { AuthorLine } from './AuthorLine'
import { CommunityEditForm } from './CommunityPostForm'

function ReplyForm({ postId, replies, connection }: { postId: string; replies: CommunityReply[]; connection: CommunityConnection }) {
  const [text,setText] = useState('')
  const [error,setError] = useState('')
  const replyId = useRef(uuid())
  useEffect(() => {
    if (!replies.some(reply => reply.own && reply.id === replyId.current)) return
    setText('')
    replyId.current = uuid()
  },[replies])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const command = communityCommand({ type: 'addReply', postId, replyId: replyId.current, text })
      if (await connection.dispatch(command)) {
        setText('')
        replyId.current = uuid()
      }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Enter a valid reply.') }
  }
  return <form className="surface" onSubmit={submit}>
    <label>Write a reply<textarea required rows={3} value={text} maxLength={1000}
      disabled={connection.busy || !!connection.readError} onChange={e => setText(e.target.value)} /></label>
    {error && <p role="alert">{error}</p>}
    <button className="action community-action" disabled={!connection.writable || text.trim().length < 2}>Post reply</button>
  </form>
}

function ReportForm({ postId, connection, done }: { postId: string; connection: CommunityConnection; done: () => void }) {
  const [reason,setReason] = useState('')
  const [error,setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const command = communityCommand({ type: 'reportPost', postId, reason })
      if (await connection.dispatch(command)) done()
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Enter a valid report reason.') }
  }
  return <form className="coordination-panel" onSubmit={submit}>
    <label>Reason for private report<textarea required rows={2} minLength={5} maxLength={300} value={reason}
      onChange={e => { setReason(e.target.value); setError('') }} /></label>
    {error && <p role="alert">{error}</p>}
    <button className="secondary" disabled={!connection.writable || reason.trim().length < 5}>Submit private report</button>
  </form>
}

function ReplyCard({ reply, thread, connection }: { reply: CommunityReply; thread: Thread; connection: CommunityConnection }) {
  const [confirmDelete,setConfirmDelete] = useState(false)
  const open = isOpenPost(thread.status)
  const canAccept = thread.own && thread.type === 'question' && open && !reply.own && !thread.replies.some(item => item.accepted)
  return <article className={'surface reply-card' + (reply.accepted ? ' accepted-reply' : '')}>
    <div className="card-head"><AuthorLine name={reply.authorName} program={reply.authorProgram} faculty={reply.authorFaculty} university={reply.authorUniversity} />
      {reply.accepted && <span className="tag status-resolved accepted-pill"><Check size={12} /> Accepted</span>}</div>
    <p className="community-text">{reply.text}</p>
    <p className="meta">{timeAgo(reply.createdAt)}</p>
    <div className="chips">
      <button type="button" aria-pressed={reply.viewerHelpful} disabled={!connection.writable} onClick={() => void connection.dispatch({
        type: 'setHelpful', postId: thread.id, replyId: reply.id, helpful: !reply.viewerHelpful,
      })}><ThumbsUp size={14} aria-hidden="true" /> Helpful ({reply.helpfulCount})</button>
      {canAccept && <button type="button" disabled={!connection.writable} onClick={() => void connection.dispatch({
        type: 'acceptReply', postId: thread.id, replyId: reply.id,
      })}>Accept reply</button>}
      {reply.own && !reply.accepted && <button type="button" disabled={!connection.writable} onClick={() => setConfirmDelete(true)}>Delete</button>}
    </div>
    {confirmDelete && <div className="notice"><p>Delete this reply?</p>
      <button className="secondary" disabled={!connection.writable} onClick={async () => {
        if (await connection.dispatch({ type: 'deleteReply', postId: thread.id, replyId: reply.id })) setConfirmDelete(false)
      }}>Confirm delete</button>
      <button className="secondary" onClick={() => setConfirmDelete(false)}>Keep reply</button>
    </div>}
  </article>
}

export function CommunityThread({ thread, connection, fillHelp }: {
  thread: Thread; connection: CommunityConnection; fillHelp: (post: Thread) => void
}) {
  const [editing,setEditing] = useState(false)
  const [confirmDelete,setConfirmDelete] = useState(false)
  const [reporting,setReporting] = useState(false)
  const open = isOpenPost(thread.status)
  const target = { postId: thread.id }
  if (editing) return <CommunityEditForm post={thread} connection={connection} done={() => setEditing(false)} cancel={() => setEditing(false)} />
  return <>
    <a className="secondary back-link" href={exploreLink('community')}>Back to Community Board</a>
    <article className="surface community-thread thread-question">
      <div className="thread-chip-row">
        <span className="thread-chip pink">{thread.category}</span>
        {thread.courseCode && <span className="thread-chip">{thread.courseCode}</span>}
        <span className={'tag community-tag status-' + thread.status}>{thread.status}</span>
      </div>
      <h2>{thread.title}</h2>
      <AuthorLine name={thread.authorName} program={thread.authorProgram} faculty={thread.authorFaculty} university={thread.authorUniversity} />
      <p className="meta">{thread.type}{thread.courseName ? ' · ' + thread.courseName : ''}</p>
      <p className="meta">{timeAgo(thread.createdAt)}{thread.edited ? ' · edited' : ''} · {thread.replyCount} replies</p>
      <p className="community-text">{thread.description}</p>
      <div className="chips">
        <button type="button" aria-pressed={thread.viewerHelpful} disabled={!connection.writable} onClick={() => void connection.dispatch({
          ...target, type: 'setHelpful', replyId: null, helpful: !thread.viewerHelpful,
        })}><ThumbsUp size={14} aria-hidden="true" /> Helpful ({thread.helpfulCount})</button>
        {thread.own && open && <button type="button" disabled={!connection.writable}
          onClick={() => void connection.dispatch({ ...target, type: 'closePost' })}>{thread.type === 'question' ? 'Close question' : 'Close discussion'}</button>}
        {thread.own && !open && <button type="button" disabled={!connection.writable}
          onClick={() => void connection.dispatch({ ...target, type: 'reopenPost' })}>Reopen</button>}
        {thread.own && <button type="button" disabled={!connection.writable} onClick={() => setEditing(true)}>Edit</button>}
        {thread.own && <button type="button" disabled={!connection.writable} onClick={() => setConfirmDelete(true)}>Delete</button>}
        {!thread.own && !thread.viewerReported && <button type="button" onClick={() => setReporting(value => !value)}>
          <Flag size={14} aria-hidden="true" /> Report</button>}
      </div>
      {thread.own && thread.type === 'question' && open && <button className="secondary" type="button" onClick={() => fillHelp(thread)}>Get Direct Help</button>}
      {thread.viewerReported && <p className="meta" role="status">Report submitted privately.</p>}
      {reporting && <ReportForm postId={thread.id} connection={connection} done={() => setReporting(false)} />}
      {confirmDelete && <div className="notice" role="alert"><p>Delete this community post and its replies?</p>
        <button className="secondary" disabled={!connection.writable} onClick={async () => {
          if (await connection.dispatch({ ...target, type: 'deletePost' }) && location.hash === exploreLink('community',thread.id)) location.hash = exploreLink('community')
        }}>Confirm delete</button>
        <button className="secondary" onClick={() => setConfirmDelete(false)}>Keep post</button>
      </div>}
    </article>
    <h2>Replies ({thread.replyCount})</h2>
    {thread.replies.map(reply => <ReplyCard key={reply.id} reply={reply} thread={thread} connection={connection} />)}
    {!thread.replies.length && <p className="meta">No replies yet.</p>}
    {connection.snapshot?.workspace === 'guest' && thread.replies.length > 0 && <div className="copilot-summary">
      <p><span className="copilot-summary-icon" aria-hidden="true">✦</span><strong>Jarvis summary (demo preview):</strong> start with the simplest approach, then practice with the course materials — based on {thread.replies.length} {thread.replies.length === 1 ? 'reply' : 'replies'}</p>
      <p className="meta">Demo preview only — Jarvis thread summaries are not built yet. AI summaries can be wrong.</p>
    </div>}
    {open ? <ReplyForm postId={thread.id} replies={thread.replies} connection={connection} /> : <p className="notice">This {thread.type} is closed. Replies are unavailable.</p>}
  </>
}
