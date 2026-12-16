import { splitMeanings, type Sense } from '../model.ts'

// Each group keeps its own part and example, even when two glosses are identical.
export function meaningGroups(senses: Sense[]) {
  return senses.map(sense => ({ sense, choices: [...new Set(splitMeanings(sense.meaning))] }))
}

export function chosenSenses(groups: ReturnType<typeof meaningGroups>, selected: Set<string>) {
  return groups.flatMap(({ sense, choices }, i) => {
    const hits = choices.filter((_, j) => selected.has(i + '-' + j))
    if (!hits.length) return []
    return [{ ...sense, meaning: hits.length === choices.length ? sense.meaning : hits.join(', ') }]
  })
}
