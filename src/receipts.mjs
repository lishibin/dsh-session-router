// Session turns may contain multiple inputs, tool steps, synthetic notices,
// and queued prompts for a later turn. Only a matching user RPC owns a reply.
const MAX_REPLY = 96_000

function visibleText(message) {
  return (message?.content ?? []).filter(b => b.type === 'text' && typeof b.text === 'string')
    .map(b => b.text).join('\n').trim()
}

async function* backwards(cut, floor, signal) {
  const start = Math.max(floor, cut.inheritedEventCount ?? 0)
  for (let end = cut.cursor + 1; end > start;) {
    signal?.throwIfAborted()
    const from = Math.max(start, end - 128)
    // 0.3 provides lazy indexed reads. 0.2 exports an immutable array.
    const events = cut.data?.readEvents
      ? await cut.data.readEvents(from, end) : cut.events.slice(from, end)
    for (let i = events.length - 1; i >= 0; i--) yield events[i]
    end = from
  }
}

export async function withCut(ctx, sessionId, signal, read) {
  const cut = await ctx.sessionQuery.observeSession(sessionId, { signal, projectionMode: 'none' })
  try {
    return await read(cut)
  } finally {
    cut[Symbol.dispose]()
  }
}

// Read one exact turn, never the last arbitrary message in the session.
// A backwards scan lets a restarted browser pick up an old request even if
// the native composer has already submitted more turns in the meantime.
export async function receipt(cut, rpcId, floor = 0, signal) {
  let end
  let answer
  let matched = false
  let shared = false
  let step = 0
  let newer = false
  let turnNumber
  for await (const { type, data } of backwards(cut, floor, signal)) {
    if (type === 'turn/end') {
      end = data.reason?.kind ?? 'error'
      turnNumber = data.turn
    } else if (type === 'assistant/message') {
      if (turnNumber !== undefined && turnNumber !== data.turn) continue
      turnNumber = data.turn
      step = Math.max(step, data.step || 0)
      if (answer === undefined) answer = visibleText(data.message)
    } else if (type === 'step/start') {
      step = Math.max(step, data.step || 0)
    } else if (type === 'user/message') {
      const source = data.source
      if (source?.kind === 'user' && source.rpcId === rpcId) matched = true
      else if (source?.kind === 'user' || source?.kind === 'retry') shared = true
    } else if (type === 'turn/start') {
      if (matched && (turnNumber === undefined || turnNumber === data.turn)) {
        const text = answer ?? ''
        return {
          cursor: cut.cursor, end, turn: data.turn, step,
          shared: shared || newer && !end,
          reply: text.slice(0, MAX_REPLY), truncated: text.length > MAX_REPLY,
        }
      }
      end = answer = turnNumber = undefined
      matched = shared = false
      step = 0
      newer = true
    }
  }
}

export async function latestReply(cut, signal) {
  let terminal
  for await (const { type, data } of backwards(cut, 0, signal)) {
    if (type === 'turn/end') terminal = data.reason?.kind === 'completed' ? data.turn : undefined
    if (type === 'turn/start') terminal = undefined
    if (type === 'assistant/message' && !data.interrupted && terminal !== undefined && data.turn === terminal) {
      const text = visibleText(data.message)
      if (text) return text.replace(/\s+/gu, ' ').slice(0, 360)
    }
  }
  return ''
}

export function outcome(hit) {
  if (hit.end === 'completed') return { status: 'done' }
  if (hit.end === 'aborted') return { status: 'cancelled' }
  const code = ['blocked', 'max-tokens', 'interrupted'].includes(hit.end) ? hit.end : 'turnFailed'
  return { status: 'failed', code }
}

export async function observe(ctx, turn, signal, memo) {
  const sessionId = turn.target.session
  const state = await ctx.sessionController.state({ sessionId }, signal)
  const item = state.queue?.find(q => q.rpcId === turn.rpcId)
  if (item) return { status: 'queued', itemId: item.id }
  const hit = await withCut(ctx, sessionId, signal, async cut => {
    if (memo && memo.cursor === cut.cursor) return memo
    return receipt(cut, turn.rpcId, turn.floor, signal)
  })
  if (!hit) return { status: 'unconfirmed' }
  if (hit.end) return { ...outcome(hit), hit }
  const pending = state.pendingInput?.[0]
  return { status: pending ? 'waiting' : 'running', pending, hit }
}

export async function stopOwned(ctx, turn, signal, access = () => true) {
  const sessionId = turn.target.session
  const { itemId, hit } = await observe(ctx, turn, signal)
  signal?.throwIfAborted()
  if (!access()) return
  if (itemId) {
    await ctx.sessionController.updateQueue({ sessionId, itemId, action: { kind: 'remove' } })
    return 'cancelled'
  }
  // The native cancellation API is session-scoped. Compare the live cursor
  // synchronously with the observed turn immediately before calling cancel.
  // Never cancel a subsequent request or a batch with other human input.
  const live = ctx.agents.get(sessionId)
  if (!hit || hit.end || hit.shared || !live || live.session.seq !== hit.cursor + 1) return
  await ctx.sessionController.cancel({ sessionId })
  return 'stopping'
}
