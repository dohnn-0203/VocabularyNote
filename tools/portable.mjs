import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

// Package the same Vite build into a double-clickable copy with no server dependencies.
const read = path => readFileSync(path, 'utf8')
const data = (file, mime) => 'data:' + mime + ';base64,' + readFileSync(file).toString('base64')
const notices = [
  ['React', 'node_modules/react/LICENSE'],
  ['React DOM', 'node_modules/react-dom/LICENSE'],
  ['Lucide', 'node_modules/lucide-react/LICENSE'],
  ['Pretendard', 'design/Pretendard-LICENSE.txt'],
  ['VocaNote Dictionary', 'public/dictionary-notices.txt'],
].map(([name, file]) => name + '\n' + read(file)).join('\n\n')
writeFileSync('dist/THIRD-PARTY-NOTICES.txt', notices)

const html = read('dist/index.html')
const scriptTag = html.match(/<script [^>]*src="([^"]+)"[^>]*><\/script>/)
const styleTag = html.match(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/)
if (!scriptTag || !styleTag) throw Error('Missing Vite entry point')
const cssFile = join('dist', styleTag[1])
const css = read(cssFile).replace(/url\(["']?([^"')]+\.woff2)["']?\)/g,
  (_, path) => 'url(' + data(join(dirname(cssFile), path), 'font/woff2') + ')')
const selfContained = read(join('dist', scriptTag[1]))
  .replaceAll('./logo.svg', data('dist/logo.svg', 'image/svg+xml'))
  .replaceAll('./duck.webp', data('dist/duck.webp', 'image/webp'))
  .replace(/<\/script/gi, '<\\/script')
const result = html
  .replace('./logo.svg', data('dist/logo.svg', 'image/svg+xml'))
  .replace(styleTag[0], () => '<style>' + css + '</style>')
  .replace(scriptTag[0], () => '<script type="application/json" id="offline-dictionary">' +
    JSON.stringify(read('public/dictionary.tsv')).replaceAll('<', '\\u003c') + '</script>' +
    '<script type="module">' + selfContained + '</script>')
  .replace('</body>', () => '<!--\n' + notices.replaceAll('-->', '-- >') + '\n-->\n</body>')
writeFileSync('VocaNote.html', result)
console.log('Created VocaNote.html')
