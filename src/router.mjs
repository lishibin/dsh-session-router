import { randomUUID } from 'node:crypto'
import { Previews } from './preview.mjs'
import { isAbsolute } from 'node:path'
import { available, catalog, compact, fold, labelTarget, pool, resolveTarget } from './catalog.mjs'
import { createClassifier, deadline } from './classifier.mjs'
import { latestReply, observe, stopOwned, withCut } from './receipts.mjs'
import { adjacentTasks, projectMatches, route, splitPlan, wantsSummary } from './routing.mjs'
import { defaults, observing, parseCommand, RouterError, terminal, turnSchema } from './schema.mjs'

const PAGE = 40
const KEEP = 500
const MAX_PENDING = 24
const MAX_ACTIVE = 12
const MAX_FORGOTTEN = 2048

// Serialize durable changes without holding a lock during a classification,
// model response, or native agent run. Only submission order is serialized.
function serial() {
  let tail = Promise.resolve()
  return work => {
    const result = tail.then(work, work)
    tail = result.catch(() => {})
    return result
  }
}

function newest(table) {
  return Array.from(table.entries(), pair => pair[1]).sort((a, b) => b.created - a.created)
}

function resumable(row) {
  return row?.target?.session && ['done', 'queued', 'running', 'waiting'].includes(row.status)
}

function previousTasks(turns, continuations, [latest, earlier]) {
  if (latest?.group) {
    const parent = turns.get(latest.group)
    if (parent?.status !== 'done' || parent.reason !== 'split') return
    const sources = continuations.get(parent.id)
    return parent.parts?.map((part, i) => {
      const child = turns.get(part.id)
      const source = turns.get(sources?.[i] ?? part.id)
      if (!resumable(child) || child.group !== parent.id || !resumable(source) ||
          child.target.project !== source.target.project || child.target.session !== source.target.session) return
      return { source: source.id, target: child.target }
    })
  }
  if (resumable(latest) && resumable(earlier)) {
    return adjacentTasks(latest, earlier)?.map(r => ({ source: r.id, target: r.target }))
  }
}

function visible(turn, live, previews, turns, sources) {
  const { rpcId, floor, ...out } = turn
  if (turn.parts) out.parts = turn.parts.map(({ text, target }, i) => {
    // Resolve the preview on read. Never persist a second copy of the prior
    // task in a continuation or include it in the child prompt.
    if (!sources || turn.status !== 'choose') return { text, target }
    const prior = compact(turns.get(sources[i])?.text, 161)
    return { text, target, prior: prior.length > 160 ? prior.slice(0, 160) + '…' : prior }
  })
  if (live?.hit && observing.has(turn.status)) {
    out.preview = live.hit.reply.slice(-4000)
    out.step = live.hit.step
    out.shared = live.hit.shared
  }
  const stream = previews.read(turn, live?.hit)
  if (stream) out.streaming = stream
  if (live?.warning) out.warning = live.warning
  return out
}

function guard(access) {
  if (!access()) throw new RouterError('unauthorized', 403)
}

function normalizedSettings(preferences, projects, current) {
  if (preferences.revision !== current.revision) throw new RouterError('settingsChanged')
  const ids = new Set(projects.map(p => p.id))
  const excluded = [...new Set(preferences.excluded)]
  if (excluded.some(key => !ids.has(key) && !current.excluded.includes(key))) throw new RouterError('stale')
  const used = new Set()
  const seen = new Set()
  const aliases = []
  for (const { project, values } of preferences.aliases) {
    if (seen.has(project) || (!ids.has(project) && !current.aliases.some(a => a.project === project))) {
      throw new RouterError('stale')
    }
    for (const value of values) {
      const name = fold(value)
      if (used.has(name) || projects.some(p => p.id !== project && fold(p.title) === name)) {
        throw new RouterError('aliasConflict')
      }
      used.add(name)
    }
    seen.add(project)
    if (values.length) aliases.push({ project, values })
  }
  const pin = preferences.pin
  if (pin && (!pin.session || !resolveTarget(available(projects, preferences), pin))) throw new RouterError('stale')
  return { ...preferences, revision: current.revision + 1, aliases, excluded }
}

export class SessionRouter {
  constructor(ctx, domain, options = {}) {
    this.ctx = ctx
    this.turns = domain.table('turns')
    this.preferences = domain.table('preferences')
    this.forgotten = domain.table('forgotten')
    this.continuations = domain.table('continuations')
    this.classify = options.classify ?? createClassifier(ctx)
    this.scan = options.scan ?? (signal => catalog(ctx, signal))
    this.now = options.now ?? Date.now
    this.channel = new AbortController()
    this.jobs = new Map()
    this.progress = new Map()
    this.previews = new Previews()
    this.writes = serial()
    this.submissions = serial()
    this.lastCreated = newest(this.turns)[0]?.created ?? 0
  }

