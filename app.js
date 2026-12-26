import { Playground, projects, samples, sessionName, messageText, replyText } from './session.js'
import { strings, reasons, explanations } from './strings.js'
import release from './release.js'
import { feedbackPanel } from './feedback.js'
import { scenarios, choices as trialChoices, caption, compare } from './trial.js'

const $ = id => document.getElementById(id)
const params = new URLSearchParams(location.search)
const query = params.get('lang')
let lang = query === 'en' ? 1 : query === 'zh' || navigator.language?.startsWith('zh') ? 0 : 1
const t = key => strings[key][lang]
let state = await new Playground().start(lang)
if (params.get('demo') === 'continue') {
  await state.send(samples.resume[lang], lang, true)
}
let selected = state.rows.at(-1)
let busy = false
let timer
const input = $('text')
const sheet = $('sheet')
const table = new Map(projects.map(p => [p.id, p]))

function el(tag, cls, ...children) {
  const element = document.createElement(tag)
  if (cls) element.className = cls
  element.append(...children.filter(child => child != null && child !== false))
  return element
}

function icon(name, size = 18) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  const use = document.createElementNS(ns, 'use')
  use.setAttribute('href', '#glyph-' + name)
  svg.setAttribute('width', size)
  svg.setAttribute('height', size)
  svg.setAttribute('aria-hidden', 'true')
  svg.append(use)
  return svg
}

function label(node, text) {
  node.title = text
  node.setAttribute('aria-label', text)
  return node
}
function button(text, run, cls = '', glyph, hiddenLabel = false) {
  const node = el('button', cls, glyph && icon(glyph), !hiddenLabel && text)
  node.type = 'button'
  node.onclick = run
  return hiddenLabel ? label(node, text) : node
}
function link(text, href) {
  const node = el('a', 'text-link', text, icon('arrow-up-right', 15))
  node.href = href
  node.target = '_blank'
  node.rel = 'noopener noreferrer'
  return node
}
function notice(text) {
  clearTimeout(timer)
  const bar = $('notice')
  bar.textContent = text
  timer = setTimeout(() => { bar.textContent = '' }, 2700)
}
function badge(id, big = false) {
  return el('span', 'project-icon ' + id + (big ? ' big' : ''), icon(id === 'video' ? 'clapperboard' : 'languages', big ? 20 : 17))
}
function projectName(target, large = false) {
  return el('div', 'project-name' + (large ? ' large' : ''), badge(target.project, large),
    el('div', 'project-label', el('strong', '', table.get(target.project).title),
      el('span', 'thread', target.session ? sessionName(target.session, lang) : t('tryNew'))))
}

function detailText(row, part) {
  if (row.reason === 'split') {
    return row.example ? samples.split[lang].split('\n')[row.parts.indexOf(part)] : part.text
  }
  return messageText(row, lang)
}

function dialog(name, ...content) {
  $('dialog-title').textContent = name
  $('dialog-content').replaceChildren(...content)
  if (!sheet.open) sheet.showModal()
  $('dialog-content').scrollTop = 0
}

function copyBox(content) {
  const code = el('code', '', content)
  const copy = button('', async () => {
    try {
      await navigator.clipboard.writeText(content)
      copy.replaceChildren(icon('check'))
      label(copy, t('copied'))
      status.textContent = t('copied')
    } catch {
      const range = document.createRange()
      range.selectNodeContents(code)
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      status.textContent = t('manualCopy')
    }
    setTimeout(() => {
      copy.replaceChildren(icon('copy'))
      label(copy, t('copy'))
      status.textContent = ''
    }, 2800)
  }, 'icon', 'copy', true)
  label(copy, t('copy'))
  const status = el('span', 'copy-state')
  status.setAttribute('role', 'status')
  return el('div', 'code-area', el('div', 'code-line', code, copy), status)
}

