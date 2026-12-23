import { strict as assert } from 'node:assert'
import { questions } from './questions.js'

if (
  process.argv.includes('--followup') &&
  !process.argv.includes('--live') &&
  !process.argv.includes('--replay')
)
  throw new Error('Use --followup with --live or --replay')
if (process.argv.includes('--live') || process.argv.includes('--replay')) {
  if (process.argv.includes('--live') && process.argv.includes('--replay'))
    throw new Error('Choose either --live or --replay')
  await import('./run.js')
} else {
  // The shipped audit belongs exclusively to these frozen answers.
  const file = '../../../../web/src/features/field/results.ts'
  const { samples, totals } = await import(file)
  assert.equal(samples.length, questions.length)
  for (const [i, item] of questions.entries()) {
    const row = samples[i]
    for (const [key, value] of Object.entries(item)) assert.deepEqual(row[key], value)
    assert.equal(row.scores.length, 3)
    for (const score of row.scores) assert.match(score, /^[01x]{2}$/)
    assert.ok([1, 2].includes(row.trace.rounds.length))
    if (row.trace.rounds.length === 1) assert.equal(row.scores[1], row.scores[2])
    for (const [index, round] of row.trace.rounds.entries()) {
      assert.equal(round.usage.searches, index + 1)
      assert.ok(round.usage.calls <= 8 && round.usage.peakCny <= 0.08)
      for (const c of round.checks) {
        assert.ok(c.source >= 1 && row.sources[c.source - 1] && c.text)
        assert.equal(Boolean(c.challenge), c.initial === 'supported')
      }
    }
  }
  console.table(totals(samples))
}
