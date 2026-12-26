import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = name => readFile(join(root, name), 'utf8')
const manifest = JSON.parse(await read('package.json'))
const lock = JSON.parse(await read('package-lock.json'))
assert.equal(manifest.version, lock.version)
assert.equal(manifest.name, lock.name)
assert.equal(manifest.dsh.client.platform, 'web')
assert.ok((await read('cordis.patch.yml')).includes('name: ' + manifest.name))

const screenshots = JSON.parse(await read('screenshots.json'))
assert.ok(Array.isArray(screenshots) && screenshots.length >= 1 && screenshots.length <= 8)
assert.equal(new Set(screenshots).size, screenshots.length)
for (const image of screenshots) assert.match(image, /^docs\/[a-z0-9-]+\.png$/u)
for (const image of ['.github/images/one-chat.png', ...screenshots]) {
  const data = await readFile(join(root, image))
  assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', image)
}

let files = 0
const code = []
for (const dir of ['src', 'test', 'scripts', 'site']) {
  const entries = await readdir(join(root, dir), { recursive: true, withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isFile() || !/\.[mc]?js$/u.test(entry.name)) continue
    const path = join(entry.parentPath, entry.name)
    execFileSync(process.execPath, ['--check', path])
    files++
    if (dir === 'src') code.push(await readFile(path, 'utf8'))
  }
}
assert.doesNotMatch(code.join('\n'), /ROUTER_TEST_HOME|sk-test-fixture|\.innerHTML\b|\.outerHTML\b|eval\(|node:child_process/)
const [distribution] = JSON.parse(execFileSync('npm', [
  'pack', '--dry-run', '--ignore-scripts', '--json', '--loglevel=error',
], { cwd: root, encoding: 'utf8' }))
const shipped = distribution.files.map(item => item.path)
assert.ok(shipped.every(f => /^(?:src\/|docs\/|package\.json$|cordis\.patch\.yml$|README(?:\.en)?\.md$|CHANGELOG\.md$|LICENSE$)/u.test(f)))
const required = new Set(['src/client.js', 'src/plugin.mjs', 'src/web/index.html',
  'src/web/ui.js', 'src/web/style.css', 'README.md', 'README.en.md', 'CHANGELOG.md', 'LICENSE'])
for (const f of await readdir(join(root, 'src/web'))) {
  required.add('src/web/' + f)
  assert.ok((await read('src/web.mjs')).includes("'" + f + "'"), 'Missing asset route ' + f)
}
for (const f of required) assert.ok(shipped.includes(f), 'Missing archive entry ' + f)
console.log('Checked ' + files + ' JavaScript modules and ' + shipped.length + ' archive entries')
