import { useState } from 'react'
import { X } from 'lucide-react'
import { communityCategories, type CommunityPostSummary, type CommunityPostType, type CommunityThread as Thread } from '../lib/communityContract'
import { formatDhaka } from '../lib/dhakaTime'
import { exploreLink, type CommunitySection } from '../lib/navigation'
import { useCommunity } from '../lib/useCommunity'
import { AuthorLine } from './AuthorLine'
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

function PostCard({ post, activity = false }: { post: CommunityPostSummary; activity?: boolean }) {
  return <article className="surface community-card">
    <div className="card-head"><h2>{post.title}</h2><span className={'tag community-tag status-' + post.status}>{post.status}</span></div>
    <AuthorLine name={post.authorName} program={post.authorProgram} faculty={post.authorFaculty} />
    <p className="meta">{post.type} · {post.category}{post.courseName ? ' · ' + post.courseName : ''}{post.courseCode ? ' · ' + post.courseCode : ''}</p>
    <p>{post.excerpt}</p>
    <p className="meta">{post.replyCount} replies · {post.helpfulCount} helpful · {formatDhaka(post.createdAt)}{post.edited ? ' · edited' : ''}</p>
    {activity && <p className="meta">{post.own ? 'Your post' : 'You replied'} · {post.replied ? 'You have replied' : 'No reply from you'}</p>}
    <a className="secondary panel-link" href={exploreLink('community',post.id)}>Open thread</a>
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
    {visible.map(post => <PostCard key={post.id} post={post} />)}
    {!visible.length && <section className="surface"><h2>No matching community posts</h2>
      <p>Search covers the 100 most recent posts. Change the search or category, or start the conversation yourself.</p>
    </section>}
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
