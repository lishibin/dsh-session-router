import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Preserve real, serialized v0.1 records. Exercise an in-place replacement
// with the web server fully stopped, then resume through the new interface.
export async function verifyUpgrade({ boot, upgrade, revert, until }) {
  const cmd = text => ({ action: 'send', text, id: randomUUID() })
  const original = cmd('FrameTwice initial note')
  const split = cmd('FrameTwice: check captions; Locale Pinch: check labels')
  const next = cmd('继续下一步工作')
  const view = api => api({ action: 'state', refresh: true })
  await boot('fresh', async ({ api }) => {
    const { projects, preferences } = await view(api)
    const project = projects.find(p => p.title === 'Locale Pinch').id
    await api({ action: 'settings', preferences: {
      ...preferences, mode: 'local', aliases: [{ project, values: ['语言工具'] }],
    } })
    await api(original)
    assert.equal((await until(api, original.id)).target.session, 'video')
    await api(split)
    assert.equal((await until(api, split.id, ['choose'])).parts.length, 2)
  })
  await upgrade()
  await boot('restart', async ({ api }) => {
    const { turns, preferences } = await view(api)
    assert.equal(preferences.mode, 'local')
    assert.deepEqual(preferences.aliases[0].values, ['语言工具'])
    assert.equal(turns.find(t => t.id === original.id).reply, 'Received · ' + original.text)
    assert.equal(turns.find(t => t.id === split.id).status, 'choose')
    assert.equal((await api(original)).duplicate, true)
    await api({ action: 'split', id: split.id })
    const children = (await view(api)).turns.filter(t => t.group === split.id)
    assert.equal(children.length, 2)
    for (const child of children) await until(api, child.id)
    await api(next)
    const proposal = await until(api, next.id, ['choose'])
    assert.equal(proposal.reason, 'resume')
    assert.deepEqual(proposal.parts.map(p => p.prior), split.text.split('; '))
  })
  await revert()
  await boot('reverted', async ({ api }) => {
    const { turns } = await view(api)
    assert.equal(turns.find(t => t.id === original.id).status, 'done')
    const pending = turns.find(t => t.id === next.id)
    assert.equal(pending.status, 'choose')
    assert.deepEqual(pending.parts.map(p => p.text), [next.text, next.text])
    console.log('Previous version reopened the profile with its pending two-thread plan')
  })
  await upgrade()
  await boot('upgraded', async ({ api, home }) => {
    const row = (await view(api)).turns.find(t => t.id === next.id)
    assert.equal(row.status, 'choose')
    assert.deepEqual(row.parts.map(p => p.prior), split.text.split('; '))
    await api({ action: 'split', id: next.id })
    assert.equal((await api({ action: 'split', id: next.id })).duplicate, true)
    const children = (await view(api)).turns.filter(t => t.group === next.id)
    assert.equal(children.length, 2)
    for (const child of children) await until(api, child.id)
    const finish = cmd('语言工具 复核术语')
    await api(finish)
    assert.equal((await until(api, finish.id)).target.session, 'locales')
    const calls = (await readFile(join(home, 'calls.ndjson'), 'utf8')).trim().split('\n').map(s => JSON.parse(s))
    assert.equal(calls.filter(c => c.text === original.text).length, 1)
    assert.deepEqual(calls.filter(c => c.text === next.text).map(c => c.session).sort(), ['locales', 'video'])
    console.log('Upgrade preserved aliases, transcript, duplicate protection and both generations of pending previews')
  })
}
