import { useState } from 'react'
import { CheckCircle2, HelpCircle, MessageCircle, ThumbsUp, X } from 'lucide-react'
import { communityCategories, type CommunityPostSummary, type CommunityPostType, type CommunityThread as Thread } from '../lib/communityContract'
import { displayIdentity, shortIdentityLine } from '../lib/authorIdentity'
import { formatDhaka } from '../lib/dhakaTime'
import { createLink, exploreLink, type CommunitySection } from '../lib/navigation'
import { useCommunity } from '../lib/useCommunity'
import { initials } from '../lib/profileDetails'
import { LoadingScreen } from './DemoFeedback'
import { CommunityPostForm } from './CommunityPostForm'
import { CommunityThread } from './CommunityThread'

function CommunityFeedback({ connection }: { connection: ReturnType<typeof useCommunity> }) {
  return <>
    {connection.readError && <section className="notice" role="alert">
      <h2>Couldn’t load Community Board</h2><p>{connection.readError}</p>
      <button className="secondary" onClick={connection.retry}>Reconnect Community Board</button>
    </section>}
    {connection.error && <div className="error-toast"><p role="alert">{connection.error}</p>
      <button aria-label="Dismiss Community Board error" onClick={connection.dismiss}><X size={18} /></button>
    </div>}
  </>
}

function timeAgo(value: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000))
  if (mins < 2) return 'just now'
  if (mins < 60) return mins + 'm'
  const hours = Math.floor(mins / 60)
  if (hours < 24) return hours + 'h'
  const days = Math.floor(hours / 24)
  if (days < 7) return days + 'd'
  const weeks = Math.floor(days / 7)
  if (weeks < 5) return weeks + 'w'
  return formatDhaka(value)
}

const statusText: Record<CommunityPostSummary['status'], string> = {
  unresolved: 'Open', active: 'Open', resolved: 'Resolved', closed: 'Closed',
}

function PostCard({ post, activity = false }: { post: CommunityPostSummary; activity?: boolean }) {
  return <article className="surface comm-card">
    <div className="comm-top">
      <span className="comm-cat">{post.category}</span>
      {post.courseCode && <span className="comm-course">{post.courseCode}</span>}
      <span className={'comm-status comm-status-' + post.status}>{statusText[post.status]}
        <span className="visually-hidden">{post.status}</span></span>
    </div>
    <h2 className="comm-title"><a href={exploreLink('community',post.id)}>{post.title}</a></h2>
    <p className="comm-excerpt">{post.excerpt}</p>
    <div className="comm-bottom">
      <span className="comm-author">
        <span className="mini-avatar" aria-hidden="true">{initials(post.authorName)}</span>
        <span className="comm-author-name">{post.authorName} · {shortIdentityLine(displayIdentity(post.authorName,post.authorProgram,post.authorFaculty,post.authorUniversity))}</span>
        <span aria-hidden="true">·</span>
        <span>{timeAgo(post.createdAt)}{post.edited ? ' · edited' : ''}</span>
      </span>
      <p className="comm-stats">
        <span><MessageCircle size={13} aria-hidden="true" />{post.replyCount} replies</span>
        <span><ThumbsUp size={13} aria-hidden="true" />{post.helpfulCount} helpful</span>
      </p>
    </div>
    {post.status === 'resolved' && <div className="comm-accepted">
      <CheckCircle2 size={15} aria-hidden="true" /><span>Answer accepted</span>
    </div>}
    {activity && <p className="meta comm-activity">{post.own ? 'Your post' : 'You replied'} · {post.replied ? 'You have replied' : 'No reply from you'}</p>}
  </article>
}

