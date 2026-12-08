import type { ReactNode } from 'react'
import { activityLink, createLink, communitySections, exchangeSections, helpSections, projectSections, type CommunitySection, type ExchangeSection, type HelpSection, type ProjectSection, type Route } from '../lib/navigation'
import { helpSection, isClosedHelp, ringSection } from '../lib/studentActivity'
import type { QuickHelpRequestView } from '../lib/quickHelpContract'
import type { Profile, Ring } from '../lib/skillExchange'
import type { Demo } from '../lib/useDemoExchange'
import type { QuickHelpConnection } from '../lib/useQuickHelp'
import { LoadingScreen } from './DemoFeedback'
import { ExchangePosts } from './Explore'
import { RequestCard } from './QuickHelpExplore'
import { RingCard } from './Rings'

const exchangeLabels: Record<ExchangeSection, string> = { posts: 'My Posts', invitations: 'Invitations', rings: 'Active Rings', history: 'Exchange History' }
const helpLabels: Record<HelpSection, string> = { requests: 'My Requests', helping: 'Helping Others', sessions: 'Active Sessions', history: 'Help History' }
const communityLabels: Record<CommunitySection, string> = { posts: 'My Posts', replies: 'My Replies' }
const projectLabels: Record<ProjectSection, string> = { projects: 'My Projects', applications: 'My Applications', teams: 'My Teams' }

export function Activity({ route, demo, profile, help, rings, requests, helpActor, community, projects }: {
  route: Extract<Route,{ page: 'activity' }>; demo: Demo; profile: Profile; help: QuickHelpConnection;
  rings: Ring[]; requests: QuickHelpRequestView[]; helpActor: string; community?: ReactNode; projects?: ReactNode
}) {
  const { service, section, item } = route
  return <>
    <div className="chips" role="group" aria-label="Activity service">
      <a className="secondary" aria-current={service === 'exchange' ? 'true' : undefined} href={activityLink('exchange','rings')}>Skill Exchange</a>
      <a className="secondary" aria-current={service === 'quick-help' ? 'true' : undefined} href={activityLink('quick-help','requests')}>Quick Help</a>
      <a className="secondary community-choice" aria-current={service === 'community' ? 'true' : undefined} href={activityLink('community','posts')}>Community Board</a>
      <a className="secondary" aria-current={service === 'projects' ? 'true' : undefined} href={activityLink('projects','projects')}>Projects</a>
    </div>
    <div className="chips" role="group" aria-label={service === 'exchange' ? 'Swap activity' : service === 'community' ? 'Community activity' : 'Quick Help activity'}>
      {service === 'exchange' ? exchangeSections.map(value => <a key={value} className="secondary"
        aria-current={section === value ? 'true' : undefined} href={activityLink(service,value)}>{exchangeLabels[value]}</a>)
        : service === 'community' ? communitySections.map(value => <a key={value} className="secondary"
          aria-current={section === value ? 'true' : undefined} href={activityLink(service,value)}>{communityLabels[value]}</a>)
        : service === 'projects' ? projectSections.map(value => <a key={value} className="secondary"
          aria-current={section === value ? 'true' : undefined} href={activityLink(service,value)}>{projectLabels[value]}</a>)
        : helpSections.map(value => <a key={value} className="secondary" aria-current={section === value ? 'true' : undefined}
          href={activityLink(service,value)}>{helpLabels[value]}</a>)}
    </div>
    {service === 'community' ? community
      : service === 'projects' ? projects
      : service === 'exchange' ? <ExchangeActivity demo={demo} profile={profile} rings={rings} section={section as ExchangeSection} item={item} />
      : <HelpActivity help={help} actor={helpActor} requests={requests} section={section as HelpSection} item={item} guest={demo.guest} />}
  </>
}

function ExchangeActivity({ demo, profile, rings, section, item }: {
  demo: Demo; profile: Profile; rings: Ring[]; section: ExchangeSection; item?: string
}) {
  const selected = rings.filter(ring => item ? ring.id === item : ringSection(ring) === section).slice().reverse()
  return <section aria-label={exchangeLabels[section]}>
    {!demo.ready && !demo.readError && <LoadingScreen label="Swap activity" />}
    {demo.ready && (section === 'posts' && !item ? <ExchangePosts demo={demo} profile={profile} /> : <>
      {selected.map(ring => <RingCard key={ring.id} ring={ring} demo={demo} userId={profile.id} />)}
      {!selected.length && <div className="surface"><h2>{item ? 'Swap Ring unavailable' : section === 'rings' ? 'No active rings'
        : section === 'invitations' ? 'No invitations' : 'No exchange history'}</h2>
        {!item && <a href={createLink('exchange')} className="action">Post a swap request</a>}
      </div>}
    </>)}
  </section>
}

function HelpActivity({ help, actor, requests, section, item, guest }: {
  help: QuickHelpConnection; actor: string; requests: QuickHelpRequestView[]; section: HelpSection; item?: string; guest: boolean
}) {
  const selected = requests.filter(request => {
    if (item) return request.id === item
    if (section === 'requests') return request.requesterId === actor && !isClosedHelp(request)
    if (section === 'helping') return (request.claim?.helperId === actor || request.invitation?.status === 'pending') && !isClosedHelp(request)
    if (section === 'history') return helpSection(request,actor) === 'history' || request.pastSessions.length > 0
    return helpSection(request,actor) === 'sessions'
  })
  return <section aria-label={helpLabels[section]}>
    {!help.ready && !help.readError && <LoadingScreen label="Quick Help activity" />}
    {help.ready && selected.map(request => <RequestCard key={request.id} request={request} connection={help} userId={actor} guest={guest}
      historyOnly={!item && section === 'history' && !isClosedHelp(request)} />)}
    {help.ready && !selected.length && <div className="surface"><h2>{item ? 'Help request unavailable' : 'No Quick Help activity here'}</h2>
      {!item && <a href={createLink('quick-help')} className="action">Request Quick Help</a>}</div>}
  </section>
}
