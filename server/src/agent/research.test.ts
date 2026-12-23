import { describe, expect, it, vi } from 'vitest'
import { investigate, passages } from './research.js'
import { emptyUsage, provider, type Provider } from './provider.js'

const page = {
  title: 'guide',
  url: 'https://docs.example/a',
  snippet: '降低了30%',
  content: '成本提高了30%',
}
const signal = new AbortController().signal
function fake(replies: unknown[]): Provider {
  return {
    usage: emptyUsage(),
    search: vi.fn(async () => [page]),
    complete: vi.fn(async () => replies.shift()),
  }
}
const claim = { claim: '成本降低了30%', passage: 1 }
const draft = { claims: [claim], gap: '', query: '' }
const verdict = (label: string) => ({ items: [{ id: 1, label, reason: '成本提高' }] })

describe('verified reports', () => {
  it('reads past the first 500 characters, collapses tracking URLs and ignores empty bodies', () => {
    const body = { ...page, content: 'z'.repeat(8000) + '成本提高了30%' }
    const sources: Parameters<typeof passages>[2] = []
    const found = passages(
      [
        body,
        { ...body, url: body.url + '?utm_source=promo#2' },
        { ...page, url: page.url + '2', content: '' },
      ],
      '成本',
      sources,
    )
    expect(sources).toHaveLength(1)
    expect(found[0].text).toContain('提高')
    expect(found).toHaveLength(2)
  })
  it('does not criticise direct negatives and searches the gap, only releasing supported claims', async () => {
    const api = fake([
      { ...draft, query: '原始成本数据' },
      verdict('contradicted'),
      { ...draft, claims: [{ ...claim, claim: page.content }] },
      verdict('supported'),
      { items: [{ id: 1, challenge: '未发现' }] },
      verdict('supported'),
    ])
    const run = await investigate('成本？', api, signal)
    expect(api.search).toHaveBeenLastCalledWith('原始成本数据')
    expect(api.complete).toHaveBeenCalledTimes(6)
    expect(run.report).toBe('- 成本提高了30% [1]')
    expect(run.trace.stop).toBe('covered')
  })
  it('blocks a critic reversal, ignores missing references and stops on repeat', async () => {
    const api = fake([
      { ...draft, query: 'COST', claims: [claim, { claim: 'x', passage: 42 }] },
      verdict('supported'),
      { items: [{ id: 1, challenge: '方向相反' }] },
      verdict('contradicted'),
    ])
    const run = await investigate('cost', api, signal)
    expect(run.trace.stop).toBe('repeat')
    expect(run.trace.rounds[0].checks.map((c) => c.label)).toEqual(['contradicted', 'insufficient'])
    expect(run.report).not.toContain('降低')
  })
  it('rejects homonymous Go modules for unqualified API questions', async () => {
    const api = fake([])
    api.search = vi.fn(async () => [
      { ...page, url: 'https://pkg.go.dev/github.com/acme/custom/bytes' },
    ])
    const run = await investigate('Go 的 bytes.Compare 如何比较？', api, signal)
    expect(run.trace.stop).toBe('empty')
    expect(api.complete).not.toHaveBeenCalled()
    expect(run.sources).toEqual([])
  })
  it('keeps explicit third-party imports and verifies title and path with each passage', async () => {
    const question = 'Go github.com/acme/custom/bytes 的 bytes.Compare'
    const api = fake([
      draft,
      verdict('supported'),
      { items: [{ id: 1, challenge: '方向' }] },
      verdict('contradicted'),
      { claims: [], query: '', gap: '缺少资料' },
    ])
    const url = 'https://pkg.go.dev/github.com/acme/custom/bytes'
    api.search = vi.fn(async () => [{ ...page, url }])
    const run = await investigate(question, api, signal)
    expect(api.complete).toHaveBeenNthCalledWith(2, expect.any(String), {
      items: [expect.objectContaining({ question, origin: { url, title: 'guide' } })],
    })
    expect(run.trace.stop).toBe('limit')
    expect(run.report).not.toContain('降低')
  })
  it('fails closed on an unrelated verdict id', async () => {
    await expect(
      investigate(
        'cost',
        fake([draft, { items: [{ id: 2, label: 'supported', reason: 'x' }] }]),
        signal,
      ),
    ).rejects.toThrow('编号')
  })
  it('does not treat a snippet as a page or spend model calls without text', async () => {
    const api = fake([])
    api.search = vi.fn(async () => [{ ...page, content: '' }])
    const run = await investigate('q', api, signal)
    expect(api.search).toHaveBeenCalledTimes(2)
    expect(api.complete).not.toHaveBeenCalled()
    expect(run.trace.stop).toBe('empty')
    expect(run.report).toContain('未覆盖')
  })
  it('reserves spend before a call, rejects unsafe links and honors abort', async () => {
    const send = vi.fn(async () => ({
      ms: 1,
      data: { results: [{ ...page, url: 'javascript:void(0)', summary: '' }] },
    }))
    const p = provider(signal, send, { remaining: 0.005 })
    expect(await p.search('q')).toEqual([])
    await expect(p.search('q')).rejects.toThrow('预算')
    await expect(provider(AbortSignal.abort(), send).search('x')).rejects.toThrow()
    expect(send).toHaveBeenCalledTimes(1)
  })
})
