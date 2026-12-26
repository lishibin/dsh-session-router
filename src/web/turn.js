import { button, el, icon, rich, time } from './format.js'
import { t, threads } from './messages.js'

export const active = row => !['done', 'cancelled', 'unknown', 'failed'].includes(row.status)

const feedback = (row, app) => button('feedback', 'feedback', () => app.dialogs.feedback(row), 'square muted', false)

function actions(row, app) {
  const group = el('div', 'turn-actions', time(row.created))
  if (row.reply) group.append(button('copy', 'copy', async () => {
    try {
      await navigator.clipboard.writeText(row.reply)
      app.notice('copied')
    } catch { app.notice('copyError') }
  }, 'square', false))
  if (row.target?.session) {
    const target = { project: row.target.project, session: row.target.session }
    group.append(button('continue', 'reply', () => app.select(target), 'square', false))
    const pinned = app.data().preferences.pin?.session === target.session
    group.append(button(pinned ? 'unpin' : 'pin', 'pin', () => app.pin(pinned ? null : target),
      'square' + (pinned ? ' accent' : ''), false))
  }
  if (row.status === 'done' && (row.target || row.summary)) group.append(feedback(row, app))
  if (['cancelled', 'failed', 'unknown'].includes(row.status)) {
    group.append(button('reuse', 'edit', () => app.edit(row), 'square', false))
  }
  group.append(button('forget', 'trash', () => app.dialogs.remove(row), 'square', false))
  return group
}

function summary(row, app) {
  const list = el('div', 'summary')
  if (!row.summary.length) list.append(el('p', 'muted', t('empty')), button('manage', 'settings', app.dialogs.projects))
  for (const item of row.summary) {
    const head = el('div', 'line', icon('folder'), el('strong', '', item.title), el('small', '', threads(item.total)))
    if (item.running) head.append(el('small', 'accent', item.running + ' ' + t('active')))
    if (item.session) head.append(button('continue', 'reply', () => app.select({
      project: item.project, session: item.session,
    }), 'square', false))
    const section = el('section', '', head)
    if (item.session) section.append(el('div', 'sub', item.sessionTitle || t('untitled'), item.updatedAt && time(item.updatedAt)))
    section.append(el('p', '', item.unavailable ? t('unavailable') : item.text ||
      (item.session ? t('emptyReply') : t('noThread'))))
    list.append(section)
  }
  return list
}

const resuming = row => row.parts?.some(part => part.prior !== undefined)

function chooser(row, app) {
  if (row.parts) {
    const resume = resuming(row)
    const hint = resume ? 'resumeHint' : 'inspect'
    const box = el('div', 'clarify', el('p', '', t(row.approved ? 'partial' : hint)))
    const preview = el('div', 'summary')
    for (const { text, target, prior } of row.parts) {
      const thread = target.sessionTitle || (target.session ? t('untitled') : t('new'))
      preview.append(el('section', '', el('div', 'line', icon('folder'),
        el('strong', '', target.projectTitle), el('small', '', thread)), el('p', 'plain', prior ?? text)))
    }
    const controls = el('div', 'choices', button(resume ? 'resumeAll' : 'separate', 'check',
      () => app.run({ action: 'split', id: row.id }), 'primary'))
    if (!row.approved) controls.append(button(resume ? 'resumeOne' : 'single', null, () => app.dialogs.picker(row)))
    controls.append(button('cancel', null, () => app.run({ action: 'stop', id: row.id }), 'muted'), feedback(row, app))
    box.append(preview, controls)
    return box
  }
  const key = row.reason === 'uncertain' ? 'maybe' : row.reason === 'review' ? 'approveTarget' : row.reason
  const box = el('div', 'clarify', el('p', '', t(key)))
  const choices = el('div', 'choices')
  const projects = app.available()
  const suggestion = app.targetName(row.suggested, true)
  if (suggestion) {
    const send = button('confirmTarget', 'check', () => app.run({ action: 'choose', id: row.id, target: row.suggested }), 'primary')
    send.append(el('span', '', suggestion))
    choices.append(send)
  } else {
    const ids = row.candidates?.length ? new Set(row.candidates) : null
    const order = projects.filter(p => !ids || ids.has(p.id))
    for (const p of order.slice(0, 4)) {
      const single = p.sessions.length <= 1
      const choice = el('button', 'pill', icon('folder'), el('span', '', p.title))
      choice.title = p.path
      choice.onclick = () => {
        if (!single) return app.dialogs.picker(row, p.id)
        return app.run({ action: 'choose', id: row.id, target: { project: p.id, session: p.sessions[0]?.id ?? null } })
      }
      choices.append(choice)
    }
  }
  if (projects.length) choices.append(button('more', 'chevron', () => app.dialogs.picker(row)))
  else choices.append(button('manage', 'settings', app.dialogs.projects))
  choices.append(button('cancel', null, () => app.run({ action: 'stop', id: row.id }), 'muted'), feedback(row, app))
  box.append(choices)
  return box
}

