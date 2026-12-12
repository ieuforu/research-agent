import { z } from 'zod'
import type { ResearchSource } from './taskEvents.js'
import type { SearchResult } from './tavily.js'

export const MAX_PLANNED_QUERIES = 3
export const MAX_QUERY_LENGTH = 240
export const MAX_SOURCES = 6
export const DEFAULT_MIN_SEARCH_SCORE = 0.2

const TRACKING_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
])

/**
 * Ambiguous technical acronyms that regularly collide with unrelated domains in
 * open web search (e.g. "RSC" -> Royal Shakespeare Company) unless expanded.
 */
export const KNOWN_ACRONYM_EXPANSIONS: Record<string, readonly string[]> = {
  RSC: ['react server component'],
  MVCC: ['multi-version concurrency control', 'multiversion concurrency control', '多版本并发控制'],
  EV: ['electric vehicle', '新能源汽车', '电动汽车', '纯电动'],
  WAL: ['write-ahead log', '预写式日志', '预写日志'],
  RAG: ['retrieval-augmented generation', '检索增强生成'],
  SSR: ['server-side rendering', '服务端渲染'],
}

const searchPlanSchema = z.object({
  queries: z.array(z.string()).default([]),
})

/** Strips an optional ```json ... ``` wrapper around a JSON object response. */
export function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim()
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)

  return match ? match[1].trim() : trimmed
}

export interface ParsedQueryPlan {
  queries: string[]
  usedFallback: boolean
}

/**
 * Parses and normalizes planner output into 1..3 deduplicated search queries.
 * Planning is best-effort: malformed JSON or empty output falls back to the
 * original question rather than failing the research task.
 */
export function parsePlannedQueries(
  raw: string,
  fallbackQuestion: string,
  options: { maxQueries?: number; maxQueryLength?: number } = {},
): ParsedQueryPlan {
  const maxQueries = options.maxQueries ?? MAX_PLANNED_QUERIES
  const maxQueryLength = options.maxQueryLength ?? MAX_QUERY_LENGTH
  const fallback = fallbackQuestion.trim().replace(/\s+/g, ' ')

  try {
    const cleaned = stripJsonCodeFence(raw)
    const parsed = searchPlanSchema.safeParse(JSON.parse(cleaned))

    if (!parsed.success) {
      return { queries: fallback ? [fallback] : [], usedFallback: true }
    }

    const seen = new Set<string>()
    const queries: string[] = []

    for (const entry of parsed.data.queries) {
      const normalized = entry.trim().replace(/\s+/g, ' ').slice(0, maxQueryLength).trim()

      if (!normalized) continue

      const key = normalized.toLowerCase()

      if (seen.has(key)) continue

      seen.add(key)
      queries.push(normalized)

      if (queries.length >= maxQueries) break
    }

    if (queries.length === 0) {
      return { queries: fallback ? [fallback] : [], usedFallback: true }
    }

    return { queries, usedFallback: false }
  } catch {
    return { queries: fallback ? [fallback] : [], usedFallback: true }
  }
}

export interface QueryPlanHygieneResult {
  valid: boolean
  withinCountBounds: boolean
  withinLengthBounds: boolean
  hasNoDuplicates: boolean
  unexpandedAcronyms: string[]
}

/**
 * Checks whether a planned query list obeys the planner contract: bounded count,
 * bounded length, no duplicates, and no bare ambiguous acronyms without their
 * expanded technical form.
 */
export function checkQueryPlanHygiene(
  queries: readonly string[],
  options: {
    acronymsToCheck?: readonly string[]
    maxQueries?: number
    maxQueryLength?: number
  } = {},
): QueryPlanHygieneResult {
  const maxQueries = options.maxQueries ?? MAX_PLANNED_QUERIES
  const maxQueryLength = options.maxQueryLength ?? MAX_QUERY_LENGTH
  const acronyms = options.acronymsToCheck ?? Object.keys(KNOWN_ACRONYM_EXPANSIONS)

  const withinCountBounds = queries.length >= 1 && queries.length <= maxQueries
  const withinLengthBounds =
    queries.length > 0 &&
    queries.every(
      (query) =>
        query.length >= 1 &&
        query.length <= maxQueryLength &&
        query === query.trim() &&
        !/\s{2,}/.test(query),
    )

  const uniqueKeys = new Set(queries.map((query) => query.trim().toLowerCase()))
  const hasNoDuplicates = uniqueKeys.size === queries.length

  const unexpanded = new Set<string>()

  for (const acronym of acronyms) {
    const expansions = KNOWN_ACRONYM_EXPANSIONS[acronym] ?? []
    const escaped = acronym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // ASCII acronyms inside CJK strings still need clear non-ASCII-letter boundaries.
    const barePattern = new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, 'i')

    for (const query of queries) {
      if (!barePattern.test(query)) continue

      const lower = query.toLowerCase()
      const isExpanded = expansions.some((expansion) => lower.includes(expansion.toLowerCase()))

      if (!isExpanded) {
        unexpanded.add(acronym)
      }
    }
  }

  const unexpandedAcronyms = [...unexpanded]
  const valid =
    withinCountBounds && withinLengthBounds && hasNoDuplicates && unexpandedAcronyms.length === 0

  return {
    valid,
    withinCountBounds,
    withinLengthBounds,
    hasNoDuplicates,
    unexpandedAcronyms,
  }
}

