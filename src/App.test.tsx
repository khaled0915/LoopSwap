// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import App from './App'

vi.hoisted(() => { vi.stubEnv('VITE_SUPABASE_URL', '') })

describe('mobile shell', () => {
  beforeEach(() => {
    history.replaceState(null, '', '/')
    localStorage.clear()
    sessionStorage.clear()
    sessionStorage.setItem('loopswap.mode','guest')
    vi.stubGlobal('scrollTo', () => {})
  })
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  it('switches screens through each navigation link', async () => {
    render(<App />)
    for (const [tab, heading] of [['Post', 'Post a swap'], ['Explore', 'Explore'], ['Engine & Demo', 'Engine & Demo'], ['Rings', 'Swap rings']]) {
      const link = screen.getByRole('link', { name: tab })
      fireEvent.click(link)
      await waitFor(() => expect(link.getAttribute('aria-current')).toBe('page'))
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(heading)
    }
  })

  it('prefills a ring-closing post, restores it, locks the ring and records completion', async () => {
    let app = render(<App />)
    async function openTab(name: string, heading: string) {
      fireEvent.click(screen.getByRole('link', { name }))
      await screen.findByRole('heading', { name: heading, level: 1 })
    }
    await openTab('Explore', 'Explore')
    fireEvent.click(screen.getByRole('button', { name: 'Project Partner' }))
    expect(screen.getAllByRole('article')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Closes a Ring 🔥' }))
    const cards = screen.getAllByRole('article')
    const rafi = cards.find(card => card.textContent?.includes('Rafi'))
    fireEvent.click(rafi!.querySelector('button')!)
    await screen.findByText('This post will immediately close a 3-way Swap Ring!')
    fireEvent.click(screen.getByRole('button', { name: 'Post swap request' }))
    await screen.findByRole('heading', { name: '3-way Swap Ring' })
    app.unmount()
    app = render(<App />)
    await screen.findByRole('heading', { name: '3-way Swap Ring' })
    fireEvent.click(screen.getByRole('button', { name: 'Accept My Role in Ring' }))
    await screen.findByText('1/3 accepted')
    await openTab('Engine & Demo', 'Engine & Demo')
    fireEvent.click(screen.getByRole('button', { name: 'Simulate 3-Way Lock' }))
    await screen.findByText('All three members accepted. Ring locked.')
    await openTab('Rings', 'Swap rings')
    for (const name of ['Khaled', 'Rafi', 'Nusrat']) {
      fireEvent.change(screen.getByRole('combobox', { name: 'Demo identity' }), { target: { value: name } })
      fireEvent.click(screen.getByRole('button', { name: 'Mark Help Done' }))
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark Help Done' })).toBeNull())
    }
    await screen.findByText('completed', { exact: true })
    await openTab('Engine & Demo', 'Engine & Demo')
    fireEvent.click(screen.getByRole('button', { name: /Reset Demo Requests/ }))
    await screen.findByText('Demo requests restored. Four requests are open.')
    await openTab('Rings', 'Swap rings')
    expect(screen.queryByRole('heading', { name: '3-way Swap Ring' })).toBeNull()
    app.unmount()
  })

  it('loads judge scenarios and keeps guest Quick Help separate from swap resets', async () => {
    history.replaceState(null,'','/#engine')
    let app = render(<App />)
    fireEvent.click(await screen.findByRole('button',{ name:'Load Direct Swap' }))
    await screen.findByRole('heading',{ name:'2-way Swap Ring' })
    fireEvent.click(screen.getByRole('link',{ name:'Engine & Demo' }))
    fireEvent.click(await screen.findByRole('button',{ name:'Load 3-Way Swap Ring' }))
    await screen.findByRole('heading',{ name:'3-way Swap Ring' })
    expect(screen.queryByRole('heading',{ name:'2-way Swap Ring' })).toBeNull()

    fireEvent.click(screen.getByRole('link',{ name:'Engine & Demo' }))
    fireEvent.click(await screen.findByRole('link',{ name:'Try Quick Help Demo' }))
    await screen.findByText('Why doesn’t my JavaScript click event fire?')
    const actAs = (name: string) => fireEvent.change(screen.getByRole('combobox',{ name:'Demo identity' }),{ target:{ value:name } })
    actAs('Rafi')
    fireEvent.click(screen.getByRole('button',{ name:'Find requests' }))
    fireEvent.click(screen.getByRole('button',{ name:'Claim request' }))
    await screen.findByText('Awaiting requester approval')
    expect(screen.queryByText(/I checked the selector/)).toBeNull()
    actAs('Khaled')
    fireEvent.click(screen.getByRole('button',{ name:'Accept helper' }))
    await screen.findByRole('heading',{ name:'Help session' })
    app.unmount()
    app = render(<App />)
    await screen.findByRole('heading',{ name:'Help session' })
    fireEvent.click(screen.getByRole('link',{ name:'Engine & Demo' }))
    fireEvent.click(await screen.findByRole('button',{ name:/Reset Demo Requests/ }))
    await screen.findByText('Demo requests restored. Four requests are open.')
    fireEvent.click(screen.getByRole('link',{ name:'Try Quick Help Demo' }))
    await screen.findByRole('heading',{ name:'Help session' })
    fireEvent.click(screen.getByRole('button',{ name:'Reset Quick Help Demo' }))
    await screen.findByText('Demo restored. Khaled’s JavaScript request is open.')
    expect(screen.queryByRole('heading',{ name:'Help session' })).toBeNull()
  })
})
