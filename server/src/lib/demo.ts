import type { SearchResult } from './tavily.js'

export const DEMO_MODEL_ID = 'demo-research-v1'

const PLACEHOLDER_KEY_PATTERN =
  /^(demo|placeholder|ci-placeholder|sk-placeholder|changeme|none|null|undefined|<.*>|your[-_].*|test[-_].*)$/i

export function isDemoMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.DEMO_MODE?.trim().toLowerCase() === 'true'
}

export function isPlaceholderApiKey(value: string | undefined): boolean {
  const trimmed = value?.trim()

  if (!trimmed) return true

  return PLACEHOLDER_KEY_PATTERN.test(trimmed)
}

export function shouldUseDemoAi(env: NodeJS.ProcessEnv = process.env): boolean {
  return isDemoMode(env) && isPlaceholderApiKey(env.DEEPSEEK_API_KEY)
}

export function shouldUseDemoSearch(env: NodeJS.ProcessEnv = process.env): boolean {
  return isDemoMode(env) && isPlaceholderApiKey(env.TAVILY_API_KEY)
}

interface DemoScenario {
  id: 'ev-tax-2026' | 'rsc-streaming' | 'postgres-mvcc'
  match: RegExp
  queries: readonly [string, string, string]
  sources: readonly SearchResult[]
  buildCitedReport: (cite: (index: number) => string) => string
  uncitedReport: string
}

