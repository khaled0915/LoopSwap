import type { User } from '@supabase/supabase-js'
import type { PoolClient } from 'pg'
import { communityLimits, type CommunityPostType } from '../src/lib/communityContract.js'
import { communityCommand } from '../src/lib/communityInput.js'
import { requireCommunityActor } from './communityAccess.js'
import { recordRequest } from './exchangeAccess.js'
import { ApiError } from './exchangeInput.js'

const usage = {
  posts: `select count(*)::int total from loopswap.community_posts
    where workspace_id=$1 and author_id=$2 and created_at > now()-interval '1 hour'`,
  replies: `select count(*)::int total from loopswap.community_replies
    where workspace_id=$1 and author_id=$2 and created_at > now()-interval '10 minutes'`,
  reports: `select count(*)::int total from loopswap.community_reports
    where workspace_id=$1 and reporter_id=$2 and created_at > now()-interval '1 day'`,
}

async function limit(db: PoolClient, kind: keyof typeof usage, scope: string[], max: number) {
  const { rows: [entry] } = await db.query<{ total: number }>(usage[kind],scope)
  if (entry.total >= max) throw new ApiError(429,`Too many community ${kind}. Try again later.`)
}

export async function writeCommunity(db: PoolClient, userId: string, requestId: string, input: unknown, user: User) {
  const { workspace } = await requireCommunityActor(db,userId,user)
  const command = communityCommand(input)
  if (!await recordRequest(db,userId,requestId,{ community: command })) return
  const { postId } = command
  const postKey = [workspace,postId]
  const actorKey = [workspace,userId]

  // Serialize per-student checks before taking any post lock, so concurrent writes cannot bypass quotas.
  if (command.type === 'createPost' || command.type === 'addReply' || command.type === 'reportPost') {
    await db.query('select pg_advisory_xact_lock(hashtextextended($1,0))', [`community:${workspace}:${userId}`])
  }

  if (command.type === 'createPost') {
    const { type,title,description,category,courseName,courseCode } = command.post
    await limit(db,'posts',actorKey,communityLimits.postsPerHour)
    const { rowCount } = await db.query(`
      insert into loopswap.community_posts(workspace_id,id,author_id,post_type,title,description,category,course_name,course_code)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict do nothing`,
    [...postKey,userId,type,title,description,category,courseName,courseCode])
    if (!rowCount) throw new ApiError(409,'This post ID has already been used.')
    return
  }

  const { rows: [post] } = await db.query<{
    author_id: string; post_type: CommunityPostType; closed_at: Date | null; accepted_reply_id: string | null
  }>(`
    select author_id,post_type,closed_at,accepted_reply_id from loopswap.community_posts
    where workspace_id=$1 and id=$2 and deleted_at is null for no key update`, postKey)
  if (!post) throw new ApiError(404,'Community post not found.')
  if (command.type === 'editPost' || command.type === 'deletePost' || command.type === 'closePost'
    || command.type === 'reopenPost' || command.type === 'acceptReply') {
    if (post.author_id !== userId) throw new ApiError(403,'Only the author can change this post.')
  }

  const liveReply = async (replyId: string) => {
    const { rows: [reply] } = await db.query<{ author_id: string }>(`
      select author_id from loopswap.community_replies
      where workspace_id=$1 and post_id=$2 and id=$3 and deleted_at is null`, [...postKey,replyId])
    if (!reply) throw new ApiError(404,'Reply not found.')
    return reply
  }

  switch (command.type) {
    case 'editPost': {
      const { title,description,category,courseName,courseCode } = command.post
      await db.query(`update loopswap.community_posts set title=$3,description=$4,category=$5,course_name=$6,course_code=$7,edited_at=now()
        where workspace_id=$1 and id=$2`, [...postKey,title,description,category,courseName,courseCode])
      return
    }
    case 'deletePost':
      await db.query('update loopswap.community_posts set deleted_at=now() where workspace_id=$1 and id=$2',postKey)
      return
    case 'closePost':
      await db.query(`update loopswap.community_posts set closed_at=coalesce(closed_at,now())
        where workspace_id=$1 and id=$2`,postKey)
      return
    case 'reopenPost':
      await db.query(`update loopswap.community_posts set closed_at=null,accepted_reply_id=null
        where workspace_id=$1 and id=$2`,postKey)
      return
    case 'acceptReply': {
      if (post.post_type !== 'question' || post.closed_at) throw new ApiError(409,'Only open questions can accept a solution.')
      const reply = await liveReply(command.replyId)
      if (reply.author_id === userId) throw new ApiError(409,'Choose a reply from another student.')
      await db.query(`update loopswap.community_posts set closed_at=now(),accepted_reply_id=$3
        where workspace_id=$1 and id=$2`, [...postKey,command.replyId])
      return
    }
    case 'addReply': {
      if (post.closed_at) throw new ApiError(409,'This post is no longer open for replies.')
      await limit(db,'replies',actorKey,communityLimits.repliesPerTenMinutes)
      const { rowCount } = await db.query(`
        insert into loopswap.community_replies(workspace_id,post_id,id,author_id,body)
        values ($1,$2,$3,$4,$5) on conflict do nothing`, [...postKey,command.replyId,userId,command.text])
      if (!rowCount) throw new ApiError(409,'This reply ID has already been used.')
      return
    }
    case 'deleteReply': {
      const reply = await liveReply(command.replyId)
      if (reply.author_id !== userId) throw new ApiError(403,'Only the author can delete this reply.')
      if (post.accepted_reply_id === command.replyId) throw new ApiError(409,'An accepted solution cannot be deleted.')
      await db.query(`update loopswap.community_replies set deleted_at=now()
        where workspace_id=$1 and post_id=$2 and id=$3`, [...postKey,command.replyId])
      return
    }
    case 'setHelpful': {
      if (command.replyId) await liveReply(command.replyId)
      const values = [...postKey,userId,command.replyId]
      if (command.helpful) {
        await db.query(`insert into loopswap.community_reactions(workspace_id,post_id,user_id,reply_id)
          values ($1,$2,$3,$4) on conflict do nothing`,values)
      } else {
        await db.query(`delete from loopswap.community_reactions
          where workspace_id=$1 and post_id=$2 and user_id=$3 and reply_id is not distinct from $4::uuid`,values)
      }
      return
    }
    case 'reportPost': {
      if (post.author_id === userId) throw new ApiError(409,'You cannot report your own post.')
      const existing = await db.query(`select 1 from loopswap.community_reports where workspace_id=$1 and post_id=$2 and reporter_id=$3`,
        [...postKey,userId])
      if (existing.rowCount) return
      await limit(db,'reports',actorKey,communityLimits.reportsPerDay)
      await db.query(`insert into loopswap.community_reports(workspace_id,post_id,reporter_id,reason)
        values ($1,$2,$3,$4)`, [...postKey,userId,command.reason])
      return
    }
  }
}