/**
 * Canonicalizes a source URL for deduplication: strips hash fragments, common
 * tracking parameters, default ports, and non-root trailing slashes.
 */
export function normalizeSourceUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()

  try {
    const parsed = new URL(trimmed)

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return trimmed
    }

    parsed.hash = ''
    parsed.hostname = parsed.hostname.toLowerCase()

    if (
      (parsed.protocol === 'http:' && parsed.port === '80') ||
      (parsed.protocol === 'https:' && parsed.port === '443')
    ) {
      parsed.port = ''
    }

    for (const key of [...parsed.searchParams.keys()]) {
      if (TRACKING_QUERY_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key)
      }
    }

    parsed.searchParams.sort()

    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.replace(/\/+$/, '')
    }

    return parsed.toString()
  } catch {
    return trimmed
  }
}

export interface RankedSearchResult extends ResearchSource {
  score?: number
}

/**
 * Merges multi-query search batches: drops hits below `minScore`, deduplicates
 * by canonical URL while retaining the highest relevance score, and sorts the
 * global union descending by score.
 */
export function rankSearchResults(
  batches: readonly (readonly SearchResult[])[],
  options: { minScore?: number; maxSources?: number } = {},
): RankedSearchResult[] {
  const minScore = options.minScore ?? DEFAULT_MIN_SEARCH_SCORE
  const maxSources = options.maxSources ?? MAX_SOURCES
  const bestByUrl = new Map<string, RankedSearchResult>()

  for (const batch of batches) {
    for (const item of batch) {
      if (item.score !== undefined && item.score < minScore) continue

      const canonicalUrl = normalizeSourceUrl(item.url)
      const candidate: RankedSearchResult = {
        title: item.title,
        url: canonicalUrl,
        snippet: item.snippet,
        score: item.score,
      }
      const existing = bestByUrl.get(canonicalUrl)

      if (!existing || (candidate.score ?? 0) > (existing.score ?? 0)) {
        bestByUrl.set(canonicalUrl, candidate)
      }
    }
  }

  return [...bestByUrl.values()]
    .sort((left, right) => (right.score ?? 0) - (left.score ?? 0))
    .slice(0, maxSources)
}

/**
 * Chunk-boundary-resilient scanner for `[n]` citations in streamed Markdown.
 *
 * Ignores `[n]` inside fenced code blocks, inline backtick code spans, and
 * Markdown links (`[n](url)`), and buffers ambiguous trailing prefixes (`[`,
 * `[1`, `[1]`, or partial backtick runs) across SSE token boundaries.
 */
export class StreamingCitationScanner {
  private buffer = ''
  private mode: 'prose' | 'inline-code' | 'fenced-code' = 'prose'
  private inlineTicks = 1
  private readonly collected: number[] = []

  push(delta: string): number[] {
    if (!delta) return []

    this.buffer += delta

    return this.drain(false)
  }

  finish(): number[] {
    return this.drain(true)
  }

  all(): number[] {
    return [...this.collected]
  }