const DEMO_SCENARIOS: readonly DemoScenario[] = [
  {
    id: 'ev-tax-2026',
    match: /购置税|新能源|电动|插混|2026.*\bEV\b|\bEV\b.*tax|purchase[- ]tax/i,
    queries: [
      '2026 年至 2027 年新能源汽车车辆购置税减半征收政策 减税限额 1.5 万元',
      '财政部 税务总局 工业和信息化部 新能源汽车购置税技术要求 续航门槛',
      '2026 年纯电动与插电式混合动力乘用车购置税计算公式 不含税开票价',
    ],
    sources: [
      {
        title:
          '关于延续和优化新能源汽车车辆购置税减免政策的公告（财政部 税务总局 工信部公告 2023 年第 10 号）',
        url: 'https://www.chinatax.gov.cn/chinatax/n359/c5210625/content.html',
        snippet:
          '对购置日期在 2026 年 1 月 1 日至 2027 年 12 月 31 日期间的新能源汽车减半征收车辆购置税，其中每辆新能源乘用车减税额不超过 1.5 万元。',
        score: 0.96,
      },
      {
        title: '工业和信息化部 财政部 税务总局关于调整减免车辆购置税新能源汽车产品技术要求的公告',
        url: 'https://www.miit.gov.cn/zwgk/zcwj/wjfb/gg/art/2023/art_ev_tech_req.html',
        snippet:
          '纯电动乘用车 30 分钟最高车速不低于 100 km/h，续驶里程不低于 200 km；插电式（含增程式）混合动力乘用车电量保持模式燃料消耗量与纯电续驶里程需满足新版国标门槛。',
        score: 0.92,
      },
      {
        title: '中国政府网政策解读：新能源汽车车辆购置税四年分阶段退坡安排',
        url: 'https://www.gov.cn/zhengce/202306/content_6887431.htm',
        snippet:
          '2024—2025 年免征限额为 3 万元/辆；2026—2027 年转为减半征收（法定税率 10%，实际按 5% 计征），单车减税上限同步收窄至 1.5 万元。',
        score: 0.89,
      },
      {
        title: '国家税务总局：车辆购置税计税价格与换电模式电池分开发票口径说明',
        url: 'https://www.chinatax.gov.cn/chinatax/n810341/n810825/c5211042/content.html',
        snippet:
          '销售方分开核算换电模式新能源汽车车身与动力电池并分别开具发票的，依据购车人购置不含动力电池汽车取得的机动车销售统一发票载明的不含税价作为计税价格。',
        score: 0.85,
      },
      {
        title: '乘联会（CPCA）：2026 年购置税减半对 15 万至 35 万元价格带新能源乘用车税负测算',
        url: 'https://www.cpcaauto.com/newsdetail.php?types=policy&id=202601',
        snippet:
          '不含税价 30 万元（含增值税开票价约 33.9 万元）是 1.5 万元减税上限的临界点：低于该门槛实际税率为 5%，超出部分按 10% 全额计征。',
        score: 0.81,
      },
      {
        title: 'GB/T 18386.1 电动汽车能量消耗量和续驶里程试验方法（WLTC 工况）技术规范',
        url: 'https://std.samr.gov.cn/gb/search/gbDetailed?id=GBT18386-1',
        snippet:
          '减免税目录车型统一依据标准工况试验数据核定百公里电能消耗量限值，整备质量分段更加细化以淘汰高能耗老旧平台车型。',
        score: 0.77,
      },
      {
        title: '某汽车论坛二手车过户闲聊帖（无关低分噪声）',
        url: 'https://bbs.example.com/thread/used-car-chat-9981',
        snippet: '二手车过户不需要再次缴纳车辆购置税。',
        score: 0.09,
      },
    ],
    buildCitedReport: (cite) =>
      [
        '## 核心结论',
        '',
        `2026 年 1 月 1 日至 2027 年 12 月 31 日期间，中国新能源汽车车辆购置税由前两年的「免征」切换为**减半征收**，且每辆新能源乘用车的**减税额上限由 3 万元下调至 1.5 万元**${cite(1)}${cite(3)}。法定车辆购置税税率仍为 10%，在减税上限内实际税负为不含税车价的 5%${cite(3)}${cite(5)}。`,
        '',
        '## 计税分界与金额测算',
        '',
        `- **不含税价 ≤ 30 万元（含 13% 增值税开票价 ≤ 33.9 万元）**：减半后应纳税额 = 不含税价 × 5%，未触及 1.5 万元减税封顶。例如不含税价 20 万元车型，2025 年税额为 0 元，2026 年需缴纳 1.0 万元${cite(1)}${cite(5)}。`,
        `- **不含税价 > 30 万元（含税开票价 > 33.9 万元）**：触发 1.5 万元单车减税封顶，应纳税额 = 不含税价 × 10% − 1.5 万元。例如不含税价 40 万元车型，2026 年应缴购置税 2.5 万元${cite(1)}${cite(5)}。`,
        `- **换电模式车型单独核算**：车身与动力电池分开发票的换电车型，仍可按不含动力电池的机动车销售统一发票不含税价作为计税基数${cite(4)}。`,
        '',
        '## 准入技术门槛收紧',
        '',
        `- **纯电动乘用车**：必须进入《减免车辆购置税的新能源汽车车型目录》，满足 30 分钟最高车速 ≥ 100 km/h、续驶里程 ≥ 200 km 及按整备质量分段的百公里电耗限值${cite(2)}${cite(6)}。`,
        `- **插电式（含增程式）混合动力乘用车**：需同时满足纯电续驶里程门槛与电量保持模式（亏电状态）燃料消耗量比例要求，未达标车型不再享受减半征收优惠${cite(2)}。`,
        '',
        '## 确定性与边界说明',
        '',
        `上述税率、2026—2027 年时间窗口（以《机动车销售统一发票》开具日期为准）及 1.5 万元减税上限均为财政部、税务总局、工信部已生效公告的明确规定${cite(1)}${cite(3)}；2028 年及以后的接续安排目前资料未覆盖。`,
      ].join('\n'),
    uncitedReport:
      '## 核心结论（无外部检索资料）\n\n当前未接入检索来源，仅依据已有政策常识说明：2026—2027 年新能源汽车车辆购置税由免征调整为减半征收，并设置单车减税额上限；具体车型是否纳入减免目录需以税务总局与工信部最新公告为准。',
  },
  {
    id: 'rsc-streaming',
    match: /react server components|\bRSC\b|flight\s*payload|server components/i,
    queries: [
      'React Server Components Flight streaming architecture Suspense trade-offs',
      'React Server Components client boundary serialization bundle size limitations',
      'Next.js App Router React Server Components network waterfall caching pitfalls',
    ],
    sources: [
      {
        title: 'React Reference: Server Components — Rendering and Streaming Lifecycle',
        url: 'https://react.dev/reference/rsc/server-components',
        snippet:
          'Server Components execute ahead of client rendering, never ship their module code to the browser bundle, and stream serialized UI trees progressively behind Suspense boundaries.',
        score: 0.95,
      },
      {
        title: 'RFC 0188: Server Components — Wire Format, Serialization Boundaries and Trade-offs',
        url: 'https://github.com/reactjs/rfcs/blob/main/text/0188-server-components.md',
        snippet:
          'Props crossing from a Server Component into a "use client" module must be Flight-serializable; closures, class instances and DOM callbacks cannot cross the boundary.',
        score: 0.91,
      },
      {
        title: 'React Reference: "use client" Directive and Module Graph Split',
        url: 'https://react.dev/reference/rsc/use-client',
        snippet:
          'Marking a file "use client" defines a cut in the import graph: every transitive import of that module joins the client bundle unless passed down as pre-rendered JSX children.',
        score: 0.88,
      },
      {
        title: 'Next.js Documentation: Streaming with Suspense and Dynamic Rendering',
        url: 'https://nextjs.org/docs/app/building-your-application/routing/loading-ui-and-streaming',
        snippet:
          'Streaming flushes the initial HTML shell immediately while slow data fetches resolve in parallel on the server, trading single-shot cacheability for lower TTFB and progressive hydration.',
        score: 0.85,
      },
      {
        title: 'Dan Abramov: React for Two Computers — Mental Model of Flight Payloads',
        url: 'https://overreacted.io/react-for-two-computers/',
        snippet:
          'Flight streams references and holes for pending promises over a single HTTP response, avoiding client-to-server round-trip cascades when data dependencies live close to the database.',
        score: 0.82,
      },
      {
        title: 'Vercel Engineering: Benchmarking RSC Payload Duplication and Hydration Cost',
        url: 'https://vercel.com/blog/understanding-react-server-components',
        snippet:
          'Initial page loads that combine SSR HTML with inlined Flight scripts can duplicate large text props in the wire payload unless static structure stays inside Server Components.',
        score: 0.78,
      },
      {
        title: 'Royal Shakespeare Company — 2026 Stratford-upon-Avon Season Tickets',
        url: 'https://www.rsc.org.uk/whats-on/',
        snippet: 'Book tickets for the Royal Shakespeare Company summer productions in Stratford.',
        score: 0.08,
      },
    ],
    buildCitedReport: (cite) =>
      [
        '## 架构收益：消除客户端包体积与跨网瀑布流',
        '',
        `React Server Components（RSC）把组件树拆分为**仅在服务端求值的 Server 图**与**可交互的 Client 图**${cite(1)}${cite(3)}。Server 组件本身及其重型依赖（Markdown 解析、语法高亮、SDK）不会进入浏览器 JS bundle，而是以流式 **Flight 序列化帧**按 \`<Suspense>\` 边界增量推送${cite(1)}${cite(5)}。`,
        '',
        `- **更快的首字节与渐进注水**：服务端先刷新静态骨架与 fallback，慢查询在同一次 HTTP 流中以 promise 占位符异步回填，无需等待整页最慢接口完成才开始传输${cite(4)}${cite(5)}。`,
        `- **数据就近读取**：服务端组件直接访问低延迟内网存储，把原本浏览器端多轮 \`fetch\` 串行往返折叠为单次流式响应${cite(2)}${cite(5)}。`,
        '',
        '## 生产环境的四项核心取舍与局限',
        '',
        `1. **序列化边界刚性约束**：跨越 \`"use client"\` 边界的 props 必须可被 Flight 协议序列化，函数闭包、类实例与不可变连接句柄均无法直接传递，只能改用组合模式（把 Server 子树作为 \`children\` 传入 Client 容器）${cite(2)}${cite(3)}。`,
        `2. **双载荷体积膨胀（SSR HTML + Flight 脚本）**：首屏既要输出可立即可见的 SSR HTML，又要在页面内联 Flight 数据块供客户端对账；当大段富文本被当作 props 传给 Client 组件时，线路字节会出现近似双倍重复${cite(6)}。`,
        `3. **服务端顺序 await 仍会造成内部瀑布流**：若父级 Server 组件在渲染子树前 \`await\` 非必要数据，仍会阻塞下层 \`<Suspense>\` 启动，必须显式下推异步组件或并行发起请求${cite(4)}。`,
        `4. **生态与状态上下文隔离**：依赖 \`createContext\`、浏览器生命周期或 CSS-in-JS 运行时注入的第三方库无法在 Server 组件内直接执行，迁移存量组件树存在明显的边界改造成本${cite(2)}${cite(3)}。`,
      ].join('\n'),
    uncitedReport:
      '## 核心结论（无外部检索资料）\n\n当前未接入检索来源，仅依据已有工程知识说明：React Server Components 通过服务端求值与 Flight 流式协议缩减客户端 JS 体积，但引入了序列化边界限制、首屏 HTML 与 Flight 双载荷开销以及 Context/运行时库兼容约束。',
  },
  {
    id: 'postgres-mvcc',
    match: /postgresql|postgres|\bMVCC\b|vacuum|表膨胀|dead tuple/i,
    queries: [
      'PostgreSQL 17 Multi-Version Concurrency Control xmin xmax tuple visibility bloat',
      'PostgreSQL HOT Heap-Only Tuple update index amplification dead tuples',
      'PostgreSQL autovacuum tuning vacuum_cost_limit transaction ID wraparound freeze',
    ],
    sources: [
      {
        title: 'PostgreSQL 17 Documentation: Chapter 13 — Concurrency Control and MVCC Internals',
        url: 'https://www.postgresql.org/docs/17/mvcc-intro.html',
        snippet:
          'Snapshots achieve non-blocking reads by retaining old tuple versions tagged with xmin and xmax transaction IDs instead of overwriting rows in place or rolling back via an undo log.',
        score: 0.96,
      },
      {
        title:
          'PostgreSQL 17 Documentation: Section 24.1 — Routine Vacuuming and Transaction ID Wraparound',
        url: 'https://www.postgresql.org/docs/17/routine-vacuuming.html',
        snippet:
          'Standard VACUUM reclaims dead tuple slots into the Free Space Map for internal reuse without shrinking OS files, freezes old XIDs, and updates visibility and planner statistics.',
        score: 0.94,
      },
      {
        title: 'PostgreSQL Source README.HOT: Heap-Only Tuples and Single-Page Pruning',
        url: 'https://git.postgresql.org/gitweb/?p=postgresql.git;a=blob;f=src/backend/access/heap/README.HOT',
        snippet:
          'When an UPDATE modifies no indexed column and free space remains on the same 8 KB heap page, PostgreSQL chains a Heap-Only Tuple and prunes dead links opportunistically during page reads.',
        score: 0.89,
      },
      {
        title: 'Cybertec PostgreSQL: Four Root Causes of Unstoppable Table Bloat',
        url: 'https://www.cybertec-postgresql.com/en/reasons-why-vacuum-wont-remove-dead-rows/',
        snippet:
          'Long-running open transactions, abandoned replication slots, uncommitted prepared transactions, and standby hot_standby_feedback pin OldestXmin and prevent VACUUM from reclaiming dead tuples.',
        score: 0.86,
      },
      {
        title: 'pganalyze Guide: Autovacuum Cost-Based Throttling on High-Write Tables',
        url: 'https://pganalyze.com/blog/postgresql-autovacuum-tuning-high-write-workloads',
        snippet:
          'Default autovacuum_vacuum_scale_factor (0.2) delays cleanup on multi-hundred-million-row tables, while conservative cost_limit settings cause worker throughput to lag sustained UPDATE rates.',
        score: 0.83,
      },
      {
        title:
          'pg_repack Documentation: Online Table and Index Compaction Without ACCESS EXCLUSIVE Locks',
        url: 'https://reorg.github.io/pg_repack/',
        snippet:
          'Unlike VACUUM FULL, which rewrites the heap under an ACCESS EXCLUSIVE lock, pg_repack builds a shadow table via triggers and swaps catalog OIDs during a brief lock window.',
        score: 0.79,
      },
      {
        title: 'Household Vacuum Cleaner Buying Guide 2026 (homonym noise)',
        url: 'https://shop.example.com/appliances/cordless-vacuum-cleaners',
        snippet: 'Compare cordless stick vacuum suction ratings for hardwood floors.',
        score: 0.06,
      },
    ],
    buildCitedReport: (cite) =>
      [
        '## 为什么 PostgreSQL 的 MVCC 会产生表与索引膨胀',
        '',
        `PostgreSQL 不采用独立回滚段（Undo Log）原地覆写数据页，而是采用**堆表多版本追加模型**：每一次 \`UPDATE\` 本质上是在堆页写入一条带新 \`xmin\` 的新版本元组，并把旧版本的 \`xmax\` 标记为当前事务号；\`DELETE\` 同样只打删除标记而不立即释放物理空间${cite(1)}。`,
        '',
        `- **索引写放大与非 HOT 更新**：只要 \`UPDATE\` 触及任一索引列，或者当前 8 KB 数据页剩余空间不足以放下新元组，无法走 **HOT（Heap-Only Tuple）** 页内链式更新，数据库中该表的所有索引都必须同步插入指向新 \`ctid\` 的索引项${cite(3)}。`,
        `- **OldestXmin 钉住导致死元组无法回收**：一旦存在长事务（\`idle in transaction\`）、滞后或废弃的逻辑复制槽、未决两阶段事务或从库 \`hot_standby_feedback\`，全局可见性水位线被钉死，在此之后产生的死元组即使执行 \`VACUUM\` 也无法清理${cite(4)}。`,
        `- **默认阈值在大表上滞后**：默认 \`autovacuum_vacuum_scale_factor = 0.2\` 意味着 1 亿行大表要积累 2000 万死元组才触发自动清理，叠加默认 I/O 代价限流，清理速度极易落后于高频写入速度${cite(5)}。`,
        '',
        '## VACUUM 治理策略与工程边界',
        '',
        `1. **常规 \`VACUUM\`（空间复用而非缩盘）**：扫描堆表与索引，把所有活跃事务均不可见的死元组槽位登记进 **Free Space Map（FSM）** 供后续写入复用，并推进事务号冻结（Freeze）防止 XID 回卷，但**不会向操作系统归还已分配文件块**（除非表尾恰有连续空页）${cite(2)}。`,
        `2. **热点表精细化调优**：对高频更新大表单独调低表级 \`autovacuum_vacuum_scale_factor\`（如 \`0.01\`）或改用固定行数阈值 \`autovacuum_vacuum_threshold\`，提高 \`autovacuum_vacuum_cost_limit\`，并预留适当 \`fillfactor\`（如 80—90）提高 HOT 更新命中率${cite(3)}${cite(5)}。`,
        `3. **严重物理膨胀的在线收缩**：\`VACUUM FULL\` 会重写整表并归还磁盘空间，但全程持有 \`ACCESS EXCLUSIVE\` 排他锁阻塞读写；生产环境治理严重膨胀通常采用 \`pg_repack\` 通过影子表与触发器增量同步在线完成物理紧缩${cite(2)}${cite(6)}。`,
      ].join('\n'),
    uncitedReport:
      '## 核心结论（无外部检索资料）\n\n当前未接入检索来源，仅依据数据库内核原理说明：PostgreSQL 通过堆表追加新版本元组（xmin/xmax）实现无锁并发读，死元组需依赖 autovacuum 回收进空闲空间映射（FSM）；长事务、废弃复制槽与非 HOT 更新是引发严重表膨胀的主要诱因。',
  },
]

