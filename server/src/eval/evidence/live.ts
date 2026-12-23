import { createDeepSeek, MODEL, pricing, BUDGET_CNY } from './deepseek.js'
import { type EvidenceCase, type Label } from './dataset.js'
import { prepareCases, score } from './runner.js'

type Flash = ReturnType<typeof createDeepSeek>
type Call = Awaited<ReturnType<Flash['judge'] | Flash['critique']>>

function usage(calls: Call[]) {
  const sum = (key: 'input' | 'output' | 'hit' | 'elapsedMs' | 'offPeakCny' | 'peakCny') =>
    calls.reduce((n, c) => n + c[key], 0)
  return {
    requests: calls.length,
    input: sum('input'),
    hit: sum('hit'),
    output: sum('output'),
    elapsedMs: sum('elapsedMs'),
    offPeakCny: +sum('offPeakCny').toFixed(8),
    peakCny: +sum('peakCny').toFixed(8),
  }
}

type ScoredClaim = { id: string; expected: Label; predicted: Label; calls: Call[] }

function summarize(rows: ScoredClaim[]) {
  const results = rows.map((row) => ({ ...row, usage: usage(row.calls) }))
  const times = results.map((r) => r.usage.elapsedMs).sort((a, b) => a - b)
  const quantile = (q: number) => times[Math.ceil(times.length * q) - 1]
  return {
    ...score(results),
    results,
    usage: {
      ...usage(rows.flatMap((r) => r.calls)),
      p50Ms: quantile(0.5),
      p95Ms: quantile(0.95),
    },
  }
}

export async function compareFlash(
  cases: readonly EvidenceCase[],
  flash: Flash,
  progress?: (count: number) => void,
  selectiveOnly = false,
) {
  const direct: ScoredClaim[] = []
  const reviewed: ScoredClaim[] = []
  const selected: ScoredClaim[] = []
  for (const { id, expected, claim, evidence } of prepareCases(cases)) {
    const input = { claim, evidence }
    const first = await flash.judge(id, input)
    const initial = { id, expected, predicted: first.answer.label, calls: [first] }
    direct.push(initial)
    // Decide before asking the critic. The full comparison reuses these same calls.
    const needsReview = first.answer.label === 'supported'
    if (!needsReview) selected.push(initial)
    if (needsReview || !selectiveOnly) {
      const critique = await flash.critique(id, input)
      const final = await flash.judge(id, { ...input, challenge: critique.answer.challenge })
      const second = { id, expected, predicted: final.answer.label, calls: [critique, final] }
      reviewed.push(second)
      if (needsReview) selected.push({ ...second, calls: [first, ...second.calls] })
    }
    progress?.(direct.length)
  }
  const routed = summarize(selected)
  const target = selectiveOnly ? selected : reviewed
  const changes = direct.flatMap(({ id, predicted, expected }, i) => {
    const after = target[i].predicted
    return predicted === after ? [] : [{ id, expected, before: predicted, after }]
  })
  return {
    runs: selectiveOnly
      ? { 'flash-direct': summarize(direct), 'flash-selective': routed }
      : {
          'flash-direct': summarize(direct),
          'flash-reviewed': summarize(reviewed),
          'flash-selective': routed,
        },
    comparison: {
      model: MODEL,
      pricing,
      budgetCny: BUDGET_CNY,
      changes,
      mode: selectiveOnly ? 'selective' : 'paired',
      selective: {
        reviewed: selected.filter((r) => r.calls.length === 3).length,
        correct: routed.correct,
        total: routed.total,
        falseSupports: routed.falseSupports,
        matrix: routed.matrix,
        usage: routed.usage,
        misses: routed.results.filter((r) => r.predicted !== r.expected).map((r) => r.id),
      },
      fixed: changes.filter((c) => c.after === c.expected).length,
      regressed: changes.filter((c) => c.before === c.expected).length,
      usage: usage([...direct, ...reviewed].flatMap((r) => r.calls)),
    },
  }
}

export function formatUsage(run: ReturnType<typeof summarize>) {
  const u = run.usage
  return `${u.requests} calls | tokens in ${u.input} (cached ${u.hit}), out ${u.output} | per claim p50 ${u.p50Ms} ms, p95 ${u.p95Ms} ms | estimated CNY ${u.offPeakCny.toFixed(6)}–${u.peakCny.toFixed(6)}`
}
