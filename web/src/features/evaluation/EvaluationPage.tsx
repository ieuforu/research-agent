import { useRef, useState } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Coins,
  Cpu,
  Database,
  Download,
  FlaskConical,
  Layers3,
  ListFilter,
  Minus,
  PanelLeft,
  Search,
  Upload,
  X,
  CalendarDays,
} from 'lucide-react'
import { Dialog, DialogContent, DialogTitle, DialogClose } from '#/components/ui/dialog'
import {
  labels,
  metrics,
  compareRows,
  holdout,
  strategies,
  original,
  readReport,
  statuses,
  type Report,
  type Row,
  type Status,
  type Verdict,
} from './report'
import './evaluation.css'

const colors = { fixed: '#0caa85', regressed: '#f47764', miss: '#aeb9cb', same: '#aeb9cb' }
const icons = { fixed: ArrowUpRight, regressed: ArrowDownRight, miss: ArrowRight, same: Minus }
const changes = ['fixed', 'regressed', 'miss'] as const
const filters = {
  all: '全部样本',
  changed: '判定变化',
  wrong: '复核误判',
  routed: '进入复核',
  fixed: '纠正错误',
  regressed: '新增错误',
  miss: '改判后仍错',
}
type Filter = keyof typeof filters
function matches(row: Row, filter: Filter) {
  if (filter === 'all') return true
  if (filter === 'changed') return row.changed
  if (filter === 'routed') return row.routed
  if (filter === 'wrong') return row.expected !== row.predictions[row.target]
  return row.changed && row.status === filter
}
const percent = (fraction: number) => (100 * fraction).toFixed(1) + '%'