function expandKnownAcronyms(question: string): string {
  return question
    .replace(/(?<![A-Za-z0-9])RSC(?![A-Za-z0-9])/gi, 'React Server Components')
    .replace(/(?<![A-Za-z0-9])MVCC(?![A-Za-z0-9])/gi, 'Multi-Version Concurrency Control')
    .replace(/(?<![A-Za-z0-9])EV(?![A-Za-z0-9])/gi, '新能源汽车 Electric Vehicle')
    .replace(/(?<![A-Za-z0-9])WAL(?![A-Za-z0-9])/gi, 'Write-Ahead Log')
    .replace(/(?<![A-Za-z0-9])RAG(?![A-Za-z0-9])/gi, 'Retrieval-Augmented Generation')
    .replace(/(?<![A-Za-z0-9])SSR(?![A-Za-z0-9])/gi, 'Server-Side Rendering')
    .trim()
    .replace(/\s+/g, ' ')
}

function findScenario(text: string): DemoScenario | undefined {
  return DEMO_SCENARIOS.find((scenario) => scenario.match.test(text))
}

/** Deterministic query planner used when `DEMO_MODE=true`. */
export function planDemoQueries(question: string): string[] {
  const matched = findScenario(question)

  if (matched) {
    return [...matched.queries]
  }

  const expanded = expandKnownAcronyms(question).slice(0, 160).trim()
  const topic = expanded || '分布式系统工程架构'

  return [
    `${topic} 核心机制与官方技术规范`,
    `${topic} 生产环境架构取舍与性能基准`,
    `${topic} 常见边界条件与故障治理实践`,
  ]
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })
  }
}