function openTrial() {
  const picks = []
  const head = $('dialog-title')
  function show(title, ...children) {
    dialog(title, el('div', 'trial', ...children))
    head.tabIndex = -1
    head.focus({ preventScroll: true })
  }

  function question() {
    const i = picks.length
    const scenario = scenarios[i]
    const progress = el('div', 'trial-progress', ...scenarios.map((_, j) => el('span', j <= i ? 'on' : '')))
    progress.setAttribute('aria-hidden', 'true')
    const history = el('div', 'trial-history', ...projects.map((p, j) =>
      el('div', '', badge(p.id), el('div', '', el('strong', '', p.title),
        el('p', '', replyText({ reply: j ? 'translate' : 'intro' }, lang))))))
    const prompt = el('p', 'bubble', scenario.prompt[lang])
    const options = el('div', 'trial-options')
    for (const [key, label] of Object.entries(trialChoices)) {
      const choice = button(label[lang], async () => {
        if (i !== picks.length) return
        picks.push(key)
        if (picks.length < scenarios.length) return question()
        try {
          const data = await compare(picks, lang)
          if (sheet.open && options.isConnected) results(data)
        } catch {
          picks.pop()
          show(t('trial'), el('p', '', t('error')), button(t('again'), question, 'primary'))
        }
      }, 'trial-option', { video: 'clapperboard', locale: 'languages', ask: 'circle-help', both: 'split' }[key])
      choice.dataset.pick = key
      options.append(choice)
    }
    const previous = i && button(t('prior'), () => { picks.pop(); question() }, 'back', 'chevron-left')
    const language = button(lang ? '中文' : 'EN', () => { switchLanguage(); question() }, 'trial-language')
    language.lang = lang ? 'zh-Hans' : 'en'
    show(t('trial') + ' · ' + (i + 1) + ' / ' + scenarios.length,
      progress, el('p', 'trial-context', t(scenario.joint ? 'together' : i ? 'sameStart' : 'separate')),
      history, prompt, el('strong', 'trial-question', t('expect')), options,
      el('div', 'trial-footer', previous || el('span', 'small', t('privateTrial')), language))
  }

  function results(data) {
    const rows = scenarios.map((scenario, i) => {
      const actual = data.actual[i]
      const different = picks[i] !== actual
      const why = { both: 'whyBoth', locale: 'whyLatest', ask: 'whyAsk' }[actual]
      return el('section', 'trial-result' + (different ? ' different' : ''),
        el('strong', '', (i + 1) + '. ' + caption(scenario, lang)),
        different && el('span', 'trial-flag', t('different')),
        el('p', 'small', t('you') + ' · ' + trialChoices[picks[i]][lang]),
        el('p', '', 'One Chat · ', el('strong', '', trialChoices[actual][lang])),
        why && el('p', 'small', t(why)))
    })
    show(t('results'), el('p', 'small', t('why')), ...rows,
      el('div', 'trial-actions',
        button(t('reviewDraft'), () => draft(data), 'primary trial-review'),
        link(t('seePreview'), '?lang=' + (lang ? 'en' : 'zh') + '&demo=continue'),
        button(t('again'), openTrial, 'trial-again')))
  }

  function draft(data) {
    const github = link(t('githubDraft'), data.url)
    github.referrerPolicy = 'no-referrer'
    const thread = link(t('thread'), 'https://github.com/deepseek-ai/deepseek-harness/discussions/16626')
    show(t('draftTitle'), el('p', '', t('draftNote')), copyBox(data.text), el('p', 'small', t('draftCopy')),
      el('div', 'trial-actions', button(t('backResults'), () => results(data), 'back', 'chevron-left'), github, thread))
  }
  question()
}

function install() {
  dialog(t('installTitle'),
    el('p', '', t('environment')),
    el('h3', '', icon('terminal'), t('installCli')),
    el('p', '', t('installStep')), copyBox(release.command),
    el('h3', '', icon('git-branch'), t('installMarket')),
    el('p', '', t('marketStep')), copyBox(release.index),
    el('div', 'revision', link('v' + release.version, release.repo + '/releases/tag/v' + release.version),
      link(release.commit.slice(0, 8), release.repo + '/commit/' + release.commit)),
    el('p', 'small', t('verified') + ' · 0.2.2-rc.5 / 0.3.0-rc.4'),
    el('p', 'small', t('safety')),
    el('div', 'links', link(t('readme'), release.repo + (lang ? '/blob/main/README.en.md' : '#readme')),
      link(t('release'), release.repo + '/releases/tag/v' + release.version),
      link(t('issue'), release.repo + '/issues/new/choose')),
    button(t('hint'), openTrial, 'text-link', 'route'))
}

