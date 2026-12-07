// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from '../App'
import { communityCommand, communityDraft } from '../lib/communityInput'

vi.hoisted(() => { vi.stubEnv('VITE_SUPABASE_URL', '') })

const tab = (name: string) => fireEvent.click(within(screen.getByRole('navigation')).getByRole('link',{ name }))
const actAs = (name: string) => fireEvent.change(screen.getByRole('combobox',{ name:'Demo identity' }),{ target:{ value:name } })
const postId = '11111111-1111-4111-8111-111111111111'
const replyId = '22222222-2222-4222-8222-222222222222'

describe('community input validation', () => {
  it('normalizes drafts and rejects malformed input', () => {
    expect(communityDraft({ type: 'question', title: '  SQL join confusion  ', description: 'I do not understand joins.', category: 'Database', courseCode: ' cse2101 ' }))
      .toEqual({ type: 'question', title: 'SQL join confusion', description: 'I do not understand joins.', category: 'Database', courseCode: 'cse2101' })
    expect(() => communityDraft({ type: 'poll', title: 'Valid title', description: 'Valid description', category: 'Database' })).toThrow('post type')
    expect(() => communityDraft({ type: 'question', title: 'Bad\0title', description: 'Valid description', category: 'Database' })).toThrow('control')
    expect(() => communityDraft({ type: 'question', title: 'Valid title', description: 'Valid description', category: 'Gossip' })).toThrow('category')
    expect(() => communityCommand({ type: 'createPost', postId: '00000000-0000-0000-0000-000000000000', post: {
      type: 'question', title: 'Valid title', description: 'Valid description', category: 'Database', courseCode: null,
    } })).toThrow('community ID')
    expect(() => communityCommand({ type: 'setHelpful', postId, replyId, helpful: 'true' })).toThrow('whether')
    expect(() => communityCommand({ type: 'pinPost', postId })).toThrow('Unknown')
  })
})

describe('guest Community Board', () => {
  beforeEach(() => {
    history.replaceState(null,'','/')
    localStorage.clear()
    sessionStorage.clear()
    sessionStorage.setItem('loopswap.mode','guest')
    vi.stubGlobal('scrollTo',() => {})
  })
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  it('posts, replies, accepts, reports activity, and protects Quick Help drafts', async () => {
    render(<App />)
    await screen.findByRole('heading',{ name:/Khaled/,level:1 })
    tab('Create')
    fireEvent.click(await screen.findByRole('button',{ name:'Ask Community' }))
    fireEvent.change(await screen.findByLabelText('Title'),{ target:{ value:'How do SQL joins work?' } })
    fireEvent.change(screen.getByLabelText('Details'),{ target:{ value:'I understand SELECT, but joins still confuse me.' } })
    fireEvent.change(screen.getByLabelText('Category'),{ target:{ value:'Database' } })
    fireEvent.change(screen.getByLabelText('Course (optional)'),{ target:{ value:'CSE2101' } })
    expect(screen.getByRole('region',{ name:'Community post preview' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{ name:'Post question' }))
    await screen.findByRole('button',{ name:'Get Direct Help' })
    const threadHash = location.hash
    expect(threadHash).toMatch(/^#explore\/community\//)
    expect(screen.getByText('unresolved')).toBeTruthy()

    fireEvent.click(screen.getByRole('button',{ name:'Get Direct Help' }))
    expect((await screen.findByLabelText<HTMLInputElement>('Request title')).value).toBe('How do SQL joins work?')
    expect(screen.getByLabelText<HTMLTextAreaElement>('What did you try?').value).toContain('joins still confuse me')
    expect(screen.getByLabelText<HTMLInputElement>('Topic or skill').value).toBe('Database')
    expect(screen.getByLabelText<HTMLInputElement>('Course (optional)').value).toBe('CSE2101')
    expect(screen.getByRole('button',{ name:'Post help request' })).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Request title'),{ target:{ value:'Do not lose this draft' } })
    location.hash = threadHash
    await waitFor(() => expect(location.hash).toBe(threadHash))
    fireEvent.click(await screen.findByRole('button',{ name:'Get Direct Help' }))
    await screen.findByText('Replace your Quick Help draft?')
    expect(location.hash).toBe(threadHash)
    fireEvent.click(screen.getByRole('link',{ name:'Open my draft' }))
    expect((await screen.findByLabelText<HTMLInputElement>('Request title')).value).toBe('Do not lose this draft')

    location.hash = threadHash
    await waitFor(() => expect(location.hash).toBe(threadHash))
    fireEvent.click(await screen.findByRole('button',{ name:'Get Direct Help' }))
    fireEvent.click(await screen.findByRole('button',{ name:'Replace draft' }))
    expect((await screen.findByLabelText<HTMLInputElement>('Request title')).value).toBe('How do SQL joins work?')
    expect(screen.getByRole('button',{ name:'Post help request' })).toBeTruthy()
    expect(screen.queryByRole('heading',{ name:'Suggested helpers' })).toBeNull()

    location.hash = threadHash
    await waitFor(() => expect(location.hash).toBe(threadHash))
    actAs('Rafi')
    fireEvent.change(await screen.findByLabelText('Write a reply'),{ target:{ value:'Start with INNER JOIN and compare the keys in each table.' } })
    fireEvent.click(screen.getByRole('button',{ name:'Post reply' }))
    await screen.findByText('Start with INNER JOIN and compare the keys in each table.')

    actAs('Khaled')
    fireEvent.click(await screen.findByRole('button',{ name:'Accept reply' }))
    await screen.findByText('Accepted')
    expect(screen.getByText('Replies (1)')).toBeTruthy()
    expect(screen.queryByLabelText('Write a reply')).toBeNull()

    tab('Activity')
    fireEvent.click(await screen.findByRole('link',{ name:'Community Board' }))
    expect(await screen.findByRole('heading',{ name:'My Posts (1)' })).toBeTruthy()
    expect(screen.getByText((_content,element) => element?.tagName === 'P' && !!element.textContent?.includes('1 replies') && element.textContent.includes('0 helpful'))).toBeTruthy()
    expect(screen.getByText('resolved')).toBeTruthy()
    actAs('Rafi')
    fireEvent.click(await screen.findByRole('link',{ name:'My Replies' }))
    expect(await screen.findByRole('heading',{ name:'My Replies (1)' })).toBeTruthy()
    expect(screen.getByText((_content,element) => element?.tagName === 'P' && !!element.textContent?.includes('1 replies') && element.textContent.includes('0 helpful'))).toBeTruthy()
    await waitFor(() => expect(localStorage.getItem('loopswap.community.guest.v1')).toContain('How do SQL joins work?'))
  })
})
