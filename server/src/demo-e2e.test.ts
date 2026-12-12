import { eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// Activate DEMO_MODE before `ai.ts` and `tavily.ts` evaluate at import time.
const previousDemoMode = vi.hoisted(() => {
  const prev = process.env.DEMO_MODE
  process.env.DEMO_MODE = 'true'

  return prev
})

import { buildApp } from './app.js'
import { db } from './db/index.js'
import { researchTasks } from './db/schema.js'
import { resetLifecycleForTests } from './lib/lifecycle.js'
import { analyzeCitations } from './lib/pipeline.js'
import { closeDatabase, createUser, resetDatabase, waitFor } from '../test/helpers.js'

let app: FastifyInstance
let baseUrl: string
let owner: Awaited<ReturnType<typeof createUser>>
let auth: { authorization: string }

beforeAll(async () => {
  app = await buildApp({ logger: false })
  await app.listen({ port: 0, host: '127.0.0.1' })

  const address = app.server.address()
  if (typeof address === 'string' || address === null) throw new Error('no ephemeral port')

  baseUrl = `http://127.0.0.1:${address.port}`
})

afterAll(async () => {
  if (previousDemoMode === undefined) {
    delete process.env.DEMO_MODE
  } else {
    process.env.DEMO_MODE = previousDemoMode
  }

  await app.close()
  await closeDatabase()
})

beforeEach(async () => {
  await resetDatabase()
  resetLifecycleForTests()
  owner = await createUser()
  const token = app.jwt.sign({ sub: owner.id, email: owner.email })
  auth = { authorization: `Bearer ${token}` }
})

describe('DEMO_MODE=true end-to-end pipeline (unmocked providers + Postgres + SSE)', () => {
  it('reports demoMode on /api/health', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/health' })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      status: 'ok',
      service: 'research-agent-api',
      demoMode: true,
    })
  })

  it('streams sources and grounded cited tokens over SSE and persists to Postgres', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/research',
      headers: auth,
      payload: { question: '2026 年新能源汽车购置税减免政策有哪些调整？' },
    })

    expect(createRes.statusCode).toBe(202)
    const { task } = createRes.json() as { task: { id: string } }

    const sseController = new AbortController()
    const sseResponse = await fetch(`${baseUrl}/api/research/${task.id}/stream`, {
      headers: auth,
      signal: sseController.signal,
    })
    expect(sseResponse.status).toBe(200)

    let wireText = ''
    const decoder = new TextDecoder()
    const reader = sseResponse.body?.getReader()
    expect(reader).toBeDefined()

    try {
      while (reader) {
        const { value, done } = await reader.read()
        if (done) break

        wireText += decoder.decode(value, { stream: true })
        // Match browser stream client: close EventSource once terminal `done` arrives.
        if (wireText.includes('event: done\n')) {
          sseController.abort()
          break
        }
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) throw error
    }

    expect(wireText).toContain('event: sources')
    expect(wireText).toContain('event: token')
    expect(wireText).toContain('event: done')

    const completed = await waitFor(async () => {
      const [row] = await db
        .select()
        .from(researchTasks)
        .where(eq(researchTasks.id, task.id))
        .limit(1)

      return row?.status === 'completed' ? row : undefined
    })

    expect(completed.sources).toHaveLength(6)
    expect(completed.report).toContain('1.5 万元')

    const citations = analyzeCitations(completed.report ?? '', completed.sources?.length ?? 0)
    expect(citations.isValid).toBe(true)
    expect(citations.precision).toBe(1)
  })

  it('supports mid-stream race-safe cancellation while DEMO_MODE tokens are streaming', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/research',
      headers: auth,
      payload: { question: 'PostgreSQL MVCC 多版本并发控制为何会导致表膨胀，VACUUM 如何治理？' },
    })

    expect(createRes.statusCode).toBe(202)
    const { task } = createRes.json() as { task: { id: string } }

    await waitFor(async () => {
      const [row] = await db
        .select()
        .from(researchTasks)
        .where(eq(researchTasks.id, task.id))
        .limit(1)

      return row?.status === 'running' ? row : undefined
    })

    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/research/${task.id}/cancel`,
      headers: auth,
    })

    expect(cancelRes.statusCode).toBe(200)
    expect(cancelRes.json()).toMatchObject({ task: { status: 'cancelled' } })

    const [stored] = await db
      .select()
      .from(researchTasks)
      .where(eq(researchTasks.id, task.id))
      .limit(1)

    expect(stored.status).toBe('cancelled')
    expect(stored.report).toBeNull()
  })
})
