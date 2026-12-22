import { el, icon, button, nameButton } from './format.js'
import { dialogs } from './dialogs.js'
import { active, render } from './turn.js'
import { t } from './messages.js'

const $ = id => document.getElementById(id)

function requestId() {
  if (crypto.randomUUID) return crypto.randomUUID()
  // getRandomValues also works for a Harness instance on an HTTP LAN.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}
const input = $('input')
const scroll = $('timeline')
const records = new Map()
const cards = new Map()
const state = {
  projects: [], preferences: { excluded: [], mode: 'auto', pin: null, revision: 0 },
}
let selection = null
let pending = new Set()
const outbox = new Map()
let outgoing = Promise.resolve()
let localTimestamp = 0
let notification
let ready = false
let timer
let version = 0
let cursor
let older = false
let userScrolled = false
const busy = new Set()
const rows = () => [
  ...[...records.values()].sort((a, b) => a.created - b.created),
  ...outbox.values(),
]
const available = () => state.projects.filter(p => !p.unavailable && !state.preferences.excluded.includes(p.id))
const jump = () => {
  userScrolled = false
  scroll.scrollTop = scroll.scrollHeight
  $('latest').hidden = true
}

function targetName(target, full = false) {
  if (!target) return
  const p = available().find(p => p.id === target.project)
  if (!p) return
  const s = p.sessions.find(s => s.id === target.session)
  if (target.session && !s) return
  return p.title + (full || !s ? ' · ' + (s ? s.title || t('untitled') : t('new')) : '')
}

function notice(key) {
  const area = $('sheet').open ? $('dialog-error') : $('notice')
  clearTimeout(notification)
  area.textContent = t(key)
  area.hidden = false
  notification = setTimeout(() => { area.hidden = true }, 4800)
}

async function request(command) {
  const response = await fetch('./api', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Session-Router': '1' },
    body: JSON.stringify(command), signal: AbortSignal.timeout(30_000),
  })
  if ([401, 403].includes(response.status)) throw new Error('unauthorized')
  const data = await response.json()
  if (!response.ok) throw new Error(data.error)
  return data
}

function schedule(ms) {
  clearTimeout(timer)
  if (document.visibilityState !== 'hidden') timer = setTimeout(() => refresh(), ms)
}

async function refresh(force = false) {
  clearTimeout(timer)
  const requestId = ++version
  try {
    const data = await request({
      action: 'state', refresh: force, catalogVersion: state.catalogVersion,
      known: ready ? [...records.values()].map(row => [row.id, row.updated]).slice(-520) : undefined,
    })
    if (requestId !== version) return
    Object.assign(state, data)
    for (const row of data.turns) {
      records.set(row.id, row)
      outbox.delete(row.id)
    }
    if (!older) {
      cursor = data.before
      $('earlier').hidden = !data.hasMore
    }
    for (const id of data.removed ?? []) records.delete(id)
    ready = true
    $('offline').hidden = true
    repaint()
    schedule(rows().some(r => active(r) && !['choose', 'unsent'].includes(r.status)) ? 900 : 9000)
  } catch (error) {
    if (requestId !== version) return
    if (error instanceof TypeError && !/fetch/i.test(error.message)) console.error('One Chat could not render this page')
    const warning = $('offline')
    warning.hidden = false
    warning.replaceChildren(el('span', '', t(error.message === 'unauthorized' ? 'unauthorized' : 'offline')),
      button('refresh', 'redo', () => refresh(true)))
    schedule(5500)
  }
}

async function run(cmd) {
  const key = cmd.action + (cmd.id || '')
  if (busy.has(key)) return false
  busy.add(key)
  try {
    const result = await request(cmd)
    if (cmd.action === 'clear') {
      for (const [id, row] of records) if (!active(row) && row.created <= cmd.through) records.delete(id)
    }
    if (cmd.action === 'forget') records.delete(cmd.id)
    if (cmd.action === 'settings') {
      state.preferences = result.preferences
      if (selection && !targetName(selection)) selection = null
    }
    if (cmd.action === 'send' || cmd.action === 'summary') userScrolled = false
    await refresh(true)
    return true
  } catch (error) {
    const uncertain = cmd.action === 'send' && (error.name !== 'Error' || error.message === 'unavailable')
    notice(uncertain ? 'offlineSend' : error.message)
    await refresh(true)
    return false
  } finally { busy.delete(key) }
}

