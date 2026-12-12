import { formatEvaluationSummary, runEvaluationSuite } from './runner.js'

const summary = await runEvaluationSuite()

console.log(formatEvaluationSummary(summary))

if (!summary.thresholdMet) {
  process.exitCode = 1
}
