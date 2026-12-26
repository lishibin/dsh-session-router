import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { startModel } from './adapter-fixture.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const dsh = process.argv.includes('--next') ? join(root, '.lab/next/node_modules/.bin/dsh')
  : process.env.DSH_BIN ? resolve(process.env.DSH_BIN) : 'dsh'
const clean = value => value.replace(/token=[^\s&]+/gi, 'token=[hidden]').replace(/\x1B\[[0-9;]*m/g, '')

// Exercise each public installation path using a fresh profile. Keep the
// source fixed to this project even when a local index is edited.
async function installSource(pkg, home, run, hostVersion) {
  const options = ['--release', '--github', '--index', '--published'].filter(flag => process.argv.includes(flag))
  const override = process.env.ROUTER_PACKAGE
  assert.ok(options.length + Number(Boolean(override)) <= 1, 'Select one installation source')
  const [option] = options
  if (!option) return { source: override ? resolve(override)
    : join(home, run('npm', ['pack', '--silent', '--pack-destination', home], root)) }
  if (option === '--release') {
    console.log('Using the release tarball ' + pkg.name + '@' + pkg.version)
    return { source: join(root, pkg.name + '-' + pkg.version + '.tgz') }
  }
  const index = JSON.parse(await readFile(join(root, 'site/index.json'), 'utf8'))
  const plugin = index.plugins.find(p => p.name === pkg.name)
  const { source, version } = plugin.versions[0]
  assert.equal(source.type, 'git')
  assert.equal(source.url, 'https://github.com/lishibin/dsh-session-router')
  assert.match(source.commit, /^[a-f\d]{40}$/u)
  assert.match(version, /^\d+\.\d+\.\d+$/u)
  const locations = {
    '--github': 'github:lishibin/dsh-session-router#v' + version,
    '--index': 'git+' + source.url + '.git#' + source.commit,
    '--published': source.url + '/releases/download/v' + version + '/' + pkg.name + '-' + version + '.tgz',
  }
  if (option === '--index') {
    const req = createRequire(join(root, '.lab/next/package.json'))
    const fromHost = name => import(pathToFileURL(req.resolve('@deepseek-ai/' + name)))
    const { parseMarketIndex, marketInstallTarget } = await fromHost('dsh-plugin-market-index')
    const { evaluatePluginCompatibility } = await fromHost('dsh-app-boot')
    const parsed = parseMarketIndex(index, 'https://lishibin.github.io/dsh-session-router/index.json')
    const bundle = parsed.plugins.find(p => p.name === pkg.name)
    const selected = bundle.versions[0]
    assert.equal(evaluatePluginCompatibility({ name: pkg.name, version, engines: selected.engines }, {}, hostVersion), undefined)
    const { spec } = marketInstallTarget(pkg.name, selected)
    assert.equal(spec, locations[option])
    console.log('DSH index parser, version compatibility and commit pin verified')
  }
  console.log('Testing public installation from ' + locations[option])
  return { source: locations[option], version }
}

export async function withProfile(test) {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'router-test-')))
  const model = await startModel(home)
  const work = join(home, 'Work')
  await mkdir(work)
  const env = Object.fromEntries(['HOME', 'PATH', 'TMPDIR', 'LANG', 'SystemRoot', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PNPM_HOME']
    .filter(key => process.env[key]).map(key => [key, process.env[key]]))
  Object.assign(env, {
    DSH_HOME: home, ROUTER_TEST_HOME: home, DSH_TELEMETRY_MODE: 'DISABLED',
    DEEPSEEK_API_KEY: 'sk-test-fixture-no-network', DEEPSEEK_BASE_URL: model.base, NO_COLOR: '1',
    npm_config_registry: 'https://registry.npmjs.org/',
  })
  const run = (file, args, cwd = work) => {
    const result = spawnSync(file, args, { cwd, env, encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024 })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(clean(result.stderr + '\n' + result.stdout).slice(-2400))
    return result.stdout.trim()
  }
  try {
    const version = run(dsh, ['--version'])
    console.log('Testing DSH ' + version)
    const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
    const install = await installSource(pkg, home, run, version)
    const upgrading = process.argv.includes('--upgrade')
    const installed = join(home, 'profiles/web/node_modules', pkg.name, 'package.json')
    const verify = async expected => {
      const info = JSON.parse(await readFile(installed, 'utf8'))
      assert.equal(info.name, pkg.name)
      assert.equal(info.version, expected)
      assert.equal(info.dsh.client.platform, 'web')
    }
    const add = source => run(dsh, ['plugin', '--profile', 'web', 'add', source])
    const expected = install.version ?? pkg.version
    const previous = join(root, 'dsh-session-router-0.1.0.tgz')
    if (upgrading) {
      assert.ok(!process.argv.includes('--discover'), 'Use a CLI install source for upgrade checks')
      assert.equal(createHash('sha256').update(await readFile(previous)).digest('hex'),
        '54cad8fb5286f051968b63f7058c43c40b00497756a4476b733a581603d21340')
      run(dsh, ['web', '--dump-config'])
      add(previous)
    } else if (process.argv.includes('--discover')) {
      assert.ok(process.argv.includes('--index') && process.argv.includes('--next'),
        'Discover requires --index and --next')
      const { discoverInstall } = await import('./discover.mjs')
      await discoverInstall({ dsh, env, work, home, install })
    } else {
      if (!install.version) run(dsh, ['web', '--dump-config'])
      add(install.source)
    }
    const initial = upgrading ? '0.1.0' : expected
    await verify(initial)
    const patch = join(home, 'fixture.yml')
    const fixture = join(home, 'fixture.mjs')
    await writeFile(fixture, await readFile(new URL('../test/fixture.mjs', import.meta.url)))
    await writeFile(patch, '- insert:\n    - id: router-test\n      name: ' + JSON.stringify(pathToFileURL(fixture).href) + '\n')
    console.log('Installed ' + pkg.name + '@' + initial + ' in an isolated Web profile')
    await test({
      home, version,
      revert: upgrading ? async () => {
        add(previous)
        await verify('0.1.0')
      } : undefined,
      upgrade: upgrading ? async () => {
        add(install.source)
        await verify(expected)
        console.log('Upgraded the temporary Web profile to ' + expected)
      } : undefined,
      boot: (phase, runTest) => boot({ phase, runTest, env, patch, work, home }),
    })
    run(dsh, ['plugin', '--profile', 'web', 'remove', 'dsh-session-router'])
    const manifest = JSON.parse(await readFile(join(home, 'profiles/web/package.json'), 'utf8'))
    assert.ok(!manifest.dependencies?.['dsh-session-router'])
    console.log('Removed the plugin from the test profile')
  } finally {
    model.close()
    await rm(home, { recursive: true, force: true, maxRetries: 3 })
  }
}

