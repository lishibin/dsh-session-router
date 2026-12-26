import { createHash } from './platform.js'
import { basename, isAbsolute, normalize } from './platform.js'
import { realpath, stat } from './platform.js'

export function compact(value, max = 120) {
  return String(value ?? '').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, max)
}

export function fold(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().trim()
}

function ungroupedId(cwd) {
  return 'cwd-' + createHash('sha256').update(cwd).digest('hex').slice(0, 32)
}

export async function directoryAvailable(path) {
  try {
    return isAbsolute(path) && await realpath(path) === path && (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

export async function pool(items, limit, work) {
  const results = []
  let next = 0
  async function worker() {
    while (next < items.length) {
      const i = next++
      results[i] = await work(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

// The model and browser submit identifiers only. All executable paths and
// membership decisions originate in the current DSH registry and session list.
export async function catalog(ctx, signal, checkDirectory = directoryAvailable) {
  const { items } = await ctx.sessionController.list({}, signal)
  const registry = ctx.workspaceRegistry
  const archived = new Set(registry.archivedSessionIds)
  const byId = new Map()
  const byPath = new Map()
  const owner = new Map()
  for (const workspace of registry.list()) {
    const { id, path, title, sessionIds } = workspace
    if (!id || !path) continue
    const project = {
      id, path, title: compact(title) || basename(path) || path,
      registered: true, sessions: [], unavailable: false,
    }
    byId.set(id, project)
    byPath.set(path, project)
    for (const sessionId of sessionIds) owner.set(sessionId, project)
  }
  for (const row of items) {
    if (row.parentSessionId || row.origin === 'subagent' || archived.has(row.sessionId)
        || row.formatStatus === 'migration-required' || !row.sessionId) continue
    const path = row.cwd && isAbsolute(row.cwd) ? normalize(row.cwd) : undefined
    let project = owner.get(row.sessionId)
    if (!project) {
      if (!path || byPath.get(path)?.registered) continue
      project = byPath.get(path)
      if (!project) {
        project = {
          id: ungroupedId(path), path, title: compact(basename(path) || path),
          registered: false, sessions: [], unavailable: false,
        }
        byPath.set(path, project)
        byId.set(project.id, project)
      }
    }
    // Attached Session membership is canonicalized by Harness. A moved or
    // replaced directory is checked again immediately before admission.
    const title = compact(row.projections?.values?.title || row.title)
    project.sessions.push({
      id: row.sessionId, title, blank: Boolean(row.blank), running: Boolean(row.running),
      updatedAt: Number(row.updatedAt) || 0,
    })
  }
  return pool([...byId.values()], 8, async project => {
    signal?.throwIfAborted()
    project.unavailable = !await checkDirectory(project.path)
    project.sessions.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))
    return project
  })
}

export function available(projects, preferences) {
  const disabled = new Set(preferences.excluded)
  return projects.filter(p => !p.unavailable && !disabled.has(p.id)).map(p => ({
    ...p, aliases: preferences.aliases.find(row => row.project === p.id)?.values ?? [],
  }))
}

export function resolveTarget(projects, target) {
  if (!target) return
  const project = projects.find(p => p.id === target.project && !p.unavailable)
  if (!project) return
  if (target.session === null) return { project, session: null }
  const session = project.sessions.find(s => s.id === target.session)
  if (session) return { project, session }
}

export function labelTarget({ project, session }) {
  return {
    project: project.id, session: session?.id ?? null,
    projectTitle: project.title, sessionTitle: session?.title || '',
  }
}
