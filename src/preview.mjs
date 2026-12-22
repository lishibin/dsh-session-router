// Keep a short-lived, bounded text preview only for sessions that have
// active requests from this panel. Durable output is always read separately.
export class Previews {
  #watching = new Map()
  #attempts = new Map()

  watch(row) {
    const session = row.target?.session
    if (!session) return
    if (!this.#watching.has(session)) this.#watching.set(session, new Set())
    this.#watching.get(session).add(row.id)
  }

  release(row) {
    const session = row.target?.session
    const ids = this.#watching.get(session)
    if (ids && ids.delete(row.id) && !ids.size) {
      this.#watching.delete(session)
      this.#attempts.delete(session)
    }
  }

  push(session, frame) {
    if (!this.#watching.has(session)) return
    if (frame.type === 'start') {
      this.#attempts.set(session, { turn: frame.turn, attempt: frame.attemptId, revision: frame.revision, text: '' })
      return
    }
    const buffer = this.#attempts.get(session)
    if (!buffer || frame.attemptId !== buffer.attempt || frame.revision <= buffer.revision) return
    if (frame.revision > buffer.revision + 1) {
      this.#attempts.delete(session)
      return
    }
    buffer.revision = frame.revision
    if (frame.type === 'end') this.#attempts.delete(session)
    if (frame.type === 'chunk' && frame.chunk.type === 'text-delta') {
      buffer.text = (buffer.text + frame.chunk.text).slice(-4000)
    }
  }

  read(row, hit) {
    if (!hit || hit.end || hit.shared) return
    const id = row.target?.session
    if (!this.#watching.get(id)?.has(row.id)) return
    const buffer = this.#attempts.get(id)
    if (buffer && buffer.turn === hit.turn) return buffer.text
  }
}
