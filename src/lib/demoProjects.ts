import type { ApplicationDraft, ApplicationStatus, Compatibility, ProjectDraft, ProjectNotification,
  ProjectStatus, ProjectView } from './projectContract.js'
import { applicantSkills, deterministicCompatibility, matchedSkills, missingSkills } from './projectFit.js'
import { projectCommand } from './projectInput.js'
import { personaIdentityFor } from './authorIdentity.js'
import { personas, uuid, type ChatMessage } from './skillExchange.js'

export type DemoPersona = typeof personas[number]

type DemoApplication = ApplicationDraft & {
  applicantName: DemoPersona
  status: ApplicationStatus
  compatibility: Compatibility | null
  createdAt: string
  respondedAt: string | null
}

type DemoProject = ProjectDraft & {
  id: string
  ownerName: DemoPersona
  status: ProjectStatus
  applications: DemoApplication[]
  messages: ChatMessage[]
  createdAt: string
}

type DemoNotification = ProjectNotification & { userId: DemoPersona }

export type DemoProjectsState = {
  posts: DemoProject[]
  notifications?: DemoNotification[]
}

const iso = (time: number) => new Date(time).toISOString()

// Demo personas carry fixed skill sets so recommendations and compatibility work the same
// way for every judge, mirroring how personaIdentity fixes their program and faculty.
export const personaSkills: Record<string, string[]> = {
  Khaled: ['javascript','react','typescript','node.js'],
  Rafi: ['marketing','writing','presentation','excel'],
  Nusrat: ['writing','research','editing','literature'],
  Tanvir: ['python','machine learning','data analysis','matlab'],
}

function skillsOf(name: string) {
  return personaSkills[name] ?? []
}

