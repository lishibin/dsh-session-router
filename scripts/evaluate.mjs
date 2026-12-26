import { execFileSync } from 'node:child_process'
import { mkdtempDisposable, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as current from '../src/routing.mjs'
import { cases } from './routing-cases.mjs'

const address = target => target.project + '/' + (target.session ?? '+')
const delivery = result => result.includes('/') && !result.startsWith('?') && !result.startsWith('split ')
const baseline = 'e0b918814adcf4e99969417724ef85b2c6ef2d41'

async function run(router, { text, params, model }) {
  if (router.wantsSummary(text)) return 'summary'
  const classify = model && (async () => {
    if (model === 'unavailable') throw Error('simulated offline')
    return typeof model === 'string' ? model : JSON.stringify(model)
  })
  const choice = await router.route({ text, ...params, classify })
  if (choice.kind === 'route') return address(choice.target)
  if (choice.reason === 'multiple' && !params.blocked) {
    const parts = await router.splitPlan(text, params.projects, params.recent)
    if (parts) {
      const lines = text.split(/\r?\n|[;；]/u).map(s => s.trim()).filter(Boolean)
      if (parts.length !== lines.length || parts.some((p, i) => p.text !== lines[i])) return 'excerpt mismatch'
      return 'split ' + parts.map(({ selected: { project, session } }) =>
        address({ project: project.id, session: session?.id })).join(' ')
    }
  }
  return choice.suggested ? '?' + address(choice.suggested) : 'ask'
}

export async function evaluate(router = current) {
  const groups = {}
  const failures = []
  let expectedDeliveries = 0
  let delivered = 0
  let correctDeliveries = 0
  let unnecessaryQuestions = 0
  for (const [i, example] of cases.entries()) {
    const { name, expected, text } = example
    const actual = await run(router, example)
    const group = groups[name] ??= { passed: 0, total: 0 }
    group.total++
    const passed = actual === expected || expected === 'ask' && actual.startsWith('?')
    if (delivery(expected)) expectedDeliveries++
    if (delivery(actual)) {
      delivered++
      if (passed) correctDeliveries++
    } else if (delivery(expected) && (actual === 'ask' || actual.startsWith('?'))) unnecessaryQuestions++
    if (passed) group.passed++
    else failures.push({ id: i + 1, name, text: text.slice(0, 80), expected, actual })
  }
  return {
    passed: cases.length - failures.length, total: cases.length, expectedDeliveries, delivered,
    correctDeliveries, wrongDeliveries: delivered - correctDeliveries, unnecessaryQuestions, groups, failures,
  }
}

// Import only the two fixed modules from the immutable v0.1.0 commit. The
// working tree and the host user profile stay untouched during comparison.
async function compare() {
  await using temp = await mkdtempDisposable(join(tmpdir(), 'one-chat-eval-'))
  for (const name of ['routing.mjs', 'catalog.mjs']) {
    const data = execFileSync('git', ['show', baseline + ':src/' + name], { cwd: new URL('..', import.meta.url) })
    await writeFile(join(temp.path, name), data)
  }
  return evaluate(await import(pathToFileURL(join(temp.path, 'routing.mjs'))))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const reports = {}
  if (process.argv.includes('--compare')) reports['v0.1.0'] = await compare()
  reports.current = await evaluate()
  if (process.argv.includes('--json')) console.log(JSON.stringify(reports, null, 2))
  else {
    console.log('Synthetic decisions only. No model, project, or network access.')
    for (const [name, r] of Object.entries(reports)) {
      console.log('\n' + name + ' · ' + r.passed + '/' + r.total)
      console.table(r.groups)
      console.log('Automatic choices · ' + r.correctDeliveries + ' correct / ' + r.delivered + ' made / ' +
        r.expectedDeliveries + ' expected · ' + r.wrongDeliveries + ' unsafe · ' +
        r.unnecessaryQuestions + ' unnecessary questions')
      if (r.failures.length) console.table(r.failures)
    }
  }
  if (reports.current.failures.length) process.exitCode = 1
}
