import test from 'node:test'
import assert from 'node:assert/strict'
import { Playground, samples, messageText } from '../site/session.js'
import { assets } from '../scripts/site.mjs'
import { route } from '../src/routing.mjs'
import { readFile } from 'node:fs/promises'

test('demo samples use local plugin routing in both languages', async () => {
  for (const lang of [0, 1]) {
    const demo = await new Playground().start(lang)
    for (const key of ['follow', 'previous']) await demo.send(samples[key][lang], lang, true)
    assert.deepEqual(demo.rows.map(row => row.reason), ['name', 'name', 'follow', 'previous'])
    assert.deepEqual(demo.history().map(p => p.target.project), ['video', 'locale', 'locale', 'video'])
    assert.equal(messageText(demo.rows[0], 1 - lang), samples.intro[1 - lang])
    const typed = await demo.send(samples.follow[lang], lang)
    assert.equal(messageText(typed, 1 - lang), samples.follow[lang])
  }
})

test('splitting is opt-in and keeps the exact excerpt in each history', async () => {
  const demo = await new Playground().start(0)
  const row = await demo.send('FrameTwice: Check captions\nLocale Pinch: Review JSON', 1)
  assert.equal(demo.pending.plan.length, 2)
  assert.equal(demo.history().length, 2)
  assert.equal(await demo.send('continue', 1), undefined)
  assert.equal(demo.resolve(row.id - 1, 'split'), false)
  assert.equal(demo.resolve(row.id, 'split'), true)
  assert.equal(demo.resolve(row.id, 'split'), false)
  assert.deepEqual(demo.history().slice(2).map(p => p.text), ['FrameTwice: Check captions', 'Locale Pinch: Review JSON'])
  const follow = await demo.send('继续', 0)
  assert.equal(follow.reason, 'resume')
  assert.deepEqual(follow.pending.plan.map(p => p.source[0]), ['FrameTwice: Check captions', 'Locale Pinch: Review JSON'])
  assert.equal(demo.resolve(follow.id, 'cancel'), true)
  assert.equal(demo.history().length, 4)
  const next = await demo.send('继续', 0)
  assert.equal(next.reason, 'resume')
  assert.equal(demo.resolve(next.id, 'split'), true)
  assert.deepEqual(demo.history().slice(4).map(p => p.text), ['继续', '继续'])
})

test('paired demo tasks keep their own language and require one explicit confirmation', async () => {
  for (const lang of [0, 1]) {
    const demo = await new Playground().start(lang)
    demo.confirm = true
    const plan = await demo.send(samples.resume[lang], lang, true)
    assert.equal(plan.reason, 'resume')
    assert.deepEqual(plan.pending.plan.map(p => p.source), [samples.intro, samples.translate])
    assert.equal(demo.history().length, 2)
    assert.ok(demo.resolve(plan.id, 'split'))
    assert.equal(demo.resolve(plan.id, 'split'), false)
    assert.equal(plan.reason, 'resumed')
    assert.deepEqual(demo.history().slice(2).map(p => p.target.session), ['opening', 'japanese'])
    const next = await demo.send('继续', 0)
    assert.deepEqual(next.pending.plan.map(p => p.source), [samples.intro, samples.translate])
    demo.confirm = false
    assert.equal(demo.resolve(next.id, 'pick', next.pending.plan[0].target), true)
    assert.equal((await demo.send('继续', 0)).parts[0].target.session, 'opening')
  }
})

test('manual and cancelled decisions cannot post to an unrelated thread', async () => {
  const demo = await new Playground().start(1)
  const row = await demo.send('Please fix that error', 1)
  assert.ok(demo.pending)
  assert.equal(demo.resolve(row.id, 'pick', { project: 'locale', session: 'opening' }), false)
  assert.equal(demo.resolve(row.id, 'cancel'), true)
  assert.equal(demo.history().length, 2)
  demo.confirm = true
  const reviewed = await demo.send('FrameTwice continue', 1)
  assert.ok(reviewed.pending.suggested)
  assert.equal(demo.resolve(reviewed.id, 'pick', reviewed.pending.suggested), true)
  assert.equal(demo.history().at(-1).target.project, 'video')
  assert.equal((await demo.send('/status', 1)).summary.length, 2)
  assert.equal(demo.history().length, 3)
})

test('new native thread examples, aliases and bounded tab history', async () => {
  const demo = await new Playground().start(1)
  const next = await demo.send('录屏 新开一个会话', 0)
  const latest = next.parts[0].target
  assert.equal(latest.project, 'video')
  assert.notEqual(latest.session, 'opening')
  assert.deepEqual((await demo.send('continue', 1)).parts[0].target, latest)
  assert.equal(await demo.send('  ', 1), undefined)
  assert.equal(await demo.send('X'.repeat(2001), 1), undefined)
  for (let i = 0; i < 70; i++) await demo.send('Locale Pinch, start a new thread', 1)
  assert.equal(demo.rows.length, 60)
  assert.ok(demo.extra.length <= 60)
})

test('the static distribution uses the production router and only public assets', async () => {
  const files = await assets()
  assert.ok(files.get('routing.js').includes(route.toString()))
  for (const name of files.keys()) {
    assert.match(name, /^(?:\.nojekyll|LICENSE|[a-z-]+\.(?:html|js|css|svg|json|png|txt))$/u)
    if (name.endsWith('.js')) {
      assert.doesNotMatch(String(files.get(name)), /\b(?:fetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|innerHTML|eval\(|node:)/u)
    }
  }
  assert.ok(String(files.get('index.html')).includes("connect-src 'none'"))
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url)))
  const index = JSON.parse(files.get('index.json'))
  assert.equal(index.plugins[0].name, manifest.name)
  assert.equal(index.plugins[0].versions[0].engines.dsh, manifest.engines.dsh)
  assert.ok(files.has(index.plugins[0].icon))
})
