import { useEffect, useRef, useState, type ReactNode } from 'react'
import { activityLink, createLink, exploreLink, useRoute, type CommunitySection, type ProjectSection } from '../lib/navigation'
import { emptyProfileDetails, type ProfileUpdate, type StudentProfile as Student } from '../lib/profileDetails'
import type { CommunityThread } from '../lib/communityContract'
import type { QuickHelpDraft } from '../lib/quickHelpContract'
import { defaultDraft, type Draft, type Intent } from '../lib/skillExchange'
import { activityCounts, ongoingActivity, personalHelp, personalRings } from '../lib/studentActivity'
import { recommendedSwaps } from '../lib/swapOpportunities'
import type { Demo } from '../lib/useDemoExchange'
import { useDeviceDraft } from '../lib/useDeviceDraft'
import type { DemoQuickHelpState } from '../lib/demoQuickHelp'
import type { QuickHelpConnection } from '../lib/useQuickHelp'
import { Activity } from './Activity'
import { AppFrame } from './AppFrame'
import { CreateGuide } from './CreateGuide'
import { DemoFeedback, LoadingScreen } from './DemoFeedback'
import { Engine } from './Engine'
import { Explore } from './Explore'
import { Leaderboard } from './Leaderboard'
import { ActivityLinks, Home } from './Home'
import { Post } from './Post'
import { QuickHelpExplore, QuickHelpFeedback } from './QuickHelpExplore'
import { defaultHelpDraft, QuickHelpPost, type HelpFormDraft } from './QuickHelpForms'
import { QuickHelpNotifications, unreadNotifications } from './QuickHelpNotifications'
import { ProjectNotifications, unreadProjectNotifications } from './ProjectNotifications'
import { ProjectsPage } from './ProjectsPage'
import type { ProjectsConnection } from '../lib/useProjects'
import { QuickHelpDemoTools } from './QuickHelpPage'
import { CommunityPage } from './CommunityPage'
import { RequestModePicker } from './RequestModePicker'
import { StudentProfile } from './StudentProfile'
import { AssistantWidget, type AssistantConnection } from './AssistantWidget'

const labels = { home: 'Home', explore: 'Explore', create: 'Create', activity: 'Activity', profile: 'Profile',
  engine: 'Engine & Demo', attention: 'Needs attention', leaderboard: 'Leaderboard' } as const