function projectHistory(id) {
  const content = el('div', 'project-log')
  for (const row of state.rows) {
    for (const part of row.parts.filter(p => p.target.project === id)) {
      content.append(el('article', '', el('strong', 'small', sessionName(part.target.session, lang)),
        el('p', 'bubble', detailText(row, part)), el('p', 'reply', replyText(part, lang))))
    }
  }
  const back = sheet.open ? button(t('back'), showMobileRoute, 'back', 'chevron-left') : null
  dialog(table.get(id).title, back, el('p', '', t('projectLog')), content)
}

function projectList() {
  const section = el('section', 'projects', el('h3', '', t('workspaces')))
  for (const p of projects) {
    const parts = state.history().filter(part => part.target.project === p.id)
    const target = parts.at(-1)?.target ?? { project: p.id, session: p.session }
    const row = button('', () => projectHistory(p.id), 'workspace')
    row.replaceChildren(projectName(target, true), el('span', 'count', t('count')(parts.length)), icon('chevron-right', 16))
    section.append(row)
  }
  return section
}

function feedback(row, compact) {
  let outcome = row.reason
  if (row.pending && outcome !== 'resume') {
    outcome = row.pending.plan ? 'preview' : row.pending.suggested ? 'review' : 'choose'
  }
  const content = feedbackPanel(el, { demo: true, outcome, lang, preset: row.example ? row.sample : undefined })
  dialog(t('feedback'), compact && button(t('back'), showMobileRoute, 'back', 'chevron-left'), content)
  content.querySelector('select').focus()
}

function trace(row, compact = false) {
  const index = state.rows.indexOf(row)
  const move = delta => {
    selected = state.rows[index + delta]
    if (compact) showMobileRoute()
    else {
      inspect(selected)
      $('turn-' + selected.id).scrollIntoView({ block: 'nearest' })
    }
    const pane = compact ? sheet : $('inspector')
    const controls = [...pane.querySelectorAll('.stepper button')]
    const next = controls[delta < 0 ? 0 : 1]
    if (next.disabled) controls.find(b => !b.disabled)?.focus({ preventScroll: true })
    else next.focus({ preventScroll: true })
  }
  const back = button(t('older'), () => move(-1), 'icon', 'chevron-left', true)
  const next = button(t('newer'), () => move(1), 'icon', 'chevron-right', true)
  back.disabled = index <= 0
  next.disabled = index === state.rows.length - 1
  const title = el('h2', '', compact ? t('request') : t('trace'))
  if (!compact) title.id = 'trace-title'
  const header = el('div', 'trace-head', title, el('div', 'stepper', back,
    el('span', '', (index + 1) + ' / ' + state.rows.length), next))
  const step = (glyph, name, ...children) => el('div', 'step',
    el('span', 'node', icon(glyph, 17)), el('div', 'info', el('p', 'step-name', name), ...children))
  const targets = row.parts.map(part => projectName(part.target, true))
  const pipeline = el('div', 'pipeline',
    step('message-square-text', t('request'), el('p', 'quote', messageText(row, lang))),
    step('shuffle', reasons[row.reason][lang], el('p', 'explain', explanations[row.reason][lang])),
    step(row.pending ? 'circle-help' : row.parts.length ? 'check' : 'chart-no-axes-column', t('target'),
      ...targets, !targets.length && el('p', 'explain', row.pending ? t('waiting') : t('noDeliver'))))
  if (row.reason !== 'cancelled') {
    pipeline.lastElementChild.lastElementChild.append(
      button(t('feedback'), () => feedback(row, compact), 'report-action'))
  }
  return [header, pipeline, projectList()]
}

function showMobileRoute() {
  dialog(t('trace'), ...trace(selected, true))
}

function inspect(row) {
  selected = row
  for (const n of $('log').children) n.classList.toggle('selected', n.id === 'turn-' + row.id)
  $('inspector').replaceChildren(...trace(row))
  $('inspector').scrollTop = 0
  const item = button('', showMobileRoute, 'mobile-info')
  const reason = row.pending ? t('waiting') : reasons[row.reason][lang]
  item.replaceChildren(icon('route', 16), el('span', '', reason),
    el('strong', '', row.parts.map(p => table.get(p.target.project).title).join(' + ')), icon('chevron-right', 16))
  label(item, t('viewRoute') + ' · ' + item.textContent)
  $('mobile-route').replaceChildren(item)
}
function view(row) {
  inspect(row)
  if (matchMedia('(max-width: 840px)').matches) showMobileRoute()
}

