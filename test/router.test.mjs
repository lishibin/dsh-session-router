import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { SessionRouter } from '../src/router.mjs'
import { domainSpec, defaults } from '../src/schema.mjs'

function memory() {
  const tables = new Map()
  return {
    table(key) {
      if (tables.has(key)) return tables.get(key)
      const rows = new Map()
      rows.put = async (id, value) => rows.set(id, domainSpec.tables[key].valueSchema.parse(value))
      rows.deleteMany = async keys => keys.forEach(k => rows.delete(k))
      tables.set(key, rows)
      return rows
    },
  }
}

const send = text => ({ action: 'send', id: randomUUID(), text })
const state = { action: 'state' }
const first = { project: 'pa', session: 'alpha' }
const second = { project: 'pb', session: 'beta' }
const t = (target, title) => ({ ...target, projectTitle: title, sessionTitle: 'First' })
const classify = async () => '{"key":"ask","confidence":0}'
function fixture(options = {}) {
  const domain = options.domain ?? memory()
  const projects = [
    { id: 'pa', title: 'Atlas', registered: true, sessions: [{ id: 'alpha', title: 'Documentation', updatedAt: 1 }], path: '/Atlas' },
    { id: 'pb', title: 'Boreal', registered: true, sessions: [{ id: 'beta', title: 'API', updatedAt: 2 }], path: '/Boreal' },
  ]
  const archivedSessionIds = []
  const calls = []
  const events = new Map()
  let now = 1000
  const ctx = {
    workspaceRegistry: {
      archivedSessionIds,
      get: id => ({ sessionIds: projects.find(p => p.id === id)?.sessions.map(s => s.id) ?? [] }),
    },
    sessionController: {
      create: async ({ workspaceId }) => {
        const sessionId = randomUUID()
        projects.find(p => p.id === workspaceId).sessions.push({ id: sessionId, title: '' })
        return { sessionId }
      },
      state: async ({ sessionId }) => ({ cursor: (events.get(sessionId)?.length ?? 0) - 1, pendingInput: [], queue: [] }),
      async prompt(request) {
        calls.push(request)
        if (options.beforeDelivery) await options.beforeDelivery(request)
        const { requestId: rpcId, sessionId, content } = request
        const log = events.get(sessionId) ?? []
        const turn = log.length
        log.push(
          { type: 'turn/start', data: { turn } },
          { type: 'user/message', data: { source: { kind: 'user', rpcId }, content } },
          { type: 'assistant/message', data: { turn, message: { content: [{ type: 'text', text: 'reply ' + content[0].text }] } } },
          { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } },
        )
        events.set(sessionId, log)
        if (options.afterDelivery) await options.afterDelivery(request)
        return { accepted: true }
      },
    },
    sessionQuery: {
      observeSession: async session => {
        const data = events.get(session) ?? []
        return { events: data, cursor: data.length - 1, [Symbol.dispose]() {} }
      },
    },
  }
  const create = () => new SessionRouter(ctx, domain, {
    now: () => ++now, classify: options.classify ?? classify, scan: async () => structuredClone(projects),
  })
  const router = create()
  const dispatch = async command => {
    await router.dispatch(command)
    await router.idle()
    return (await router.dispatch(state)).turns.find(t => t.id === command.id)
  }
  return { router, create, dispatch, domain, ctx, projects, calls, archivedSessionIds }
}

test('simultaneous duplicate sends reserve once, separate messages keep reply order', async () => {
  const { router, calls } = fixture()
  const one = send('Atlas 启动')
  const two = send('继续工作')
  const three = send('Boreal 部署状态')
  const results = await Promise.all([one, one, two, three].map(cmd => router.dispatch(cmd)))
  assert.equal(results.filter(r => r.duplicate).length, 1)
  await router.idle()
  const view = await router.dispatch(state)
  assert.deepEqual(calls.map(c => c.sessionId), ['alpha', 'alpha', 'beta'])
  assert.deepEqual(view.turns.map(row => row.reply), [one, two, three].map(c => 'reply ' + c.text))
  assert.equal(view.turns.some(row => Object.hasOwn(row, 'rpcId')), false)
  await assert.rejects(router.dispatch({ ...one, text: 'Boreal replace' }), { code: 'idConflict' })
})

test('cancelled classification does not dispatch, even when the provider returns late', async () => {
  const ready = Promise.withResolvers()
  const input = Promise.withResolvers()
  const { router, calls } = fixture({ classify: () => { ready.resolve(); return input.promise } })
  const cmd = send('unknown')
  await router.dispatch(cmd)
  await ready.promise
  await router.dispatch({ action: 'stop', id: cmd.id })
  input.resolve('{"key":"p0","confidence":1}')
  await router.idle()
  assert.equal(calls.length, 0)
  assert.equal((await router.dispatch(state)).turns[0].status, 'cancelled')
})

