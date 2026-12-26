import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { RouterError } from './schema.mjs'

const ROOT = '/dsh-session-router'
const ASSETS = new Map([
  [ROOT + '/', ['index.html', 'text/html']],
  [ROOT + '/ui.js', ['ui.js', 'text/javascript']],
  [ROOT + '/dialogs.js', ['dialogs.js', 'text/javascript']],
  [ROOT + '/feedback.js', ['feedback.js', 'text/javascript']],
  [ROOT + '/turn.js', ['turn.js', 'text/javascript']],
  [ROOT + '/messages.js', ['messages.js', 'text/javascript']],
  [ROOT + '/format.js', ['format.js', 'text/javascript']],
  [ROOT + '/style.css', ['style.css', 'text/css']],
])
const POLICY = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "connect-src 'self'",
  "frame-ancestors 'self'", "base-uri 'none'", "form-action 'none'", "object-src 'none'",
].join('; ')
const LIMIT = 256 * 1024

// DSH verifies cookies and signatures before entering this required route.
// Further narrow interactive owner access to browser credentials. An API
// session can be an interactive owner too. Never retain tokens or log headers.
function browserCookie(headers, protocol, deviceBound) {
  if (typeof headers.cookie !== 'string' || !headers.host || !['http:', 'https:'].includes(protocol)) return false
  let host
  try { host = new URL(protocol + '//' + headers.host) } catch { return false }
  const audience = s => createHash('sha256').update(s).digest('base64url')
  const browser = 'dsh-auth-' + audience(protocol === 'https:' ? host.origin : host.host)
  const remote = 'dsh-remote-' + audience(host.origin)
  let matched = false
  for (const field of headers.cookie.split(';')) {
    const sep = field.indexOf('=')
    if (sep < 0) continue
    const name = field.slice(0, sep).trim()
    if (name !== browser && name !== remote) continue
    const version = field.slice(sep + 1).trimStart().slice(0, 3)
    if (matched || !(version === 'v1.' || name === remote && deviceBound && ['v2.', 'v3.'].includes(version))) return false
    matched = true
  }
  return matched
}

export function browserAccess(ctx) {
  const loaded = new WeakSet()
  let hasHub = Boolean(ctx.get('deviceHub'))
  ctx.on('webserver/index-inject', (_table, peer) => {
    if (peer?.principal?.kind === 'owner') loaded.add(peer)
  })
  return (req, routed, peer) => {
    if (!routed) {
      // 0.2.2 WebServer provides no peer argument. Require its browser identity.
      const admission = ctx.connection.admit(req)
      if ('rejection' in admission || !admission.peer) return () => false
      const browser = admission.peer
      return () => browser === ctx.connection.browserPeer && !browser.signal?.aborted &&
        browser.principal?.kind === 'owner' && browser.interactions === 'answer'
    }
    // Later versions give us the exact admitted peer. Do not re-admit a
    // rejected or expired peer through the legacy branch.
    if (peer?.principal?.kind !== 'owner' || peer.interactions !== 'answer' ||
        !browserCookie(req.headers, ctx.webServer.protocol, Boolean(ctx.get('deviceHub')))) return () => false
    return () => {
      if (peer.signal?.aborted !== false || peer.principal?.kind !== 'owner' ||
          peer.interactions !== 'answer') return false
      const hub = ctx.get('deviceHub')
      if (hub) hasHub = true
      // Recognition can promote a provisional device ID while a page loads.
      // The exact authenticated peer remains stable through that transition.
      if (hub) return Boolean(hub.lookup(peer)?.id)
      return !hasHub && loaded.has(peer)
    }
  }
}

async function body(req) {
  if (+req.headers['content-length'] > LIMIT) throw new RouterError('tooLarge', 413)
  const parts = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.byteLength
    if (size > LIMIT) throw new RouterError('tooLarge', 413)
    parts.push(chunk)
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts)))
  } catch { throw new RouterError('badInput', 400) }
}

export function webHandler(accessFor, dispatch) {
  return async function handle(req, res, peer) {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'SAMEORIGIN')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('Content-Security-Policy', POLICY)
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    function send(status, data) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    const forbidden = () => send(403, { error: 'unauthorized' })
    try {
      const access = accessFor(req, arguments.length >= 3, peer)
      if (!access()) return forbidden()
      const pathname = new URL(req.url, 'http://localhost').pathname
      if (pathname === ROOT + '/api') {
        if (req.method !== 'POST') return send(405, { error: 'method' })
        const h = req.headers
        if (h['sec-fetch-site'] && h['sec-fetch-site'] !== 'same-origin') return forbidden()
        if (h.origin && !['http://' + h.host, 'https://' + h.host].includes(h.origin)) return forbidden()
        if (h['x-session-router'] !== '1' || !/^application\/json(?:;|$)/i.test(h['content-type'] ?? '')) {
          return send(415, { error: 'badInput' })
        }
        const command = await body(req)
        if (!access()) return forbidden()
        const result = await dispatch(command, access)
        return access() ? send(200, result) : forbidden()
      }
      const entry = ASSETS.get(pathname)
      if (!entry) return send(404, { error: 'missing' })
      if (!['GET', 'HEAD'].includes(req.method)) return send(405, { error: 'method' })
      const [file, type] = entry
      const bytes = await readFile(new URL('./web/' + file, import.meta.url))
      if (!access()) return forbidden()
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Content-Length': bytes.length })
      res.end(req.method === 'HEAD' ? undefined : bytes)
    } catch (error) {
      if (res.destroyed || res.writableEnded || res.headersSent) return
      if (error instanceof RouterError) return send(error.status, { error: error.code })
      return send(500, { error: 'unavailable' })
    }
  }
}
