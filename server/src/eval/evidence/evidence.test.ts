import { describe, expect, it, vi } from 'vitest'
import { evidenceCases, LABELS } from './dataset.js'
import { citationOnly, evaluate, exactSentence, formatEvaluation, score } from './runner.js'

describe('evidence-v1', () => {
  it('keeps a balanced, documented set of valid cited claims', async () => {
    expect(evidenceCases).toHaveLength(45)
    expect(evidenceCases.filter((item) => item.origin !== 'synthetic')).toHaveLength(9)
    expect(evidenceCases.every((item) => item.reason.trim().length > 0)).toBe(true)
    const proxy = await evaluate(evidenceCases, citationOnly)
    expect(proxy.byLabel.map((row) => row.actual)).toEqual([15, 15, 15])
    expect(proxy.correct).toBe(15)
    expect(proxy.falseSupports).toBe(30)
    expect(proxy.matrix.contradicted.supported).toBe(15)
    expect(proxy.results.find((row) => row.id === 'cost-a')).toMatchObject({
      expected: 'contradicted',
      predicted: 'supported',
    })
  })

  it('shows the loss of recall and the difference between abstaining and detecting a contradiction', async () => {
    const run = await evaluate(evidenceCases, exactSentence)
    expect(run.correct).toBe(21)
    expect(run.falseSupportRate).toBe(0)
    expect(run.matrix.supported).toEqual({ supported: 6, contradicted: 0, insufficient: 9 })
    expect(run.matrix.contradicted.insufficient).toBe(15)
    expect(run.byLabel[1]).toMatchObject({ recall: 0, precision: null, f1: 0 })
    expect(formatEvaluation('exact', run)).toContain('accuracy 21/45 (46.7%)')
  })

  it('passes only the claim and cited text, including multi-source evidence, to an async verifier', async () => {
    const verify = vi.fn(async () => 'insufficient' as const)
    const pair = evidenceCases.filter((c) => ['comparison-a', 'comparison-b'].includes(c.id))
    await evaluate(pair, verify)
    const [first, second] = pair[0].sources
    expect(verify.mock.calls).toEqual([
      [pair[0].claim, [second]],
      [pair[0].claim, [first, second]],
    ])
  })

  it('fails closed on invalid fixtures and verifier failures', async () => {
    const item = evidenceCases[0]
    for (const citations of [[], [0], [2], [1, 99], [1.5]]) {
      await expect(evaluate([{ ...item, citations }], citationOnly)).rejects.toThrow(item.id)
    }
    await expect(evaluate([item, item], citationOnly)).rejects.toThrow('duplicate')
    await expect(evaluate([], citationOnly)).rejects.toThrow('empty')
    await expect(
      evaluate([item], async () => {
        throw new Error('timeout')
      }),
    ).rejects.toThrow('timeout')
    await expect(evaluate([item], () => JSON.parse('"unknown"'))).rejects.toThrow('Unknown verdict')
  })

  it('computes precision and recall with distinct denominators and handles absent classes', () => {
    const perfect = LABELS.map((label) => ({ expected: label, predicted: label }))
    const run = score([...perfect, { expected: 'contradicted', predicted: 'supported' }])
    expect(run.accuracy).toBe(0.75)
    expect(run.falseSupportRate).toBeCloseTo(1 / 3)
    expect(run.byLabel[0]).toMatchObject({ precision: 0.5, recall: 1, f1: 2 / 3 })
    expect(run.byLabel[1]).toMatchObject({ precision: 1, recall: 0.5, f1: 2 / 3 })
    const subset = score([perfect[0]])
    expect(subset.byLabel[1]).toMatchObject({ precision: null, recall: null, f1: null })
    expect(subset.falseSupportRate).toBeNull()
  })
})

describe('evidence-v2 holdout', () => {
  it('uses 45 distinct scenarios and no v1 claims or sources', async () => {
    const { holdoutCases } = await import('./dataset-v2.js')
    const old = new Set(evidenceCases.flatMap((c) => [c.claim, ...c.sources]))
    const fresh = holdoutCases.flatMap((c) => [c.claim, ...c.sources])
    expect(new Set(fresh).size).toBe(fresh.length)
    expect(fresh.some((x) => old.has(x))).toBe(false)
    const run = await evaluate(holdoutCases, citationOnly)
    expect(run.byLabel.map((l) => l.actual)).toEqual([15, 15, 15])
  })
})