export function seedProjects(now = Date.now()): DemoProjectsState {
  const hour = 60 * 60_000
  // Four projects across categories, owners and lifecycle states, so every persona opens the
  // demo into a living campus: Khaled starts with two applications waiting for review, Tanvir
  // is already inside a formed team, and Rafi and Tanvir own open projects anyone can join.
  const hackathon: DemoProject = {
    id: '00000000-0000-4000-8000-000000000101',
    ownerName: 'Khaled',
    title: 'AIUB Hackathon: campus navigation assistant',
    description: 'Building a mobile-first assistant that helps new students find rooms, offices and facilities across the AIUB campus. We plan to enter the upcoming inter-university hackathon with a working prototype.',
    category: 'Hackathon',
    objectives: 'Ship a working prototype in four weeks and compete in the hackathon finals.',
    requiredSkills: ['react','typescript','ui design'],
    desiredRoles: ['frontend developer','designer','pitch presenter'],
    maxTeamSize: 3,
    duration: '4 weeks',
    availability: 'Evenings after 6pm, twice a week',
    collaboration: 'either',
    status: 'open',
    applications: [
      { applicantName: 'Tanvir', skills: ['python','machine learning','data analysis'],
        contribution: 'I can build the routing logic and the indoor positioning prototype.',
        experience: 'Two ML course projects and one data-analysis competition.',
        availability: 'Evenings after 5pm, flexible on weekends',
        motivation: 'I want to turn my ML coursework into something students actually use.',
        status: 'pending',
        compatibility: deterministicCompatibility(
          { requiredSkills: ['react','typescript','ui design'] },
          applicantSkills({ skills: ['python','machine learning','data analysis'] },skillsOf('Tanvir'))),
        createdAt: iso(now - 2 * hour), respondedAt: null },
      { applicantName: 'Nusrat', skills: ['writing','research','presentation'],
        contribution: 'I can lead the pitch, write the documentation and run user interviews.',
        experience: 'Presented three departmental showcases and edited the faculty magazine.',
        availability: 'Weekday afternoons',
        motivation: 'Hackathons look fun and this team needs someone who is not a coder.',
        status: 'pending',
        compatibility: deterministicCompatibility(
          { requiredSkills: ['react','typescript','ui design'] },
          applicantSkills({ skills: ['writing','research','presentation'] },skillsOf('Nusrat'))),
        createdAt: iso(now - 1 * hour), respondedAt: null },
    ],
    messages: [],
    createdAt: iso(now - 5 * hour),
  }
  const research: DemoProject = {
    id: '00000000-0000-4000-8000-000000000102',
    ownerName: 'Nusrat',
    title: 'Bangla NLP research corpus',
    description: 'Collecting and annotating a Bangla text corpus for lightweight language-model research, aiming at a student workshop paper by the end of the semester.',
    category: 'Research',
    objectives: 'Annotate 5,000 sentences and submit a workshop paper this semester.',
    requiredSkills: ['python','machine learning','writing'],
    desiredRoles: ['research assistant','writer'],
    maxTeamSize: 2,
    duration: '8 weeks',
    availability: 'Weekends, plus one weekday evening',
    collaboration: 'online',
    status: 'team_full',
    applications: [
      { applicantName: 'Tanvir', skills: ['python','machine learning'],
        contribution: 'I can build the annotation pipeline and train the baseline models.',
        experience: 'ML coursework plus a kaggle-style competition last semester.',
        availability: 'Weekends fully, weekday evenings after 6pm',
        motivation: 'Bangla NLP is exactly the research direction I want for my thesis.',
        status: 'accepted',
        compatibility: deterministicCompatibility(
          { requiredSkills: ['python','machine learning','writing'] },
          applicantSkills({ skills: ['python','machine learning'] },skillsOf('Tanvir'))),
        createdAt: iso(now - 30 * hour), respondedAt: iso(now - 26 * hour) },
    ],
    messages: [
      { id: '00000000-0000-4000-8000-000000000201', userId: 'Nusrat',
        text: 'Welcome aboard! I shared the annotation guidelines in our drive folder.', sentAt: iso(now - 25 * hour) },
      { id: '00000000-0000-4000-8000-000000000202', userId: 'Tanvir',
        text: 'Thanks! I will have the tokenizer benchmark ready before the weekend.', sentAt: iso(now - 24 * hour) },
      { id: '00000000-0000-4000-8000-000000000203', userId: 'Nusrat',
        text: 'Perfect — I will start annotating the first batch tonight.', sentAt: iso(now - 23 * hour) },
    ],
    createdAt: iso(now - 32 * hour),
  }
  const startup: DemoProject = {
    id: '00000000-0000-4000-8000-000000000103',
    ownerName: 'Rafi',
    title: 'Startup pitch: campus meal-planning app',
    description: 'A subscription meal-planning service for AIUB students — pre-order lunch, skip the cafeteria queue. Preparing the pitch deck for the entrepreneurship competition.',
    category: 'Startup',
    objectives: 'Validate demand with 100 survey responses and pitch at the entrepreneurship competition.',
    requiredSkills: ['marketing','writing','figma'],
    desiredRoles: ['pitch lead','designer'],
    maxTeamSize: 3,
    duration: '3 weeks',
    availability: 'Two evenings a week',
    collaboration: 'on campus',
    status: 'open',
    applications: [],
    messages: [],
    createdAt: iso(now - 8 * hour),
  }
  const robotics: DemoProject = {
    id: '00000000-0000-4000-8000-000000000104',
    ownerName: 'Tanvir',
    title: 'Robotics olympiad: line-follower',
    description: 'Building a line-following robot for the national robotics olympiad. Hardware is partially assembled; we need control-loop tuning and a maze-solving strategy.',
    category: 'Competition',
    objectives: 'Qualify in the regional round and tune the robot for the finals.',
    requiredSkills: ['arduino','electronics','python'],
    desiredRoles: ['hardware lead','programmer'],
    maxTeamSize: 4,
    duration: '6 weeks',
    availability: 'Fridays after 3pm',
    collaboration: 'on campus',
    status: 'open',
    applications: [],
    messages: [],
    createdAt: iso(now - 2 * hour),
  }
  return {
    posts: [hackathon,research,startup,robotics],
    notifications: [
      { id: '00000000-0000-4000-8000-000000000301', userId: 'Khaled', kind: 'application', projectId: hackathon.id,
        title: 'Tanvir applied to "AIUB Hackathon: campus navigation assistant"',
        body: 'python, machine learning, data analysis — open the project to review their application.',
        createdAt: iso(now - 2 * hour), read: false },
      { id: '00000000-0000-4000-8000-000000000302', userId: 'Khaled', kind: 'application', projectId: hackathon.id,
        title: 'Nusrat applied to "AIUB Hackathon: campus navigation assistant"',
        body: 'writing, research, presentation — open the project to review their application.',
        createdAt: iso(now - 1 * hour), read: false },
      { id: '00000000-0000-4000-8000-000000000303', userId: 'Tanvir', kind: 'accepted', projectId: research.id,
        title: 'You joined "Bangla NLP research corpus"',
        body: 'The project owner accepted your application. Open the project to meet your team.',
        createdAt: iso(now - 26 * hour), read: true },
      { id: '00000000-0000-4000-8000-000000000304', userId: 'Nusrat', kind: 'team_full', projectId: research.id,
        title: '"Bangla NLP research corpus" is now full',
        body: 'Your team reached its maximum size and applications are closed.',
        createdAt: iso(now - 26 * hour), read: true },
    ],
  }
}

