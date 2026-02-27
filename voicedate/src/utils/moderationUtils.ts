export function evaluateFlags(flags: Record<string, boolean>): 'clean' | 'flagged' {
  return Object.values(flags).some(v => v === true) ? 'flagged' : 'clean'
}
