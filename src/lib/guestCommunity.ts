import { personaIdentityFor } from './authorIdentity.js'
import { communityLimits, communityStatus, isOpenPost, type CommunityCommand, type CommunityPostSummary, type CommunityReply, type CommunitySnapshot, type CommunityThread } from './communityContract.js'
import { communityCommand } from './communityInput.js'

type GuestReply = {
  id: string; authorName: string; text: string; createdAt: string; helpfulBy: string[]; accepted: boolean
}
type GuestPost = {
  id: string; type: 'question' | 'discussion'; title: string; description: string; category: CommunityPostSummary['category'];
  courseName: string | null; courseCode: string | null; authorName: string; createdAt: string; lastActivityAt: string; edited: boolean; closed: boolean;
  helpfulBy: string[]; replies: GuestReply[]; reports: { actor: string; reason: string; createdAt: string }[]
}
export type GuestCommunityState = { posts: GuestPost[] }
export type GuestCommunityView = { kind: 'feed' | 'detail' | 'activity'; postId?: string; mine?: 'posts' | 'replies' }

export const emptyGuestCommunity = (): GuestCommunityState => ({ posts: [] })
const iso = (time: number) => new Date(time).toISOString()

function personaIdentityForAsFields(authorName: string) {
  const identity = personaIdentityFor(authorName)
  return { authorProgram: identity.program, authorFaculty: identity.faculty, authorUniversity: identity.university }
}
const excerpt = (text: string) => text.length <= communityLimits.excerpt ? text : text.slice(0, communityLimits.excerpt - 1).trimEnd() + '…'

function summary(post: GuestPost, actor: string): CommunityPostSummary {
  return {
    id: post.id, type: post.type, title: post.title, category: post.category, courseName: post.courseName, courseCode: post.courseCode,
    excerpt: excerpt(post.description), authorName: post.authorName, ...personaIdentityForAsFields(post.authorName),
    status: communityStatus(post.type, post.closed),
    replyCount: post.replies.length, helpfulCount: post.helpfulBy.length, createdAt: post.createdAt,
    lastActivityAt: post.lastActivityAt, edited: post.edited, own: post.authorName === actor,
    replied: post.replies.some(reply => reply.authorName === actor),
  }
}

function thread(post: GuestPost, actor: string): CommunityThread {
  const replies: CommunityReply[] = post.replies.map(reply => ({
    id: reply.id, authorName: reply.authorName, ...personaIdentityForAsFields(reply.authorName),
    text: reply.text, createdAt: reply.createdAt,
    helpfulCount: reply.helpfulBy.length, viewerHelpful: reply.helpfulBy.includes(actor), accepted: reply.accepted,
    own: reply.authorName === actor,
  }))
  return {
    ...summary(post,actor), description: post.description, viewerHelpful: post.helpfulBy.includes(actor),
    viewerReported: post.reports.some(report => report.actor === actor), replies,
  }
}

export function readGuestCommunity(state: GuestCommunityState, actor: string, view: GuestCommunityView): Omit<CommunitySnapshot,'workspace'> & { workspace: 'guest' } {
  if (view.kind === 'detail') {
    const post = state.posts.find(item => item.id === view.postId)
    return { workspace: 'guest', posts: [], thread: post ? thread(post,actor) : null }
  }
  const recent = state.posts.slice().sort((a,b) => Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt))
  const posts = (view.kind === 'activity'
    ? recent.filter(post => view.mine === 'replies' ? post.replies.some(reply => reply.authorName === actor) : post.authorName === actor)
    : recent).slice(0, communityLimits.feed).map(post => summary(post,actor))
  return { workspace: 'guest', posts, thread: null }
}

function replacePost(state: GuestCommunityState, current: GuestPost, next: GuestPost): GuestCommunityState {
  return { ...state, posts: state.posts.map(post => post === current ? next : post) }
}

export function changeGuestCommunity(state: GuestCommunityState, actor: string, input: CommunityCommand, now = Date.now()): GuestCommunityState {
  const command = communityCommand(input)
  const at = iso(now)
  if (command.type === 'createPost') {
    if (state.posts.some(post => post.id === command.postId)) throw new Error('That community post was already posted.')
    const post: GuestPost = { ...command.post, id: command.postId, authorName: actor, createdAt: at, lastActivityAt: at,
      edited: false, closed: false, helpfulBy: [], replies: [], reports: [] }
    return { ...state, posts: [post,...state.posts] }
  }
  const post = state.posts.find(item => item.id === command.postId)
  if (!post) throw new Error('Community post was not found.')
  const ownPost = post.authorName === actor
  const touch = { lastActivityAt: at }
  if (command.type === 'editPost') {
    if (!ownPost) throw new Error('Only the author can edit this post.')
    return replacePost(state,post,{ ...post, ...command.post, edited: true, ...touch })
  }
  if (command.type === 'deletePost') {
    if (!ownPost) throw new Error('Only the author can delete this post.')
    return { ...state, posts: state.posts.filter(item => item !== post) }
  }
  if (command.type === 'closePost' || command.type === 'reopenPost') {
    if (!ownPost) throw new Error('Only the author can change this post status.')
    const close = command.type === 'closePost'
    return replacePost(state,post,{ ...post, closed: close, replies: close ? post.replies : post.replies.map(reply => ({ ...reply, accepted: false })), ...touch })
  }
  if (command.type === 'addReply') {
    if (!isOpenPost(communityStatus(post.type,post.closed))) throw new Error('This community post is closed.')
    if (post.replies.some(reply => reply.id === command.replyId)) throw new Error('That reply was already posted.')
    const reply: GuestReply = { id: command.replyId, authorName: actor, text: command.text, createdAt: at, helpfulBy: [], accepted: false }
    return replacePost(state,post,{ ...post, replies: [...post.replies,reply], ...touch })
  }
  const reply = 'replyId' in command && command.replyId ? post.replies.find(item => item.id === command.replyId) : undefined
  if ((command.type === 'deleteReply' || command.type === 'acceptReply') && !reply) throw new Error('Community reply was not found.')
  if (command.type === 'deleteReply') {
    if (reply!.authorName !== actor) throw new Error('Only the author can delete this reply.')
    if (reply!.accepted) throw new Error('Reopen the post before deleting an accepted reply.')
    return replacePost(state,post,{ ...post, replies: post.replies.filter(item => item !== reply), ...touch })
  }
  if (command.type === 'acceptReply') {
    if (!ownPost || post.type !== 'question' || post.closed || reply!.authorName === post.authorName) {
      throw new Error('This reply cannot be accepted.')
    }
    return replacePost(state,post,{ ...post, closed: true,
      replies: post.replies.map(item => ({ ...item, accepted: item === reply })), ...touch })
  }
  if (command.type === 'setHelpful') {
    const toggle = (helpfulBy: string[]) => command.helpful
      ? helpfulBy.includes(actor) ? helpfulBy : [...helpfulBy,actor]
      : helpfulBy.filter(name => name !== actor)
    if (!command.replyId) return replacePost(state,post,{ ...post, helpfulBy: toggle(post.helpfulBy) })
    if (!reply) throw new Error('Community reply was not found.')
    return replacePost(state,post,{ ...post, replies: post.replies.map(item => item === reply ? { ...item, helpfulBy: toggle(item.helpfulBy) } : item) })
  }
  if (command.type === 'reportPost') {
    if (ownPost) throw new Error('You cannot report your own post.')
    if (post.reports.some(report => report.actor === actor)) return state
    return replacePost(state,post,{ ...post, reports: [...post.reports,{ actor, reason: command.reason, createdAt: at }] })
  }
  throw new Error('Unsupported community action.')
}
