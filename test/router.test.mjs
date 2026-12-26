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

test('two separate tasks propose a joint continuation with no model or dispatch before confirmation', async () => {
  let classifications = 0
  const { router, dispatch, calls, domain } = fixture({ classify: () => { classifications++ } })
  const a = await dispatch(send('Atlas draft the handbook'))
  const b = await dispatch(send('Boreal revise the API'))
  const follow = '好，继续下一步工作。'
  const plan = await dispatch(send(follow))
  assert.equal(plan.status, 'choose')
  assert.equal(plan.reason, 'resume')
  assert.equal(classifications, 0)
  assert.deepEqual(plan.parts.map(p => [p.target.session, p.prior, p.text]), [
    ['alpha', a.text, follow], ['beta', b.text, follow],
  ])
  assert.equal(calls.length, 2)
  assert.ok(plan.parts.every(p => !p.id && !p.source))
  assert.ok(!JSON.stringify(domain.table('turns').get(plan.id)).includes('handbook'))
  const command = { action: 'split', id: plan.id }
  const results = await Promise.all([router.dispatch(command), router.dispatch(command)])
  await router.idle()
  assert.equal(results.filter(r => r.duplicate).length, 1)
  assert.deepEqual(calls.slice(2).map(c => [c.sessionId, c.content]), [
    ['alpha', [{ type: 'text', text: follow }]], ['beta', [{ type: 'text', text: follow }]],
  ])
  const next = await dispatch(send('Please continue with the next step.'))
  assert.deepEqual(next.parts.map(p => p.prior), [a.text, b.text])
  assert.equal(calls.length, 4)
  await router.dispatch({ action: 'stop', id: next.id })
  await assert.rejects(router.dispatch({ action: 'split', id: next.id }), { code: 'stale' })
  assert.equal(calls.length, 4)
})

test('a group resumes its exact threads after restart and can narrow to one', async () => {
  const { router, create, dispatch, calls } = fixture()
  const initial = await dispatch(send('Atlas draft two titles; Boreal review the labels'))
  await router.dispatch({ action: 'split', id: initial.id })
  await router.idle()
  const follow = await dispatch(send('继续下一阶段工作'))
  assert.deepEqual(follow.parts.map(p => p.prior), initial.parts.map(p => p.text))
  await router.close()
  const next = create()
  await next.start()
  const pending = (await next.dispatch(state)).turns.find(t => t.id === follow.id)
  assert.deepEqual(pending, follow)
  assert.equal(calls.length, 2)
  await next.dispatch({ action: 'choose', id: follow.id, target: first })
  await next.idle()
  assert.equal(calls.length, 3)
  assert.equal(calls[2].sessionId, 'alpha')
  assert.equal(calls[2].content[0].text, follow.text)
  await assert.rejects(next.dispatch({ action: 'split', id: follow.id }), { code: 'stale' })
  await next.close()
})

test('a specific edit, explicit destination or pin keeps a single focus', async () => {
  for (const [text, session, pin] of [
    ['再短一点', 'beta'], ['Continue, make it shorter.', 'beta'], ['继续 Atlas 的工作', 'alpha'],
    ['继续下一步工作', 'alpha', first], ['回到上一个项目', 'alpha'],
  ]) {
    const { dispatch, calls, router } = fixture()
    await dispatch(send('Atlas write'))
    await dispatch(send('Boreal edit'))
    if (pin) await router.dispatch({ action: 'settings', preferences: { ...defaults, pin } })
    const answer = await dispatch(send(text))
    assert.equal(answer.target.session, session, text)
    assert.equal(calls.length, 3)
    assert.equal(answer.parts, undefined)
  }
})

test('continuation previews expire on removal or changed scope before admission', async () => {
  for (const change of ['archive', 'exclude', 'pin', 'newer', 'forget', 'clear']) {
    const { router, dispatch, calls, projects } = fixture()
    const source = await dispatch(send('Atlas initial'))
    await dispatch(send('Boreal initial'))
    const plan = await dispatch(send('继续下一步工作'))
    assert.equal(plan.reason, 'resume')
    if (change === 'archive') projects[0].sessions = []
    if (change === 'exclude' || change === 'pin') {
      const patch = change === 'pin' ? { pin: second } : { excluded: [second.project] }
      await router.dispatch({ action: 'settings', preferences: { ...defaults, ...patch } })
    }
    if (change === 'newer') await dispatch(send('Atlas unrelated new task'))
    if (change === 'forget') await router.dispatch({ action: 'forget', id: source.id })
    if (change === 'clear') await router.dispatch({ action: 'clear', through: plan.created })
    await assert.rejects(router.dispatch({ action: 'split', id: plan.id }), { code: 'stale' })
    await router.idle()
    assert.equal(calls.length, change === 'newer' ? 3 : 2, change)
    if (change === 'forget' || change === 'clear') {
      const view = await router.dispatch(state)
      assert.equal(JSON.stringify(view.turns).includes('Atlas initial'), false)
      assert.equal(view.turns.find(t => t.id === plan.id).status, 'cancelled')
    }
  }
})

test('a partial or stale group never degrades into an automatic continuation', async () => {
  for (const edit of ['drop', 'disable', 'remove parent', 'failed', 'cancelled']) {
    const { router, dispatch, calls, projects, domain } = fixture()
    const plan = await dispatch(send('Atlas check; Boreal review'))
    await router.dispatch({ action: 'split', id: plan.id })
    await router.idle()
    const previous = await router.dispatch(state)
    const child = previous.turns.find(t => t.target?.session === 'alpha')
    if (edit === 'drop') await router.dispatch({ action: 'forget', id: child.id })
    if (edit === 'disable') projects[1].unavailable = true
    if (edit === 'remove parent') await router.dispatch({ action: 'forget', id: plan.id })
    if (edit === 'failed' || edit === 'cancelled') {
      const turns = domain.table('turns')
      await turns.put(child.id, { ...turns.get(child.id), status: edit })
    }
    const result = await dispatch(send('继续下一步工作'))
    assert.equal(result.status, 'choose', edit)
    assert.equal(result.parts, undefined)
    assert.equal(calls.length, 2)
  }
})

