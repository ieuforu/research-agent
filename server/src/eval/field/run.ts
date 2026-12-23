import 'dotenv/config'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { provider, send, type Transport, type Page } from '../../agent/provider.js'
import { investigate } from '../../agent/research.js'
import { buildMessages } from '../../lib/messages.js'
import { questions } from './questions.js'

const live = process.argv.includes('--live')
const followup = process.argv.includes('--followup')
const original = '.evidence-runs/field'
const directory = followup ? original + '-origins' : original
if (live) mkdirSync(directory, { recursive: true, mode: 0o700 })
const limit = followup ? 0.16 : 0.5
const batch = { remaining: limit }
const rows = []
for (const item of questions) {
  if (followup && !['go', 'python'].includes(item.id)) continue
  let index = 0
  const transport: Transport = async (path, body, signal) => {
    const shared = followup && index === 0
    const file = (shared ? original : directory) + '/' + item.id + '-' + index++ + '.json'
    if (existsSync(file)) {
      const saved = JSON.parse(readFileSync(file, 'utf8'))
      if (saved.body !== body) throw new Error('Checkpoint input changed: ' + file)
      return saved
    }
    if (!live || shared) throw new Error('Missing checkpoint: ' + file)
    const result = await send(path, body, signal)
    writeFileSync(file, JSON.stringify({ body, ...result }), { mode: 0o600, flag: 'wx' })
    return result
  }
  const signal = AbortSignal.timeout(150000)
  const loop = provider(signal, transport, batch)
  let first: Page[] = []
  const run = await investigate(
    item.question,
    {
      usage: loop.usage,
      complete: loop.complete.bind(loop),
      async search(query) {
        const pages = await loop.search(query)
        if (loop.usage.searches === 1) first = pages
        return pages
      },
    },
    signal,
    { domain: item.domain, passageOnly: !followup },
  )
  if (followup) {
    writeFileSync(directory + '/' + item.id + '.json', JSON.stringify(run, null, 2), {
      mode: 0o600,
    })
    console.log(item.id, run.trace.stop, loop.usage, run.report)
    continue
  }
  const direct = provider(signal, transport, batch)
  const initial = run.trace.rounds[0]
  const sources = first.map(({ title, url, snippet }) => ({ title, url, snippet }))
  const report = await direct.generate(buildMessages(item.question, sources, true))
  // Both standalone arms pay for the identical search. It was only sent once.
  const search = JSON.parse(readFileSync(directory + '/' + item.id + '-0.json', 'utf8'))
  const usage = {
    ...direct.usage,
    searches: 1,
    peakCny: direct.usage.peakCny + 0.005,
    ms: direct.usage.ms + search.ms,
  }
  const row = { ...item, direct: { report, sources, usage }, ...run }
  rows.push(row)
  writeFileSync(directory + '/results.json', JSON.stringify(rows, null, 2), { mode: 0o600 })
  console.log(
    item.id,
    initial.pages,
    run.trace.stop,
    loop.usage.searches,
    loop.usage.calls,
    'batch ¥' + (0.5 - batch.remaining).toFixed(5),
  )
}
