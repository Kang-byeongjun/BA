// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import type { Meal, MealSlot } from '../../types'
import { applyDemoSeed, buildSeedData, restoreDemoBackup } from '../demoSeed'
import { buildIntervalReport, type IntervalAnalysis } from '../intervalReport'
import { intervalKey, rememberTodos, storedTodos, TODO_CHECKS_KEY, todosOf } from '../todoChecks'
import {
  intervalResultLine,
  isTodoRule,
  progressSince,
  reviewPeriod,
  reviewTitle,
  UNKNOWN_DETAIL,
  type TodoRecords,
  type TodoRule,
  type TodoStatus,
} from '../todoProgress'
import type { WorkoutSessionRecord } from '../workoutHistory'

// 2026-11-06은 금요일(측정일). 7일 뒤 11-13(금)이 "오늘"
const MEASURED = new Date(2026, 10, 6, 9).getTime()
const day = (d: number, h = 12) => new Date(2026, 10, 6 + d, h).getTime()
const NOW = day(7)
/** 토요일·일요일 */
const SAT = 1
const SUN = 2

let seq = 0
const meal = (d: number, calories: number, o: { slot?: MealSlot; protein?: number; food?: string } = {}): Meal => ({
  id: `m${seq++}`,
  timestamp: day(d),
  slot: o.slot ?? '점심',
  title: o.food ?? '밥',
  image: null,
  foods: [{ name: o.food ?? '밥', amount: '100g', calories, protein: o.protein ?? 30, carbohydrates: 0, fat: 0, fiber: 0 }],
  calories,
  protein: o.protein ?? 30,
  carbohydrates: 0,
  fat: 0,
  fiber: 0,
  hasLowConfidencePortions: false,
})

/** d일에 한 운동: [종목 id, 부위, 무게, 횟수, 세트 수] */
const workout = (d: number, ...list: [string, 'LEGS' | 'CHEST', number, number, number][]): WorkoutSessionRecord => ({
  id: `w${seq++}`,
  date: day(d, 19),
  startedAt: day(d, 18),
  day: 1,
  label: '',
  exercises: list.map(([id, group, kg, reps, n]) => ({
    exerciseId: id,
    name: id,
    group,
    sets: Array.from({ length: n }, () => ({ kg, reps })),
    volume: kg * reps * n,
  })),
  totalVolume: list.reduce((s, [, , kg, reps, n]) => s + kg * reps * n, 0),
  durationSeconds: 3600,
  completedSets: list.reduce((s, x) => s + x[4], 0),
})

const records = (o: Partial<TodoRecords> = {}): TodoRecords => ({ meals: [], workouts: [], workoutHistory: [], ...o })
const since = (rule: TodoRule, r: TodoRecords, now = NOW) => progressSince(rule, r, MEASURED, now)
/** 7일짜리 끝난 구간 [11.06, 11.13) */
const review = (rule: TodoRule, r: TodoRecords) => reviewPeriod(rule, r, MEASURED, NOW)
const statuses = (list: { status: TodoStatus }[]) => list.map((x) => x.status)
const everyDay = (make: (d: number) => Meal[], from = 1, to = 6) => Array.from({ length: to - from + 1 }, (_, i) => make(from + i)).flat()

beforeEach(() => localStorage.clear())

describe('음식 줄이기(주말 저녁·간식)', () => {
  const rule: TodoRule = { type: 'food-limit', food: '맥주', scope: 'weekend', max: 1 }
  const beer = (d: number, slot: MealSlot = '저녁') => meal(d, 500, { slot, food: '맥주' })
  const dinner = (d: number) => meal(d, 500, { slot: '저녁' })

  it('지킴 / 못 지킴 / 확인 불가', () => {
    const kept = since(rule, records({ meals: [beer(SAT), dinner(SUN), beer(4), beer(5)] })) // 평일 맥주는 세지 않는다
    expect(kept).toEqual({ status: 'kept', ratio: null, detail: '최근 7일 주말 저녁·간식 맥주 1회 · 1회까지' })
    expect(since(rule, records({ meals: [beer(SAT), beer(SUN, '간식')] })).status).toBe('missed')
    // 점심 맥주는 세지 않고, 주말 저녁·간식 기록이 없으면 판단하지 않는다
    expect(since(rule, records({ meals: [meal(SAT, 500, { food: '맥주' }), beer(4)] }))).toEqual({ status: 'unknown', ratio: null, detail: UNKNOWN_DETAIL })
  })

  it('구간 점검: 모든 주말이면 지킴, 절반 이상이면 절반', () => {
    const at = (...perWeekend: number[]) =>
      reviewPeriod(
        rule,
        records({ meals: perWeekend.flatMap((n, week) => [dinner(week * 7 + SAT), ...Array.from({ length: n }, () => beer(week * 7 + SUN))]) }),
        MEASURED,
        day(21),
      )
    expect(at(1, 1, 0)).toMatchObject({ status: 'kept', detail: '주말 3번 중 3번 맥주 1회 이하' })
    expect(at(2, 1, 0)).toMatchObject({ status: 'half', detail: '주말 3번 중 2번 맥주 1회 이하' })
    expect(at(2, 2, 0).status).toBe('missed')
    expect(review(rule, records()).status).toBe('unknown')
  })
})

