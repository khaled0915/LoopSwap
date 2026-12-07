import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Search, X } from 'lucide-react'
import { aiubPrograms, faculties, facultyName, searchPrograms, type AiubProgram } from '../lib/aiubPrograms'

export function ProgramSelect({ value, onChange, disabled, required }: {
  value: string
  onChange: (program: AiubProgram | null) => void
  disabled?: boolean
  required?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const selected = aiubPrograms.find(entry => entry.name === value)
  const results = searchPrograms(query)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActive(0)
    const frame = requestAnimationFrame(() => searchRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [open])

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  function choose(program: AiubProgram | null) {
    onChange(program)
    setOpen(false)
  }

  function onKey(key: string) {
    if (key === 'Escape') setOpen(false)
    if (key === 'ArrowDown') setActive(index => Math.min(index + 1, results.length - 1))
    if (key === 'ArrowUp') setActive(index => Math.max(index - 1, 0))
    if (key === 'Enter' && results[active]) choose(results[active])
  }

  let optionIndex = -1
  return <div className="program-select">
    <span className="program-select-label">Faculty / Academic Program{required ? ' (required)' : ' (optional)'}</span>
    <div className="program-select-row">
      <button type="button" className="program-select-trigger" disabled={disabled} aria-haspopup="dialog"
        aria-expanded={open} onClick={() => setOpen(true)}>
        {selected ? <span><strong>{selected.name}</strong>
          <span className="meta"> {facultyName(selected.faculty)} · {selected.level === 'graduate' ? 'Graduate' : 'Undergraduate'}</span>
        </span> : <span className="meta">Search your faculty or program</span>}
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {selected && <button type="button" className="program-select-clear" aria-label="Clear selected program"
        disabled={disabled} onClick={() => choose(null)}><X size={16} /></button>}
    </div>
    {open && <div className="program-sheet-overlay" role="presentation" onClick={() => setOpen(false)}>
      <div className="program-sheet" role="dialog" aria-modal="true" aria-label="Choose your academic program"
        onClick={event => event.stopPropagation()} onKeyDown={event => onKey(event.key)}>
        <div className="program-search">
          <Search size={16} aria-hidden="true" />
          <input ref={searchRef} value={query} aria-label="Search faculties and programs" aria-controls="program-results"
            placeholder="Search faculty, program or abbreviation" maxLength={60}
            onChange={event => { setQuery(event.target.value); setActive(0) }} />
          <button type="button" aria-label="Close program search" onClick={() => setOpen(false)}><X size={16} /></button>
        </div>
        <ul ref={listRef} id="program-results" role="listbox" aria-label="AIUB academic programs">
          {faculties.map(faculty => {
            const entries = results.filter(entry => entry.faculty === faculty.key)
            if (!entries.length) return null
            return <li key={faculty.key} role="presentation">
              <p className="program-group" role="presentation">{faculty.name}</p>
              <ul role="group" aria-label={faculty.name}>
                {entries.map(entry => {
                  optionIndex++
                  const index = optionIndex
                  return <li key={entry.name} role="option" aria-selected={selected?.name === entry.name}
                    data-active={index === active} className="program-option"
                    onMouseEnter={() => setActive(index)} onClick={() => choose(entry)}>
                    <strong>{entry.name}</strong>
                    <span className="meta"> {entry.abbr[0]} · {entry.level === 'graduate' ? 'Graduate' : 'Undergraduate'}</span>
                  </li>
                })}
              </ul>
            </li>
          })}
          {!results.length && <li className="program-empty" role="presentation">
            <p><strong>No matching program</strong></p>
            <p className="meta">Check the spelling or search a faculty name or abbreviation like BBA or CSE.</p>
          </li>}
        </ul>
      </div>
    </div>}
  </div>
}