function resolvePending(row, action, target) {
  if (!state.resolve(row.id, action, target)) return
  $('turn-' + row.id).replaceWith(renderRow(row))
  inspect(row)
  syncInput()
  bottom()
  input.focus({ preventScroll: true })
}

function choices(row) {
  const { suggested, plan } = row.pending
  const resume = row.reason === 'resume'
  const title = plan ? (resume ? 'resumeTitle' : 'splitTitle') : (suggested ? 'review' : 'choice')
  const panel = el('div', 'choice' + (resume ? ' resume' : ''), el('strong', '', t(title)),
    el('p', 'small', t(resume ? 'resumeHint' : plan ? 'splitHint' : 'confirm')))
  if (plan) {
    plan.forEach(({ target, text, source }, i) => {
      const excerpt = row.example && row.sample === 'split' ? samples.split[lang].split('\n')[i] : text
      const prior = source?.[lang].replace(/\s+/gu, ' ').trim()
      const value = prior?.length > 160 ? prior.slice(0, 160) + '…' : prior ?? excerpt
      panel.append(el('div', 'part', projectName(target), el('p', '', value)))
    })
    panel.append(button(t(resume ? 'resumeConfirm' : 'splitConfirm'),
      () => resolvePending(row, 'split'), 'primary approve', resume ? 'check' : 'split'))
  }
  const options = el('div', 'targets')
  function pick(target) {
    const b = button('', () => resolvePending(row, 'pick', target), 'pick')
    b.replaceChildren(projectName(target), icon('chevron-right', 16))
    options.append(b)
  }
  if (suggested) pick(suggested)
  for (const p of state.catalog(lang)) {
    for (const s of p.sessions) {
      if (p.id !== suggested?.project || s.id !== suggested.session) pick({ project: p.id, session: s.id })
    }
  }
  if (plan) panel.append(el('details', '', el('summary', '', t(resume ? 'resumeOne' : 'whole')), options))
  else panel.append(options)
  panel.append(button(t('cancel'), () => resolvePending(row, 'cancel'), 'cancel'))
  return panel
}

function renderRow(row) {
  const item = el('article', 'turn', el('p', 'bubble', messageText(row, lang)))
  item.id = 'turn-' + row.id
  if (row.pending) item.append(choices(row))
  else if (row.summary) {
    const lines = el('div', 'summary', el('strong', '', t('summary')))
    for (const { project, last } of row.summary) {
      lines.append(el('p', '', badge(project), el('strong', '', table.get(project).title),
        el('span', '', last ? replyText(last, lang) : t('empty'))))
    }
    lines.append(el('p', 'small', t('noAgent')))
    item.append(lines)
  } else if (!row.parts.length) item.append(el('p', 'small cancel-note', t('cancelled')))
  for (const part of row.parts) {
    const inspectButton = button('', () => view(row), 'byline')
    inspectButton.title = t('viewRoute')
    inspectButton.replaceChildren(projectName(part.target), el('span', 'reason', reasons[row.reason][lang]), icon('chevron-right', 15))
    item.append(el('div', 'answer', inspectButton, el('p', 'reply', replyText(part, lang))))
  }
  return item
}

function examples() {
  const pair = state.tasks()?.length > 1
  const key = lang + '-' + pair
  if ($('examples').dataset.options === key) return
  $('examples').dataset.options = key
  $('examples').replaceChildren(el('span', '', t('try')), ...[
    ['follow', 'reply'], pair ? ['resume', 'circle-check'] : ['previous', 'undo-2'], ['split', 'split'],
  ].map(([key, glyph]) => {
    const btn = button(t(key), () => send(samples[key][lang]), 'example', glyph)
    btn.replaceChildren(icon(glyph), el('span', 'long', t(key)), el('span', 'short', t(key + 'Short')))
    btn.title = samples[key][lang]
    btn.dataset.example = key
    return btn
  }))
}