function StrategyChart({ report }: { report: Report }) {
  const [metric, setMetric] = useState(0)
  return (
    <section className="ev-panel ev-strategies">
      <div className="ev-heading">
        <h2>策略对比</h2>
        <label className="ev-pick">
          <select
            aria-label="选择对比指标"
            value={metric}
            onChange={(e) => setMetric(Number(e.target.value))}
          >
            {metrics.map((m, i) => (
              <option key={m} value={i}>
                {m}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      <div className="ev-plot">
        {report.scores.map(({ title, values }, index) => (
          <div className={'ev-bar ev-v' + index} key={title}>
            <span>
              <small>V{index}</small>
              {title}
            </span>
            <div className="ev-track">
              <div style={{ width: percent(values[metric]) }} />
            </div>
            <strong>{percent(values[metric])}</strong>
          </div>
        ))}
      </div>
      <div className="ev-axis" aria-hidden>
        {[0, 25, 50, 75, 100].map((n) => (
          <span key={n}>{n}%</span>
        ))}
      </div>
    </section>
  )
}

function Changes({
  target,
  onTarget,
  rows,
  select,
  filter,
}: {
  target: 3 | 4
  onTarget: (value: 3 | 4) => void
  rows: Row[]
  select: (filter: Filter) => void
  filter: Filter
}) {
  const changed = rows.filter((r) => r.changed)
  const counts = changes.map((k) => changed.filter((r) => r.status === k).length)
  const [active, setActive] = useState<number | null>(null)
  return (
    <section className="ev-panel ev-changes">
      <div className="ev-heading">
        <h2>复核影响</h2>
        <label className="ev-pick">
          <select
            value={target}
            aria-label="对比复核策略"
            onChange={(e) => onTarget(e.target.value === '4' ? 4 : 3)}
          >
            <option value="4">V2 → V4</option>
            <option value="3">V2 → V3</option>
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      <div className="ev-changebody">
        <button
          className="ev-ring"
          onClick={() => select('changed')}
          aria-label={`查看 ${changed.length} 条判定变化`}
        >
          <svg viewBox="0 0 120 120" aria-hidden="true">
            {!changed.length && (
              <circle cx="60" cy="60" r="51" fill="none" stroke="#e6ebf1" strokeWidth="14" />
            )}
            {changes.map((key, i) => {
              if (!counts[i]) return null
              const length = (counts[i] / changed.length) * 100
              const gap = length === 100 ? 0 : 0.95
              return (
                <circle
                  key={key}
                  cx="60"
                  cy="60"
                  r="51"
                  pathLength="100"
                  fill="none"
                  stroke={colors[key]}
                  strokeWidth="15"
                  opacity={active === null || active === i ? 1 : 0.28}
                  strokeDasharray={`${length - gap} ${100 - length + gap}`}
                  strokeDashoffset={
                    -(
                      (counts.slice(0, i).reduce((sum, n) => sum + n, 0) * 100) / changed.length +
                      gap / 2
                    )
                  }
                />
              )
            })}
          </svg>
          <strong>{active === null ? changed.length : counts[active]}</strong>
          <span>{active === null ? '判定变化' : statuses[changes[active]]}</span>
        </button>
        <div className="ev-legend">
          {changes.map((key, i) => (
            <button
              key={key}
              aria-pressed={filter === key}
              aria-label={`${statuses[key]} ${counts[i]} 条`}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onClick={() => select(filter === key ? 'changed' : key)}
            >
              <i style={{ background: colors[key] }} />
              {key === 'miss' ? '改后仍错' : statuses[key]}
              <strong>{counts[i]}</strong>
              <ChevronRight size={14} />
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

function VerdictTag({ value }: { value: Verdict }) {
  return <span className={'ev-tag ev-' + value}>{labels[value]}</span>
}
function Result({ value }: { value: Status }) {
  const Icon = icons[value]
  return (
    <span className={'ev-result ev-' + value}>
      <Icon size={15} />
      {statuses[value]}
    </span>
  )
}

function Sample({ row }: { row: Row }) {
  return (
    <div className="ev-sample" aria-live="polite">
      <div className="ev-overline">
        {row.id}
        <Result value={row.status} />
      </div>
      <DialogTitle className="text-xl leading-snug">{row.claim}</DialogTitle>
      <h3>引用证据</h3>
      {row.citations.map((n) => (
        <blockquote key={n}>
          <b>[{n}]</b>
          <span>{row.sources[n - 1]}</span>
        </blockquote>
      ))}
      <p className="ev-gold">
        <strong>标准判定</strong>
        <VerdictTag value={row.expected} />
        <span>{row.reason}</span>
      </p>
      <div className="ev-explanations">
        {row.usage.slice(0, 2).map((u, i) => (
          <section key={i}>
            <h3>
              V{i + 2} {i ? '全量复核' : '直接验证'}
              <VerdictTag value={row.predictions[2 + i]} />
            </h3>
            {i === 1 && (
              <p className="ev-critique">
                <b>反驳意见</b>
                {row.challenge}
              </p>
            )}
            <p>{i ? row.final : row.direct}</p>
            <small>
              {u.tokens} tokens · {u.ms} ms
            </small>
          </section>
        ))}
      </div>
      <div className="ev-route-info">
        <strong>V4 选择复核</strong>
        <VerdictTag value={row.predictions[4]} />
        <span>{row.routed ? '初判支持，采用复核结果' : '初判未给出支持，沿用原判'}</span>
        <small>
          {row.usage[2].tokens} tokens · {row.usage[2].ms} ms
        </small>
      </div>
      <details>
        <summary>查看离线基线与来源</summary>
        <p>
          V0 编号检查　{labels[row.predictions[0]]}　 ·　V1 原文匹配　{labels[row.predictions[1]]}
        </p>
        <p>来源　{row.origin === 'synthetic' ? '构造材料' : row.origin}</p>
      </details>
    </div>
  )
}

function Method({ report }: { report: Report }) {
  return (
    <div className="ev-method">
      <DialogTitle className="text-xl">评测说明与用量</DialogTitle>
      <p>
        {report.runId} · {report.dataset} ·{' '}
        {report.dataset === 'evidence-v2'
          ? '45 个独立构造场景。'
          : '36 条构造样本和 9 条仓库代码样本。'}
        每题仅根据指定引用判断，三种标准判定各有 15 条。
      </p>
      <h3>如何判定</h3>
      <p>
        证据能推出所有要点时判为支持，有一项与证据冲突就判为矛盾，其余判为证据不足。评分采用模型返回的标签。
      </p>
      <p>
        准确率统计全部 45 题。矛盾检出率看 15 条矛盾中识别了多少，错误支持率看 30
        条没有充分依据的结论中，有多少被误判为支持，越低越好。
      </p>
      <h3>策略和成本</h3>
      <p>
        V0 只检查编号，V1 要求原文逐句匹配。V2 由 Flash 直接判断。V3 先独立提出质疑，再由新的 Flash
        请求裁决，两步均看不到 V2 的答案。V4 仅在 V2
        判为支持时执行这两步。各策略共享响应，用量不能直接相加。
      </p>
      {report.usage.map((u, i) => (
        <div className="ev-cost" key={i}>
          <b>V{i + 2}</b>
          <span>{u.tokens.toLocaleString('en-US')} tokens</span>
          <span>{u.median} ms</span>
          <b>¥{u.cost.toFixed(4)}</b>
        </div>
      ))}
      <p>
        以上为总用量、单题中位耗时和高峰价估算。页面仅在浏览器内读取结果，无需密钥。导入文件需由同版题集的
        Flash 评测命令生成。
      </p>
      <h3>只复核“支持”的结论会怎样？</h3>
      <p>
        {report.dataset === 'evidence-v1'
          ? '本组为事后模拟。'
          : '新题在调用前固定分流规则，先跑 V4，再补齐 V3 对照。'}
        V4 复核了 {report.routed.count} 条，答对 {report.routed.correct}/45 条，按高峰价估算约 ¥
        {report.routed.cost.toFixed(4)}。
      </p>
      <h3>离线回放命令</h3>
      <code>
        pnpm eval:evidence --dataset {report.dataset} --replay {report.runId} --json
      </code>
    </div>
  )
}

function download(report: Report, rows: Row[]) {
  const lines = [
    [
      '样本',
      '待验证结论',
      '引用证据',
      '标准判定',
      '标注依据',
      'V0',
      'V1',
      'V2',
      'V3',
      'V4',
      'V4 路径',
      'V2 到 V3',
      'V2 到 V4',
      'V2 理由',
      '反驳意见',
      'V3 理由',
    ],
    ...rows.map((r) => [
      r.id,
      r.claim,
      r.citations.map((n) => r.sources[n - 1]).join('\n'),
      labels[r.expected],
      r.reason,
      ...r.predictions.map((p) => labels[p]),
      r.routed ? '复核' : '沿用初判',
      ...[3, 4].map((j) =>
        r.predictions[j] === r.predictions[2]
          ? '不变'
          : r.predictions[j] === r.expected
            ? '纠正错误'
            : r.predictions[2] === r.expected
              ? '新增错误'
              : '仍然错误',
      ),
      r.direct,
      r.challenge,
      r.final,
    ]),
  ]
  const csv = lines
    .map((line) =>
      line.map((s) => '"' + s.replace(/^(?=\s*[=+@-])/, "'").replaceAll('"', '""') + '"').join(','),
    )
    .join('\r\n')
  const href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = href
  link.download = report.runId + '-samples.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export function EvaluationPage({ home }: { home?: string }) {
  const [report, setReport] = useState(holdout)
  const [target, setTarget] = useState<3 | 4>(4)
  const [filter, setFilter] = useState<Filter>('changed')
  const [query, setQuery] = useState('')
  const [gold, setGold] = useState('')
  const [dialog, setDialog] = useState<number | 'method' | null>(null)
  const [error, setError] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  function showSample(index: number) {
    if (popup.current) popup.current.scrollTop = 0
    setDialog(index)
  }
  const { usage } = report
  const rows = compareRows(report, target)
  const visible = rows.filter(
    (row) =>
      matches(row, filter) &&
      (!gold || gold === row.expected) &&
      (row.id + ' ' + row.claim).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const cost = usage[0].cost + usage[1].cost
  function reset(next: Filter) {
    setFilter(next)
    setQuery('')
    setGold('')
  }
  function apply(data: Report) {
    setReport(data)
    const next = data.dataset === 'evidence-v1' ? 3 : 4
    setTarget(next)
    reset(compareRows(data, next).some((r) => r.changed) ? 'changed' : 'all')
    setError('')
  }
  async function loadFile(f: File) {
    try {
      if (f.size > 2_000_000) throw Error()
      apply(readReport(JSON.parse(await f.text())))
    } catch {
      setError(
        '无法读取此文件。请选择包含直接验证和全量复核的完整 Flash 评测 JSON（不超过 2 MB）。',
      )
    }
  }
  return (
    <div className="ev" id="overview">
      <title>证据验证评测 · Research Agent</title>
      <header className="ev-header">
        <div className="ev-wrap">
          <a href={home ? '/' : '#overview'} className="ev-brand">
            <span>
              <Layers3 size={21} strokeWidth={2.25} />
            </span>
            Research Agent
          </a>
          <nav>
            <a href={home ?? '#samples'}>
              <PanelLeft size={16} />
              {home ? '研究工作台' : '样本明细'}
            </a>
            <a href="#overview" aria-current="page">
              <FlaskConical size={16} />
              评测实验室
            </a>
            {home && <a href="/field">研究质量</a>}
          </nav>
          <button className="ev-help" onClick={() => setDialog('method')} aria-label="评测说明">
            <CircleHelp size={17} />
            <span>评测说明</span>
          </button>
        </div>
      </header>
      <main className="ev-wrap">
        <div className="ev-intro">
          <div>
            <div className="ev-title">
              <h1>证据验证评测</h1>
              <label className="ev-pick">
                <select
                  aria-label="切换题集"
                  value={report !== original && report !== holdout ? 'import' : report.dataset}
                  onChange={(e) => apply(e.target.value === 'evidence-v1' ? original : holdout)}
                >
                  <option value="evidence-v2">新题集 02</option>
                  <option value="evidence-v1">原题集 01</option>
                  {report !== original && report !== holdout && (
                    <option value="import">本地导入</option>
                  )}
                </select>
                <ChevronDown size={14} />
              </label>
            </div>
            <div className="ev-meta">
              <span>
                <Cpu /> DeepSeek Flash
              </span>
              <span>
                <Database />
                {rows.length} 条样本
              </span>
              <button onClick={() => setDialog('method')} title="查看用量与耗时">
                <Coins />约 ¥{cost.toFixed(4)}
              </button>
              <span>
                <CalendarDays />
                {report.date}
              </span>
            </div>
          </div>
          <div className="ev-actions">
            <input
              hidden
              type="file"
              accept=".json,application/json"
              ref={file}
              aria-label="评测 JSON"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void loadFile(f)
                e.target.value = ''
              }}
            />
            <button
              className="ev-btn"
              aria-label="导入结果"
              title="导入结果"
              onClick={() => file.current?.click()}
            >
              <Upload />
              导入结果
            </button>
            <button
              aria-label="导出 CSV"
              title="导出 CSV"
              className="ev-btn ev-primary"
              onClick={() => download(report, rows)}
            >
              <Download />
              导出 CSV
            </button>
          </div>
        </div>
        {report !== original && report !== holdout && (
          <div className="ev-notice" role="status">
            本地导入 · {report.runId}
            <button onClick={() => apply(holdout)}>恢复默认结果</button>
          </div>
        )}
        {error && (
          <div className="ev-notice" role="alert">
            {error}
            <button onClick={() => setError('')}>关闭</button>
          </div>
        )}
        <div className="ev-charts">
          <StrategyChart report={report} />
          <Changes
            target={target}
            onTarget={(v) => {
              setTarget(v)
              reset(compareRows(report, v).some((r) => r.changed) ? 'changed' : 'all')
            }}
            rows={rows}
            filter={filter}
            select={reset}
          />
        </div>
        <div className="ev-routing">
          <strong>V4 选择复核</strong>
          <span>
            {report.dataset === 'evidence-v1' ? '事后模拟 · ' : ''}仅复核初判支持的{' '}
            {report.routed.count} 条，沿用其余 {rows.length - report.routed.count} 条初判
          </span>
          <button
            aria-pressed={filter === 'routed'}
            onClick={() => {
              setTarget(4)
              reset(filter === 'routed' ? 'all' : 'routed')
            }}
          >
            {filter === 'routed' ? '显示全部' : '查看复核样本'} <ArrowRight size={14} />
          </button>
        </div>
        <section className="ev-panel ev-cases" id="samples">
          <div className="ev-toolbar">
            <div className="ev-tabs" aria-label="样本范围">
              {(['all', 'changed', 'wrong'] as const).map((k) => (
                <button
                  key={k}
                  aria-pressed={
                    filter === k || (k === 'changed' && changes.some((c) => c === filter))
                  }
                  onClick={() => reset(k)}
                >
                  {filters[k]}
                  <span>{rows.filter((row) => matches(row, k)).length}</span>
                </button>
              ))}
            </div>
            <div className="ev-tools">
              <label>
                <Search size={15} />
                <input
                  type="search"
                  aria-label="搜索样本"
                  placeholder="搜索结论或编号"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <label className="ev-pick">
                <ListFilter size={15} />
                <select
                  aria-label="筛选标准判定"
                  value={gold}
                  onChange={(e) => setGold(e.target.value)}
                >
                  <option value="">全部判定</option>
                  {Object.entries(labels).map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} />
              </label>
            </div>
          </div>
          {changes.some((key) => filter === key) && (
            <button className="ev-chip" onClick={() => reset('changed')}>
              {filters[filter]}
              <X size={13} />
            </button>
          )}
          {filter === 'routed' && (
            <button className="ev-chip" onClick={() => reset('all')}>
              进入复核
              <X size={13} />
            </button>
          )}
          <div className="ev-columns" aria-hidden="true">
            <span>待验证结论</span>
            <span>标准判定</span>
            <span>V2 直接验证</span>
            <span>
              V{target} {strategies[target]}
            </span>
            <span>复核结果</span>
            <span />
          </div>
          {visible.map((row, i) => (
            <button
              className="ev-row"
              key={row.id}
              aria-label={`${row.claim} · ${row.id}，标准判定 ${labels[row.expected]}，直接验证 ${labels[row.predictions[2]]}，${strategies[target]} ${labels[row.predictions[target]]}，${statuses[row.status]}`}
              onClick={() => showSample(i)}
            >
              <span className="ev-claim">
                {row.claim}
                <small>{row.id}</small>
              </span>
              <span>
                <small>标准</small>
                <VerdictTag value={row.expected} />
              </span>
              {[2, target].map((j) => (
                <span key={j}>
                  <small>V{j}</small>
                  <VerdictTag value={row.predictions[j]} />
                </span>
              ))}
              <Result value={row.status} />
              <ChevronRight size={16} />
            </button>
          ))}
          {!visible.length && (
            <div className="ev-empty">
              没有匹配的样本<button onClick={() => reset('all')}>清除筛选</button>
            </div>
          )}
          <footer>
            显示 {visible.length} / {rows.length} 条样本
            <button onClick={() => download(report, visible)} disabled={!visible.length}>
              <Download size={14} />
              导出当前筛选
            </button>
          </footer>
        </section>
      </main>
      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) setDialog(null)
        }}
      >
        <DialogContent ref={popup} className="ev-dialog">
          <DialogClose aria-label="关闭详情" className="ev-close">
            <X size={19} />
          </DialogClose>
          {dialog === 'method' ? (
            <Method report={report} />
          ) : (
            typeof dialog === 'number' &&
            visible[dialog] && (
              <>
                <Sample key={visible[dialog].id} row={visible[dialog]} />
                <footer>
                  <span>
                    第 {dialog + 1} / {visible.length} 条
                  </span>
                  <button
                    className="ev-btn"
                    disabled={dialog === 0}
                    onClick={() => showSample(dialog - 1)}
                  >
                    <ChevronLeft />
                    上一条
                  </button>
                  <button
                    className="ev-btn"
                    disabled={dialog === visible.length - 1}
                    onClick={() => showSample(dialog + 1)}
                  >
                    下一条
                    <ChevronRight />
                  </button>
                </footer>
              </>
            )
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
