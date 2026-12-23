import type { IncomingMessage } from 'node:http'
import type { PoolClient } from 'pg'
import { communityLimits, communityStatus, type CommunityPostSummary, type CommunityReply,
  type CommunitySnapshot } from '../src/lib/communityContract.js'
import { requireActor } from './exchangeAccess.js'
import { id } from './exchangeInput.js'

type PostRow = Omit<CommunityPostSummary, 'status' | 'createdAt' | 'lastActivityAt'> & {
  description: string; closed: boolean; createdAt: Date; lastActivityAt: Date;
  viewerHelpful: boolean; viewerReported: boolean
}
type ReplyRow = Omit<CommunityReply, 'createdAt'> & { createdAt: Date }

const summaryColumns = `
  p.id, p.post_type type, p.title, left(p.description,${communityLimits.excerpt}) excerpt,
  p.category, p.course_name "courseName", p.course_code "courseCode", profile.display_name "authorName",
  author_details.details->>'program' "authorProgram", author_details.details->>'faculty' "authorFaculty",
  author_details.details->>'university' "authorUniversity",
  p.closed_at is not null closed, p.edited_at is not null edited, p.author_id=$2 own,
  p.created_at "createdAt", coalesce(greatest(p.created_at, replies.latest),p.created_at) "lastActivityAt",
  replies.total "replyCount", coalesce(replies.mine,false) replied,
  helpful.total "helpfulCount", coalesce(helpful.mine,false) "viewerHelpful"`
const summaryJoins = `
  join loopswap.profiles profile on profile.workspace_id=p.workspace_id and profile.user_id=p.author_id
  left join loopswap.student_profile_details author_details
    on author_details.workspace_id=p.workspace_id and author_details.user_id=p.author_id
  cross join lateral (
    select count(*)::int total, max(r.created_at) latest, bool_or(r.author_id=$2) mine
    from loopswap.community_replies r
    where r.workspace_id=p.workspace_id and r.post_id=p.id and r.deleted_at is null
  ) replies
  cross join lateral (
    select count(*)::int total, bool_or(h.user_id=$2) mine from loopswap.community_reactions h
    where h.workspace_id=p.workspace_id and h.post_id=p.id and h.reply_id is null
  ) helpful`

function format(row: PostRow): CommunityPostSummary {
  const { closed, createdAt, lastActivityAt, description: _body, viewerHelpful: _help,
    viewerReported: _report, ...post } = row
  return { ...post, status: communityStatus(post.type,closed),
    createdAt: createdAt.toISOString(), lastActivityAt: lastActivityAt.toISOString() }
}

export async function readCommunity(db: PoolClient, userId: string, request: IncomingMessage): Promise<CommunitySnapshot> {
  const { workspace } = await requireActor(db,userId)
  const search = new URLSearchParams(request.url?.split('?')[1])
  const target = search.get('post')
  if (target !== null) {
    const postId = id(target)
    const { rows: [post] } = await db.query<PostRow>(`
      select ${summaryColumns}, p.description, exists (
        select 1 from loopswap.community_reports report
        where report.workspace_id=p.workspace_id and report.post_id=p.id and report.reporter_id=$2
      ) "viewerReported"
      from loopswap.community_posts p ${summaryJoins}
      where p.workspace_id=$1 and p.id=$3 and p.deleted_at is null`, [workspace,userId,postId])
    if (!post) return { workspace, posts: [], thread: null }

    const { rows } = await db.query<ReplyRow>(`
      select r.id, profile.display_name "authorName", r.body text, r.created_at "createdAt",
        author_details.details->>'program' "authorProgram", author_details.details->>'faculty' "authorFaculty",
  author_details.details->>'university' "authorUniversity",
        r.author_id=$2 own, coalesce(r.id=p.accepted_reply_id,false) accepted,
        helpful.total "helpfulCount", coalesce(helpful.mine,false) "viewerHelpful"
      from loopswap.community_replies r
      join loopswap.profiles profile on profile.workspace_id=r.workspace_id and profile.user_id=r.author_id
      left join loopswap.student_profile_details author_details
        on author_details.workspace_id=r.workspace_id and author_details.user_id=r.author_id
      join loopswap.community_posts p on p.workspace_id=r.workspace_id and p.id=r.post_id
      cross join lateral (
        select count(*)::int total, bool_or(h.user_id=$2) mine from loopswap.community_reactions h
        where h.workspace_id=r.workspace_id and h.post_id=r.post_id and h.reply_id=r.id
      ) helpful
      where r.workspace_id=$1 and r.post_id=$3 and r.deleted_at is null
      order by r.created_at,r.id`, [workspace,userId,postId])
    return { workspace, posts: [], thread: { ...format(post), description: post.description,
      viewerHelpful: post.viewerHelpful, viewerReported: post.viewerReported,
      replies: rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString() })) } }
  }

  const mine = search.get('mine')
  const { rows } = await db.query<PostRow>(`
    with recent as (
      select p.* from loopswap.community_posts p
      where p.workspace_id=$1 and p.deleted_at is null and case $3::text
        when 'posts' then p.author_id=$2
        when 'replies' then exists (
          select 1 from loopswap.community_replies r
          where r.workspace_id=p.workspace_id and r.post_id=p.id and r.author_id=$2 and r.deleted_at is null
        )
        else true end
      order by p.created_at desc,p.id limit $4
    )
    select ${summaryColumns} from recent p ${summaryJoins}
    order by p.created_at desc,p.id`, [workspace,userId,mine,communityLimits.feed])
  return { workspace, posts: rows.map(format), thread: null }
}