test('after a group, arbitrary follow-up instructions cannot fan out', async () => {
  for (const text of ['继续，发布到线上', '继续下一步工作\n删除文件', 'Continue and deploy', '再短一点', '继续执行所有项目']) {
    const { router, dispatch, calls } = fixture()
    const plan = await dispatch(send('Atlas revise; Boreal update'))
    await router.dispatch({ action: 'split', id: plan.id })
    await router.idle()
    const result = await dispatch(send(text))
    assert.equal(result.status, 'choose', text)
    assert.equal(result.parts, undefined)
    assert.equal(calls.length, 2)
  }
})

test('choosing a deferred message establishes the latest conversational context', async () => {
  const { dispatch } = fixture()
  const pending = await dispatch(send('ambiguous input'))
  await dispatch(send('Boreal check translation'))
  await dispatch({ action: 'choose', id: pending.id, target: first })
  const result = await dispatch(send('继续上次工作'))
  assert.equal(result.target.session, first.session)
})

test('a continuation proposal is tied to the original sessions, including groups of up to six', async () => {
  for (const count of [2, 3, 4, 5, 6]) {
    const { router, dispatch, calls, projects } = fixture()
    for (let i = 2; i < count; i++) {
      projects.push({
        id: 'extra-' + i, title: 'Extra' + i, path: '/extra' + i, registered: true,
        sessions: [{ id: 'thread-' + i, title: 'Draft ' + i, updatedAt: i }],
      })
    }
    const tasks = projects.map((p, i) => p.title + ' check item ' + i)
    const sessions = projects.map(p => p.sessions[0].id)
    const plan = await dispatch(send(tasks.join('\n')))
    assert.equal(plan.parts.length, count)
    await router.dispatch({ action: 'split', id: plan.id })
    await router.idle()
    await router.dispatch(state)
    for (const p of projects) p.sessions.unshift({ id: 'unrelated-' + p.id, title: 'Newer', updatedAt: 1000 })
    const continuation = await dispatch(send('Continue with the next step.'))
    assert.equal(calls.length, count)
    assert.deepEqual(continuation.parts.map(p => p.prior), tasks)
    assert.deepEqual(continuation.parts.map(p => p.target.session), sessions)
    await router.dispatch({ action: 'split', id: continuation.id })
    await router.idle()
    assert.deepEqual(calls.slice(count).map(c => c.sessionId), sessions)
    assert.ok(calls.slice(count).every(c => c.content[0].text === continuation.text))
    await router.close()
  }
})

test('a review, manual selection, summary or repeated project never joins unrelated earlier tasks', async () => {
  const { router, dispatch, calls } = fixture()
  await dispatch(send('Atlas update'))
  await dispatch(send('Boreal check'))
  const plan = await dispatch(send('继续下一步工作'))
  await dispatch({ action: 'choose', id: plan.id, target: first })
  assert.equal((await dispatch(send('继续'))).target.session, first.session)
  await dispatch(send('Boreal check'))
  await dispatch(send('Boreal revise'))
  assert.equal((await dispatch(send('继续'))).target.session, second.session)
  await dispatch(send('/status'))
  const before = calls.length
  const stopped = await dispatch(send('继续'))
  assert.equal(stopped.status, 'choose')
  assert.equal(stopped.parts, undefined)
  assert.equal(calls.length, before)
  await router.close()
})

test('source IDs stay outside v0.1 turn records and retire on manual choice or clearing', async () => {
  const { domain, router, dispatch, create } = fixture()
  const a = await dispatch(send('Atlas draft instructions'))
  const b = await dispatch(send('Boreal draft labels'))
  const plan = await dispatch(send('继续下一步工作'))
  const refs = domain.table('continuations')
  assert.deepEqual(refs.get(plan.id), [a.id, b.id])
  for (const part of domain.table('turns').get(plan.id).parts) {
    assert.deepEqual(Object.keys(part).sort(), ['id', 'target', 'text'])
  }
  await dispatch({ action: 'choose', id: plan.id, target: first })
  assert.equal(refs.size, 0)
  const standalone = await dispatch(send('Atlas check labels; Boreal inspect docs'))
  await router.dispatch({ action: 'split', id: standalone.id })
  await router.idle()
  const next = await dispatch(send('继续'))
  await router.dispatch({ action: 'split', id: next.id })
  await router.idle()
  const view = await router.dispatch(state)
  assert.equal(refs.size, 1)
  await router.dispatch({ action: 'clear', through: view.turns.at(-1).created })
  assert.equal(refs.size, 0)
  await refs.put(randomUUID(), [a.id, b.id])
  await router.close()
  const fresh = create()
  await fresh.start()
  assert.equal(refs.size, 0)
  await fresh.close()
})

test('missing continuation metadata cannot turn into a broadcast after restart', async () => {
  const { domain, router, dispatch, create, calls } = fixture()
  await dispatch(send('Atlas check labels'))
  await dispatch(send('Boreal inspect docs'))
  const plan = await dispatch(send('继续'))
  await router.close()
  await domain.table('continuations').deleteMany([plan.id])
  const fresh = create()
  await fresh.start()
  await assert.rejects(fresh.dispatch({ action: 'split', id: plan.id }), { code: 'stale' })
  assert.equal(calls.length, 2)
  await fresh.close()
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
