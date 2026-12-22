import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { Readable } from 'node:stream'
import { browserAccess, webHandler } from '../src/web.mjs'
import { parseCommand, RouterError } from '../src/schema.mjs'

const host = '127.0.0.1:8080'
const name = 'dsh-auth-' + createHash('sha256').update(host).digest('base64url')
const headers = {
  host, cookie: name + '=v1.example.browser',
  origin: 'http://' + host, 'content-type': 'application/json', 'x-session-router': '1',
  'sec-fetch-site': 'same-origin',
}

function authFixture() {
  const abort = new AbortController()
  const peer = { principal: { kind: 'owner' }, interactions: 'answer', signal: abort.signal }
  let device = 'provisional'
  const ctx = {
    get: key => key === 'deviceHub' ? { lookup: candidate => candidate === peer && device ? { id: device } : undefined } : undefined,
    webServer: { protocol: 'http:' },
    connection: { admit: () => ({ peer }), browserPeer: peer },
    on() {},
  }
  return { access: browserAccess(ctx), peer, revoke: () => abort.abort(), recognize: id => { device = id }, ctx }
}

test('legacy route accepts only the exact DSH browser owner and fails after logout', () => {
  const { access, ctx } = authFixture()
  const check = access({ headers }, false)
  assert.equal(check(), true)
  ctx.connection.browserPeer = {}
  assert.equal(check(), false)
})

test('current route follows the exact owner through device recognition but rejects unbinding and logout', () => {
  const { access, peer, revoke, recognize } = authFixture()
  const check = access({ headers }, true, peer)
  assert.ok(check())
  recognize('verified')
  assert.ok(check())
  recognize(null)
  assert.equal(check(), false)
  recognize('verified')
  revoke()
  assert.equal(check(), false)
})

test('missing routed peer, non-browser credentials, and invalid authorization fail closed', () => {
  const { access, peer } = authFixture()
  assert.equal(access({ headers }, true, undefined)(), false)
  assert.equal(access({ headers }, true, { ...peer, principal: { kind: 'guest' } })(), false)
  assert.equal(access({ headers }, true, { ...peer, interactions: 'none' })(), false)
  for (const cookie of [undefined, '', name + '=v2.api', name + '=v3.unknown', name + '=v1.a; ' + name + '=v2.b']) {
    assert.equal(access({ headers: { ...headers, cookie } }, true, peer)(), false)
  }
})

async function request({ path = '/dsh-session-router/api', method = 'POST', patch, payload = '{"action":"state"}',
  access = () => () => true, dispatch = async v => parseCommand(v) } = {}) {
  const req = Readable.from([Buffer.from(payload)])
  Object.assign(req, { headers: { ...headers, ...patch }, url: path, method })
  const res = {
    headers: {},
    writeHead(status, fields) { this.status = status; Object.assign(this.headers, fields) },
    setHeader(k, v) { this.headers[k] = v },
    end(v) { this.data = v?.toString() },
  }
  await webHandler(access, dispatch)(req, res, {})
  return res
}

test('POST enforces same origin, JSON, bounded payload, and explicit marker', async () => {
  assert.equal((await request()).status, 200)
  assert.equal((await request({ method: 'GET' })).status, 405)
  assert.equal((await request({ patch: { origin: 'http://elsewhere.invalid' } })).status, 403)
  assert.equal((await request({ patch: { 'sec-fetch-site': 'cross-site' } })).status, 403)
  assert.equal((await request({ patch: { 'x-session-router': undefined } })).status, 415)
  assert.equal((await request({ patch: { 'content-type': 'text/plain' } })).status, 415)
  assert.equal((await request({ payload: 'x'.repeat(262145) })).status, 413)
  assert.equal((await request({ payload: '{' })).status, 400)
  assert.equal((await request({ payload: '{"action":"state","path":"/tmp"}' })).status, 400)
  assert.equal((await request({ payload: '{"action":"prompt","session":"x"}' })).status, 400)
})

test('auth expiry while reading blocks dispatch, and service failures do not leak text', async () => {
  let authorized = true
  let sent = false
  const race = await request({
    access: () => () => { const prior = authorized; authorized = false; return prior },
    dispatch: async () => { sent = true },
  })
  assert.equal(sent, false)
  assert.equal(race.status, 403)
  const error = await request({ dispatch: async () => { throw new Error('SECRET') } })
  assert.equal(error.status, 500)
  assert.doesNotMatch(error.data, /SECRET/)
  const stale = await request({ dispatch: async () => { throw new RouterError('stale') } })
  assert.equal(stale.status, 409)
})

test('static surface is allowlisted, private, and restricted to the same DSH origin', async () => {
  const get = suffix => request({ method: 'GET', path: '/dsh-session-router/' + suffix })
  for (const file of ['', 'ui.js', 'messages.js', 'style.css', 'format.js', 'dialogs.js', 'turn.js']) {
    const asset = await get(file)
    assert.equal(asset.status, 200)
    assert.equal(asset.headers['Cache-Control'], 'no-store')
    assert.match(asset.headers['Content-Security-Policy'], /frame-ancestors 'self'/)
    assert.doesNotMatch(asset.headers['Content-Security-Policy'], /unsafe-inline|unsafe-eval/)
  }
  for (const file of ['../plugin.mjs', '..%2frouter.mjs', '.env', 'README.md']) assert.equal((await get(file)).status, 404)
})
