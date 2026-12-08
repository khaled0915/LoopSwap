import { describe, expect, it } from 'vitest'
import { changeDemoProjects, readDemoProjects, seedProjects } from './demoProjects'
import { uuid } from './skillExchange'

const post = {
  title: 'Research team for NLP study', description: 'Exploring lightweight language models for Bangla text.',
  category: 'Research' as const, objectives: 'Publish a workshop paper.',
  requiredSkills: ['python','machine learning'], desiredRoles: ['research assistant','writer'],
  maxTeamSize: 2, duration: '8 weeks', availability: 'Weekends', collaboration: 'online' as const,
}
const application = {
  skills: ['python','machine learning'], contribution: 'I can run the experiments.',
  experience: 'One ML course project.', availability: 'Weekends', motivation: 'I want research experience.',
}

describe('demo project partner finder', () => {
  it('seeds a living campus: owner dashboard, formed team and open projects', () => {
    const state = seedProjects()
    // Khaled owns the hackathon project with two pending applications and unread notifications.
    const owner = readDemoProjects(state,'Khaled')
    const hackathon = owner.projects.find(view => view.ownerId === 'Khaled')
    expect(hackathon?.title).toContain('Hackathon')
    expect(hackathon?.applications.length).toBe(2)
    expect(hackathon?.applications.every(item => item.status === 'pending')).toBe(true)
    expect(hackathon?.applications[0].compatibility?.score).toBeGreaterThan(0)
    expect(owner.notifications?.some(note => !note.read && note.kind === 'application')).toBe(true)
    // Tanvir is an accepted member of the research project: full team, visible chat.
    const member = readDemoProjects(state,'Tanvir')
    const research = member.projects.find(view => view.ownerId === 'Nusrat')
    expect(research?.status).toBe('team_full')
    expect(research?.member).toBe(true)
    expect(research?.messages.length).toBe(3)
    // Rafi sees every open project but no applications, messages or owner internals.
    const viewer = readDemoProjects(state,'Rafi')
    expect(viewer.projects.length).toBe(4)
    expect(viewer.projects.every(view => view.applications.length === 0)).toBe(true)
    const outsiders = viewer.projects.find(view => view.ownerId === 'Nusrat')
    expect(outsiders?.messages).toEqual([])
    expect(outsiders?.canApply).toBe(false)
  })

  it('covers the full lifecycle: apply, notify, accept, chat, team full', () => {
    let state = seedProjects()
    const projectId = uuid()
    state = changeDemoProjects(state,'Khaled',{ type: 'createPost', projectId, post })

    state = changeDemoProjects(state,'Tanvir',{ type: 'apply', projectId, application })
    // The owner is notified and sees the application with compatibility.
    const ownerView = readDemoProjects(state,'Khaled')
    expect(ownerView.notifications?.some(note => note.kind === 'application')).toBe(true)
    const owned = ownerView.projects.find(item => item.id === projectId)
    expect(owned?.applications.length).toBe(1)
    expect(owned?.applications[0].compatibility?.score).toBeGreaterThan(0)
    expect(owned?.applications[0].compatibility?.matchedSkills).toContain('python')

    // Duplicates are impossible, and non-owners cannot review.
    expect(() => changeDemoProjects(state,'Tanvir',{ type: 'apply', projectId, application })).toThrow()
    expect(() => changeDemoProjects(state,'Rafi',{ type: 'acceptApplication', projectId, applicantId: 'Tanvir' })).toThrow()

    state = changeDemoProjects(state,'Khaled',{ type: 'acceptApplication', projectId, applicantId: 'Tanvir' })
    const joined = readDemoProjects(state,'Tanvir')
    const view = joined.projects.find(item => item.id === projectId)
    expect(view?.myApplication?.status).toBe('accepted')
    expect(view?.member).toBe(true)
    // Owner + one member fills the two-seat team.
    expect(view?.status).toBe('team_full')
    expect(view?.openSeats).toBe(0)
    expect(joined.notifications?.some(note => note.kind === 'accepted')).toBe(true)

    // Members chat; outsiders can neither read nor write.
    state = changeDemoProjects(state,'Tanvir',{ type: 'sendMessage', projectId, text: 'Happy to be here!' })
    expect(readDemoProjects(state,'Tanvir').projects.find(item => item.id === projectId)?.messages.length).toBe(1)
    expect(() => changeDemoProjects(state,'Rafi',{ type: 'sendMessage', projectId, text: 'hi' })).toThrow()
    // Rafi never applied, so the full project no longer accepts her either.
    expect(() => changeDemoProjects(state,'Nusrat',{ type: 'apply', projectId, application })).toThrow()
  })

  it('rejects with a notification and removal reopens the seat', () => {
    let state = seedProjects()
    const projectId = uuid()
    state = changeDemoProjects(state,'Khaled',{ type: 'createPost', projectId, post })
    state = changeDemoProjects(state,'Tanvir',{ type: 'apply', projectId, application })
    state = changeDemoProjects(state,'Rafi',{ type: 'apply', projectId, application })
    state = changeDemoProjects(state,'Khaled',{ type: 'rejectApplication', projectId, applicantId: 'Rafi' })
    const rejected = readDemoProjects(state,'Rafi')
    expect(rejected.projects.find(item => item.id === projectId)?.myApplication?.status).toBe('rejected')
    expect(rejected.notifications?.some(note => note.kind === 'rejected')).toBe(true)

    state = changeDemoProjects(state,'Khaled',{ type: 'acceptApplication', projectId, applicantId: 'Tanvir' })
    expect(readDemoProjects(state,'Khaled').projects.find(item => item.id === projectId)?.status).toBe('team_full')
    state = changeDemoProjects(state,'Khaled',{ type: 'removeMember', projectId, memberId: 'Tanvir' })
    const reopened = readDemoProjects(state,'Khaled')
    expect(reopened.projects.find(item => item.id === projectId)?.status).toBe('open')
    expect(readDemoProjects(state,'Tanvir').notifications?.some(note => note.kind === 'removed')).toBe(true)
  })

  it('closing hides the project from uninvolved students and blocks applications', () => {
    let state = seedProjects()
    const projectId = uuid()
    state = changeDemoProjects(state,'Khaled',{ type: 'createPost', projectId, post })
    state = changeDemoProjects(state,'Khaled',{ type: 'setStatus', projectId, status: 'closed' })
    expect(readDemoProjects(state,'Rafi').projects.find(item => item.id === projectId)).toBeUndefined()
    expect(readDemoProjects(state,'Khaled').projects.find(item => item.id === projectId)).toBeTruthy()
    expect(() => changeDemoProjects(state,'Tanvir',{ type: 'apply', projectId, application })).toThrow()
  })

  it('marks notifications read without deleting them', () => {
    let state = seedProjects()
    const projectId = uuid()
    state = changeDemoProjects(state,'Khaled',{ type: 'createPost', projectId, post })
    state = changeDemoProjects(state,'Tanvir',{ type: 'apply', projectId, application })
    expect(readDemoProjects(state,'Khaled').notifications?.some(note => !note.read)).toBe(true)
    state = changeDemoProjects(state,'Khaled',{ type: 'readNotifications' })
    const after = readDemoProjects(state,'Khaled')
    expect(after.notifications?.length).toBeGreaterThan(0)
    expect(after.notifications?.every(note => note.read)).toBe(true)
  })
})
