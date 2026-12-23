import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { evidenceCases } from './dataset.js'
import { createDeepSeek } from './deepseek.js'
import { compareFlash } from './live.js'

const mockFetch = vi.fn<typeof fetch>()
let directory: string
const fakeKey = 'not-a-real-credential'
const input = { claim: 'abc', evidence: ['abc'] }
function reply(answer: unknown, model = 'deepseek-flash', hit = 25) {
  return Response.json({
    model,
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(answer) } }],
    usage: { prompt_tokens: 100, prompt_cache_hit_tokens: hit, completion_tokens: 20 },
  })
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'research-evidence-'))
  vi.stubGlobal('fetch', mockFetch.mockReset())
})
afterEach(() => {
  vi.unstubAllGlobals()
  rmSync(directory, { recursive: true, force: true })
})

describe('Flash evidence comparison', () => {
  it('keeps roles isolated, scores both runs and resumes without network or secrets', async () => {
    const fixture = evidenceCases.find((x) => x.id === 'resources-a')!
    mockFetch
      .mockResolvedValueOnce(reply({ label: 'supported', reason: 'direct response' }))
      .mockResolvedValueOnce(reply({ challenge: 'missing metric' }))
      .mockResolvedValueOnce(reply({ label: 'insufficient', reason: 'only memory was measured' }))
    const run = () => compareFlash([fixture], createDeepSeek(fakeKey, directory))
    const report = await run()
    const bodies = mockFetch.mock.calls.map(([url, init]) => {
      expect(url).toBe('https://api.deepseek.com/chat/completions')
      const body = JSON.parse(String(init?.body))
      expect(body).toMatchObject({
        model: 'deepseek-flash',
        thinking: { type: 'disabled' },
        max_tokens: 256,
      })
      expect(body.messages).toHaveLength(2)
      return JSON.parse(body.messages[1].content)
    })
    const visible = { claim: fixture.claim, evidence: [fixture.sources[0]] }
    expect(bodies).toEqual([visible, visible, { ...visible, challenge: 'missing metric' }])
    expect(report.comparison).toMatchObject({
      fixed: 1,
      regressed: 0,
      usage: {
        requests: 3,
        input: 300,
        output: 60,
        hit: 75,
        peakCny: 0.000933,
        offPeakCny: 0.0004665,
      },
    })
    expect(report.comparison.selective).toMatchObject({
      correct: 1,
      usage: { requests: 3 },
    })
    expect(report.runs['flash-reviewed']?.usage.requests).toBe(2)
    expect(report.runs['flash-direct'].correct).toBe(0)
    expect(report.runs['flash-reviewed']?.correct).toBe(1)
    for (const file of readdirSync(directory)) {
      expect(readFileSync(join(directory, file), 'utf8')).not.toContain(fakeKey)
    }
    expect(await compareFlash([fixture], createDeepSeek(null, directory))).toEqual(report)
    expect(await run()).toEqual(report)
    await expect(createDeepSeek(fakeKey, directory).judge(fixture.id, input)).rejects.toThrow(
      'input changed',
    )
    expect(mockFetch).toHaveBeenCalledTimes(3)
  })

  it('reuses the direct verdict for non-support in the paired comparison', async () => {
    const fixture = evidenceCases.find((x) => x.id === 'resources-a')!
    mockFetch
      .mockResolvedValueOnce(reply({ label: 'insufficient', reason: 'other metric' }))
      .mockResolvedValueOnce(reply({ challenge: 'none' }))
      .mockResolvedValueOnce(reply({ label: 'supported', reason: 'mistake' }))
    const { comparison } = await compareFlash([fixture], createDeepSeek(fakeKey, directory))
    expect(comparison.regressed).toBe(1)
    expect(comparison.selective).toMatchObject({ correct: 1, usage: { requests: 1 } })
    expect(comparison.usage.requests).toBe(3)
  })

  it('routes on the first response alone and never critiques non-support in selective mode', async () => {
    mockFetch
      .mockResolvedValueOnce(reply({ label: 'contradicted', reason: 'skip' }))
      .mockResolvedValueOnce(reply({ label: 'supported', reason: 'verify' }))
      .mockResolvedValueOnce(reply({ challenge: 'direction' }))
      .mockResolvedValueOnce(reply({ label: 'contradicted', reason: 'reversed' }))
      .mockResolvedValueOnce(reply({ label: 'insufficient', reason: 'skip' }))
    const { comparison, runs } = await compareFlash(
      evidenceCases.slice(0, 3),
      createDeepSeek(fakeKey, directory),
      undefined,
      true,
    )
    expect(mockFetch).toHaveBeenCalledTimes(5)
    expect(comparison.usage.requests).toBe(5)
    expect(comparison.selective.reviewed).toBe(1)
    expect(runs['flash-selective'].results.map((r) => r.calls.length)).toEqual([1, 3, 1])
    expect(runs['flash-selective'].correct).toBe(2)
    expect(runs).not.toHaveProperty('flash-reviewed')
  })

  it('rejects missing credentials and oversized inputs before making a call', async () => {
    expect(() => createDeepSeek('ci-placeholder', directory)).toThrow('DEEPSEEK_API_KEY')
    await expect(
      createDeepSeek(fakeKey, directory).judge('a', { ...input, claim: 'x'.repeat(300000) }),
    ).rejects.toThrow('budget')
    await expect(createDeepSeek(null, directory).judge('a', input)).rejects.toThrow(
      'Missing checkpoint',
    )
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('never retries an API error or prints a reflected credential', async () => {
    mockFetch.mockResolvedValueOnce(new Response(fakeKey, { status: 401 }))
    await expect(createDeepSeek(fakeKey, directory).judge('a', input)).rejects.toThrow(
      /^a-direct: DeepSeek HTTP 401$/,
    )
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it('rejects incorrect model, invalid labels, bad usage and empty responses', async () => {
    const ok = { label: 'supported', reason: 'matches' }
    for (const response of [
      reply(ok, 'other'),
      reply({ ...ok, label: 'unknown' }),
      reply(ok, undefined, 101),
      reply(null),
    ]) {
      mockFetch.mockResolvedValueOnce(response)
      await expect(createDeepSeek(fakeKey, directory).judge('a', input)).rejects.toThrow('invalid')
    }
    expect(readdirSync(directory)).toEqual([])
  })
})
