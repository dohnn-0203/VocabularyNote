import { PSM, type Worker, type ImageLike } from 'tesseract.js'
import { clean, isEnglish } from '../dictionary/lookup.ts'
import { definition, listReadings, type Reading } from './entries.ts'
import { textbookRows, withoutStroke, type ImagePixels, type Region } from './layout.ts'

const abbreviations: Record<string, string> = { n: '명사', v: '동사', a: '형용사', r: '부사' }

export async function recognizePage(
  image: ImagePixels, worker: Worker, encode: (region: Region) => ImageLike,
  original: ImageLike, status: (message: string) => void,
): Promise<Reading[]> {
  status('단어와 예문 위치를 찾고 있어요.')
  const rows = textbookRows(image)
  const found: { reading: Reading, row: typeof rows[number] }[] = []
  async function read(region: Region) {
    const { data } = await worker.recognize(encode(region))
    return { confidence: data.confidence, text: data.text.replace(/\s+/g, ' ').trim() }
  }
  if (rows.length) {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE })
    for (const [i, row] of rows.entries()) {
      status('영단어와 예문을 읽고 있어요. ' + (i+1) + ' / ' + rows.length)
      const head = await read(row.head)
      const term = clean(head.text).replace(/^[^a-z]+|[^a-z]+$/g, '')
      if (!isEnglish(term)) continue
      const lines: string[] = []
      for (const region of row.lines) {
        let line = await read(region)
        if (line.confidence < 85 || /[a-z][A-Z]/.test(line.text)) {
          const cleaned = withoutStroke(region)
          if (cleaned) {
            const retry = await read(cleaned)
            if (retry.confidence > line.confidence) line = retry
          }
        }
        if (line.confidence < 55 || !/[a-z]{2}/i.test(line.text)) break
        lines.push(line.text)
        if (/[.?!]["”']?$/.test(line.text)) break
      }
      found.push({ reading: { term, example: lines.join(' ') }, row })
    }
  }
  if (!found.length) {
    status('목록에서 영어 단어와 뜻을 읽고 있어요.')
    await worker.reinitialize('eng+kor')
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
    const { data } = await worker.recognize(original)
    return listReadings(data.text)
  }

  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_CHAR, tessedit_char_whitelist: 'anvr' })
  for (const { reading, row } of found) {
    const badge = await read(row.badge)
    if (badge.confidence >= 15) reading.part = abbreviations[badge.text]
  }
  await worker.reinitialize('kor')
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE, tessedit_char_whitelist: '' })
  for (const [i, { reading, row }] of found.entries()) {
    status('한국어 뜻을 읽고 있어요. ' + (i+1) + ' / ' + found.length)
    const meanings: string[] = []
    for (const region of row.meanings) {
      let best = await read(region.normal)
      if (/^[)》>]/.test(best.text)) {
        // A pencilled circle around a badge can touch the first Korean syllable.
        const { width, height, data } = region.normal
        const cleaned = data.map((value, i) => i % width < height*.5 ? region.colour.data[i] : value)
        const retry = await read({ width, height, data: cleaned })
        if (retry.confidence > best.confidence && definition(retry.text)) best = retry
      }
      if (best.confidence < 86 && region.colour.data.includes(0)) {
        const retry = await read(region.colour)
        if (retry.confidence > best.confidence && definition(retry.text)) best = retry
      }
      if (best.confidence >= 45 && definition(best.text)) meanings.push(definition(best.text))
    }
    reading.meaning = meanings.join(', ')
  }
  return found.map(item => item.reading)
}
