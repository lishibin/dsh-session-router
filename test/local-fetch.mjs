// Keep host metadata lookups off the network, even with a dummy model key.
if (process.env.DSH_HOME && process.env.DSH_HOME === process.env.ROUTER_TEST_HOME) {
  const local = globalThis.fetch
  globalThis.fetch = async (resource, ...rest) => {
    const url = new URL(resource.url ?? resource)
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
      throw new TypeError('External fetch disabled in router integration test')
    }
    return local(resource, ...rest)
  }
}
