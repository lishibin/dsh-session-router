import { z } from 'zod'

const key = z.string().min(1).max(256).regex(/^[^\p{Cc}\p{Cf}]+$/u)
const id = z.uuidv4()
const text = z.string().max(32_000).refine(t => t.trim().length > 0 && !t.includes('\0'))
const address = z.strictObject({ project: key, session: key.nullable() })
const target = address.extend({
  projectTitle: z.string(), sessionTitle: z.string(),
})
const settings = z.strictObject({
  revision: z.int().nonnegative(),
  mode: z.enum(['auto', 'confirm', 'local']),
  excluded: z.array(key).max(2048),
  aliases: z.array(z.strictObject({
    project: key,
    values: z.array(z.string().trim().min(2).max(48).regex(/^[^\p{Cc}\p{Cf}]+$/u)).max(12),
  })).max(2048),
  pin: address.nullable(),
})

export const defaults = { revision: 0, mode: 'auto', excluded: [], aliases: [], pin: null }
export const terminal = new Set(['done', 'cancelled', 'failed', 'unknown'])
export const observing = new Set(['sending', 'queued', 'running', 'waiting', 'stopping'])
export const turnSchema = z.strictObject({
  id, text, rpcId: id, created: z.int(), updated: z.int(),
  status: z.enum(['routing', 'choose', ...observing, ...terminal]),
  target: target.optional(), suggested: address.optional(),
  candidates: z.array(key).optional(),
  floor: z.int().nonnegative().optional(),
  reason: key.optional(), code: key.optional(),
  parts: z.array(z.strictObject({ id, text, target })).min(2).max(6).optional(),
  approved: z.boolean().optional(),
  accepted: z.int().optional(), group: id.optional(),
  pending: key.optional(), shared: z.boolean().optional(),
  reply: z.string().max(96_000).optional(), truncated: z.boolean().optional(),
  summary: z.array(z.strictObject({
    project: key, title: z.string(), session: key.nullable(), sessionTitle: z.string(),
    running: z.int(), total: z.int(), text: z.string(), updatedAt: z.number(), unavailable: z.boolean(),
  })).optional(),
})

export const domainSpec = {
  name: 'session_router', version: 1, layout: 'per-record',
  tables: {
    turns: { valueSchema: turnSchema },
    preferences: { valueSchema: settings },
    forgotten: { valueSchema: z.int().nonnegative() },
    // v0.1 validates every turn with a strict schema. Keep the ordered list
    // of source IDs separate so switching versions preserves the transcript.
    continuations: { valueSchema: z.array(id).min(2).max(6) },
  },
}

const action = (name, fields = {}) => z.strictObject({ action: z.literal(name), ...fields })
const command = z.discriminatedUnion('action', [
  action('state', {
    before: z.int().positive().optional(), refresh: z.boolean().optional(),
    catalogVersion: id.optional(), known: z.array(z.tuple([id, z.int().nonnegative()])).max(520).optional(),
  }),
  action('send', { id, text, target: address.optional() }),
  action('summary', { id }),
  action('choose', { id, target: address }),
  action('split', { id }),
  action('stop', { id }),
  action('recheck', { id }),
  action('settings', { preferences: settings }),
  action('register', { path: z.string().trim().min(1).max(4096).regex(/^[^\p{Cc}]+$/u) }),
  action('forget', { id }),
  action('clear', { through: z.int().positive() }),
])

export class RouterError extends Error {
  constructor(code, status = 409) {
    super(code)
    this.code = code
    this.status = status
  }
}

export function parseCommand(value) {
  const parsed = command.safeParse(value)
  if (!parsed.success) throw new RouterError('badInput', 400)
  return parsed.data
}
