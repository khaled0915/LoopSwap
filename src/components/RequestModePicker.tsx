import { HandHelping, MessageCircleQuestion, MessagesSquare, Repeat2, UsersRound } from 'lucide-react'
import type { CommunityPostType } from '../lib/communityContract'
import type { Service } from '../lib/navigation'

const services = [
  { id: 'exchange', label: 'Skill Exchange', detail: 'Offer a skill and ask for one in return.', icon: Repeat2 },
  { id: 'quick-help', label: 'Quick Help', detail: 'Ask for or offer one-way help on a specific problem.', icon: HandHelping },
  { id: 'projects', label: 'Projects', detail: 'Publish a project and recruit teammates.', icon: UsersRound },
] as const
const communityCreate = [
  { type: 'question', label: 'Ask Community', detail: 'Ask a question and accept one answer.', icon: MessageCircleQuestion },
  { type: 'discussion', label: 'Start Discussion', detail: 'Open a shared academic discussion.', icon: MessagesSquare },
] as const

export function RequestModePicker({ mode, page, item, choose }: {
  mode?: Service; page: 'create' | 'explore'; item?: string; choose: (mode: Service, type?: CommunityPostType) => void
}) {
  const communityOptions = page === 'explore'
    ? [{ type: undefined, label: 'Community Board', detail: 'Browse questions and discussions.', icon: MessagesSquare }] as const
    : communityCreate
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
