import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'

export async function browserCheck({ entry, phase }) {
  const locale = phase === 'fresh' ? 'zh-CN' : 'en-US'
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.DSH_CHROME_PATH ? { executablePath: process.env.DSH_CHROME_PATH } : { channel: 'chrome' }),
  })
  const page = await browser.newPage({
    locale, viewport: { width: 1320, height: 860 }, colorScheme: phase === 'fresh' ? 'light' : 'dark',
  })
  const dir = join('.lab', process.argv.includes('--next') ? 'screens-next' : 'screens')
  await mkdir(dir, { recursive: true })
  const shot = name => page.screenshot({ path: join(dir, phase + '-' + name + '.png'), animations: 'disabled' })
  const errors = []
  page.setDefaultTimeout(9000)
  const redact = message => message.replace(/token=[^\s&]+/g, '[hidden]')
  page.on('pageerror', error => errors.push(redact(error.message.slice(0, 240))))
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(redact(msg.text().slice(0, 240)))
  })
  page.on('response', async res => {
    if (res.url().includes('/dsh-session-router/') && !res.ok()) {
      const h = await res.request().allHeaders()
      const info = { path: new URL(res.url()).pathname, origin: h.origin, site: h['sec-fetch-site'], cookie: !!h.cookie }
      errors.push('One Chat HTTP ' + res.status() + ' ' + JSON.stringify(info) + ' ' + (await res.text().catch(() => '')).slice(0, 80))
    }
  })
  let stage = 'open'
  try {
    await page.goto(entry, { waitUntil: 'domcontentloaded' })
    const consent = page.getByRole('button', { name: /^(继续|Continue|我已了解|我知道了)$/ }).first()
    await page.addLocatorHandler(consent, () => consent.click())
    const prompt = page.getByRole('button', { name: /API Key/i }).first()
    await page.addLocatorHandler(prompt, () => prompt.press('Escape'))
    await page.getByText(/^(插件|Plugins)$/).first().waitFor({ timeout: 20_000 })
    const item = page.getByText(/^(总会话|One Chat)$/).first()
    if (!await item.isVisible()) await page.getByText(/^(更多|More)$/).first().click()
    await item.waitFor()
    const frame = page.locator('iframe[title="总会话"],iframe[title="One Chat"]')
    await frame.waitFor({ timeout: 6000 })
    stage = 'panel'
    const panel = page.frameLocator('iframe[title="总会话"],iframe[title="One Chat"]')
    const input = panel.locator('#input')
    const prior = panel.locator('.clarify .summary section p')
    await input.waitFor()
    const wait = selector => panel.locator(selector).first().waitFor({ state: 'visible' })
    const click = selector => panel.locator(selector).first().click()
    const send = async text => { await input.fill(text); await input.press('Enter') }
    await panel.locator('#projects small, #offline:not([hidden])').first().waitFor()
    await wait('#projects small')
    await shot('home')
    stage = 'compose'
    await input.fill('FrameTwice')
    await input.press('Shift+Enter')
    assert.match(await input.inputValue(), /\n/u)
    await input.evaluate(node => node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true })))
    assert.notEqual(await input.inputValue(), '')
    await send('FrameTwice 给产品演示想一句开场白')
    await wait('.rich')
    await panel.getByText('「给我一个网址，十五秒看懂你的产品。」', { exact: true }).last().waitFor()
    if (phase === 'fresh') {
      await send('Locale Pinch 把“添加语言”翻译成日文')
      await panel.getByText('言語を追加', { exact: true }).waitFor()
      stage = 'paired continuation preview'
      await send('继续下一步工作')
      await wait('.clarify .summary')
      assert.deepEqual(await prior.allTextContents(),
        ['FrameTwice 给产品演示想一句开场白', 'Locale Pinch 把“添加语言”翻译成日文'])
      await shot('resume')
      stage = 'local feedback preview'
      await click('.clarify button[aria-label="反馈这次路由"]')
      assert.equal(await panel.locator('.report-link').count(), 0)
      await panel.locator('.report-choice').selectOption('latest')
      const url = new URL(await panel.locator('.report-link').getAttribute('href'))
      assert.equal(url.origin + url.pathname, 'https://github.com/lishibin/dsh-session-router/issues/new')
      assert.equal(url.searchParams.get('template'), 'routing.yml')
      assert.equal(await panel.locator('.report-link').getAttribute('referrerpolicy'), 'no-referrer')
      assert.doesNotMatch(decodeURIComponent(url.href), /token|FrameTwice|Locale Pinch|添加语言|继续下一步工作|127\.0\.0\.1/u)
      await shot('feedback')
      await click('#close')
      await click('.clarify .choices button.muted')
      await panel.locator('.clarify').waitFor({ state: 'hidden' })
      assert.equal(await panel.getByText('Received · 继续下一步工作', { exact: true }).count(), 0)
      await send('继续，再给一个更简短的版本')
      await panel.getByText('追加', { exact: true }).waitFor()
      await shot('conversation')
    }
    if (phase === 'fresh') {
      stage = 'rapid consecutive input'
      await input.evaluate(node => {
        for (const text of ['Locale Pinch 查找术语', '继续检查标点']) {
          node.value = text
          node.dispatchEvent(new Event('input'))
          node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
        }
      })
      await panel.getByText('Received · Locale Pinch 查找术语', { exact: true }).waitFor()
      await panel.getByText('Received · 继续检查标点', { exact: true }).waitFor()
      assert.equal(await input.inputValue(), '')
    }
    stage = 'ambiguity'
    const next = phase === 'fresh' ? 'Which task should we try next?' : 'Which task should we try after restart?'
    await send(next)
    await wait('.clarify')
    await shot('choice')
    await click('.choices button')
    if (await panel.locator('#sheet').isVisible()) await click('.thread-option')
    await panel.locator('.clarify').waitFor({ state: 'hidden' })
    await panel.getByText('Received · ' + next, { exact: true }).last().waitFor()
    if (phase === 'fresh') {
      stage = 'separate project requests'
      await send('FrameTwice：调整字幕\nLocale Pinch：校对日语')
      await wait('.clarify .summary')
      await shot('split')
      await click('.clarify button.primary')
      await panel.getByText('Received · FrameTwice：调整字幕', { exact: true }).last().waitFor()
      await panel.getByText('Received · Locale Pinch：校对日语', { exact: true }).last().waitFor()
      stage = 'confirmed group continuation'
      await send('好，继续下一阶段工作。')
      await wait('.clarify .summary')
      assert.deepEqual(await prior.allTextContents(), ['FrameTwice：调整字幕', 'Locale Pinch：校对日语'])
      await click('.clarify button.primary')
      const resumed = panel.getByText('Received · 好，继续下一阶段工作。', { exact: true })
      await resumed.nth(1).waitFor()
      assert.equal(await resumed.count(), 2)
      stage = 'DSH user question'
      await send('FrameTwice [question]')
      await wait('.turn .status button.primary')
      await click('.turn .status button.primary')
      const dialog = page.locator('dialog[data-router-review]')
      await dialog.waitFor()
      await dialog.getByText('Wide', { exact: true }).first().waitFor()
      await shot('question')
      await dialog.getByText('Wide', { exact: true }).first().click()
      const submit = dialog.getByRole('button', { name: /提交|确认|Submit|Confirm/ }).first()
      if (await submit.isVisible()) await submit.click()
      await panel.getByText('Selected Wide', { exact: true }).last().waitFor()
      stage = 'DSH approval'
      await send('FrameTwice [approval]')
      await wait('.turn .status button.primary')
      await click('.turn .status button.primary')
      await dialog.waitFor()
      await dialog.getByText(/Simulated permission/).first().waitFor()
      await shot('approval')
      await dialog.getByRole('button', { name: /拒绝|Reject|Deny/ }).first().click()
      await panel.getByText('Approval rejected', { exact: true }).last().waitFor()
    }
    stage = 'summary'
    await click('#overview')
    await wait('.summary')
    await shot('summary')
    stage = 'projects'
    await click('#projects')
    await wait('.project-setting')
    await shot('projects')
    await click('#close')
    if (phase === 'fresh') {
      stage = 'project aliases'
      await click('#projects')
      const field = panel.locator('.project-setting').filter({ hasText: 'FrameTwice' }).locator('input[type="text"]')
      await field.fill('录屏，宣传片')
      await click('#actions .primary')
      await panel.locator('dialog').waitFor({ state: 'hidden' })
      await send('宣传片 帮我列一个镜头清单')
      await panel.getByText('Received · 宣传片 帮我列一个镜头清单', { exact: true }).waitFor()
      stage = 'explicit confirmation'
      await click('#settings')
      await click('input[value="confirm"]')
      await click('#actions .primary')
      await panel.locator('dialog').waitFor({ state: 'hidden' })
      await send('Locale Pinch 帮我确认术语表')
      await wait('.clarify button.primary')
      await click('.clarify button.primary')
      await panel.getByText('Received · Locale Pinch 帮我确认术语表', { exact: true }).waitFor()
      await click('#settings')
      await click('input[value="auto"]')
      await click('#actions .primary')
      await panel.locator('dialog').waitFor({ state: 'hidden' })
      stage = 'one-shot and pinned target'
      await click('#target')
      await panel.locator('.group').filter({ hasText: 'Orchard' }).locator('.option button.square').first().click()
      await wait('#target.selected')
      assert.match(await panel.locator('#target').innerText(), /Orchard/)
      await click('#unpin')
      await panel.locator('#target.selected').waitFor({ state: 'hidden' })
    }
    stage = 'phone'
    await page.setViewportSize({ width: 395, height: 800 })
    await wait('#input')
    await shot('phone')
    await click('#target')
    await wait('.group')
    await shot('picker')
    await click('#close')
    for (const width of [320, 375, 768, 1366]) {
      await page.setViewportSize({ width, height: 790 })
      const over = await panel.locator('body').evaluate(n => n.scrollWidth - n.clientWidth)
      assert.ok(over < 2, 'No horizontal overflow at width ' + width)
    }
    assert.deepEqual(errors.filter(e => /SessionProvider|One Chat|dsh-session-router|TypeError|[Ss]lot|ReferenceError|Content Security Policy/i.test(e)), [])
    console.log('Browser UI passed · ' + locale)
  } catch (error) {
    await shot('failure')
    console.error('Browser failure during ' + stage, errors.slice(-6))
    throw error
  } finally {
    await browser.close()
  }
}
