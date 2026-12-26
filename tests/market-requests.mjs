// Expose pending reads so tests can deliver responses out of order, even after
// cancellation. This exercises the consumer's cleanup independently of fetch.
export function deferMarketRequests(t, http) {
  const calls = []
  t.mock.method(http, 'get', (path, signal) => {
    const url = new URL(path, 'http://localhost')
    const query = Object.fromEntries(url.searchParams)
    const { promise, resolve, reject } = Promise.withResolvers()
    function respond(page, status = 200) {
      resolve(
        Response.json(page, {
          status,
          headers: { 'X-Market-View': query.view },
        }),
      )
    }
    calls.push({ path: url.pathname, query, signal, respond, reject })
    return promise
  })
  return calls
}
