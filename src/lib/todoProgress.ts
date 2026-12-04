import type { CoachingGoal } from '../../shared/coaching'
import type { Meal, MealSlot, Workout } from '../types'
import { RULES } from './coachingInsight'
import { calendarDays, isMuscleGoal, startOfDay, type MetricResult } from './inbodyCompare'
import { analyzeDiet, analyzeWorkout, type IntervalAnalysis, type PatternId } from './intervalReport'
import { sumMeals } from './nutrition'
import type { RecordedSet, WorkoutSessionRecord } from './workoutHistory'

/**
 * todoProgress — "다음 측정까지 할 일"을 식단·운동 기록으로 확인하는 순수 함수.
 * 확인 방법은 할 일과 함께 데이터(TodoRule)로 저장한다. 문장을 읽어서 판단하지 않는다.
 *
 * 확인 두 가지
 * - progressSince: 마지막 측정 이후 진행 상황(오늘까지 최근 7일) → 지킴 / 진행 중 / 못 지킴 / 확인 불가
 * - reviewPeriod: 끝난 구간 점검(시작 측정일 포함, 끝 측정일 제외) → 지킴 / 절반 / 못 지킴 / 확인 불가
 */

export type TodoRule =
  /** 주말 저녁·간식에 그 음식은 주말 한 번(토·일)에 max회까지 */
  | { type: 'food-limit'; food: string; scope: 'weekend'; max: number }
  /** 주말 하루 평균 칼로리 max 이하 */
  | { type: 'calorie-limit'; scope: 'weekend'; max: number }
  /** 저녁+간식 칼로리 비중(%) max 이하 */
  | { type: 'evening-share'; base: number; max: number }
  /** 단백질 하루 평균(g) target 이상 */
  | { type: 'protein-min'; base: number; target: number }
  /** 하루 평균 끼니 수 target 이상 */
  | { type: 'meals-min'; base: number; target: number }
  /** 주당 운동 횟수 target 이상 */
  | { type: 'sessions-min'; base: number; target: number }
  /** 연속 휴식일 max 이하 */
  | { type: 'rest-gap'; base: number; max: number }
  /** 부위의 주당 세트 target 이상 */
  | { type: 'sets-add'; group: 'LEGS'; base: number; target: number }
  /** 그 종목에서 kg × reps 이상을 한 세트라도 해내기 */
  | { type: 'top-set'; exerciseId: string; name: string; baseKg: number; kg: number; reps: number }
  /** 기록으로 잴 수 없어 직접 체크 */
  | { type: 'manual' }

/** 저장값을 읽을 때 필요한 칸 */
const RULE_FIELDS: Record<TodoRule['type'], Record<string, 'string' | 'number'>> = {
  'food-limit': { food: 'string', scope: 'string', max: 'number' },
  'calorie-limit': { scope: 'string', max: 'number' },
  'evening-share': { base: 'number', max: 'number' },
  'protein-min': { base: 'number', target: 'number' },
  'meals-min': { base: 'number', target: 'number' },
  'sessions-min': { base: 'number', target: 'number' },
  'rest-gap': { base: 'number', max: 'number' },
  'sets-add': { group: 'string', base: 'number', target: 'number' },
  'top-set': { exerciseId: 'string', name: 'string', baseKg: 'number', kg: 'number', reps: 'number' },
  manual: {},
}

export function isTodoRule(v: unknown): v is TodoRule {
  if (!v || typeof v !== 'object') return false
  const rule = v as Record<string, unknown>
  if (typeof rule.type !== 'string' || !Object.hasOwn(RULE_FIELDS, rule.type)) return false
  return Object.entries(RULE_FIELDS[rule.type as TodoRule['type']]).every(([key, kind]) => typeof rule[key] === kind)
}

export type TodoStatus = 'kept' | 'progress' | 'half' | 'missed' | 'unknown'

export const STATUS_LABELS: Record<TodoStatus, string> = {
  kept: '지킴',
  progress: '진행 중',
  half: '절반',
  missed: '못 지킴',
  unknown: '확인 불가',
}

export const UNKNOWN_DETAIL = '기록이 부족해 확인할 수 없어요'
export const MANUAL_UNCHECKED_DETAIL = '직접 체크한 기록이 없어요'

export const PROGRESS_RULES = {
  /** 진행 상황에서 보는 날 수(오늘 포함). 측정일보다 앞은 보지 않는다 */
  windowDays: 7,
  /** 진행 상황에서 평균(단백질·끼니·비중)을 판단하는 최소 식단 기록일 — 진단 카드와 같은 값 */
  minLoggedDays: RULES.minLoggedDays,
} as const

