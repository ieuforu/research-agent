import { parseArgs } from 'node:util'
import { HOLDOUT, holdoutCases } from './dataset-v2.js'
import { DATASET, evidenceCases } from './dataset.js'
import { citationOnly, evaluate, exactSentence, formatEvaluation } from './runner.js'

async function main() {
  const { values } = parseArgs({
    options: {
      json: { type: 'boolean' },
      dataset: { type: 'string' },
      selective: { type: 'boolean' },
      live: { type: 'boolean' },
      run: { type: 'string' },
      replay: { type: 'string' },
    },
  })
  const dataset = values.dataset ?? DATASET
  if (dataset !== DATASET && dataset !== HOLDOUT) throw new Error('Unknown dataset')
  if (values.selective && !values.live && !values.replay)
    throw new Error('--selective requires --live or --replay')
  const cases = dataset === HOLDOUT ? holdoutCases : evidenceCases
  const name = values.replay ?? values.run
  if (values.replay !== undefined && (values.live || values.run !== undefined)) {
    throw new Error('Use --replay NAME alone, without --live or --run')
  }
  if (
    (values.run !== undefined && !values.live) ||
    (name !== undefined && !/^[a-zA-Z0-9_-]{1,64}$/.test(name))
  ) {
    throw new Error(
      'Use --live [--run NAME] or --replay NAME (letters, digits, underscore, hyphen)',
    )
  }
  const runs = {
    'citation-only': await evaluate(cases, citationOnly),
    'exact-sentence': await evaluate(cases, exactSentence),
  }
  if (!values.json) {
    console.log(
      `Evidence evaluation | ${dataset} | ${cases.length} claims with validated citation indices`,
    )
    console.log('Rows = gold, columns = predictions.')
    for (const [name, run] of Object.entries(runs)) {
      console.log('\n' + formatEvaluation(name, run))
    }
  }
  const report = { dataset, cases, runs }
  if (!values.live && !values.replay) {
    if (values.json) console.log(JSON.stringify(report, null, 2))
    else console.log('Offline controls only. No live model, search or database.')
    return
  }
  let apiKey = null
  if (values.live) {
    const { config } = await import('dotenv')
    config({ quiet: true })
    apiKey = process.env.DEEPSEEK_API_KEY?.trim() ?? ''
  }
  const { createDeepSeek, MODEL, BUDGET_CNY } = await import('./deepseek.js')
  const { compareFlash, formatUsage } = await import('./live.js')
  const runId = name ?? `flash-${Date.now()}`
  const flash = createDeepSeek(apiKey, `.evidence-runs/${runId}`)
  if (values.replay) console.error(`Offline replay of ${runId} | no new API calls`)
  else
    console.error(
      `${MODEL} | estimated budget CNY ${BUDGET_CNY} | resume with --live --run ${runId}`,
    )
  const live = await compareFlash(
    cases,
    flash,
    (count) => {
      if (count % 5 === 0) console.error(`Scored ${count}/${cases.length}`)
    },
    values.selective,
  )
  const { comparison } = live
  if (values.json) {
    console.log(
      JSON.stringify({ ...report, runId, runs: { ...runs, ...live.runs }, comparison }, null, 2),
    )
  } else {
    for (const [name, run] of Object.entries(live.runs)) {
      if (!run) continue
      console.log('\n' + formatEvaluation(name, run))
      console.log(formatUsage(run))
    }
    console.log(
      `${values.selective ? 'Selective' : 'Full'} review fixed ${comparison.fixed}, regressed ${comparison.regressed}. Combined estimated CNY ${comparison.usage.offPeakCny.toFixed(6)}–${comparison.usage.peakCny.toFixed(6)}`,
    )
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Evidence evaluation failed')
  process.exitCode = 1
})
