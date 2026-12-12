import { describe, expect, it } from 'vitest'
import { createAiConfig } from './ai.js'
import {
  createDemoAiClient,
  DEMO_MODEL_ID,
  demoSearchWeb,
  isDemoMode,
  isPlaceholderApiKey,
  shouldUseDemoAi,
  shouldUseDemoSearch,
} from './demo.js'
import { analyzeCitations, parsePlannedQueries, rankSearchResults } from './pipeline.js'
import { isSearchConfigured, searchWeb } from './tavily.js'

describe('DEMO_MODE configuration gating', () => {
  it('preserves fail-fast boot error when DEEPSEEK_API_KEY is missing and DEMO_MODE is not true', () => {
    expect(() => createAiConfig({})).toThrow('DEEPSEEK_API_KEY is not configured')
    expect(() => createAiConfig({ DEMO_MODE: 'false' })).toThrow(
      'DEEPSEEK_API_KEY is not configured',
    )
    expect(() => createAiConfig({ DEMO_MODE: '1' })).toThrow('DEEPSEEK_API_KEY is not configured')
    expect(() => createAiConfig({ DEEPSEEK_API_KEY: '   ' })).toThrow(
      'DEEPSEEK_API_KEY is not configured',
    )
  })

  it('wires the deterministic Demo AI client only when DEMO_MODE=true and key is missing or placeholder', () => {
    const missingKey = createAiConfig({ DEMO_MODE: 'true' }, { chunkDelayMs: 0 })
    expect(missingKey.demo).toBe(true)
    expect(missingKey.model).toBe(DEMO_MODEL_ID)

    const placeholderKey = createAiConfig(
      { DEMO_MODE: 'true', DEEPSEEK_API_KEY: 'placeholder' },
      { chunkDelayMs: 0 },
    )
    expect(placeholderKey.demo).toBe(true)

    const liveKey = createAiConfig({ DEMO_MODE: 'true', DEEPSEEK_API_KEY: 'sk-real-secret-999' })
    expect(liveKey.demo).toBe(false)
  })

  it('recognizes demo mode and placeholder keys accurately', () => {
    expect(isDemoMode({ DEMO_MODE: 'true' })).toBe(true)
    expect(isDemoMode({ DEMO_MODE: ' TRUE ' })).toBe(true)
    expect(isDemoMode({ DEMO_MODE: 'false' })).toBe(false)
    expect(isDemoMode({})).toBe(false)

    expect(isPlaceholderApiKey(undefined)).toBe(true)
    expect(isPlaceholderApiKey('')).toBe(true)
    expect(isPlaceholderApiKey('demo')).toBe(true)
    expect(isPlaceholderApiKey('ci-placeholder')).toBe(true)
    expect(isPlaceholderApiKey('your-api-key')).toBe(true)
    expect(isPlaceholderApiKey('sk-9f8e7d6c5b4a')).toBe(false)

    expect(shouldUseDemoAi({ DEMO_MODE: 'true' })).toBe(true)
    expect(shouldUseDemoSearch({ DEMO_MODE: 'true' })).toBe(true)
  })

  it('enables deterministic demo search when DEMO_MODE=true without TAVILY_API_KEY', async () => {
    const env = { DEMO_MODE: 'true' } as NodeJS.ProcessEnv
    expect(isSearchConfigured(env)).toBe(true)
    expect(isSearchConfigured({} as NodeJS.ProcessEnv)).toBe(false)

    const hits = await searchWeb('PostgreSQL MVCC vacuum bloat', { maxResults: 5 }, env)
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.some((hit) => hit.url.includes('postgresql.org'))).toBe(true)
  })
})

describe('deterministic Demo LLM & Search execution', () => {
  it('plans queries, filters homonym noise, and streams grounded reports', async () => {
    const client = createDemoAiClient({ chunkDelayMs: 0, chunkSize: 20 })
    const question = '分析 React Server Components 流式渲染的架构取舍与生产局限'

    const planned = (await client.chat.completions.create({
      model: DEMO_MODEL_ID,
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content: question }],
    })) as { choices: { message: { content: string } }[] }

    const { queries, usedFallback } = parsePlannedQueries(
      planned.choices[0]?.message.content ?? '',
      question,
    )
    expect(usedFallback).toBe(false)
    expect(queries).toHaveLength(3)

    const batches = await Promise.all(queries.map((query) => demoSearchWeb(query)))
    const sources = rankSearchResults(batches)

    expect(sources).toHaveLength(6)
    expect(sources.some((source) => source.url.includes('rsc.org.uk'))).toBe(false)

    const references = sources
      .map((source, idx) => `[${idx + 1}] ${source.title} — ${source.url}\n${source.snippet ?? ''}`)
      .join('\n\n')

    const stream = (await client.chat.completions.create({
      model: DEMO_MODEL_ID,
      stream: true,
      messages: [
        { role: 'system', content: '参考资料：\n\n' + references },
        { role: 'user', content: question },
      ],
    })) as AsyncIterable<{ choices: { delta: { content?: string } }[] }>

    const chunks: string[] = []
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content
      if (delta) chunks.push(delta)
    }

    const report = chunks.join('')
    const analysis = analyzeCitations(chunks, sources.length)

    expect(report).toContain('React Server Components')
    expect(analysis.isValid).toBe(true)
    expect(analysis.precision).toBe(1)
    expect(analysis.validCitations.length).toBeGreaterThanOrEqual(6)
  })

  it('aborts mid-stream immediately when the AbortSignal fires', async () => {
    const client = createDemoAiClient({ chunkDelayMs: 5, chunkSize: 12 })
    const controller = new AbortController()

    const stream = (await client.chat.completions.create(
      {
        model: DEMO_MODEL_ID,
        stream: true,
        messages: [
          {
            role: 'system',
            content: '参考资料：\n\n[1] PostgreSQL Docs — https://www.postgresql.org\nMVCC',
          },
          { role: 'user', content: 'PostgreSQL MVCC 表膨胀如何治理？' },
        ],
      },
      { signal: controller.signal },
    )) as AsyncIterable<{ choices: { delta: { content?: string } }[] }>

    const received: string[] = []

    await expect(async () => {
      for await (const chunk of stream) {
        const delta = chunk.choices[0]?.delta?.content
        if (delta) received.push(delta)
        if (received.length === 2) controller.abort()
      }
    }).rejects.toThrow(/aborted/i)

    expect(received).toHaveLength(2)
  })
})
