import 'dotenv/config'
import { z } from 'zod'
import { demoSearchWeb, shouldUseDemoSearch } from './demo.js'

const baseUrl = process.env.TAVILY_BASE_URL ?? 'https://api.tavily.com'

const searchResponseSchema = z.object({
  results: z
    .array(
      z.object({
        title: z.string().optional(),
        url: z.string(),
        content: z.string().optional(),
        // Relevance in 0..1. Kept so the pipeline can rank and filter instead of
        // trusting whichever query happened to run first.
        score: z.number().optional(),
      }),
    )
    .default([]),
})

export interface SearchResult {
  title: string
  url: string
  snippet: string
  /** Absent for providers that do not report relevance. */
  score?: number
}

/**
 * Search is optional: without a key the research pipeline still produces a
 * report, it just cannot cite sources. Callers must check this before searching.
 */
export function isSearchConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  if (shouldUseDemoSearch(env)) return true

  return Boolean(env.TAVILY_API_KEY?.trim())
}

export async function searchWeb(
  query: string,
  options: { maxResults?: number; signal?: AbortSignal } = {},
  env: NodeJS.ProcessEnv = process.env,
): Promise<SearchResult[]> {
  if (shouldUseDemoSearch(env)) {
    return demoSearchWeb(query, options)
  }

  const apiKey = env.TAVILY_API_KEY?.trim()

  if (!apiKey) {
    throw new Error('TAVILY_API_KEY is not configured')
  }

  const response = await fetch(`${baseUrl}/search`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: 'basic',
      include_answer: false,
      max_results: options.maxResults ?? 5,
    }),
    signal: options.signal,
  })

  if (!response.ok) {
    throw new Error(`Tavily search failed with HTTP ${response.status}`)
  }

  const parsed = searchResponseSchema.safeParse(await response.json())

  if (!parsed.success) {
    throw new Error('Tavily returned an unexpected payload')
  }

  return parsed.data.results.map((result) => ({
    title: result.title?.trim() || result.url,
    url: result.url,
    snippet: (result.content ?? '').trim().slice(0, 500),
    score: result.score,
  }))
}