  private drain(final: boolean): number[] {
    const emitted: number[] = []

    while (this.buffer.length > 0) {
      if (this.mode === 'fenced-code') {
        const fenceIndex = this.buffer.indexOf('```')

        if (fenceIndex !== -1) {
          this.buffer = this.buffer.slice(fenceIndex + 3)
          this.mode = 'prose'
          continue
        }

        if (final) {
          this.buffer = ''
          break
        }

        // Retain up to 2 trailing backticks in case the closing fence is split.
        const trailingBackticks = /`{1,2}$/.exec(this.buffer)?.[0].length ?? 0
        this.buffer = trailingBackticks > 0 ? this.buffer.slice(-trailingBackticks) : ''
        break
      }

      if (this.mode === 'inline-code') {
        const closingTicks = '`'.repeat(this.inlineTicks)
        const tickIndex = this.buffer.indexOf(closingTicks)
        const newlineIndex = this.buffer.indexOf('\n')

        if (newlineIndex !== -1 && (tickIndex === -1 || newlineIndex < tickIndex)) {
          this.buffer = this.buffer.slice(newlineIndex + 1)
          this.mode = 'prose'
          continue
        }

        if (tickIndex !== -1) {
          this.buffer = this.buffer.slice(tickIndex + this.inlineTicks)
          this.mode = 'prose'
          continue
        }

        if (final) {
          this.buffer = ''
          break
        }

        const keepMax = this.inlineTicks - 1
        const trailing = keepMax > 0 && this.buffer.endsWith('`') ? '`' : ''
        this.buffer = trailing
        break
      }

      // Prose mode: check backticks and `[` markers.
      const head = this.buffer[0]

      if (head === '`') {
        const run = /^`+/.exec(this.buffer)?.[0].length ?? 1

        if (run >= 3) {
          this.buffer = this.buffer.slice(run)
          this.mode = 'fenced-code'
          continue
        }

        if (!final && run === this.buffer.length) {
          // Wait to see whether more backticks turn this into a fenced block.
          break
        }

        this.inlineTicks = run
        this.buffer = this.buffer.slice(run)
        this.mode = 'inline-code'
        continue
      }

      if (head === '[') {
        // Wait if buffer is still a valid prefix of `[dd](` and more chunks may arrive.
        if (!final && /^\[\d{0,2}\]?$/.test(this.buffer)) {
          break
        }

        const citeMatch = /^\[(\d{1,2})\]/.exec(this.buffer)

        if (citeMatch) {
          const fullLength = citeMatch[0].length
          const nextChar = this.buffer[fullLength]

          if (nextChar === '(') {
            // Markdown link `[n](https://...)`, not a superscript citation.
            this.buffer = this.buffer.slice(fullLength + 1)
            continue
          }

          const number = Number(citeMatch[1])
          this.collected.push(number)
          emitted.push(number)
          this.buffer = this.buffer.slice(fullLength)
          continue
        }

        this.buffer = this.buffer.slice(1)
        continue
      }

      // Advance cleanly to the next special character (`[` or `` ` ``).
      let nextSpecial = -1

      for (let index = 1; index < this.buffer.length; index += 1) {
        const char = this.buffer[index]

        if (char === '[' || char === '`') {
          nextSpecial = index
          break
        }
      }

      if (nextSpecial === -1) {
        this.buffer = ''
        break
      }

      this.buffer = this.buffer.slice(nextSpecial)
    }

    return emitted
  }
}

export interface CitationAnalysis {
  citations: number[]
  uniqueCitations: number[]
  validCitations: number[]
  outOfRangeCitations: number[]
  violatesZeroSourceRule: boolean
  precision: number
  sourceCoverage: number
  isValid: boolean
}

/**
 * Extracts `[n]` citations from either a full report string or an array of
 * streamed token deltas, and checks grounding against `sourceCount`.
 */
export function analyzeCitations(
  reportOrChunks: string | readonly string[],
  sourceCount: number,
): CitationAnalysis {
  const scanner = new StreamingCitationScanner()
  const chunks = typeof reportOrChunks === 'string' ? [reportOrChunks] : reportOrChunks

  for (const chunk of chunks) {
    scanner.push(chunk)
  }

  scanner.finish()

  const citations = scanner.all()
  const uniqueCitations = [...new Set(citations)]
  const validCitations = citations.filter((num) => num >= 1 && num <= sourceCount)
  const outOfRangeCitations = citations.filter((num) => num < 1 || num > sourceCount)
  const uniqueValid = new Set(validCitations)
  const violatesZeroSourceRule = sourceCount === 0 && citations.length > 0

  const precision = citations.length === 0 ? 1 : validCitations.length / citations.length
  const sourceCoverage = sourceCount === 0 ? 1 : uniqueValid.size / sourceCount
  const isValid = outOfRangeCitations.length === 0 && !violatesZeroSourceRule

  return {
    citations,
    uniqueCitations,
    validCitations,
    outOfRangeCitations,
    violatesZeroSourceRule,
    precision,
    sourceCoverage,
    isValid,
  }
}
