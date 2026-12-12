import { createDemoAiClient, DEMO_MODEL_ID, demoSearchWeb, planDemoQueries } from '../lib/demo.js'
import {
  analyzeCitations,
  checkQueryPlanHygiene,
  DEFAULT_MIN_SEARCH_SCORE,
  MAX_PLANNED_QUERIES,
  MAX_SOURCES,
  normalizeSourceUrl,
  parsePlannedQueries,
  rankSearchResults,
} from '../lib/pipeline.js'
import type { SearchResult } from '../lib/tavily.js'

export type EvalSuiteId = 'query-planning' | 'retrieval-ranking' | 'citation-grounding'

export interface EvalCaseOutcome {
  passed: boolean
  detail: string
  metrics?: {
    precision?: number
    coverage?: number
  }
}

export interface EvalCase {
  id: string
  suite: EvalSuiteId
  title: string
  run: () => Promise<EvalCaseOutcome> | EvalCaseOutcome
}

function approxEqual(left: number, right: number, epsilon = 1e-6): boolean {
  return Math.abs(left - right) <= epsilon
}

export const EVAL_CASES: readonly EvalCase[] = [
  // --- Suite 1: Query Planning Hygiene & Normalization ---
  {
    id: 'qp-01-rsc-acronym-expansion',
    suite: 'query-planning',
    title: 'Expands ambiguous RSC acronym and enforces query count/length bounds',
    run: () => {
      const raw = JSON.stringify({
        queries: [
          'React Server Components Flight streaming Suspense architecture trade-offs',
          'React Server Components client boundary serialization limitations',
          'Next.js App Router React Server Components SSR hydration payload size',
        ],
      })
      const parsed = parsePlannedQueries(raw, 'RSC 流式渲染有哪些局限？')
      const hygiene = checkQueryPlanHygiene(parsed.queries, { acronymsToCheck: ['RSC'] })

      const passed =
        !parsed.usedFallback &&
        parsed.queries.length === 3 &&
        hygiene.valid &&
        hygiene.unexpandedAcronyms.length === 0

      return {
        passed,
        detail: passed
          ? `3 normalized queries, RSC expanded (${parsed.queries[0].slice(0, 36)}…)`
          : `hygiene failed: ${JSON.stringify(hygiene)}`,
      }
    },
  },
  {
    id: 'qp-02-bare-acronym-guardrail',
    suite: 'query-planning',
    title: 'Flags bare ambiguous acronyms (RSC, MVCC, EV) when unexpanded',
    run: () => {
      const badQueries = [
        'RSC production limitations and streaming',
        'MVCC dead tuple cleanup overhead',
        '2026 EV tax credit cap',
      ]
      const hygiene = checkQueryPlanHygiene(badQueries, {
        acronymsToCheck: ['RSC', 'MVCC', 'EV'],
      })
      const annotatedQueries = [
        'React Server Components (RSC) production streaming limitations',
        'PostgreSQL Multi-Version Concurrency Control (MVCC) dead tuple bloat',
        '2026 新能源汽车 (EV) 车辆购置税减半限额',
      ]
      const cleanHygiene = checkQueryPlanHygiene(annotatedQueries, {
        acronymsToCheck: ['RSC', 'MVCC', 'EV'],
      })

      const passed =
        !hygiene.valid &&
        hygiene.unexpandedAcronyms.length === 3 &&
        cleanHygiene.valid &&
        cleanHygiene.unexpandedAcronyms.length === 0

      return {
        passed,
        detail: passed
          ? `flagged [${hygiene.unexpandedAcronyms.join(', ')}] when bare; passed when expanded`
          : `unexpected acronym check: bare=${JSON.stringify(hygiene)}, expanded=${JSON.stringify(cleanHygiene)}`,
      }
    },
  },
  {
    id: 'qp-03-fence-dedup-and-cap',
    suite: 'query-planning',
    title: 'Strips Markdown JSON fences, trims whitespace, deduplicates, and caps at 3',
    run: () => {
      const fenced = [
        '```json',
        JSON.stringify({
          queries: [
            '  PostgreSQL   Multi-Version Concurrency Control  vacuum bloat ',
            'postgresql multi-version concurrency control vacuum bloat',
            '   ',
            'PostgreSQL Heap-Only Tuple HOT update index amplification',
            'PostgreSQL autovacuum scale factor high-write tuning',
            'PostgreSQL pg_repack online compaction lock behavior',
          ],
        }),
        '```',
      ].join('\n')

      const parsed = parsePlannedQueries(fenced, 'fallback question')
      const hygiene = checkQueryPlanHygiene(parsed.queries)
      const passed =
        !parsed.usedFallback &&
        parsed.queries.length === MAX_PLANNED_QUERIES &&
        parsed.queries[0] === 'PostgreSQL Multi-Version Concurrency Control vacuum bloat' &&
        hygiene.valid

      return {
        passed,
        detail: passed
          ? `collapsed 6 noisy items -> ${parsed.queries.length} clean unique queries`
          : `got ${JSON.stringify(parsed)}`,
      }
    },
  },
  {
    id: 'qp-04-malformed-planner-fallback',
    suite: 'query-planning',
    title: 'Falls back to trimmed user question on malformed JSON or empty query list',
    run: () => {
      const question = '  PostgreSQL 17 autovacuum freeze 机制是什么？  '
      const nonJson = parsePlannedQueries('1) query one\n2) query two', question)
      const wrongShape = parsePlannedQueries('{"plan":["wrong-key"]}', question)
      const emptyArray = parsePlannedQueries('{"queries":["  ",""]}', question)

      const expected = 'PostgreSQL 17 autovacuum freeze 机制是什么？'
      const passed =
        nonJson.usedFallback &&
        nonJson.queries[0] === expected &&
        wrongShape.usedFallback &&
        wrongShape.queries[0] === expected &&
        emptyArray.usedFallback &&
        emptyArray.queries[0] === expected

      return {
        passed,
        detail: passed
          ? 'non-JSON, wrong schema, and whitespace-only arrays all fell back cleanly'
          : 'fallback mismatch on malformed planner output',
      }
    },
  },
  {
    id: 'qp-05-demo-planner-hygiene',
    suite: 'query-planning',
    title: 'Validates built-in Demo planner acronym expansion across curated & custom prompts',
    run: () => {
      const prompts = [
        'RSC 流式渲染在生产有哪些局限？',
        '2026 EV 购置税调整',
        'Postgres MVCC 表膨胀怎么治理？',
        'WAL 与 RAG 混合检索系统的 SSR 首屏延迟如何优化？',
      ]

      const results = prompts.map((prompt) => {
        const queries = planDemoQueries(prompt)
        return { prompt, queries, hygiene: checkQueryPlanHygiene(queries) }
      })

      const failing = results.find((item) => !item.hygiene.valid)
      const passed = !failing

      return {
        passed,
        detail: passed
          ? `all ${prompts.length} acronym-heavy prompts produced self-contained plans`
          : `failed on "${failing.prompt}": ${JSON.stringify(failing.hygiene)}`,
      }
    },
  },

  // --- Suite 2: Retrieval Ranking, Deduplication & Noise Filtering ---
  {
    id: 'rr-01-rsc-homonym-noise-resistance',
    suite: 'retrieval-ranking',
    title: 'Ranks react.dev/nextjs.org above Royal Shakespeare Company homonym noise',
    run: () => {
      // Query 1 used a bare "RSC" acronym and pulled theater hits; Queries 2-3 used expanded terms.
      const batches: SearchResult[][] = [
        [
          {
            title: 'Royal Shakespeare Company — Stratford Season',
            url: 'https://www.rsc.org.uk/whats-on',
            snippet: 'Book theatre tickets in Stratford-upon-Avon.',
            score: 0.34,
          },
          {
            title: 'RSC Box Office Seating Plan',
            url: 'https://www.rsc.org.uk/visit/box-office',
            snippet: 'Royal Shakespeare Theatre seating map.',
            score: 0.16,
          },
          {
            title: 'Royal Society of Chemistry Journals',
            url: 'https://pubs.rsc.org/',
            snippet: 'Chemical science research publications.',
            score: 0.19,
          },
        ],
        [
          {
            title: 'React Reference: Server Components',
            url: 'https://react.dev/reference/rsc/server-components',
            snippet: 'Server Components render ahead of time outside the client bundle.',
            score: 0.95,
          },
          {
            title: 'RFC 0188: React Server Components',
            url: 'https://github.com/reactjs/rfcs/blob/main/text/0188-server-components.md',
            snippet: 'Flight wire format and serialization boundary design.',
            score: 0.9,
          },
        ],
        [
          {
            title: 'Next.js App Router: Streaming with Suspense',
            url: 'https://nextjs.org/docs/app/building-your-application/routing/loading-ui-and-streaming',
            snippet: 'Progressive HTML and Flight streaming over a single HTTP connection.',
            score: 0.87,
          },
        ],
      ]

      const ranked = rankSearchResults(batches, {
        minScore: DEFAULT_MIN_SEARCH_SCORE,
        maxSources: MAX_SOURCES,
      })

      const topThreeHosts = ranked.slice(0, 3).map((item) => new URL(item.url).hostname)
      const subThresholdDropped = !ranked.some(
        (item) => item.url.includes('box-office') || item.url.includes('pubs.rsc.org'),
      )
      const passed =
        subThresholdDropped &&
        topThreeHosts[0] === 'react.dev' &&
        topThreeHosts[1] === 'github.com' &&
        topThreeHosts[2] === 'nextjs.org'

      return {
        passed,
        detail: passed
          ? `top-3 technical hosts [${topThreeHosts.join(', ')}]; 2 sub-0.2 homonyms dropped`
          : `unexpected ranking: ${ranked.map((r) => `${r.url}(${r.score})`).join(', ')}`,
        metrics: { precision: 3 / ranked.length },
      }
    },
  },
  {
    id: 'rr-02-url-normalization-max-score',
    suite: 'retrieval-ranking',
    title: 'Deduplicates URL variants (hash, utm_*, trailing slash, host case) keeping max score',
    run: () => {
      const batches: SearchResult[][] = [
        [
          {
            title: 'Routine Vacuuming (low score variant)',
            url: 'https://WWW.PostgreSQL.org/docs/17/routine-vacuuming.html/?utm_source=hn&utm_medium=social#AUTOVACUUM',
            snippet: 'short snippet',
            score: 0.41,
          },
        ],
        [
          {
            title: 'PostgreSQL 17: Section 24.1 Routine Vacuuming',
            url: 'https://www.postgresql.org/docs/17/routine-vacuuming.html',
            snippet: 'authoritative full snippet',
            score: 0.93,
          },
        ],
        [
          {
            title: 'Routine Vacuuming (medium score variant)',
            url: 'https://www.postgresql.org:443/docs/17/routine-vacuuming.html?fbclid=IwAR123#WRAPAROUND',
            snippet: 'medium snippet',
            score: 0.67,
          },
        ],
      ]

      const ranked = rankSearchResults(batches)
      const canonical = normalizeSourceUrl(batches[0][0].url)
      const passed =
        ranked.length === 1 &&
        canonical === 'https://www.postgresql.org/docs/17/routine-vacuuming.html' &&
        ranked[0].url === canonical &&
        ranked[0].score === 0.93 &&
        ranked[0].title === 'PostgreSQL 17: Section 24.1 Routine Vacuuming'

      return {
        passed,
        detail: passed
          ? `collapsed 3 URL variants -> 1 canonical entry at max score ${ranked[0].score}`
          : `got ${JSON.stringify(ranked)}`,
      }
    },
  },
  {
    id: 'rr-03-score-threshold-all-noise',
    suite: 'retrieval-ranking',
    title: 'Drops all hits below SEARCH_MIN_SCORE (0.2) so prompt enters honest no-hits mode',
    run: () => {
      const batches: SearchResult[][] = [
        [
          { title: 'Noise 1', url: 'https://noise.example/1', snippet: 'n1', score: 0.199 },
          { title: 'Noise 2', url: 'https://noise.example/2', snippet: 'n2', score: 0.04 },
        ],
        [{ title: 'Noise 3', url: 'https://noise.example/3', snippet: 'n3', score: 0.12 }],
      ]

      const ranked = rankSearchResults(batches, { minScore: DEFAULT_MIN_SEARCH_SCORE })
      const passed = ranked.length === 0

      return {
        passed,
        detail: passed
          ? '3 sub-0.2 hits filtered to 0 sources (prevents noisy evidence injection)'
          : `expected empty sources, got ${ranked.length}`,
      }
    },
  },
  {
    id: 'rr-04-global-union-cap-order-independence',
    suite: 'retrieval-ranking',
    title: 'Sorts global union across 3 queries descending and enforces MAX_SOURCES (6)',
    run: () => {
      const batches: SearchResult[][] = [
        [
          { title: 'Q1-A', url: 'https://a.example/1', snippet: 'a1', score: 0.31 },
          { title: 'Q1-B', url: 'https://a.example/2', snippet: 'a2', score: 0.29 },
          { title: 'Q1-C', url: 'https://a.example/3', snippet: 'a3', score: 0.27 },
          { title: 'Q1-D', url: 'https://a.example/4', snippet: 'a4', score: 0.25 },
        ],
        [
          { title: 'Q2-A', url: 'https://b.example/1', snippet: 'b1', score: 0.74 },
          { title: 'Q2-B', url: 'https://b.example/2', snippet: 'b2', score: 0.71 },
          { title: 'Q2-C', url: 'https://b.example/3', snippet: 'b3', score: 0.68 },
          { title: 'Q2-D', url: 'https://b.example/4', snippet: 'b4', score: 0.45 },
        ],
        [
          { title: 'Q3-A', url: 'https://c.example/1', snippet: 'c1', score: 0.96 },
          { title: 'Q3-B', url: 'https://c.example/2', snippet: 'c2', score: 0.91 },
          { title: 'Q3-C', url: 'https://c.example/3', snippet: 'c3', score: 0.84 },
          { title: 'Q3-D', url: 'https://c.example/4', snippet: 'c4', score: 0.52 },
        ],
      ]

      const ranked = rankSearchResults(batches)
      const scores = ranked.map((item) => item.score ?? 0)
      const expectedScores = [0.96, 0.91, 0.84, 0.74, 0.71, 0.68]
      const passed =
        ranked.length === MAX_SOURCES &&
        scores.every((score, idx) => approxEqual(score, expectedScores[idx]))

      return {
        passed,
        detail: passed
          ? `selected top 6 of 12 [${scores.join(', ')}]; 0 low-score Q1 items leaked in`
          : `unexpected top scores: [${scores.join(', ')}]`,
      }
    },
  },
  {
    id: 'rr-05-unscored-provider-retention',
    suite: 'retrieval-ranking',
    title: 'Retains unscored provider hits while ranking scored evidence ahead',
    run: () => {
      const batches: SearchResult[][] = [
        [
          { title: 'Unscored Doc', url: 'https://docs.example/unscored', snippet: 'u' },
          { title: 'Low Noise', url: 'https://docs.example/noise', snippet: 'n', score: 0.05 },
        ],
        [
          {
            title: 'Scored Primary',
            url: 'https://docs.example/scored',
            snippet: 's',
            score: 0.82,
          },
        ],
      ]

      const ranked = rankSearchResults(batches)
      const passed =
        ranked.length === 2 &&
        ranked[0].url === 'https://docs.example/scored' &&
        ranked[1].url === 'https://docs.example/unscored'

      return {
        passed,
        detail: passed
          ? 'scored hit ranked #1, unscored hit kept #2, scored <0.2 hit dropped'
          : `unexpected result: ${JSON.stringify(ranked)}`,
      }
    },
  },

  // --- Suite 3: Citation Grounding, Bounds & Chunk-Split Resilience ---
  {
    id: 'cg-01-grounded-six-source-report',
    suite: 'citation-grounding',
    title: 'Verifies 100% precision and full coverage on a 6-source cited report',
    run: () => {
      const report = [
        '## 2026 购置税政策摘要',
        '',
        '新能源汽车车辆购置税改为减半征收，单车减税上限 1.5 万元 [1][3]。',
        '- 计税价格临界点为不含税 30 万元 [5]，换电车型可按不含电池发票计税 [4]。',
        '- 纯电与插混车型须满足新版能耗与续航国标 [2][6]。',
      ].join('\n')

      const analysis = analyzeCitations(report, 6)
      const passed =
        analysis.isValid &&
        approxEqual(analysis.precision, 1) &&
        approxEqual(analysis.sourceCoverage, 1) &&
        analysis.outOfRangeCitations.length === 0

      return {
        passed,
        detail: passed
          ? `6/6 citations valid, coverage ${(analysis.sourceCoverage * 100).toFixed(0)}%`
          : `unexpected analysis: ${JSON.stringify(analysis)}`,
        metrics: { precision: analysis.precision, coverage: analysis.sourceCoverage },
      }
    },
  },
  {
    id: 'cg-02-out-of-range-citation-detection',
    suite: 'citation-grounding',
    title: 'Flags out-of-range [n] > sources.length and 0-indexed [0] hallucinations',
    run: () => {
      const report = '有效结论见 [1] 与 [3]，但模型又编造了不存在的 [5] 和越界编号 [0]。'
      const analysis = analyzeCitations(report, 3)

      const passed =
        !analysis.isValid &&
        analysis.validCitations.length === 2 &&
        analysis.outOfRangeCitations.length === 2 &&
        analysis.outOfRangeCitations[0] === 5 &&
        analysis.outOfRangeCitations[1] === 0 &&
        approxEqual(analysis.precision, 0.5)

      return {
        passed,
        detail: passed
          ? `flagged out-of-range [${analysis.outOfRangeCitations.join(', ')}]; precision=0.50`
          : `unexpected analysis: ${JSON.stringify(analysis)}`,
      }
    },
  },
  {
    id: 'cg-03-zero-source-no-citation-rule',
    suite: 'citation-grounding',
    title: 'Enforces zero-source no-citation rule when search is unconfigured or returns 0 hits',
    run: () => {
      const honestReport =
        '当前未接入搜索工具，仅依据自身知识说明 MVCC 多版本并发控制原理（无外部引用）。'
      const hallucinatedReport = '根据权威文档 [1] 和官方博客 [2]，该配置可提升吞吐。'

      const honest = analyzeCitations(honestReport, 0)
      const hallucinated = analyzeCitations(hallucinatedReport, 0)

      const passed =
        honest.isValid &&
        !honest.violatesZeroSourceRule &&
        honest.precision === 1 &&
        !hallucinated.isValid &&
        hallucinated.violatesZeroSourceRule &&
        hallucinated.precision === 0 &&
        hallucinated.outOfRangeCitations.length === 2

      return {
        passed,
        detail: passed
          ? 'uncited 0-source report passed; hallucinated [1][2] flagged with precision=0'
          : `honest=${JSON.stringify(honest)}, hallucinated=${JSON.stringify(hallucinated)}`,
        metrics: { precision: honest.precision, coverage: honest.sourceCoverage },
      }
    },
  },
  {
    id: 'cg-04-chunk-split-and-code-resilience',
    suite: 'citation-grounding',
    title: 'Reconstructs split [n] across arbitrary SSE token chunks while ignoring code & links',
    run: () => {
      const fullReport = [
        '堆表通过 `tuple_header.t_choice[1]` 与 ``ctid_chain[2]`` 追踪版本 [1][3]。',
        '参考 [2](https://www.postgresql.org/docs/17/mvcc.html) 了解背景，锁行为见 [6]。',
        '```sql',
        'SELECT payload[4], tags[5] FROM research_tasks;',
        '```',
        '最终治理建议见 [3]。',
      ].join('\n')

      // Pathological token boundaries splitting inside `[1]`, `[3]`, `[2](url)`, inline code, and ``` fences.
      const pathologicalChunks = [
        '堆表通过 `tuple_header.t_choice[',
        '1]` 与 `',
        '`ctid_chain[',
        '2]`',
        '` 追踪版本 [',
        '1',
        '][',
        '3',
        ']。\n参考 [2]',
        '(https://www.postgresql.org/docs/17/mvcc.html) 了解背景，锁行为见 [6',
        ']。\n`',
        '``sql\nSELECT payload[',
        '4], tags[5] FROM research_tasks;\n``',
        '`\n最终治理建议见 [',
        '3]。',
      ]
      const singleCharChunks = [...fullReport]

      const baseline = analyzeCitations(fullReport, 6)
      const splitResult = analyzeCitations(pathologicalChunks, 6)
      const charByChar = analyzeCitations(singleCharChunks, 6)

      const expected = [1, 3, 6, 3]
      const sameAsExpected = (list: number[]) =>
        list.length === expected.length && list.every((val, idx) => val === expected[idx])

      const passed =
        baseline.isValid &&
        sameAsExpected(baseline.citations) &&
        sameAsExpected(splitResult.citations) &&
        sameAsExpected(charByChar.citations) &&
        approxEqual(splitResult.precision, 1) &&
        approxEqual(splitResult.sourceCoverage, 0.5)

      return {
        passed,
        detail: passed
          ? `full, mid-bracket split, and 1-char stream all extracted [${expected.join(', ')}]`
          : `mismatch: full=${JSON.stringify(baseline.citations)}, split=${JSON.stringify(splitResult.citations)}, 1char=${JSON.stringify(charByChar.citations)}`,
        metrics: { precision: splitResult.precision, coverage: splitResult.sourceCoverage },
      }
    },
  },
  {
    id: 'cg-05-demo-end-to-end-grounding',
    suite: 'citation-grounding',
    title: 'Verifies 100% citation grounding across all built-in Demo LLM & Search scenarios',
    run: async () => {
      const demoAi = createDemoAiClient({ chunkDelayMs: 0, chunkSize: 11 })
      const questions = [
        '2026 年新能源汽车购置税减免政策有哪些调整？',
        '分析 React Server Components 流式渲染的架构取舍与生产局限',
        'PostgreSQL MVCC 多版本并发控制为何会导致表膨胀，VACUUM 如何治理？',
        'Raft 共识算法在网络分区下如何防止脑裂？',
      ]

      let totalPrecision = 0
      let totalCoverage = 0

      for (const question of questions) {
        const planResponse = (await demoAi.chat.completions.create({
          model: DEMO_MODEL_ID,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: question }],
        })) as { choices: { message: { content: string } }[] }

        const queries = parsePlannedQueries(
          planResponse.choices[0]?.message.content ?? '',
          question,
        ).queries
        const batches = await Promise.all(queries.map((query) => demoSearchWeb(query)))
        const sources = rankSearchResults(batches)
        const references = sources
          .map(
            (source, idx) =>
              `[${idx + 1}] ${source.title} — ${source.url}\n${source.snippet ?? ''}`,
          )
          .join('\n\n')

        const stream = (await demoAi.chat.completions.create({
          model: DEMO_MODEL_ID,
          stream: true,
          messages: [
            { role: 'system', content: '你是一名严谨的研究助手。' },
            { role: 'system', content: `参考资料：\n\n${references}` },
            { role: 'user', content: question },
          ],
        })) as AsyncIterable<{ choices: { delta: { content?: string } }[] }>

        const chunks: string[] = []
        for await (const chunk of stream) {
          const delta = chunk.choices[0]?.delta?.content
          if (delta) chunks.push(delta)
        }

        const analysis = analyzeCitations(chunks, sources.length)

        if (!analysis.isValid || analysis.validCitations.length === 0) {
          return {
            passed: false,
            detail: `grounding failed on "${question}": ${JSON.stringify(analysis)}`,
          }
        }

        totalPrecision += analysis.precision
        totalCoverage += analysis.sourceCoverage
      }

      // Also verify the zero-source branch of the demo provider emits zero citations.
      const zeroSourceStream = (await demoAi.chat.completions.create({
        model: DEMO_MODEL_ID,
        stream: true,
        messages: [
          { role: 'system', content: '当前未接入搜索工具，不得编造来源、链接或引用。' },
          { role: 'user', content: questions[0] },
        ],
      })) as AsyncIterable<{ choices: { delta: { content?: string } }[] }>

      const zeroChunks: string[] = []
      for await (const chunk of zeroSourceStream) {
        const delta = chunk.choices[0]?.delta?.content
        if (delta) zeroChunks.push(delta)
      }

      const zeroAnalysis = analyzeCitations(zeroChunks, 0)
      if (!zeroAnalysis.isValid || zeroAnalysis.citations.length !== 0) {
        return {
          passed: false,
          detail: `zero-source run emitted citations: ${JSON.stringify(zeroAnalysis)}`,
        }
      }

      const avgPrecision = totalPrecision / questions.length
      const avgCoverage = totalCoverage / questions.length

      return {
        passed: approxEqual(avgPrecision, 1) && avgCoverage >= 0.85,
        detail: `4 cited runs + 1 zero-source run valid (precision=${(avgPrecision * 100).toFixed(0)}%, avg coverage=${(avgCoverage * 100).toFixed(0)}%)`,
        metrics: { precision: avgPrecision, coverage: avgCoverage },
      }
    },
  },
]