export function render(row, app, pending) {
  const task = el('article', 'turn')
  task.id = 'turn-' + row.id
  task.dataset.status = row.status
  task.setAttribute('role', 'listitem')
  const user = el('div', 'question', row.text === '/status' && row.summary ? t('summary') : row.text)
  const head = el('div', 'line byline')
  if (row.target) {
    head.append(icon('folder'), el('strong', '', row.target.projectTitle))
    if (row.target.sessionTitle) head.append(el('span', 'subject', row.target.sessionTitle))
    head.append(el('small', 'reason', t('reason_' + row.reason)))
  } else if (row.summary) head.append(icon('summary'), el('strong', '', t('snapshot')))
  else if (row.status === 'choose') {
    head.append(icon('route'), el('strong', '', t(resuming(row) ? 'resume' : row.parts ? 'plan' : 'ask')))
  }
  const result = el('div', 'result', head)
  if (row.local) {
    if (row.status === 'unsent') {
      result.append(el('p', 'error', t(row.warning || 'offlineSend')))
      const choices = el('div', 'choices')
      if (!row.warning) choices.append(button('retry', 'redo', () => app.resend(row)))
      choices.append(button('restore', 'edit', () => {
        if (document.getElementById('input').value.trim()) return app.notice('draftBusy')
        app.edit(row)
        app.dismiss(row)
      }), button('dismiss', 'close', () => app.dismiss(row)))
      result.append(choices)
    } else result.append(el('div', 'status', el('i', 'spinner'), t(row.status)))
  } else if (row.status === 'choose') result.append(chooser(row, app))
  else if (active(row)) {
    const waiting = row.status === 'waiting' || pending && row.status === 'running'
    const status = el('div', 'status', el('i', waiting ? 'attention' : 'spinner'),
      el('span', '', t(waiting ? 'waiting' : row.status)))
    if (row.step && !waiting) status.append(el('small', '', t('step') + ' ' + row.step))
    if (waiting) status.append(button('review', null, () => app.review(row), 'primary'))
    if (!['sending', 'stopping'].includes(row.status) && !row.shared) {
      status.append(button('stop', 'stop', () => app.run({ action: 'stop', id: row.id }), 'stop'))
    }
    result.append(status)
    if (row.preview || row.streaming) result.append(el('p', 'preview', row.streaming || row.preview))
    if (row.warning) result.append(el('p', 'muted', t(row.warning)))
  } else {
    if (row.summary) result.append(summary(row, app))
    else if (row.reason === 'split') result.append(el('p', 'muted', t('split')))
    else if (row.reply) result.append(rich(row.reply))
    else if (row.status === 'done') result.append(el('p', 'muted', t('noOutput')))
    if (row.status === 'cancelled') result.append(el('span', 'muted', t('cancelled')))
    if (row.code) result.append(el('div', 'error', t(row.code)))
    if (row.status === 'unknown') result.append(button('recheck', 'redo', () => app.run({ action: 'recheck', id: row.id })))
    if (row.truncated) result.append(el('div', 'muted', t('truncated')))
    result.append(actions(row, app))
  }
  if (row.shared) result.append(el('small', 'muted', t('shared')))
  task.append(user, result)
  return task
}
