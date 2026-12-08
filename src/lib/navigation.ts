import { useSyncExternalStore } from 'react'

export type Service = 'exchange' | 'quick-help' | 'community' | 'projects'
export const exchangeSections = ['posts','invitations','rings','history'] as const
export const helpSections = ['requests','helping','sessions','history'] as const
export const communitySections = ['posts','replies'] as const
export const projectSections = ['projects','applications','teams'] as const
export type ExchangeSection = typeof exchangeSections[number]
export type HelpSection = typeof helpSections[number]
export type CommunitySection = typeof communitySections[number]
export type ProjectSection = typeof projectSections[number]
export type ActivitySection = ExchangeSection | HelpSection | CommunitySection | ProjectSection
export type Route = { page: 'home' | 'profile' | 'engine' | 'attention' | 'leaderboard' } |
  { page: 'create' | 'explore'; service?: Service; item?: string } |
  { page: 'activity'; service: Service; section: ActivitySection; item?: string }

export const homeLink = '#home'
export const createLink = (service: Service, item?: string) => `#create/${service}${item ? '/' + item : ''}`
export const exploreLink = (service: Service, item?: string) => `#explore/${service}${item ? '/' + item : ''}`
export const activityLink = (service: Service, section: ActivitySection, item?: string) =>
  `#activity/${service}/${section}${item ? '/' + item : ''}`

export function parseRoute(hash: string): Route {
  const [page, mode, section, item] = hash.slice(1).split('/')
  const service = mode === 'community' ? 'community' : mode === 'quick-help' ? 'quick-help' : mode === 'projects' ? 'projects' : 'exchange'
  if (page === 'rings') return { page: 'create', service: 'exchange' }
  if (page === 'post') return { page: 'create' }
  if (page === 'create') return { page, service: mode ? service : undefined, item: service === 'community' ? section : undefined }
  if (page === 'explore') return { page, service, item: section }
  if (page === 'activity') {
    const selected = service === 'quick-help'
      ? helpSections.find(value => value === section) ?? 'requests'
      : service === 'community'
        ? communitySections.find(value => value === section) ?? 'posts'
        : service === 'projects'
          ? projectSections.find(value => value === section) ?? 'projects'
          : exchangeSections.find(value => value === section) ?? 'rings'
    return { page, service, section: selected, item }
  }
  if (page === 'profile' || page === 'engine' || page === 'attention' || page === 'leaderboard') return { page }
  return { page: 'home' }
}

function subscribe(update: () => void) {
  window.addEventListener('hashchange',update)
  return () => window.removeEventListener('hashchange',update)
}

export function useRoute() {
  const hash = useSyncExternalStore(subscribe,() => location.hash)
  return { hash, route: parseRoute(hash) }
}