  get settings() { return this.preferences.get('owner') ?? defaults }
  get signal() { return this.channel.signal }

  async start() {
    // A crash may have happened between any two durable writes. Never replay
    // an unconfirmed side effect. Already submitted work is observed on read.
    await this.pruneContinuations()
    for (const row of newest(this.turns)) {
      if (observing.has(row.status)) this.previews.watch(row)
      if (row.status === 'routing') {
        await this.save({ ...row, status: 'choose', reason: 'restart' })
      }
    }
  }

  async close() {
    this.channel.abort()
    for (const job of this.jobs.values()) job.controller.abort()
    await Promise.allSettled([...this.jobs.values()].map(j => j.done))
    await this.syncing?.catch(() => {})
    await this.writes(() => {})
  }

  async idle() {
    await Promise.all([...this.jobs.values()].map(j => j.done))
  }

  async save(turn) {
    const previous = this.turns.get(turn.id)
    const updated = Math.max(this.now(), (previous?.updated ?? 0) + 1)
    const clean = turnSchema.parse(JSON.parse(JSON.stringify({ ...turn, updated })))
    await this.turns.put(clean.id, clean)
    if ((!clean.parts || clean.status === 'cancelled') && this.continuations.get(clean.id)) {
      await this.continuations.deleteMany([clean.id])
    }
    if (observing.has(clean.status)) this.previews.watch(clean)
    else if (previous) this.previews.release(previous)
    return clean
  }

  async pruneContinuations() {
    const retired = []
    for (const [id, sources] of this.continuations.entries()) {
      const row = this.turns.get(id)
      if (!row?.parts || row.status === 'cancelled') retired.push(id)
      else if (row.status === 'choose' && sources.some(key => !this.turns.get(key))) {
        await this.save({ ...row, status: 'cancelled', reason: 'stale', parts: undefined })
      }
    }
    if (retired.length) await this.continuations.deleteMany(retired)
  }

  async discard(rows) {
    for (const row of rows) await this.forgotten.put(row.id, this.now())
    await this.turns.deleteMany(rows.map(row => row.id))
    for (const row of rows) this.progress.delete(row.id)
    // Drop dependent previews so a cleared task cannot reappear or be resumed.
    if (rows.length) await this.pruneContinuations()
    if (this.forgotten.size > MAX_FORGOTTEN) {
      const stale = [...this.forgotten.entries()].sort((a, b) => b[1] - a[1]).slice(MAX_FORGOTTEN)
      await this.forgotten.deleteMany(stale.map(([id]) => id))
    }
  }

  async projects(fresh = false) {
    if (!fresh && this.cached && this.now() - this.cachedAt < 12_000) return this.cached
    const generation = this.generation = (this.generation ?? 0) + 1
    const all = await deadline(this.signal, 15_000, this.scan)
    if (generation === this.generation) {
      this.cached = all
      this.cachedAt = this.now()
      this.catalogVersion = randomUUID()
    }
    return all
  }

  async dispatch(input, access = () => true) {
    const cmd = parseCommand(input)
    this.signal.throwIfAborted()
    guard(access)
    switch (cmd.action) {
      case 'state': return this.state(cmd)
      case 'send':
      case 'summary':
      case 'choose': return this.accept(cmd, access)
      case 'split': return this.split(cmd.id, access)
      case 'stop': return this.stop(cmd.id, access)
      case 'recheck': {
        const row = this.turns.get(cmd.id)
        if (!row?.target?.session || row.status !== 'unknown') throw new RouterError('stale')
        await this.refresh(row, true)
        return { ok: true }
      }
      case 'register': {
        if (!isAbsolute(cmd.path)) throw new RouterError('invalidDirectory', 400)
        try {
          const workspace = await this.ctx.workspaceRegistry.create(cmd.path)
          this.cached = undefined
          return { project: workspace.id }
        } catch { throw new RouterError('invalidDirectory', 400) }
      }
      case 'settings': {
        const projects = await this.projects(true)
        return this.writes(async () => {
          guard(access)
          const preferences = normalizedSettings(cmd.preferences, projects, this.settings)
          await this.preferences.put('owner', preferences)
          return { preferences }
        })
      }
      case 'clear':
      case 'forget': return this.writes(async () => {
        guard(access)
        const rows = newest(this.turns).filter(row => terminal.has(row.status) &&
          (cmd.action === 'forget' ? row.id === cmd.id : row.created <= cmd.through))
        if (cmd.action === 'forget' && !rows.length) throw new RouterError('stale')
        await this.discard(rows)
        return { count: rows.length }
      })
    }
  }

