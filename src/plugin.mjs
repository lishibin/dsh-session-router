import { SessionRouter } from './router.mjs'
import { domainSpec } from './schema.mjs'
import { browserAccess, webHandler } from './web.mjs'

export const name = 'dsh-session-router'
export const inject = [
  'storageDomain', 'sessionQuery', 'sessionController', 'workspaceRegistry',
  'agents', 'connection', 'webServer', 'llm',
]

export async function apply(ctx) {
  const domain = await ctx.storageDomain.open(domainSpec)
  const router = new SessionRouter(ctx, domain)
  try {
    await router.start()
    ctx.on('agent/assistant-stream', ({ agent, frame }) => {
      router.previews.push(agent.session.id, frame)
    }, { global: true })
    const handler = webHandler(browserAccess(ctx), (cmd, access) => router.dispatch(cmd, access))
    ctx.effect(() => ctx.webServer.register({
      kind: 'prefix', path: '/dsh-session-router', auth: 'required', handler,
    }), 'One Chat HTTP routes')
  } catch (error) {
    await domain.close()
    throw error
  }
  ctx.effect(() => async () => {
    await router.close()
    await domain.close()
  }, 'One Chat storage')
}