test('a target cannot cross workspaces, disappear, become archived or be selected twice', async () => {
  const { router, calls, dispatch, projects, archivedSessionIds } = fixture()
  const cmd = send('something')
  assert.equal((await dispatch(cmd)).status, 'choose')
  const choose = target => dispatch({ action: 'choose', id: cmd.id, target })
  assert.equal((await choose({ ...first, session: 'beta' })).reason, 'stale')
  archivedSessionIds.push('alpha')
  assert.equal((await choose(first)).reason, 'stale')
  projects[1].unavailable = true
  assert.equal((await choose(second)).reason, 'stale')
  assert.equal(calls.length, 0)
  archivedSessionIds.pop()
  assert.equal((await choose(first)).status, 'done')
  await assert.rejects(router.dispatch({ action: 'choose', id: cmd.id, target: second }), { code: 'stale' })
  assert.equal(calls.length, 1)
})

test('new thread and read-only overview use only registered targets', async () => {
  const { dispatch, calls } = fixture()
  const command = { ...send('new request'), target: { project: 'pa', session: null } }
  const result = await dispatch(command)
  assert.equal(result.status, 'done')
  assert.notEqual(result.target.session, 'alpha')
  assert.equal(calls[0].content[0].text, 'new request')
  const summary = await dispatch(send('汇总所有项目进展'))
  assert.equal(summary.summary.length, 2)
  assert.equal(calls.length, 1)
})

test('permissions and settings are rechecked after classification', async () => {
  for (const reason of ['logout', 'changed']) {
    const pending = Promise.withResolvers()
    const waiting = Promise.withResolvers()
    let authorized = true
    const { router, calls } = fixture({ classify: () => { waiting.resolve(); return pending.promise } })
    const command = send('something')
    await router.dispatch(command, () => authorized)
    await waiting.promise
    if (reason === 'logout') authorized = false
    else await router.dispatch({ action: 'settings', preferences: { ...defaults, excluded: ['pa'] } })
    pending.resolve('{"key":"p0","confidence":1}')
    await router.idle()
    assert.equal(calls.length, 0)
    assert.equal((await router.dispatch(state)).turns[0].status, 'choose')
  }
})

test('an ambiguous delivery failure is reconciled by receipt without replay', async () => {
  const fail = () => { throw Error('hidden connection error') }
  const received = fixture({ afterDelivery: fail })
  const cmd = send('Atlas compile')
  assert.equal((await received.dispatch(cmd)).status, 'done')
  const missing = fixture({ beforeDelivery: fail })
  assert.equal((await missing.dispatch(cmd)).status, 'unknown')
  await missing.router.dispatch({ action: 'recheck', id: cmd.id })
  assert.equal((await missing.router.dispatch(state)).turns[0].status, 'unknown')
  assert.equal(missing.calls.length, 1)
})

test('restart never replays a request that was being classified or admitted', async () => {
  const { domain, calls, router, create } = fixture()
  const firstMsg = send('Atlas file')
  await router.dispatch(firstMsg)
  await router.idle()
  const outstanding = domain.table('turns').get(firstMsg.id)
  await domain.table('turns').put(firstMsg.id, { ...outstanding, status: 'sending' })
  const id = randomUUID()
  await domain.table('turns').put(id, {
    id, text: 'lost', rpcId: randomUUID(), status: 'routing', created: 3, updated: 4,
  })
  await router.close()
  const fresh = create()
  await fresh.start()
  const view = await fresh.dispatch(state)
  assert.equal(view.turns.find(row => row.id === firstMsg.id).reply, 'reply Atlas file')
  assert.equal(view.turns.find(row => row.id === id).reason, 'restart')
  assert.equal(calls.length, 1)
})

test('clearing a snapshot preserves later work and pending choices, forgotten IDs stay retired', async () => {
  const { router, dispatch, calls } = fixture()
  const cmd = send('Atlas older')
  const old = await dispatch(cmd)
  const pending = await dispatch(send('ambiguous'))
  await dispatch(send('Atlas newer'))
  const removed = await router.dispatch({ action: 'clear', through: pending.created })
  assert.equal(removed.count, 1)
  await assert.rejects(router.dispatch(cmd), { code: 'forgotten' })
  assert.equal(calls.length, 2)
  assert.equal((await router.dispatch(state)).turns.length, 2)
  await assert.rejects(router.dispatch({ action: 'forget', id: pending.id }), { code: 'stale' })
  assert.equal(old.status, 'done')
})

test('settings have revisions, validate duplicate aliases and cannot pin an excluded project', async () => {
  const { router } = fixture()
  const settings = updates => router.dispatch({ action: 'settings', preferences: { ...defaults, ...updates } })
  await assert.rejects(settings({ aliases: [{ project: 'pa', values: ['Boreal'] }] }), { code: 'aliasConflict' })
  await assert.rejects(settings({ excluded: ['pb'], pin: second }), { code: 'stale' })
  await settings({ pin: first })
  await assert.rejects(settings({ pin: second }), { code: 'settingsChanged' })
  assert.equal((await router.dispatch(state)).preferences.pin.session, 'alpha')
})