function slugifyTopic(input: string): string {
  const ascii = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)

  return ascii || 'technical-topic'
}

/** Deterministic search provider used when `DEMO_MODE=true`. */
export async function demoSearchWeb(
  query: string,
  options: { maxResults?: number; signal?: AbortSignal } = {},
): Promise<SearchResult[]> {
  throwIfAborted(options.signal)

  const maxResults = options.maxResults ?? 5
  const matched = findScenario(query)

  if (matched) {
    // Rotate deterministically across the scenario's 3 planned queries so
    // multi-query batches overlap (testing dedup) while covering all 7 items.
    const planIndex = (matched.queries as readonly string[]).indexOf(query)
    const step = planIndex >= 0 ? planIndex : query.length
    const offset = (step * 2) % matched.sources.length
    const ordered = [...matched.sources.slice(offset), ...matched.sources.slice(0, offset)]

    return ordered.slice(0, maxResults)
  }

  const cleanTopic = query.trim().replace(/\s+/g, ' ').slice(0, 80) || '系统架构专题'
  const slug = slugifyTopic(cleanTopic)

  const fallbackCorpus: SearchResult[] = [
    {
      title: `${cleanTopic} — 架构设计与核心规范说明`,
      url: `https://docs.example.org/specs/${slug}`,
      snippet: `围绕「${cleanTopic}」给出核心状态不变量、协议流程、吞吐延迟指标与标准实现约束。`,
      score: 0.91,
    },
    {
      title: `${cleanTopic}：生产环境性能调优与权衡分析`,
      url: `https://engineering.example.org/notes/${slug}-tradeoffs`,
      snippet: `对比高并发负载下「${cleanTopic}」的资源开销、尾延迟分布与容量规划经验。`,
      score: 0.85,
    },
    {
      title: `${cleanTopic} 边界条件、降级与排障手册`,
      url: `https://runbooks.example.org/reliability/${slug}-ops`,
      snippet: `梳理「${cleanTopic}」在异常重试、超时取消及版本演进中的常见陷阱与验证清单。`,
      score: 0.79,
    },
    {
      title: `${cleanTopic} 参考实现与基准测试纪要`,
      url: `https://benchmarks.example.org/reports/${slug}`,
      snippet: `提供可复现实验参数、回归测试覆盖率与不同实现路径的量化对比数据。`,
      score: 0.73,
    },
  ]

  return fallbackCorpus.slice(0, maxResults)
}