  async state({ before, refresh, catalogVersion, known }) {
    await this.sync()
    const projects = await this.projects(refresh)
    const stamp = projects === this.cached ? this.catalogVersion : randomUUID()
    const all = newest(this.turns)
    const filtered = before ? all.filter(t => t.created < before) : all
    const page = filtered.slice(0, PAGE)
    const previous = new Map(known)
    // Keep outstanding requests reachable even after a long busy day. A
    // previously shown request can finish outside the newest history page.
    if (!before) page.push(...filtered.slice(PAGE).filter(t => !terminal.has(t.status) ||
      previous.has(t.id) && previous.get(t.id) !== t.updated))
    const updates = page.filter(t => observing.has(t.status) || previous.get(t.id) !== t.updated)
    return {
      ...(stamp === catalogVersion ? {} : { projects }), catalogVersion: stamp, preferences: this.settings,
      turns: updates.reverse().map(t => visible(t, this.progress.get(t.id), this.previews,
        this.turns, this.continuations.get(t.id))),
      ...(known ? { removed: [...previous.keys()].filter(id => !this.turns.get(id)) } : {}),
      hasMore: filtered.length > PAGE,
      before: filtered[PAGE - 1]?.created,
    }
  }

  async accept(cmd, access) {
    return this.writes(() => this.reserve(cmd, access))
  }

  async split(id, access) {
    const projects = await this.projects(true)
    return this.writes(async () => {
      guard(access)
      const plan = this.turns.get(id)
      if (plan?.status === 'done' && plan.reason === 'split') return { id, duplicate: true }
      if (plan?.status !== 'choose' || !plan.parts) throw new RouterError('stale')
      const targets = available(projects, this.settings)
      const missing = plan.parts.filter(p => !this.turns.get(p.id) && this.forgotten.get(p.id) === undefined)
      if (missing.some(p => !resolveTarget(targets, p.target))) throw new RouterError('stale')
      const rows = newest(this.turns)
      const sources = this.continuations.get(plan.id)
      if (plan.parts.every(part => part.text === plan.text) && sources?.length !== plan.parts.length) {
        throw new RouterError('stale')
      }
      if (sources) for (const part of missing) {
        const source = this.turns.get(sources[plan.parts.indexOf(part)])
        const changed = rows.some(t => (t.accepted ?? t.created) > plan.accepted && t.group !== plan.id &&
          (t.target?.session === part.target.session || t.status === 'routing'))
        if (this.settings.pin || changed || !resumable(source) || source.target.session !== part.target.session ||
            source.target.project !== part.target.project) throw new RouterError('stale')
      }
      const active = rows.filter(t => !terminal.has(t.status))
      if (active.length + missing.length > MAX_PENDING ||
          active.filter(t => t.status !== 'choose').length + missing.length > MAX_ACTIVE) {
        throw new RouterError('busy', 429)
      }
      // Store the immutable plan and stable child IDs before admitting any
      // part. A repeated click after a crash admits only unreserved children.
      await this.save({ ...plan, approved: true, reason: 'partial' })
      for (const part of missing) {
        const { project, session } = part.target
        await this.reserve({ action: 'send', id: part.id, group: id, text: part.text, target: { project, session } }, access)
      }
      await this.save({ ...plan, status: 'done', reason: 'split', approved: true })
      return { id }
    })
  }

