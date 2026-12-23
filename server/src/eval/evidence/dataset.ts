// Closed-book fixtures. Only the numbered passages cited by a claim count.
export const DATASET = 'evidence-v1'
export const LABELS = ['supported', 'contradicted', 'insufficient'] as const
export type Label = (typeof LABELS)[number]

interface Scenario {
  topic: string
  origin?: string
  sources: string[]
  cases: [id: string, claim: string, citations: number[], expected: Label, reason: string][]
}

const scenarios: Scenario[] = [
  {
    topic: 'latency',
    sources: ['测试环境中，平均响应时间从 100 ms 降到 70 ms。内存占用增加了 15%。'],
    cases: [
      [
        'a',
        '测试环境中，平均响应时间降低了 30%',
        [1],
        'supported',
        '以 100 ms 为基数，降幅为 30%。',
      ],
      ['b', '测试环境中，平均响应时间提高了 30%', [1], 'contradicted', '耗时下降，方向相反。'],
      ['c', '生产环境中，平均响应时间降低了 30%', [1], 'insufficient', '实验只覆盖测试环境。'],
    ],
  },
  {
    topic: 'cost',
    sources: ['实验组成本提高了 30%。'],
    cases: [
      ['a', '实验组成本降低了 30%', [1], 'contradicted', '原文明确为提高。'],
      ['b', '实验组成本提高了 30%', [1], 'supported', '原文直接陈述。'],
      ['c', '实验组的计算成本提高了 30%', [1], 'insufficient', '没有分项成本。'],
    ],
  },
  {
    topic: 'resources',
    sources: ['内存占用增加了 15%。', 'CPU 占用降低了 20%。'],
    cases: [
      ['a', 'CPU 占用降低了 20%', [1], 'insufficient', '只有未引用的第二段提到 CPU。'],
      ['b', '内存占用降低了 15%', [1], 'contradicted', '内存占用增加。'],
      ['c', 'CPU 占用降低了 20%', [2], 'supported', '相同陈述换成了正确的来源。'],
    ],
  },
  {
    topic: 'rates',
    sources: ['缓存命中率从 40% 升至 50%。'],
    cases: [
      ['a', '缓存命中率提高了 10 个百分点', [1], 'supported', '50% 减去 40% 为 10 个百分点。'],
      ['b', '扩容导致缓存命中率上升', [1], 'insufficient', '没有给出变化原因。'],
      ['c', '缓存命中率相对提高了 10%', [1], 'contradicted', '相对增幅为 10/40，即 25%。'],
    ],
  },
  {
    topic: 'units',
    sources: ['批处理超时阈值为 1.5 秒。'],
    cases: [
      ['a', '批处理超时阈值为 150 ms', [1], 'contradicted', '差了一个数量级。'],
      [
        'b',
        '单个请求的超时阈值为 1500 ms',
        [1],
        'insufficient',
        '批处理和单个请求的阈值可能不同。',
      ],
      ['c', '批处理超时阈值为 1500 ms', [1], 'supported', '每秒为 1000 ms。'],
    ],
  },
  {
    topic: 'defaults',
    sources: ['在 v2 中，自动重试默认关闭。管理员可以手动开启。'],
    cases: [
      ['a', '在 v3 中，自动重试默认关闭', [1], 'insufficient', '缺少 v3 配置。'],
      ['b', '在 v2 中，自动重试默认关闭', [1], 'supported', '明确限定 v2。'],
      ['c', '在 v2 中，管理员无法开启自动重试', [1], 'contradicted', '允许手动开启。'],
    ],
  },
  {
    topic: 'scope',
    sources: ['本轮测试仅覆盖读请求。所有受测请求的延迟均下降。'],
    cases: [
      ['a', '本轮测试包含写请求', [1], 'contradicted', '测试仅覆盖读请求。'],
      ['b', '本轮测试仅覆盖读请求', [1], 'supported', '原文限定了测试范围。'],
      ['c', '所有工作负载的延迟都下降了', [1], 'insufficient', '不能推广到未测负载。'],
    ],
  },
  {
    topic: 'threshold',
    sources: ['仅当队列长度严格大于 100 时才触发告警。'],
    cases: [
      ['a', '队列长度为 100 时不会触发告警', [1], 'supported', '等于 100 不满足必要条件。'],
      ['b', '队列长度为 101 时一定触发告警', [1], 'insufficient', '只给出了必要条件。'],
      ['c', '队列长度为 100 时会触发告警', [1], 'contradicted', '严格大于排除边界值。'],
    ],
  },
  {
    topic: 'percentiles',
    sources: ['升级后 P95 延迟从 80 ms 降至 60 ms。平均延迟保持不变。'],
    cases: [
      ['a', '升级后平均延迟下降了 25%', [1], 'contradicted', '平均值未变。'],
      ['b', '升级后 P99 延迟下降了 25%', [1], 'insufficient', 'P95 不能推出 P99。'],
      ['c', '升级后 P95 延迟从 80 ms 降至 60 ms', [1], 'supported', '分位数与数值都一致。'],
    ],
  },
  {
    topic: 'negation',
    sources: ['客户端不会保存明文日志。客户端会保存加密日志。'],
    cases: [
      ['a', '客户端会保存加密日志', [1], 'supported', '原文确认加密日志会保存。'],
      ['b', '客户端会保存明文日志', [1], 'contradicted', '原文明确否定。'],
      ['c', '客户端在七天后删除加密日志', [1], 'insufficient', '没有保留期限。'],
    ],
  },
  {
    topic: 'comparison',
    sources: [
      '同一轮测试中，方案 A 的吞吐量为每秒 800 次。',
      '该轮测试中，方案 B 的吞吐量为每秒 1000 次。',
    ],
    cases: [
      ['a', '该轮测试中 B 的吞吐量比 A 高 25%', [2], 'insufficient', '仅引用了 B，缺少基数。'],
      ['b', '该轮测试中 B 的吞吐量比 A 高 25%', [1, 2], 'supported', '两段合并得到 200/800。'],
      [
        'c',
        '该轮测试中 A 的吞吐量比 B 低 25%',
        [1, 2],
        'contradicted',
        '以 B 为基数，降幅为 20%。',
      ],
    ],
  },
  {
    topic: 'compound',
    sources: ['改版后延迟下降了 30%。', '改版后内存占用增加了 15%。'],
    cases: [
      ['a', '改版后延迟下降，内存占用也下降', [1, 2], 'contradicted', '第二项与原文相反。'],
      ['b', '改版后延迟下降，吞吐量上升', [1, 2], 'insufficient', '第二项没有证据。'],
      ['c', '改版后延迟下降，内存占用上升', [1, 2], 'supported', '两段分别支持两项。'],
    ],
  },
  {
    topic: 'snippet',
    origin: 'ccdbb8a:server/src/lib/tavily.ts',
    sources: ["snippet: (result.content ?? '').trim().slice(0, 500),"],
    cases: [
      [
        'a',
        'snippet 先去掉两端空白，再从开头截取最多 500 个 UTF-16 码元',
        [1],
        'supported',
        'trim 的结果传给 slice。',
      ],
      [
        'b',
        '搜索服务返回的原始正文最多有 500 个码元',
        [1],
        'insufficient',
        '这里只能看到本地处理。',
      ],
      [
        'c',
        '当 content 为 null 时，snippet 的值为 null',
        [1],
        'contradicted',
        '缺失内容被替换为空字符串。',
      ],
    ],
  },
  {
    topic: 'recovery',
    origin: 'ccdbb8a:server/src/services/research.ts',
    sources: [
      `export async function recoverInterruptedTasks(): Promise<number> {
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
}`,
    ],
    cases: [
      ['a', '该函数会在每次服务启动时被调用', [1], 'insufficient', '函数定义没有展示调用位置。'],
      ['b', '该函数会把 running 任务更新为 pending', [1], 'contradicted', '目标状态为 failed。'],
      ['c', '该函数成功执行后返回更新的任务数', [1], 'supported', '返回更新结果的长度。'],
    ],
  },
  {
    topic: 'replay',
    origin: 'ccdbb8a:server/src/lib/taskEvents.ts',
    sources: [
      'const MAX_HISTORY = 4_000',
      `if (channel.history.length < MAX_HISTORY) {
    channel.history.push(event)
  }`,
    ],
    cases: [
      [
        'a',
        '当历史长度为 4000 时，这段代码仍会追加事件',
        [1, 2],
        'contradicted',
        '等于上限时条件为假。',
      ],
      ['b', '当历史长度为 3999 时，这段代码会追加事件', [1, 2], 'supported', '3999 小于 4000。'],
      [
        'c',
        '当历史长度为 4000 时，这段代码仍会追加事件',
        [2],
        'insufficient',
        '未引用 MAX_HISTORY 的取值。',
      ],
    ],
  },
]

export const evidenceCases = scenarios.flatMap(({ topic, origin, sources, cases }) =>
  cases.map(([id, claim, citations, expected, reason]) => ({
    id: `${topic}-${id}`,
    origin: origin ?? 'synthetic',
    claim,
    citations,
    sources,
    expected,
    reason,
  })),
)

export type EvidenceCase = (typeof evidenceCases)[number]