export interface TodoRecords {
  meals: Meal[]
  /** 세트 상세가 있는 운동 기록 */
  workoutHistory: WorkoutSessionRecord[]
  /** 종류·시간만 있는 운동 기록(러닝 등). 횟수·휴식일에 합쳐 센다 */
  workouts: Workout[]
}

export interface TodoResult {
  status: TodoStatus
  /** 진행 중일 때 0~1. 그 밖에는 null */
  ratio: number | null
  /** 근거 한 줄 */
  detail: string
}

const kcal = (v: number) => Math.round(v).toLocaleString('ko-KR')
const addDays = (dayStart: number, n: number) => {
  const d = new Date(dayStart)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime()
}
const result = (status: TodoStatus, detail: string, ratio: number | null = null): TodoResult => ({ status, detail, ratio })
const unknown = () => result('unknown', UNKNOWN_DETAIL)
const mealsBetween = (meals: Meal[], from: number, to: number) => meals.filter((m) => m.timestamp >= from && m.timestamp < to)

const isEvening = (slot: MealSlot) => slot === '저녁' || slot === '간식'

/** 토·일 기록을 주말 한 번(그 주 토요일)씩 묶는다 */
function weekendsOf(meals: Meal[]): Meal[][] {
  const groups = new Map<number, Meal[]>()
  for (const m of meals) {
    const weekday = (new Date(m.timestamp).getDay() + 6) % 7 // 월=0 … 일=6
    if (weekday < 5) continue
    const saturday = addDays(startOfDay(m.timestamp), 5 - weekday)
    groups.set(saturday, [...(groups.get(saturday) ?? []), m])
  }
  return [...groups.values()]
}

/** 저녁·간식 기록이 있는 주말마다, 그 음식이 나온 끼니 수 */
const foodCounts = (meals: Meal[], food: string) =>
  weekendsOf(meals.filter((m) => isEvening(m.slot))).map((list) => list.filter((m) => m.foods.some((f) => f.name === food)).length)

/** 주말마다 기록한 날의 하루 평균 칼로리 */
const weekendAverages = (meals: Meal[]) =>
  weekendsOf(meals).map((list) => Math.round(sumMeals(list).calories / new Set(list.map((m) => startOfDay(m.timestamp))).size))

const hasSetRecords = (records: WorkoutSessionRecord[]) => records.some((r) => r.exercises.some((e) => e.sets.length > 0))

const setsOf = (records: WorkoutSessionRecord[], exerciseId: string): RecordedSet[] =>
  records.flatMap((r) => r.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets))

/** 가장 무거운 세트(같은 무게면 횟수가 많은 것) */
const bestSet = (sets: RecordedSet[]) => [...sets].sort((a, b) => b.kg - a.kg || b.reps - a.reps)[0] ?? null

// ---------------------------------------------------------------------------
// 1. 마지막 측정 이후 진행 상황
// ---------------------------------------------------------------------------

/** 직접 체크하는 할 일 */
const manualProgress = (checked: boolean) => (checked ? result('kept', '직접 체크했어요') : result('progress', '직접 체크해 주세요', 0))

