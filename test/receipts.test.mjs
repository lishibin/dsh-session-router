import test from 'node:test'
import assert from 'node:assert/strict'
import { latestReply, observe, outcome, receipt, stopOwned, withCut } from '../src/receipts.mjs'
import { Previews } from '../src/preview.mjs'

function cut(events, inheritedEventCount = 0, lazy = false) {
  return {
    cursor: events.length - 1, inheritedEventCount,
    ...(lazy ? { data: { readEvents: async (a, b) => events.slice(a, b) } } : { events }),
    [Symbol.dispose]() {},
  }
}
const start = turn => ({ type: 'turn/start', data: { turn } })
const user = (rpcId, kind = 'user') => ({ type: 'user/message', data: { source: { kind, rpcId } } })
const end = (turn, kind = 'completed') => ({ type: 'turn/end', data: { turn, reason: { kind } } })
const answer = (turn, text, step = 1) => ({
  type: 'assistant/message',
  data: { turn, step, message: { content: [
    { type: 'reasoning', text: 'hidden reasoning' }, { type: 'text', text },
    { type: 'tool-call', arguments: 'hidden tool argument' },
  ] } },
})
const original = [start(1), user('A'), answer(1, 'first'), end(1)]
const turn = { id: 'turn-a', rpcId: 'A', floor: 0, target: { session: 'abc' } }

test('recover the exact receipt across later messages and more than one event page', async () => {
  const all = [...original, start(2), user('B'), ...Array.from({ length: 160 }, () => answer(2, 'wrong')), end(2)]
  for (const lazy of [false, true]) {
    const result = await receipt(cut(all, 0, lazy), 'A')
    assert.equal(result.reply, 'first')
    assert.equal(result.end, 'completed')
    assert.equal(result.turn, 1)
    assert.equal(result.shared, false)
    assert.equal(await receipt(cut(all, 4, lazy), 'A'), undefined)
    assert.equal(await receipt(cut(all, 0, lazy), 'A', 4), undefined)
    assert.equal(await receipt(cut(all, 0, lazy), 'absent'), undefined)
    assert.equal(await latestReply(cut(all, 0, lazy)), 'wrong')
  }
})

test('exclude unrelated, synthetic and hidden output, detect human batches', async () => {
  const result = await receipt(cut([start(1), user('A'), user(null, 'tool'),
    answer(1, 'draft'), answer(1, 'final', 2), end(1)]), 'A')
  assert.equal(result.reply, 'final')
  assert.equal(result.shared, false)
  assert.equal(result.step, 2)
  const shared = await receipt(cut([start(1), user('A'), user('B'), answer(1, 'both')]), 'A')
  assert.ok(shared.shared)
  assert.equal(await receipt(cut([start(2), user('A', 'tool'), answer(2, 'ignored')]), 'A'), undefined)
  const summary = await latestReply(cut([...original, start(2), user('B'), answer(2, 'no'), end(2, 'aborted')]))
  assert.equal(summary, 'first')
})

test('honor terminal results including partial output and explicit truncation', async () => {
  assert.equal(outcome({ end: 'completed' }).status, 'done')
  assert.equal(outcome({ end: 'aborted' }).status, 'cancelled')
  for (const reason of ['blocked', 'error', 'interrupted', 'max-tokens', 'other']) {
    assert.equal(outcome({ end: reason }).status, 'failed')
  }
  const result = await receipt(cut([start(1), user('A'), answer(1, 'x'.repeat(99_000)), end(1, 'max-tokens')]), 'A')
  assert.ok(result.truncated)
  assert.equal(result.reply.length, 96_000)
})

function runtime(events, changes = {}) {
  const calls = []
  const ctx = {
    sessionController: {
      state: async () => ({ running: true, pendingInput: [], queue: [], ...changes }),
      cancel: arg => calls.push(['cancel', arg]),
      updateQueue: arg => calls.push(['queue', arg]),
    },
    agents: { get: () => ({ session: { seq: changes.seq ?? events.length } }) },
    sessionQuery: { observeSession: async () => cut(events) },
  }
  return { ctx, calls }
}

test('stop only removes the matching inbox item or exactly the live turn', async () => {
  const queued = runtime([], { queue: [{ id: 'q-b', rpcId: 'B' }, { id: 'q-a', rpcId: 'A' }] })
  assert.equal(await stopOwned(queued.ctx, turn), 'cancelled')
  assert.deepEqual(queued.calls, [['queue', { sessionId: 'abc', itemId: 'q-a', action: { kind: 'remove' } }]])
  const current = runtime([start(1), user('A')], { pendingInput: ['approval'] })
  assert.equal((await observe(current.ctx, turn)).status, 'waiting')
  assert.equal(await stopOwned(current.ctx, turn), 'stopping')
  assert.equal(current.calls.length, 1)
  for (const pending of [
    runtime(original), runtime([start(1), user('A'), user('B')]),
    runtime([start(1), user('A')], { seq: 4 }), runtime([start(1), user('B')]), runtime([]),
  ]) {
    assert.equal(await stopOwned(pending.ctx, turn), undefined)
    assert.deepEqual(pending.calls, [])
  }
  const invalidated = runtime([start(1), user('A')])
  assert.equal(await stopOwned(invalidated.ctx, turn, undefined, () => false), undefined)
  assert.equal(invalidated.calls.length, 0)
})

test('session observation leases always release on errors', async () => {
  let disposed = 0
  const ctx = { sessionQuery: { observeSession: async () => ({ [Symbol.dispose]: () => disposed++ }) } }
  await assert.rejects(withCut(ctx, 'x', undefined, async () => { throw new Error('test') }))
  assert.equal(disposed, 1)
})

test('preview follows a matching turn, skips reasoning and handles replacement, release and gaps', () => {
  const p = new Previews()
  p.watch(turn)
  const push = (type, revision, chunk, attemptId = 10) => p.push('abc', { type, revision, turn: 1, attemptId, chunk })
  const hit = { turn: 1 }
  push('start', 3)
  push('chunk', 4, { type: 'reasoning-delta', text: 'private' })
  push('chunk', 5, { type: 'text-delta', text: 'hello' })
  assert.equal(p.read(turn, hit), 'hello')
  assert.equal(p.read(turn, { turn: 2 }), undefined)
  assert.equal(p.read(turn, { turn: 1, shared: true }), undefined)
  assert.equal(p.read(turn, { turn: 1, end: 'completed' }), undefined)
  push('chunk', 6, { type: 'text-delta', text: 'other' }, 17)
  assert.equal(p.read(turn, hit), 'hello')
  push('chunk', 8, { type: 'text-delta', text: 'gap' })
  assert.equal(p.read(turn, hit), undefined)
  push('start', 9)
  push('chunk', 10, { type: 'text-delta', text: 'x'.repeat(6000) })
  assert.equal(p.read(turn, hit).length, 4000)
  p.release(turn)
  assert.equal(p.read(turn, hit), undefined)
})
