import { useState } from 'react'
import {
  Layers3,
  ArrowUpRight,
  ChevronRight,
  Check,
  Minus,
  TriangleAlert,
  FlaskConical,
  BookOpen,
  RotateCw,
  Search,
  ArrowRight,
} from 'lucide-react'
import { isAuthenticated } from '#/lib/auth'
import { ReportBody } from '../research/components/ReportBody'
import { hits, modes, samples, totals, type Sample } from './results'
import '../evaluation/evaluation.css'
import './field.css'

const summary = totals(samples)
const retried = samples.filter((r) => r.trace.rounds.length > 1)
const filters = ['全部', '有补搜', '未答全']
const labels: Record<string, string> = {
  supported: '支持',
  contradicted: '矛盾',
  insufficient: '证据不足',
}
const ratings: Record<string, string> = { '0': '未回答', '1': '有依据', x: '来源错配' }

function Overview({ select }: { select: (row: Sample) => void }) {
  return (
    <div className="fd-overview">
      <section className="fd-card fd-chart">
        <h2>
          有证据支持的要点 <small>共 {samples.length * 2} 项</small>
        </h2>
        <div className="fd-grid fd-caption">
          <span>研究方式</span>
          <span>覆盖情况</span>
          <span>完整回答</span>
          <span>平均耗时</span>
          <span>总费用</span>
        </div>
        {summary.map((m, i) => (
          <div key={m.name} className={'fd-grid fd-row fd-color' + i}>
            <b>{m.name}</b>
            <div className="fd-bar">
              <div aria-hidden>
                {Array.from({ length: samples.length * 2 }, (_, j) => (
                  <i key={j} className={j < m.covered ? 'lit' : ''} />
                ))}
              </div>
              <strong>{m.covered}</strong>
            </div>
            <span>
              <em>答全 </em>
              {m.complete}/{samples.length}
            </span>
            <span>
              <em>均耗时 </em>
              {m.seconds.toFixed(2)} s
            </span>
            <span>
              <em>总计 </em>¥{m.cost.toFixed(3)}
            </span>
          </div>
        ))}
      </section>
      <section className="fd-card fd-retry">
        <h2>
          <RotateCw size={17} /> 补搜收益
        </h2>
        <p>
          {samples.length} 题中有 {retried.length} 题触发补搜，找回{' '}
          <strong>{summary[2].covered - summary[1].covered} 个要点</strong>，额外花费 ¥
          {(summary[2].cost - summary[1].cost).toFixed(3)}。
        </p>
        {retried.toReversed().map((r) => (
          <button key={r.id} onClick={() => select(r)}>
            <b>{r.topic}</b>
            <span>
              {hits(r.scores[1])}/2 <ArrowRight size={13} /> {hits(r.scores[2])}/2
            </span>
            <ChevronRight size={15} />
          </button>
        ))}
      </section>
    </div>
  )
}

function Review({ row }: { row: Sample }) {
  const [mode, setMode] = useState(2)
  const score = row.scores[mode]
  const rounds = row.trace.rounds.slice(0, mode)
  const usage = rounds.at(-1)?.usage ?? row.direct.usage
  return (
    <article className="fd-card fd-detail" id="case" aria-live="polite">
      <header>
        <b>{row.topic}</b>
        <span>
          {samples.indexOf(row) + 1} / {samples.length}
        </span>
      </header>
      <h2>{row.question}</h2>
      <aside>
        <BookOpen size={16} />
        <p>{row.note}</p>
      </aside>
      {(row.id === 'go' || row.id === 'python') && (
        <p className="text-xs mt-3 text-slate-600">
          后续复测 ·{' '}
          {row.id === 'go'
            ? '加入包路径检查后，排除了同名第三方模块。两轮均未找到标准库证据，系统拒答。'
            : '结合页面标题后，首轮即找到 strict 的引入版本。'}{' '}
          复测不计入上表。
        </p>
      )}
      <div className="fd-modes">
        {modes.map((m, i) => (
          <button key={m} aria-pressed={mode === i} onClick={() => setMode(i)}>
            {m} <span>{hits(row.scores[i])}/2</span>
          </button>
        ))}
      </div>
      <div className="fd-targets">
        {row.targets.map((target, i) => (
          <span key={target} data-grade={score[i]}>
            {score[i] === '1' ? (
              <Check size={14} />
            ) : score[i] === '0' ? (
              <Minus size={14} />
            ) : (
              <TriangleAlert size={14} />
            )}
            {target} · {ratings[score[i]]}
          </span>
        ))}
      </div>
      {!mode && (
        <>
          <ReportBody text={row.direct.report} sources={row.direct.sources} />
          <ol>
            {row.direct.sources.map((source, i) => (
              <li key={i} id={'source-' + (i + 1)}>
                <a href={source.url} target="_blank" rel="noreferrer">
                  [{i + 1}] {source.title || source.url} ↗
                </a>
              </li>
            ))}
          </ol>
        </>
      )}
      {rounds.map((r, i) => (
        <section key={i} className="fd-round">
          <h3>
            <Search size={15} />
            {i ? '补充搜索' : '首轮检索'}
            <small>
              {r.pages} 页正文 · {r.characters.toLocaleString()} 字符
            </small>
          </h3>
          {i > 0 && <p>{r.query}</p>}
          {r.checks.map((c, j) => {
            const url = row.sources[c.source - 1].url
            return (
              <details key={j}>
                <summary>
                  <ChevronRight size={15} />
                  <span>{c.claim}</span>
                  <small data-grade={c.label === 'supported' ? '1' : '0'}>{labels[c.label]}</small>
                </summary>
                <blockquote>…{c.text}…</blockquote>
                <a href={url} target="_blank" rel="noreferrer">
                  {new URL(url).hostname} <ArrowUpRight size={13} />
                </a>
                <p>
                  初判{labels[c.initial]}
                  {c.challenge && ' · 质疑「' + c.challenge + '」'}
                </p>
                <p>{c.reason}</p>
              </details>
            )
          })}
          {r.gap && <p className="fd-gap">证据缺口 · {r.gap}</p>}
        </section>
      ))}
      <footer>
        {usage.searches} 次检索 · {usage.calls} 次 Flash 调用 · {(usage.ms / 1000).toFixed(2)} s · ¥
        {usage.peakCny.toFixed(4)}
      </footer>
    </article>
  )
}