function syncInput() {
  const waiting = !!state.pending
  input.disabled = waiting
  const compact = matchMedia('(max-height: 680px)').matches
  input.placeholder = t(waiting ? 'blocked' : compact ? 'input' : 'placeholder')
  $('send').disabled = busy || waiting || !input.value.trim()
  $('status').disabled = busy || waiting
  $('mode').disabled = waiting
  $('mode').setAttribute('aria-pressed', String(state.confirm))
  $('mode').replaceChildren(icon(state.confirm ? 'circle-check' : 'shuffle', 16), t(state.confirm ? 'askFirst' : 'onlyLocal'))
  $('mode').title = t('toggle')
  if (!waiting) examples()
  $('examples').hidden = waiting
  $('write').classList.toggle('waiting', waiting)
}

function bottom() {
  $('log').scrollTop = $('log').scrollHeight
}

async function send(text, typed = false) {
  if (!text.trim() || state.pending || busy) return
  if (text.length > 2000) return notice(t('tooLong'))
  busy = true
  syncInput()
  try {
    const row = await state.send(text, lang, !typed)
    if (typed) input.value = ''
    $('log').append(renderRow(row))
    while ($('log').childElementCount > state.rows.length) $('log').firstElementChild.remove()
    inspect(row)
  } catch (error) {
    console.error(error)
    notice(t('error'))
  } finally {
    busy = false
    syncInput()
    bottom()
    if (state.pending) $('log').querySelector('.choice button')?.focus({ preventScroll: true })
    else if (typed) input.focus({ preventScroll: true })
  }
}

function paint() {
  document.documentElement.lang = lang ? 'en' : 'zh-Hans'
  document.title = t('title')
  $('headline').textContent = t('headline')
  $('hint').replaceChildren(t('hint'), icon('chevron-right', 16))
  $('language').textContent = lang ? '中文' : 'EN'
  $('language').lang = lang ? 'zh-Hans' : 'en'
  label($('language'), lang ? '切换到中文' : 'Switch to English')
  label($('github'), t('github')).replaceChildren(icon('github'), el('span', '', 'GitHub'))
  $('install').replaceChildren(icon('download', 17), t('install'))
  label($('close'), t('close')).replaceChildren(icon('x', 20))
  label($('reset'), t('reset')).replaceChildren(icon('rotate-ccw', 17))
  $('log').setAttribute('aria-label', t('log'))
  $('log').replaceChildren(...state.rows.map(renderRow))
  input.setAttribute('aria-label', t('input'))
  $('status').replaceChildren(icon('chart-no-axes-column', 17), t('status'))
  label($('send'), t('send')).replaceChildren(icon('arrow-up', 22))
  $('privacy').replaceChildren(icon('lock-keyhole', 14), t('privacy'))
  inspect(selected)
  syncInput()
  if (state.rows.length <= 2) $('log').scrollTop = 0
  else bottom()
}

$('write').onsubmit = e => { e.preventDefault(); send(input.value, true) }
input.oninput = syncInput
matchMedia('(max-height: 680px)').addEventListener('change', syncInput)
input.onkeydown = event => {
  if (event.isComposing || event.keyCode === 229 || event.key !== 'Enter' || event.shiftKey) return
  if (matchMedia('(pointer: coarse)').matches && !event.ctrlKey && !event.metaKey) return
  event.preventDefault()
  send(input.value, true)
}
$('mode').onclick = () => { state.confirm = !state.confirm; syncInput() }
$('status').onclick = () => send('/status')
function switchLanguage() {
  lang = 1 - lang
  const url = new URL(location.href)
  url.searchParams.set('lang', lang ? 'en' : 'zh')
  history.replaceState(null, '', url)
  paint()
}
$('language').onclick = switchLanguage
$('hint').onclick = openTrial
$('install').onclick = install
$('reset').onclick = () => dialog(t('resetAsk'), el('p', '', t('resetInfo')),
  el('div', 'actions', button(t('cancel'), () => sheet.close()), button(t('reset'), async () => {
    state = await new Playground().start(lang)
    selected = state.rows.at(-1)
    input.value = ''
    sheet.close()
    paint()
    notice(t('resetDone'))
  }, 'primary')))
$('close').onclick = () => sheet.close()
sheet.onclick = event => {
  if (event.target !== sheet) return
  const box = sheet.getBoundingClientRect()
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) sheet.close()
}
paint()
if (params.get('demo') === 'trial') {
  openTrial()
  sheet.addEventListener('close', () => {
    const url = new URL(location.href)
    url.searchParams.delete('demo')
    history.replaceState(null, '', url)
  }, { once: true })
}