function select(target) {
  if (target && !targetName(target)) return notice('stale')
  selection = target
  renderTools()
  input.focus()
}
async function settings(preferences) {
  const saved = await run({ action: 'settings', preferences })
  if (saved) notice('saved')
  return saved
}
async function pin(target) {
  const saved = await settings({ ...state.preferences, pin: target })
  if (saved) select(null)
  return saved
}
function edit(row) {
  if (input.value.trim()) {
    input.focus()
    return
  }
  input.value = row.text
  resize()
  if (row.address) select(row.address)
  else if (row.target) select({ project: row.target.project, session: row.target.session })
  input.focus()
}
function review(row) {
  const event = new CustomEvent('router-review', {
    detail: { id: row.target.session, title: row.target.projectTitle + ' · ' + t('waiting') },
    cancelable: true,
  })
  if (document.dispatchEvent(event)) notice('noNative')
}

const app = {
  run, settings, select, edit, review, notice, pin, available, rows, targetName,
  resend: row => queue(row),
  dismiss: row => { outbox.delete(row.id); repaint() },
  data: () => state, selection: () => selection,
}
app.dialogs = dialogs(app)

function renderTools() {
  const pref = state.preferences
  const target = selection ?? pref.pin
  const projects = available()
  nameButton($('projects'), 'projects', 'folder')
  $('projects').append(el('small', '', '' + projects.length))
  const control = $('target')
  control.replaceChildren(icon(selection ? 'folder' : pref.pin ? 'pin' : 'route'),
    el('span', '', target ? targetName(target, true) || t('stale') : t(pref.mode)), icon('chevron', 14))
  control.classList.toggle('selected', Boolean(target))
  control.title = control.ariaLabel = control.textContent
  $('unpin').hidden = !target
  nameButton($('unpin'), selection ? 'cancel' : 'unpin', 'close', false)
  const privacy = $('privacy')
  privacy.replaceChildren(document.createTextNode(t(pref.mode === 'local' ? 'private' : 'privacy')))
  $('overview').disabled = !ready || !projects.length || busy.has('summary')
  const running = rows().filter(active)
  const attention = running.filter(r => ['waiting', 'choose'].includes(r.status) || pending.has(r.target?.session))
  const activity = $('activity')
  activity.hidden = !running.length
  if (running.length) {
    const list = attention.length ? attention : running
    activity.replaceChildren(el('i', attention.length ? 'attention' : 'spinner'),
      el('span', '', list.length + ' ' + t(attention.length ? 'pending' : 'active')))
    activity.onclick = () => $('turn-' + list[0].id)?.scrollIntoView({ block: 'center' })
  }
  resize()
}

function welcome() {
  const root = $('welcome')
  root.hidden = records.size + outbox.size > 0 || !ready
  document.body.classList.toggle('home', !root.hidden)
  if (root.hidden) return
  const projects = available()
  const mark = el('div', 'mark', icon('mark', 27))
  root.replaceChildren(mark, el('h2', '', t('headline')), el('p', '', t(projects.length ? 'welcome' : 'empty')))
  if (!projects.length) root.append(button('add', 'plus', app.dialogs.register, 'primary'))
  else {
    const actions = el('div', 'starters')
    actions.append(button('summary', 'summary', overview, 'pill'),
      button('chooseThread', 'thread', () => app.dialogs.picker(), 'pill'))
    root.append(actions)
  }
}

function repaint() {
  const keepBottom = !userScrolled
  const anchor = userScrolled && [...$('messages').children].find(n => n.getBoundingClientRect().bottom > scroll.getBoundingClientRect().top)
  const oldTop = anchor && anchor.getBoundingClientRect().top
  welcome()
  const box = $('messages')
  for (const [id, card] of cards) {
    if (!records.has(id) && !outbox.has(id)) { card.node.remove(); cards.delete(id) }
  }
  let before = box.firstElementChild
  for (const row of rows()) {
    const isPending = pending.has(row.target?.session)
    const signature = [row.updated, row.status, row.step, row.preview, row.streaming, row.warning, isPending,
      state.preferences.revision, row.status === 'choose' ? state.projects.map(p => p.id + p.sessions.length).join() : ''].join('|')
    let card = cards.get(row.id)
    if (card?.signature !== signature) {
      const node = render(row, app, isPending)
      if (card?.node === before) before = node
      card?.node.replaceWith(node)
      card = { signature, node }
      cards.set(row.id, card)
    }
    if (before !== card.node) box.insertBefore(card.node, before)
    before = card.node.nextElementSibling
  }
  renderTools()
  if (keepBottom) jump()
  else if (anchor) {
    const next = $(anchor.id)
    if (next) scroll.scrollTop += next.getBoundingClientRect().top - oldTop
  }
}

