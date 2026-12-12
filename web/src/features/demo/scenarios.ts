import type { ResearchSource } from '#/features/research/types'

export type DemoScenarioId = 'ev-tax-2026' | 'rsc-streaming' | 'postgres-mvcc'

export interface DemoRankedSource extends ResearchSource {
  score: number
}

export interface OfflineDemoScenario {
  id: DemoScenarioId
  category: string
  question: string
  plannedQueries: readonly [string, string, string]
  sources: readonly DemoRankedSource[]
  report: string
}

export const OFFLINE_DEMO_SCENARIOS: readonly OfflineDemoScenario[] = [
  {
    id: 'ev-tax-2026',
    category: '政策与财税',
    question: '2026 年新能源汽车购置税减免政策有哪些调整？',
    plannedQueries: [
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
          '纯电动乘用车 30 分钟最高车速不低于 100 km/h，续驶里程不低于 200 km；插电式（含增程式）混合动力乘用车需满足新版纯电续驶与亏电油耗门槛。',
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
          '销售方分开核算换电模式新能源汽车车身与动力电池并分别开具发票的，以不含动力电池的机动车销售统一发票载明的不含税价作为计税价格。',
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
    ],
    report: [
      '## 核心结论',
      '',
      '2026 年 1 月 1 日至 2027 年 12 月 31 日期间，中国新能源汽车车辆购置税由前两年的「免征」切换为**减半征收**，且每辆新能源乘用车的**减税额上限由 3 万元下调至 1.5 万元** [1][3]。法定车辆购置税税率仍为 10%，在减税上限内实际税负为不含税车价的 5% [3][5]。',
      '',
      '## 计税分界与金额测算',
      '',
      '- **不含税价 ≤ 30 万元（含 13% 增值税开票价 ≤ 33.9 万元）**：减半后应纳税额 = 不含税价 × 5%，未触及 1.5 万元封顶。例如不含税价 20 万元车型，2025 年税额为 0 元，2026 年需缴纳 1.0 万元 [1][5]。',
      '- **不含税价 > 30 万元（含税开票价 > 33.9 万元）**：触发 1.5 万元单车减税封顶，应纳税额 = 不含税价 × 10% − 1.5 万元。例如不含税价 40 万元车型，2026 年应缴购置税 2.5 万元 [1][5]。',
      '- **换电模式车型单独核算**：车身与动力电池分开发票的换电车型，仍可按不含动力电池的机动车销售统一发票不含税价作为计税基数 [4]。',
      '',
      '## 准入技术门槛收紧',
      '',
      '- **纯电动乘用车**：须进入《减免车辆购置税的新能源汽车车型目录》，满足 30 分钟最高车速 ≥ 100 km/h、续驶里程 ≥ 200 km 及按整备质量分段的百公里电耗限值 [2][6]。',
      '- **插电式（含增程式）混合动力乘用车**：需同时满足纯电续驶里程门槛与亏电状态燃料消耗量比例要求，未达标车型不再享受减半征收优惠 [2]。',
    ].join('\n'),
  },
  {
    id: 'rsc-streaming',
    category: '前端架构',
    question: '分析 React Server Components 流式渲染的架构取舍与生产局限',
    plannedQueries: [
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
    ],
    report: [
      '## 架构收益：消除客户端包体积与跨网瀑布流',
      '',
      'React Server Components 把组件树拆分为**仅在服务端求值的 Server 图**与**可交互的 Client 图** [1][3]。Server 组件本身及其重型依赖（Markdown 解析、语法高亮、SDK）不会进入浏览器 JS bundle，而是以流式 **Flight 序列化帧**按 Suspense 边界增量推送 [1][5]。',
      '',
      '- **更快的首字节与渐进注水**：服务端先刷新静态骨架与 fallback，慢查询在同一次 HTTP 流中以 promise 占位符异步回填，无需等待整页最慢接口完成才开始传输 [4][5]。',
      '- **数据就近读取**：服务端组件直接访问低延迟内网存储，把原本浏览器端多轮串行请求折叠为单次流式响应 [2][5]。',
      '',
      '## 生产环境的四项核心取舍与局限',
      '',
      '1. **序列化边界刚性约束**：跨越 Client 边界的 props 必须可被 Flight 协议序列化，函数闭包、类实例与连接句柄均无法直接传递，只能改用组合模式将 Server 子树作为 children 传入 [2][3]。',
      '2. **双载荷体积膨胀（SSR HTML + Flight 脚本）**：首屏既要输出立即可见的 SSR HTML，又要在页面内联 Flight 数据块供客户端对账；若把大段富文本当作 props 传给 Client 组件，线路字节会出现近似双倍重复 [6]。',
      '3. **服务端顺序等待仍会造成内部瀑布流**：若父级 Server 组件在渲染子树前串行等待非必要数据，仍会阻塞下层 Suspense 启动，必须显式下推异步组件或并行发起请求 [4]。',
      '4. **生态与状态上下文隔离**：依赖 React Context 或浏览器生命周期的存量组件库无法在 Server 组件内直接运行，存量应用迁移存在明确的边界切分成本 [2][3]。',
    ].join('\n'),
  },
  {
    id: 'postgres-mvcc',
    category: '数据库内核',
    question: 'PostgreSQL MVCC 多版本并发控制为何会导致表膨胀，VACUUM 如何治理？',
    plannedQueries: [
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
    ],
    report: [
      '## 为什么 PostgreSQL 的 MVCC 会产生表与索引膨胀',
      '',
      'PostgreSQL 不采用独立回滚段（Undo Log）原地覆写数据页，而是采用**堆表多版本追加模型**：每一次更新本质上是在堆页写入一条带新 xmin 的新版本元组，并把旧版本的 xmax 标记为当前事务号；删除操作同样只打标记而不立即释放物理空间 [1]。',
      '',
      '- **索引写放大与非 HOT 更新**：只要更新触及任一索引列，或者当前 8 KB 数据页剩余空间不足以放下新元组，就无法走 **HOT（Heap-Only Tuple）** 页内链式更新，该表的所有索引都必须同步插入指向新物理位置的索引项 [3]。',
      '- **可见性水位线被钉住**：一旦存在长事务（idle in transaction）、废弃的复制槽、未决两阶段事务或从库反馈钉住 OldestXmin，在此之后产生的死元组即使执行 VACUUM 也无法回收 [4]。',
      '- **默认阈值在大表上滞后**：默认 20% 比例阈值意味着 1 亿行大表需累积 2000 万死元组才触发清理，叠加默认 I/O 限流，回收速度极易落后于高频写入 [5]。',
      '',
      '## VACUUM 治理策略与工程边界',
      '',
      '1. **常规 VACUUM（空间复用而非缩盘）**：把对所有活跃事务不可见的死元组槽位登记进 **Free Space Map（FSM）** 供后续写入复用，并推进事务号冻结防止回卷，但不会向操作系统归还文件块 [2]。',
      '2. **热点表精细化调优**：对高频更新表单独下调表级 scale_factor（如 0.01）、提高 autovacuum_vacuum_cost_limit，并预留适当 fillfactor（80—90）以提高 HOT 更新命中率 [3][5]。',
      '3. **严重物理膨胀的在线紧缩**：VACUUM FULL 全程持有排他锁阻塞读写；生产环境治理严重物理膨胀通常采用 **pg_repack** 通过影子表与触发器在线完成空间回收 [2][6]。',
    ].join('\n'),
  },
]
