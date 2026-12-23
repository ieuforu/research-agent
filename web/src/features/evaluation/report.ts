import snapshot from './flash-v1.json'
import fresh from './flash-v2.json'

export const labels = { supported: '支持', contradicted: '矛盾', insufficient: '证据不足' }
export type Verdict = keyof typeof labels
export const statuses = {
  fixed: '纠正错误',
  regressed: '新增错误',
  miss: '仍然错误',
  same: '保持正确',
}
export type Status = keyof typeof statuses
export const strategies = ['编号检查', '原文匹配', '直接验证', '全量复核', '选择复核']
export const metrics = ['准确率', '矛盾检出率', '错误支持率']
const keys = ['citation-only', 'exact-sentence', 'flash-direct', 'flash-reviewed'] as const

function verdict(value: string): Verdict {
  if (value === 'supported' || value === 'contradicted' || value === 'insufficient') return value
  throw Error('Invalid verdict')
}

function change(expected: Verdict, direct: Verdict, review: Verdict): Status {
  if (direct === expected) return review === expected ? 'same' : 'regressed'
  return review === expected ? 'fixed' : 'miss'
}

// Only accept the same frozen fixtures. Never trust imported aggregate scores.
export function readReport(data: typeof snapshot | typeof fresh) {
  const reference = data.dataset === fresh.dataset ? fresh : snapshot
  const { cases, runs, runId } = data
  if (
    data.dataset !== reference.dataset ||
    !/^[a-zA-Z0-9_-]{1,64}$/.test(runId) ||
    typeof runId !== 'string' ||
    cases.length !== reference.cases.length
  )
    throw Error('Invalid report')
  const rows = reference.cases.map((item, i) => {
    const c = cases[i]
    if (
      c.id !== item.id ||
      c.expected !== item.expected ||
      c.claim !== item.claim ||
      JSON.stringify(c.sources) !== JSON.stringify(item.sources) ||
      JSON.stringify(c.citations) !== JSON.stringify(item.citations)
    )
      throw Error('Fixture mismatch')
    const expected = verdict(item.expected)
    const predictions = keys.map((key) => {
      const result = runs[key].results[i]
      if (
        result.id !== c.id ||
        result.expected !== expected ||
        runs[key].results.length !== cases.length
      )
        throw Error('Mismatched result')
      return verdict(result.predicted)
    })
    const routed = predictions[2] === 'supported'
    predictions.push(routed ? predictions[3] : predictions[2])
    const direct = runs['flash-direct'].results[i].calls
    const review = runs['flash-reviewed'].results[i].calls
    if (
      direct.length !== 1 ||
      review.length !== 2 ||
      direct[0].answer.label !== predictions[2] ||
      review[1].answer.label !== predictions[3]
    )
      throw Error('Missing verdict')
    const reason = direct[0].answer.reason
    const challenge = review[0].answer.challenge ?? ''
    const final = review[1].answer.reason ?? ''
    if (
      ![reason, challenge, final].every(
        (t) => typeof t === 'string' && t.trim().length && t.length <= 600,
      )
    )
      throw Error('Missing explanation')
    const usage = [direct, review, routed ? [...direct, ...review] : direct].map((calls) => {
      let ms = 0,
        tokens = 0,
        cost = 0
      for (const call of calls) {
        if (
          call.model !== 'deepseek-flash' ||
          ![call.input, call.output, call.elapsedMs, call.peakCny].every(
            (n) => Number.isFinite(n) && n >= 0,
          )
        )
          throw Error('Invalid usage')
        ms += call.elapsedMs
        tokens += call.input + call.output
        cost += call.peakCny
      }
      return { ms, tokens, cost }
    })
    return {
      ...item,
      expected,
      predictions,
      usage,
      direct: reason,
      challenge,
      final,
      routed,
    }
  })
  const scores = strategies.map((title, index) => {
    const matches = rows.filter((row) => row.expected === row.predictions[index])
    const contradictions = rows.filter((row) => row.expected === 'contradicted')
    const negatives = rows.filter((row) => row.expected !== 'supported')
    return {
      title,
      values: [
        matches.length / rows.length,
        contradictions.filter((row) => row.predictions[index] === 'contradicted').length /
          contradictions.length,
        negatives.filter((row) => row.predictions[index] === 'supported').length / negatives.length,
      ],
    }
  })
  const usage = [0, 1, 2].map((i) => {
    const times = rows.map((row) => row.usage[i].ms).sort((a, b) => a - b)
    return {
      tokens: rows.reduce((sum, row) => sum + row.usage[i].tokens, 0),
      cost: rows.reduce((sum, row) => sum + row.usage[i].cost, 0),
      median: times[Math.floor(times.length / 2)],
    }
  })
  const date = new Date(runs['flash-direct'].results[0].calls[0].startedAt)
    .toISOString()
    .slice(0, 10)
  const routed = {
    count: rows.filter((r) => r.routed).length,
    correct: rows.filter((row) => row.expected === row.predictions[4]).length,
    cost: usage[2].cost,
  }
  return { rows, scores, usage, date, runId, routed, dataset: data.dataset }
}

export const original = readReport(snapshot)
export const holdout = readReport(fresh)
export type Report = typeof original
export function compareRows(report: Report, target: 3 | 4) {
  return report.rows.map((row) => ({
    ...row,
    target,
    changed: row.predictions[2] !== row.predictions[target],
    status: change(row.expected, row.predictions[2], row.predictions[target]),
  }))
}
export type Row = ReturnType<typeof compareRows>[number]
