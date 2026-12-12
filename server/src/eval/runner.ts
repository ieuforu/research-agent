import { EVAL_CASES, type EvalCase, type EvalSuiteId } from './dataset.js'

export interface EvalCaseReport {
  id: string
  suite: EvalSuiteId
  title: string
  passed: boolean
  detail: string
  durationMs: number
  precision?: number
  coverage?: number
}

export interface EvalSuiteSummary {
  suite: EvalSuiteId
  total: number
  passed: number
  failed: number
  passRate: number
  durationMs: number
}

export interface EvalSummary {
  total: number
  passed: number
  failed: number
  passRate: number
  thresholdMet: boolean
  durationMs: number
  avgCitationPrecision: number
  avgSourceCoverage: number
  suites: EvalSuiteSummary[]
  cases: EvalCaseReport[]
}

const SUITE_ORDER: readonly EvalSuiteId[] = [
  'query-planning',
  'retrieval-ranking',
  'citation-grounding',
]

export async function runEvaluationSuite(
  cases: readonly EvalCase[] = EVAL_CASES,
  options: { minPassRate?: number } = {},
): Promise<EvalSummary> {
  const minPassRate = options.minPassRate ?? 1
  const startedAt = performance.now()
  const reports: EvalCaseReport[] = []

  for (const evalCase of cases) {
    const caseStart = performance.now()

    try {
      const outcome = await evalCase.run()
      reports.push({
        id: evalCase.id,
        suite: evalCase.suite,
        title: evalCase.title,
        passed: outcome.passed,
        detail: outcome.detail,
        durationMs: performance.now() - caseStart,
        precision: outcome.metrics?.precision,
        coverage: outcome.metrics?.coverage,
      })
    } catch (error) {
      reports.push({
        id: evalCase.id,
        suite: evalCase.suite,
        title: evalCase.title,
        passed: false,
        detail: error instanceof Error ? `threw: ${error.message}` : 'threw unknown error',
        durationMs: performance.now() - caseStart,
      })
    }
  }

  const suites: EvalSuiteSummary[] = SUITE_ORDER.map((suite) => {
    const members = reports.filter((report) => report.suite === suite)
    const passed = members.filter((report) => report.passed).length
    const total = members.length

    return {
      suite,
      total,
      passed,
      failed: total - passed,
      passRate: total === 0 ? 1 : passed / total,
      durationMs: members.reduce((sum, item) => sum + item.durationMs, 0),
    }
  }).filter((item) => item.total > 0)

  const total = reports.length
  const passed = reports.filter((report) => report.passed).length
  const failed = total - passed
  const passRate = total === 0 ? 1 : passed / total

  const groundingPrecisions = reports
    .filter((report) => report.suite === 'citation-grounding' && report.precision !== undefined)
    .map((report) => report.precision as number)
  const groundingCoverages = reports
    .filter((report) => report.suite === 'citation-grounding' && report.coverage !== undefined)
    .map((report) => report.coverage as number)

  const avgCitationPrecision =
    groundingPrecisions.length === 0
      ? 1
      : groundingPrecisions.reduce((sum, val) => sum + val, 0) / groundingPrecisions.length
  const avgSourceCoverage =
    groundingCoverages.length === 0
      ? 1
      : groundingCoverages.reduce((sum, val) => sum + val, 0) / groundingCoverages.length

  return {
    total,
    passed,
    failed,
    passRate,
    thresholdMet: failed === 0 && passRate >= minPassRate,
    durationMs: performance.now() - startedAt,
    avgCitationPrecision,
    avgSourceCoverage,
    suites,
    cases: reports,
  }
}

function pad(text: string, width: number): string {
  return text.length >= width ? text : `${text}${' '.repeat(width - text.length)}`
}

export function formatEvaluationSummary(summary: EvalSummary): string {
  const lines: string[] = []

  lines.push('research-agent pipeline evaluation')
  lines.push('='.repeat(86))
  lines.push(
    `${pad('Suite', 22)} ${pad('Cases', 8)} ${pad('Passed', 8)} ${pad('Pass Rate', 12)} ${pad('Time', 10)} Status`,
  )
  lines.push('-'.repeat(86))

  for (const suite of summary.suites) {
    const rate = `${(suite.passRate * 100).toFixed(1)}%`
    const time = `${suite.durationMs.toFixed(1)}ms`
    const status = suite.failed === 0 ? 'PASS' : `FAIL (${suite.failed})`

    lines.push(
      `${pad(suite.suite, 22)} ${pad(String(suite.total), 8)} ${pad(String(suite.passed), 8)} ${pad(rate, 12)} ${pad(time, 10)} ${status}`,
    )
  }

  lines.push('-'.repeat(86))
  lines.push(
    `${pad('TOTAL', 22)} ${pad(String(summary.total), 8)} ${pad(String(summary.passed), 8)} ${pad(`${(summary.passRate * 100).toFixed(1)}%`, 12)} ${pad(`${summary.durationMs.toFixed(1)}ms`, 10)} ${summary.thresholdMet ? 'PASS' : 'FAIL'}`,
  )
  lines.push('')
  lines.push(
    `Grounding metrics: citation precision ${(summary.avgCitationPrecision * 100).toFixed(1)}% | source coverage ${(summary.avgSourceCoverage * 100).toFixed(1)}%`,
  )
  lines.push('')
  lines.push('Cases:')

  for (const item of summary.cases) {
    const badge = item.passed ? '[PASS]' : '[FAIL]'
    lines.push(`  ${badge} ${pad(item.id, 36)} ${item.detail}`)
  }

  return lines.join('\n')
}