function membersOf(project: DemoProject) {
  const identity = personaIdentityFor(project.ownerName)
  return [
    { id: project.ownerName, name: project.ownerName, program: identity.program, faculty: identity.faculty, university: identity.university,
      skills: [] as string[], owner: true, joinedAt: project.createdAt },
    ...project.applications.filter(item => item.status === 'accepted').map(item => {
      const applicant = personaIdentityFor(item.applicantName)
      return { id: item.applicantName, name: item.applicantName, program: applicant.program, faculty: applicant.faculty, university: applicant.university,
        skills: skillsOf(item.applicantName), owner: false, joinedAt: item.respondedAt ?? item.createdAt }
    }),
  ]
}

function visibleTo(project: DemoProject, actor: DemoPersona) {
  if (project.status === 'open' || project.status === 'team_full') return true
  return project.ownerName === actor || project.applications.some(item => item.applicantName === actor)
}

export function readDemoProjects(state: DemoProjectsState, actor: DemoPersona) {
  const viewerSkills = skillsOf(actor)
  const projects: ProjectView[] = []
  for (const project of state.posts) {
    if (!visibleTo(project,actor)) continue
    const own = project.ownerName === actor
    const mine = project.applications.find(item => item.applicantName === actor) ?? null
    const member = own || (!!mine && mine.status === 'accepted')
    const members = membersOf(project)
    const matched = matchedSkills(project.requiredSkills,viewerSkills)
    projects.push({
      title: project.title, description: project.description, category: project.category,
      objectives: project.objectives, requiredSkills: project.requiredSkills, desiredRoles: project.desiredRoles,
      maxTeamSize: project.maxTeamSize, duration: project.duration, availability: project.availability,
      collaboration: project.collaboration,
      id: project.id, ownerId: project.ownerName, ownerName: project.ownerName,
      ownerProgram: personaIdentityFor(project.ownerName).program, ownerFaculty: personaIdentityFor(project.ownerName).faculty,
      ownerUniversity: personaIdentityFor(project.ownerName).university,
      ownerSkills: [],
      status: project.status, members, openSeats: project.maxTeamSize - members.length,
      applications: own ? project.applications.map(item => {
        const identity = personaIdentityFor(item.applicantName)
        return { ...item, applicantId: item.applicantName, applicantProgram: identity.program,
          applicantFaculty: identity.faculty, applicantUniversity: identity.university, profileSkills: skillsOf(item.applicantName) }
      }) : [],
      myApplication: mine ? { status: mine.status, skills: mine.skills, contribution: mine.contribution,
        experience: mine.experience, availability: mine.availability, motivation: mine.motivation,
        compatibility: mine.compatibility, createdAt: mine.createdAt } : null,
      canApply: !own && !mine && project.status === 'open',
      messages: member ? project.messages : [],
      member, createdAt: project.createdAt,
      fit: own ? null : {
        matchedSkills: matched, missingSkills: missingSkills(project.requiredSkills,viewerSkills),
        complementary: false, explanation: null,
      },
    })
  }
  projects.sort((a,b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  const notifications: ProjectNotification[] = (state.notifications ?? [])
    .filter(note => note.userId === actor)
    .map((note,index) => ({ note,index }))
    .sort((a,b) => b.note.createdAt.localeCompare(a.note.createdAt) || b.index - a.index)
    .map(item => item.note).slice(0,20)
    .map(({ userId: _user, ...note }) => note)
  return { projects, notifications }
}

function refreshTeamStatus(project: DemoProject): DemoProject {
  if (project.status !== 'open' && project.status !== 'team_full') return project
  const members = membersOf(project).length
  const status: ProjectStatus = members >= project.maxTeamSize ? 'team_full' : 'open'
  return status === project.status ? project : { ...project, status }
}

export function changeDemoProjects(state: DemoProjectsState, actor: DemoPersona, input: unknown, now = Date.now()): DemoProjectsState {
  const command = projectCommand(input)
  const tell = (next: DemoProjectsState, notes: Omit<DemoNotification,'id' | 'createdAt' | 'read'>[]): DemoProjectsState =>
    notes.length ? { ...next, notifications: [...(next.notifications ?? []),
      ...notes.map(note => ({ ...note, id: uuid(), createdAt: iso(now), read: false }))] } : next
  const notice = (userId: DemoPersona, kind: DemoNotification['kind'], title: string, projectId: string, body: string) =>
    ({ userId, kind, title, projectId, body })

  if (command.type === 'readNotifications') {
    return { ...state, notifications: state.notifications?.map(note =>
      note.userId === actor && !note.read ? { ...note, read: true } : note) }
  }

  const { projectId } = command

  if (command.type === 'createPost') {
    if (state.posts.some(item => item.id === projectId)) throw new Error('That project was already posted.')
    const project: DemoProject = { ...command.post, id: projectId, ownerName: actor, status: 'open',
      applications: [], messages: [], createdAt: iso(now) }
    return { ...state, posts: [project,...state.posts] }
  }

  const project = state.posts.find(item => item.id === projectId)
  if (!project) throw new Error('Project not found.')
  const own = project.ownerName === actor
  const replace = (next: DemoProject) => ({ ...state, posts: state.posts.map(item => item === project ? next : item) })

  if (command.type === 'setStatus') {
    if (!own) throw new Error('Only the project owner can change its status.')
    if (project.status === 'completed') throw new Error('A completed project stays completed.')
    if (command.status !== 'open') return replace({ ...project, status: command.status })
    if (project.status === 'open' || project.status === 'team_full') return state
    return replace(refreshTeamStatus({ ...project, status: 'open' }))
  }

  if (command.type === 'apply') {
    if (own) throw new Error('You cannot apply to your own project.')
    if (project.status === 'team_full') throw new Error('This team is full and no longer accepting applications.')
    if (project.status !== 'open') throw new Error('This project is no longer accepting applications.')
    if (project.applications.some(item => item.applicantName === actor)) throw new Error('You have already applied to this project.')
    const compatibility = deterministicCompatibility(project,applicantSkills(command.application,skillsOf(actor)))
    const application: DemoApplication = { ...command.application, applicantName: actor, status: 'pending',
      compatibility, createdAt: iso(now), respondedAt: null }
    return tell(replace({ ...project, applications: [...project.applications,application] }),
      [notice(project.ownerName,'application',`${actor} applied to "${project.title}"`,projectId,
        `${command.application.skills.slice(0,4).join(', ')} — open the project to review their application.`)])
  }

  if (command.type === 'sendMessage') {
    const member = own || project.applications.some(item => item.applicantName === actor && item.status === 'accepted')
    if (!member) throw new Error('Only team members can write project messages.')
    return replace({ ...project, messages: [...project.messages,{ id: uuid(), userId: actor, text: command.text, sentAt: iso(now) }] })
  }

  const applicantName = command.type === 'withdrawApplication' ? actor
    : command.type === 'acceptApplication' || command.type === 'rejectApplication' ? command.applicantId
    : command.type === 'removeMember' ? command.memberId : actor
  const application = project.applications.find(item => item.applicantName === applicantName)

  if (command.type === 'withdrawApplication') {
    if (!application || !['pending','accepted'].includes(application.status)) throw new Error('No live application to withdraw.')
    const leaving = application.status === 'accepted'
    const next: DemoProject = { ...project, applications: project.applications.map(item =>
      item === application ? { ...item, status: 'withdrawn', respondedAt: item.respondedAt ?? iso(now) } : item) }
    return replace(leaving ? refreshTeamStatus(next) : next)
  }

  if (command.type === 'acceptApplication' || command.type === 'rejectApplication') {
    if (!own) throw new Error('Only the project owner reviews applications.')
    if (!application || application.status !== 'pending') throw new Error('No pending application from this student.')
    if (command.type === 'rejectApplication') {
      return tell(replace({ ...project, applications: project.applications.map(item =>
        item === application ? { ...item, status: 'rejected', respondedAt: iso(now) } : item) }),
        [notice(application.applicantName,'rejected',`Application update for "${project.title}"`,projectId,
          'The project owner decided not to move forward this time.')])
    }
    if (project.status !== 'open' && project.status !== 'team_full') throw new Error('This project is not accepting new members.')
    if (membersOf(project).length >= project.maxTeamSize) throw new Error('This team is already full.')
    const accepted: DemoProject = { ...project, applications: project.applications.map(item =>
      item === application ? { ...item, status: 'accepted', respondedAt: iso(now) } : item) }
    const filling = membersOf(accepted).length >= accepted.maxTeamSize
    const notes = [notice(application.applicantName,'accepted',`You joined "${project.title}"`,projectId,
      'The project owner accepted your application. Open the project to meet your team.')]
    if (filling) notes.push(notice(project.ownerName,'team_full',`"${project.title}" is now full`,projectId,
      'Your team reached its maximum size and applications are closed.'))
    return tell(replace(filling ? refreshTeamStatus(accepted) : accepted),notes)
  }

  if (command.type === 'removeMember') {
    if (!own) throw new Error('Only the project owner manages team members.')
    if (!application || application.status !== 'accepted') throw new Error('This student is not on the team.')
    const next: DemoProject = { ...project, applications: project.applications.map(item =>
      item === application ? { ...item, status: 'removed', respondedAt: iso(now) } : item) }
    return tell(replace(refreshTeamStatus(next)),
      [notice(application.applicantName,'removed',`Team update for "${project.title}"`,projectId,
        'The project owner removed you from the team.')])
  }

  throw new Error('Unknown project action.')
}
