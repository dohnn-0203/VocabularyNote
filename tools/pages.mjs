import { execFileSync } from 'node:child_process'
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { publicSettings } from './local-login.mjs'
import { ocrFiles } from './ocr-assets.mjs'
import { lexicons } from './lexicon-assets.mjs'

// The Git checkout and normal build must never contain the owner's real settings.
execFileSync(process.execPath, ['tools/check-public.mjs'], { stdio: 'inherit' })
const owner = resolve('..', 'VocaNote-private')
const routing = publicSettings(readFileSync(join(owner, 'aws', 'VocaNote-connection.json'), 'utf8'))
const assets = readdirSync('dist/assets')
if (assets.length !== 3 || ![/^index-[\w-]+\.js$/, /^index-[\w-]+\.css$/, /^PretendardVariable-[\w-]+\.woff2$/]
  .every(pattern => assets.some(name => pattern.test(name)))) throw Error('Unexpected build assets')

const files = ['index.html', 'dictionary.tsv', 'dictionary-notices.txt', 'THIRD-PARTY-NOTICES.txt',
  ...lexicons.map(name => 'lexicon/' + name + '.tsv'),
  'logo.svg', 'duck.webp', ...assets.map(name => 'assets/' + name), ...ocrFiles.map(name => 'ocr/' + name)]
for (const file of files) {
  const item = lstatSync(join('dist', file))
  if (!item.isFile() || item.size > 25 * 1024 * 1024) throw Error('Unexpected release file')
}

const base = join(owner, 'pages')
mkdirSync(base, { recursive: true })
const release = mkdtempSync(join(base, 'vocanote-pages-'))
mkdirSync(join(release, 'assets'))
mkdirSync(join(release, 'ocr'))
mkdirSync(join(release, 'lexicon'))
for (const file of files) copyFileSync(join('dist', file), join(release, file))
writeFileSync(join(release, 'signin.json'), JSON.stringify(routing))
const gateway = readFileSync('server/pages.mjs','utf8').replace(
  "import { sessionRequest } from './session.mjs'", () => readFileSync('server/session.mjs','utf8'))
const memberUrl = 'https://' + routing.apiId + '.execute-api.' + routing.region + '.amazonaws.com/members/'
writeFileSync(join(release, '_worker.js'), gateway + '\nexport default memberGateway(' + JSON.stringify(memberUrl) + ')\n')
writeFileSync(join(release, '_routes.json'), JSON.stringify({version:1,include:['/api/members/*'],exclude:[]}))
writeFileSync(join(release, '_headers'), [
  '/*',
  '  X-Content-Type-Options: nosniff',
  '  Cross-Origin-Opener-Policy: same-origin',
  '  Referrer-Policy: strict-origin-when-cross-origin',
  '  Content-Security-Policy: frame-ancestors \'none\'; object-src \'none\'; base-uri \'self\'',
  '/signin.json',
  '  Cache-Control: no-store',
  '  Cross-Origin-Resource-Policy: same-origin',
  '  X-Robots-Tag: noindex',
  '',
].join('\n'))
console.log(release)
