import { provider } from '../agent/provider.js'
import { investigate, type Trace } from '../agent/research.js'
import { buildMessages } from '../lib/messages.js'
import { and, eq, inArray } from 'drizzle-orm'

import { ai, model } from '../lib/ai.js'
import { db } from '../db/index.js'
import { researchTasks } from '../db/schema.js'
import { abortExecution, registerExecution, unregisterExecution } from '../lib/lifecycle.js'
import { increment } from '../lib/metrics.js'
import {
  DEFAULT_MIN_SEARCH_SCORE,
  MAX_SOURCES,
  parsePlannedQueries,
  rankSearchResults,
} from '../lib/pipeline.js'
import { isSearchConfigured, searchWeb, type SearchResult } from '../lib/tavily.js'
import { finish, publish, type ResearchSource } from '../lib/taskEvents.js'

const flashOptions = { thinking: { type: 'disabled' } }
const ACTIVE_STATUSES = ['pending', 'running'] as const

/**
 * Tavily scores relevance in 0..1. Anything below this is noise: a mis-planned
 * query (an ambiguous acronym, say) can still return hits that outrank the good
 * results from a better query, so the tail is dropped rather than fed to the
 * model as if it were evidence.
 */
const MIN_SEARCH_SCORE = Number(process.env.SEARCH_MIN_SCORE ?? DEFAULT_MIN_SEARCH_SCORE)

/** Ownership is part of the lookup, so a foreign task is indistinguishable from a missing one. */
export async function findTaskForUser(taskId: string, userId: string) {
  const [task] = await db
    .select()
    .from(researchTasks)
    .where(and(eq(researchTasks.id, taskId), eq(researchTasks.userId, userId)))
    .limit(1)

  return task
}

export async function getResearchTask(taskId: string) {
  const [task] = await db.select().from(researchTasks).where(eq(researchTasks.id, taskId)).limit(1)

  return task
}

/** Asks the model for up to three concrete web queries; falls back to the question. */
async function planSearchQueries(question: string, signal: AbortSignal): Promise<string[]> {
  try {
    const completion = await ai.chat.completions.create(
      {
        model,
        ...flashOptions,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              '你是检索规划器。根据用户的研究问题，输出 1 到 3 条用于网络搜索的查询语句。要求：语言与问题一致；每条查询必须自洽可独立理解；把专业名词和缩写写全（例如写 "React Server Components" 而不是 "RSC"），避免缩写歧义；不要使用泛化词。只输出 JSON：{"queries": ["..."]}',
          },
          { role: 'user', content: question },
        ],
      },
      { signal },
    )

    const raw = completion.choices[0]?.message.content ?? ''

    return parsePlannedQueries(raw, question).queries
  } catch {
    // Planning is best-effort: a malformed plan must not fail the task.
    return [question]
  }
}

/**
 * Runs every query, then ranks the union by relevance.
 *
 * Ordering matters: collecting per query meant the first query's five results
 * always beat everything else, so one badly planned query could fill the whole
 * citation list. Sorting globally means the best sources win regardless of which
 * query produced them.
 */
async function gatherSources(queries: string[], signal: AbortSignal): Promise<ResearchSource[]> {
  const settled = await Promise.allSettled(
    queries.map((query) => searchWeb(query, { maxResults: 5, signal })),
  )

  const batches: SearchResult[][] = []

  for (const result of settled) {
    if (result.status === 'fulfilled') {
      batches.push(result.value)
    }
  }

  return rankSearchResults(batches, {
    minScore: MIN_SEARCH_SCORE,
    maxSources: MAX_SOURCES,
  }).map(({ title, url, snippet }) => ({ title, url, snippet }))
}

async function streamReport(options: {
  taskId: string
  question: string
  sources: ResearchSource[]
  searchAttempted: boolean
  signal: AbortSignal
}): Promise<string> {
  const { taskId, question, sources, searchAttempted, signal } = options

  const stream = await ai.chat.completions.create(
    {
      model,
      ...flashOptions,
      stream: true,
      messages: buildMessages(question, sources, searchAttempted),
    },
    { signal },
  )

  let report = ''

  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content

    if (!delta) continue

    report += delta
    publish(taskId, { type: 'token', delta })
  }

  return report
}