test('a plan requires confirmation and exposes only its own excerpt to each project', async () => {
  const { router, dispatch, calls } = fixture()
  const request = send('Atlas：更新使用说明\nBoreal：处理支付超时')
  const plan = await dispatch(request)
  assert.equal(plan.status, 'choose')
  assert.equal(plan.parts.length, 2)
  assert.ok(plan.parts.every(p => p.id === undefined))
  assert.equal(calls.length, 0)
  const action = { action: 'split', id: request.id }
  const results = await Promise.all([router.dispatch(action), router.dispatch(action)])
  await router.idle()
  assert.equal(results.filter(x => x.duplicate).length, 1)
  assert.deepEqual(calls.map(c => [c.sessionId, c.content[0].text]), [
    ['alpha', 'Atlas：更新使用说明'], ['beta', 'Boreal：处理支付超时'],
  ])
  assert.equal((await router.dispatch(state)).turns.length, 3)
  assert.equal((await dispatch(send('继续'))).status, 'choose')
  assert.equal(calls.length, 2)
})

test('choosing a deferred message establishes the latest conversational context', async () => {
  const { dispatch } = fixture()
  const pending = await dispatch(send('ambiguous input'))
  await dispatch(send('Boreal check translation'))
  await dispatch({ action: 'choose', id: pending.id, target: first })
  const result = await dispatch(send('继续上次工作'))
  assert.equal(result.target.session, first.session)
})

test('a split interrupted during registration can resume without sending a child twice', async () => {
  const { router, dispatch, calls, domain } = fixture()
  const plan = await dispatch(send('Atlas update guide; Boreal fix payment'))
  const table = domain.table('turns')
  const put = table.put
  table.put = async (id, row) => {
    if (row.text === 'Boreal fix payment') throw new Error('simulated write failure')
    await put(id, row)
  }
  await assert.rejects(router.dispatch({ action: 'split', id: plan.id }), /simulated/)
  table.put = put
  await router.idle()
  assert.equal(calls.length, 1)
  assert.equal(table.get(plan.id).reason, 'partial')
  await assert.rejects(router.dispatch({ action: 'choose', id: plan.id, target: first }), { code: 'stale' })
  await router.dispatch({ action: 'split', id: plan.id })
  await router.idle()
  assert.deepEqual(calls.map(c => c.sessionId), ['alpha', 'beta'])
})

test('ambiguous clauses never split, stale split targets do not trigger partial delivery', async () => {
  const { router, dispatch, calls, projects } = fixture()
  for (const text of ['Compare Atlas with Boreal', 'Atlas and Boreal\nproceed', 'Atlas check\nBoreal check\nand do more']) {
    const plan = await dispatch(send(text))
    assert.equal(plan.status, 'choose')
    assert.equal(plan.parts, undefined)
  }
  const valid = await dispatch(send('Atlas update guide; Boreal fix payment'))
  projects[0].unavailable = true
  await assert.rejects(router.dispatch({ action: 'split', id: valid.id }), { code: 'stale' })
  assert.equal(calls.length, 0)
})

test('page cursor is stable and unfinished older messages remain reachable', async () => {
  const { domain, router } = fixture()
  for (let i = 1; i <= 55; i++) {
    const id = randomUUID()
    await domain.table('turns').put(id, {
      id, rpcId: randomUUID(), text: 'entry ' + i, created: i, updated: i,
      status: i === 1 ? 'choose' : 'done', target: t(first, 'Atlas'),
    })
  }
  const page = await router.dispatch(state)
  assert.equal(page.turns.length, 41)
  assert.equal(page.turns[0].status, 'choose')
  assert.equal(page.hasMore, true)
  const last = await router.dispatch({ ...state, before: page.before })
  assert.equal(last.turns.length, 15)
  assert.equal(last.hasMore, false)
  const known = page.turns.map(t => [t.id, t.updated])
  const delta = { ...state, known, catalogVersion: page.catalogVersion }
  const unchanged = await router.dispatch(delta)
  assert.equal(unchanged.projects, undefined)
  assert.deepEqual(unchanged.turns, [])
  await router.dispatch({ action: 'stop', id: page.turns[0].id })
  await router.dispatch({ action: 'forget', id: page.turns[1].id })
  const updated = await router.dispatch(delta)
  assert.deepEqual(updated.removed, [page.turns[1].id])
  assert.equal(updated.turns.find(t => t.id === page.turns[0].id).status, 'cancelled')
})

test('steady-state polling does not return megabytes of completed responses', async () => {
  const { domain, router } = fixture()
  for (let i = 1; i <= 40; i++) {
    const id = randomUUID()
    await domain.table('turns').put(id, {
      id, rpcId: randomUUID(), text: 'sample', created: i, updated: i,
      status: 'done', reply: 'x'.repeat(96000), target: t(first, 'Atlas'),
    })
  }
  const initial = await router.dispatch(state)
  const next = await router.dispatch({
    ...state, known: initial.turns.map(t => [t.id, t.updated]), catalogVersion: initial.catalogVersion,
  })
  assert.ok(JSON.stringify(initial).length > 3800000)
  assert.ok(JSON.stringify(next).length < 512)
})