describe('주말 칼로리', () => {
  const rule: TodoRule = { type: 'calorie-limit', scope: 'weekend', max: 2000 }
  it('주말 하루 평균으로 판단하고, 주말 기록이 없으면 확인 불가', () => {
    expect(since(rule, records({ meals: [meal(SAT, 1900), meal(SUN, 2100)] })).status).toBe('kept')
    expect(since(rule, records({ meals: [meal(SAT, 2200)] }))).toMatchObject({ status: 'missed', detail: '최근 7일 주말 하루 2,200kcal · 2,000kcal 이하' })
    expect(since(rule, records({ meals: [meal(4, 3000)] })).status).toBe('unknown')
    expect(review(rule, records({ meals: [meal(SAT, 1900)] }))).toMatchObject({ status: 'kept', detail: '주말 1번 중 1번 2,000kcal 이하' })
  })
})

describe('단백질·끼니·저녁 비중(하루 평균)', () => {
  const protein: TodoRule = { type: 'protein-min', base: 60, target: 100 }
  const eat = (grams: number, from?: number, to?: number) => records({ meals: everyDay((d) => [meal(d, 1500, { protein: grams })], from, to) })

  it('지킴 / 진행 중(진행률) / 확인 불가', () => {
    expect(since(protein, eat(100)).status).toBe('kept')
    expect(since(protein, eat(75))).toEqual({ status: 'progress', ratio: 0.75, detail: '최근 7일 단백질 하루 75g · 목표 100g' })
    expect(since(protein, eat(100, 1, 2)).status).toBe('unknown') // 기록 2일
    // 오늘은 끝나지 않은 날이라 평균에서 뺀다
    expect(since(protein, records({ meals: [...eat(100).meals, meal(7, 100, { protein: 0 })] })).status).toBe('kept')
    // 측정한 지 6일 미만이면 "측정 후"
    expect(since(protein, eat(75, 0, 3), day(4)).detail).toBe('측정 후 단백질 하루 75g · 목표 100g')
  })

  it('측정보다 앞선 기록은 보지 않는다', () => {
    expect(since(protein, eat(100, -5, 0), day(3)).status).toBe('unknown')
  })

  it('구간 점검: 목표면 지킴, 처음에서 절반 이상 갔으면 절반, 아니면 못 지킴', () => {
    expect(statuses([100, 80, 79].map((g) => review(protein, eat(g, 0, 6))))).toEqual(['kept', 'half', 'missed'])
    expect(review(protein, eat(80, 0, 6)).detail).toBe('단백질 하루 60g → 80g')
    expect(review(protein, eat(100, 0, 1)).status).toBe('unknown') // 기록일이 절반 미만
  })

  it('끼니 수', () => {
    const rule: TodoRule = { type: 'meals-min', base: 1, target: 2 }
    const one = records({ meals: everyDay((d) => [meal(d, 500)]) })
    expect(since(rule, one)).toMatchObject({ status: 'progress', ratio: 0.5 })
    expect(review(rule, records({ meals: everyDay((d) => [meal(d, 500), meal(d, 500)]) })).status).toBe('kept')
    expect(review(rule, one).status).toBe('missed')
    expect(since(rule, records()).status).toBe('unknown')
  })

  it('저녁·간식 비중은 상한이라 넘으면 못 지킴', () => {
    const rule: TodoRule = { type: 'evening-share', base: 60, max: 45 }
    const at = (evening: number) => records({ meals: everyDay((d) => [meal(d, 1000 - evening), meal(d, evening, { slot: '저녁' })], 0, 6) })
    expect(since(rule, at(450)).status).toBe('kept')
    expect(since(rule, at(500))).toMatchObject({ status: 'missed', detail: '최근 7일 저녁·간식 50% · 목표 45% 이하' })
    expect(statuses([450, 520, 560].map((e) => review(rule, at(e))))).toEqual(['kept', 'half', 'missed'])
    expect(since(rule, records()).status).toBe('unknown')
  })
})