function resize() {
  const wanted = Math.max(2, Math.min(8, input.value.split('\n').length))
  input.rows = wanted
  if (input.scrollHeight > input.clientHeight + 2 && wanted < 8) {
    input.rows = Math.min(8, Math.max(wanted, Math.ceil(input.scrollHeight / 24)))
  }
  $('send').disabled = !ready || outbox.size >= 12 || !input.value.trim() || !available().length
}
function queue(row) {
  // Release the editor immediately. Keep the same UUID on manual retries
  // and serialize admission so a fast follow-up sees its predecessor.
  if (row.status === 'posting') return
  row.status = 'posting'
  outbox.set(row.id, row)
  userScrolled = false
  repaint()
  outgoing = outgoing.then(async () => {
    if (!outbox.has(row.id)) return
    if (state.preferences.revision !== row.revision) {
      row.status = 'unsent'
      row.warning = 'settingsChanged'
      repaint()
      return
    }
    const ok = await run({ action: 'send', id: row.id, text: row.text, target: row.address })
    if (!outbox.has(row.id)) return
    row.status = ok ? 'checking' : 'unsent'
    repaint()
    schedule(900)
  }).catch(() => {
    row.status = 'unsent'
    repaint()
  })
}
function submit() {
  if ($('send').disabled || !input.value.trim()) return
  if (selection && !targetName(selection)) return notice('stale')
  const created = localTimestamp = Math.max(Date.now(), localTimestamp + 1)
  const row = {
    id: requestId(), text: input.value, address: selection ?? undefined,
    local: true, created, updated: created, revision: state.preferences.revision,
  }
  input.value = ''
  selection = null
  queue(row)
  input.focus()
}
async function overview() {
  if ($('overview').disabled) return
  $('overview').disabled = true
  try { await run({ action: 'summary', id: requestId() }) }
  finally { renderTools() }
}

document.title = $('title').textContent = t('title')
input.placeholder = t('input')
input.ariaLabel = t('input')
input.oninput = resize
input.onkeydown = e => {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || e.shiftKey || e.altKey) return
  if (matchMedia('(pointer: coarse)').matches && !e.ctrlKey && !e.metaKey) return
  e.preventDefault()
  submit()
}
$('composer').onsubmit = e => { e.preventDefault(); submit() }
$('projects').onclick = () => app.dialogs.projects()
$('target').onclick = () => app.dialogs.picker()
$('unpin').onclick = () => selection ? select(null) : pin(null)
nameButton($('settings'), 'personal', 'settings', false).onclick = () => app.dialogs.preferences()
nameButton($('send'), 'send', 'arrow', false)
nameButton($('overview'), 'overview', 'summary').onclick = overview
nameButton($('latest'), 'latest', 'down', false).onclick = jump
nameButton($('earlier'), 'earlier', null).onclick = async () => {
  if (!cursor) return
  $('earlier').disabled = true
  try {
    const data = await request({ action: 'state', before: cursor })
    older = true
    userScrolled = true
    cursor = data.before
    for (const row of data.turns) if ((records.get(row.id)?.updated ?? 0) <= row.updated) records.set(row.id, row)
    repaint()
    $('earlier').hidden = !data.hasMore
  } catch (error) { notice(error.message) }
  finally { $('earlier').disabled = false }
}
scroll.addEventListener('scroll', () => {
  userScrolled = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop > 72
  $('latest').hidden = !userScrolled
}, { passive: true })
document.addEventListener('router-pending', event => {
  pending = new Set(event.detail)
  if (ready) repaint()
})
document.addEventListener('router-refresh', () => refresh(true))
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh(true)
  else clearTimeout(timer)
})
window.addEventListener('online', () => refresh(true))
window.addEventListener('resize', resize)
await refresh(true)
if (!matchMedia('(pointer: coarse)').matches) input.focus()
