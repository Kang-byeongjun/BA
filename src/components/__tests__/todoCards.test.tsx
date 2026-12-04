// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProvider } from '../../context/AppContext'
import { DEMO_PROFILE, DEMO_WORKOUT_PROFILE } from '../../data/mockData'
import { buildSeedData, type SeedData } from '../../lib/demoSeed'
import { TODO_CHECKS_KEY } from '../../lib/todoChecks'
import DashboardScreen from '../calendar/DashboardScreen'
import TrendReport from '../trend/TrendReport'
import { WeekTodoList } from '../trend/WeekTodoCard'

const TARGET = { calories: 1920, protein: 130, carbohydrates: 200, fat: 60, fiber: 28 }
const NOW = new Date(2026, 10, 27, 12).getTime()
const key = (k: string) => `ai-diet-app:${k}`
const put = (k: string, v: unknown) => localStorage.setItem(key(k), JSON.stringify(v))

function seed(change: (d: SeedData) => Partial<SeedData> = () => ({})) {
  const base = buildSeedData(NOW, { targetKcal: TARGET.calories })
  const d = { ...base, ...change(base) }
  put('onboarded', true)
  put('profile', DEMO_PROFILE)
  put('nutritionTarget', TARGET)
  put('workoutProfile', { ...DEMO_WORKOUT_PROFILE, goal: 'fat_loss' })
  put('inBodyHistory', d.inBodyHistory)
  put('meals', d.meals)
  put('workouts', d.workouts)
  put('workoutHistory', d.workoutHistory)
  put('dashboardPreviewSeen', true)
  return d
}
const dashboard = () => render(<AppProvider><DashboardScreen /></AppProvider>)
const trend = () => render(<AppProvider><TrendReport /></AppProvider>)
const texts = (el: HTMLElement) => [...el.querySelectorAll('p, h3, span')].map((x) => x.textContent).filter(Boolean)

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('이번 주 — 다음 측정까지 할 일', () => {
  it('진단 카드 바로 아래에, 맥주 지킴과 하체 진행 중(막대·근거)을 보여준다', () => {
    seed()
    dashboard()
    const card = screen.getByTestId('week-todo-card')
    expect(card.previousElementSibling?.textContent).toContain('내 운동, 잘하고 있을까요?')
    const c = within(card)
    expect(c.getByRole('heading', { name: '다음 측정까지 할 일' })).toBeTruthy()
    expect(c.getByText('11.20 측정 · 7일째')).toBeTruthy()
    const [beer, legs] = c.getAllByTestId('week-todo').map((li) => within(li))
    expect(beer!.getByRole('img', { name: '지킴' })).toBeTruthy()
    expect(beer!.getByText('주말 저녁 맥주는 한 번만')).toBeTruthy()
    expect(beer!.queryByRole('progressbar')).toBeNull()
    expect(legs!.getByRole('img', { name: '진행 중' })).toBeTruthy()
    expect(legs!.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('75')
    expect(legs!.getByText('최근 7일 하체 9세트 · 목표 주 12세트')).toBeTruthy()
    expect(c.getByText('식단·운동 기록으로 자동 확인해요')).toBeTruthy()
    expect(c.queryByRole('checkbox')).toBeNull()
    expect(localStorage.getItem(key(TODO_CHECKS_KEY))).toContain('food-limit')
  })

  it('측정 뒤 기록이 없으면 확인 불가라고 말한다', () => {
    const after = new Date(2026, 10, 20).getTime()
    seed((d) => ({
      meals: d.meals.filter((m) => m.timestamp < after),
      workouts: d.workouts.filter((w) => w.endTime < after),
      workoutHistory: d.workoutHistory.filter((r) => r.date < after),
    }))
    dashboard()
    const card = within(screen.getByTestId('week-todo-card'))
    expect(card.getAllByRole('img', { name: '확인 불가' })).toHaveLength(2)
    expect(card.getAllByText('기록이 부족해 확인할 수 없어요')).toHaveLength(2)
    expect(card.queryByRole('progressbar')).toBeNull()
  })

  it.each([
    ['인바디가 없으면', (d: SeedData) => ({ inBodyHistory: d.inBodyHistory.slice(0, 0) })],
    ['할 일이 없으면(기록 부족)', () => ({ meals: [], workouts: [], workoutHistory: [] })],
  ])('%s 카드를 숨긴다', (_, change) => {
    seed(change)
    dashboard()
    expect(screen.queryByTestId('week-todo-card')).toBeNull()
    expect(screen.queryByText('다음 측정까지 할 일')).toBeNull()
  })

  it('잴 수 없는 할 일은 직접 체크한다', () => {
    const todos = [{ id: 'long_gap' as const, text: '식사를 천천히 하기', rule: { type: 'manual' as const } }]
    render(<WeekTodoList storageKey="2026-11-20" todos={todos} records={{ meals: [], workouts: [], workoutHistory: [] }} measuredAt={NOW} now={NOW} />)
    expect(screen.getByText('직접 체크')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: '식사를 천천히 하기' }))
    expect(screen.getByText('지킴')).toBeTruthy()
    expect(localStorage.getItem(key(TODO_CHECKS_KEY))).toContain('"checked":true')
  })
})

