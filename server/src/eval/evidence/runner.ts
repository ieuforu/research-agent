import { analyzeCitations } from '../../lib/pipeline.js'
import { LABELS, type EvidenceCase, type Label } from './dataset.js'

export type Verifier = (claim: string, evidence: readonly string[]) => Label | Promise<Label>

// The dataset requires structurally valid citations. Treating that check alone
// as sufficient for support is a proxy, not a prediction from the production LLM.
export const citationOnly: Verifier = () => 'supported'

export const exactSentence: Verifier = (claim, evidence) =>
  evidence.some((passage) => passage.split('。').some((sentence) => sentence.trim() === claim))
    ? 'supported'
    : 'insufficient'

function zeroCounts(): Record<Label, number> {
  return { supported: 0, contradicted: 0, insufficient: 0 }
}

function ratio(numerator: number, denominator: number) {
  return denominator === 0 ? null : numerator / denominator
}

export function score(predictions: readonly { expected: Label; predicted: Label }[]) {
  if (!predictions.length) throw new Error('Cannot score an empty dataset')

  const matrix = {
    supported: zeroCounts(),
    contradicted: zeroCounts(),
    insufficient: zeroCounts(),
  }
  const actual = zeroCounts()
  const assigned = zeroCounts()
  let correct = 0
  for (const { expected, predicted } of predictions) {
    if (!LABELS.includes(expected) || !LABELS.includes(predicted)) {
      throw new Error(`Unknown verdict: ${expected} / ${predicted}`)
    }
    matrix[expected][predicted]++
    actual[expected]++
    assigned[predicted]++
    if (expected === predicted) correct++
  }

  const byLabel = LABELS.map((label) => {
    const hits = matrix[label][label]
    return {
      label,
      actual: actual[label],
      assigned: assigned[label],
      hits,
      precision: ratio(hits, assigned[label]),
      recall: ratio(hits, actual[label]),
      f1: ratio(2 * hits, actual[label] + assigned[label]),
    }
  })
  const falseSupports = matrix.contradicted.supported + matrix.insufficient.supported
  return {
    total: predictions.length,
    correct,
    accuracy: correct / predictions.length,
    negatives: actual.contradicted + actual.insufficient,
    falseSupports,
    falseSupportRate: ratio(falseSupports, actual.contradicted + actual.insufficient),
    matrix,
    byLabel,
  }
}

export function prepareCases(cases: readonly EvidenceCase[]) {
  const ids = new Set<string>()
  if (!cases.length) throw new Error('Cannot score an empty dataset')
  return cases.map(({ id, claim, sources, citations, expected }) => {
    if (!id.trim() || ids.has(id)) throw new Error(`Missing or duplicate id: ${id}`)
    ids.add(id)

    const citedClaim = claim + citations.map((index) => `[${index}]`).join('')
    const check = analyzeCitations(citedClaim, sources.length)
    if (
      !claim.trim() ||
      !citations.length ||
      !check.isValid ||
      check.citations.length !== citations.length ||
      citations.some((n, i) => n !== check.citations[i] || !sources[n - 1]?.trim())
    ) {
      throw new Error(`Invalid claim or citation: ${id}`)
    }

    // Never expose labels, rationales, identifiers or uncited sources to the verifier.
    const evidence = check.uniqueCitations.map((index) => sources[index - 1])
    return { id, expected, claim, evidence }
  })
}

export async function evaluate(cases: readonly EvidenceCase[], verify: Verifier) {
  const results = []
  for (const { id, expected, claim, evidence } of prepareCases(cases)) {
    const predicted = await verify(claim, evidence)
    results.push({ id, expected, predicted })
  }
  return { ...score(results), results }
}

export type Evaluation = Awaited<ReturnType<typeof evaluate>>

function percent(value: number | null) {
  return value === null ? 'n/a' : `${(value * 100).toFixed(1)}%`
}

export function formatEvaluation(name: string, run: Evaluation) {
  return [
    `${name} | accuracy ${run.correct}/${run.total} (${percent(run.accuracy)}) | false supports ${run.falseSupports}/${run.negatives} (${percent(run.falseSupportRate)})`,
    'Gold \\ Predicted   supported  contradicted  insufficient  precision   recall       F1',
    ...run.byLabel.map(({ label, precision, recall, f1 }) =>
      [
        label.padEnd(16),
        ...LABELS.map((key) => String(run.matrix[label][key]).padStart(key.length + 2)),
        percent(precision).padStart(11),
        percent(recall).padStart(9),
        percent(f1).padStart(9),
      ].join(''),
    ),
    `Misses: ${
      run.results
        .filter((r) => r.expected !== r.predicted)
        .map((r) => r.id)
        .join(', ') || 'none'
    }`,
  ].join('\n')
}
