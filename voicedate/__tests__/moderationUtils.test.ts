// Test the pure logic, not the Deno runtime
import { evaluateFlags } from '../src/utils/moderationUtils'

test('returns flagged when any flag is true', () => {
  expect(evaluateFlags({ sexual: true, hate: false, harassment: false, violence: false, 'self-harm': false })).toBe('flagged')
})

test('returns clean when all flags are false', () => {
  expect(evaluateFlags({ sexual: false, hate: false, harassment: false, violence: false, 'self-harm': false })).toBe('clean')
})

test('returns flagged when multiple flags are true', () => {
  expect(evaluateFlags({ sexual: true, hate: true, harassment: false, violence: false, 'self-harm': false })).toBe('flagged')
})

test('returns clean for empty flags object', () => {
  expect(evaluateFlags({})).toBe('clean')
})