export function progressSince(rule: TodoRule, records: TodoRecords, measuredAt: number, now: number, checked = false): TodoResult {
  if (rule.type === 'manual') return manualProgress(checked)

  const today = startOfDay(now)
  const measureDay = startOfDay(measuredAt)
  const from = Math.max(measureDay, addDays(today, -(PROGRESS_RULES.windowDays - 1)))
  const tomorrow = addDays(today, 1)
  const label = calendarDays(measureDay, today) < PROGRESS_RULES.windowDays ? '측정 후' : '최근 7일'
  // 평균은 끝난 날(어제까지)만, 횟수는 오늘까지 센다
  const finishedDays = calendarDays(from, today)
  const upTo = (progressOk: boolean, ratio: number, detail: string) =>
    progressOk ? result('kept', detail) : result('progress', detail, Math.max(0, Math.min(1, ratio)))
  const within = (ok: boolean, detail: string) => result(ok ? 'kept' : 'missed', detail)

  switch (rule.type) {
    case 'food-limit': {
      const counts = foodCounts(mealsBetween(records.meals, from, tomorrow), rule.food)
      if (counts.length === 0) return unknown()
      const worst = Math.max(...counts)
      return within(worst <= rule.max, `${label} 주말 저녁·간식 ${rule.food} ${worst}회 · ${rule.max}회까지`)
    }
    case 'calorie-limit': {
      const averages = weekendAverages(mealsBetween(records.meals, from, today))
      if (averages.length === 0) return unknown()
      const worst = Math.max(...averages)
      return within(worst <= rule.max, `${label} 주말 하루 ${kcal(worst)}kcal · ${kcal(rule.max)}kcal 이하`)
    }
    case 'evening-share':
    case 'protein-min':
    case 'meals-min': {
      const diet = analyzeDiet(records.meals, null, new Set(), from, finishedDays)
      if (diet.loggedDays < PROGRESS_RULES.minLoggedDays) return unknown()
      if (rule.type === 'evening-share') {
        const share = diet.eveningSharePercent ?? 0
        return within(share <= rule.max, `${label} 저녁·간식 ${share}% · 목표 ${rule.max}% 이하`)
      }
      if (rule.type === 'protein-min') {
        const grams = diet.protein?.average ?? 0
        return upTo(grams >= rule.target, grams / rule.target, `${label} 단백질 하루 ${grams}g · 목표 ${rule.target}g`)
      }
      const count = diet.mealsPerDay ?? 0
      return upTo(count >= rule.target, count / rule.target, `${label} 하루 ${count}끼 · 목표 ${rule.target}끼`)
    }
    case 'sessions-min':
    case 'rest-gap':
    case 'sets-add':
    case 'top-set': {
      const todaySessions = analyzeWorkout(records.workoutHistory, records.workouts, today, 1).sessions
      const days = finishedDays + (todaySessions > 0 ? 1 : 0)
      const workout = analyzeWorkout(records.workoutHistory, records.workouts, from, calendarDays(from, tomorrow))
      if (workout.sessions === 0) return unknown()
      if (rule.type === 'sessions-min') {
        return upTo(workout.sessions >= rule.target, workout.sessions / rule.target, `${label} 운동 ${workout.sessions}회 · 목표 주 ${rule.target}회`)
      }
      if (rule.type === 'rest-gap') {
        // 오늘은 아직 끝나지 않아, 운동을 했을 때만 날 수에 넣는다
        const rest = analyzeWorkout(records.workoutHistory, records.workouts, from, days).longestRestDays
        return within(rest <= rule.max, `${label} 가장 긴 휴식 ${rest}일 · ${rule.max}일 이하`)
      }
      const inWindow = records.workoutHistory.filter((r) => r.date >= from && r.date < tomorrow)
      if (!hasSetRecords(inWindow)) return unknown()
      if (rule.type === 'sets-add') {
        return upTo(workout.lowerSets >= rule.target, workout.lowerSets / rule.target, `${label} 하체 ${workout.lowerSets}세트 · 목표 주 ${rule.target}세트`)
      }
      const sets = setsOf(inWindow, rule.exerciseId)
      const best = bestSet(sets)
      const done = sets.some((s) => s.kg >= rule.kg && s.reps >= rule.reps)
      const ratio = best === null ? 0 : best.kg >= rule.kg ? best.reps / rule.reps : best.kg / rule.kg
      const current = best === null ? `${rule.name} 기록 없음` : `${rule.name} ${best.kg}kg × ${best.reps}회`
      return upTo(done, ratio, `${label} ${current} · 목표 ${rule.kg}kg × ${rule.reps}회`)
    }
  }
}

// ---------------------------------------------------------------------------
// 2. 끝난 구간 점검
// ---------------------------------------------------------------------------

/** 목표를 채우면 지킴, 처음(base)에서 목표까지 절반 이상 갔으면 절반 */
function grade(value: number, base: number, target: number, better: 'higher' | 'lower'): TodoStatus {
  const sign = better === 'higher' ? 1 : -1
  if ((value - target) * sign >= 0) return 'kept'
  const half = (base + target) / 2
  return (target - base) * sign > 0 && (value - half) * sign >= 0 ? 'half' : 'missed'
}

/** 주말마다 지켰는지 센다. 모두면 지킴, 절반 이상이면 절반 */
function gradeWeekends(values: number[], max: number, limit: string): TodoResult {
  if (values.length === 0) return unknown()
  const kept = values.filter((v) => v <= max).length
  const status = kept === values.length ? 'kept' : kept * 2 >= values.length ? 'half' : 'missed'
  return result(status, `주말 ${values.length}번 중 ${kept}번 ${limit}`)
}

