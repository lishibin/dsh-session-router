import { button, el, icon, nameButton } from './format.js'
import { locale, t, threads } from './messages.js'
import { feedbackPanel } from './feedback.js'

const $ = id => document.getElementById(id)
const field = (name, type, placeholder) => {
  const input = el('input', 'field')
  input.type = type
  input.placeholder = placeholder ?? name
  input.setAttribute('aria-label', name)
  input.autocomplete = 'off'
  return input
}

export function dialogs(app) {
  const sheet = $('sheet')
  const body = $('sheet-content')
  const actions = $('actions')
  nameButton($('close'), 'close', 'close', false)
  const close = () => sheet.close()
  $('close').onclick = close
  function open(title) {
    $('caption').textContent = t(title)
    $('dialog-error').hidden = true
    actions.replaceChildren()
    body.replaceChildren()
    body.scrollTop = 0
    if (!sheet.open) sheet.showModal()
  }
  function save(action) {
    actions.append(button('cancel', null, close), button('save', null, action, 'primary'))
  }
  async function store(changes) {
    const ok = await app.settings(changes)
    if (ok) close()
  }
  function remove(row) {
    open(row ? 'forget' : 'clear')
    const through = app.rows().at(-1)?.created
    body.append(el('p', 'intro', t('eraseInfo')))
    actions.append(button('cancel', null, close), button('clearConfirm', null, async () => {
      if (await app.run(row ? { action: 'forget', id: row.id } : { action: 'clear', through })) close()
    }, 'danger'))
  }
  function feedback(row) {
    open('feedback')
    let outcome = row.reason
    if (row.status === 'choose') {
      if (row.parts) outcome = row.parts.some(p => p.prior !== undefined) ? 'resume' : 'preview'
      else outcome = row.suggested ? 'review' : 'choose'
    }
    body.append(feedbackPanel(el, { outcome, lang: locale === 'en-US' ? 1 : 0 }))
    actions.append(button('close', null, close))
    body.querySelector('select').focus()
  }
  function preferences() {
    open('personal')
    const current = app.data().preferences
    let mode = current.mode
    for (const value of ['auto', 'confirm', 'local']) {
      const radio = el('input')
      radio.name = 'route-mode'
      radio.type = 'radio'
      radio.value = value
      radio.checked = mode === value
      radio.onchange = () => { mode = value }
      body.append(el('label', 'mode', radio, el('span', '', el('strong', '', t(value)), el('small', '', t(value + 'Info')))))
    }
    const landing = el('input')
    landing.type = 'checkbox'
    try { landing.checked = localStorage.getItem('dsh-session-router.start') !== 'off' }
    catch { landing.disabled = true }
    body.append(el('label', 'mode', landing, el('span', '', el('strong', '', t('landing')), el('small', '', t('browser')))))
    body.append(el('p', 'intro subtle', t('privacyDetail') + ' ' + t('usage')))
    const clear = button('clear', 'trash', () => remove(), 'text-danger')
    clear.disabled = !app.rows().some(r => ['done', 'failed', 'cancelled', 'unknown'].includes(r.status))
    body.append(clear)
    save(async () => {
      if (!await app.settings({ ...current, mode })) return
      try { localStorage.setItem('dsh-session-router.start', landing.checked ? 'on' : 'off') }
      catch { app.notice('storage'); return }
      close()
    })
  }
  function register() {
    open('add')
    const path = field(t('path'), 'text')
    path.maxLength = 4096
    body.append(el('p', 'intro', t('existing')), path)
    const add = button('add', 'plus', async () => {
      if (path.value.trim() && await app.run({ action: 'register', path: path.value.trim() })) {
        close()
        app.notice('registered')
      }
    }, 'primary')
    path.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) add.click() }
    actions.append(button('cancel', null, close), add)
    path.focus()
  }
  function projects() {
    open('scope')
    const { projects, preferences } = app.data()
    const aliases = new Map(preferences.aliases.map(a => [a.project, a.values]))
    const excluded = new Set(preferences.excluded)
    body.append(el('p', 'intro', t('eligible')))
    const list = el('div', 'project-list')
    for (const p of projects) {
      const box = el('input')
      box.type = 'checkbox'
      box.checked = !excluded.has(p.id)
      box.onchange = () => { if (box.checked) excluded.delete(p.id); else excluded.add(p.id) }
      const alias = field(p.title + ' · ' + t('aliases'), 'text', t('aliasesHint'))
      alias.value = (aliases.get(p.id) ?? []).join(', ')
      alias.oninput = () => aliases.set(p.id, alias.value.split(/[,，、]/u).map(x => x.trim()).filter(Boolean))
      const title = el('strong', '', p.title)
      const info = el('small', '', p.unavailable ? t('missingDirectory') : threads(p.sessions.length))
      list.append(el('div', 'project-setting', el('label', '', box, title, info),
        el('span', 'path', p.path), alias))
    }
    body.append(list)
    actions.append(button('add', 'plus', register, 'push'))
    save(() => store({
      ...preferences,
      aliases: [...aliases].map(([project, values]) => ({ project, values })),
      excluded: [...excluded],
      pin: excluded.has(preferences.pin?.project) ? null : preferences.pin,
    }))
  }
  function picker(row, first) {
    open(row ? 'chooseThread' : 'pick')
    const search = field(t('search'), 'search')
    const results = el('div', 'options')
    let filter = first
    const pick = async target => {
      if (row) {
        if (await app.run({ action: 'choose', target, id: row.id })) close()
      } else {
        close()
        app.select(target)
      }
    }
    function render() {
      results.replaceChildren()
      const term = search.value.trim().toLowerCase()
      const projects = app.available().slice().sort((a, b) => Number(b.id === filter) - Number(a.id === filter))
      if (!projects.length) results.append(el('p', 'intro', t('empty')))
      for (const p of projects) {
        const aliases = app.data().preferences.aliases.find(a => a.project === p.id)?.values ?? []
        const full = !term || [p.title, p.path, ...aliases].some(s => s.toLowerCase().includes(term))
        const matched = p.sessions.filter(s => full || s.title.toLowerCase().includes(term))
        if (!matched.length && !full) continue
        const group = el('section', 'group')
        const header = el('div', 'project-name', icon('folder'), el('strong', '', p.title))
        if (aliases.length) header.append(el('small', '', aliases.join(' · ')))
        const add = button('new', 'plus', () => pick({ project: p.id, session: null }), 'new')
        header.append(add)
        group.append(header, el('div', 'path', p.path))
        const draw = list => {
          for (const s of list) {
            const target = { project: p.id, session: s.id }
            const choice = button('oneOff', 'thread', () => pick(target), 'thread-option', false)
            const name = s.title || t('untitled')
            choice.append(el('span', '', name))
            choice.title = choice.ariaLabel = p.title + ' · ' + name
            if (s.running) choice.append(el('small', '', t('running')))
            if (s.id === row?.suggested?.session) choice.append(icon('check'))
            const line = el('div', 'option', choice)
            if (!row) line.append(button('pin', 'pin', async () => {
              if (await app.pin(target)) close()
            }, 'square', false))
            group.append(line)
          }
        }
        draw(matched.slice(0, 8))
        if (matched.length > 8) {
          const more = button('more', 'chevron', () => { more.remove(); draw(matched.slice(8)) }, 'show-more')
          group.append(more)
        }
        results.append(group)
      }
      if (!results.childElementCount) results.append(el('p', 'intro', t('emptySearch')))
    }
    search.oninput = () => { filter = undefined; render() }
    body.append(search, results)
    actions.append(button('manage', 'settings', projects, 'push'))
    if (!row && (app.selection() || app.data().preferences.pin)) {
      actions.append(button('reset', 'route', async () => {
        if (app.data().preferences.pin && !await app.pin(null)) return
        close()
        app.select(null)
      }))
    }
    render()
    search.focus()
  }
  return { picker, projects, preferences, feedback, remove, register }
}
