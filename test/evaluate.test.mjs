import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluate } from '../scripts/evaluate.mjs'

test('the fixed bilingual routing corpus keeps the expected destinations and stops', async () => {
  const result = await evaluate()
  assert.deepEqual(result.failures, [])
  assert.equal(result.correctDeliveries, result.expectedDeliveries)
  assert.equal(result.wrongDeliveries, 0)
})