export function reviewPeriod(rule: TodoRule, records: TodoRecords, from: number, to: number, checked = false): TodoResult {
  if (rule.type === 'manual') return checked ? result('kept', '직접 체크했어요') : result('unknown', MANUAL_UNCHECKED_DETAIL)

  const start = startOfDay(from)
  const days = calendarDays(start, to)
  const meals = mealsBetween(records.meals, start, startOfDay(to))

  switch (rule.type) {
    case 'food-limit':
      return gradeWeekends(foodCounts(meals, rule.food), rule.max, `${rule.food} ${rule.max}회 이하`)
    case 'calorie-limit':
      return gradeWeekends(weekendAverages(meals), rule.max, `${kcal(rule.max)}kcal 이하`)
    case 'evening-share':
    case 'protein-min':
    case 'meals-min': {
      const diet = analyzeDiet(records.meals, null, new Set(), start, days)
      if (!diet.sufficient) return unknown()
      if (rule.type === 'evening-share') {
        const share = diet.eveningSharePercent ?? 0
        return result(grade(share, rule.base, rule.max, 'lower'), `저녁·간식 ${rule.base}% → ${share}%`)
      }
      if (rule.type === 'protein-min') {
        const grams = diet.protein?.average ?? 0
        return result(grade(grams, rule.base, rule.target, 'higher'), `단백질 하루 ${rule.base}g → ${grams}g`)
      }
      const count = diet.mealsPerDay ?? 0
      return result(grade(count, rule.base, rule.target, 'higher'), `하루 ${rule.base} → ${count}끼`)
    }
    case 'sessions-min':
    case 'rest-gap':
    case 'sets-add':
    case 'top-set': {
      const workout = analyzeWorkout(records.workoutHistory, records.workouts, start, days)
      if (workout.sessions === 0) return unknown()
      if (rule.type === 'sessions-min') {
        return result(grade(workout.perWeek, rule.base, rule.target, 'higher'), `주 ${rule.base} → ${workout.perWeek}회`)
      }
      if (rule.type === 'rest-gap') {
        return result(grade(workout.longestRestDays, rule.base, rule.max, 'lower'), `가장 긴 휴식 ${rule.base} → ${workout.longestRestDays}일`)
      }
      const inPeriod = records.workoutHistory.filter((r) => r.date >= start && r.date < startOfDay(to))
      if (!hasSetRecords(inPeriod) || !workout.setDataComplete) return unknown()
      if (rule.type === 'sets-add') {
        const perWeek = Math.round((workout.lowerSets / days) * 7)
        return result(grade(perWeek, rule.base, rule.target, 'higher'), `하체 주 ${rule.base} → ${perWeek}세트`)
      }
      const sets = setsOf(inPeriod, rule.exerciseId)
      const best = bestSet(sets)
      if (best === null) return result('missed', `${rule.name} 기록이 없어요`)
      const done = sets.some((s) => s.kg >= rule.kg && s.reps >= rule.reps)
      const halfway = best.kg >= (rule.baseKg + rule.kg) / 2
      return result(done ? 'kept' : halfway ? 'half' : 'missed', `${rule.name} ${rule.baseKg}kg → ${best.kg}kg × ${best.reps}회`)
    }
  }
}

export interface TodoReviewItem {
  id: PatternId
  text: string
  result: TodoResult
}

/** 지난 할 일 점검 카드의 제목 */
export function reviewTitle(items: TodoReviewItem[]): string {
  if (items.every((i) => i.result.status === 'unknown')) return '할 일을 확인할 기록이 부족해요'
  const kept = items.filter((i) => i.result.status === 'kept').length
  if (kept === 0) return `할 일 ${items.length}개 중 지킨 것은 없었어요`
  if (kept === items.length) return items.length === 1 ? '할 일 1개를 지켰어요' : `할 일 ${items.length}개를 모두 지켰어요`
  return `할 일 ${items.length}개 중 ${kept}개를 지켰어요`
}

/**
 * 이번 구간 결과 한 줄. 할 일과 결과를 원인으로 잇지 않고, 변화와 주당 속도(지난 → 이번)를 숫자로만 보여준다.
 * 구간 길이가 달라 전체 변화량과 속도가 엇갈려 보일 수 있어 "빨라졌다/느려졌다"라는 말은 쓰지 않는다.
 */
export function intervalResultLine(latest: IntervalAnalysis, previous: IntervalAnalysis, goal: CoachingGoal): string {
  const key = isMuscleGoal(goal) ? 'muscle' : 'fat'
  const name = key === 'fat' ? '체지방' : '골격근'
  const now: MetricResult = latest.results[key]
  const before: MetricResult = previous.results[key]
  if (now.state === 'unknown' || now.state === 'pending' || now.change === null) return `이번 구간 ${name} 변화는 아직 판단하기 일러요`
  if (now.state === 'noise') return `이번 구간 ${name} 변화는 오차 범위예요`
  const head = `이번 구간 ${name} ${now.change > 0 ? '+' : ''}${now.change}kg`
  // 같은 방향으로 움직인 두 구간만 속도를 견준다
  if (before.state !== now.state || before.perWeek === null || now.perWeek === null) return head
  return `${head} (주당 ${Math.abs(before.perWeek)} → ${Math.abs(now.perWeek)}kg)`
}