  // Called under the write queue. Submission runs outside it.
  async reserve(cmd, access) {
    guard(access)
    const old = this.turns.get(cmd.id)
    const selecting = cmd.action === 'choose'
    const text = cmd.action === 'summary' ? '/status' : cmd.text
    if (this.forgotten.get(cmd.id) !== undefined) throw new RouterError('forgotten')
    if (selecting && (old?.status !== 'choose' || old.approved)) throw new RouterError('stale')
    if (!selecting && old) {
      if (old.text !== text) throw new RouterError('idConflict')
      return { id: cmd.id, duplicate: true }
    }
    const rows = newest(this.turns)
    if (!selecting && rows.filter(t => !terminal.has(t.status)).length >= MAX_PENDING) {
      throw new RouterError('busy', 429)
    }
    if (rows.filter(t => observing.has(t.status) || t.status === 'routing').length >= MAX_ACTIVE) {
      throw new RouterError('busy', 429)
    }
    if (rows.length >= KEEP) {
      const expired = rows.filter(t => terminal.has(t.status)).reverse().slice(0, rows.length - KEEP + 1)
      await this.discard(expired)
    }
    const created = this.lastCreated = Math.max(this.now(), this.lastCreated + 1)
    const row = await this.save({
      id: cmd.id, rpcId: randomUUID(), text: selecting ? old.text : text,
      created: old?.created ?? created, accepted: created, group: cmd.group, status: 'routing',
    })
    const job = { controller: new AbortController() }
    const signal = AbortSignal.any([this.signal, job.controller.signal])
    const revision = this.settings.revision
    this.jobs.set(row.id, job)
    job.done = this.submissions(() => this.submit(row, cmd.target, revision, access, signal))
      .catch(() => this.fail(row.id))
      .catch(() => { this.progress.set(row.id, { warning: 'storage' }) })
      .finally(() => { if (this.jobs.get(row.id) === job) this.jobs.delete(row.id) })
    return { id: row.id }
  }

  async fail(id) {
    await this.writes(async () => {
      const current = this.turns.get(id)
      if (current?.status === 'routing') await this.save({ ...current, status: 'choose', reason: 'unavailable' })
      // A rejection can occur after delivery. Reconcile against the receipt.
      if (current?.status === 'sending') await this.save({ ...current, status: 'sending', code: 'delivery' })
    })
  }

  async submit(row, direct, revision, access, signal) {
    const check = () => {
      signal.throwIfAborted()
      guard(access)
      if (this.settings.revision !== revision) throw new RouterError('settingsChanged')
    }
    const update = (patch, expected = 'routing', sources) => this.writes(async () => {
      const current = this.turns.get(row.id)
      if (current?.status !== expected) throw new RouterError('stale')
      if (expected === 'routing') check()
      if (sources) {
        if (sources.some(key => !resumable(this.turns.get(key)))) throw new RouterError('stale')
        await this.continuations.put(row.id, sources)
        check()
      }
      return this.save({ ...current, ...patch })
    })
    check()
    const all = await this.projects(true)
    const preferences = this.settings
    const projects = available(all, preferences)
    check()
    if (!direct && wantsSummary(row.text)) {
      const summary = await this.summarize(projects, signal)
      return update({ status: 'done', reason: 'summary', summary })
    }
    const context = newest(this.turns)
      .filter(t => (t.accepted ?? t.created) < row.accepted && t.status !== 'routing' && t.status !== 'cancelled')
      .sort((a, b) => (b.accepted ?? b.created) - (a.accepted ?? a.created))
    const recent = context.filter(t => t.target?.session && !['failed', 'unknown'].includes(t.status))
      .map(t => t.target)
    const previous = context[0]
    const unclearContext = Boolean(previous && (previous.group || previous.summary || previous.parts ||
      ['choose', 'failed', 'unknown'].includes(previous.status)))
    const disabled = all.filter(p => p.unavailable || preferences.excluded.includes(p.id))
      .map(p => ({ ...p, aliases: preferences.aliases.find(a => a.project === p.id)?.values ?? [] }))
    const blocked = projectMatches(row.text, disabled).length > 0
    const choice = direct ? { kind: 'route', reason: 'manual', target: direct } : await route({
      text: row.text, projects, recent, pin: preferences.pin, mode: preferences.mode, unclearContext,
      classify: this.classify, signal, blocked, tasks: previousTasks(this.turns, this.continuations, context),
    })
    check()
    if (choice.kind === 'choose') {
      const split = choice.parts ?? (choice.reason === 'multiple' && !blocked
        ? await splitPlan(row.text, projects, recent) : undefined)
      const parts = split?.map(p => ({ id: randomUUID(), text: p.text, target: labelTarget(p.selected) }))
      const sources = choice.parts?.map(p => p.source)
      return update({ status: 'choose', reason: choice.reason, candidates: choice.candidates,
        suggested: choice.suggested, parts }, 'routing', sources)
    }
    const resolve = async target => {
      const current = resolveTarget(available(await this.projects(true), this.settings), target)
      check()
      return current
    }
    let selected = await resolve(choice.target)
    if (!selected) return update({ status: 'choose', reason: 'stale' })
    if (!selected.session) {
      const { project } = selected
      const request = project.registered ? { workspaceId: project.id } : { cwd: project.path }
      const { sessionId } = await this.ctx.sessionController.create(request)
      selected = await resolve({ project: project.id, session: sessionId })
      if (!selected) return update({ status: 'choose', reason: 'stale' })
    }
    const target = labelTarget(selected)
    const sessionId = target.session
    const status = await this.ctx.sessionController.state({ sessionId }, signal)
    const sending = await update({
      target, reason: choice.reason, status: 'sending', floor: Math.max(0, status.cursor + 1),
    })
    // The intent is durable before the only call that can enqueue a prompt.
    // Re-check registry membership at the last synchronous boundary as well.
    check()
    const registry = this.ctx.workspaceRegistry
    if (registry.archivedSessionIds.includes(sessionId) ||
        selected.project.registered && !registry.get(target.project)?.sessionIds.includes(sessionId)) {
      return update({ status: 'choose', reason: 'stale', target: undefined, floor: undefined }, 'sending')
    }
    const result = await this.ctx.sessionController.prompt({
      sessionId, requestId: sending.rpcId, mode: 'queue',
      content: [{ type: 'text', text: row.text }],
    }, signal)
    if (!result?.accepted) throw new RouterError('delivery')
    this.cached = undefined
    await update({ status: 'queued', code: undefined }, 'sending')
  }

