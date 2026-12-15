// The owner's device supplies routing information. The build has no deployment configuration.
const key = 'vocanote.connection.v1'
export const callback = 'https://dohnn-0203.github.io/VocabularyNote/'
export const hosted = location.origin === new URL(callback).origin
export const canConnect = hosted && location.pathname === new URL(callback).pathname

function parseConnection(raw: string) {
  if (raw.length > 1024) throw new Error()
  const input = JSON.parse(raw)
  const { region, apiId, emailClient, googleClient } = input
  if (Object.keys(input).length !== 4 ||
      ![region, apiId, emailClient, googleClient].every(value => typeof value === 'string') ||
      !/^[a-z]{2}-[a-z]{3,14}-[1-9]$/.test(region) ||
      !/^[a-z0-9]{10}$/.test(apiId) || !/^[a-z0-9]{10,64}$/.test(emailClient) ||
      !/^[0-9]+-[\w-]{4,128}\.apps\.googleusercontent\.com$/.test(googleClient)) throw new Error()
  return { region, apiId, emailClient, googleClient }
}
function readConnection() {
  try {
    if (canConnect) return parseConnection(localStorage.getItem(key) ?? '')
  } catch { /* Storage is unavailable or the file was invalid. Visitors still get the demo. */ }
}
let current = readConnection()
export function configureDevice(raw: string) {
  if (!canConnect) throw new Error()
  const config = parseConnection(raw)
  localStorage.setItem(key, JSON.stringify(config))
  current = config
}
export function forgetDevice() {
  localStorage.removeItem(key)
  current = undefined
}
export function configured() { return Boolean(current) }
export function connection() {
  if (!current) throw new Error()
  const { apiId, emailClient, googleClient, region } = current
  return {
    authServer: 'https://vocanote-' + apiId + '.auth.' + region + '.amazoncognito.com',
    endpoint: 'https://' + apiId + '.execute-api.' + region + '.amazonaws.com/library/',
    googleClient, emailClient,
  }
}
