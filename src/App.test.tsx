// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import App from './App'

describe('mobile shell', () => {
  beforeEach(() => {
    history.replaceState(null, '', '/')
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
})