describe('변화 추이 — 지난 할 일 점검', () => {
  it('맨 위에 지난 구간 할 일의 점검 결과와 이번 구간 결과 한 줄', () => {
    seed()
    const { container } = trend()
    const card = screen.getByTestId('todo-review-card')
    expect(container.firstElementChild!.firstElementChild).toBe(card)
    expect(texts(card)).toEqual([
      '지난 할 일 점검',
      '할 일 2개 중 1개를 지켰어요',
      '단백질을 하루 25g 더 먹기',
      '지킴',
      '단백질 하루 88g → 114g',
      '연속 휴식은 3일 이하로',
      '절반',
      '가장 긴 휴식 9 → 4일',
      '이번 구간 체지방 -1.3kg (주당 0.55 → 0.43kg)',
    ])
    // 최근 구간의 할 일(맥주·하체)과 겹치지 않는다
    expect(card.textContent).not.toMatch(/맥주|스쿼트/)
    expect(card.textContent).not.toMatch(/덕분|덕에|때문/)
  })

  it('그때 저장한 할 일이 있으면 다시 계산하지 않고 그것을 점검한다', () => {
    seed()
    put(TODO_CHECKS_KEY, {
      '2026-10-16~2026-10-30': [{ id: 'workout_shortage', text: '주 5회 이상 운동하기', rule: { type: 'sessions-min', base: 1, target: 5 }, checked: false }],
    })
    trend()
    const card = within(screen.getByTestId('todo-review-card'))
    expect(card.getByRole('heading', { name: '할 일 1개 중 지킨 것은 없었어요' })).toBeTruthy()
    expect(card.getByText('주 1 → 3회')).toBeTruthy()
    expect(card.getByText('절반')).toBeTruthy()
  })

  it('끝 날짜만 같은 다른 구간(예전 시연 데이터의 최근 구간)에 저장된 할 일은 쓰지 않고, 앞 구간 분석으로 다시 만든다', () => {
    seed()
    const stale = [
      { id: 'weekend_overeating', text: '주말 저녁 맥주는 한 번만', rule: { type: 'food-limit', food: '맥주', scope: 'weekend', max: 1 }, checked: false },
      { id: 'lower_body_imbalance', text: '스쿼트 2세트, 런지 1세트 더', rule: { type: 'sets-add', group: 'LEGS', base: 9, target: 12 }, checked: false },
    ]
    put(TODO_CHECKS_KEY, { '2026-10-30': stale, '2026-10-09~2026-10-30': stale })
    trend()
    const card = within(screen.getByTestId('todo-review-card'))
    expect(card.getByRole('heading', { name: '할 일 2개 중 1개를 지켰어요' })).toBeTruthy()
    expect(card.getAllByTestId('todo-review').map((li) => li.querySelector('p')!.textContent)).toEqual(['단백질을 하루 25g 더 먹기', '연속 휴식은 3일 이하로'])
  })

  it('바로 앞 구간에 할 일이 없으면 카드가 없다', () => {
    seed((d) => ({ inBodyHistory: d.inBodyHistory.slice(0, 2) })) // 구간 1개
    trend()
    expect(screen.queryByTestId('todo-review-card')).toBeNull()
    expect(screen.getByText(/^최근 결과/)).toBeTruthy()
  })

  it('지난 결과 보기의 구간에도 점검 결과를 한 줄씩 보여준다', () => {
    seed()
    put('nutritionTarget', { ...TARGET, protein: 167 }) // 가장 오래된 구간에 단백질 할 일이 생긴다
    trend()
    const [recent, oldest] = screen.getAllByTestId('past-interval')
    const lines = within(recent!).getAllByTestId('past-todo-review').map((p) => p.textContent)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^지난 할 일 · 단백질을 하루 \d+g 더 먹기 → (지킴|절반|못 지킴)$/)
    expect(within(oldest!).queryByTestId('past-todo-review')).toBeNull()
  })
})