describe('운동 할 일', () => {
  const legs = (d: number, sets: number) => workout(d, ['SQ', 'LEGS', 60, 10, sets])
  const history = (...list: WorkoutSessionRecord[]) => records({ workoutHistory: list })

  it('세트 늘리기: 진행 중(진행률) → 지킴, 기록이 없으면 확인 불가', () => {
    const rule: TodoRule = { type: 'sets-add', group: 'LEGS', base: 8, target: 11 }
    expect(since(rule, history(legs(1, 6)))).toEqual({ status: 'progress', ratio: 6 / 11, detail: '최근 7일 하체 6세트 · 목표 주 11세트' })
    expect(since(rule, history(legs(1, 6), legs(7, 5))).status).toBe('kept') // 오늘 한 것까지
    expect(since(rule, history()).status).toBe('unknown')
    // 세트 기록 없이 시간만 있는 운동
    const timeOnly = records({ workouts: [{ id: 'x', type: '러닝', startTime: day(1), endTime: day(1, 13), duration: 3600 }] })
    expect(since(rule, timeOnly).status).toBe('unknown')
    expect(statuses([11, 10, 9].map((n) => review(rule, history(legs(1, n)))))).toEqual(['kept', 'half', 'missed'])
    expect(review(rule, history(legs(1, 10))).detail).toBe('하체 주 8 → 10세트')
    expect(review(rule, history()).status).toBe('unknown')
  })

  it('운동 횟수', () => {
    const rule: TodoRule = { type: 'sessions-min', base: 0, target: 2 }
    expect(since(rule, history(legs(1, 3)))).toMatchObject({ status: 'progress', ratio: 0.5, detail: '최근 7일 운동 1회 · 목표 주 2회' })
    expect(since(rule, history(legs(1, 3), legs(3, 3))).status).toBe('kept')
    expect(review(rule, history(legs(1, 3))).status).toBe('half')
    expect(review({ ...rule, base: 1, target: 3 }, history(legs(1, 3))).status).toBe('missed')
    expect(since(rule, history()).status).toBe('unknown')
  })

  it('연속 휴식', () => {
    const rule: TodoRule = { type: 'rest-gap', base: 9, max: 3 }
    const often = history(legs(0, 1), legs(3, 1), legs(6, 1))
    expect(since(rule, often)).toMatchObject({ status: 'kept' })
    expect(since(rule, history(legs(1, 1)))).toMatchObject({ status: 'missed', detail: '최근 7일 가장 긴 휴식 5일 · 3일 이하' })
    expect(review(rule, often)).toMatchObject({ status: 'kept', detail: '가장 긴 휴식 9 → 2일' })
    expect(review(rule, history(legs(0, 1), legs(1, 1))).status).toBe('half') // 5일 ≤ (9+3)/2
    expect(since(rule, history()).status).toBe('unknown')
  })

  it('기록 도전', () => {
    const rule: TodoRule = { type: 'top-set', exerciseId: 'SQ', name: '스쿼트', baseKg: 60, kg: 62.5, reps: 8 }
    const lift = (kg: number, reps: number) => history(workout(1, ['SQ', 'LEGS', kg, reps, 3]))
    expect(since(rule, lift(62.5, 8)).status).toBe('kept')
    expect(since(rule, lift(62.5, 6))).toMatchObject({ status: 'progress', ratio: 0.75, detail: '최근 7일 스쿼트 62.5kg × 6회 · 목표 62.5kg × 8회' })
    expect(since(rule, history(workout(1, ['BP', 'CHEST', 50, 10, 3])))).toMatchObject({ status: 'progress', ratio: 0 })
    expect(statuses([lift(65, 8), lift(62.5, 6), lift(60, 12)].map((r) => review(rule, r)))).toEqual(['kept', 'half', 'missed'])
    expect(review(rule, history()).status).toBe('unknown')
  })

  it('직접 체크하는 할 일', () => {
    const rule: TodoRule = { type: 'manual' }
    expect(progressSince(rule, records(), MEASURED, NOW, true).status).toBe('kept')
    expect(progressSince(rule, records(), MEASURED, NOW, false).status).toBe('progress')
    expect(reviewPeriod(rule, records(), MEASURED, NOW, true).status).toBe('kept')
    expect(reviewPeriod(rule, records(), MEASURED, NOW, false)).toMatchObject({ status: 'unknown', detail: '직접 체크한 기록이 없어요' })
  })
})

