import { createServer } from 'node:http'
import { appendFile } from 'node:fs/promises'
import { join } from 'node:path'
import { once } from 'node:events'

// Exercise the installed DeepSeek Messages adapter all the way to the wire.
// The test model accepts only a tool-free, one-message classification request.
export async function startModel(home) {
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== 'POST' || req.url.split('?')[0] !== '/v1/messages') throw Error('route')
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (body.tools?.length || body.messages.length !== 1 || body.messages[0].role !== 'user') throw Error('characters')
      const message = body.messages[0].content
      const input = JSON.parse(typeof message === 'string' ? message : message.find(b => b.type === 'text').text)
      if (!body.stream || !Array.isArray(input.candidates) || !body.system) throw Error('classifier')
      const selected = input.candidates.find(p => p.name === 'Locale Pinch')
      const key = input.request.includes('translation') ? selected?.project
        : input.candidates.length === 1 && input.request.includes('FrameTwice') ? input.candidates[0].project : undefined
      const text = JSON.stringify({ key: key ?? 'ask', confidence: 0.96 })
      await appendFile(join(home, 'calls.ndjson'), JSON.stringify({ purpose: 'session-router', transport: 'messages', input }) + '\n')
      const events = [
        { type: 'message_start', message: { id: 'local', role: 'assistant', model: body.model, type: 'message',
          content: [], usage: { input_tokens: 23, output_tokens: 0 } } },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(0, 12) } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(12) } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 10 } },
        { type: 'message_stop' },
      ]
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
      for (const event of events) res.write('event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n')
      res.end()
    } catch (error) {
      console.warn('Unexpected fixture model request', error.name, req.method, req.url.split('?')[0])
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end('{"error":{"message":"invalid fixture request"}}')
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    base: 'http://127.0.0.1:' + server.address().port,
    close: () => { server.close(); server.closeAllConnections() },
  }
}
