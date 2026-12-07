import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { academicCourseCategory, communityCategories, communityLimits, type CommunityDraft, type CommunityPostType, type CommunityThread } from '../lib/communityContract'
import { communityDraft } from '../lib/communityInput'
import { createLink, exploreLink } from '../lib/navigation'
import type { CommunityConnection } from '../lib/useCommunity'
import { useDeviceDraft } from '../lib/useDeviceDraft'

const blank = (type: CommunityPostType): CommunityDraft => ({ type, title: '', description: '',
  category: type === 'question' ? academicCourseCategory : 'General Discussion', courseName: null, courseCode: null })

function validated(value: CommunityDraft) {
  try { return { draft: communityDraft(value), error: '' } }
  catch (failure) { return { draft: null, error: failure instanceof Error ? failure.message : 'Check the community post.' } }
}

function CommunityFields({ value, update, disabled }: {
  value: CommunityDraft; update: (value: CommunityDraft) => void; disabled: boolean
}) {
  return <>
    <label>Title<input name="title" required minLength={communityLimits.title[0]} maxLength={communityLimits.title[1]}
      value={value.title} disabled={disabled} onChange={e => update({ ...value, title: e.target.value })} /></label>
    <label>Details<textarea name="description" required rows={5} minLength={communityLimits.description[0]}
      maxLength={communityLimits.description[1]} value={value.description} disabled={disabled}
      onChange={e => update({ ...value, description: e.target.value })} /></label>
    <div className="form-grid">
      <label>Category<select name="category" value={value.category} disabled={disabled}
        onChange={e => update({ ...value, category: e.target.value as CommunityDraft['category'] })}>
        {communityCategories.map(category => <option key={category}>{category}</option>)}
      </select></label>
      <label>Course code (optional)<input name="courseCode" maxLength={communityLimits.courseCode} placeholder="CSC 2108"
        value={value.courseCode ?? ''} disabled={disabled} onChange={e => update({ ...value, courseCode: e.target.value })} /></label>
    </div>
    {value.category === academicCourseCategory && <label>Course name (required for Academic Course)
      <input name="courseName" required maxLength={communityLimits.courseName} placeholder="Database Management"
        value={value.courseName ?? ''} disabled={disabled} onChange={e => update({ ...value, courseName: e.target.value })} />
    </label>}
  </>
}

function Preview({ draft }: { draft: CommunityDraft }) {
  return <section className="surface community-preview" aria-label="Community post preview">
    <div className="card-head"><h2>{draft.title}</h2><span className="tag community-tag">{draft.type}</span></div>
    <p className="meta">You · {draft.category}{draft.courseName ? ' · ' + draft.courseName : ''}{draft.courseCode ? ' · ' + draft.courseCode : ''}</p>
    <p className="community-text">{draft.description}</p>
  </section>
}

export function CommunityPostForm({ connection, scope, type }: {
  connection: CommunityConnection; scope: string; type: CommunityPostType
}) {
  const initial = useMemo(() => blank(type),[type])
  const draft = useDeviceDraft(scope,'community-' + type,initial)
  const [submitError,setSubmitError] = useState('')
  const check = validated(draft.value)
  const saved = draft.attempted && !connection.readError && connection.snapshot?.posts?.some(post => post.id === draft.id && post.own)
  const fieldsDisabled = connection.busy || !!saved || (draft.attempted && !!connection.readError)
  const disabled = !connection.writable || fieldsDisabled

  useEffect(() => {
    if (!saved) return
    draft.clear(draft.id)
    if (location.hash === createLink('community',type) || location.hash === createLink('community')) location.hash = exploreLink('community',draft.id)
  },[saved,draft,type])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitError('')
    if (!check.draft || disabled) {
      setSubmitError(check.error)
      return
    }
    draft.markAttempted()
    const postId = draft.id
    const sent = await connection.dispatch({ type: 'createPost', postId, post: check.draft },draft.requestId)
    if (!sent) return
    draft.clear(postId)
    if (location.hash === createLink('community',type) || location.hash === createLink('community')) location.hash = exploreLink('community',postId)
  }

  return <>
    <h2 className="form-heading">{type === 'question' ? 'Ask Community' : 'Start Discussion'}</h2>
    <p className="intro">{type === 'question' ? 'Ask a focused academic question. You can accept one helpful reply.'
      : 'Open a discussion for classmates to compare approaches and resources.'}</p>
    <form onSubmit={submit}>
      <CommunityFields value={draft.value} update={value => { if (!fieldsDisabled) draft.update(value) }} disabled={fieldsDisabled} />
      {check.draft && (check.draft.title || check.draft.description) && <Preview draft={check.draft} />}
      {submitError && <p role="alert">{submitError}</p>}
      {!draft.persistent && <p className="notice" role="status">Browser storage is unavailable. Keep this tab open to retain your draft.</p>}
      <button className="action community-action" disabled={disabled}>{type === 'question' ? 'Post question' : 'Start discussion'}</button>
      {draft.edited && <button className="secondary" type="button" disabled={connection.busy || !!saved} onClick={() => draft.clear()}>Discard community draft</button>}
    </form>
  </>
}

export function CommunityEditForm({ post, connection, done, cancel }: {
  post: CommunityThread; connection: CommunityConnection; done: () => void; cancel: () => void
}) {
  const [value,setValue] = useState<CommunityDraft>({ type: post.type, title: post.title, description: post.description,
    category: post.category, courseName: post.courseName, courseCode: post.courseCode })
  const [submitError,setSubmitError] = useState('')
  const check = validated(value)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!check.draft || !connection.writable) {
      setSubmitError(check.error)
      return
    }
    const { type: _type, ...edit } = check.draft
    if (await connection.dispatch({ type: 'editPost', postId: post.id, post: edit })) done()
  }
  return <form className="surface" onSubmit={submit}>
    <h2>Edit community {post.type}</h2>
    <p className="meta">Post type cannot be changed.</p>
    <CommunityFields value={value} update={setValue} disabled={!connection.writable} />
    {submitError && <p role="alert">{submitError}</p>}
    <button className="action community-action" disabled={!connection.writable}>Save changes</button>
    <button className="secondary" type="button" onClick={cancel}>Cancel edit</button>
  </form>
}