describe('저장', () => {
  it('확인 방법이 맞는 저장값만 쓴다', () => {
    expect(isTodoRule({ type: 'sets-add', group: 'LEGS', base: 8, target: 11 })).toBe(true)
    expect(isTodoRule({ type: 'sets-add', group: 'LEGS', base: '8', target: 11 })).toBe(false)
    expect(isTodoRule({ type: 'toString' })).toBe(false)
    expect(isTodoRule(null)).toBe(false)
    localStorage.setItem(`ai-diet-app:${TODO_CHECKS_KEY}`, JSON.stringify({ a: [{ id: 'long_gap', text: '예전 형식', checked: true }] }))
    expect(storedTodos('a')).toBeNull()
    // 예전 형식 위에 확인 방법을 덧붙이고 체크는 유지한다
    rememberTodos('a', [{ id: 'long_gap', text: '새 문장', rule: { type: 'rest-gap', base: 9, max: 3 } }])
    expect(storedTodos('a')).toEqual([{ id: 'long_gap', text: '새 문장', rule: { type: 'rest-gap', base: 9, max: 3 } }])
    expect(localStorage.getItem(`ai-diet-app:${TODO_CHECKS_KEY}`)).toContain('"checked":true')
  })

  it('시연 데이터를 채우면 할 일 기록을 비우고, 되돌리면 원래 기록이 돌아온다', () => {
    const full = `ai-diet-app:${TODO_CHECKS_KEY}`
    localStorage.setItem(full, '{"mine":[]}')
    applyDemoSeed(NOW)
    expect(localStorage.getItem(full)).toBeNull()
    localStorage.setItem(full, '{"demo":[]}')
    restoreDemoBackup()
    expect(localStorage.getItem(full)).toBe('{"mine":[]}')
  })

  it('할 일 칸이 없던 예전 백업으로 되돌릴 때는 할 일 기록을 지우지 않는다', () => {
    localStorage.setItem(`ai-diet-app:${TODO_CHECKS_KEY}`, '{"mine":[]}')
    localStorage.setItem('ai-diet-app:demoBackup', JSON.stringify({ savedAt: 0, values: { meals: '[]' } }))
    restoreDemoBackup()
    expect(localStorage.getItem(`ai-diet-app:${TODO_CHECKS_KEY}`)).toBe('{"mine":[]}')
  })
})

