import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function scenarios({ api, home }, until) {
  const state = () => api({ action: 'state', refresh: true })
  const send = async (text, target) => {
    const id = randomUUID()
    await api({ action: 'send', id, text, target })
    return id
  }
  const check = async (text, session, reason) => {
    const row = await until(api, await send(text))
    assert.equal(row.target.session, session)
    assert.equal(row.reason, reason)
    assert.equal(row.reply, 'Received · ' + text)
  }
  const snapshot = await state()
  const byName = name => snapshot.projects.find(p => p.title === name)
  const video = byName('FrameTwice').id
  const language = byName('Locale Pinch').id
  const shop = byName('Orchard').id
  await check('继续优化', 'locales', 'follow')
  await check('回到上一个项目', 'video', 'previous')
  await check('查看 Inventory search', 'catalog', 'title')
  const cross = await send('Compare Orchard and Locale Pinch')
  const choice = await until(api, cross, ['choose'])
  assert.equal(choice.reason, 'multiple')
  await api({ action: 'choose', id: cross, target: { project: shop, session: 'payments' } })
  assert.equal((await until(api, cross)).target.session, 'payments')
  const fresh = await send('FrameTwice 新建会话做一个动效')
  const created = await until(api, fresh)
  assert.equal(created.target.project, video)
  assert.notEqual(created.target.session, 'video')
  await check('接着做', created.target.session, 'follow')
  console.log('Multi-turn routing, project switching, explicit threads, clarification and new threads passed')

  const change = async updates => {
    const s = await state()
    return api({ action: 'settings', preferences: { ...s.preferences, ...updates } })
  }
  await change({ mode: 'local', aliases: [{ project: language, values: ['本地化'] }] })
  await check('本地化 修正缺失翻译', 'locales', 'name')
  await change({ pin: { project: language, session: 'locales' } })
  await check('这个还要修改', 'locales', 'pinned')
  const conflict = await send('FrameTwice 渲染视频')
  assert.equal((await until(api, conflict, ['choose'])).reason, 'pinConflict')
  await api({ action: 'stop', id: conflict })
  await change({ mode: 'confirm', pin: null })
  const confirm = await send('Locale Pinch create a patch')
  assert.equal((await until(api, confirm, ['choose'])).suggested.session, 'locales')
  await api({ action: 'stop', id: confirm })
  await change({ mode: 'auto', excluded: [language] })
  const excluded = await send('Locale Pinch 更新')
  assert.equal((await until(api, excluded, ['choose'])).reason, 'conflict')
  await api({ action: 'stop', id: excluded })
  await change({ excluded: [] })
  console.log('Aliases, pin conflicts, confirmation and exclusions passed')

  const preview = await send('Locale Pinch [stream]')
  const partial = await until(api, preview, ['streaming'])
  assert.equal(partial.streaming, 'Received')
  await until(api, preview)
  const slow = await send('Locale Pinch [slow]')
  await until(api, slow, ['running'])
  const queued = await send('Locale Pinch queued input')
  await until(api, queued, ['queued'])
  const parallel = await send('FrameTwice in parallel')
  assert.equal((await until(api, parallel)).target.project, video)
  await api({ action: 'stop', id: queued })
  await until(api, queued, ['cancelled'])
  assert.equal((await until(api, slow, ['running'])).status, 'running')
  await api({ action: 'stop', id: slow })
  await until(api, slow, ['cancelled'])
  console.log('Live preview, concurrent project, targeted dequeue and cancellation passed')

  const summary = await until(api, await send('汇总所有项目进展'))
  assert.ok(summary.summary.some(item => item.project === video && item.text.includes('in parallel')))
  const calls = (await readFile(join(home, 'calls.ndjson'), 'utf8')).trim().split('\n').map(line => JSON.parse(line))
  assert.equal(calls.filter(item => item.text === 'FrameTwice 更新产品演示').length, 1)
  assert.equal(calls.some(item => item.text?.includes('queued input')), false)
  assert.equal(calls.some(item => item.text === 'Locale Pinch 更新'), false)
  if (process.argv.includes('--browser')) {
    assert.equal(calls.filter(c => c.text === '继续下一步工作').length, 0)
    const resumed = calls.filter(c => c.text === '好，继续下一阶段工作。')
    assert.deepEqual(resumed.map(c => c.session).sort(), ['locales', 'video'])
    assert.ok(!calls.some(c => c.input?.request === '好，继续下一阶段工作。'))
    console.log('Joint continuation, cancellation and exact per-thread prompts passed')
  }
  const classification = calls.find(item => item.input?.request === 'Check the translation files')
  assert.equal(classification?.transport, 'messages')
  assert.equal(JSON.stringify(classification).includes(home), false)
  assert.equal(JSON.stringify(classification).includes('更新产品演示'), false)
  console.log('Read-only status and dispatch isolation passed')
  return { language, created: created.target }
}
