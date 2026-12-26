import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { serve } from './site.mjs'
import index from '../site/index.json' with { type: 'json' }

const capture = process.argv.includes('--screens')
const destination = '.lab/demo-screens'
const live = process.argv.includes('--live')
const server = live ? { url: 'https://lishibin.github.io/dsh-session-router/', close() {} } : await serve()
let browser
try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.DSH_CHROME_PATH ? { executablePath: process.env.DSH_CHROME_PATH } : { channel: 'chrome' }),
  })
  if (capture) await mkdir(destination, { recursive: true })
  const errors = []
  const localAssets = new URL(server.url).origin
  async function open(locale, width, height, mobile = false) {
    const context = await browser.newContext({ locale, viewport: { width, height }, isMobile: mobile,
      hasTouch: mobile, reducedMotion: 'reduce', serviceWorkers: 'block' })
    // Isolate clipboard tests from the developer's actual clipboard.
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: {
        writeText: async text => { window.lastCopied = text },
      } })
    })
    const page = await context.newPage()
    const traffic = []
    page.setDefaultTimeout(live ? 45_000 : 4800)
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
    page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
    await context.route('**/*', req => {
      const url = req.request().url()
      traffic.push(url)
      if (new URL(url).origin !== localAssets || req.request().method() !== 'GET') {
        errors.push('Unexpected network request')
        return req.abort()
      }
      return req.continue()
    })
    await page.goto(server.url, { waitUntil: 'load' })
    await page.waitForSelector('#turn-2 .answer')
    const shot = async name => {
      if (capture) await page.screenshot({ path: destination + '/' + name + '.png', animations: 'disabled' })
    }
    const layout = async () => {
      const issues = await page.evaluate(() => {
        const out = []
        for (const selector of ['body', 'main', '.mast', '.chat', '#write', '#log', '#inspector', '#dialog-content']) {
          const n = document.querySelector(selector)
          if (n.offsetWidth && n.scrollWidth > n.clientWidth + 1) out.push(selector + ' overflow')
        }
        const rect = document.querySelector('#log').getBoundingClientRect()
        if (rect.height < 90) out.push('log too short')
        const btn = document.querySelector('#send').getBoundingClientRect()
        if (btn.bottom > innerHeight + 1 || btn.right > innerWidth + 1) out.push('inaccessible send')
        const area = document.querySelector('textarea').getBoundingClientRect()
        if (area.width < 110) out.push('narrow composer')
        const ids = [...document.querySelectorAll('[id]')].map(n => n.id)
        if (new Set(ids).size !== ids.length) out.push('duplicate id')
        for (const use of document.querySelectorAll('svg use')) {
          if (!use.parentElement.getBoundingClientRect().width) continue
          if (!use.getBBox()?.width) out.push('missing icon ' + use.getAttribute('href'))
        }
        if (!document.querySelector('a#github svg')) out.push('missing GitHub link')
        return out
      })
      assert.deepEqual(issues, [], locale + ' ' + width + '×' + height + ' ' + issues.join(', '))
    }
    const close = () => context.close()
    await layout()
    return { page, layout, traffic, shot, close }
  }

  async function trial(page, layout, traffic, shot, base, direct = false) {
    const click = selector => page.locator('#sheet ' + selector).first().click()
    const choose = id => click('[data-pick=' + id + ']')
    const pos = traffic.length
    const before = await page.locator('#log').textContent()
    const value = await page.inputValue('#text')
    const step = async n => {
      assert.match(await page.locator('#dialog-title').innerText(), new RegExp(n + ' / 3'))
      assert.equal(await page.locator('.trial-option').count(), 4)
      if (page.viewportSize().height >= 568) {
        const visible = await page.locator('.trial-option').last().evaluate(node =>
          node.getBoundingClientRect().bottom <= node.closest('#dialog-content').getBoundingClientRect().bottom + 1)
        assert.ok(visible, base + ' · ' + n + ' · all choices should be visible')
      }
      assert.equal(await page.locator('.trial-history strong').count(), 2)
      assert.equal(await page.locator('.trial a, .trial-result').count(), 0)
      assert.equal(await page.evaluate(() => document.activeElement.id), 'dialog-title')
      await layout()
    }
    await step(1)
    const original = await page.locator('.trial-context').innerText()
    await shot(base + '-trial')
    await choose('video')
    await step(2)
    await click('.trial-language')
    assert.notEqual(await page.locator('.trial-context').innerText(), original)
    await click('.back')
    await click('.trial-language')
    await step(1)
    assert.equal(await page.locator('.trial-context').innerText(), original)
    await choose('locale')
    await choose('locale')
    await step(3)
    await shot(base + '-joint')
    await choose('ask')
    assert.equal(await page.locator('.trial-result').count(), 3)
    assert.equal(await page.locator('.trial-result.different').count(), 1)
    assert.equal(await page.locator('.trial a[href*="github.com"]').count(), 0)
    await layout()
    await shot(base + '-results')
    await click('.trial-review')
    assert.equal(await page.locator('.trial a').last().getAttribute('href'),
      'https://github.com/deepseek-ai/deepseek-harness/discussions/16626')
    const link = page.locator('.trial a').first()
    const draft = new URL(await link.getAttribute('href'))
    assert.equal(draft.origin + draft.pathname, 'https://github.com/lishibin/dsh-session-router/issues/new')
    assert.equal(draft.searchParams.get('template'), 'routing.yml')
    assert.equal(await link.getAttribute('referrerpolicy'), 'no-referrer')
    assert.equal(await link.getAttribute('rel'), 'noopener noreferrer')
    const copy = await page.locator('.trial code').textContent()
    for (const field of ['title', 'observation', 'expected']) assert.ok(copy.includes(draft.searchParams.get(field)))
    assert.doesNotMatch(copy, /FrameTwice|Locale Pinch|PRIVATE|should-never-load|\/Users/u)
    assert.match(copy, /Trial 1/u)
    await layout()
    await shot(base + '-draft')
    await click('.code-line button')
    assert.equal(await page.evaluate(() => window.lastCopied), copy)
    await click('.back')
    await click('.trial-again')
    await step(1)
    await page.keyboard.press('Escape')
    await page.locator('#sheet').waitFor({ state: 'hidden' })
    if (direct) await page.waitForFunction(() => !new URL(location.href).searchParams.has('demo'))
    assert.equal(await page.locator('#log').textContent(), before)
    assert.equal(await page.inputValue('#text'), value)
    assert.deepEqual(traffic.slice(pos), [], 'No requests during the trial or feedback preview')
  }

  const sizes = [
    ['zh-CN', 1440, 900], ['en-US', 1280, 720], ['zh-CN', 1200, 630], ['zh-CN', 1024, 768],
    ['zh-CN', 390, 844, true], ['en-US', 360, 740, true], ['zh-CN', 320, 568, true],
    ['en-US', 844, 390, true], ['zh-CN', 768, 1024, true], ['en-US', 320, 568, true],
    ['en-US', 1200, 630], ['zh-CN', 375, 667, true], ['en-US', 390, 844, true],
  ]
  if (!live) for (const [locale, width, height, mobile] of sizes) {
    const { page, layout, traffic, shot, close } = await open(locale, width, height, mobile)
    const base = locale.slice(0, 2) + '-' + width
    assert.equal(await page.locator('#log').evaluate(n => n.scrollTop), 0)
    const overflow = await page.locator('#examples').evaluate(n => n.scrollWidth - n.clientWidth)
    assert.ok(overflow <= 1, base + ' examples overflow by ' + overflow)
    const inView = await page.locator('#turn-1 .bubble').evaluate(n => n.getBoundingClientRect().top >= n.parentElement.parentElement.getBoundingClientRect().top)
    assert.ok(inView, base + ' first prompt not visible')
    if (width === 1200) {
      const bottom = await page.locator('#inspector .workspace').last().evaluate(n => n.getBoundingClientRect().bottom)
      assert.ok(bottom <= height, base + ' project list cut off in share image at ' + bottom)
    }
    await shot(base)
    if (width === 320 || width === 390 || height === 390 || width === 1440) {
      await page.goto(server.url + '?lang=' + locale.slice(0, 2) + '&demo=trial')
      await page.waitForSelector('.trial-options')
      await trial(page, layout, traffic, shot, base, true)
    }
    if (width === 1440 || width === 390) {
      await page.locator('[data-example=split]').click()
      await shot(base + '-split')
      await page.locator('.approve').click()
      await page.locator('#install').click()
      await shot(base + '-install')
    }
    await close()
  }
  if (!live) console.log('Responsive layout and local assets passed on ' + sizes.length + ' screens')
  else console.log('Checking published site ' + server.url)
  for (const [loc, width, height, phone] of [['zh-CN', 1280, 840, false], ['en-US', 375, 812, true]]) {
    const { page, layout, traffic, close, shot } = await open(loc, width, height, phone)
    const click = selector => page.locator(selector).first().click()
    const read = selector => page.locator(selector).first().innerText()
    const send = async text => {
      await page.fill('#text', text)
      if (phone) await click('#send')
      else await page.press('#text', 'Enter')
    }
    const localOnly = traffic.length
    await page.locator('#text').fill('draft')
    await page.dispatchEvent('#text', 'keydown', { key: 'Enter', isComposing: true })
    assert.equal(await page.locator('#log .turn').count(), 2)
    await click('[data-example=follow]')
    assert.equal(await page.inputValue('#text'), 'draft')
    assert.match(await read('#turn-3 .answer'), /Locale Pinch/u)
    assert.match(await read('#turn-3 .reply'), /追加/u)
    await click('[data-example=previous]')
    assert.match(await read('#turn-4 .answer'), /FrameTwice/u)
    await shot('follow-' + width)
    if (phone) {
      await click('#mobile-route button')
      await click('#sheet .stepper button')
      assert.match(await read('#sheet .pipeline'), /Locale Pinch/u)
      await click('#sheet .workspace')
      await click('#sheet .back')
      await click('#close')
    } else {
      await click('#inspector .stepper button')
      assert.match(await read('#inspector .pipeline'), /Locale Pinch/u)
      await click('#turn-4 .byline')
      assert.match(await read('#inspector .pipeline'), /FrameTwice/u)
    }
    await click('[data-example=split]')
    assert.equal(await page.locator('.part').count(), 2)
    assert.ok(await page.locator('#send').isDisabled())
    await click('.approve')
    assert.equal(await page.locator('#turn-5 .answer').count(), 2)
    if (phone) await click('#mobile-route button')
    const scope = phone ? '#sheet' : '#inspector'
    await click(scope + ' .workspace')
    const firstProject = await read('.project-log')
    assert.match(firstProject, /FrameTwice/u)
    assert.doesNotMatch(firstProject, /Locale Pinch/u)
    await page.keyboard.press('Escape')
    await send('continue')
    assert.equal(await page.locator('.resume .part').count(), 2)
    assert.match(await read('.resume'), /给视频写结束语|Write a closing line/u)
    await click('.cancel')
    await click('#mode')
    assert.equal(await page.getAttribute('#mode', 'aria-pressed'), 'true')
    await send('Locale Pinch sample')
    await click('.pick')
    assert.match(await read('#turn-7 .answer'), /Locale Pinch/u)
    await click('#mode')
    await click('#status')
    assert.match(await read('.summary'), /FrameTwice/u)
    const marker = 'FrameTwice <img src="should-never-load" onerror=alert(1)> 这是临时测试'
    await send(marker)
    assert.equal(await read('#turn-9 .bubble'), marker)
    assert.equal(await page.locator('#log img').count(), 0)
    await page.fill('#text', 'keep this draft')
    await click('#language')
    assert.equal(await read('#turn-9 .bubble'), marker)
    assert.equal(await page.inputValue('#text'), 'keep this draft')
    assert.ok(!page.url().includes('should-never-load'))
    if (phone) await click('#mobile-route button')
    await click(scope + ' .report-action')
    assert.equal(await page.locator('#sheet .report-link').count(), 0)
    await page.selectOption('#sheet .report-choice', 'resume')
    const report = new URL(await page.locator('#sheet .report-link').getAttribute('href'))
    assert.equal(report.origin + report.pathname, 'https://github.com/lishibin/dsh-session-router/issues/new')
    assert.equal(report.searchParams.get('template'), 'routing.yml')
    assert.doesNotMatch(decodeURIComponent(report.href), /should-never-load|FrameTwice|Locale Pinch|临时测试|draft/u)
    for (const field of ['title', 'observation', 'expected']) {
      assert.ok((await page.locator('.report-preview').textContent()).includes(report.searchParams.get(field)))
    }
    await layout()
    await shot('feedback-' + width)
    await page.keyboard.press('Escape')
    assert.equal(await page.inputValue('#text'), 'keep this draft')
    await click('#hint')
    await trial(page, layout, traffic, shot, 'draft-' + width)
    assert.deepEqual(traffic.slice(localOnly), [], 'typing and routing must make no requests')
    await click('#install')
    await layout()
    const expected = ['dsh plugin --profile web add github:lishibin/dsh-session-router#v' + index.plugins[0].versions[0].version,
      'https://lishibin.github.io/dsh-session-router/index.json']
    for (const [i, value] of expected.entries()) {
      assert.equal(await page.locator('.code-line code').nth(i).textContent(), value)
      await page.locator('.code-line button').nth(i).click()
      await page.locator('.copy-state').nth(i).waitFor({ state: 'visible' })
      assert.equal(await page.evaluate(() => window.lastCopied), value)
    }
    await page.keyboard.press('Escape')
    await click('#reset')
    await click('#sheet .actions button')
    assert.equal(await page.locator('#log .turn').count(), 9)
    await click('#reset')
    await click('#sheet .primary')
    assert.equal(await page.locator('#log .turn').count(), 2)
    assert.equal(await page.inputValue('#text'), '')
    await send('FrameTwice ' + 'x'.repeat(1950))
    await layout()
    await page.reload()
    await page.waitForSelector('#turn-2 .answer')
    assert.equal(await page.locator('#log .turn').count(), 2)
    assert.equal(await page.inputValue('#text'), '')
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0)
    const beforeNext = traffic.length
    await click('[data-example=resume]')
    const preview = page.locator('#turn-3 .resume')
    assert.equal(await preview.locator('.part').count(), 2)
    assert.equal(await page.locator('#turn-3 .answer').count(), 0)
    await layout()
    await shot('resume-' + width)
    await click('#language')
    assert.match(await preview.innerText(), /FrameTwice/u)
    assert.match(await preview.innerText(), /Locale Pinch/u)
    await click('.resume .approve')
    assert.equal(await page.locator('#turn-3 .answer').count(), 2)
    await send('继续下一步工作')
    await click('.resume summary')
    await click('.resume .pick')
    assert.equal(await page.locator('#turn-4 .answer').count(), 1)
    assert.deepEqual(traffic.slice(beforeNext), [])
    await page.goto(server.url + '?demo=continue&lang=' + (phone ? 'en' : 'zh'))
    await page.waitForSelector('#turn-3 .resume')
    await layout()
    await click('#hint')
    await click('#close')
    assert.equal(await page.locator('.resume .part').count(), 2)
    await click('.resume .cancel')
    assert.equal(await page.locator('#turn-3 .answer').count(), 0)
    await page.goto(server.url + '?lang=' + (phone ? 'en' : 'zh') + '&demo=trial')
    await page.waitForSelector('.trial-options')
    await trial(page, layout, traffic, shot, 'link-' + width, true)
    await close()
    console.log('Follow-up, split, review, trials, clipboard, reset and privacy checks passed · ' + loc)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  server.close()
}