describe('점검 카드의 문장', () => {
  const items = (...list: TodoStatus[]) => list.map((status) => ({ id: 'long_gap' as const, text: '', result: { status, ratio: null, detail: '' } }))
  it('제목은 지킨 개수', () => {
    expect(reviewTitle(items('kept', 'half'))).toBe('할 일 2개 중 1개를 지켰어요')
    expect(reviewTitle(items('kept', 'kept'))).toBe('할 일 2개를 모두 지켰어요')
    expect(reviewTitle(items('kept'))).toBe('할 일 1개를 지켰어요')
    expect(reviewTitle(items('half', 'missed'))).toBe('할 일 2개 중 지킨 것은 없었어요')
    expect(reviewTitle(items('unknown', 'unknown'))).toBe('할 일을 확인할 기록이 부족해요')
  })

  it('결과 한 줄은 변화와 속도만 말하고 원인을 잇지 않는다', () => {
    const interval = (change: number, perWeek: number, state: 'decrease' | 'increase' | 'noise' | 'pending') =>
      ({ results: { fat: { change, perWeek, state }, muscle: { change, perWeek, state } } }) as unknown as IntervalAnalysis
    const line = (a: IntervalAnalysis, b: IntervalAnalysis) => intervalResultLine(a, b, 'fat_loss')
    const before = interval(-1, -0.5, 'decrease')
    expect(line(interval(-2.4, -0.8, 'decrease'), before)).toBe('이번 구간 체지방 -2.4kg (주당 0.5 → 0.8kg)')
    expect(line(interval(-0.9, -0.3, 'decrease'), before)).toBe('이번 구간 체지방 -0.9kg (주당 0.5 → 0.3kg)')
    expect(line(interval(-1.6, -0.55, 'decrease'), before)).toBe('이번 구간 체지방 -1.6kg (주당 0.5 → 0.55kg)')
    expect(line(interval(0.8, 0.4, 'increase'), before)).toBe('이번 구간 체지방 +0.8kg') // 방향이 다르면 속도를 견주지 않는다
    expect(line(interval(0.1, 0.03, 'noise'), before)).toBe('이번 구간 체지방 변화는 오차 범위예요')
    expect(intervalResultLine(interval(0.1, 0.03, 'pending'), before, 'muscle_gain')).toBe('이번 구간 골격근 변화는 아직 판단하기 일러요')
    for (const x of [-2.4, -0.9, 0.8]) expect(line(interval(x, x / 3, x < 0 ? 'decrease' : 'increase'), before)).not.toMatch(/덕분|덕에|때문|효과/)
  })
})

describe('시연 데이터', () => {
  // 실행 요일·식단 목표가 달라도 같아야 한다
  const NOWS = Array.from({ length: 7 }, (_, i) => new Date(2026, 10, 24 + i, 12).getTime())
  const TARGETS = [
    [1920, 130],
    [1940, 167],
    [2400, 150],
  ] as const

  it('앞 구간의 할 일(단백질·휴식)은 최근 구간 할 일과 겹치지 않고 마지막 구간에서 1개만 지킴, 최근 7일은 맥주 지킴·하체 진행 중', () => {
    for (const now of NOWS) {
      for (const [calories, protein] of TARGETS) {
        const data = buildSeedData(now, { targetKcal: calories })
        const target = { calories, protein, carbohydrates: 200, fat: 60, fiber: 28 }
        const report = buildIntervalReport({ goal: 'fat_loss', ...data, target })
        const [latest, previous] = report.intervals
        const past = todosOf(previous!)
        // 부족분이 커도(목표 130~167g) 할 일은 하루 25g까지
        expect(past.map((t) => t.text)).toEqual(['단백질을 하루 25g 더 먹기', '연속 휴식은 3일 이하로'])
        for (const t of todosOf(latest!)) expect(past.map((p) => p.id)).not.toContain(t.id) // 최근 구간 할 일과 겹치지 않는다
        const checked = past.map((t) => reviewPeriod(t.rule, data, latest!.period.from, latest!.period.to))
        const label = `${new Date(now).getDate()}일 ${calories}·${protein}`
        expect(statuses(checked), label).toEqual(['kept', 'half']) // 단백질은 25g 넘게 늘고, 휴식은 9일 → 4일
        expect(reviewTitle(past.map((t, i) => ({ id: t.id, text: t.text, result: checked[i]! }))), label).toBe('할 일 2개 중 1개를 지켰어요')
        expect(checked[0]!.detail).toMatch(/^단백질 하루 8[89]g → 11[3-5]g$/)
        expect(checked[1]!.detail).toBe('가장 긴 휴식 9 → 4일')
        expect(intervalResultLine(latest!, previous!, 'fat_loss')).toBe('이번 구간 체지방 -1.3kg (주당 0.55 → 0.43kg)')

        const next = todosOf(latest!).map((t) => progressSince(t.rule, data, latest!.period.to, now))
        expect(statuses(next)).toEqual(['kept', 'progress'])
        expect(next[0]!.detail).toBe('최근 7일 주말 저녁·간식 맥주 1회 · 1회까지')
        expect(next[1]!.detail).toBe('최근 7일 하체 9세트 · 목표 주 12세트')
        expect(next[1]!.ratio).toBe(0.75)
        expect(intervalKey(latest!.period)).not.toBe(intervalKey(previous!.period))
      }
    }
  })
})
