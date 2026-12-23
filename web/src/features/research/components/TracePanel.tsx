import type { ResearchTrace } from '../types'

const verdict = { supported: '支持', contradicted: '矛盾', insufficient: '证据不足' }
const stop = {
  covered: '核验结束',
  limit: '达到轮次上限',
  repeat: '查询重复，停止补搜',
  empty: '缺少可用正文',
}

export function TracePanel({ trace }: { trace: ResearchTrace }) {
  const { rounds } = trace
  const usage = rounds.at(-1)?.usage
  return (
    <div className="mt-5 rounded-xl border border-border p-4 text-xs leading-relaxed [overflow-wrap:anywhere]">
      <h2 className="font-semibold text-sm">
        {stop[trace.stop]} · {rounds.length} 轮检索
      </h2>
      {usage && (
        <p className="text-muted-foreground my-2">
          {usage.calls} 次 Flash 调用 · {(usage.ms / 1000).toFixed(1)} 秒 · 预估 ¥
          {usage.peakCny.toFixed(4)}
        </p>
      )}
      <p className="mb-3 text-muted-foreground">模型仅核对片段内容，请打开来源确认项目和版本。</p>
      {rounds.map((r, i) => (
        <div key={i} className="mt-3">
          <p className="font-medium">
            {i ? '补搜' : '首轮'} · {r.pages} 页正文
          </p>
          {i > 0 && <p className="text-muted-foreground">{r.query}</p>}
          {r.checks.map((c, j) => (
            <details key={j} className="border-b border-border/60 py-2">
              <summary className="cursor-pointer list-disclosure-closed">
                <span aria-hidden="true" className="mr-2 text-muted-foreground">
                  ›
                </span>
                <span
                  className={
                    c.label === 'supported'
                      ? 'text-teal-700 dark:text-teal-300'
                      : 'text-amber-700 dark:text-amber-300'
                  }
                >
                  {verdict[c.label]}
                </span>
                　{c.claim}
              </summary>
              <blockquote className="bg-muted/50 p-3 my-2 rounded-lg">{c.text}</blockquote>
              {c.source > 0 && (
                <a className="underline" href={'#source-' + c.source}>
                  查看来源 [{c.source}]
                </a>
              )}
              {c.challenge && <p>复核质疑 · {c.challenge}</p>}
              <p>判定理由 · {c.reason}</p>
            </details>
          ))}
          {r.gap && <p className="mt-2 text-muted-foreground">未覆盖 · {r.gap}</p>}
        </div>
      ))}
    </div>
  )
}
