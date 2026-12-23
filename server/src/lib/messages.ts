import type { ResearchSource } from './taskEvents.js'

const BASE_SYSTEM_PROMPT =
  '你是一名严谨的研究助手。请用中文回答用户的研究问题，明确区分事实、推断和不确定信息。'

// Distinguishing "search is off" from "search ran and found nothing" keeps the
// model honest without it claiming a tool it never had.
const NO_SEARCH_HINTS = {
  notConfigured: '当前未接入搜索工具，你只能依据自身知识作答，不得编造来源、链接或引用。',
  noHits:
    '已检索但没有找到相关资料，请只依据自身知识作答，并明确说明缺少资料支撑，不得编造来源、链接或引用。',
}

export function buildMessages(
  question: string,
  sources: ResearchSource[],
  searchAttempted: boolean,
) {
  if (sources.length === 0) {
    const hint = searchAttempted ? NO_SEARCH_HINTS.noHits : NO_SEARCH_HINTS.notConfigured

    return [
      { role: 'system' as const, content: `${BASE_SYSTEM_PROMPT}${hint}` },
      { role: 'user' as const, content: question },
    ]
  }

  const references = sources
    .map((source, index) => `[${index + 1}] ${source.title} — ${source.url}\n${source.snippet}`)
    .join('\n\n')

  return [
    {
      role: 'system' as const,
      content: [
        BASE_SYSTEM_PROMPT,
        '你拿到了若干检索结果。写作要求：',
        '1. 只依据下列参考资料作答，用 [1] 这样的角标标注引用，角标编号必须对应下方资料编号。',
        '2. 资料不足以回答的部分，明确写出「资料未覆盖」，不要用自身知识补充成事实。',
        '3. 不要新增、改写或猜测链接。',
      ].join('\n'),
    },
    {
      role: 'system' as const,
      content: `参考资料：\n\n${references}`,
    },
    { role: 'user' as const, content: question },
  ]
}