function ExploreCommunity({ posts }: { posts: CommunityPostSummary[] }) {
  const [search,setSearch] = useState('')
  const [category,setCategory] = useState('All categories')
  const [filter,setFilter] = useState<'recent' | 'unresolved' | 'active'>('recent')
  const needle = search.trim().toLowerCase()
  const visible = posts.filter(post => {
    if (filter === 'unresolved' && post.status !== 'unresolved') return false
    if (filter === 'active' && !(post.type === 'discussion' && post.status === 'active')) return false
    if (category !== 'All categories' && post.category !== category) return false
    if (!needle) return true
    return [post.title,post.excerpt,post.category,post.courseCode ?? '',post.authorName].some(value => value.toLowerCase().includes(needle))
  })
  return <>
    <div className="form-grid">
      <label>Search recent posts<input value={search} maxLength={80} placeholder="Search recent posts"
        onChange={e => setSearch(e.target.value)} /></label>
      <label>Category<select value={category} onChange={e => setCategory(e.target.value)}>
        <option>All categories</option>{communityCategories.map(value => <option key={value}>{value}</option>)}
      </select></label>
    </div>
    <div className="chips" role="group" aria-label="Community filters">
      <button aria-pressed={filter === 'recent'} onClick={() => setFilter('recent')}>Recent</button>
      <button aria-pressed={filter === 'unresolved'} onClick={() => setFilter('unresolved')}>Unresolved</button>
      <button aria-pressed={filter === 'active'} onClick={() => setFilter('active')}>Active discussions</button>
    </div>
    <div className="card-grid">{visible.map(post => <PostCard key={post.id} post={post} />)}</div>
    {!visible.length && <section className="surface"><h2>No matching community posts</h2>
      <p>Search covers the 100 most recent posts. Change the search or category, or start the conversation yourself.</p>
    </section>}
    <a className="comm-upsell" href={createLink('community')}>
      <HelpCircle size={18} aria-hidden="true" />
      <span><b>Can’t find your question?</b><small>Ask the community</small></span>
    </a>
  </>
}

function ActivityCommunity({ posts, section }: { posts: CommunityPostSummary[]; section: CommunitySection }) {
  const label = section === 'posts' ? 'My Posts' : 'My Replies'
  return <section aria-label={label}>
    <h2>{label} ({posts.length})</h2>
    {posts.map(post => <PostCard key={post.id} post={post} activity />)}
    {!posts.length && <div className="surface"><h2>{section === 'posts' ? 'No community posts yet' : 'No community replies yet'}</h2>
      <p>{section === 'posts' ? 'Questions and discussions you author appear here.' : 'Threads you reply to appear here.'}</p>
    </div>}
  </section>
}

export function CommunityPage({ scope, persona, token, page, item, section, fillHelp }: {
  scope: string; persona: string; token?: string; page: 'create' | 'explore' | 'activity'; item?: string;
  section?: CommunitySection; fillHelp: (post: Thread) => void
}) {
  const connection = useCommunity({ token, actor: persona, page, item, section })
  const posts = connection.snapshot?.posts ?? []
  const thread = connection.snapshot?.thread ?? null
  return <>
    <CommunityFeedback connection={connection} />
    {connection.snapshot?.workspace === 'guest' && <p className="notice">Community Board demo posts stay on this device.</p>}
    {!connection.ready && !connection.readError && <LoadingScreen label="Community Board" />}
    {connection.ready && page === 'create' && <CommunityPostForm connection={connection} scope={scope}
      type={(item === 'discussion' ? 'discussion' : 'question') as CommunityPostType} />}
    {connection.ready && page === 'explore' && !item && <ExploreCommunity posts={posts} />}
    {connection.ready && page === 'explore' && item && (thread
      ? <CommunityThread thread={thread} connection={connection} fillHelp={fillHelp} />
      : <section className="surface"><h2>Community post unavailable</h2>
        <p>This post may have been deleted.</p><a className="secondary" href={exploreLink('community')}>Back to Community Board</a>
      </section>)}
    {connection.ready && page === 'activity' && <ActivityCommunity posts={posts} section={section ?? 'posts'} />}
  </>
}
