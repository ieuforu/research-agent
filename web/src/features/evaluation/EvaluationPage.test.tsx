import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { EvaluationPage } from './EvaluationPage'
import snapshot from './flash-v1.json'
import { original, holdout, compareRows, readReport } from './report'

describe('evaluation dashboard', () => {
  it('computes scores from the stored labels, including the separate routing simulation', () => {
    const data = structuredClone(snapshot)
    data.runs['flash-direct'].correct = 0
    expect(readReport(data).scores.map((s) => Math.round(s.values[0] * 45))).toEqual([
      15, 21, 40, 41, 43,
    ])
    expect(compareRows(original, 3).filter((r) => r.changed)).toHaveLength(7)
    expect(original.routed).toMatchObject({ count: 19, correct: 43 })
    expect(original.routed.cost).toBeCloseTo(0.046164, 6)
  })
  it('shows selective decisions and includes direct calls in the routed cost', () => {
    expect(holdout.scores.map((s) => Math.round(s.values[0] * 45))).toEqual([15, 15, 40, 41, 43])
    expect(holdout.routed).toMatchObject({ count: 19, correct: 43 })
    expect(holdout.routed.cost).toBeCloseTo(0.0511, 6)
    expect(
      compareRows(holdout, 4)
        .filter((row) => row.predictions[4] !== row.expected)
        .map((row) => row.id),
    ).toEqual(['v2-retention', 'v2-diff'])
  })
  it('refuses mismatched evidence or incomplete verdicts', () => {
    const data = structuredClone(snapshot)
    data.cases[0].sources[0] = 'changed'
    expect(() => readReport(data)).toThrow()
    const missing = structuredClone(snapshot)
    missing.runs['flash-reviewed'].results.pop()
    expect(() => readReport(missing)).toThrow()
  })
  it('filters, handles empty searches and switches the chart metric', async () => {
    const user = userEvent.setup()
    render(<EvaluationPage home="/demo" />)
    expect(screen.getByText('显示 5 / 45 条样本')).toBeVisible()
    await user.click(screen.getByText('查看复核样本'))
    expect(screen.getByText('显示 19 / 45 条样本')).toBeVisible()
    await user.selectOptions(screen.getByLabelText('对比复核策略'), '3')
    expect(screen.getByText('显示 9 / 45 条样本')).toBeVisible()
    await user.selectOptions(screen.getByLabelText('切换题集'), 'evidence-v1')
    expect(screen.getByText('显示 7 / 45 条样本')).toBeVisible()
    await user.click(screen.getByRole('button', { name: /^纠正错误 3/ }))
    expect(screen.getByText('显示 3 / 45 条样本')).toBeVisible()
    await user.type(screen.getByLabelText('搜索样本'), 'xxx')
    await user.click(screen.getByText('清除筛选'))
    expect(screen.getByText('显示 45 / 45 条样本')).toBeVisible()
    await user.selectOptions(screen.getByLabelText('选择对比指标'), '2')
    expect(screen.getByText('6.7%')).toBeVisible()
  })
})
