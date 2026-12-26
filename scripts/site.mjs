import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (name, encoding) => readFile(join(root, name), encoding)
const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.txt': 'text/plain',
}

// Only these resources enter Pages. Use the real routing implementation and
// replace its Node imports with the isolated demo platform at build time.
export async function assets() {
  const files = new Map([['.nojekyll', ''], ['LICENSE', await read('LICENSE')]])
  for (const name of ['index.html', 'style.css', 'index.json', 'app.js', 'strings.js', 'platform.js',
    'mark.svg', 'lucide-license.txt']) {
    files.set(name, await read('site/' + name))
  }
  const sprite = (await read('site/icons.svg', 'utf8'))
    .replace('<svg ', '<svg hidden aria-hidden="true" ')
    .replaceAll('<symbol id="', '<symbol id="glyph-')
  const mark = 'data:image/svg+xml;base64,' + files.get('mark.svg').toString('base64')
  files.set('index.html', files.get('index.html').toString()
    .replace('<!-- icon-sprite -->', () => sprite)
    .replaceAll('./mark.svg', mark))
  const index = JSON.parse(files.get('index.json'))
  assert.equal(index.format, 1)
  const plugin = index.plugins[0]
  const current = plugin.versions[0]
  const repo = 'https://github.com/lishibin/dsh-session-router'
  assert.equal(plugin.name, 'dsh-session-router')
  assert.equal(current.source.url, repo)
  assert.equal(current.source.type, 'git')
  assert.match(current.source.commit, /^[0-9a-f]{40}$/u)
  assert.match(current.version, /^\d+\.\d+\.\d+$/u)
  const info = {
    repo, version: current.version, commit: current.source.commit,
    command: 'dsh plugin --profile web add github:lishibin/dsh-session-router#v' + current.version,
    index: 'https://lishibin.github.io/dsh-session-router/index.json',
  }
  files.set('release.js', 'export default ' + JSON.stringify(info, null, 2) + '\n')
  for (const name of ['routing', 'catalog']) {
    const original = await read('src/' + name + '.mjs', 'utf8')
    const browser = original.replaceAll(/from 'node:(?:path|crypto|fs\/promises)'/gu, "from './platform.js'")
      .replaceAll("'./catalog.mjs'", "'./catalog.js'")
    assert.ok(!browser.includes('node:'))
    files.set(name + '.js', browser)
  }
  files.set('feedback.js', await read('src/web/feedback.js'))
  const session = await read('site/session.js', 'utf8')
  files.set('session.js', session.replace("'../src/routing.mjs'", "'./routing.js'"))
  const trial = await read('site/trial.js', 'utf8')
  files.set('trial.js', trial.replace("'../src/web/feedback.js'", "'./feedback.js'"))
  files.set('share.png', await read('site/share.png'))
  return files
}

export async function serve(port = 0) {
  const files = await assets()
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname
    const file = path === '/' ? 'index.html' : path.slice(1)
    if (!['GET', 'HEAD'].includes(req.method) || !files.has(file) || file.startsWith('.')) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, { 'Content-Type': mime[extname(file)], 'Cache-Control': 'no-store' })
    res.end(files.get(file))
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  return { url: 'http://127.0.0.1:' + server.address().port + '/', close: () => server.close() }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--serve')) {
    const { url } = await serve(Number(process.env.PORT || 4173))
    console.log('One Chat demo · ' + url)
  } else {
    const files = await assets()
    const target = join(root, 'dist', 'site')
    await mkdir(target, { recursive: true })
    for (const [path, data] of files) await writeFile(join(target, path), data)
    console.log('Built ' + files.size + ' static files in dist/site')
  }
}