export function Workspace({ demo, profile, identity, help, helpActor, communityToken, projects, assistant, modeActions, profileActions, resetHelp, aiubEmailConfirmed = false, saveProfile }: {
  demo: Demo; profile: Student; identity: ReactNode; help: QuickHelpConnection & { demoState?: DemoQuickHelpState }; helpActor: string; communityToken?: string; projects: ProjectsConnection & { demoState?: unknown }; assistant: AssistantConnection; modeActions?: ReactNode;
  profileActions?: ReactNode; resetHelp?: () => Promise<boolean>; aiubEmailConfirmed?: boolean; saveProfile?: (change: ProfileUpdate) => Promise<boolean>
}) {
  const { route,hash } = useRoute()
  const scope = demo.guest ? 'guest.' + helpActor : (demo.canRunDemo ? 'showcase.' : 'campus.') + profile.id
  const swap = useDeviceDraft(scope,'exchange',defaultDraft,saved =>
    saved.offerSkill === 'Docker' && saved.needSkill === 'Figma' ? { ...saved, offerSkill: '', needSkill: '' } : saved)
  const quick = useDeviceDraft(scope,'quick-help',defaultHelpDraft)
  const [pendingPrefill,setPendingPrefill] = useState<Draft>()
  const [pendingHelp,setPendingHelp] = useState<HelpFormDraft>()
  const active = useRef(false)
  const personal = personalHelp(help.snapshot?.requests ?? [],helpActor)
  const rings = personalRings(demo.exchange,profile.id)
  const counts = activityCounts(rings,personal,helpActor)
  const ongoing = ongoingActivity(demo.exchange,rings,personal,helpActor)
  const projectAttention = (projects.snapshot?.projects ?? []).flatMap(view => {
    if (view.ownerId !== helpActor) return []
    const waiting = view.applications.filter(item => item.status === 'pending').length
    if (!waiting) return []
    return [{ href: exploreLink('projects',view.id), label: `Review applications for “${view.title}”`,
      detail: `${waiting} application${waiting === 1 ? '' : 's'} waiting`, attention: true }]
  })
  const attention = [...ongoing.filter(item => item.attention),...projectAttention]
  const details = profile.details ?? emptyProfileDetails
  const page = route.page
  const service = 'service' in route ? route.service : undefined
  const item = 'item' in route ? route.item : undefined
  const suggestions = demo.ready && (page === 'home' || (page === 'explore' && service === 'exchange' && item))
    ? recommendedSwaps(demo.exchange,profile,swap.id,swap.edited ? swap.value : null,details.teachSkills,details.learnSkills) : []
  const suggestedOffer = suggestions.find(suggestion => suggestion.id === item)?.offer
  const showHelpFeedback = service === 'quick-help' || page === 'home' || page === 'attention' || page === 'profile'
  const draftEditable = !(demo.busy || (swap.attempted && demo.readError))
  const helpEditable = !(help.busy || (quick.attempted && help.readError))
  const swapSaved = swap.attempted && demo.ready && !demo.readError &&
    demo.exchange.intents.some(intent => intent.id === swap.id && intent.userId === profile.id)
  const helpSaved = quick.attempted && help.ready && !help.readError &&
    personal.some(request => request.id === quick.id && request.requesterId === helpActor)

  useEffect(() => { active.current = true; return () => { active.current = false } },[])
  useEffect(() => {
    document.title = labels[page] + ' · LoopSwap AIUB'
    window.scrollTo(0,0)
    setPendingPrefill(undefined)
    setPendingHelp(undefined)
  },[hash,page])
  useEffect(() => { if (swapSaved) swap.clear(swap.id) },[swap,swapSaved])
  useEffect(() => { if (helpSaved) quick.clear(quick.id) },[quick,helpSaved])

  function fill(next: Draft) {
    swap.update(next)
    setPendingPrefill(undefined)
    location.hash = createLink('exchange')
  }
  function applyHelp(next: HelpFormDraft) {
    quick.clear()
    quick.update(next)
    setPendingHelp(undefined)
    location.hash = createLink('quick-help')
  }
  function fillHelp(post: CommunityThread) {
    if (help.busy || (quick.attempted && help.readError)) return
    const next: HelpFormDraft = { ...defaultHelpDraft, title: post.title, description: post.description,
      topic: post.courseName ?? post.category, courseCode: post.courseCode ?? '' }
    if (quick.edited) setPendingHelp(next)
    else applyHelp(next)
  }
  async function submitSwap(post: Intent) {
    if (!demo.writable || swapSaved) return
    swap.markAttempted()
    const sent = demo.guest ? await demo.dispatch({ type: 'post', post }) : await demo.dispatch({ type: 'post', post },swap.requestId)
    if (!sent) return
    swap.clear(post.id)
    if (active.current && location.hash === hash) location.hash = activityLink('exchange','posts')
  }
  async function submitHelp(request: QuickHelpDraft) {
    if (!help.writable || helpSaved) return
    quick.markAttempted()
    if (!await help.dispatch({ type: 'createRequest', helpRequestId: quick.id, request },quick.requestId)) return
    quick.clear(quick.id)
    if (active.current && location.hash === hash) location.hash = activityLink('quick-help','requests',quick.id)
  }

  const community = service === 'community' && (page === 'create' || page === 'explore' || page === 'activity')
    ? <CommunityPage key={hash} scope={scope} persona={helpActor} token={communityToken} page={page} item={item}
      section={page === 'activity' ? route.section as CommunitySection : undefined} fillHelp={fillHelp} />
    : null
  const projectActivity = service === 'projects' && page === 'activity'
    ? <ProjectsPage key={hash} connection={projects} viewerId={helpActor} page="activity" guest={demo.guest}
      section={route.page === 'activity' ? route.section as ProjectSection : undefined} />
    : null

  return <AppFrame connection={demo} identity={identity} page={page} attention={attention.length + unreadNotifications(help) + unreadProjectNotifications(projects)}>
    <AssistantWidget connection={assistant} />
    <main aria-label={labels[page]}>
      <div className="mode-bar"><span>{demo.guest ? 'Judge demo' : demo.canRunDemo ? 'Showcase sandbox' : 'Campus Skill Exchange'}</span>{modeActions}</div>
      {(demo.guest || service !== 'quick-help') && <DemoFeedback demo={demo} />}
      {showHelpFeedback && <QuickHelpFeedback connection={help} />}
      {page !== 'home' && page !== 'engine' && page !== 'leaderboard' && <h1>{labels[page]}</h1>}
      {page === 'explore' && <p className="page-helper">Find swaps, helpers, teammates and discussions on campus</p>}
      {page === 'activity' && <p className="page-helper">Everything you’re part of, in one place</p>}
      {(page === 'create' || page === 'explore') && <RequestModePicker mode={service} page={page} item={item} choose={(mode,type) => {
        location.hash = page === 'create' ? createLink(mode,type) : exploreLink(mode)
      }} />}
      {page === 'home' && <Home name={profile.name} counts={counts} activities={ongoing} attention={attention} help={help}
        swaps={suggestions}
        exchangeReady={demo.ready} exchangeError={demo.readError} />}
      {page === 'attention' && <>
        {attention.length ? <ActivityLinks items={attention} /> : <section className="surface"><h2>You’re caught up</h2>
          <p>Invitations and activities that need a response appear here.</p></section>}
        <QuickHelpNotifications connection={help} />
        <ProjectNotifications connection={projects} />
      </>}
      {page === 'explore' && service === 'exchange' && (demo.ready
        ? <Explore key={item ?? 'browse'} demo={demo} profile={profile} draft={{ ...swap.value, offerSkill: suggestedOffer ?? swap.value.offerSkill }}
          item={item}
          prefill={next => { if (swap.edited) setPendingPrefill(next); else fill(next) }} />
        : !demo.readError && <LoadingScreen label="Swap discovery" />)}
      {pendingPrefill && page === 'explore' && <div className="modal-overlay" role="presentation" onClick={() => setPendingPrefill(undefined)}>
        <section className="notice modal-card" role="alert" onClick={e => e.stopPropagation()}>
        <h2>Replace your swap draft?</h2><p>You already have a swap request in progress.</p>
        <div className="chips"><a className="secondary" href={createLink('exchange')}>Open my draft</a>
          <button onClick={() => { swap.clear(); fill(pendingPrefill) }}>Discard and prepare swap</button>
          <button onClick={() => setPendingPrefill(undefined)}>Keep browsing</button></div>
        </section>
      </div>}
      {pendingHelp && service === 'community' && <div className="modal-overlay" role="presentation" onClick={() => setPendingHelp(undefined)}>
        <section className="notice modal-card" role="alert" onClick={e => e.stopPropagation()}>
        <h2>Replace your Quick Help draft?</h2><p>You already have a Quick Help request in progress.</p>
        <div className="chips"><a className="secondary" href={createLink('quick-help')}>Open my draft</a>
          <button type="button" disabled={help.busy || (quick.attempted && !!help.readError)} onClick={() => applyHelp(pendingHelp)}>Replace draft</button>
          <button type="button" onClick={() => setPendingHelp(undefined)}>Keep browsing</button></div>
        </section>
      </div>}
      {page === 'explore' && service === 'community' && community}
      {page === 'explore' && service === 'projects' && <>
        {!projects.ready && !projects.readError && <LoadingScreen label="Project Partner Finder" />}
        {projects.ready && <ProjectsPage key={hash} connection={projects} viewerId={helpActor} page="explore" item={item} guest={demo.guest} />}
      </>}
      {page === 'explore' && service === 'quick-help' && <>
        {resetHelp && <QuickHelpDemoTools connection={help} reset={resetHelp} />}
        {!help.ready && !help.readError && <LoadingScreen label="Quick Help discovery" />}
        {help.ready && <QuickHelpExplore key={item ?? 'browse'} connection={help} courses={details.courses} item={item} guest={demo.guest} />}
      </>}
      {page === 'create' && !service && <CreateGuide />}
      {page === 'create' && service === 'exchange' && <>
        {!swap.persistent && <p className="notice" role="status">Browser storage is unavailable. Keep this tab open to retain your draft.</p>}
        <Post demo={demo} profile={profile} id={swap.id} draft={swap.value} submit={submitSwap}
          update={value => { if (draftEditable) swap.update(value) }} discard={swap.edited ? () => swap.clear() : undefined} />
      </>}
      {page === 'create' && service === 'community' && community}
      {page === 'create' && service === 'projects' &&
        <ProjectsPage key={hash} connection={projects} viewerId={helpActor} page="create" item={item} guest={demo.guest} />}
      {page === 'create' && service === 'quick-help' && <>
        {!quick.persistent && <p className="notice" role="status">Browser storage is unavailable. Keep this tab open to retain your draft.</p>}
        <QuickHelpPost connection={help} draft={quick.value} submit={submitHelp}
          update={value => { if (helpEditable) quick.update(value) }} discard={quick.edited ? () => quick.clear() : undefined} />
      </>}
      {page === 'activity' && <Activity route={route} demo={demo} profile={profile} help={help} rings={rings}
        requests={personal} helpActor={helpActor} community={community} projects={projectActivity} attention={attention}
        projectCounts={{ projects: (projects.snapshot?.projects ?? []).filter(view => view.ownerId === helpActor).length,
          applications: (projects.snapshot?.projects ?? []).filter(view => view.ownerId !== helpActor && view.myApplication).length,
          teams: (projects.snapshot?.projects ?? []).filter(view => view.member).length }} />}
      {page === 'leaderboard' && <Leaderboard guest={demo.guest} viewerId={profile.id} exchange={demo.exchange}
        requests={help.snapshot?.requests ?? []} demoHelp={demo.guest && help.demoState ? help.demoState.requests.flatMap(request =>
          request.session?.status === 'resolved' && request.claim?.status === 'accepted'
            ? [{ helperName: request.claim.helperName, claimId: request.claim.id }] : []) : undefined} />}
      {page === 'profile' && <StudentProfile profile={profile} guest={demo.guest} showcase={demo.canRunDemo} aiubEmailConfirmed={aiubEmailConfirmed}
        counts={counts} helpReady={help.ready} availability={help.snapshot?.availability ?? []} save={saveProfile}
        writable={demo.writable} actions={profileActions}
        projectsJoined={(projects.snapshot?.projects ?? []).filter(view => view.member).length} />}
      {page === 'engine' && (demo.ready ? <Engine demo={demo} userId={profile.id} /> : !demo.readError && <LoadingScreen label="Matching inspector" />)}
    </main>
  </AppFrame>
}
