import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { draft, feedbackVersion } from '../src/web/feedback.js'

test('feedback is opt-in and the URL contains only the displayed fields and the template', async () => {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url)))
  assert.equal(feedbackVersion, manifest.version)
  const template = await readFile(new URL('../.github/ISSUE_TEMPLATE/routing.yml', import.meta.url), 'utf8')
  assert.ok(template.includes('id: observation') && template.includes('id: expected'))
  const input = { demo: false, outcome: 'resume', lang: 0 }
  assert.equal(draft(input), undefined)
  for (const lang of [0, 1]) {
    const data = draft({ ...input, lang, expected: 'latest', preset: 'split' })
    const url = new URL(data.url)
    assert.equal(url.origin + url.pathname, 'https://github.com/lishibin/dsh-session-router/issues/new')
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      template: 'routing.yml', title: data.title, observation: data.observation, expected: data.expected,
    })
    assert.match(data.observation, /DSH Web/u)
    assert.doesNotMatch(data.observation, /split/u)
    assert.match(draft({ demo: true, outcome: 'resume', preset: 'resume', expected: 'choose', lang }).observation,
      / · resume\n/u)
  }
})

test('arbitrary fields and fabricated option values cannot enter the feedback draft', () => {
  const privateText = 'PRIVATE-MARKER /Users/private/project?token=private'
  const reference = draft({ demo: true, outcome: 'other', expected: 'choose', lang: 0 })
  for (const value of [privateText, 'constructor', 'toString', '__proto__', null, { name: privateText }, ['name']]) {
    const input = { demo: true, text: privateText, reason: privateText, lang: value, outcome: value, preset: value,
      target: { project: privateText, session: privateText }, summary: [privateText] }
    assert.equal(draft({ ...input, expected: value }), undefined)
    assert.deepEqual(draft({ ...input, expected: 'choose' }), reference)
  }
})
