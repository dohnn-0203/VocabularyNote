import { useState } from 'react'
import { Check, ChevronDown, Languages, Plus } from 'lucide-react'
import { Example } from '../WordList'
import { includesSense } from '../senses'
import { parts, sensesOf, type Word } from '../model'
import { Speaker } from '../ui'
import type { WordPreset } from '../Editors'
import type { Sense } from './curated'
import type { Pair } from './lookup'

type Actions = {
  pairs?: Map<string, Pair>, korean?: Sense[],
  term: string, phonetic: string, saved: Word[], onAdd: (preset: WordPreset) => void,
}
type Translation = { translate: (text: string) => Promise<string>, destroy: () => void }
const translator = (window as Window & {
  Translator?: { create: (languages: {sourceLanguage: string, targetLanguage: string}) => Promise<Translation> },
}).Translator

function Definition({ sense, number, english, term, phonetic, saved, onAdd, pairs, korean }: Actions & {
  sense: Sense, number: number, english: boolean,
}) {
  const [converted, setConverted] = useState<Sense>()
  const [status, setStatus] = useState<'busy' | 'error'>()
  const draft = converted ?? sense
  const pair = pairs?.get(sense.example)
  const options = korean?.filter(row => row.part === sense.part)
  const exists = saved.some(w => includesSense(sensesOf(w), draft))
  async function translate() {
    if (!translator) return
    setStatus('busy')
    let engine: Translation | undefined
    try {
      engine = await translator.create({ sourceLanguage: 'en', targetLanguage: 'ko' })
      const meaning = english ? await engine.translate(sense.meaning) : sense.meaning
      const translation = sense.example ? await engine.translate(sense.example) : ''
      if (!meaning.trim() || meaning.length > 250 || translation.length > 400) throw Error()
      setConverted({ ...sense, meaning, translation })
      setStatus(undefined)
    } catch {
      setStatus('error')
    } finally {
      engine?.destroy()
    }
  }
  return <li className="dict-sense">
    <div className="dict-meaning">
      <span className="dict-number">{number}</span>
      <div><span className={'part part-' + parts.indexOf(sense.part)}>{sense.part}</span>
        <strong lang={english ? 'en' : 'ko'}>{sense.meaning}</strong>
        {converted && english && <p>{converted.meaning}</p>}
      </div>
      <button className={'btn dict-add' + (exists ? ' saved' : '')} aria-label={draft.meaning + (exists ? ' 다시 담기' : ' 단어장에 담기')}
        onClick={() => onAdd({ term, phonetic, ...draft })}>
        {exists ? <><Check size={16} />담음</> : <><Plus size={16} />담기</>}
      </button>
    </div>
    {sense.example && <div className="dict-example">
      <div><Example word={{term, example: sense.example}} /><Speaker text={sense.example} label={number + '번 예문 듣기'} /></div>
      {draft.translation && <p>{draft.translation}</p>}
      {pair && pair.translation === draft.translation && <div className="pair-bottom"><Credit pair={pair} /></div>}
      {english && !!options?.length && <div className="pair-bottom">
        <button onClick={() => onAdd({ term, phonetic, part: sense.part, meaning: options.length === 1 ? options[0].meaning : '',
          example: sense.example, translation: draft.translation, options })}>한국어 뜻과 함께 담기</button>
      </div>}
    </div>}
    {translator && (english || (sense.example && !sense.translation)) && <div className="dict-translate">
      {converted ? <><span>기기 번역</span><button onClick={() => setConverted(undefined)}>원문만 보기</button></>
        : status === 'error' ? <span>이 기기에서 한국어 번역을 사용할 수 없어요.</span>
        : <button disabled={status === 'busy'} onClick={translate}>
          <Languages size={15} />{status === 'busy' ? '번역 준비 중…' : '기기에서 번역'}
        </button>}
    </div>}
  </li>
}

export function Definitions({ senses, english = false, ...actions }: Actions & { senses: Sense[], english?: boolean }) {
  const [count, setCount] = useState(3)
  const [selected, setSelected] = useState('전체')
  const tags = [...new Set(senses.map(s => s.part))]
  const active = tags.includes(selected) ? selected : '전체'
  const visible = active === '전체' ? senses : senses.filter(s => s.part === active)
  return <>
    {tags.length > 1 && senses.length > 3 && <div className="dict-parts" role="group"
      aria-label={english ? '영영 풀이 품사 선택' : '한국어 뜻 품사 선택'}>
      {['전체', ...tags].map(tag => <button key={tag} type="button" aria-pressed={active === tag}
        onClick={() => { setSelected(tag); setCount(3) }}>{tag}</button>)}
    </div>}
    <ol className="dict-definitions">
      {visible.slice(0, count).map((sense, i) => <Definition key={sense.part + sense.meaning + i}
        {...actions} number={i + 1} sense={sense} english={english} />)}
    </ol>
    {count < visible.length && <button className="dict-more" onClick={() => setCount(count + 8)}>
      뜻 더 보기 ({visible.length - count}) <ChevronDown size={16} /></button>}
    {translator && visible.slice(0, count).some(s => english || (s.example && !s.translation)) &&
      <p className="dict-fineprint">기기 번역은 처음 사용할 때 브라우저가 언어팩을 내려받을 수 있어요.</p>}
  </>
}

function Credit({ pair }: { pair: Pair }) {
  return <small>
    <span>Tatoeba</span>
    <a href={'https://tatoeba.org/en/sentences/show/' + pair.enId} target="_blank" rel="noreferrer">{pair.enAuthor}</a>
    <a href={'https://tatoeba.org/en/sentences/show/' + pair.koId} target="_blank" rel="noreferrer">{pair.koAuthor}</a>
    <a href="https://creativecommons.org/licenses/by/2.0/fr/" target="_blank" rel="noreferrer">CC BY 2.0 FR</a>
  </small>
}

export function Examples({ pairs, term, onPick }: { pairs: Pair[], term: string, onPick: (pair: Pair) => void }) {
  return <section className="panel dict-block">
    <h3>관련 예문</h3>
    {pairs.map(pair => <div className="dict-pair" key={pair.enId}>
      <div className="dict-example">
        <div><Example word={{term, example: pair.example}} /><Speaker text={pair.example} label="관련 예문 듣기" /></div>
        <p>{pair.translation}</p>
      </div>
      <div className="pair-bottom">
        <Credit pair={pair} />
        <button onClick={() => onPick(pair)}>이 예문으로 담기</button>
      </div>
    </div>)}
  </section>
}