async function boot({ phase, runTest, env, patch, work, home }) {
  const child = spawn(dsh, ['web', '--patch', patch, '--no-open', '--host', '127.0.0.1', '--port', '0'], {
    env: { ...env, ROUTER_PHASE: phase, NODE_OPTIONS: '--import=' + new URL('../test/local-fetch.mjs', import.meta.url).href },
    cwd: work, stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  const stopped = new Promise(resolve => child.once('close', resolve))
  for (const source of [child.stdout, child.stderr]) source.on('data', bytes => { output += bytes })
  try {
    for (let i = 0; i < 200; i++) {
      if (child.exitCode !== null) break
      const match = output.match(/dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/)
      if (match && await readFile(join(home, 'seed-' + phase), 'utf8').catch(() => '')) {
        const entry = match[1]
        const apiUrl = new URL('/dsh-session-router/api', entry)
        assert.ok([401, 403].includes((await fetch(apiUrl)).status), 'Anonymous access must be denied')
        for (const interactions of ['none', 'answer']) {
          const connect = new URL(entry)
          connect.pathname = '/connect'
          connect.searchParams.set('interactions', interactions)
          const auth = await fetch(connect, { redirect: 'manual' })
          assert.equal(auth.status, 302)
          const credential = auth.headers.get('set-cookie')?.split(';')[0]
          assert.ok(credential)
          const denied = await fetch(apiUrl, {
            method: 'POST', body: '{"action":"state"}',
            headers: { cookie: credential, 'X-Session-Router': '1', 'Content-Type': 'application/json' },
          })
          assert.equal(denied.status, 403, 'DSH API identities may not impersonate the browser owner')
        }
        const login = await fetch(entry, { redirect: 'manual' })
        assert.equal(login.status, 303)
        const cookie = login.headers.get('set-cookie')?.split(';')[0]
        assert.ok(cookie)
        const index = await fetch(new URL('/', entry), { headers: { cookie } })
        assert.equal(index.status, 200)
        await index.arrayBuffer()
        async function api(command) {
          const response = await fetch(apiUrl, {
            method: 'POST',
            headers: { cookie, 'Content-Type': 'application/json', 'X-Session-Router': '1' },
            body: JSON.stringify(command), signal: AbortSignal.timeout(25_000),
          })
          if (!response.ok) throw new Error(command.action + ' failed ' + response.status + ' ' + (await response.text()).slice(0, 160))
          return response.json()
        }
        return await runTest({ api, entry, phase, home })
      }
      await delay(150)
    }
    throw new Error('DSH Web did not start')
  } catch (error) {
    console.error(clean(output).slice(-2200))
    throw error
  } finally {
    child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
    await stopped
    clearTimeout(timer)
  }
}
