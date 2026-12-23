import rows from './snapshot.json'

export type Sample = (typeof rows)[number]
export const modes = ['摘要直答', '单轮核验', '按需补搜']
export const hits = (score: string) => score.split('1').length - 1
export const samples = rows
export function totals(data: Sample[]) {
  return modes.map((name, i) => {
    const scores = data.map((row) => row.scores[i])
    const usage = data.map((row) =>
      i === 0
        ? row.direct.usage
        : row.trace.rounds[i === 1 ? 0 : row.trace.rounds.length - 1].usage,
    )
    const covered = scores.reduce((n, v) => n + hits(v), 0)
    return {
      name,
      covered,
      answered: scores.join('').replaceAll('0', '').length,
      complete: scores.filter((s) => s === '11').length,
      cost: usage.reduce((n, u) => n + u.peakCny, 0),
      seconds: usage.reduce((n, u) => n + u.ms, 0) / 1000 / data.length,
      searches: usage.reduce((n, u) => n + u.searches, 0),
      calls: usage.reduce((n, u) => n + u.calls, 0),
    }
  })
}
