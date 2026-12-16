import { useState } from 'react'
import { ListChecks } from 'lucide-react'
import { parts, splitMeanings, type Sense } from '../model'
import { Modal } from '../ui'
import { meaningGroups, chosenSenses } from './selection'

type Props = {
  term: string, senses: Sense[], add: (rows: Sense[]) => void,
}

export function CollectMeanings({ term, senses, add }: Props) {
  // Freeze the choices while an optional online lookup is still in flight.
  const [snapshot, setSnapshot] = useState<Sense[]>()
  if (!snapshot && !senses.some(row => splitMeanings(row.meaning).length > 1) && senses.length < 2) return null
  return <div className="dict-collect">
    <h3>한국어 뜻</h3>
    <div className="dict-collect-buttons">
      <button type="button" className="text-link" onClick={() => add(senses)}>전체 담기</button>
      <button type="button" className="btn primary" onClick={() => setSnapshot(senses)}>
        <ListChecks size={17} />뜻 골라 담기
      </button>
    </div>
    {snapshot && <SensePicker term={term} senses={snapshot} onClose={() => setSnapshot(undefined)}
      add={rows => { setSnapshot(undefined); add(rows) }} />}
  </div>
}

function SensePicker({ term, senses, add, onClose }: Props & { onClose: () => void }) {
  const groups = meaningGroups(senses)
  const [selected, setSelected] = useState(new Set<string>())
  const keys = groups.flatMap((group, i) => group.choices.map((_, j) => i + '-' + j))
  const all = selected.size === keys.length
  function toggle(key: string) {
    setSelected(current => {
      const next = new Set(current)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }
  return <Modal title="뜻 골라 담기" className="sense-picker" onClose={onClose}>
    <div className="pick-tools">
      <strong lang="en">{term}</strong>
      <button type="button" className="text-link" onClick={() => setSelected(new Set(all ? [] : keys))}>
        {all ? '전체 해제' : '전체 선택'}
      </button>
    </div>
    <div className="pick-list">
      {groups.map(({ sense, choices }, i) => <div className="pick-row" key={i} role="group"
        aria-label={i + 1 + '번 ' + sense.part}>
        <span className={'part part-' + parts.indexOf(sense.part)}>{sense.part}</span>
        <div className="pick-choices">
          {choices.map((meaning, j) => {
            const id = i + '-' + j
            return <label key={id} className="checkbox">
              <input type="checkbox" checked={selected.has(id)} onChange={() => toggle(id)}
                aria-label={sense.part + ' ' + meaning} />
              {meaning}
            </label>
          })}
        </div>
        {sense.example && <p lang="en">{sense.example}</p>}
        {sense.translation && <p>{sense.translation}</p>}
      </div>)}
    </div>
    <div className="pick-save">
      <button type="button" className="btn primary full" disabled={!selected.size}
        onClick={() => add(chosenSenses(groups, selected))}>
        {selected.size ? '선택한 뜻 담기 (' + selected.size + ')' : '원하는 뜻을 선택하세요'}
      </button>
    </div>
  </Modal>
}
