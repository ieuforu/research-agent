import { describe, expect, it } from 'vitest'
import { EVAL_CASES } from './dataset.js'
import { formatEvaluationSummary, runEvaluationSuite } from './runner.js'

describe('pipeline evaluation harness', () => {
  it('runs 15+ deterministic evaluation cases with 100% pass rate', async () => {
    const summary = await runEvaluationSuite()

    expect(EVAL_CASES.length).toBeGreaterThanOrEqual(15)
    expect(summary.total).toBe(EVAL_CASES.length)
    expect(summary.failed).toBe(0)
    expect(summary.passRate).toBe(1)
    expect(summary.thresholdMet).toBe(true)
    expect(summary.suites.map((suite) => suite.suite)).toEqual([
      'query-planning',
      'retrieval-ranking',
      'citation-grounding',
    ])

    const formatted = formatEvaluationSummary(summary)
    expect(formatted).toContain('query-planning')
    expect(formatted).toContain('retrieval-ranking')
    expect(formatted).toContain('citation-grounding')
    expect(formatted).toContain('citation precision 100.0%')
  })

  it('marks thresholdMet false when any evaluation case fails or throws', async () => {
    const summary = await runEvaluationSuite([
      {
        id: 'synthetic-pass',
        suite: 'query-planning',
        title: 'passes',
        run: () => ({ passed: true, detail: 'ok' }),
      },
      {
        id: 'synthetic-fail',
        suite: 'citation-grounding',
        title: 'fails',
        run: () => ({ passed: false, detail: 'out-of-range [9]' }),
      },
      {
        id: 'synthetic-throw',
        suite: 'retrieval-ranking',
        title: 'throws',
        run: () => {
          throw new Error('unexpected crash')
        },
      },
    ])

    expect(summary.passed).toBe(1)
    expect(summary.failed).toBe(2)
    expect(summary.thresholdMet).toBe(false)
    expect(formatEvaluationSummary(summary)).toContain('[FAIL]')
  })
})
