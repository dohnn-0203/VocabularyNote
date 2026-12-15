import { createWorker, type Worker as Reader } from 'tesseract.js'
import { loadData } from '../dictionary/lookup.ts'
import type { Region } from './layout.ts'
import { recognizePage } from './recognize.ts'

function canvas(width: number, height: number) {
  const node = document.createElement('canvas')
  node.width = width
  node.height = height
  const ctx = node.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw Error('Canvas unavailable')
  return ctx
}

function paint({ width, height, data }: Region) {
  const ctx = canvas(width, height), image = ctx.createImageData(width, height)
  for (let i = 0; i < data.length; i++) {
    image.data[4*i] = image.data[4*i+1] = image.data[4*i+2] = data[i]
    image.data[4*i+3] = 255
  }
  ctx.putImageData(image, 0, 0)
  return ctx.canvas
}

export async function scanPhoto(url: string, signal: AbortSignal, status: (message: string) => void) {
  const photo = new Image()
  photo.src = url
  await photo.decode()
  signal.throwIfAborted()
  const { naturalWidth: w, naturalHeight: h } = photo
  const scale = Math.min(1, Math.sqrt(12_000_000 / (w*h)), 4608 / Math.max(w, h))
  const width = Math.round(w * scale), height = Math.round(h * scale)
  const ctx = canvas(width, height)
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(photo, 0, 0, width, height)
  status('이 기기에서 문자 인식을 준비하고 있어요.')
  const base = new URL('./ocr', location.href).href
  const inline = document.getElementById('offline-ocr')?.textContent
  const workerPath = inline ? URL.createObjectURL(new Blob([JSON.parse(inline)], { type: 'text/javascript' }))
    : base + '/worker.min.js'
  let reader: Reader | undefined
  let stopped = false
  let fail: (error: unknown) => void
  const interrupted = new Promise<never>((_, reject) => { fail = reject })
  const cancel = () => fail(Error('Interrupted'))
  signal.addEventListener('abort', cancel)
  const timer = setTimeout(cancel, 120_000)
  try {
    const dictionary = loadData().catch(() => undefined)
    const loading = createWorker('eng', 1, {
      workerPath, corePath: base, langPath: base, cacheMethod: 'none',
      workerBlobURL: false, errorHandler: error => fail(error),
    }).then(worker => {
      if (stopped) void worker.terminate()
      return worker
    })
    reader = await Promise.race([loading, interrupted])
    const task = recognizePage(ctx.getImageData(0, 0, width, height), reader, paint, ctx.canvas, status)
    const [readings, data] = await Promise.race([Promise.all([task, dictionary]), interrupted])
    return { readings, data }
  } finally {
    stopped = true
    clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
    void reader?.terminate()
    if (inline) URL.revokeObjectURL(workerPath)
    ctx.canvas.width = 0
  }
}
