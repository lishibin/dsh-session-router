import assert from 'node:assert/strict'
import test from 'node:test'
import { caption, choices, compare, expectedLine, marker, scenarios } from '../site/trial.js'
import { assets } from '../scripts/site.mjs'

test('three independent cases exercise local routing and distinguish separate vs joint messages', async () => {
  const build = await assets()
  assert.ok(build.get('trial.js').includes("from './feedback.js'"))
  assert.doesNotMatch(build.get('trial.js'), /\.\.\//u)
  const index = JSON.parse(build.get('index.json'))
  assert.equal(marker, 'One Chat v' + index.plugins[0].versions[0].version + ' · Trial 1')
  for (const lang of [0, 1]) {
    const picks = ['video', 'both', 'locale']
    const result = await compare(picks, lang)
    assert.deepEqual(result.actual, ['both', 'locale', 'ask'])
    assert.equal(scenarios[1].prompt[lang], scenarios[2].prompt[lang])
    const lines = result.observation.split('\n')
    assert.equal(lines.shift(), marker)
    assert.equal(lines.length, 3)
    for (const [i, scenario] of scenarios.entries()) {
      assert.ok(lines[i].includes(caption(scenario, lang)))
      assert.ok(lines[i].includes(choices[result.actual[i]][lang]))
      assert.ok(result.expected.includes(choices[picks[i]][lang]))
    }
    const url = new URL(result.url)
    assert.equal(url.origin + url.pathname, 'https://github.com/lishibin/dsh-session-router/issues/new')
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      template: 'routing.yml', title: result.title, observation: result.observation, expected: result.expected,
    })
    for (const field of [result.title, result.observation, result.expected]) assert.ok(result.text.includes(field))
    assert.doesNotMatch(result.text, /FrameTwice|Locale Pinch|\/demo\//u)
  }
})

test('all 64 choice combinations make distinct, bounded drafts in each language', async () => {
  const ids = Object.keys(choices)
  for (const lang of [0, 1]) {
    const unique = new Set()
    for (const a of ids) for (const b of ids) for (const c of ids) {
      const draft = await compare([a, b, c], lang)
      assert.ok(draft.url.length < 1600)
      unique.add(draft.expected)
      assert.deepEqual(draft.actual, ['both', 'locale', 'ask'])
    }
    assert.equal(unique.size, 64)
  }
})

test('no incomplete, forged or free-form answers reach an issue URL', async () => {
  const secret = '/Users/me/PRIVATE?token=demo'
  const picks = ['both', 'ask', 'video']
  for (const key of [secret, '__proto__', 'toString', 'constructor', [], ['locale'], null, undefined]) {
    assert.equal(expectedLine(['video', key, 'ask'], 1), undefined)
    assert.equal(await compare(picks, key), undefined)
  }
  for (const invalid of [picks.slice(0, 2), [...picks, secret], Array(3), {}, null, secret]) {
    assert.equal(await compare(invalid, 0), undefined)
  }
  const data = await compare(Object.assign([...picks], { text: secret }), 1)
  assert.deepEqual(data, await compare(picks, 1))
})
