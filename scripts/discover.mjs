import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'

// Verify the live index in a disposable, empty DSH profile. A changed
// repository, version, commit or unexpected source must stop before Install.
export async function discoverInstall({ dsh, env, work, home, install }) {
  assert.equal(env.DSH_HOME, home)
  assert.equal(env.ROUTER_TEST_HOME, home)
  const dir = '.lab/discover'
  await mkdir(dir, { recursive: true })
  const child = spawn(dsh, ['web', '--no-open', '--host', '127.0.0.1', '--port', '0'], {
    cwd: work, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...env, ROUTER_DISCOVER: '1', NODE_OPTIONS: '--import=' + new URL('../test/local-fetch.mjs', import.meta.url).href },
  })
  let log = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', bytes => { log = (log + bytes).slice(-8000) })
  const stopped = new Promise(resolve => child.once('close', resolve))
  let browser
  let page
  let stage = 'launch'
  const shot = name => page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
  try {
    let url
    for (let i = 0; i < 180 && child.exitCode === null; i++) {
      url = log.match(/dsh web: (http:\/\/127.0.0.1:\d+\/\?token=\S+)/u)?.[1]
      if (url) break
      await delay(200)
    }
    assert.ok(url, 'Temporary DSH Web failed to start')
    browser = await chromium.launch({
      headless: true,
      ...(process.env.DSH_CHROME_PATH ? { executablePath: process.env.DSH_CHROME_PATH } : { channel: 'chrome' }),
    })
    page = await browser.newPage({ locale: 'en-US', viewport: { width: 1320, height: 860 } })
    page.setDefaultTimeout(12000)
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    const button = name => page.getByRole('button', { name, exact: true }).first()
    const consent = button('Continue')
    await page.addLocatorHandler(consent, () => consent.click())
    const key = page.getByRole('button', { name: /API Key/iu }).first()
    await page.addLocatorHandler(key, () => key.press('Escape'))
    stage = 'open Plugins'
    await page.getByText('Plugins', { exact: true }).first().click({ timeout: 25_000 })
    stage = 'enable Custom plugin indexes'
    const toggle = page.getByLabel('Enable Custom plugin indexes', { exact: true }).first()
    await toggle.click()
    stage = 'open Discover'
    await page.getByText('Discover', { exact: true }).first().click()
    stage = 'add source'
    await button('Add index source').click()
    const address = page.getByPlaceholder('https://example.com/index.json')
    await address.fill('https://lishibin.github.io/dsh-session-router/index.json')
    await address.press('Enter')
    stage = 'load listing'
    await button('Install One Chat').waitFor({ timeout: 30_000 })
    await page.keyboard.press('Escape')
    await address.waitFor({ state: 'hidden' })
    await page.waitForFunction(() => [...document.images].some(img =>
      img.complete && img.naturalWidth && img.src.includes('mark.svg')) || document.querySelector('li img')?.naturalWidth,
    undefined, { timeout: 5000 }).catch(() => {})
    await shot('listing')
    await button('Install One Chat').click()
    stage = 'check pin'
    const confirm = page.getByRole('dialog').last()
    await confirm.getByText(install.version, { exact: true }).waitFor()
    const facts = (await confirm.locator('dd code').allTextContents()).map(s => s.trim())
    const pinned = 'git+https://github.com/lishibin/dsh-session-router.git#'
    assert.ok(install.source.startsWith(pinned))
    assert.deepEqual(facts, ['https://github.com/lishibin/dsh-session-router', install.source.slice(pinned.length)])
    await shot('pin')
    stage = 'install pinned bundle'
    await confirm.getByRole('button', { name: 'Install', exact: true }).click()
    const enable = button('Enable now')
    await enable.waitFor({ timeout: 100_000 })
    const manifest = JSON.parse(await readFile(join(home, 'profiles/web/package.json'), 'utf8'))
    assert.ok(manifest.dependencies['dsh-session-router'].includes(install.source.slice(pinned.length)))
    await shot('enable')
    stage = 'enable One Chat'
    await enable.click()
    await enable.waitFor({ state: 'hidden', timeout: 25_000 })
    await page.waitForFunction(async () => {
      const res = await fetch('/dsh-session-router/', { cache: 'no-store' })
      return res.ok && (await res.text()).includes('id="composer"')
    }, undefined, { timeout: 25_000, polling: 500 })
    await shot('installed')
    console.log('Live Discover index, confirmation, pinned installation and activation passed')
  } catch (err) {
    console.error('Discover failed at ' + stage)
    if (page) await shot('failure').catch(() => {})
    throw new Error(String(err.message).replace(/token=[^\s&]+/giu, 'token=[hidden]').slice(0, 600))
  } finally {
    await browser?.close()
    child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
    await stopped
    clearTimeout(timer)
  }
}
