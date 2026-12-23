import { z } from 'zod'
import { isPlaceholderApiKey } from '../lib/demo.js'

export interface Usage {
  searches: number
  calls: number
  input: number
  output: number
  cached: number
  ms: number
  peakCny: number
}

export function emptyUsage(): Usage {
  return { searches: 0, calls: 0, input: 0, output: 0, cached: 0, ms: 0, peakCny: 0 }
}

export interface Page {
  url: string
  title: string
  snippet: string
  content: string
}

export interface Provider {
  search(query: string): Promise<Page[]>
  complete(system: string, data: unknown): Promise<unknown>
  usage: Usage
}

const tokens = z.number().int().nonnegative()
const responseSchema = z.object({
  model: z.literal('deepseek-flash'),
  usage: z.object({
    prompt_tokens: tokens,
    completion_tokens: tokens,
    prompt_cache_hit_tokens: tokens.optional(),
  }),
  choices: z
    .array(
      z.object({ finish_reason: z.literal('stop'), message: z.object({ content: z.string() }) }),
    )
    .length(1),
})
const searchSchema = z.object({
  results: z.array(
    z.object({
      url: z.string(),
      title: z.string(),
      summary: z.string(),
      snippet: z.string(),
      content: z.string(),
    }),
  ),
})

export type Transport = (
  path: string,
  body: string,
  signal: AbortSignal,
) => Promise<{ data: unknown; ms: number }>
export const send: Transport = async (path, body, signal) => {
  const key = process.env.DEEPSEEK_API_KEY?.trim()
  if (isPlaceholderApiKey(key)) throw new Error('请配置 DeepSeek 密钥后使用证据核验')
  const start = performance.now()
  const response = await fetch('https://api.deepseek.com/' + path, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]),
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body,
  })
  if (!response.ok) throw new Error('DeepSeek HTTP ' + response.status)
  return { data: await response.json(), ms: Math.round(performance.now() - start) }
}

const MAX_OUTPUT = 700

export function provider(signal: AbortSignal, transport = send, batch = { remaining: 0.08 }) {
  const usage = emptyUsage()
  async function request(payload: object, search = false) {
    signal.throwIfAborted()
    const body = JSON.stringify(payload)
    // Sequential calls only. Reserve before dispatch, refund after decoding measured usage.
    const reserved = search ? 0.005 : ((Buffer.byteLength(body) + 256) * 2 + MAX_OUTPUT * 8) / 1e6
    if (
      reserved > batch.remaining ||
      reserved + usage.peakCny > 0.08 ||
      (search ? usage.searches >= 2 : usage.calls >= 8)
    )
      throw new Error('已达到研究预算上限')
    batch.remaining -= reserved
    const { data, ms } = await transport(
      search ? 'v1/tools/search' : 'chat/completions',
      body,
      signal,
    )
    signal.throwIfAborted()
    usage.ms += ms
    if (search) {
      usage.searches++
      usage.peakCny += reserved
      return data
    }
    const result = responseSchema.safeParse(data)
    if (!result.success) throw new Error('Flash 响应不完整')
    const {
      prompt_tokens: input,
      completion_tokens: output,
      prompt_cache_hit_tokens: cached = 0,
    } = result.data.usage
    if (cached > input) throw new Error('Invalid cache accounting')
    const cost = ((input - cached) * 2 + cached * 0.04 + output * 8) / 1e6
    batch.remaining += reserved - cost
    usage.calls++
    usage.peakCny += cost
    usage.input += input
    usage.output += output
    usage.cached += cached
    return result.data.choices[0].message.content
  }
  return {
    usage,
    async search(query: string) {
      const data = searchSchema.safeParse(
        await request({ query, count: 4, need_content: true }, true),
      )
      if (!data.success) throw new Error('检索响应格式异常')
      return data.data.results
        .filter(({ url }) => {
          if (!URL.canParse(url)) return false
          const u = new URL(url)
          return (
            ['http:', 'https:'].includes(u.protocol) &&
            !u.username &&
            !u.password &&
            url.length <= 2048
          )
        })
        .slice(0, 4)
        .map(({ title, url, content, summary, snippet }) => ({
          title: title.slice(0, 160),
          url,
          content,
          snippet: (summary || snippet).slice(0, 500),
        }))
    },
    async generate(messages: { role: string; content: string }[], json = false) {
      return String(
        await request({
          model: 'deepseek-flash',
          thinking: { type: 'disabled' },
          temperature: 0,
          max_tokens: MAX_OUTPUT,
          ...(json ? { response_format: { type: 'json_object' } } : {}),
          messages,
        }),
      )
    },
    async complete(system: string, data: unknown): Promise<unknown> {
      const raw = await this.generate(
        [
          { role: 'system', content: system },
          { role: 'user', content: JSON.stringify(data) },
        ],
        true,
      )
      try {
        return JSON.parse(raw)
      } catch {
        throw new Error('Flash 未返回有效 JSON')
      }
    },
  }
}
