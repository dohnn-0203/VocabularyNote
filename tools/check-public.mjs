// Check the distributable and the index. Never print matching material.
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const denied = /(?:^|\/)(?:\.aws|infra|aws|private|backup|credentials[^/]*|client_secret[^/]*|\.env[^/]*|config\.json|[^/]*connection[^/]*\.json|[^/]*\.(?:pem|key|p12|pfx|tfstate|bundle))(?:\/|$)/i
const patterns = [
  /(?:AKIA|ASIA)[A-Z0-9]{16}/,
  /(?:GOCSPX-|ya29\.|AIza|gh[pousr]_|github_pat_)[a-zA-Z0-9_.-]{18,}/,
  /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/,
  /eyJ[\w-]{8,}\.eyJ[\w-]{10,}\.[\w-]{10,}/,
  /(?:api[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|secret[_-]?key|client[_-]?secret|password|aws_secret_access_key)["']?\s*[:=]\s*["'][a-zA-Z0-9./_+=-]{12,}/i,
  /(?:\d{6,}-[\w-]{12,}\.apps\.googleusercontent\.com|\b[a-z0-9]{10}\.execute-api\.|vocanote-[a-z0-9]{10}\.auth\.|arn:aws:[a-z0-9-]+:)/,
  /\b[a-z0-9._+-]{3,}@gmail\.com\b/i,
]
function check(name, bytes) {
  const text = bytes.toString('utf8')
  const index = patterns.findIndex(rule => rule.test(text))
  if (denied.test(name) || /(?:^|\/)(?:signin\.json|owner\.txt|[^/]+\.(?:sqlite\d*|db)(?:-.*)?)$/i.test(name) || index !== -1) {
    if (process.argv.includes('--local-audit')) console.error(name, index)
    throw new Error('Possible private configuration or credential detected. Publication blocked.')
  }
}
function checkFolder(folder) {
  for (const item of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder,item.name)
    if (item.isDirectory()) checkFolder(path)
    else if (item.isFile()) check(path.replaceAll('\\','/'), readFileSync(path))
    else throw new Error('Unexpected deployment file.')
  }
}
const git = (...args) => execFileSync('git', args, {maxBuffer: 16 * 1024 * 1024})
for (const line of git('ls-files', '-s', '-z').toString().split('\0').filter(Boolean)) {
  const [entry, name] = line.split('\t')
  const [, id] = entry.split(' ')
  check(name, git('cat-file','blob',id))
}
if (!process.argv.includes('--staged')) checkFolder('dist')
console.log('No matching private settings or credentials found.')
