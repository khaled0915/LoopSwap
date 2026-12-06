import { useRef, useState } from 'react'
import { uuid } from './skillExchange'

type SavedDraft<T> = { version: 1; id: string; requestId: string; value: T; edited: boolean; attempted: boolean }
const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i

export function useDeviceDraft<T extends object>(scope: string, kind: string, defaultValue: T, prepare?: (saved: T) => T) {
  const key = `loopswap.draft.${scope}.${kind}`
  const fresh = (): SavedDraft<T> => ({ version: 1, id: uuid(), requestId: uuid(), value: defaultValue, edited: false, attempted: false })
  const [draft,setDraft] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as SavedDraft<T> | null
      if (saved?.version === 1 && uuidPattern.test(saved.id) && uuidPattern.test(saved.requestId) && saved.value) {
        const value = prepare ? prepare(saved.value) : saved.value
        if (value !== saved.value) {
          const next = { ...saved, value }
          localStorage.setItem(key, JSON.stringify(next))
          return next
        }
        return saved
      }
    } catch { /* Fall back to this tab when browser storage is unavailable. */ }
    return fresh()
  })
  const current = useRef(draft)
  const [persistent,setPersistent] = useState(true)

  function write(next: SavedDraft<T> | null) {
    current.current = next ?? fresh()
    setDraft(current.current)
    try {
      if (next) localStorage.setItem(key, JSON.stringify(next))
      else localStorage.removeItem(key)
      setPersistent(true)
    } catch { setPersistent(false) }
  }

  return { ...draft, persistent,
    update: (value: T) => write({ ...current.current, value, edited: true, requestId: uuid() }),
    markAttempted: () => write({ ...current.current, attempted: true }),
    clear: (expectedId = current.current.id) => {
      if (current.current.id === expectedId) write(null)
    },
  }
}