export async function executeResearch(taskId: string) {
  const task = await getResearchTask(taskId)

  if (!task) {
    throw new Error(`Research task not found: ${taskId}`)
  }

  // Only pending tasks are executed. A cancel that landed between INSERT and
  // this call must win, and re-running a finished task would clobber its report.
  if (task.status !== 'pending') {
    return task
  }

  const controller = new AbortController()
  // Registered in the lifecycle registry so both cancel and shutdown can abort it.
  registerExecution(taskId, controller)

  try {
    // Conditional update: if a cancel already moved the row out of `pending`,
    // no row is returned and the model call never starts.
    const [started] = await db
      .update(researchTasks)
      .set({
        status: 'running',
        updatedAt: new Date(),
        error: null,
      })
      .where(and(eq(researchTasks.id, taskId), eq(researchTasks.status, 'pending')))
      .returning()

    if (!started) {
      return await getResearchTask(taskId)
    }

    publish(taskId, { type: 'status', status: 'running' })

    let sources: ResearchSource[] = []
    let report: string
    let trace: Trace | null = null
    if (started.verified) {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(150000)])
      const result = await investigate(started.question, provider(signal), signal)
      sources = result.sources
      trace = result.trace
      report = result.report
      if (sources.length) publish(taskId, { type: 'sources', sources })
    } else {
      const searchAttempted = isSearchConfigured()

      if (searchAttempted) {
        const queries = await planSearchQueries(started.question, controller.signal)
        sources = await gatherSources(queries, controller.signal)

        if (sources.length > 0) {
          publish(taskId, { type: 'sources', sources })
        }
      }

      report = await streamReport({
        taskId,
        question: started.question,
        sources,
        searchAttempted,
        signal: controller.signal,
      })
    }
    if (!report.trim()) {
      throw new Error('Model returned an empty report')
    }

    const [updatedTask] = await db
      .update(researchTasks)
      .set({
        status: 'completed',
        trace,
        report,
        sources: sources.length > 0 ? sources : null,
        updatedAt: new Date(),
      })
      // Guard against overwriting a report that was cancelled mid-flight.
      .where(and(eq(researchTasks.id, taskId), eq(researchTasks.status, 'running')))
      .returning()

    const finalTask = updatedTask ?? (await getResearchTask(taskId))

    if (updatedTask) increment('tasksCompleted')

    if (finalTask) {
      finish(taskId, { type: 'done', task: finalTask })
    }

    return finalTask
  } catch (error) {
    // A user-initiated cancel aborts the request; that is not a failure. The
    // cancel endpoint already published the terminal event for that path.
    if (controller.signal.aborted) {
      return await getResearchTask(taskId)
    }

    const message = error instanceof Error ? error.message : 'Unknown research error'

    await db
      .update(researchTasks)
      .set({
        status: 'failed',
        error: message.slice(0, 2000),
        updatedAt: new Date(),
      })
      .where(and(eq(researchTasks.id, taskId), eq(researchTasks.status, 'running')))

    increment('tasksFailed')
    finish(taskId, { type: 'error', message })

    throw error
  } finally {
    unregisterExecution(taskId, controller)
  }
}

export type CancelOutcome =
  | { outcome: 'cancelled'; task: typeof researchTasks.$inferSelect }
  | { outcome: 'conflict'; task: typeof researchTasks.$inferSelect }
  | { outcome: 'not_found' }

export async function cancelResearch(taskId: string, userId: string): Promise<CancelOutcome> {
  const task = await findTaskForUser(taskId, userId)

  if (!task) {
    return { outcome: 'not_found' }
  }

  if (!ACTIVE_STATUSES.includes(task.status as (typeof ACTIVE_STATUSES)[number])) {
    return { outcome: 'conflict', task }
  }

  const [updated] = await db
    .update(researchTasks)
    .set({
      status: 'cancelled',
      updatedAt: new Date(),
      error: null,
    })
    .where(
      and(
        eq(researchTasks.id, taskId),
        eq(researchTasks.userId, userId),
        inArray(researchTasks.status, [...ACTIVE_STATUSES]),
      ),
    )
    .returning()

  if (!updated) {
    // Lost the race against task completion.
    return { outcome: 'conflict', task: (await findTaskForUser(taskId, userId)) ?? task }
  }

  increment('tasksCancelled')
  publish(taskId, { type: 'status', status: 'cancelled' })
  finish(taskId, { type: 'done', task: updated })
  abortExecution(taskId)

  return { outcome: 'cancelled', task: updated }
}

/**
 * `running` rows cannot survive a process restart, because execution lives in
 * this process. Marking them failed keeps the workbench honest instead of
 * showing a task that will never progress.
 */
export async function recoverInterruptedTasks(): Promise<number> {
  const interrupted = await db
    .update(researchTasks)
    .set({
      status: 'failed',
      error: '服务重启，任务被中断',
      updatedAt: new Date(),
    })
    .where(eq(researchTasks.status, 'running'))
    .returning({ id: researchTasks.id })

  return interrupted.length
}

export { ACTIVE_STATUSES }
