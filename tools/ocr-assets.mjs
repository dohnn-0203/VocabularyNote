import { readFileSync } from 'node:fs'

const sources = new Map([['worker.min.js', 'node_modules/tesseract.js/dist/worker.min.js']])
for (const variant of ['', 'simd-', 'relaxedsimd-']) {
  // Tesseract requests the .wasm.js name. Serve its smaller streaming loader
  // at that URL and keep the WebAssembly bytes in a separate binary file.
  const name = 'tesseract-core-' + variant + 'lstm'
  sources.set(name + '.wasm.js', 'node_modules/tesseract.js-core/' + name + '.js')
  sources.set(name + '.wasm', 'node_modules/tesseract.js-core/' + name + '.wasm')
}
for (const language of ['eng', 'kor']) {
  const file = language + '.traineddata.gz'
  sources.set(file, 'node_modules/@tesseract.js-data/' + language + '/4.0.0_best_int/' + file)
}
export const ocrFiles = [...sources.keys()]

export function ocrAssets() {
  return {
    name: 'vocanote-ocr',
    configureServer(server) {
      server.middlewares.use('/ocr', (req, res, next) => {
        const file = req.url.slice(1).split('?')[0]
        if (!sources.has(file)) return next()
        const mime = file.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream'
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : mime)
        res.end(readFileSync(sources.get(file)))
      })
    },
    generateBundle() {
      for (const [name, path] of sources) {
        this.emitFile({ type: 'asset', fileName: 'ocr/' + name, source: readFileSync(path) })
      }
    },
  }
}
