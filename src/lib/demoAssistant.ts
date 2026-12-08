// Guest-demo copilot parity: the same deterministic brain as production, fed a digest
// assembled from the demo states already living in this browser's storage. No network,
// no Gemini — honest template drafting and real discovery over demo data.
import { useEffect, useRef, useState } from 'react'
import { copilotReply, defaultSuggestions, type CopilotDigest } from './assistantBrain'
import type { AssistantMessage, AssistantSnapshot } from './assistantContract'
import { assistantDailyLimit } from './assistantContract'
import { personas } from './skillExchange'
import { personaSkills, seedProjects, type DemoProjectsState } from './demoProjects'
import { seedQuickHelp, type DemoQuickHelpState } from './demoQuickHelp'
import type { GuestCommunityState } from './guestCommunity'

const storageKey = 'loopswap.guest.assistant.v1'

type DemoConversation = Record<string, AssistantMessage[]>

function readJson<T>(key: string): T | null {
  try {
    const stored = localStorage.getItem(key)
    return stored ? JSON.parse(stored) as T : null
  } catch { return null }
}

function buildDemoDigest(actor: string): CopilotDigest {
  const skills = personaSkills[actor] ?? []
  const projects = readJson<DemoProjectsState>('loopswap.guest.projects.v2') ?? seedProjects()
  const help = readJson<DemoQuickHelpState>('loopswap.guest.quickHelp.v1') ?? seedQuickHelp()
  const community = readJson<GuestCommunityState>('loopswap.community.guest.v1') ?? { posts: [] }

  const mine = projects.posts.filter(post => post.ownerName === actor)
  const openPosts = projects.posts
    .filter(post => post.status === 'open' && post.ownerName !== actor)
    .map(post => {
      const accepted = post.applications.filter(app => app.status === 'accepted').length
      const overlap = post.requiredSkills.filter(skill => skills.some(m => m.toLowerCase() === skill.toLowerCase())).length
      return { id: post.id, title: post.title, category: post.category, requiredSkills: post.requiredSkills,
        seatsOpen: post.maxTeamSize - 1 - accepted, overlap }
    })
    .filter(post => post.seatsOpen > 0)

  const openRequests = help.requests
    .filter(request => !request.cancelled && !request.claim && !request.session && request.requesterName !== actor)

  return {
    student: { skills, program: '', faculty: '' },
    activity: {
      exchanges: 0,
      helpRequests: help.requests.filter(request => request.requesterName === actor && !request.cancelled).length,
      projectsOwned: mine.length,
      applications: projects.posts.reduce((count,post) => count + post.applications.filter(app => app.applicantName === actor && app.status === 'pending').length,0),
      teams: projects.posts.reduce((count,post) => count + post.applications.filter(app => app.applicantName === actor && app.status === 'accepted').length,0),
    },
    projects: openPosts,
    community: community.posts.slice(0,20).map(post => ({ id: post.id, title: post.title, kind: post.type, replies: post.replies?.length ?? 0 })),
    exchangePosts: [],
    helpRequests: openRequests.slice(0,10)
      .map(request => ({ id: request.id, topic: request.topic, courseCode: request.courseCode ?? '', compensation: request.compensation ?? 'free' })),
  }
}

function loadConversation(actor: string): AssistantMessage[] {
  const all = readJson<DemoConversation>(storageKey)
  return all?.[actor] ?? []
}

export function useDemoAssistant(actor: string) {
  const [messages,setMessages] = useState<AssistantMessage[]>([])
  const [ready,setReady] = useState(false)
  const [busy,setBusy] = useState(false)
  const writing = useRef(false)

  useEffect(() => {
    setMessages(loadConversation(actor))
    setReady(true)
  },[actor])

  async function dispatch(command: { type: 'send'; body: string }): Promise<boolean> {
    if (writing.current || command.type !== 'send') return false
    const body = command.body.trim().slice(0,600)
    if (body.length < 2) return false
    writing.current = true
    setBusy(true)
    // Small delay so the demo feels like thinking, without any network.
    await new Promise(resolve => setTimeout(resolve,350))
    try {
      const reply = copilotReply(buildDemoDigest(actor),body)
      const now = new Date().toISOString()
      const userEntry: AssistantMessage = { id: crypto.randomUUID(), role: 'user', body, refs: [], createdAt: now }
      const replyEntry: AssistantMessage = { id: crypto.randomUUID(), role: 'assistant', body: reply.body, refs: reply.refs, draft: reply.draft, createdAt: new Date(Date.now() + 1).toISOString() }
      const next: AssistantMessage[] = [...loadConversation(actor), userEntry, replyEntry].slice(-60)
      const all = readJson<DemoConversation>(storageKey) ?? {}
      for (const persona of personas) if (!(persona in all)) all[persona] = []
      all[actor] = next
      localStorage.setItem(storageKey,JSON.stringify(all))
      setMessages(next)
      return true
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  const snapshot: AssistantSnapshot | undefined = ready
    ? { messages, suggestions: defaultSuggestions, remainingToday: assistantDailyLimit }
    : undefined

  return { snapshot, ready, busy, writable: ready && !busy, error: '', readError: '',
    retry: () => setMessages(loadConversation(actor)), dismiss: () => {}, dispatch }
}

export type DemoAssistantConnection = ReturnType<typeof useDemoAssistant>
