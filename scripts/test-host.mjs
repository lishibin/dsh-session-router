import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { withProfile } from './profile.mjs'
import { scenarios } from './scenarios.mjs'

async function until(api, id, expected = ['done']) {
  let row
  for (let i = 0; i < 60; i++) {
    row = (await api({ action: 'state' })).turns.find(t => t.id === id)
    if (expected.includes(row?.status) || expected.includes('streaming') && row?.streaming) return row
    if (['failed', 'cancelled', 'choose', 'unknown'].includes(row?.status)) break
    await delay(150)
  }
  throw new Error('Expected ' + expected + ', got ' + JSON.stringify(row))
}

await withProfile(async ({ boot, upgrade, revert }) => {
  if (upgrade) {
    const { verifyUpgrade } = await import('./upgrade.mjs')
    return verifyUpgrade({ boot, upgrade, revert, until })
  }
  const id = randomUUID()
  let saved
  const browser = process.argv.includes('--browser') ? await import('./browser.mjs') : null
  await boot('fresh', async context => {
    const { api } = context
    if (browser) await browser.browserCheck(context)
    const state = await api({ action: 'state' })
    assert.ok(state.projects.some(p => p.title === 'FrameTwice'))
    const first = { action: 'send', id, text: 'FrameTwice 更新产品演示' }
    await api(first)
    assert.equal((await api(first)).duplicate, true)
    const row = await until(api, id)
    assert.equal(row.target.session, 'video')
    assert.equal(row.reply, 'Received · ' + first.text)
    console.log('Direct route, exact receipt, and idempotency passed')
    const other = randomUUID()
    await api({ action: 'send', id: other, text: 'Check the translation files' })
    const answer = await until(api, other)
    assert.equal(answer.reason, 'model')
    assert.equal(answer.target.session, 'locales')
    console.log('Host LLM classification passed')
    saved = await scenarios(context, until)
  })
  await boot('restart', async context => {
    const { api } = context
    assert.equal((await until(api, id)).target.session, 'video')
    if (browser) await browser.browserCheck(context)
    const settings = (await api({ action: 'state' })).preferences
    assert.ok(settings.aliases.some(a => a.project === saved.language && a.values.includes('本地化')))
    const cold = randomUUID()
    await api({ action: 'send', id: cold, text: '本地化 恢复上次会话' })
    const resumed = await until(api, cold)
    assert.equal(resumed.target.session, 'locales')
    assert.equal(resumed.reply, 'Received · 本地化 恢复上次会话')
    console.log('Persistent transcript, preferences and cold session resume passed')
    const path = join(context.home, 'Unopened folder')
    await mkdir(path)
    const { project } = await api({ action: 'register', path })
    const inbox = randomUUID()
    await api({ action: 'send', id: inbox, text: 'Unopened folder 查看项目简介' })
    const added = await until(api, inbox)
    assert.equal(added.target.project, project)
    assert.ok(added.target.session)
    const history = await api({ action: 'state' })
    assert.ok(history.projects.some(p => p.id === project))
    await api({ action: 'forget', id: inbox })
    const removed = await api({ action: 'clear', through: added.created })
    assert.ok(removed.count > 0)
    const after = await api({ action: 'state', refresh: true })
    assert.equal(after.turns.length, 0)
    assert.ok(after.projects.find(p => p.id === project).sessions.some(s => s.id === added.target.session))
    console.log('New workspace, first message, and independent transcript removal passed')
  })
})