  async summarize(projects, signal) {
    return pool(projects, 3, async p => {
      const latest = p.sessions.find(s => !s.blank) ?? p.sessions[0]
      const item = {
        project: p.id, title: p.title, session: latest?.id ?? null, sessionTitle: latest?.title ?? '',
        running: p.sessions.filter(s => s.running).length, total: p.sessions.length,
        updatedAt: latest?.updatedAt ?? 0, text: '', unavailable: false,
      }
      if (latest && !latest.blank) {
        try {
          item.text = await deadline(signal, 5000, stop => withCut(this.ctx, latest.id, stop,
            cut => latestReply(cut, stop)))
        } catch { item.unavailable = true }
      }
      signal.throwIfAborted()
      return item
    })
  }

  async sync() {
    if (this.syncing) return this.syncing
    const pending = newest(this.turns).filter(t => observing.has(t.status) && !this.jobs.has(t.id))
    if (pending.length) {
      this.syncing = pool(pending, 4, row => this.refresh(row))
        .finally(() => { this.syncing = undefined })
      return this.syncing
    }
  }

  async refresh(row, recheck = false) {
    const previous = this.progress.get(row.id)
    let result
    try {
      result = await deadline(this.signal, 8000, signal => observe(this.ctx, row, signal, previous?.hit))
    } catch {
      if (this.signal.aborted) return
      result = { status: 'unconfirmed', warning: 'offline' }
    }
    await this.writes(async () => {
      const current = this.turns.get(row.id)
      if (!current || current.status !== row.status || current.updated !== row.updated) return
      if (result.status === 'unconfirmed') {
        // Inbox claim and user/message append need not be simultaneous.
        const since = previous?.since ?? this.now()
        this.progress.set(row.id, { since, warning: result.warning ?? 'checking' })
        if (recheck || row.code === 'delivery' || this.now() - since > 15_000) {
          await this.save({ ...current, status: 'unknown', code: 'unconfirmed' })
          this.progress.delete(row.id)
        }
        return
      }
      const { status, hit, pending, code } = result
      if (terminal.has(status)) {
        await this.save({
          ...current, status, code, reply: hit.reply, truncated: hit.truncated,
          shared: hit.shared, pending: undefined,
        })
        this.cached = undefined
        this.progress.delete(row.id)
        return
      }
      this.progress.set(row.id, { hit })
      const next = current.status === 'stopping' && status === 'running' ? 'stopping' : status
      if (next !== current.status || current.pending !== pending || current.code) {
        await this.save({ ...current, status: next, pending, code: undefined })
      }
    })
  }

  async stop(id, access) {
    const row = this.turns.get(id)
    if (!row || terminal.has(row.status)) throw new RouterError('stale')
    if (row.status === 'routing' || row.status === 'choose') {
      return this.writes(async () => {
        guard(access)
        const current = this.turns.get(id)
        if (!current || !['routing', 'choose'].includes(current.status)) throw new RouterError('stale')
        this.jobs.get(id)?.controller.abort()
        await this.save({ ...current, status: 'cancelled' })
        return { ok: true }
      })
    }
    if (row.status === 'sending' || row.status === 'stopping') throw new RouterError('busy')
    guard(access)
    const status = await stopOwned(this.ctx, row, this.signal, access).catch(() => undefined)
    if (!status) throw new RouterError('cannotStop')
    return this.writes(async () => {
      const current = this.turns.get(id)
      if (current && observing.has(current.status)) {
        await this.save({ ...current, status, pending: undefined })
        this.progress.delete(id)
      }
      return { ok: true }
    })
  }
}
