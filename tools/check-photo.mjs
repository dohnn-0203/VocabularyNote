// Run on an explicitly supplied local PNG after building. Print counts only.
import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { createWorker } from 'tesseract.js'
import { parseData } from '../src/dictionary/lookup.ts'
import { draftFor, review, toWords } from '../src/photo/entries.ts'
import { recognizePage } from '../src/photo/recognize.ts'

function encode({ data, width, height }) {
  const png = new PNG({ width, height })
  for (let i = 0; i < data.length; i++) {
    png.data.fill(data[i], i*4, i*4+3)
    png.data[i*4+3] = 255
  }
  return PNG.sync.write(png)
}

if (!process.argv[2]) throw Error('Supply the path to a local PNG')
const source = readFileSync(process.argv[2])
const photo = PNG.sync.read(source)
const data = parseData(readFileSync('dist/dictionary.tsv', 'utf8'))
const worker = await createWorker('eng', 1, { langPath: 'dist/ocr', cacheMethod: 'none' })
try {
  const readings = await recognizePage(photo, worker, encode, source, () => {})
  const drafts = readings.map(row => draftFor(row, data))
  const rows = review(drafts, [], 'check')
  console.log({
    words: readings.length,
    photographedMeanings: readings.filter(x => x.meaning).length,
    photographedExamples: readings.filter(x => x.example).length,
    dictionaryPronunciations: drafts.filter(x => x.phonetic).length,
    ready: toWords(rows, 'check').length,
  })
  if (!rows.some(row => row.ready)) process.exitCode = 1
} finally {
  await worker.terminate()
}
