import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Compass,
  FileText,
  Loader2,
  RotateCcw,
  Search,
} from 'lucide-react'
import { Button } from '#/components/ui/button.tsx'
import { ReportBody } from '#/features/research/components/ReportBody'
import { StatusBadge } from '#/features/research/components/StatusBadge'
import type { ResearchStatus } from '#/features/research/types'
import { cn } from '#/lib/utils.ts'
import { OFFLINE_DEMO_SCENARIOS, type DemoScenarioId, type OfflineDemoScenario } from '../scenarios'

export type DemoStage = 'planning' | 'searching' | 'synthesizing' | 'completed' | 'cancelled'

export interface DemoPlaybackTimings {
  planningMs?: number
  searchingMs?: number
  tokenIntervalMs?: number
  chunkSize?: number
}

export interface OfflineDemoPageProps {
  onExit: () => void
  initialScenarioId?: DemoScenarioId
  timings?: DemoPlaybackTimings
}

interface PlaybackState {
  scenarioId: DemoScenarioId
  runKey: number
  stage: DemoStage
  queriesVisible: boolean
  sourcesVisible: boolean
  charCount: number
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function statusFromStage(stage: DemoStage): ResearchStatus {
  if (stage === 'completed') return 'completed'
  if (stage === 'cancelled') return 'cancelled'

  return 'running'
}

function stageDescription(stage: DemoStage, charCount: number): string {
  if (stage === 'planning') return 'Planning search queries · 规划检索语句'
  if (stage === 'searching') return 'Searching & ranking sources · 检索与相关性排序'
  if (stage === 'synthesizing') return `Synthesizing cited report · 撰写中 (${charCount} 字)`
  if (stage === 'cancelled') return 'Cancelled mid-stream · 已中止流式生成'

  return 'Completed · 报告生成完毕'
}

function findScenario(id: DemoScenarioId): OfflineDemoScenario {
  return OFFLINE_DEMO_SCENARIOS.find((item) => item.id === id) ?? OFFLINE_DEMO_SCENARIOS[0]
}

export function OfflineDemoPage({
  onExit,
  initialScenarioId = 'ev-tax-2026',
  timings,
}: OfflineDemoPageProps) {
  const planningMs = timings?.planningMs ?? 360
  const searchingMs = timings?.searchingMs ?? 420
  const tokenIntervalMs = timings?.tokenIntervalMs ?? 28
  const chunkSize = timings?.chunkSize ?? 18

  const [playback, setPlayback] = useState<PlaybackState>({
    scenarioId: initialScenarioId,
    runKey: 1,
    stage: 'planning',
    queriesVisible: false,
    sourcesVisible: false,
    charCount: 0,
  })

  const scenario = findScenario(playback.scenarioId)
  const reportLength = scenario.report.length
  const status = statusFromStage(playback.stage)
  const isActive = status === 'running'

  useEffect(() => {
    if (!isActive) return undefined

    const activeRunKey = playback.runKey
    let tokenTimer: number | null = null

    const planningTimer = window.setTimeout(() => {
      setPlayback((prev) =>
        prev.runKey === activeRunKey && prev.stage === 'planning'
          ? { ...prev, stage: 'searching', queriesVisible: true }
          : prev,
      )
    }, planningMs)

    const searchingTimer = window.setTimeout(() => {
      setPlayback((prev) =>
        prev.runKey === activeRunKey && prev.stage === 'searching'
          ? { ...prev, stage: 'synthesizing', sourcesVisible: true }
          : prev,
      )

      tokenTimer = window.setInterval(() => {
        setPlayback((prev) => {
          if (prev.runKey !== activeRunKey || prev.stage !== 'synthesizing') return prev

          const nextChars = Math.min(reportLength, prev.charCount + chunkSize)
          const done = nextChars >= reportLength

          if (done && tokenTimer !== null) {
            window.clearInterval(tokenTimer)
            tokenTimer = null
          }

          return {
            ...prev,
            charCount: nextChars,
            stage: done ? 'completed' : 'synthesizing',
          }
        })
      }, tokenIntervalMs)
    }, planningMs + searchingMs)

    return () => {
      window.clearTimeout(planningTimer)
      window.clearTimeout(searchingTimer)
      if (tokenTimer !== null) {
        window.clearInterval(tokenTimer)
      }
    }
  }, [chunkSize, isActive, planningMs, playback.runKey, reportLength, searchingMs, tokenIntervalMs])

  const startScenario = (nextId: DemoScenarioId) => {
    setPlayback((prev) => ({
      scenarioId: nextId,
      runKey: prev.runKey + 1,
      stage: 'planning',
      queriesVisible: false,
      sourcesVisible: false,
      charCount: 0,
    }))
  }

  const cancelPlayback = () => {
    setPlayback((prev) =>
      prev.stage === 'completed' || prev.stage === 'cancelled'
        ? prev
        : { ...prev, stage: 'cancelled' },
    )
  }

  const visibleSources = playback.sourcesVisible ? [...scenario.sources] : []
  const streamedReport = playback.charCount > 0 ? scenario.report.slice(0, playback.charCount) : ''

  const steps: {
    id: 'planning' | 'searching' | 'synthesizing'
    label: string
    done: boolean
    active: boolean
  }[] = [
    {
      id: 'planning',
      label: 'Planning',
      done: playback.queriesVisible,
      active: playback.stage === 'planning',
    },
    {
      id: 'searching',
      label: 'Searching',
      done: playback.sourcesVisible,
      active: playback.stage === 'searching',
    },
    {
      id: 'synthesizing',
      label: 'Synthesizing',
      done: playback.stage === 'completed',
      active: playback.stage === 'synthesizing',
    },
  ]

  return (
    <div className="flex min-h-dvh flex-col bg-background md:h-dvh">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border/50 px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2 text-[13px] font-semibold">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-foreground text-[10px] font-bold text-background">
              R
            </span>
            Research Agent
          </div>
          <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
            Offline Demo
          </span>
          <span className="hidden text-[11px] text-muted-foreground/60 sm:inline">
            零 API Key 本地交互回放
          </span>
        </div>

        <a
          className="ml-auto mr-3 text-xs text-muted-foreground hover:text-foreground"
          href="/evaluation"
        >
          评测实验室
        </a>
        <button
          type="button"
          onClick={onExit}
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Back to sign in</span>
          <span className="sm:hidden">返回</span>
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside className="w-full shrink-0 border-b border-border/50 p-3 md:w-[330px] md:overflow-y-auto md:border-r md:border-b-0">
          <div className="rounded-xl border border-border/50 bg-muted/25 px-3 py-2.5">
            <p className="text-[12px] font-medium text-foreground">精选技术研究示例</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
              无需后端或密钥，完整演示检索规划、来源去重排序、流式带角标生成与中途取消。
            </p>
          </div>

          <ul className="mt-3 flex flex-col gap-1">
            {OFFLINE_DEMO_SCENARIOS.map((item) => {
              const isSelected = item.id === scenario.id

              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => startScenario(item.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={cn(
                      'flex w-full flex-col gap-1.5 rounded-lg px-2.5 py-2.5 text-left transition-colors',
                      isSelected ? 'bg-muted/80' : 'hover:bg-muted/40',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                        {item.category}
                      </span>
                      {isSelected && <StatusBadge status={status} />}
                    </div>
                    <span className="line-clamp-2 text-[13px] leading-snug font-medium">
                      {item.question}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </aside>

        <main className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-3xl flex-col gap-5 p-6">
            <header>
              <div className="flex items-start justify-between gap-4">
                <h1 className="text-[19px] leading-snug font-semibold tracking-tight">
                  {scenario.question}
                </h1>
                <StatusBadge status={status} />
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground/60">
                <span>Offline Demo</span>
                {visibleSources.length > 0 && <span>{visibleSources.length} 条来源</span>}
                {streamedReport.length > 0 && <span>{streamedReport.length} 字</span>}
                <span className="font-mono text-[10px] opacity-60">{scenario.id}</span>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/40 px-3 py-2">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    {isActive ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span className="text-[12px] text-muted-foreground">
                      {stageDescription(playback.stage, playback.charCount)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {steps.map((step) => (
                      <span
                        key={step.id}
                        className={cn(
                          'inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium',
                          step.active
                            ? 'bg-foreground text-background'
                            : step.done
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                              : 'bg-muted text-muted-foreground/60',
                        )}
                      >
                        {step.label}
                      </span>
                    ))}
                  </div>
                </div>

                {isActive ? (
                  <Button variant="ghost" size="xs" onClick={cancelPlayback}>
                    <Ban />
                    Cancel
                  </Button>
                ) : (
                  <Button variant="outline" size="xs" onClick={() => startScenario(scenario.id)}>
                    <RotateCcw />
                    Replay
                  </Button>
                )}
              </div>
            </header>

            {playback.queriesVisible && (
              <section>
                <h2 className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  <Search className="h-3 w-3" />
                  检索规划
                </h2>
                <ul className="mt-2 flex flex-col gap-1 rounded-xl border border-border/40 bg-card/40 px-3 py-2.5">
                  {scenario.plannedQueries.map((query, index) => (
                    <li
                      key={query}
                      className="flex items-baseline gap-2 text-[12px] text-muted-foreground"
                    >
                      <span className="font-mono text-[10px] text-muted-foreground/50">
                        Q{index + 1}
                      </span>
                      <span className="font-mono text-[11.5px] text-foreground/85">{query}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {visibleSources.length > 0 && (
              <section>
                <h2 className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  <Compass className="h-3 w-3" />
                  来源
                </h2>
                <ol className="mt-2 flex flex-col gap-1.5">
                  {visibleSources.map((source, index) => (
                    <li
                      key={source.url}
                      id={`source-${index + 1}`}
                      className="scroll-mt-6 rounded-lg border border-border/40 bg-card/40 px-3 py-2"
                    >
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-baseline gap-2 text-[13px] hover:underline"
                      >
                        <span className="font-mono text-[10px] text-muted-foreground/50">
                          {index + 1}
                        </span>
                        <span className="flex-1 font-medium">{source.title}</span>
                        <span className="shrink-0 font-mono text-[10px] text-muted-foreground/50">
                          {source.score.toFixed(2)} · {hostOf(source.url)}
                        </span>
                      </a>
                      {source.snippet && (
                        <p className="mt-1 line-clamp-2 pl-5 text-[11px] leading-relaxed text-muted-foreground/60">
                          {source.snippet}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {streamedReport ? (
              <section>
                <h2 className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  <FileText className="h-3 w-3" />
                  研究报告
                </h2>
                <div className="mt-2 rounded-xl border border-border/40 bg-card/40 p-4">
                  <ReportBody
                    text={streamedReport}
                    sources={visibleSources}
                    streaming={playback.stage === 'synthesizing'}
                  />
                </div>
              </section>
            ) : isActive ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/50 py-14">
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground/40" />
                <p className="mt-3 text-[12px] text-muted-foreground/60">
                  {stageDescription(playback.stage, 0)}…
                </p>
              </div>
            ) : (
              <p className="text-[12px] text-muted-foreground/60">
                演示任务在生成正文前已取消，点击右上角 Replay 可重新运行。
              </p>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
