import { describe, expect, it } from 'vitest'
import {
  analyzeCitations,
  checkQueryPlanHygiene,
  normalizeSourceUrl,
  parsePlannedQueries,
  rankSearchResults,
  StreamingCitationScanner,
  stripJsonCodeFence,
} from './pipeline.js'

describe('stripJsonCodeFence', () => {
  it('unwraps ```json and plain ``` code fences', () => {
    expect(stripJsonCodeFence('```json\n{"queries":["a"]}\n```')).toBe('{"queries":["a"]}')
    expect(stripJsonCodeFence('```\n{"queries":["a"]}\n```')).toBe('{"queries":["a"]}')
    expect(stripJsonCodeFence('  {"queries":["a"]}  ')).toBe('{"queries":["a"]}')
  })
})

describe('parsePlannedQueries', () => {
  it('trims, collapses whitespace, deduplicates case-insensitively, and caps at 3', () => {
    const raw = JSON.stringify({
      queries: [
        '  React   Server Components  streaming ',
        'react server components streaming',
        '',
        'Next.js Flight serialization boundary',
        'Suspense progressive hydration TTFB',
        'fourth query dropped',
      ],
    })

    expect(parsePlannedQueries(raw, 'fallback')).toEqual({
      usedFallback: false,
      queries: [
        'React Server Components streaming',
        'Next.js Flight serialization boundary',
        'Suspense progressive hydration TTFB',
      ],
    })
  })

  it('falls back to the trimmed question on malformed JSON or empty queries', () => {
    expect(parsePlannedQueries('not-json', '  what is   mvcc  ')).toEqual({
      usedFallback: true,
      queries: ['what is mvcc'],
    })
    expect(parsePlannedQueries('{"queries":["   "]}', 'what is mvcc')).toEqual({
      usedFallback: true,
      queries: ['what is mvcc'],
    })
  })
})

describe('checkQueryPlanHygiene', () => {
  it('flags bare ambiguous acronyms and accepts expanded forms', () => {
    const bare = checkQueryPlanHygiene(['RSC streaming pitfalls'], { acronymsToCheck: ['RSC'] })
    expect(bare.valid).toBe(false)
    expect(bare.unexpandedAcronyms).toEqual(['RSC'])

    const expanded = checkQueryPlanHygiene(['React Server Components (RSC) streaming pitfalls'], {
      acronymsToCheck: ['RSC'],
    })
    expect(expanded.valid).toBe(true)
    expect(expanded.unexpandedAcronyms).toEqual([])
  })

  it('rejects duplicate or out-of-bound query counts', () => {
    expect(checkQueryPlanHygiene([]).withinCountBounds).toBe(false)
    expect(checkQueryPlanHygiene(['a', 'b', 'c', 'd']).withinCountBounds).toBe(false)
    expect(checkQueryPlanHygiene(['same query', 'SAME QUERY']).hasNoDuplicates).toBe(false)
  })
})

describe('normalizeSourceUrl & rankSearchResults', () => {
  it('canonicalizes host case, default ports, tracking params, hashes, and trailing slashes', () => {
    expect(
      normalizeSourceUrl(
        'https://REACT.dev:443/reference/rsc/server-components/?utm_source=x&b=2&a=1&fbclid=z#intro',
      ),
    ).toBe('https://react.dev/reference/rsc/server-components?a=1&b=2')
  })

  it('deduplicates canonical URLs keeping max score and filters below minScore', () => {
    const ranked = rankSearchResults(
      [
        [
          {
            title: 'Low variant',
            url: 'https://react.dev/reference/rsc/#hash',
            snippet: 'low',
            score: 0.4,
          },
          { title: 'Noise', url: 'https://rsc.org.uk/tickets', snippet: 'play', score: 0.12 },
        ],
        [
          {
            title: 'High variant',
            url: 'https://REACT.dev/reference/rsc/?utm_medium=social',
            snippet: 'high',
            score: 0.92,
          },
        ],
      ],
      { minScore: 0.2, maxSources: 6 },
    )

    expect(ranked).toEqual([
      {
        title: 'High variant',
        url: 'https://react.dev/reference/rsc',
        snippet: 'high',
        score: 0.92,
      },
    ])
  })
})

describe('StreamingCitationScanner & analyzeCitations', () => {
  it('produces identical results across full text, arbitrary splits, and 1-char streaming', () => {
    const markdown = [
      '结论一 [1][2]，行内代码 `arr[3]` 与 ``buf[4]`` 不计入引用。',
      '普通链接 [5](https://example.com) 也不计入，越界引用 [9] 会被标记。',
      '```ts',
      'const value = list[1]',
      '```',
      '收尾段落 [2]。',
    ].join('\n')

    const full = analyzeCitations(markdown, 4)
    const charStream = analyzeCitations([...markdown], 4)

    const scanner = new StreamingCitationScanner()
    for (let index = 0; index < markdown.length; index += 3) {
      scanner.push(markdown.slice(index, index + 3))
    }
    scanner.finish()

    expect(full.citations).toEqual([1, 2, 9, 2])
    expect(charStream.citations).toEqual([1, 2, 9, 2])
    expect(scanner.all()).toEqual([1, 2, 9, 2])
    expect(full.validCitations).toEqual([1, 2, 2])
    expect(full.outOfRangeCitations).toEqual([9])
    expect(full.isValid).toBe(false)
    expect(full.precision).toBeCloseTo(0.75)
    expect(full.sourceCoverage).toBeCloseTo(0.5)
  })

  it('flags any citation when sourceCount is 0', () => {
    expect(analyzeCitations('无来源报告，不含角标。', 0)).toMatchObject({
      isValid: true,
      violatesZeroSourceRule: false,
      precision: 1,
    })

    expect(analyzeCitations('无来源却编造了 [1]。', 0)).toMatchObject({
      isValid: false,
      violatesZeroSourceRule: true,
      outOfRangeCitations: [1],
      precision: 0,
    })
  })
})
