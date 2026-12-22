// Loaded only by scripts/test-host.mjs into a temporary DSH Web profile.
// Never ship the hook or a test credential in the distributable.
import { appendFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

export const name = 'router-fixture'
export const inject = ['agents', 'workspaceRegistry', 'sessionTitle', 'llm']

export async function apply(ctx) {
  const home = process.env.ROUTER_TEST_HOME
  if (!home || home !== process.env.DSH_HOME || !home.includes('router-test-')) {
    throw new Error('An isolated router test profile is required')
  }
  const log = event => appendFile(join(home, 'calls.ndjson'), JSON.stringify(event) + '\n')
  ctx.on('llm/stream', async function* fixture(options, next) {
    const { purpose, messages, signal } = options
    const prompt = messages?.findLast(m => m.role === 'user' && m.source?.rpcId) ?? messages?.at(-1)
    const text = prompt?.content?.find(b => b.type === 'text')?.text ?? ''
    let answer
    if (purpose === 'session-router') {
      yield* next()
      return
    } else if (purpose === 'session-title' || !prompt?.source?.rpcId) {
      answer = 'Integration test'
    } else {
      await log({ purpose, rpc: prompt.source.rpcId, session: options.sessionId, text })
      if (text.includes('[slow]')) {
        try { await delay(20_000, undefined, { signal }) } catch {
          yield { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED', message: 'stopped' } } }
          return
        }
      }
      if (text.includes('[question]')) {
        const value = await ctx.get('userQuestions').ask({
          agent: ctx.agents.get(options.sessionId), signal,
          questions: [{ id: 'format', question: 'Choose the preview format',
            options: [{ label: 'Wide' }, { label: 'Square' }] }],
        })
        answer = 'Selected ' + value.answers[0].selected.join(', ')
      } else if (text.includes('[approval]')) {
        const value = await ctx.get('approval').request({
          agent: ctx.agents.get(options.sessionId), signal,
          toolName: 'router-fixture', reason: 'Simulated permission for a test preview',
        })
        answer = 'Approval ' + value
      } else if (text === 'FrameTwice 给产品演示想一句开场白') {
        answer = '「给我一个网址，十五秒看懂你的产品。」'
      } else if (text === 'Locale Pinch 把“添加语言”翻译成日文') {
        answer = '按钮文案建议使用 **言語を追加**。'
      } else if (text === '继续，再给一个更简短的版本') {
        answer = '如果按钮旁边已经写了“语言”，可以只用 **追加**。'
      } else answer = 'Received · ' + text
    }
    yield { type: 'block-start', index: 0, blockType: 'text' }
    if (text.includes('[stream]')) {
      // Reasoning and tool frames are covered separately in the receipt suite.
      yield { type: 'text-delta', index: 0, text: answer.slice(0, 8) }
      await delay(1500)
      yield { type: 'text-delta', index: 0, text: answer.slice(8) }
    } else yield { type: 'text-delta', index: 0, text: answer }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: answer } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  })
  if (process.env.ROUTER_PHASE === 'fresh') {
    for (const [title, threads] of [
      ['FrameTwice', [['video', 'Demo rendering']]],
      ['Locale Pinch', [['locales', 'Language packs']]],
      ['Orchard', [['payments', 'Checkout flow'], ['catalog', 'Inventory search']]],
      ['Sandbox', []],
    ]) {
      const cwd = join(home, title)
      await mkdir(cwd, { recursive: true })
      const workspace = await ctx.workspaceRegistry.create(cwd, title)
      for (const [sessionId, subject] of threads) {
        const { agent } = await ctx.agents.create({
          sessionId, meta: { cwd }, agentOptions: { provider: 'deepseek-official', model: 'deepseek-flash' },
        })
        await workspace.attachSession(sessionId)
        ctx.sessionTitle.rename(agent.session, subject)
      }
    }
  }
  await writeFile(join(home, 'seed-' + process.env.ROUTER_PHASE), 'ready')
}
