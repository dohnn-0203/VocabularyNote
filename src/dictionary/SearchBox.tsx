import { useMemo, useRef, useState } from 'react'
import { ArrowUpLeft, Search, X } from 'lucide-react'
import { clean, findMatches, previewMeaning, type Data } from './lookup'

type Props = { initial: string, data?: Data, submit: (query: string) => void }
export function SearchBox({ initial, data, submit }: Props) {
  const [input, setInput] = useState(initial)
  const [focused, setFocused] = useState(false)
  const [active, setActive] = useState(-1)
  const field = useRef<HTMLInputElement>(null)
  const query = clean(input)
  const matches = useMemo(() => data && focused ? findMatches(data, query, 6) : [], [data, focused, query])
  function choose(value: string) {
    setInput(value); setFocused(false); setActive(-1)
    field.current?.blur()
    submit(value)
  }
  return <section className="dict-search">
    <div className="dict-title"><h1>영어사전</h1><img src="./duck.webp" alt="" /></div>
    <form role="search" onSubmit={e => { e.preventDefault(); if (query) choose(matches[active] ?? query) }}>
      <div className="dict-input">
        <input ref={field} id="dictionary-input" aria-label="영어사전 검색" autoComplete="off" autoCapitalize="none"
          inputMode="search" spellCheck={false} maxLength={100} value={input} placeholder="영어 단어나 한국어 뜻을 입력하세요"
          role="combobox" aria-expanded={!!matches.length} aria-controls="dict-suggestions" aria-autocomplete="list"
          aria-activedescendant={matches[active] ? 'match-' + active : undefined}
          onFocus={() => { setFocused(true); setActive(-1) }} onBlur={() => setFocused(false)}
          onChange={e => { setInput(e.target.value); setFocused(true); setActive(-1) }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape') { setFocused(false); setActive(-1); field.current?.blur() }
            if (matches.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
              e.preventDefault()
              setActive(i => e.key === 'ArrowDown' ? (i+1) % matches.length : i <= 0 ? matches.length-1 : i-1)
            }
          }} />
        {input && <button className="icon" type="button" aria-label="검색어 지우기"
          onClick={() => { setInput(''); setActive(-1); field.current?.focus() }}><X size={18} /></button>}
        <button className="btn primary" disabled={!query} aria-label="사전 검색"><Search size={21} /><span>검색</span></button>
      </div>
      {!!matches.length && <ul id="dict-suggestions" role="listbox" aria-label="추천 검색어" className="dict-suggestions">
        {matches.map((word, i) => <li key={word} role="option" id={'match-' + i} aria-selected={active === i}
          onMouseDown={e => e.preventDefault()} onClick={() => choose(word)}>
          <b>{word}</b><span>{previewMeaning(data!, word, query)}</span><ArrowUpLeft size={16} />
        </li>)}
      </ul>}
    </form>
  </section>
}
