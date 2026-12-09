import { ChevronRight, HandHelping, MessageCircleQuestion, MessagesSquare, Repeat2, UsersRound } from 'lucide-react'
import type { CommunityPostType } from '../lib/communityContract'
import type { Service } from '../lib/navigation'

const services = [
  { id: 'exchange', label: 'Skill Exchange', detail: 'Offer a skill and ask for one in return.',
    card: 'Tell campus what you can teach and what you want to learn. We match you into swaps and rings.', icon: Repeat2 },
  { id: 'quick-help', label: 'Quick Help', detail: 'Ask for or offer one-way help on a specific problem.',
    card: 'Describe one problem you are stuck on. We rank the best-matched helpers for you.', icon: HandHelping },
  { id: 'projects', label: 'Projects', detail: 'Publish a project and recruit teammates.',
    card: 'Post your project idea, roles and seats. Students apply and you pick your team.', icon: UsersRound },
] as const
const communityCreate = [
  { type: 'question', label: 'Ask Community', detail: 'Ask a question and accept one answer.',
    card: 'Ask a focused academic question. You can accept one helpful reply.', icon: MessageCircleQuestion },
  { type: 'discussion', label: 'Start Discussion', detail: 'Open a shared academic discussion.',
    card: 'Open a shared academic discussion. Everyone on campus can reply.', icon: MessagesSquare },
] as const

export function RequestModePicker({ mode, page, item, choose }: {
  mode?: Service; page: 'create' | 'explore'; item?: string; choose: (mode: Service, type?: CommunityPostType) => void
}) {
  const communityOptions = page === 'explore'
    ? [{ type: undefined, label: 'Community Board', detail: 'Browse questions and discussions.', icon: MessagesSquare, card: '' }] as const
    : communityCreate
  // On Create with nothing chosen yet, the picker is the page content: big friendly cards.
  // Once a form is open it collapses to the compact switcher so the form keeps the space.
  if (page === 'create' && !mode) {
    return <>
      <h2 id="create-start" className="create-cards-heading">Choose how you want to learn</h2>
      <p className="create-cards-intro">What do you want to share with campus today?</p>
      <div className="create-cards" role="group" aria-label="Request mode">
      {services.map(({ id, label, card, icon: Icon }) => <button key={id} type="button"
        className={'create-card ' + (id === 'quick-help' ? 'quick-help-mode' : id === 'projects' ? 'projects-mode' : 'exchange-mode')}
        aria-label={label} onClick={() => choose(id)}>
        <span className="create-card-icon" aria-hidden="true"><Icon size={20} /></span>
        <span className="create-card-text">
          <strong>{label}</strong>
          <span>{card}</span>
          <small>takes ~1 min</small>
        </span>
        <ChevronRight size={18} aria-hidden="true" className="create-card-chevron" />
      </button>)}
      {communityCreate.map(({ type, label, card, icon: Icon }) => <button key={'community-' + type} type="button"
        className="create-card community-mode" aria-label={label} onClick={() => choose('community',type)}>
        <span className="create-card-icon" aria-hidden="true"><Icon size={20} /></span>
        <span className="create-card-text">
          <strong>{label}</strong>
          <span>{card}</span>
          <small>takes ~1 min</small>
        </span>
        <ChevronRight size={18} aria-hidden="true" className="create-card-chevron" />
      </button>)}
      </div>
    </>
  }
  return <div className={'request-modes ' + page} role="group" aria-label="Request mode">
    {services.map(({ id, label, detail, icon: Icon }) => <button key={id} type="button"
      className={id === 'quick-help' ? 'quick-help-mode' : id === 'projects' ? 'projects-mode' : 'exchange-mode'}
      aria-pressed={mode === id} aria-label={label} aria-describedby={'request-mode-' + id} onClick={() => choose(id)}>
      <Icon size={19} aria-hidden="true" />
      <strong>{label}</strong>
      <span id={'request-mode-' + id}>{detail}</span>
    </button>)}
    {communityOptions.map(({ type, label, detail, icon: Icon }) => {
      const id = type ? 'community-' + type : 'community'
      const pressed = mode === 'community' && (page === 'explore' || item === type)
      return <button key={id} type="button" className="community-mode"
        aria-pressed={pressed} aria-label={label} aria-describedby={'request-mode-' + id} onClick={() => choose('community',type)}>
        <Icon size={19} aria-hidden="true" />
        <strong>{label}</strong>
        <span id={'request-mode-' + id}>{detail}</span>
      </button>
    })}
  </div>
}
