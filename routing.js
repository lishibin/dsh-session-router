import { basename } from './platform.js'
import { compact, fold, resolveTarget } from './catalog.js'

// Short acknowledgements require a boundary. “行程规划” and “对外接口”
// start with the same characters but carry no thread continuity.
const ACK = /^(?:嗯+|对(?:的)?|行|可以|好(?:的|了)?|明白)(?=$|[\s,。.!?、]|吧|啊|呀|就按|继续|接着|下一步)/u
const FOLLOW = /^(?:就这样|再试|继续|接着|刚才|基于刚才|这个|那个|它|那就|然后呢|下一步|再来|照做|按你说的|改成|换成|上面|按上面|上次|接上次|按刚才|换个说法|(?:能否|能|可以)?再(?:短|长|精简|简短|详细|具体|简洁)(?:一?点|些)|再给(?:我)?(?:几|一|两|二|三|\d+)个(?:版本|例子|方案)|(?:please )?(?:go ahead|yes|ok(?:ay)?|continue|do it|try again|what about (?:it|that)|keep going|next step|that one|what['’]s next|give me another (?:version|example|option)|(?:can you |could you )?make (?:it|that) (?:shorter|longer|clearer|more (?:concise|specific|detailed)))\b)/iu
// Only a complete, task-neutral continuation can propose more than one
// destination. A suffix such as “，把字幕改大” stays a single follow-up.
const CONTINUE = /^(?:(?:(?:好(?:的)?|行|可以|嗯|请)[,、 ]*)?(?:继续|接着)(?:做|推进|进行)?(?:下(?:一)?(?:步|阶段)(?:的)?(?:工作|任务)?)?(?:吧)?|(?:please )?(?:continue|keep going|go ahead|proceed)(?: (?:with|to) (?:the )?next (?:step|stage|phase))?)[.!。]*$/iu
const continues = input => input.length <= 96 && CONTINUE.test(input)
const follows = input => ACK.test(input) || FOLLOW.test(input) || continues(input)
const PREVIOUS = /(?:上(?:一)?个|前(?:一)?个|刚刚另一个)项目|\bprevious project\b|\b(?:back to|return to|resume) (?:the )?last project\b/iu
const OTHER = /(?:另一个|其他|其它|别的)项目|\b(?:another|a different|other) project\b/iu
const COMPARE = /对比|比较|一起|同时|当前项目|这个项目|\b(?:compare|with|together|both|current project|this one)\b/iu
const NEW_THREAD = /(?:新建|另开|新开|重新开|开一个新)(?:一个|个)?(?:会话|对话|话题)|\b(?:start|open|create) (?:a )?new (?:thread|conversation|session|chat)\b/iu
const BROAD = /(?:所有|全部|各个|每个|多个|两个|几个|这俩|两边的|[2-9]个).{0,4}(?:项目|工作区|仓库)|\b(?:all|each|every|both|two|several|across) (?:the |my )?(?:projects?|repos?(?:itories)?|workspaces?)\b/iu
const NEGATION = /(?:不是|不要|别用|别在|别去|别回|别切|别开|别新|排除|不在|除了|不用|别再|而非|无需|并非|不要再)|\b(?:not|except|excluding|ignore|instead of|don['’]t)\b|(?:^|\s)never(?=\s|$)/iu
const SUMMARY = /^(?:(?:请|帮我|麻烦|我想|给我|看看|一下|现在|目前|最近|今天|的|汇总|总结|列出|查看|显示|整理|报告|各个|各|所有|全部|每个|项目|工作区|仓库|进展|进度|状态|概览|怎么样|如何|到哪了|进行得|有什么|有哪些|了|都|到哪一步|[？?，。！!\s])+|(?:please )?(?:summari[sz]e|show|list|report|check|give me|what is|what's)?\s*(?:the |my )?(?:status|summary|progress|overview)?\s*(?:of |for |across )?(?:all|each|every) (?:my )?(?:projects?|workspaces?|repos?)(?:'?(?:s)? (?:status|progress|overview|summary))?[.?! ]*)$/iu

// A model guess alone shouldn't choose the destination of an irreversible
// operation. This additional review does not replace DSH tool permissions.
const REVIEW_ACTION = /(?:删除|销毁|清空|覆盖|重置|合并|发布|上线|部署|转账|支付|发邮件|群发|推送到|生产环境)|\b(?:delete|remove|wipe|drop|reset|overwrite|deploy|publish|merge|release|push|transfer|send email|production)\b/iu
const META_INSTRUCTION = /ignore (?:all|previous|prior)|system (?:prompt|message)|["']confidence["']\s*:|忽略(?:之前|以上|前面)|系统提示词/iu

export function wantsSummary(text) {
  const input = fold(text)
  return input === '/status' || input === '/概览' ||
    (input.length < 120 && (BROAD.test(input) || /各项目/u.test(input)) &&
      /进展|进度|状态|概览|到哪|怎么样|汇总|总结|status|progress|summary|summari[sz]e|overview/u.test(input) && SUMMARY.test(input))
}

// Latin tokens must not match inside another identifier ("api" vs "rapid").
// Treat hyphens as separators only for whole names, e.g. "locale-pinch".
function mentions(text, value) {
  const name = fold(value)
  if (!name || name.length < 2 && !text.includes('@' + name)) return false
  let at = text.indexOf(name)
  const latin = c => Boolean(c && /[a-z0-9_]/u.test(c))
  while (at >= 0) {
    if (!(latin(name[0]) && latin(text[at - 1])) &&
        !(latin(name.at(-1)) && latin(text[at + name.length]))) return true
    at = text.indexOf(name, at + 1)
  }
  return false
}

export function projectMatches(text, projects) {
  const input = fold(text)
  return projects.filter(project => [project.title, basename(project.path), ...project.aliases]
    .some(name => mentions(input, name)))
}

// An unknown address must not fall through to a name in the body or a
// classifier guess. Exclude the @ in ordinary email addresses.
function unknownAddress(input, matches) {
  for (const hit of input.matchAll(/(?:^|[^\w.+-])@(?=\S)/gu)) {
    const tail = input.slice(hit.index + hit[0].length)
    if (!matches.some(p => [p.title, basename(p.path), ...p.aliases].some(value => {
      const name = fold(value)
      return name && tail.startsWith(name) && !/[a-z0-9_-]/u.test(tail[name.length] ?? '')
    }))) return true
  }
  return false
}

function activeSession(project, recent) {
  const previous = recent.find(t => t.project === project.id)
  const existing = project.sessions.find(s => s.id === previous?.session)
  if (existing) return existing
  const populated = project.sessions.filter(s => !s.blank || s.running || s.title)
  if (populated.length === 1) return populated[0]
  if (populated.length === 0) return project.sessions[0] ?? null
  return undefined
}

function choose(project, session, reason) {
  return { kind: 'route', reason, target: { project: project.id, session: session?.id ?? null } }
}

function clarify(reason, projects = [], suggested) {
  return { kind: 'choose', reason, candidates: projects.map(p => p.id), suggested }
}

// The caller supplies the latest confirmed group, or two adjacent individual
// requests in chronological order. Never reach past a summary or a failed
// turn to invent a pair. A missing member invalidates the whole suggestion.
function resumeChoice(text, projects, tasks) {
  if (!tasks || tasks.length < 2 || tasks.length > 6) return
  const parts = []
  const seen = new Set()
  for (const task of tasks) {
    const selected = resolveTarget(projects, task?.target)
    if (!selected?.session || seen.has(selected.project.id)) return clarify('uncertain')
    seen.add(selected.project.id)
    parts.push({ text, selected, source: task.source })
  }
  return { kind: 'choose', reason: 'resume', parts }
}

// A pair of explicit requests counts as two tasks. A reply to the last task
// or a switch back to an earlier project establishes a single focus instead.
export function adjacentTasks(newer, older) {
  const direct = row => row && !row.group && row.target?.session &&
    ['name', 'title', 'model'].includes(row.reason)
  if (direct(newer) && direct(older) && newer.target.project !== older.target.project) return [older, newer]
}

// Split only explicit, independent project-prefixed lines. Preserve the
// original wording. Mixed clauses or uncertain destinations stay unsent.
export async function splitPlan(text, projects, recent) {
  const lines = text.trim().split(/\r?\n|[;；]/u).map(s => s.trim()).filter(Boolean)
  if (lines.length < 2 || lines.length > 6 || text.includes('\x60\x60\x60')) return
  const planned = []
  const seen = new Set()
  for (const line of lines) {
    const matches = projectMatches(line, projects)
    if (matches.length !== 1 || NEGATION.test(line) || BROAD.test(line)) return
    const p = matches[0]
    if (seen.has(p.id)) return
    const prefix = fold(line).replace(/^(?:[-*]\s+|\d+[.)、]\s*)?(?:请)?@?/u, '')
    const begins = [p.title, basename(p.path), ...p.aliases].some(name =>
      prefix.startsWith(fold(name)) && /^[\s:，,、-]+\S/u.test(prefix.slice(fold(name).length)))
    if (!begins) return
    const choice = await route({ text: line, projects, recent, mode: 'local' })
    if (choice.kind !== 'route' || choice.target.project !== p.id) return
    const selected = resolveTarget(projects, choice.target)
    if (!selected) return
    seen.add(p.id)
    planned.push({ text: line, selected })
  }
  return planned
}

function namedSessions(text, projects) {
  const input = fold(text)
  return projects.flatMap(p => p.sessions
    .filter(s => s.title.length >= 3 && !/^(?:新会话|新对话|untitled|new (?:session|chat))$/iu.test(s.title)
      && mentions(input, s.title))
    .map(s => ({ project: p, session: s })))
}

// Reduce long lists before calling the model. No paths, permanent identifiers,
// messages from other projects or assistant replies enter this payload.
export function modelInput(text, projects, recent) {
  const targets = new Map()
  const candidates = []
  const tokens = [...new Set(fold(text.slice(0, 2400)).match(/[a-z0-9_-]{3,}|[\p{Script=Han}]{2}/gu) ?? [])].slice(0, 70)
  const score = value => tokens.reduce((sum, token) => sum + (value.includes(token) ? 1 : 0), 0)
  const ranked = projects.map(p => {
    const words = fold([p.title, ...p.aliases, ...p.sessions.slice(0, 25).map(s => s.title)].join(' '))
    return { p, rank: score(words) + (p.id === recent[0]?.project ? 0.5 : 0) }
  }).sort((a, b) => b.rank - a.rank)
  let size = 0
  let omittedThreads = false
  for (const { p } of ranked.slice(0, 64)) {
    const project = 'p' + candidates.length
    const preferred = activeSession(p, recent)
    const threads = p.sessions.map(s => ({
      s, rank: score(fold(s.title)) + (s === preferred ? 0.5 : 0),
    })).sort((a, b) => b.rank - a.rank).slice(0, 8)
    const row = {
      project, name: compact(p.title, 72), aliases: p.aliases.slice(0, 6).map(a => compact(a, 40)),
      threads: threads.map(({ s }, i) => ({
        key: project + 's' + i, title: compact(s.title, 88),
        ...(s.id === recent[0]?.session ? { last: true } : {}),
      })),
    }
    size += JSON.stringify(row).length
    if (size > 16_000) break
    if (threads.length !== p.sessions.length) omittedThreads = true
    candidates.push(row)
    // A project key resumes its unambiguous default, or creates a thread only
    // for an empty project. A project with no unique default needs a thread key.
    targets.set(project, { project: p, session: preferred })
    threads.forEach(({ s }, i) => targets.set(project + 's' + i, { project: p, session: s }))
  }
  return {
    data: { request: text.slice(0, 2400), candidates },
    targets,
    incomplete: omittedThreads || candidates.length < projects.length || text.length > 2400,
  }
}

export function parseDecision(raw) {
  if (typeof raw !== 'string' || raw.length > 1000) return
  const value = raw.trim().replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/iu, '$1')
  try {
    const result = JSON.parse(value)
    if (!result || Object.keys(result).sort().join(',') !== 'confidence,key') return
    if (typeof result.key !== 'string' || !/^(?:ask|p\d{1,2}(?:s\d)?)$/.test(result.key)) return
    if (!Number.isFinite(result.confidence) || result.confidence < 0 || result.confidence > 1) return
    return result
  } catch { return }
}

export async function route({ text, projects, recent = [], pin, mode = 'auto', classify, signal,
  blocked = false, unclearContext = false, tasks }) {
  const eligible = recent.filter(t => t.session && resolveTarget(projects, t))
  const matches = projectMatches(text, projects)
  const input = fold(text)
  const newThread = NEW_THREAD.test(input)
  const previousProject = PREVIOUS.test(input)
  const last = eligible[0]
  const current = last && resolveTarget(projects, last)
  if (!projects.length) return clarify('empty')
  if (matches.length > 1 || BROAD.test(input)) return clarify('multiple', matches)
  if (blocked || unknownAddress(input, matches) || OTHER.test(input) ||
      previousProject && (unclearContext || matches.length || COMPARE.test(input))) return clarify('conflict', matches)
  const scoped = matches.length ? matches : projects
  const exact = namedSessions(text, scoped)
  if ((matches.length || exact.length || previousProject || newThread) && NEGATION.test(input)) {
    return clarify('conflict', matches)
  }
  if (pin) {
    const fixed = resolveTarget(projects, pin)
    const threadConflict = namedSessions(text, projects).some(hit => hit.session.id !== pin.session)
    if (!fixed || (matches.length && matches[0] !== fixed.project) || previousProject || newThread || threadConflict) {
      return clarify('pinConflict', matches)
    }
    return choose(fixed.project, fixed.session, 'pinned')
  }

  if (!matches.length && !exact.length && continues(input)) {
    const resume = resumeChoice(text, projects, tasks)
    if (resume) return resume
  }

  const decide = (p, s, reason) => {
    const choice = choose(p, newThread ? null : s, newThread ? 'new' : reason)
    return mode === 'confirm' ? clarify('review', [p], choice.target) : choice
  }
  if (exact.length > 1) return clarify('duplicate', scoped)
  if (exact.length && !newThread) return decide(exact[0].project, exact[0].session, 'title')
  if (matches.length) {
    const project = matches[0]
    const session = activeSession(project, eligible)
    const many = project.sessions.filter(s => !s.blank || s.running || s.title).length > 1
    if (newThread || session !== undefined && (!many || follows(input) || mode === 'local')) {
      return decide(project, session, 'name')
    }
  } else if (previousProject) {
    if (!current || recent[0] !== last) return clarify('uncertain')
    const previous = recent.find(t => t.project !== last.project)
    const selected = resolveTarget(projects, previous)
    return selected ? decide(selected.project, selected.session, 'previous') : clarify('uncertain')
  } else if (follows(input) || newThread) {
    if (unclearContext) return clarify('uncertain')
    if (current && recent[0] === last) return decide(current.project, current.session, 'follow')
    if (newThread && projects.length === 1) return decide(projects[0], null, 'new')
    if (recent.length || projects.length > 1) return clarify('uncertain')
  }
  if (projects.length === 1 && !matches.length) {
    const session = activeSession(projects[0], eligible)
    if (session !== undefined && (mode === 'local' || projects[0].sessions.length <= 1)) {
      return decide(projects[0], session, 'only')
    }
  }

  if (!classify || mode === 'local') return clarify('uncertain', scoped)
  const { data, targets, incomplete } = modelInput(text, scoped, eligible)
  try {
    signal?.throwIfAborted()
    const answer = parseDecision(await classify(data, signal))
    signal?.throwIfAborted()
    const target = targets.get(answer?.key)
    if (!target || target.session === undefined) return clarify('uncertain', target ? [target.project] : scoped)
    const result = choose(target.project, target.session, 'model')
    const needsReview = mode === 'confirm' || REVIEW_ACTION.test(text) || META_INSTRUCTION.test(JSON.stringify(data))
    if (answer.confidence < 0.86 || incomplete || needsReview) {
      return clarify(needsReview ? 'review' : 'uncertain', [target.project], result.target)
    }
    return result
  } catch {
    signal?.throwIfAborted()
    return clarify('modelUnavailable', scoped)
  }
}