function extractSourceCountFromMessages(
  messages: readonly { role: string; content?: unknown }[],
): number {
  let maxIndex = 0

  for (const message of messages) {
    if (message.role !== 'system' || typeof message.content !== 'string') continue
    if (!message.content.includes('参考资料：')) continue

    for (const match of message.content.matchAll(/^\[(\d{1,2})\]\s+/gm)) {
      const value = Number(match[1])
      if (value > maxIndex) maxIndex = value
    }
  }

  return maxIndex
}

function buildDemoReportForMessages(
  messages: readonly { role: string; content?: unknown }[],
): string {
  const userMessage = [...messages].reverse().find((message) => message.role === 'user')
  const question = typeof userMessage?.content === 'string' ? userMessage.content.trim() : ''
  const sourceCount = extractSourceCountFromMessages(messages)
  const matched = findScenario(question)

  const cite = (index: number): string => {
    if (sourceCount <= 0) return ''
    const bounded = ((index - 1) % sourceCount) + 1

    return `[${bounded}]`
  }

  if (matched) {
    return sourceCount > 0 ? matched.buildCitedReport(cite) : matched.uncitedReport
  }

  if (sourceCount === 0) {
    return [
      '## 核心分析（离线演示模式 · 无检索来源）',
      '',
      `针对「${question || '当前问题'}」，当前会话未提供外部参考资料，因此不附加任何角标引用。`,
      '',
      '- **机制拆解**：建议先明确系统的状态转换边界、并发隔离假设与失败恢复路径。',
      '- **资料限制**：具体外部统计数据与最新法规条文缺少检索资料支撑（资料未覆盖）。',
    ].join('\n')
  }

  return [
    '## 核心结论',
    '',
    `针对「${question}」，综合检索资料显示，其工程落地需要在**吞吐效率、状态一致性与运维复杂度**之间明确划定边界${cite(1)}${cite(2)}。`,
    '',
    '## 关键机制与实现权衡',
    '',
    `- **核心协议与状态不变量**：标准规范要求在入口边界完成参数校验，并通过幂等状态迁移避免并发竞态覆盖已终结结果${cite(1)}。`,
    `- **性能与资源开销**：在真实负载基准下，批处理与流式增量传输可显著降低首包等待与尾延迟，但需配合背压控制限制内存峰值${cite(2)}${cite(4)}。`,
    `- **边界治理与故障恢复**：超时取消、上游抖动与重启恢复必须具备明确的可观测指标与兜底回退路径${cite(3)}。`,
    '',
    '## 资料覆盖范围',
    '',
    `以上结论依据已检索到的 ${sourceCount} 条参考资料整理${cite(1)}${cite(3)}；超出参考资料范围的特定私有环境参数属于资料未覆盖部分。`,
  ].join('\n')
}

