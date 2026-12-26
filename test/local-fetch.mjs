// Keep host metadata lookups off the network, even with a dummy model key.
if (process.env.DSH_HOME && process.env.DSH_HOME === process.env.ROUTER_TEST_HOME) {
  const local = globalThis.fetch
  globalThis.fetch = async (resource, ...rest) => {
    const url = new URL(resource.url ?? resource)
    if (process.env.ROUTER_DISCOVER === '1' && [
      'https://lishibin.github.io/dsh-session-router/index.json',
      'https://lishibin.github.io/dsh-session-router/mark.svg',
    ].includes(url.href)) return local(resource, ...rest)
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
      throw new TypeError('External fetch disabled in router integration test')
    }
    return local(resource, ...rest)
  }
}