export function FieldPage() {
  const [current, setCurrent] = useState<Sample>(retried.at(-1) ?? samples[0])
  const [filter, setFilter] = useState(0)
  const records =
    filter === 0 ? samples : filter === 1 ? retried : samples.filter((r) => r.scores[2] !== '11')
  function select(row: Sample) {
    if (!records.includes(row)) setFilter(0)
    setCurrent(row)
    document.getElementById('case')?.scrollIntoView({ block: 'nearest' })
  }
  return (
    <div className="ev fd">
      <title>研究质量对比 · Research Agent</title>
      <header className="ev-header">
        <div className="ev-wrap">
          <a className="ev-brand" href="/">
            <span>
              <Layers3 size={21} />
            </span>
            Research Agent
          </a>
          <nav>
            <a href="/evaluation">
              <FlaskConical size={16} />
              证据评测
            </a>
            <a href="/field" aria-current="page">
              研究质量
            </a>
          </nav>
          <a className="ev-help" href={isAuthenticated() ? '/research' : '/demo'}>
            工作台 <ArrowUpRight size={16} />
          </a>
        </div>
      </header>
      <main className="ev-wrap">
        <div className="ev-intro">
          <div>
            <h1>研究质量对比</h1>
            <p className="ev-meta">实验 04–06　/　12 道技术问题　/　DeepSeek Flash</p>
          </div>
          <details className="fd-method">
            <summary>评分说明</summary>
            <p>
              2026-12-23
              的离线快照。三组共用首轮搜索。每题两项，复查要求回答明确、引用对象匹配且材料支持，允许直接推断。未回答与来源错配均计零。模型判定独立展示。耗时为每题上游请求累计时间的均值，费用含检索，按高峰价估算。每组按独立运行计算，实际共用请求。样本小，未做盲评。
            </p>
          </details>
        </div>
        <Overview select={select} />
        <div className="fd-layout">
          <section className="fd-card fd-list">
            <h2>
              逐题复查 <small>{records.length} 题</small>
            </h2>
            <div className="fd-filters">
              {filters.map((f, i) => (
                <button
                  key={f}
                  aria-pressed={filter === i}
                  onClick={() => {
                    setFilter(i)
                    if (i === 1 && !retried.includes(current)) setCurrent(retried[0])
                    if (i === 2 && current.scores[2] === '11')
                      setCurrent(samples.find((r) => r.scores[2] !== '11')!)
                  }}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="fd-keys">
              <span>主题</span>
              <span>摘要</span>
              <span>单轮</span>
              <span>补搜</span>
            </div>
            <div className="fd-options">
              {records.map((r) => (
                <button
                  className="fd-keys"
                  key={r.id}
                  aria-pressed={r === current}
                  onClick={() => setCurrent(r)}
                >
                  <b>
                    {r.topic}
                    {r.trace.rounds.length > 1 && <RotateCw size={12} />}
                  </b>
                  {r.scores.map((v, i) => (
                    <span key={i} data-score={hits(v)} aria-label={modes[i] + hits(v) + '项'}>
                      {hits(v)}
                    </span>
                  ))}
                </button>
              ))}
            </div>
          </section>
          <Review key={current.id} row={current} />
        </div>
      </main>
    </div>
  )
}
