import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OFFLINE_DEMO_SCENARIOS } from '../scenarios'
import { OfflineDemoPage } from './OfflineDemoPage'

const FAST_TIMINGS = {
  planningMs: 50,
  searchingMs: 50,
  tokenIntervalMs: 10,
  chunkSize: 120,
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('OfflineDemoPage', () => {
  it('progresses through planning -> searching -> synthesizing -> completed with clickable [1]..[6] citations', () => {
    const onExit = vi.fn()
    render(<OfflineDemoPage onExit={onExit} timings={FAST_TIMINGS} />)

    // Clearly badged as Offline Demo and starts in Planning stage
    expect(screen.getAllByText('Offline Demo').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Planning search queries/).length).toBeGreaterThan(0)
    expect(screen.queryByText('检索规划')).not.toBeInTheDocument()

    // Advance past planning -> enters searching and reveals 3 expanded queries
    act(() => {
      vi.advanceTimersByTime(55)
    })
    expect(screen.getByText('检索规划')).toBeInTheDocument()
    expect(screen.getByText('Q1')).toBeInTheDocument()
    expect(screen.getByText('Q3')).toBeInTheDocument()
    expect(screen.getAllByText(/Searching & ranking sources/).length).toBeGreaterThan(0)

    // Advance past searching -> enters synthesizing and reveals 6 ranked sources
    act(() => {
      vi.advanceTimersByTime(55)
    })
    expect(screen.getByText('来源')).toBeInTheDocument()
    expect(screen.getByText('6 条来源')).toBeInTheDocument()

    // Stream tokens to completion
    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(screen.getByText('研究报告')).toBeInTheDocument()
    expect(screen.getAllByText('已完成').length).toBeGreaterThan(0)

    // Verify all [1]..[6] superscript citations link to #source-1..#source-6
    for (let index = 1; index <= 6; index += 1) {
      const links = screen.getAllByRole('link', { name: String(index) })
      expect(links.length).toBeGreaterThan(0)
      expect(links[0]).toHaveAttribute('href', `#source-${index}`)
    }
  })

  it('cancels mid-stream race-safely without appending late tokens and supports replay', () => {
    render(<OfflineDemoPage onExit={vi.fn()} timings={FAST_TIMINGS} />)

    // Advance into synthesizing after 2 token chunks
    act(() => {
      vi.advanceTimersByTime(50 + 50 + 25)
    })
    expect(screen.getByText('研究报告')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }))
    expect(screen.getAllByText('已取消').length).toBeGreaterThan(0)

    const frozenReport = screen.getByText(/核心结论/).closest('section')?.textContent ?? ''
    expect(frozenReport.length).toBeGreaterThan(0)

    // Advancing timers by 10s after cancel must never mutate the cancelled report
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    const afterWait = screen.getByText(/核心结论/).closest('section')?.textContent ?? ''
    expect(afterWait).toBe(frozenReport)

    // Replay restarts cleanly and runs to completion
    fireEvent.click(screen.getByRole('button', { name: /Replay/i }))
    expect(screen.getAllByText(/Planning search queries/).length).toBeGreaterThan(0)

    act(() => {
      vi.advanceTimersByTime(1_000)
    })
    expect(screen.getAllByText('已完成').length).toBeGreaterThan(0)
  })

  it('switches between all 3 curated technical scenarios cleanly', () => {
    render(<OfflineDemoPage onExit={vi.fn()} timings={FAST_TIMINGS} />)

    const rscScenario = OFFLINE_DEMO_SCENARIOS[1]
    const mvccScenario = OFFLINE_DEMO_SCENARIOS[2]

    fireEvent.click(screen.getByRole('button', { name: new RegExp(rscScenario.category) }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(rscScenario.question)

    act(() => {
      vi.advanceTimersByTime(1_000)
    })
    expect(screen.getByText('Flight 序列化帧')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: new RegExp(mvccScenario.category) }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(mvccScenario.question)

    act(() => {
      vi.advanceTimersByTime(1_000)
    })
    expect(screen.getByText('Free Space Map（FSM）')).toBeInTheDocument()
  })

  it('invokes onExit when Back to sign in is clicked', () => {
    const onExit = vi.fn()
    render(<OfflineDemoPage onExit={onExit} timings={FAST_TIMINGS} />)

    fireEvent.click(screen.getByRole('button', { name: /Back to sign in/i }))
    expect(onExit).toHaveBeenCalledTimes(1)
  })
})