function splitIntoStreamDeltas(report: string, chunkSize = 18): string[] {
  const deltas: string[] = []

  for (let cursor = 0; cursor < report.length; cursor += chunkSize) {
    deltas.push(report.slice(cursor, cursor + chunkSize))
  }

  return deltas
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    throwIfAborted(signal)

    return Promise.resolve()
  }

  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }))
      return
    }

    const onAbort = () => {
      clearTimeout(timer)
      reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }))
    }

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)

    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export interface DemoChatCreateParams {
  model: string
  stream?: boolean
  messages: readonly { role: string; content?: unknown }[]
  response_format?: { type: string }
}

/**
 * Deterministic in-process stand-in for `OpenAI` used when `DEMO_MODE=true` and
 * no live `DEEPSEEK_API_KEY` is configured.
 */
export function createDemoAiClient(options: { chunkDelayMs?: number; chunkSize?: number } = {}) {
  const chunkDelayMs = options.chunkDelayMs ?? 12
  const chunkSize = options.chunkSize ?? 18

  return {
    chat: {
      completions: {
        async create(params: DemoChatCreateParams, requestOptions?: { signal?: AbortSignal }) {
          const signal = requestOptions?.signal
          throwIfAborted(signal)

          if (!params.stream) {
            const userMessage = [...params.messages]
              .reverse()
              .find((message) => message.role === 'user')
            const question =
              typeof userMessage?.content === 'string' ? userMessage.content.trim() : ''
            const queries = planDemoQueries(question)

            return {
              choices: [
                {
                  message: {
                    content: JSON.stringify({ queries }),
                  },
                },
              ],
            }
          }

          const report = buildDemoReportForMessages(params.messages)
          const deltas = splitIntoStreamDeltas(report, chunkSize)

          return (async function* streamDeltas() {
            for (const delta of deltas) {
              throwIfAborted(signal)
              await sleepWithAbort(chunkDelayMs, signal)
              yield { choices: [{ delta: { content: delta } }] }
            }
          })()
        },
      },
    },
  }
}
